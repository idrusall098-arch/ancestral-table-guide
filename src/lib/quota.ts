import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getClientIp, getWibDateString } from "@/lib/http";

export const MAX_DAILY_SOMMELIER_QUOTA = 5;

export const QUOTA_EXCEEDED_MESSAGE =
  "Sisa sesi coba hari ini sudah terpakai semua. Ingin menguji ANCESTRAL TABLE GUIDE memakai daftar menu asli kafe Anda selama 7 hari?";

export interface QuotaCheckResult {
  allowed: boolean;
  used: number;
  limit: number;
  remainingQuota: number;
  quotaDateWib: string;
  message?: string;
}

export interface QuotaStore {
  getCount(deviceKey: string, quotaDateWib: string): Promise<number>;
  incrementCount(deviceKey: string, quotaDateWib: string): Promise<number>;
}

/**
 * Store in-memory untuk pengujian deterministik (unit test).
 */
export class InMemoryQuotaStore implements QuotaStore {
  private readonly counts = new Map<string, number>();

  private key(deviceKey: string, quotaDateWib: string): string {
    return `${deviceKey}::${quotaDateWib}`;
  }

  async getCount(deviceKey: string, quotaDateWib: string): Promise<number> {
    return this.counts.get(this.key(deviceKey, quotaDateWib)) ?? 0;
  }

  async incrementCount(deviceKey: string, quotaDateWib: string): Promise<number> {
    const k = this.key(deviceKey, quotaDateWib);
    const next = (this.counts.get(k) ?? 0) + 1;
    this.counts.set(k, next);
    return next;
  }
}

/**
 * Store Supabase memakai tabel demo_quotas (reset otomatis berdasarkan quota_date_wib).
 */
export function createSupabaseQuotaStore(supabase: SupabaseClient): QuotaStore {
  return {
    async getCount(deviceKey: string, quotaDateWib: string): Promise<number> {
      const { data, error } = await supabase
        .from("demo_quotas")
        .select("web_sommelier_count")
        .eq("device_key", deviceKey)
        .eq("quota_date_wib", quotaDateWib)
        .maybeSingle();

      if (error) {
        throw new Error(`Gagal memeriksa kuota harian: ${error.message}`);
      }

      return data?.web_sommelier_count ?? 0;
    },

    async incrementCount(deviceKey: string, quotaDateWib: string): Promise<number> {
      const current = await this.getCount(deviceKey, quotaDateWib);
      const nextCount = current + 1;

      const { error } = await supabase.from("demo_quotas").upsert(
        {
          device_key: deviceKey,
          quota_date_wib: quotaDateWib,
          web_sommelier_count: nextCount,
        },
        {
          onConflict: "device_key,quota_date_wib",
        }
      );

      if (error) {
        throw new Error(`Gagal memperbarui kuota harian: ${error.message}`);
      }

      return nextCount;
    },
  };
}

/**
 * Bentuk device_key stabil dari payload/cookie dengan fallback IP + User-Agent.
 */
export function resolveDeviceKey(params: {
  explicitDeviceKey?: string | null;
  cookieHeader?: string | null;
  request?: Request;
}): string {
  const cleanedExplicit = params.explicitDeviceKey?.trim();
  if (cleanedExplicit && cleanedExplicit.length >= 4) {
    return cleanedExplicit.slice(0, 128);
  }

  if (params.cookieHeader) {
    const match = params.cookieHeader.match(/(?:^|;\s*)atg_device_key=([^;]+)/);
    if (match?.[1]) {
      return decodeURIComponent(match[1]).trim().slice(0, 128);
    }
  }

  if (params.request) {
    const ip = getClientIp(params.request);
    const ua = params.request.headers.get("user-agent") ?? "unknown";
    const hash = crypto
      .createHash("sha256")
      .update(`${ip}|${ua}`)
      .digest("hex")
      .slice(0, 24);
    return `ip-${hash}`;
  }

  return "anon-default-device";
}

/**
 * Periksa dan konsumsi 1 kuota sesi AI Sommelier (maks 5x/hari/perangkat, reset 00:00 WIB).
 */
export async function checkAndConsumeSommelierQuota(params: {
  deviceKey: string;
  store: QuotaStore;
  now?: Date;
  limit?: number;
}): Promise<QuotaCheckResult> {
  const limit = params.limit ?? MAX_DAILY_SOMMELIER_QUOTA;
  const quotaDateWib = getWibDateString(params.now ?? new Date());
  const currentCount = await params.store.getCount(params.deviceKey, quotaDateWib);

  if (currentCount >= limit) {
    return {
      allowed: false,
      used: currentCount,
      limit,
      remainingQuota: 0,
      quotaDateWib,
      message: QUOTA_EXCEEDED_MESSAGE,
    };
  }

  const nextCount = await params.store.incrementCount(
    params.deviceKey,
    quotaDateWib
  );

  return {
    allowed: true,
    used: nextCount,
    limit,
    remainingQuota: Math.max(0, limit - nextCount),
    quotaDateWib,
  };
}
