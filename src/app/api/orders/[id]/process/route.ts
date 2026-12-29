import { z } from "zod";
import {
  errorNoStore,
  getWibDateString,
  hashPhoneNumber,
  jsonNoStore,
  normalizePhoneNumber,
  verifyCashierPin,
} from "@/lib/http";
import {
  calculateEarnedPoints,
  normalizeRedeemCode,
  validateRedeemRecord,
} from "@/lib/redeem";
import { appendOrderToSheets, upsertCustomerToSheets } from "@/lib/sheets";
import { getSupabaseAdmin } from "@/lib/supabase";
import { dispatchN8nWebhook } from "@/lib/webhook";
import type { Cafe, Customer, Order } from "@/types/database";

export const dynamic = "force-dynamic";

const ProcessOrderBodySchema = z.object({
  status: z.enum(["PROCESSED", "CANCELLED"]).optional(),
  action: z.enum(["PROCESSED", "CANCELLED"]).optional(),
  alasanBatal: z.string().trim().max(300).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await context.params;
    if (!orderId || !orderId.trim()) {
      return errorNoStore("ID pesanan tidak valid.", 400);
    }

    const cashierPinHeader = request.headers.get("x-cashier-pin");
    if (!cashierPinHeader) {
      return errorNoStore("Header x-cashier-pin wajib disertakan.", 401);
    }

    const rawBody: unknown = await request.json().catch(() => ({}));
    const parsed = ProcessOrderBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorNoStore("Payload pemrosesan pesanan tidak valid.", 400, {
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const targetStatus = parsed.data.status ?? parsed.data.action ?? "PROCESSED";
    const supabase = getSupabaseAdmin();

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle<Order>();

    if (orderError) {
      return errorNoStore("Gagal memuat data pesanan.", 500);
    }

    if (!order) {
      return errorNoStore("Pesanan tidak ditemukan.", 404);
    }

    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select("*")
      .eq("id", order.cafe_id)
      .maybeSingle<Cafe>();

    if (cafeError || !cafe) {
      return errorNoStore("Profil kafe pesanan tidak ditemukan.", 404);
    }

    if (!verifyCashierPin(cashierPinHeader, cafe.cashier_pin)) {
      return errorNoStore("PIN Kasir salah.", 401);
    }

    if (order.status !== "PENDING_PAYMENT") {
      return errorNoStore(
        `Pesanan ${order.order_code} sudah berstatus ${order.status} dan tidak bisa diproses ulang.`,
        409
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // Cabang CANCELLED: batalkan tanpa menghanguskan redeem code dan tanpa tambah poin
    if (targetStatus === "CANCELLED") {
      const { data: cancelledOrder, error: cancelErr } = await supabase
        .from("orders")
        .update({
          status: "CANCELLED",
          alasan_keluhan: parsed.data.alasanBatal ?? order.alasan_keluhan,
        })
        .eq("id", order.id)
        .eq("status", "PENDING_PAYMENT")
        .select("*")
        .single<Order>();

      if (cancelErr || !cancelledOrder) {
        return errorNoStore("Gagal membatalkan pesanan.", 500);
      }

      const sheetsSync = await appendOrderToSheets({
        spreadsheetId: cafe.sheets_spreadsheet_id,
        order: cancelledOrder,
      });

      return jsonNoStore({
        ok: true,
        order: cancelledOrder,
        redeemConsumed: false,
        pointsEarned: 0,
        scheduledJob: null,
        sheetsSync,
      });
    }

    // Cabang PROCESSED (Lunas di kasir)
    let redeemConsumed = false;
    let updatedRedeemCustomer: Customer | null = null;

    if (order.kode_redeem_dipakai) {
      const normalizedCode = normalizeRedeemCode(order.kode_redeem_dipakai);
      const { data: redeemCustomer, error: redeemFetchErr } = await supabase
        .from("customers")
        .select("*")
        .eq("cafe_id", cafe.id)
        .ilike("kode_redeem_aktif", normalizedCode)
        .maybeSingle<Customer>();

      if (redeemFetchErr) {
        return errorNoStore("Gagal memverifikasi kode promo saat pelunasan.", 500);
      }

      const validation = validateRedeemRecord(
        redeemCustomer,
        normalizedCode,
        getWibDateString(now)
      );

      if (!validation.valid) {
        return errorNoStore(
          `Kode promo ${normalizedCode} tidak lagi berlaku (${validation.message}). Mohon konfirmasi ke pelanggan.`,
          409,
          { reason: validation.reason }
        );
      }

      // Hanguskan kode redeem tepat saat kasir menekan Lunas/Proses
      const { data: burnedCustomer, error: burnErr } = await supabase
        .from("customers")
        .update({ status_redeem: "Terpakai" })
        .eq("id", validation.customerId)
        .eq("status_redeem", "Aktif")
        .select("*")
        .maybeSingle<Customer>();

      if (burnErr || !burnedCustomer) {
        return errorNoStore(
          `Kode promo ${normalizedCode} baru saja terpakai pada transaksi lain.`,
          409
        );
      }

      redeemConsumed = true;
      updatedRedeemCustomer = burnedCustomer;
    }

    const { data: processedOrder, error: processErr } = await supabase
      .from("orders")
      .update({
        status: "PROCESSED",
        waktu_lunas_kasir: nowIso,
      })
      .eq("id", order.id)
      .eq("status", "PENDING_PAYMENT")
      .select("*")
      .single<Order>();

    if (processErr || !processedOrder) {
      return errorNoStore("Gagal memperbarui status pesanan menjadi PROCESSED.", 500);
    }

    // Hitung & tambahkan poin pelanggan jika ada nomor WA
    let pointsEarned = 0;
    let updatedLoyaltyCustomer: Customer | null = updatedRedeemCustomer;

    if (processedOrder.customer_wa) {
      const normalizedWa = normalizePhoneNumber(processedOrder.customer_wa);
      if (normalizedWa) {
        const waHash = hashPhoneNumber(normalizedWa);
        pointsEarned = calculateEarnedPoints(
          processedOrder.total_rupiah,
          cafe.aturan_poin_per_rupiah
        );

        const primaryMenu =
          Array.isArray(processedOrder.items_json) &&
          processedOrder.items_json.length > 0
            ? processedOrder.items_json[0].nama_menu
            : null;

        const { data: existingCust } = await supabase
          .from("customers")
          .select("*")
          .eq("cafe_id", cafe.id)
          .eq("no_wa_hash", waHash)
          .maybeSingle<Customer>();

        if (existingCust) {
          const { data: savedCust } = await supabase
            .from("customers")
            .update({
              nama_panggilan:
                processedOrder.customer_name || existingCust.nama_panggilan,
              total_poin: existingCust.total_poin + pointsEarned,
              tgl_kunjungan_terakhir: nowIso,
              menu_favorit_terakhir:
                primaryMenu || existingCust.menu_favorit_terakhir,
            })
            .eq("id", existingCust.id)
            .select("*")
            .maybeSingle<Customer>();

          if (savedCust) {
            updatedLoyaltyCustomer = savedCust;
          }
        } else {
          const { data: insertedCust } = await supabase
            .from("customers")
            .insert({
              cafe_id: cafe.id,
              no_wa_hash: waHash,
              no_wa: normalizedWa,
              nama_panggilan: processedOrder.customer_name ?? null,
              total_poin: pointsEarned,
              tgl_kunjungan_terakhir: nowIso,
              menu_favorit_terakhir: primaryMenu,
              status_optin_promo: "Aktif",
              nilai_potongan: 0,
            })
            .select("*")
            .maybeSingle<Customer>();

          if (insertedCust) {
            updatedLoyaltyCustomer = insertedCust;
          }
        }
      }
    }

    // Penjadwalan RATING_40M (+40 menit) dilakukan secara eksklusif oleh n8n WF01
    // (node "Supabase Insert Job +40m Rating") agar payload_json seragam dan
    // tamu tidak pernah menerima pesan rating WhatsApp 2 kali.

    // Sync Google Sheets (Tab 4 Log_Transaksi_Rating + Tab 3 Pelanggan jika berubah) — graceful fallback
    const sheetsSync = await appendOrderToSheets({
      spreadsheetId: cafe.sheets_spreadsheet_id,
      order: processedOrder,
    });

    if (updatedLoyaltyCustomer) {
      void upsertCustomerToSheets({
        spreadsheetId: cafe.sheets_spreadsheet_id,
        customer: updatedLoyaltyCustomer,
      });
    }

    // Kirim payload lengkap ke n8n_webhook_url (WF01) secara non-blocking dengan retry 2x
    if (cafe.n8n_webhook_url) {
      void dispatchN8nWebhook({
        webhookUrl: cafe.n8n_webhook_url,
        maxRetries: 2,
        payload: {
          event: "ORDER_PROCESSED",
          event_id: `order_processed_${processedOrder.id}`,
          timestamp: nowIso,
          cafe: {
            id: cafe.id,
            slug: cafe.slug,
            nama_kafe: cafe.nama_kafe,
            link_gmaps_review: cafe.link_gmaps_review,
          },
          order: processedOrder,
          customer: updatedLoyaltyCustomer
            ? {
                id: updatedLoyaltyCustomer.id,
                nama_panggilan: updatedLoyaltyCustomer.nama_panggilan,
                no_wa: updatedLoyaltyCustomer.no_wa,
                total_poin: updatedLoyaltyCustomer.total_poin,
              }
            : null,
          points_earned: pointsEarned,
          total_points: updatedLoyaltyCustomer?.total_poin ?? pointsEarned,
          redeem_threshold: cafe.ambang_redeem_poin,
          gmaps_review_url: cafe.link_gmaps_review ?? "",
          redeem_consumed: redeemConsumed,
        },
      });
    }

    return jsonNoStore({
      ok: true,
      order: processedOrder,
      redeemConsumed,
      pointsEarned,
      scheduledJob: null,
      scheduledBy: cafe.n8n_webhook_url ? "wf01_webhook" : "none",
      sheetsSync,
      webhookQueued: Boolean(cafe.n8n_webhook_url),
    });
  } catch (err) {
    console.error("[POST /api/orders/[id]/process] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat memproses pesanan kasir.", 500);
  }
}
