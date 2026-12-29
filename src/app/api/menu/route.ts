import { z } from "zod";
import { errorNoStore, jsonNoStore } from "@/lib/http";
import { sortMenuCatalog } from "@/lib/menu-engine";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveEffectiveWeather } from "@/lib/weather";
import type { Cafe, MenuItem } from "@/types/database";

export const dynamic = "force-dynamic";

const MenuQuerySchema = z.object({
  cafe: z.string().trim().min(1).default("kafe-contoh"),
  simWeather: z.enum(["PANAS", "HUJAN_SEJUK"]).optional(),
  simPriorityId: z.string().trim().min(1).optional(),
  simOutOfStockId: z.string().trim().min(1).optional(),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = MenuQuerySchema.safeParse({
      cafe: searchParams.get("cafe") || searchParams.get("slug") || "kafe-contoh",
      simWeather: searchParams.get("simWeather") || undefined,
      simPriorityId: searchParams.get("simPriorityId") || undefined,
      simOutOfStockId: searchParams.get("simOutOfStockId") || undefined,
    });

    if (!parsed.success) {
      return errorNoStore("Parameter permintaan menu tidak valid.", 400, {
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { cafe: cafeSlug, simWeather, simPriorityId, simOutOfStockId } = parsed.data;
    const supabase = getSupabaseAdmin();

    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select("*")
      .eq("slug", cafeSlug)
      .maybeSingle<Cafe>();

    if (cafeError) {
      console.error("[GET /api/menu] Supabase cafeError:", cafeError.code, cafeError.message, cafeError.hint);
      return errorNoStore("Gagal memuat data kafe.", 500);
    }

    if (!cafe) {
      return errorNoStore(`Kafe "${cafeSlug}" tidak ditemukan.`, 404);
    }

    const { data: menuItems, error: menuError } = await supabase
      .from("menu_items")
      .select("*")
      .eq("cafe_id", cafe.id)
      .returns<MenuItem[]>();

    if (menuError) {
      console.error("[GET /api/menu] Supabase menuError:", menuError.code, menuError.message, menuError.hint);
      return errorNoStore("Gagal memuat katalog menu kafe.", 500);
    }

    const resolvedWeather = await resolveEffectiveWeather(cafe, {
      onResetOverride: async () => {
        await supabase
          .from("cafes")
          .update({
            weather_override_mode: "AUTO",
            weather_override_until: null,
          })
          .eq("id", cafe.id);
      },
      onUpdateCache: async ({ status, tempC, updatedAtIso }) => {
        await supabase
          .from("cafes")
          .update({
            weather_cache_status: status,
            weather_cache_temp_c: tempC,
            weather_cache_updated_at: updatedAtIso,
          })
          .eq("id", cafe.id);
      },
    });

    // Parameter simulasi publik hanya mengubah hasil urutan respons tanpa menyentuh DB
    const catalog = sortMenuCatalog(menuItems ?? [], resolvedWeather.status, {
      simWeather: simWeather ?? null,
      simPriorityId: simPriorityId ?? null,
      simOutOfStockId: simOutOfStockId ?? null,
    });

    return jsonNoStore({
      ok: true,
      cafe: {
        id: cafe.id,
        slug: cafe.slug,
        nama_kafe: cafe.nama_kafe,
        alamat: cafe.alamat,
        jam_buka: cafe.jam_buka,
        jam_tutup: cafe.jam_tutup,
        link_gmaps_review: cafe.link_gmaps_review,
        gaya_bahasa: cafe.gaya_bahasa,
        aturan_poin_per_rupiah: cafe.aturan_poin_per_rupiah,
        ambang_redeem_poin: cafe.ambang_redeem_poin,
      },
      weather: {
        actualStatus: resolvedWeather.status,
        effectiveStatus: catalog.effectiveWeather,
        tempC: resolvedWeather.tempC,
        source: catalog.isSimulated ? "SIMULATION" : resolvedWeather.source,
        overrideActive: resolvedWeather.overrideActive,
        overrideMode: resolvedWeather.overrideMode,
        overrideUntil: resolvedWeather.overrideUntil,
        overrideWasAutoReset: resolvedWeather.overrideWasAutoReset,
        updatedAt: resolvedWeather.updatedAt,
      },
      catalog,
    });
  } catch (err) {
    console.error("[GET /api/menu] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat memuat katalog menu.", 500);
  }
}
