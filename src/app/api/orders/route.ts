import { z } from "zod";
import {
  errorNoStore,
  getWibDateString,
  jsonNoStore,
  normalizePhoneNumber,
  verifyCashierPin,
} from "@/lib/http";
import { normalizeRedeemCode, validateRedeemRecord } from "@/lib/redeem";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { Cafe, Customer, MenuItem, Order, OrderItem } from "@/types/database";

export const dynamic = "force-dynamic";

const CreateOrderItemSchema = z.object({
  id_menu: z.string().trim().min(1),
  qty: z.number().int().min(1).max(99),
  catatan: z.string().trim().max(200).optional(),
});

const CreateOrderSchema = z.object({
  cafeSlug: z.string().trim().min(1).default("kafe-contoh"),
  tableNo: z.string().trim().max(32).optional().nullable(),
  sumber: z.enum(["QR", "Non-QR"]).default("QR"),
  items: z.array(CreateOrderItemSchema).min(1, "Minimal 1 item pesanan diperlukan."),
  notes: z.string().trim().max(500).optional().nullable(),
  kodeRedeem: z.string().trim().max(64).optional().nullable(),
  customerName: z.string().trim().max(120).optional().nullable(),
  customerWa: z.string().trim().max(32).optional().nullable(),
  pilihanDurasi: z.enum(["WFC", "Sebentar"]).optional().nullable(),
});

