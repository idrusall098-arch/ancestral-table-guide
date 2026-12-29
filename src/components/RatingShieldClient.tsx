"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { buildWhatsAppLink, normalizeOrderCodeFromUrl } from "@/lib/format";
import type { Order } from "@/types/database";

interface OrderLookupResponse {
  ok: boolean;
  order?: Order;
  cafe?: {
    slug: string;
    nama_kafe: string;
    no_wa_barista: string | null;
    no_wa_pemilik: string | null;
    link_gmaps_review: string | null;
  };
  error?: string;
}

const STAR_LABELS: Record<number, string> = {
  1: "Sangat Kurang",
  2: "Kurang Memuaskan",
  3: "Cukup, Masih Bisa Ditingkatkan",
  4: "Enak & Memuaskan",
  5: "Luar Biasa! Sangat Puas",
};

interface RatingShieldClientProps {
  slug: string;
  rawOrderCode: string;
}

export default function RatingShieldClient({
  slug,
  rawOrderCode,
}: RatingShieldClientProps) {
  const displayCode = normalizeOrderCodeFromUrl(rawOrderCode);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [cafe, setCafe] = useState<OrderLookupResponse["cafe"] | null>(null);

  const [selectedStars, setSelectedStars] = useState<number>(0);
  const [complaintText, setComplaintText] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submittedState, setSubmittedState] = useState<{
    stars: number;
    shieldTriggered: boolean;
    reviewUrl: string | null;
    message: string;
  } | null>(null);

  useEffect(() => {
    void fetch(
      `/api/orders?cafe=${encodeURIComponent(slug)}&code=${encodeURIComponent(
        displayCode
      )}`,
      { cache: "no-store" }
    )
      .then((r) => r.json())
      .then((data: OrderLookupResponse) => {
        if (!data.ok || !data.order) {
          setErrorMessage(
            data.error ?? `Pesanan ${displayCode} tidak ditemukan.`
          );
          return;
        }
        setOrder(data.order);
        setCafe(data.cafe ?? null);
        if (typeof data.order.skor_bintang === "number") {
          setSelectedStars(data.order.skor_bintang);
          setSubmittedState({
            stars: data.order.skor_bintang,
            shieldTriggered: data.order.skor_bintang <= 3,
            reviewUrl:
              data.order.skor_bintang >= 4
                ? data.cafe?.link_gmaps_review ?? null
                : null,
            message:
              data.order.skor_bintang <= 3
                ? "Terima kasih atas masukan jujur Anda. Tim kafe kami akan segera menindaklanjuti secara langsung."
                : "Terima kasih banyak atas apresiasi Anda!",
          });
        }
      })
      .catch(() => {
        setErrorMessage("Gagal memuat informasi pesanan.");
      })
      .finally(() => setLoading(false));
  }, [slug, displayCode]);

  const handleSubmitRating = async (starsToSave: number, complaint?: string) => {
    if (!order) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.id)}/rating`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            skorBintang: starsToSave,
            alasanKeluhan: complaint?.trim() || undefined,
          }),
        }
      );

      const data = (await res.json()) as {
        ok: boolean;
        shieldTriggered?: boolean;
        reviewUrl?: string | null;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setErrorMessage(data.error ?? "Gagal mengirim penilaian Anda.");
        return;
      }

      setSubmittedState({
        stars: starsToSave,
        shieldTriggered: Boolean(data.shieldTriggered),
        reviewUrl: data.reviewUrl ?? null,
        message:
          data.message ??
          (starsToSave <= 3
            ? "Masukan Anda telah diteruskan langsung ke tim pengelola kafe."
            : "Terima kasih banyak atas ulasan hangat Anda!"),
      });
    } catch {
      setErrorMessage("Koneksi terganggu. Silakan coba kirim kembali.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectStar = (star: number) => {
    setSelectedStars(star);
    setSubmittedState(null);
    if (star >= 4) {
      // Langsung simpan rating positif 4-5 bintang
      void handleSubmitRating(star);
    }
  };

  const privateEscalationWaUrl = buildWhatsAppLink(
    cafe?.no_wa_pemilik ?? cafe?.no_wa_barista ?? "6281200000001",
    `Halo tim pengelola ${cafe?.nama_kafe ?? "kafe"}, saya ingin menyampaikan masukan langsung terkait Pesanan ${displayCode}: ${
      complaintText.trim() || "(mohon dihubungi)"
    }`
  );

  return (
    <main className="min-h-screen bg-[#FFFFFF] text-[#0F172A]">
      <div className="mx-auto max-w-lg px-4 py-8 sm:py-12">
        <header className="text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-[#2F5BFF]">
            {cafe?.nama_kafe ?? "ANCESTRAL TABLE GUIDE"}
          </p>
          <h1 className="mt-2 text-2xl font-extrabold text-[#0F172A]">
            Penilaian Sajian {displayCode}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Bagaimana rasa sajian dan pelayanan kami hari ini?
          </p>
        </header>

        {loading ? (
          <div className="mt-8 h-48 animate-pulse rounded-3xl bg-slate-100" />
        ) : errorMessage && !order ? (
          <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center text-sm text-rose-800">
            <p className="font-semibold">{errorMessage}</p>
            <Link
              href="/"
              className="mt-4 inline-block rounded-xl bg-[#2F5BFF] px-5 py-2.5 text-xs font-bold text-white"
            >
              Kembali ke Beranda
            </Link>
          </div>
        ) : (
          <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            {/* Pemilih Bintang 1-5 */}
            <div className="flex items-center justify-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= selectedStars;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => handleSelectStar(star)}
                    disabled={submitting}
                    aria-label={`Beri ${star} bintang`}
                    className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl border text-2xl transition ${
                      active
                        ? "border-amber-400 bg-amber-50 text-amber-500 scale-105"
                        : "border-slate-200 bg-white text-slate-300 hover:border-amber-300 hover:text-amber-400"
                    }`}
                  >
                    ★
                  </button>
                );
              })}
            </div>

            {selectedStars > 0 && (
              <p className="mt-3 text-center text-sm font-bold text-[#0F172A]">
                {selectedStars} / 5 — {STAR_LABELS[selectedStars]}
              </p>
            )}

            {errorMessage && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {errorMessage}
              </div>
            )}

            {/* Jalur Positif: Bintang 4–5 -> CTA Google Maps Review */}
            {submittedState && !submittedState.shieldTriggered && (
              <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <p className="text-base font-extrabold text-emerald-950">
                  Terima kasih banyak atas apresiasi Anda!
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-emerald-900">
                  Dukungan Anda sangat berarti bagi tim barista kami. Bila
                  berkenan, bagikan juga pengalaman manis ini di Google Maps.
                </p>
                {submittedState.reviewUrl && (
                  <a
                    href={submittedState.reviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#2F5BFF] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#2148DB]"
                  >
                    Tulis Ulasan di Google Maps
                  </a>
                )}
              </div>
            )}

            {/* Jalur Perisai Keluhan: Bintang 1–3 -> TANPA Tautan Google Maps */}
            {selectedStars >= 1 && selectedStars <= 3 && !submittedState && (
              <div className="mt-6 space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <p className="text-sm font-bold text-[#0F172A]">
                  Kami mohon maaf jika pengalaman Anda belum sesuai harapan.
                </p>
                <p className="text-xs leading-relaxed text-slate-700">
                  Ceritakan bagian mana yang perlu kami perbaiki agar tim
                  pengelola kafe dapat segera menindaklanjuti secara langsung.
                </p>
                <textarea
                  rows={4}
                  value={complaintText}
                  onChange={(e) => setComplaintText(e.target.value)}
                  placeholder="Contoh: minuman terlalu manis, penyajian agak lama, atau rasa kurang pas..."
                  maxLength={800}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#2F5BFF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    void handleSubmitRating(selectedStars, complaintText)
                  }
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-[#2F5BFF] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#2148DB] disabled:opacity-60"
                >
                  {submitting
                    ? "Mengirim Masukan..."
                    : "Kirim Masukan Privat ke Tim Kafe"}
                </button>
              </div>
            )}

            {/* Konfirmasi Setelah Keluhan 1–3 Terkirim */}
            {submittedState && submittedState.shieldTriggered && (
              <div className="mt-6 rounded-2xl border border-[#2F5BFF]/25 bg-[#2F5BFF]/5 p-5 text-center">
                <p className="text-base font-extrabold text-[#0F172A]">
                  Masukan Anda Sudah Diterima
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {submittedState.message}
                </p>
                <a
                  href={privateEscalationWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#0F172A] px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Hubungkan Langsung ke Tim Kafe
                </a>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
