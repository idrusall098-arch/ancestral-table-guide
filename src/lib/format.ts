import type { WeatherStatus } from "@/types/database";

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `Rp${safe.toLocaleString("id-ID")}`;
}

export function formatOrderCodeForUrl(orderCode: string): string {
  return encodeURIComponent(orderCode.replace(/^#/, ""));
}

export function normalizeOrderCodeFromUrl(rawParam: string): string {
  const decoded = decodeURIComponent(rawParam).trim();
  return decoded.startsWith("#") ? decoded : `#${decoded}`;
}

export function getWeatherGreeting(
  status: WeatherStatus,
  tempC?: number | null
): {
  label: string;
  greeting: string;
  badgeClass: string;
} {
  const tempText =
    typeof tempC === "number" ? ` (${Math.round(tempC)}°C)` : "";

  if (status === "PANAS") {
    return {
      label: `Cuaca Cerah & Panas${tempText}`,
      greeting: "Hari sedang terik — sajian dingin & segar kami siapkan paling depan untuk Anda.",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }

  if (status === "HUJAN_SEJUK") {
    return {
      label: `Cuaca Hujan / Teduh${tempText}`,
      greeting: "Suasana sedang sejuk — minuman hangat & camilan nyaman siap menemani waktu Anda.",
      badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    };
  }

  return {
    label: `Cuaca Nyaman${tempText}`,
    greeting: "Selamat datang — silakan jelajahi pilihan spesial hari ini dan sajian favorit kafe.",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  };
}

export function buildWhatsAppLink(phone: string | null | undefined, message: string): string {
  const digits = (phone ?? "6281200000001").replace(/\D+/g, "");
  const normalized = digits.startsWith("0")
    ? `62${digits.slice(1)}`
    : digits || "6281200000001";
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function getOrCreateDeviceKey(): string {
  if (typeof window === "undefined") {
    return "web-preview";
  }
  const storageKey = "atg_device_key_v1";
  const existing = window.localStorage.getItem(storageKey);
  if (existing && existing.length >= 6) {
    return existing;
  }
  const generated = `dev-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
  window.localStorage.setItem(storageKey, generated);
  return generated;
}

export function formatShortTimeWib(isoString: string | null | undefined): string {
  if (!isoString) return "-";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}
