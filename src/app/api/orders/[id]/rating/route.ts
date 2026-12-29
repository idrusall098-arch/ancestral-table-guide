import { z } from "zod";
import { errorNoStore, jsonNoStore } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { Cafe, Order } from "@/types/database";

export const dynamic = "force-dynamic";

const SubmitRatingSchema = z.object({
  skorBintang: z.number().int().min(1).max(5),
  alasanKeluhan: z.string().trim().max(1000).optional().nullable(),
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

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = SubmitRatingSchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorNoStore("Penilaian bintang harus antara 1 sampai 5.", 400);
    }

    const { skorBintang, alasanKeluhan } = parsed.data;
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

    const { data: cafe } = await supabase
      .from("cafes")
      .select("id, slug, nama_kafe, link_gmaps_review, no_wa_pemilik")
      .eq("id", order.cafe_id)
      .maybeSingle<
        Pick<Cafe, "id" | "slug" | "nama_kafe" | "link_gmaps_review" | "no_wa_pemilik">
      >();

    const isComplaint = skorBintang <= 3;
    const statusTindakLanjut = isComplaint
      ? "Menunggu Tindak Lanjut Tim Kafe"
      : "Ulasan Positif Diterima";

    const { data: updatedOrder, error: updateError } = await supabase
      .from("orders")
      .update({
        skor_bintang: skorBintang,
        alasan_keluhan: isComplaint ? alasanKeluhan ?? null : null,
        status_tindak_lanjut: statusTindakLanjut,
      })
      .eq("id", order.id)
      .select("*")
      .single<Order>();

    if (updateError || !updatedOrder) {
      return errorNoStore("Gagal menyimpan penilaian Anda.", 500);
    }

    return jsonNoStore({
      ok: true,
      order: updatedOrder,
      shieldTriggered: isComplaint,
      reviewUrl: !isComplaint ? cafe?.link_gmaps_review ?? null : null,
      message: isComplaint
        ? "Terima kasih atas masukan jujur Anda. Tim kafe kami akan segera menindaklanjuti secara langsung."
        : "Terima kasih banyak atas apresiasi Anda!",
    });
  } catch (err) {
    console.error("[POST /api/orders/[id]/rating] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat menyimpan penilaian.", 500);
  }
}
