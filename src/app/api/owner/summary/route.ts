import { errorNoStore, getWibDateString, jsonNoStore } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { Cafe } from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cafeSlug = (
      searchParams.get("cafe") ||
      searchParams.get("slug") ||
      "kafe-contoh"
    ).trim();

    const supabase = getSupabaseAdmin();
    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select(
        "id, slug, nama_kafe, alamat, jam_buka, jam_tutup, link_gmaps_review, no_wa_pemilik, aturan_poin_per_rupiah, ambang_redeem_poin, sheets_spreadsheet_id, weather_cache_status, weather_override_mode"
      )
      .eq("slug", cafeSlug)
      .maybeSingle<
        Pick<
          Cafe,
          | "id"
          | "slug"
          | "nama_kafe"
          | "alamat"
          | "jam_buka"
          | "jam_tutup"
          | "link_gmaps_review"
          | "no_wa_pemilik"
          | "aturan_poin_per_rupiah"
          | "ambang_redeem_poin"
          | "sheets_spreadsheet_id"
          | "weather_cache_status"
          | "weather_override_mode"
        >
      >();

    if (cafeError) {
      return errorNoStore("Gagal memuat ringkasan kafe.", 500);
    }
    if (!cafe) {
      return errorNoStore(`Kafe "${cafeSlug}" tidak ditemukan.`, 404);
    }

    const todayWib = getWibDateString();
    const startOfDayIso = `${todayWib}T00:00:00+07:00`;

    const [{ count: todayOrdersCount }, { count: openComplaintsCount }] =
      await Promise.all([
        supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("cafe_id", cafe.id)
          .gte("waktu_pesan", startOfDayIso),
        supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("cafe_id", cafe.id)
          .lte("skor_bintang", 3),
      ]);

    const sheetsUrl = cafe.sheets_spreadsheet_id
      ? `https://docs.google.com/spreadsheets/d/${cafe.sheets_spreadsheet_id}/edit`
      : null;

    return jsonNoStore({
      ok: true,
      cafe: {
        slug: cafe.slug,
        nama_kafe: cafe.nama_kafe,
        alamat: cafe.alamat,
        jam_buka: cafe.jam_buka,
        jam_tutup: cafe.jam_tutup,
        link_gmaps_review: cafe.link_gmaps_review,
        no_wa_pemilik: cafe.no_wa_pemilik,
        aturan_poin_per_rupiah: cafe.aturan_poin_per_rupiah,
        ambang_redeem_poin: cafe.ambang_redeem_poin,
        sheets_spreadsheet_id: cafe.sheets_spreadsheet_id,
        sheetsUrl,
      },
      stats: {
        todayOrdersCount: todayOrdersCount ?? 0,
        openComplaintsCount: openComplaintsCount ?? 0,
      },
    });
  } catch (err) {
    console.error("[GET /api/owner/summary] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat memuat panel pemilik.", 500);
  }
}
