import { getWibDateString, jsonNoStore } from "@/lib/http";
import {
  createSupabaseQuotaStore,
  MAX_DAILY_SOMMELIER_QUOTA,
  resolveDeviceKey,
} from "@/lib/quota";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const explicitDeviceKey = searchParams.get("deviceKey");
  const quotaDateWib = getWibDateString();

  if (!isSupabaseConfigured()) {
    return jsonNoStore({
      ok: true,
      remainingQuota: MAX_DAILY_SOMMELIER_QUOTA,
      used: 0,
      limit: MAX_DAILY_SOMMELIER_QUOTA,
      quotaDateWib,
    });
  }

  try {
    const deviceKey = resolveDeviceKey({
      explicitDeviceKey,
      cookieHeader: request.headers.get("cookie"),
      request,
    });

    const supabase = getSupabaseAdmin();
    const store = createSupabaseQuotaStore(supabase);
    const used = await store.getCount(deviceKey, quotaDateWib);
    const remainingQuota = Math.max(0, MAX_DAILY_SOMMELIER_QUOTA - used);

    return jsonNoStore({
      ok: true,
      remainingQuota,
      used,
      limit: MAX_DAILY_SOMMELIER_QUOTA,
      quotaDateWib,
    });
  } catch {
    return jsonNoStore({
      ok: true,
      remainingQuota: MAX_DAILY_SOMMELIER_QUOTA,
      used: 0,
      limit: MAX_DAILY_SOMMELIER_QUOTA,
      quotaDateWib,
    });
  }
}
