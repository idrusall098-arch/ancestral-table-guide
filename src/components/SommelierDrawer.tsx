"use client";

import { useState } from "react";
import { buildWhatsAppLink, formatRupiah } from "@/lib/format";

export interface SommelierRecommendation {
  id_menu: string;
  nama_menu: string;
  kategori: string;
  harga: number;
  catatan_alergen: string | null;
  reason: string;
}

interface SommelierApiResponse {
  ok: boolean;
  code?: string;
  message?: string;
  error?: string;
  remainingQuota?: number;
  quotaLimit?: number;
  recommendations?: SommelierRecommendation[];
  explanation?: string;
  pairing_note?: string;
  honest_fallback_triggered?: boolean;
}

const MOOD_PRESETS = [
  "Butuh Fokus",
  "Ingin yang Segar",
  "Teman Ngemil",
  "Lambung Sensitif",
] as const;

interface SommelierDrawerProps {
  open: boolean;
  onClose: () => void;
  cafeSlug: string;
  cafeName: string;
  deviceKey: string;
  remainingQuota: number;
  quotaLimit: number;
  onQuotaUpdate: (remaining: number, limit: number) => void;
  onAddMenuById: (idMenu: string) => void;
}

export default function SommelierDrawer({
  open,
  onClose,
  cafeSlug,
  cafeName,
  deviceKey,
  remainingQuota,
  quotaLimit,
  onQuotaUpdate,
  onAddMenuById,
}: SommelierDrawerProps) {
  const [selectedMood, setSelectedMood] = useState<string>("Butuh Fokus");
  const [customNote, setCustomNote] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [quotaExhaustedMsg, setQuotaExhaustedMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    recommendations: SommelierRecommendation[];
    explanation: string;
    pairing_note: string;
    honest_fallback_triggered: boolean;
  } | null>(null);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const trialLink = buildWhatsAppLink(
    "6281200000001",
    `Halo Ancestral, saya sudah mencoba demo di ${cafeName} dan ingin menjadwalkan uji coba terpandu 7 hari dengan daftar menu asli kafe kami.`
  );
  const customLink = buildWhatsAppLink(
    "6281200000001",
    `Halo Ancestral Studio, saya ingin berdiskusi tentang kebutuhan Ancestral Custom untuk kafe kami.`
  );

  const handleAsk = async () => {
    setSubmitting(true);
    setErrorText(null);
    setQuotaExhaustedMsg(null);

    try {
      const res = await fetch("/api/sommelier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeSlug,
          moodPreset: selectedMood,
          customNote: customNote.trim() || undefined,
          deviceKey,
        }),
      });

      const data = (await res.json()) as SommelierApiResponse;

      if (typeof data.remainingQuota === "number") {
        onQuotaUpdate(data.remainingQuota, data.quotaLimit ?? quotaLimit);
      }

      if (res.status === 429 || data.code === "QUOTA_EXCEEDED") {
        setQuotaExhaustedMsg(
          data.message ??
            "Sisa sesi coba hari ini sudah terpakai semua. Ingin menguji ANCESTRAL TABLE GUIDE memakai daftar menu asli kafe Anda selama 7 hari?"
        );
        setResult(null);
        return;
      }

      if (!res.ok || !data.ok) {
        setErrorText(
          data.error ??
            data.message ??
            "Saran sajian belum dapat dimuat saat ini. Silakan coba lagi atau tanyakan langsung ke barista kami."
        );
        return;
      }

      setResult({
        recommendations: data.recommendations ?? [],
        explanation: data.explanation ?? "",
        pairing_note: data.pairing_note ?? "",
        honest_fallback_triggered: Boolean(data.honest_fallback_triggered),
      });
    } catch {
      setErrorText(
        "Koneksi terganggu. Silakan coba lagi atau konfirmasi langsung ke barista kami."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAdd = (idMenu: string) => {
    onAddMenuById(idMenu);
    setAddedIds((prev) => ({ ...prev, [idMenu]: true }));
    setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [idMenu]: false }));
    }, 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bantu Pilihkan Sajian"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#2F5BFF]">
              Saran Paduan Sajian
            </p>
            <h2 className="text-lg font-bold text-[#0F172A]">
              Bantu Pilihkan Sajian
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Sisa Sesi Coba Hari Ini:{" "}
              <span className="font-bold text-[#2F5BFF]">
                {remainingQuota}/{quotaLimit}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Pilihan Suasana &amp; Selera Anda
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {MOOD_PRESETS.map((preset) => {
                const active = selectedMood === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSelectedMood(preset)}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? "border-[#2F5BFF] bg-[#2F5BFF] text-white shadow-sm"
                        : "border-slate-200 bg-white text-[#0F172A] hover:border-[#2F5BFF]/60"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="sommelier-note"
              className="block text-xs font-semibold text-slate-700"
            >
              Catatan singkat (opsional)
            </label>
            <input
              id="sommelier-note"
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Contoh: tidak terlalu manis, tanpa susu sapi, atau ingin makanan hangat"
              maxLength={300}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#2F5BFF] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleAsk}
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-[#2F5BFF] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#2148DB] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? "Sedang menyiapkan saran sajian..."
              : "Tampilkan Saran Paduan Sajian"}
          </button>

          {/* Kuota Habis (Percobaan ke-6) */}
          {quotaExhaustedMsg && (
            <div className="rounded-2xl border border-[#2F5BFF]/30 bg-[#2F5BFF]/5 p-4">
              <p className="text-sm font-semibold leading-relaxed text-[#0F172A]">
                {quotaExhaustedMsg}
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <a
                  href={trialLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl bg-[#2F5BFF] px-4 py-2 text-center text-xs font-bold text-white hover:bg-[#2148DB]"
                >
                  Jadwalkan Uji Coba Terpandu
                </a>
                <a
                  href={customLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-center text-xs font-bold text-[#0F172A] hover:border-[#2F5BFF]"
                >
                  Diskusi Ancestral Custom
                </a>
              </div>
            </div>
          )}

          {/* Error umum */}
          {errorText && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
              {errorText}
            </div>
          )}

          {/* Hasil Rekomendasi */}
          {result && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              {result.honest_fallback_triggered && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                  Konfirmasi Langsung ke Barista Kami — untuk kepastian bahan
                  khusus, alergen, atau kebutuhan diet tertentu, tim barista di
                  meja kasir siap membantu mengecek langsung.
                </div>
              )}

              {result.explanation && (
                <p className="text-sm leading-relaxed text-[#0F172A]">
                  {result.explanation}
                </p>
              )}

              <div className="space-y-2.5">
                {result.recommendations.map((rec) => (
                  <div
                    key={rec.id_menu}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-[#0F172A]">
                          {rec.nama_menu}
                        </p>
                        <p className="text-xs font-semibold text-[#2F5BFF]">
                          {formatRupiah(rec.harga)} • {rec.kategori}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickAdd(rec.id_menu)}
                        className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition ${
                          addedIds[rec.id_menu]
                            ? "bg-emerald-600 text-white"
                            : "bg-[#2F5BFF] text-white hover:bg-[#2148DB]"
                        }`}
                      >
                        {addedIds[rec.id_menu]
                          ? "Ditambahkan ✓"
                          : "+ Tambah ke Keranjang"}
                      </button>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {rec.reason}
                    </p>
                    {rec.catatan_alergen && (
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        Info bahan: {rec.catatan_alergen}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {result.pairing_note && (
                <div className="rounded-xl border border-[#2F5BFF]/20 bg-white px-3.5 py-2.5 text-xs text-slate-700">
                  <span className="font-bold text-[#2F5BFF]">
                    Saran Paduan:{" "}
                  </span>
                  {result.pairing_note}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
