"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  buildWhatsAppLink,
  formatOrderCodeForUrl,
  formatRupiah,
  formatShortTimeWib,
  normalizeOrderCodeFromUrl,
} from "@/lib/format";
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

interface OrderStatusClientProps {
  slug: string;
  rawOrderCode: string;
}

const COMPLETED_THRESHOLD_MS = 15 * 60 * 1000;

export default function OrderStatusClient({
  slug,
  rawOrderCode,
}: OrderStatusClientProps) {
  const displayCode = normalizeOrderCodeFromUrl(rawOrderCode);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [cafe, setCafe] = useState<OrderLookupResponse["cafe"] | null>(null);

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch(
          `/api/orders?cafe=${encodeURIComponent(slug)}&code=${encodeURIComponent(
            displayCode
          )}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as OrderLookupResponse;
        if (!res.ok || !data.ok || !data.order) {
          setErrorMessage(
            data.error ?? `Pesanan ${displayCode} tidak ditemukan.`
          );
          return;
        }
        setOrder(data.order);
        setCafe(data.cafe ?? null);
        setErrorMessage(null);
      } catch {
        setErrorMessage("Tidak dapat memeriksa status pesanan saat ini.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [slug, displayCode]
  );

  useEffect(() => {
    void loadOrder(true);
    const timer = setInterval(() => {
      void loadOrder(true);
    }, 6_000);
    return () => clearInterval(timer);
  }, [loadOrder]);

  // Tentukan tahap stepper: Menunggu Pembayaran -> Sedang Disiapkan -> Selesai
  const stepState: "PENDING" | "PREPARING" | "DONE" | "CANCELLED" = (() => {
    if (!order) return "PENDING";
    if (order.status === "CANCELLED") return "CANCELLED";
    if (order.status === "PENDING_PAYMENT") return "PENDING";

    // Status PROCESSED: dianggap "Selesai" jika sudah lewat 15 menit dari waktu lunas kasir atau sudah dinilai
    if (order.skor_bintang !== null) return "DONE";
    if (order.waktu_lunas_kasir) {
      const elapsed = Date.now() - new Date(order.waktu_lunas_kasir).getTime();
      if (elapsed >= COMPLETED_THRESHOLD_MS) {
        return "DONE";
      }
    }
    return "PREPARING";
  })();

  const cafeWaPhone = cafe?.no_wa_barista ?? cafe?.no_wa_pemilik ?? "6281200000001";
  const claimPointsWaUrl = buildWhatsAppLink(
    cafeWaPhone,
    `Halo ${cafe?.nama_kafe ?? "Tim Kafe"}, saya ingin menyimpan nota digital dan mengumpulkan poin untuk Kode Pesanan ${
      order?.order_code ?? displayCode
    }${order?.table_no ? ` (Meja #${order.table_no})` : ""}.`
  );

  const privateHelpWaUrl = buildWhatsAppLink(
    cafeWaPhone,
    `Halo tim ${cafe?.nama_kafe ?? "kafe"}, saya ada kendala pada pesanan ${
      order?.order_code ?? displayCode
    }${order?.table_no ? ` di Meja #${order.table_no}` : ""}. Mohon bantuannya.`
  );

  const steps = [
    {
      key: "PENDING",
      label: "Menunggu Pembayaran",
      desc: "Tunjukkan kode di kasir",
    },
    {
      key: "PREPARING",
      label: "Sedang Disiapkan",
      desc: "Barista sedang meracik",
    },
    {
      key: "DONE",
      label: "Selesai",
      desc: "Selamat menikmati sajian",
    },
  ] as const;

  const activeIndex =
    stepState === "PENDING" ? 0 : stepState === "PREPARING" ? 1 : 2;

  return (
    <main className="min-h-screen bg-[#FFFFFF] text-[#0F172A]">
      <div className="mx-auto max-w-lg px-4 py-6 sm:py-10">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#2F5BFF]">
              {cafe?.nama_kafe ?? "ANCESTRAL TABLE GUIDE"}
            </p>
            <h1 className="text-base font-extrabold text-[#0F172A]">
              Status Pesanan Anda
            </h1>
          </div>
          <Link
            href={`/${encodeURIComponent(slug)}/meja/${encodeURIComponent(
              order?.table_no ?? "04"
            )}`}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-[#0F172A] hover:border-[#2F5BFF] hover:text-[#2F5BFF]"
          >
            Kembali ke Menu
          </Link>
        </header>

        {loading ? (
          <div className="mt-6 space-y-4">
            <div className="h-44 animate-pulse rounded-3xl bg-slate-100" />
            <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        ) : errorMessage ? (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
            <p className="font-semibold">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void loadOrder(false)}
              className="mt-3 rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
            >
              Coba Lagi
            </button>
          </div>
        ) : order ? (
          <div className="mt-6 space-y-5">
            {/* Kartu Kode Pesanan Ekstra Besar */}
            <section className="rounded-3xl border-2 border-[#2F5BFF]/20 bg-[#2F5BFF]/5 px-6 py-7 text-center">
              <p className="text-xs font-bold uppercase tracking-widest text-[#2F5BFF]">
                Kode Pesanan Anda
              </p>
              <p className="mt-2 text-6xl font-black tracking-tight text-[#0F172A]">
                {order.order_code}
              </p>
              <p className="mt-3 text-sm font-semibold text-slate-700">
                {stepState === "CANCELLED"
                  ? "Pesanan ini telah dibatalkan oleh kasir."
                  : stepState === "PENDING"
                  ? "Tunjukkan kode ini saat membayar di kasir"
                  : stepState === "PREPARING"
                  ? "Pembayaran telah diterima — sajian Anda sedang disiapkan barista"
                  : "Pesanan selesai disajikan. Selamat menikmati!"}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-600">
                {order.table_no && (
                  <span className="rounded-full bg-white px-3 py-1 font-semibold shadow-2xs">
                    Meja #{order.table_no}
                  </span>
                )}
                <span className="rounded-full bg-white px-3 py-1 font-semibold shadow-2xs">
                  Pukul {formatShortTimeWib(order.waktu_pesan)} WIB
                </span>
              </div>
            </section>

            {/* Stepper Status Real-Time */}
            {stepState !== "CANCELLED" && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Progres Pesanan
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadOrder(false)}
                    disabled={refreshing}
                    className="text-xs font-bold text-[#2F5BFF] hover:underline disabled:opacity-50"
                  >
                    {refreshing ? "Memeriksa..." : "Perbarui Status"}
                  </button>
                </div>

                <ol className="mt-4 grid grid-cols-3 gap-2">
                  {steps.map((step, idx) => {
                    const isCompleted = idx < activeIndex;
                    const isCurrent = idx === activeIndex;
                    return (
                      <li
                        key={step.key}
                        className={`rounded-xl border p-2.5 text-center transition ${
                          isCurrent
                            ? "border-[#2F5BFF] bg-[#2F5BFF]/5"
                            : isCompleted
                            ? "border-emerald-200 bg-emerald-50"
                            : "border-slate-200 bg-slate-50 opacity-60"
                        }`}
                      >
                        <div
                          className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                            isCurrent
                              ? "bg-[#2F5BFF] text-white"
                              : isCompleted
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {isCompleted ? "✓" : idx + 1}
                        </div>
                        <p className="mt-2 text-xs font-bold text-[#0F172A]">
                          {step.label}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {step.desc}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            {/* Tombol Sorotan 1-Klik: Simpan Nota Digital & Kumpulkan Poin di WhatsApp */}
            {stepState !== "CANCELLED" && (
              <a
                href={claimPointsWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#2F5BFF] px-5 py-3.5 text-center text-sm font-bold text-white shadow-sm transition hover:bg-[#2148DB]"
              >
                Simpan Nota Digital &amp; Kumpulkan Poin di WhatsApp
              </a>
            )}

            {/* Tautan ke Halaman Rating HANYA muncul ketika status sudah Selesai */}
            {stepState === "DONE" && (
              <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                <p className="text-sm font-bold text-emerald-950">
                  Bagaimana pengalaman sajian Anda hari ini?
                </p>
                <p className="mt-1 text-xs text-emerald-800">
                  Masukan Anda sangat berarti untuk menjaga kualitas racikan kami.
                </p>
                <Link
                  href={`/${encodeURIComponent(slug)}/rating/${formatOrderCodeForUrl(
                    order.order_code
                  )}`}
                  className="mt-3 inline-flex min-h-[42px] items-center justify-center rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Berikan Penilaian Sajian
                </Link>
              </section>
            )}

            {/* Detail Ringkasan Pesanan */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Rincian Pesanan
              </h2>
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {(order.items_json ?? []).map((item, idx) => (
                  <li
                    key={`${item.id_menu}-${idx}`}
                    className="flex items-center justify-between py-2"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {item.qty}× {item.nama_menu}
                      </p>
                      {item.catatan && (
                        <p className="text-xs text-slate-500">{item.catatan}</p>
                      )}
                    </div>
                    <span className="font-semibold text-[#0F172A]">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>

              {order.notes && (
                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <span className="font-bold">Catatan: </span>
                  {order.notes}
                </div>
              )}

              <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatRupiah(order.subtotal)}</span>
                </div>
                {order.discount_amount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      Potongan Kode ({order.kode_redeem_dipakai ?? "Hadiah"})
                    </span>
                    <span>−{formatRupiah(order.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 text-base font-extrabold text-[#0F172A]">
                  <span>Total Pembayaran</span>
                  <span className="text-[#2F5BFF]">
                    {formatRupiah(order.total_rupiah)}
                  </span>
                </div>
              </div>
            </section>

            {/* Tautan Kecil Kendala Privat */}
            <div className="pt-2 text-center">
              <a
                href={privateHelpWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-slate-500 underline underline-offset-4 hover:text-[#2F5BFF]"
              >
                Ada kendala pesanan? Hubungkan Langsung ke Tim Kafe
              </a>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
