import { getWibDateString } from "@/lib/http";
import type { Customer } from "@/types/database";

export type RedeemInvalidReason =
  | "NOT_FOUND"
  | "ALREADY_USED"
  | "EXPIRED"
  | "INACTIVE";

export type RedeemValidationResult =
  | {
      valid: true;
      code: string;
      discountAmount: number;
      expiresAt: string;
      customerId: string;
      customerName: string | null;
      message: string;
    }
  | {
      valid: false;
      code: string;
      reason: RedeemInvalidReason;
      message: string;
    };

export type RedeemCustomerRecord = Pick<
  Customer,
  | "id"
  | "nama_panggilan"
  | "kode_redeem_aktif"
  | "nilai_potongan"
  | "tgl_expired_redeem"
  | "status_redeem"
>;

export function normalizeRedeemCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Validasi deterministik kode redeem terhadap status ('Aktif') dan masa berlaku (today <= tgl_expired_redeem).
 */
export function validateRedeemRecord(
  customer: RedeemCustomerRecord | null,
  rawCode: string,
  todayWibDate: string = getWibDateString()
): RedeemValidationResult {
  const code = normalizeRedeemCode(rawCode);

  if (!customer || !customer.kode_redeem_aktif) {
    return {
      valid: false,
      code,
      reason: "NOT_FOUND",
      message: "Kode promo tidak ditemukan. Pastikan penulisan kode sudah benar.",
    };
  }

  if (normalizeRedeemCode(customer.kode_redeem_aktif) !== code) {
    return {
      valid: false,
      code,
      reason: "NOT_FOUND",
      message: "Kode promo tidak ditemukan. Pastikan penulisan kode sudah benar.",
    };
  }

  if (customer.status_redeem === "Terpakai") {
    return {
      valid: false,
      code,
      reason: "ALREADY_USED",
      message: "Kode promo ini sudah pernah digunakan sebelumnya.",
    };
  }

  if (customer.status_redeem === "Kedaluwarsa") {
    return {
      valid: false,
      code,
      reason: "EXPIRED",
      message: "Masa berlaku kode promo ini sudah habis.",
    };
  }

  if (customer.status_redeem !== "Aktif") {
    return {
      valid: false,
      code,
      reason: "INACTIVE",
      message: "Kode promo ini sedang tidak aktif.",
    };
  }

  if (!customer.tgl_expired_redeem || todayWibDate > customer.tgl_expired_redeem) {
    return {
      valid: false,
      code,
      reason: "EXPIRED",
      message: "Masa berlaku kode promo ini sudah kedaluwarsa.",
    };
  }

  const discountAmount = Math.max(0, Math.floor(customer.nilai_potongan));
  return {
    valid: true,
    code,
    discountAmount,
    expiresAt: customer.tgl_expired_redeem,
    customerId: customer.id,
    customerName: customer.nama_panggilan,
    message: `Kode promo valid! Potongan Rp${discountAmount.toLocaleString("id-ID")} siap diterapkan.`,
  };
}

/**
 * Hitung perolehan poin pelanggan saat transaksi lunas di kasir.
 * Default aturan_poin_per_rupiah = 10000 -> setiap kelipatan Rp10.000 mendapat 10 poin.
 */
export function calculateEarnedPoints(
  totalRupiah: number,
  aturanPoinPerRupiah: number = 10000
): number {
  if (totalRupiah <= 0 || aturanPoinPerRupiah <= 0) {
    return 0;
  }
  return Math.floor(totalRupiah / aturanPoinPerRupiah) * 10;
}
