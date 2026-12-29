import crypto from "node:crypto";
import { NextResponse } from "next/server";

export const NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export function jsonNoStore<T>(data: T, init?: ResponseInit): NextResponse<T> {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", NO_STORE_HEADERS["Cache-Control"]);
  return NextResponse.json(data, {
    ...init,
    headers,
  });
}

export function errorNoStore(
  message: string,
  status: number,
  extra?: Record<string, unknown>
): NextResponse {
  return jsonNoStore(
    {
      ok: false,
      error: message,
      ...(extra ?? {}),
    },
    { status }
  );
}

/**
 * Kembalikan tanggal WIB (Asia/Jakarta) dalam format YYYY-MM-DD.
 */
export function getWibDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

/**
 * Verifikasi PIN Kasir secara aman (constant-time comparison).
 */
export function verifyCashierPin(
  providedPin: string | null | undefined,
  expectedPin: string
): boolean {
  if (!providedPin || !expectedPin) {
    return false;
  }

  const a = Buffer.from(providedPin.trim(), "utf8");
  const b = Buffer.from(expectedPin.trim(), "utf8");
  if (a.length !== b.length) {
    return false;
  }

  return crypto.timingSafeEqual(a, b);
}

/**
 * Normalisasi nomor WhatsApp ke format digit internasional Indonesia (628...).
 */
export function normalizePhoneNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D+/g, "");
  if (!digits) {
    return "";
  }
  if (digits.startsWith("0")) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith("8")) {
    return `62${digits}`;
  }
  return digits;
}

/**
 * Hash SHA-256 nomor WA untuk lookup dan privasi.
 */
export function hashPhoneNumber(normalizedPhone: string): string {
  return crypto.createHash("sha256").update(normalizedPhone).digest("hex");
}

/**
 * Ambil alamat IP klien dari header standar proxy / Next.js.
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}
