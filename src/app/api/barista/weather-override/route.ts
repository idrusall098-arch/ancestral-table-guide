import { z } from "zod";
import { errorNoStore, jsonNoStore, verifyCashierPin } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase";
import { computeWeatherOverrideUntil } from "@/lib/weather";
import type { Cafe } from "@/types/database";

export const dynamic = "force-dynamic";

const WeatherOverrideSchema = z.object({
  cafeSlug: z.string().trim().min(1).default("kafe-contoh"),
  mode: z.enum(["AUTO", "PANAS", "HUJAN_SEJUK"]),
});

export async function POST(request: Request) {
  try {
    const cashierPinHeader = request.headers.get("x-cashier-pin");
    if (!cashierPinHeader) {
      return errorNoStore("Header x-cashier-pin wajib disertakan.", 401);
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = WeatherOverrideSchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorNoStore("Mode koreksi cuaca tidak valid.", 400, {
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { cafeSlug, mode } = parsed.data;
    const supabase = getSupabaseAdmin();

    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select("id, slug, cashier_pin, weather_cache_status")
      .eq("slug", cafeSlug)
      .maybeSingle<
        Pick<Cafe, "id" | "slug" | "cashier_pin" | "weather_cache_status">
      >();

    if (cafeError) {
      return errorNoStore("Gagal memuat profil kafe.", 500);
    }

    if (!cafe) {
      return errorNoStore(`Kafe "${cafeSlug}" tidak ditemukan.`, 404);
    }

    if (!verifyCashierPin(cashierPinHeader, cafe.cashier_pin)) {
      return errorNoStore("PIN Kasir salah.", 401);
    }

    const now = new Date();
    const overrideUntil =
      mode === "AUTO" ? null : computeWeatherOverrideUntil(now);

    const { data: updatedCafe, error: updateError } = await supabase
      .from("cafes")
      .update({
        weather_override_mode: mode,
        weather_override_until: overrideUntil,
      })
      .eq("id", cafe.id)
      .select(
        "id, slug, weather_cache_status, weather_override_mode, weather_override_until"
      )
      .single<
        Pick<
          Cafe,
          | "id"
          | "slug"
          | "weather_cache_status"
          | "weather_override_mode"
          | "weather_override_until"
        >
      >();

    if (updateError || !updatedCafe) {
      return errorNoStore("Gagal menyimpan koreksi cuaca manual.", 500);
    }

    return jsonNoStore({
      ok: true,
      cafeSlug: updatedCafe.slug,
      weatherOverrideMode: updatedCafe.weather_override_mode,
      weatherOverrideUntil: updatedCafe.weather_override_until,
      effectiveWeather:
        updatedCafe.weather_override_mode === "AUTO"
          ? updatedCafe.weather_cache_status
          : updatedCafe.weather_override_mode,
      message:
        mode === "AUTO"
          ? "Mode cuaca dikembalikan ke otomatis."
          : `Mode cuaca manual "${mode}" aktif selama 3 jam hingga ${overrideUntil}.`,
    });
  } catch (err) {
    console.error("[POST /api/barista/weather-override] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat mengatur koreksi cuaca manual.", 500);
  }
}
