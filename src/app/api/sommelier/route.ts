import { z } from "zod";
import { errorNoStore, jsonNoStore } from "@/lib/http";
import {
  checkAndConsumeSommelierQuota,
  createSupabaseQuotaStore,
  resolveDeviceKey,
} from "@/lib/quota";
import { runSommelierEngine } from "@/lib/sommelier-engine";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveEffectiveWeather } from "@/lib/weather";
import type { Cafe, MenuItem } from "@/types/database";

export const dynamic = "force-dynamic";

const SommelierRequestSchema = z.object({
  cafeSlug: z.string().trim().min(1).default("kafe-contoh"),
  moodPreset: z.string().trim().max(120).optional().nullable(),
  customNote: z.string().trim().max(400).optional().nullable(),
  deviceKey: z.string().trim().max(128).optional().nullable(),
});

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = SommelierRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return errorNoStore("Permintaan rekomendasi belum lengkap atau tidak valid.", 400, {
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { cafeSlug, moodPreset, customNote, deviceKey: explicitDeviceKey } =
      parsed.data;

    const supabase = getSupabaseAdmin();

    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select("*")
      .eq("slug", cafeSlug)
      .maybeSingle<Cafe>();

    if (cafeError) {
      return errorNoStore("Gagal memuat data kafe.", 500);
    }

    if (!cafe) {
      return errorNoStore(`Kafe "${cafeSlug}" tidak ditemukan.`, 404);
    }

    const deviceKey = resolveDeviceKey({
      explicitDeviceKey,
      cookieHeader: request.headers.get("cookie"),
      request,
    });

    const quotaStore = createSupabaseQuotaStore(supabase);
    const quotaResult = await checkAndConsumeSommelierQuota({
      deviceKey,
      store: quotaStore,
    });

    if (!quotaResult.allowed) {
      return jsonNoStore(
        {
          ok: false,
          code: "QUOTA_EXCEEDED",
          message: quotaResult.message,
          remainingQuota: 0,
          quotaLimit: quotaResult.limit,
          quotaDateWib: quotaResult.quotaDateWib,
        },
        { status: 429 }
      );
    }

    const { data: menuItems, error: menuError } = await supabase
      .from("menu_items")
      .select("*")
      .eq("cafe_id", cafe.id)
      .returns<MenuItem[]>();

    if (menuError) {
      return errorNoStore("Gagal memuat daftar menu kafe.", 500);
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

    const result = await runSommelierEngine(
      {
        cafe: {
          id: cafe.id,
          nama_kafe: cafe.nama_kafe,
          gaya_bahasa: cafe.gaya_bahasa,
        },
        menuItems: menuItems ?? [],
        activeWeather: resolvedWeather.status,
        moodPreset,
        customNote,
      },
      {
        logUsage: async (entry) => {
          await supabase.from("llm_usage_logs").insert({
            cafe_id: entry.cafe_id,
            feature: entry.feature,
            model: entry.model,
            input_tokens: entry.input_tokens,
            output_tokens: entry.output_tokens,
            cost_usd: entry.cost_usd,
            latency_ms: entry.latency_ms,
            is_fallback: entry.is_fallback,
          });
        },
      }
    );

    const response = jsonNoStore({
      ok: true,
      remainingQuota: quotaResult.remainingQuota,
      quotaLimit: quotaResult.limit,
      quotaDateWib: quotaResult.quotaDateWib,
      activeWeather: resolvedWeather.status,
      recommendations: result.recommendations,
      explanation: result.explanation,
      pairing_note: result.pairing_note,
      honest_fallback_triggered: result.honest_fallback_triggered,
    });

    response.cookies.set("atg_device_key", deviceKey, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return response;
  } catch (err) {
    console.error("[POST /api/sommelier] Unexpected error:", err);
    return errorNoStore(
      "Maaf, rekomendasi menu sedang tidak bisa dimuat saat ini. Silakan lihat daftar menu atau tanyakan langsung ke barista kami.",
      500
    );
  }
}