async function generateOrderCode(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  cafeId: string
): Promise<string> {
  const { data: rpcCode, error: rpcError } = await supabase.rpc(
    "next_daily_order_code",
    { p_cafe_id: cafeId }
  );

  if (!rpcError && typeof rpcCode === "string" && rpcCode.startsWith("#")) {
    return rpcCode;
  }

  // Fallback jika fungsi RPC belum terpasang di lingkungan tertentu
  const todayWib = getWibDateString();
  const startOfDayWibIso = `${todayWib}T00:00:00+07:00`;

  const { count } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("cafe_id", cafeId)
    .gte("waktu_pesan", startOfDayWibIso);

  const nextSeq = (count ?? 0) + 1;
  return `#${String(nextSeq).padStart(3, "0")}`;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cafeSlug = (searchParams.get("cafe") || "kafe-contoh").trim();
    const rawCode = searchParams.get("code")?.trim();

    const supabase = getSupabaseAdmin();
    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select(
        "id, slug, nama_kafe, cashier_pin, no_wa_barista, no_wa_pemilik, link_gmaps_review"
      )
      .eq("slug", cafeSlug)
      .maybeSingle<
        Pick<
          Cafe,
          | "id"
          | "slug"
          | "nama_kafe"
          | "cashier_pin"
          | "no_wa_barista"
          | "no_wa_pemilik"
          | "link_gmaps_review"
        >
      >();

    if (cafeError) {
      return errorNoStore("Gagal memuat data kafe.", 500);
    }
    if (!cafe) {
      return errorNoStore(`Kafe "${cafeSlug}" tidak ditemukan.`, 404);
    }

    // Mode A: Lookup 1 pesanan spesifik berdasarkan order_code (Layar 4)
    if (rawCode) {
      const normalizedCode = rawCode.startsWith("#") ? rawCode : `#${rawCode}`;
      const { data: order, error: orderError } = await supabase
        .from("orders")
        .select("*")
        .eq("cafe_id", cafe.id)
        .eq("order_code", normalizedCode)
        .order("waktu_pesan", { ascending: false })
        .limit(1)
        .maybeSingle<Order>();

      if (orderError) {
        return errorNoStore("Gagal memuat detail pesanan.", 500);
      }
      if (!order) {
        return errorNoStore(`Pesanan ${normalizedCode} tidak ditemukan.`, 404);
      }

      return jsonNoStore({
        ok: true,
        order,
        cafe: {
          slug: cafe.slug,
          nama_kafe: cafe.nama_kafe,
          no_wa_barista: cafe.no_wa_barista,
          no_wa_pemilik: cafe.no_wa_pemilik,
          link_gmaps_review: cafe.link_gmaps_review,
        },
      });
    }

    // Mode B: Daftar antrean kasir (Layar 5 — wajib x-cashier-pin)
    const cashierPinHeader = request.headers.get("x-cashier-pin");
    if (!verifyCashierPin(cashierPinHeader, cafe.cashier_pin)) {
      return errorNoStore("PIN Kasir tidak valid.", 401);
    }

    const { data: orders, error: listError } = await supabase
      .from("orders")
      .select("*")
      .eq("cafe_id", cafe.id)
      .order("waktu_pesan", { ascending: false })
      .limit(100)
      .returns<Order[]>();

    if (listError) {
      return errorNoStore("Gagal memuat antrean pesanan kasir.", 500);
    }

    return jsonNoStore({
      ok: true,
      orders: orders ?? [],
    });
  } catch (err) {
    console.error("[GET /api/orders] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat memuat pesanan.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = CreateOrderSchema.safeParse(rawBody);

    if (!parsed.success) {
      return errorNoStore("Data pesanan belum lengkap atau tidak valid.", 400, {
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const input = parsed.data;
    const supabase = getSupabaseAdmin();

    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select("id, slug, nama_kafe")
      .eq("slug", input.cafeSlug)
      .maybeSingle<Pick<Cafe, "id" | "slug" | "nama_kafe">>();

    if (cafeError) {
      return errorNoStore("Gagal memuat data kafe.", 500);
    }

    if (!cafe) {
      return errorNoStore(`Kafe "${input.cafeSlug}" tidak ditemukan.`, 404);
    }

    const requestedIds = Array.from(
      new Set(input.items.map((item) => item.id_menu.trim()))
    );

    const { data: menuRows, error: menuError } = await supabase
      .from("menu_items")
      .select("*")
      .eq("cafe_id", cafe.id)
      .in("id_menu", requestedIds)
      .returns<MenuItem[]>();

    if (menuError) {
      return errorNoStore("Gagal memverifikasi daftar menu.", 500);
    }

    const menuMap = new Map<string, MenuItem>();
    for (const row of menuRows ?? []) {
      menuMap.set(row.id_menu.toUpperCase(), row);
    }

    const resolvedItems: OrderItem[] = [];
    let subtotal = 0;

    for (const reqItem of input.items) {
      const menu = menuMap.get(reqItem.id_menu.toUpperCase());
      if (!menu) {
        return errorNoStore(
          `Menu "${reqItem.id_menu}" tidak ditemukan di katalog kafe ini.`,
          400
        );
      }

      if (menu.status_stok === "Habis") {
        return errorNoStore(
          `Maaf, stok "${menu.nama_menu}" sedang habis. Silakan pilih menu lain.`,
          400
        );
      }

      const itemSubtotal = menu.harga * reqItem.qty;
      subtotal += itemSubtotal;

      resolvedItems.push({
        id_menu: menu.id_menu,
        nama_menu: menu.nama_menu,
        qty: reqItem.qty,
        harga_satuan: menu.harga,
        subtotal: itemSubtotal,
        ...(reqItem.catatan ? { catatan: reqItem.catatan } : {}),
      });
    }

    // Validasi Redeem Code (HANYA kalkulasi potongan — TIDAK menghanguskan kode sebelum lunas di kasir)
    let discountAmount = 0;
    let appliedRedeemCode: string | null = null;

    if (input.kodeRedeem && input.kodeRedeem.trim().length > 0) {
      const normalizedCode = normalizeRedeemCode(input.kodeRedeem);
      const { data: customer, error: redeemError } = await supabase
        .from("customers")
        .select(
          "id, nama_panggilan, kode_redeem_aktif, nilai_potongan, tgl_expired_redeem, status_redeem"
        )
        .eq("cafe_id", cafe.id)
        .ilike("kode_redeem_aktif", normalizedCode)
        .maybeSingle<
          Pick<
            Customer,
            | "id"
            | "nama_panggilan"
            | "kode_redeem_aktif"
            | "nilai_potongan"
            | "tgl_expired_redeem"
            | "status_redeem"
          >
        >();

      if (redeemError) {
        return errorNoStore("Gagal memeriksa kode promo.", 500);
      }

      const validation = validateRedeemRecord(
        customer,
        normalizedCode,
        getWibDateString()
      );

      if (!validation.valid) {
        return errorNoStore(validation.message, 400, {
          reason: validation.reason,
        });
      }

      discountAmount = Math.min(subtotal, validation.discountAmount);
      appliedRedeemCode = validation.code;
    }

    const totalRupiah = Math.max(0, subtotal - discountAmount);
    const orderCode = await generateOrderCode(supabase, cafe.id);
    const normalizedWa = input.customerWa
      ? normalizePhoneNumber(input.customerWa) || null
      : null;

    // Status WAJIB PENDING_PAYMENT: tidak memicu dapur & tidak menghanguskan kode redeem
    const { data: createdOrder, error: insertError } = await supabase
      .from("orders")
      .insert({
        cafe_id: cafe.id,
        order_code: orderCode,
        table_no: input.tableNo ?? null,
        sumber: input.sumber,
        items_json: resolvedItems,
        notes: input.notes ?? null,
        subtotal,
        discount_amount: discountAmount,
        total_rupiah: totalRupiah,
        kode_redeem_dipakai: appliedRedeemCode,
        customer_name: input.customerName ?? null,
        customer_wa: normalizedWa,
        pilihan_durasi: input.pilihanDurasi ?? null,
        status: "PENDING_PAYMENT",
      })
      .select("*")
      .single<Order>();

    if (insertError || !createdOrder) {
      return errorNoStore("Gagal membuat pesanan baru.", 500);
    }

    return jsonNoStore(
      {
        ok: true,
        order: createdOrder,
        message: `Pesanan ${createdOrder.order_code} berhasil dicatat. Silakan lakukan pembayaran langsung di meja kasir.`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/orders] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat membuat pesanan.", 500);
  }
}
