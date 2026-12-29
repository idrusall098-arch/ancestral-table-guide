import type { Cafe, WeatherOverrideMode, WeatherStatus } from "@/types/database";

export const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 menit
export const WEATHER_OVERRIDE_DURATION_MS = 3 * 60 * 60 * 1000; // 3 jam

export interface OpenMeteoCurrentResponse {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
  };
}

export interface ManualOverrideEvaluation {
  isOverrideActive: boolean;
  shouldResetToAuto: boolean;
  effectiveMode: WeatherOverrideMode;
  overrideUntil: string | null;
}

export interface ResolvedWeather {
  status: WeatherStatus;
  tempC: number | null;
  source: "MANUAL_OVERRIDE" | "CACHE" | "OPEN_METEO" | "CACHE_FALLBACK";
  overrideActive: boolean;
  overrideMode: WeatherOverrideMode;
  overrideUntil: string | null;
  overrideWasAutoReset: boolean;
  updatedAt: string | null;
}

export interface WeatherResolverDeps {
  now?: Date;
  fetchFn?: typeof fetch;
  onResetOverride?: () => Promise<void>;
  onUpdateCache?: (payload: {
    status: WeatherStatus;
    tempC: number;
    updatedAtIso: string;
  }) => Promise<void>;
}

/**
 * Pemetaan deterministik data Open-Meteo (WMO weather code + suhu °C) ke 3 status kafe:
 * - HUJAN_SEJUK: kode cuaca hujan/gerimis/mendung/kabut/badai ATAU suhu <= 25°C
 * - PANAS: suhu >= 30°C & kondisi cerah/berawan ringan (WMO 0, 1, 2)
 * - NETRAL: kondisi lainnya
 */
export function mapOpenMeteoToWeatherStatus(
  tempC: number,
  weatherCode: number
): WeatherStatus {
  const isRainOrOvercast =
    weatherCode === 3 ||
    weatherCode === 45 ||
    weatherCode === 48 ||
    (weatherCode >= 51 && weatherCode <= 99);

  if (isRainOrOvercast || tempC <= 25) {
    return "HUJAN_SEJUK";
  }

  const isClearOrPartlyCloudy =
    weatherCode === 0 || weatherCode === 1 || weatherCode === 2;

  if (tempC >= 30 && isClearOrPartlyCloudy) {
    return "PANAS";
  }

  return "NETRAL";
}

/**
 * Evaluasi apakah Koreksi Manual Barista masih berlaku (< 3 jam) atau harus auto-reset ke AUTO.
 */
export function evaluateManualWeatherOverride(
  mode: WeatherOverrideMode,
  overrideUntil: string | null,
  now: Date = new Date()
): ManualOverrideEvaluation {
  if (mode === "AUTO") {
    return {
      isOverrideActive: false,
      shouldResetToAuto: false,
      effectiveMode: "AUTO",
      overrideUntil: null,
    };
  }

  if (!overrideUntil) {
    return {
      isOverrideActive: false,
      shouldResetToAuto: true,
      effectiveMode: "AUTO",
      overrideUntil: null,
    };
  }

  const untilMs = new Date(overrideUntil).getTime();
  if (Number.isNaN(untilMs) || now.getTime() >= untilMs) {
    return {
      isOverrideActive: false,
      shouldResetToAuto: true,
      effectiveMode: "AUTO",
      overrideUntil: null,
    };
  }

  return {
    isOverrideActive: true,
    shouldResetToAuto: false,
    effectiveMode: mode,
    overrideUntil,
  };
}

/**
 * Hitung timestamp batas waktu 3 jam untuk koreksi manual barista.
 */
export function computeWeatherOverrideUntil(now: Date = new Date()): string {
  return new Date(now.getTime() + WEATHER_OVERRIDE_DURATION_MS).toISOString();
}

/**
 * Cek apakah cache cuaca 30 menit masih segar.
 */
export function isWeatherCacheFresh(
  updatedAtIso: string | null,
  now: Date = new Date()
): boolean {
  if (!updatedAtIso) {
    return false;
  }
  const updatedMs = new Date(updatedAtIso).getTime();
  if (Number.isNaN(updatedMs)) {
    return false;
  }
  return now.getTime() - updatedMs < WEATHER_CACHE_TTL_MS;
}

