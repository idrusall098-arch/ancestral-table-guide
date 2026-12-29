"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { buildWhatsAppLink, formatRupiah } from "@/lib/format";

interface OwnerSummaryResponse {
  ok: boolean;
  cafe?: {
    slug: string;
    nama_kafe: string;
    alamat: string;
    jam_buka: string;
    jam_tutup: string;
    link_gmaps_review: string | null;
    no_wa_pemilik: string | null;
    aturan_poin_per_rupiah: number;
    ambang_redeem_poin: number;
    sheets_spreadsheet_id: string | null;
    sheetsUrl: string | null;
  };
  stats?: {
    todayOrdersCount: number;
    openComplaintsCount: number;
  };
  error?: string;
}

interface OwnerPanelClientProps {
  slug: string;
}

export default function OwnerPanelClient({ slug }: OwnerPanelClientProps) {
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [data, setData] = useState<OwnerSummaryResponse | null>(null);

  // Default: Persetujuan 1 Klik Pemilik via WA
  const [morningDraftMode, setMorningDraftMode] = useState<
    "ONE_CLICK_WA" | "MANUAL_REVIEW"
  >("ONE_CLICK_WA");

  useEffect(() => {
    void fetch(`/api/owner/summary?cafe=${encodeURIComponent(slug)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((json: OwnerSummaryResponse) => {
        if (!json.ok || !json.cafe) {
          setErrorMessage(
            json.error ?? "Ringkasan panel pemilik belum dapat dimuat."
          );
          return;
        }
        setData(json);
      })
      .catch(() => {
        setErrorMessage("Gagal memuat panel pemilik.");
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const cafe = data?.cafe;
  const stats = data?.stats;

  const customStudioLink = buildWhatsAppLink(
    "6281200000001",
    `Halo Ancestral Studio, saya pemilik ${
      cafe?.nama_kafe ?? slug
    } dan tertarik mendiskusikan integrasi mesin kasir (POS) / multi-cabang melalui Ancestral Custom.`
  );

  return (
    <main className="min-h-screen bg-[#FFFFFF] text-[#0F172A]">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#2F5BFF]">
              Panel Pemilik Kafe
            </p>
            <h1 className="text-xl font-extrabold text-[#0F172A]">
              {cafe?.nama_kafe ?? "Memuat Kafe..."}
            </h1>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold">
            <Link
              href={`/${encodeURIComponent(slug)}/kasir`}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-[#0F172A] hover:border-[#2F5BFF] hover:text-[#2F5BFF]"
            >
              Layar Kasir
            </Link>
            <Link
              href={`/${encodeURIComponent(slug)}/meja/04`}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-[#0F172A] hover:border-[#2F5BFF] hover:text-[#2F5BFF]"
            >
              Lihat Buku Menu
            </Link>
          </div>
        </header>

        {loading ? (
          <div className="mt-6 space-y-4">
            <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        ) : errorMessage ? (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
            {errorMessage}
          </div>
        ) : cafe ? (
          <div className="mt-6 space-y-5">
            {/* Ringkasan Cepat Hari Ini */}
            <section className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-500">
                  Pesanan Masuk Hari Ini
                </p>
                <p className="mt-1 text-3xl font-black text-[#0F172A]">
                  {stats?.todayOrdersCount ?? 0}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-500">
                  Masukan Privat (Bintang 1–3)
                </p>
                <p className="mt-1 text-3xl font-black text-[#2F5BFF]">
                  {stats?.openComplaintsCount ?? 0}
                </p>
              </div>
            </section>

            {/* Tautan 1-Klik Google Sheets Katalog & Analitik */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="text-xs font-bold uppercase tracking-wide text-[#2F5BFF]">
                Katalog &amp; Analitik Kafe
              </p>
              <h2 className="mt-1 text-base font-extrabold text-[#0F172A]">
                Kelola Menu, Pelanggan, dan Laporan di Google Sheets
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Ubah harga, tambah menu baru, pantau daftar menu favorit, menu
                jarang dipesan, dan catatan keluhan langsung dari lembar kerja
                Google Sheets kafe Anda.
              </p>

              <div className="mt-4">
                {cafe.sheetsUrl ? (
                  <a
                    href={cafe.sheetsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#2F5BFF] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#2148DB]"
                  >
                    Buka Google Sheets Katalog &amp; Analitik ↗
                  </a>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                    Tautan Google Sheets belum dihubungkan pada profil kafe ini.
                    Salin ID spreadsheet kafe Anda untuk mengaktifkan tombol
                    buka 1-klik di sini.
                  </div>
                )}
              </div>
            </section>

            {/* Ringkasan Konfigurasi Poin & Persetujuan Draf Permintaan Maaf Pagi */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <h2 className="text-base font-extrabold text-[#0F172A]">
                Konfigurasi Poin &amp; Tindak Lanjut Pelanggan
              </h2>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">
                    Aturan Perolehan Poin
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-[#0F172A]">
                    Setiap {formatRupiah(cafe.aturan_poin_per_rupiah)} = 10 Poin
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">
                    Ambang Tukar Kode Hadiah
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-[#0F172A]">
                    {cafe.ambang_redeem_poin} Poin
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-bold text-[#0F172A]">
                    Persetujuan Draf Permintaan Maaf Pagi Hari
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Jika ada tamu memberi bintang 1–3, sistem menyiapkan draf
                    pesan permintaan maaf sopan setiap pagi sebelum dikirim.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setMorningDraftMode((prev) =>
                      prev === "ONE_CLICK_WA" ? "MANUAL_REVIEW" : "ONE_CLICK_WA"
                    )
                  }
                  className={`shrink-0 min-h-[42px] rounded-xl px-4 py-2 text-xs font-bold transition ${
                    morningDraftMode === "ONE_CLICK_WA"
                      ? "bg-[#2F5BFF] text-white"
                      : "border border-slate-300 bg-white text-[#0F172A]"
                  }`}
                >
                  {morningDraftMode === "ONE_CLICK_WA"
                    ? "Persetujuan 1 Klik Pemilik via WA ✓"
                    : "Tinjau Manual di Lembar Laporan"}
                </button>
              </div>
            </section>

            {/* Kartu Transisi Ancestral Custom / Ancestral Studio */}
            <section className="rounded-3xl border-2 border-[#2F5BFF]/20 bg-[#2F5BFF]/5 p-6">
              <p className="text-xs font-bold uppercase tracking-widest text-[#2F5BFF]">
                Ancestral Studio • Ancestral Custom
              </p>
              <h2 className="mt-1.5 text-lg font-extrabold text-[#0F172A]">
                Butuh Integrasi Mesin Kasir (POS) atau Multi-Cabang?
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                Saat kafe Anda berkembang ke beberapa cabang atau membutuhkan
                alur khusus yang terhubung langsung dengan sistem kasir, tim
                Ancestral Studio siap merancang solusi khusus sesuai operasional
                Anda.
              </p>
              <div className="mt-4">
                <a
                  href={customStudioLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#0F172A] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-slate-800"
                >
                  Konsultasi Ancestral Studio / Custom
                </a>
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
