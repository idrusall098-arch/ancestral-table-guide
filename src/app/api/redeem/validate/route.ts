import { z } from "zod";
import { errorNoStore, getWibDateString, jsonNoStore } from "@/lib/http";
import { normalizeRedeemCode, validateRedeemRecord } from "@/lib/redeem";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { Cafe, Customer } from "@/types/database";

export const dynamic = "force-dynamic";

const ValidateRedeemSchema = z.object({
  cafeSlug: z.string().trim().min(1).default("kafe-contoh"),
  code: z.string().trim().min(2).max(64),
});

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = ValidateRedeemSchema.safeParse(rawBody);

    if (!parsed.success) {
      return errorNoStore("Format kode promo tidak valid.", 400, {
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { cafeSlug, code } = parsed.data;
    const normalizedCode = normalizeRedeemCode(code);
    const supabase = getSupabaseAdmin();

    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select("id, slug")
      .eq("slug", cafeSlug)
      .maybeSingle<Pick<Cafe, "id" | "slug">>();

    if (cafeError) {
      return errorNoStore("Gagal memuat data kafe.", 500);
    }

    if (!cafe) {
      return errorNoStore(`Kafe "${cafeSlug}" tidak ditemukan.`, 404);
    }

    const { data: customer, error: customerError } = await supabase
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

    if (customerError) {
      return errorNoStore("Gagal memvalidasi kode promo.", 500);
    }

    const todayWib = getWibDateString();
    const validation = validateRedeemRecord(customer, normalizedCode, todayWib);

    if (!validation.valid) {
      return jsonNoStore(
        {
          ok: false,
          valid: false,
          code: validation.code,
          reason: validation.reason,
          message: validation.message,
        },
        { status: 400 }
      );
    }

    return jsonNoStore({
      ok: true,
      valid: true,
      code: validation.code,
      discountAmount: validation.discountAmount,
      expiresAt: validation.expiresAt,
      customerName: validation.customerName,
      message: validation.message,
    });
  } catch (err) {
    console.error("[POST /api/redeem/validate] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat memeriksa kode promo.", 500);
  }
}
