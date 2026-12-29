"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatOrderCodeForUrl, formatRupiah } from "@/lib/format";
import type { EnrichedMenuItem } from "@/lib/menu-engine";
import type { Order } from "@/types/database";

export interface CartEntry {
  item: EnrichedMenuItem;
  qty: number;
}

interface CartCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  cafeSlug: string;
  tableNo: string;
  cart: CartEntry[];
  onChangeQty: (idMenu: string, delta: number) => void;
  onRemoveItem: (idMenu: string) => void;
  onOrderCreated: () => void;
}

export default function CartCheckoutDrawer({
  open,
  onClose,
  cafeSlug,
  tableNo,
  cart,
  onChangeQty,
  onRemoveItem,
  onOrderCreated,
}: CartCheckoutDrawerProps) {
  const router = useRouter();
  const [notes, setNotes] = useState<string>("");
  const [redeemInput, setRedeemInput] = useState<string>("");
  const [checkingRedeem, setCheckingRedeem] = useState<boolean>(false);
  const [redeemStatus, setRedeemStatus] = useState<{
    valid: boolean;
    code: string;
    discountAmount: number;
    expiresAt?: string;
    message: string;
  } | null>(null);
  const [customerName, setCustomerName] = useState<string>("");
  const [customerWa, setCustomerWa] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!open) return null;

  const subtotal = cart.reduce(
    (sum, entry) => sum + entry.item.harga * entry.qty,
    0
  );
  const discountAmount = redeemStatus?.valid
    ? Math.min(subtotal, redeemStatus.discountAmount)
    : 0;
  const estimatedTotal = Math.max(0, subtotal - discountAmount);

  const handleCheckRedeem = async () => {
    const trimmed = redeemInput.trim();
    if (!trimmed) {
      setRedeemStatus({
        valid: false,
        code: "",
        discountAmount: 0,
        message: "Masukkan kode hadiah terlebih dahulu.",
      });
      return;
    }

    setCheckingRedeem(true);
    setRedeemStatus(null);
    try {
      const res = await fetch("/api/redeem/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeSlug,
          code: trimmed,
        }),
      });

      const data = (await res.json()) as {
        ok: boolean;
        valid?: boolean;
        code?: string;
        discountAmount?: number;
        expiresAt?: string;
        message?: string;
        error?: string;
      };

      if (res.ok && data.valid) {
        setRedeemStatus({
          valid: true,
          code: data.code ?? trimmed.toUpperCase(),
          discountAmount: data.discountAmount ?? 0,
          expiresAt: data.expiresAt,
          message:
            data.message ??
            `Kode valid! Potongan ${formatRupiah(data.discountAmount ?? 0)} siap digunakan.`,
        });
      } else {
        setRedeemStatus({
          valid: false,
          code: trimmed.toUpperCase(),
          discountAmount: 0,
          message:
            data.message ?? data.error ?? "Kode hadiah tidak dapat digunakan.",
        });
      }
    } catch {
      setRedeemStatus({
        valid: false,
        code: trimmed.toUpperCase(),
        discountAmount: 0,
        message: "Gagal memeriksa kode hadiah. Silakan coba sebentar lagi.",
      });
    } finally {
      setCheckingRedeem(false);
    }
  };

  const handleClearRedeem = () => {
    setRedeemInput("");
    setRedeemStatus(null);
  };

  const handleSubmitOrder = async () => {
    if (cart.length === 0) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeSlug,
          tableNo,
          sumber: "QR",
          items: cart.map((entry) => ({
            id_menu: entry.item.id_menu,
            qty: entry.qty,
          })),
          notes: notes.trim() || undefined,
          kodeRedeem: redeemStatus?.valid ? redeemStatus.code : undefined,
          customerName: customerName.trim() || undefined,
          customerWa: customerWa.trim() || undefined,
        }),
      });

      const data = (await res.json()) as {
        ok: boolean;
        order?: Order;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.order) {
        setSubmitError(
          data.error ?? "Pesanan belum dapat dikirim. Silakan periksa kembali item Anda."
        );
        return;
      }

      onOrderCreated();
      router.push(
        `/${encodeURIComponent(cafeSlug)}/pesanan/${formatOrderCodeForUrl(
          data.order.order_code
        )}`
      );
    } catch {
      setSubmitError("Koneksi terganggu saat mengirim pesanan. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ringkasan Pesanan"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">
              Ringkasan Pesanan
            </h2>
            <p className="text-xs text-slate-500">Meja #{tableNo}</p>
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
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {cart.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Keranjang masih kosong. Pilih sajian favorit Anda terlebih dahulu.
            </p>
          ) : (
            <>
              {/* Daftar Item */}
              <div className="space-y-2.5">
                {cart.map(({ item, qty }) => (
                  <div
                    key={item.id_menu}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#0F172A]">
                        {item.nama_menu}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatRupiah(item.harga)} × {qty} ={" "}
                        <span className="font-semibold text-[#0F172A]">
                          {formatRupiah(item.harga * qty)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeQty(item.id_menu, -1)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-sm font-bold text-[#0F172A] hover:bg-slate-100"
                        aria-label={`Kurangi ${item.nama_menu}`}
                      >
                        −
                      </button>
                      <span className="w-6 text-center text-sm font-bold">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeQty(item.id_menu, 1)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#2F5BFF] text-sm font-bold text-white hover:bg-[#2148DB]"
                        aria-label={`Tambah ${item.nama_menu}`}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id_menu)}
                        className="ml-1 inline-flex h-9 px-2 items-center justify-center rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Catatan Khusus */}
              <div>
                <label
                  htmlFor="order-notes"
                  className="block text-xs font-bold text-slate-700"
                >
                  Catatan Khusus Pesanan (Opsional)
                </label>
                <textarea
                  id="order-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: kurang manis, sedikit es, sajikan bersamaan"
                  maxLength={400}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#2F5BFF] focus:outline-none"
                />
              </div>

              {/* Kode Hadiah (Redeem Code) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <label
                  htmlFor="redeem-code-input"
                  className="block text-xs font-bold text-[#0F172A]"
                >
                  Punya Kode Hadiah (Redeem Code)?
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="redeem-code-input"
                    type="text"
                    value={redeemInput}
                    onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                    placeholder="Contoh: ATG-DEMO1"
                    className="min-h-[42px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold uppercase text-[#0F172A] placeholder:font-normal placeholder:normal-case placeholder:text-slate-400 focus:border-[#2F5BFF] focus:outline-none"
                  />
                  {redeemStatus?.valid ? (
                    <button
                      type="button"
                      onClick={handleClearRedeem}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      Lepas
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCheckRedeem}
                      disabled={checkingRedeem}
                      className="min-h-[42px] rounded-xl bg-[#0F172A] px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {checkingRedeem ? "Memeriksa..." : "Cek Kode"}
                    </button>
                  )}
                </div>

                {redeemStatus && (
                  <div
                    className={`mt-2.5 rounded-xl px-3 py-2 text-xs ${
                      redeemStatus.valid
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border border-rose-200 bg-rose-50 text-rose-800"
                    }`}
                  >
                    <p className="font-semibold">{redeemStatus.message}</p>
                    {redeemStatus.valid && redeemStatus.expiresAt && (
                      <p className="mt-0.5 text-[11px] text-emerald-700">
                        Berlaku hingga: {redeemStatus.expiresAt} (dipotong saat
                        lunas di kasir)
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Identitas Tamu Opsional */}
              <div className="rounded-2xl border border-slate-200 p-3.5">
                <p className="text-xs font-bold text-[#0F172A]">
                  Simpan Nota Digital &amp; Kumpulkan Poin di WhatsApp (Opsional)
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Isi nama panggilan &amp; nomor WhatsApp agar setiap transaksi
                  otomatis mengumpulkan poin hadiah — tanpa perlu membuat akun.
                </p>
                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nama panggilan (opsional)"
                    maxLength={80}
                    className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#2F5BFF] focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={customerWa}
                    onChange={(e) => setCustomerWa(e.target.value)}
                    placeholder="No. WhatsApp, mis. 0812..."
                    maxLength={24}
                    className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#2F5BFF] focus:outline-none"
                  />
                </div>
              </div>

              {/* Ringkasan Nominal */}
              <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-semibold text-[#0F172A]">
                    {formatRupiah(subtotal)}
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Potongan Kode ({redeemStatus?.code})</span>
                    <span className="font-semibold">
                      −{formatRupiah(discountAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-[#0F172A]">
                  <span>Total Estimasi Pembayaran</span>
                  <span className="text-[#2F5BFF]">
                    {formatRupiah(estimatedTotal)}
                  </span>
                </div>
                <p className="pt-1 text-[11px] text-slate-500">
                  Pembayaran dilakukan langsung di kasir menggunakan Kode
                  Pesanan yang Anda terima setelah ini.
                </p>
              </div>

              {submitError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
                  {submitError}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer CTA */}
        {cart.length > 0 && (
          <div className="border-t border-slate-200 bg-white px-5 py-4">
            <button
              type="button"
              onClick={handleSubmitOrder}
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#2F5BFF] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#2148DB] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Mengirim Pesanan..."
                : `Konfirmasi Pesanan • ${formatRupiah(estimatedTotal)}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