/**
 * Tarik cuaca live dari Open-Meteo API (gratis, tanpa API key).
 */
export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number,
  fetchFn: typeof fetch = fetch
): Promise<{ status: WeatherStatus; tempC: number; weatherCode: number }> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("current", "temperature_2m,weather_code");
  url.searchParams.set("timezone", "Asia/Jakarta");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);

  try {
    const response = await fetchFn(url.toString(), {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }

    const json = (await response.json()) as OpenMeteoCurrentResponse;
    const tempC = json.current?.temperature_2m;
    const weatherCode = json.current?.weather_code;

    if (typeof tempC !== "number" || typeof weatherCode !== "number") {
      throw new Error("Respons Open-Meteo tidak memiliki temperature_2m / weather_code");
    }

    return {
      status: mapOpenMeteoToWeatherStatus(tempC, weatherCode),
      tempC,
      weatherCode,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Selesaikan status cuaca aktif kafe dengan aturan:
 * 1) Koreksi Manual Barista (maks 3 jam, otomatis kembali ke AUTO setelah lewat)
 * 2) Cache 30 menit di Supabase
 * 3) Tarik Open-Meteo jika cache > 30 menit (fallback aman ke cache jika gagal)
 */
export async function resolveEffectiveWeather(
  cafe: Pick<
    Cafe,
    | "lat_koordinat"
    | "lon_koordinat"
    | "weather_cache_status"
    | "weather_cache_temp_c"
    | "weather_cache_updated_at"
    | "weather_override_mode"
    | "weather_override_until"
  >,
  deps: WeatherResolverDeps = {}
): Promise<ResolvedWeather> {
  const now = deps.now ?? new Date();
  const fetchFn = deps.fetchFn ?? fetch;

  const overrideEval = evaluateManualWeatherOverride(
    cafe.weather_override_mode,
    cafe.weather_override_until,
    now
  );

  if (overrideEval.isOverrideActive && overrideEval.effectiveMode !== "AUTO") {
    return {
      status: overrideEval.effectiveMode,
      tempC: cafe.weather_cache_temp_c,
      source: "MANUAL_OVERRIDE",
      overrideActive: true,
      overrideMode: overrideEval.effectiveMode,
      overrideUntil: overrideEval.overrideUntil,
      overrideWasAutoReset: false,
      updatedAt: cafe.weather_cache_updated_at,
    };
  }

  let overrideWasAutoReset = false;
  if (overrideEval.shouldResetToAuto) {
    overrideWasAutoReset = true;
    if (deps.onResetOverride) {
      await deps.onResetOverride();
    }
  }

  if (isWeatherCacheFresh(cafe.weather_cache_updated_at, now)) {
    return {
      status: cafe.weather_cache_status,
      tempC: cafe.weather_cache_temp_c,
      source: "CACHE",
      overrideActive: false,
      overrideMode: "AUTO",
      overrideUntil: null,
      overrideWasAutoReset,
      updatedAt: cafe.weather_cache_updated_at,
    };
  }

  try {
    const live = await fetchOpenMeteoWeather(
      cafe.lat_koordinat,
      cafe.lon_koordinat,
      fetchFn
    );
    const updatedAtIso = now.toISOString();

    if (deps.onUpdateCache) {
      await deps.onUpdateCache({
        status: live.status,
        tempC: live.tempC,
        updatedAtIso,
      });
    }

    return {
      status: live.status,
      tempC: live.tempC,
      source: "OPEN_METEO",
      overrideActive: false,
      overrideMode: "AUTO",
      overrideUntil: null,
      overrideWasAutoReset,
      updatedAt: updatedAtIso,
    };
  } catch (err) {
    console.warn(
      `[WeatherEngine] Gagal menarik Open-Meteo, memakai cache terakhir: ${
        err instanceof Error ? err.message : String(err)
      }`
    );

    return {
      status: cafe.weather_cache_status,
      tempC: cafe.weather_cache_temp_c,
      source: "CACHE_FALLBACK",
      overrideActive: false,
      overrideMode: "AUTO",
      overrideUntil: null,
      overrideWasAutoReset,
      updatedAt: cafe.weather_cache_updated_at,
    };
  }
}
