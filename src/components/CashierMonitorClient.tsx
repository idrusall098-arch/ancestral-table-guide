"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatRupiah, formatShortTimeWib } from "@/lib/format";
import type { EnrichedMenuItem, SortedMenuCatalog } from "@/lib/menu-engine";
import type {
  Order,
  StockStatus,
  WeatherOverrideMode,
  WeatherStatus,
} from "@/types/database";

interface CashierMonitorClientProps {
  slug: string;
}

const PIN_STORAGE_PREFIX = "atg_cashier_pin_";

export default function CashierMonitorClient({
  slug,
}: CashierMonitorClientProps) {
  const [pinInput, setPinInput] = useState<string>("");
  const [activePin, setActivePin] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [checkingPin, setCheckingPin] = useState<boolean>(false);

  const [cafeName, setCafeName] = useState<string>(slug);
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<EnrichedMenuItem[]>([]);
  const [weatherMode, setWeatherMode] = useState<WeatherOverrideMode>("AUTO");
  const [weatherUntil, setWeatherUntil] = useState<string | null>(null);
  const [effectiveWeather, setEffectiveWeather] =
    useState<WeatherStatus>("NETRAL");

  const [activeTab, setActiveTab] = useState<"ANTRIAN" | "RIWAYAT">("ANTRIAN");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyMenuId, setBusyMenuId] = useState<string | null>(null);
  const [busyWeather, setBusyWeather] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modal + Pesanan Manual (Non-QR)
  const [manualOpen, setManualOpen] = useState<boolean>(false);
  const [manualQtyMap, setManualQtyMap] = useState<Record<string, number>>({});
  const [manualTableNo, setManualTableNo] = useState<string>("");
  const [manualName, setManualName] = useState<string>("");
  const [manualWa, setManualWa] = useState<string>("");
  const [manualNotes, setManualNotes] = useState<string>("");
  const [submittingManual, setSubmittingManual] = useState<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadDashboard = useCallback(
    async (pin: string): Promise<boolean> => {
      try {
        const [ordersRes, menuRes] = await Promise.all([
          fetch(`/api/orders?cafe=${encodeURIComponent(slug)}`, {
            headers: { "x-cashier-pin": pin },
            cache: "no-store",
          }),
          fetch(`/api/menu?cafe=${encodeURIComponent(slug)}`, {
            cache: "no-store",
          }),
        ]);

        if (ordersRes.status === 401) {
          setPinError("PIN Kasir tidak cocok. Silakan periksa kembali.");
          return false;
        }

        const ordersData = (await ordersRes.json()) as {
          ok: boolean;
          orders?: Order[];
          error?: string;
        };

        if (!ordersRes.ok || !ordersData.ok) {
          setPinError(ordersData.error ?? "Gagal memuat antrean kasir.");
          return false;
        }

        setOrders(ordersData.orders ?? []);

        if (menuRes.ok) {
          const menuData = (await menuRes.json()) as {
            ok: boolean;
            cafe?: { nama_kafe: string };
            weather?: {
              effectiveStatus: WeatherStatus;
              overrideMode: WeatherOverrideMode;
              overrideUntil: string | null;
            };
            catalog?: SortedMenuCatalog;
          };
          if (menuData.ok) {
            if (menuData.cafe?.nama_kafe) setCafeName(menuData.cafe.nama_kafe);
            if (menuData.catalog?.orderedItems) {
              setMenuItems(menuData.catalog.orderedItems);
            }
            if (menuData.weather) {
              setEffectiveWeather(menuData.weather.effectiveStatus);
              setWeatherMode(menuData.weather.overrideMode);
              setWeatherUntil(menuData.weather.overrideUntil);
            }
          }
        }

        setPinError(null);
        return true;
      } catch {
        setPinError("Koneksi terganggu saat memuat data kasir.");
        return false;
      }
    },
    [slug]
  );

  // Cek PIN tersimpan di sessionStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.sessionStorage.getItem(`${PIN_STORAGE_PREFIX}${slug}`);
    if (saved) {
      setCheckingPin(true);
      void loadDashboard(saved).then((ok) => {
        if (ok) {
          setActivePin(saved);
        } else {
          window.sessionStorage.removeItem(`${PIN_STORAGE_PREFIX}${slug}`);
        }
        setCheckingPin(false);
      });
    }
  }, [slug, loadDashboard]);

  // Auto-refresh antrean setiap 5 detik saat sudah masuk
  useEffect(() => {
    if (!activePin) return;
    const timer = setInterval(() => {
      void loadDashboard(activePin);
    }, 5_000);
    return () => clearInterval(timer);
  }, [activePin, loadDashboard]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) {
      setPinError("Masukkan PIN Kasir terlebih dahulu.");
      return;
    }

    setCheckingPin(true);
    setPinError(null);
    const ok = await loadDashboard(cleaned);
    setCheckingPin(false);

    if (ok) {
      setActivePin(cleaned);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(`${PIN_STORAGE_PREFIX}${slug}`, cleaned);
      }
    }
  };

  const handleLock = () => {
    setActivePin(null);
    setPinInput("");
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(`${PIN_STORAGE_PREFIX}${slug}`);
    }
  };

  const handleProcessOrder = async (
    order: Order,
    action: "PROCESSED" | "CANCELLED"
  ) => {
    if (!activePin) return;
    setBusyOrderId(order.id);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.id)}/process`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-cashier-pin": activePin,
          },
          body: JSON.stringify({ action }),
        }
      );
      const data = (await res.json()) as {
        ok: boolean;
        pointsEarned?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        showToast(data.error ?? "Gagal memperbarui status pesanan.");
        return;
      }

      showToast(
        action === "PROCESSED"
          ? `Pesanan ${order.order_code} diterima & diproses${
              data.pointsEarned ? ` (+${data.pointsEarned} poin)` : ""
            }.`
          : `Pesanan ${order.order_code} dibatalkan.`
      );
      await loadDashboard(activePin);
    } catch {
      showToast("Koneksi terganggu saat memproses pesanan.");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleStockChange = async (
    idMenu: string,
    namaMenu: string,
    statusStok: StockStatus
  ) => {
    if (!activePin) return;
    setBusyMenuId(idMenu);
    try {
      const res = await fetch("/api/barista/stock", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-cashier-pin": activePin,
        },
        body: JSON.stringify({
          cafeSlug: slug,
          idMenu,
          statusStok,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        showToast(data.error ?? "Gagal mengubah status stok.");
        return;
      }
      showToast(`Stok "${namaMenu}" diubah ke ${statusStok}.`);
      await loadDashboard(activePin);
    } catch {
      showToast("Gagal memperbarui stok.");
    } finally {
      setBusyMenuId(null);
    }
  };

  const handleWeatherOverride = async (mode: WeatherOverrideMode) => {
    if (!activePin) return;
    setBusyWeather(true);
    try {
      const res = await fetch("/api/barista/weather-override", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-cashier-pin": activePin,
        },
        body: JSON.stringify({
          cafeSlug: slug,
          mode,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        weatherOverrideMode?: WeatherOverrideMode;
        weatherOverrideUntil?: string | null;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        showToast(data.error ?? "Gagal mengubah penyesuaian cuaca.");
        return;
      }
      setWeatherMode(data.weatherOverrideMode ?? mode);
      setWeatherUntil(data.weatherOverrideUntil ?? null);
      showToast(
        mode === "AUTO"
          ? "Cuaca dikembalikan ke mode Otomatis."
          : `Cuaca diatur manual ke ${
              mode === "PANAS" ? "Panas" : "Hujan/Teduh"
            } (otomatis kembali normal setelah 3 jam).`
      );
      await loadDashboard(activePin);
    } catch {
      showToast("Gagal mengatur penyesuaian cuaca.");
    } finally {
      setBusyWeather(false);
    }
  };

  const handleCreateManualOrder = async () => {
    if (!activePin) return;
    const selectedItems = Object.entries(manualQtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([id_menu, qty]) => ({ id_menu, qty }));

    if (selectedItems.length === 0) {
      showToast("Pilih minimal 1 menu untuk pesanan manual.");
      return;
    }

    setSubmittingManual(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeSlug: slug,
          sumber: "Non-QR",
          tableNo: manualTableNo.trim() || undefined,
          customerName: manualName.trim() || undefined,
          customerWa: manualWa.trim() || undefined,
          notes: manualNotes.trim() || undefined,
          items: selectedItems,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        order?: Order;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.order) {
        showToast(data.error ?? "Gagal membuat pesanan manual.");
        return;
      }

      setManualOpen(false);
      setManualQtyMap({});
      setManualTableNo("");
      setManualName("");
      setManualWa("");
      setManualNotes("");
      showToast(`Pesanan manual ${data.order.order_code} masuk antrean.`);
      await loadDashboard(activePin);
    } catch {
      showToast("Gagal membuat pesanan manual.");
    } finally {
      setSubmittingManual(false);
    }
  };

  // Layar Kunci PIN Kasir
  if (!activePin) {
    const demoHint = process.env.NEXT_PUBLIC_CASHIER_PIN || "1234";
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FFFFFF] px-4 text-[#0F172A]">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-widest text-[#2F5BFF]">
            Layar Pantau Kasir &amp; Barista
          </p>
          <h1 className="mt-1.5 text-2xl font-extrabold text-[#0F172A]">
            Masukkan PIN Kasir
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Khusus staf kasir &amp; barista{" "}
            <span className="font-semibold text-[#0F172A]">{slug}</span>.
            {slug === "kafe-contoh" && (
              <>
                {" "}
                PIN demo: <span className="font-bold">{demoHint}</span>.
              </>
            )}
          </p>

          <form onSubmit={handleUnlock} className="mt-5 space-y-3">
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Masukkan 4 digit PIN"
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 text-center text-lg font-bold tracking-[0.3em] text-[#0F172A] focus:border-[#2F5BFF] focus:outline-none"
              autoFocus
            />
            {pinError && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {pinError}
              </p>
            )}
            <button
              type="submit"
              disabled={checkingPin}
              className="w-full min-h-[48px] rounded-xl bg-[#2F5BFF] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#2148DB] disabled:opacity-60"
            >
              {checkingPin ? "Memeriksa PIN..." : "Buka Layar Kasir"}
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link
              href="/"
              className="text-xs font-semibold text-slate-500 hover:text-[#2F5BFF]"
            >
              ← Kembali ke Beranda
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const pendingOrders = orders.filter((o) => o.status === "PENDING_PAYMENT");
  const historyOrders = orders.filter((o) => o.status !== "PENDING_PAYMENT");
  const displayedOrders =
    activeTab === "ANTRIAN" ? pendingOrders : historyOrders;

  return (
    <main className="min-h-screen bg-[#FFFFFF] pb-14 text-[#0F172A]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#2F5BFF]">
              Layar Pantau Kasir &amp; Kontrol Barista
            </p>
            <h1 className="text-lg font-extrabold text-[#0F172A]">
              {cafeName}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="min-h-[42px] rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#2148DB]"
            >
              + Pesanan Manual
            </button>
            <Link
              href={`/${encodeURIComponent(slug)}/pemilik`}
              className="min-h-[42px] inline-flex items-center rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-[#0F172A] hover:border-[#2F5BFF]"
            >
              Panel Pemilik
            </Link>
            <button
              type="button"
              onClick={handleLock}
              className="min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Kunci
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toastMessage && (
        <div className="mx-auto mt-3 max-w-6xl px-4 sm:px-6">
          <div className="rounded-xl border border-[#2F5BFF]/30 bg-[#2F5BFF]/10 px-4 py-2.5 text-xs font-semibold text-[#0F172A]">
            {toastMessage}
          </div>
        </div>
      )}

      <div className="mx-auto mt-5 grid max-w-6xl gap-6 px-4 sm:px-6 lg:grid-cols-12">
        {/* Kolom Kiri: Antrean Pesanan Masuk (7 kolom) */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("ANTRIAN")}
                className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition ${
                  activeTab === "ANTRIAN"
                    ? "bg-[#0F172A] text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                Antrean Masuk ({pendingOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("RIWAYAT")}
                className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition ${
                  activeTab === "RIWAYAT"
                    ? "bg-[#0F172A] text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                Sudah Diproses ({historyOrders.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => void loadDashboard(activePin)}
              className="text-xs font-bold text-[#2F5BFF] hover:underline"
            >
              Muat Ulang
            </button>
          </div>

          {displayedOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <p className="text-sm font-bold text-slate-700">
                {activeTab === "ANTRIAN"
                  ? "Belum ada pesanan baru di antrean."
                  : "Belum ada riwayat pesanan hari ini."}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Pesanan dari meja tamu akan otomatis muncul di sini dalam
                hitungan detik.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedOrders.map((order) => {
                const isBusy = busyOrderId === order.id;
                return (
                  <article
                    key={order.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xl font-black text-[#0F172A]">
                          {order.order_code}
                        </span>
                        {order.table_no && (
                          <span className="rounded-full bg-[#2F5BFF]/10 px-2.5 py-0.5 text-xs font-bold text-[#2F5BFF]">
                            Meja #{order.table_no}
                          </span>
                        )}
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                          {order.sumber}
                        </span>
                        {order.status === "PROCESSED" && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            Lunas • Diproses
                          </span>
                        )}
                        {order.status === "CANCELLED" && (
                          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                            Dibatalkan
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500">
                        {formatShortTimeWib(order.waktu_pesan)} WIB
                      </span>
                    </div>

                    {/* Daftar Item */}
                    <ul className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-sm">
                      {(order.items_json ?? []).map((item, idx) => (
                        <li
                          key={`${item.id_menu}-${idx}`}
                          className="flex justify-between gap-2"
                        >
                          <span className="font-semibold text-[#0F172A]">
                            {item.qty}× {item.nama_menu}
                          </span>
                          <span className="text-slate-600">
                            {formatRupiah(item.subtotal)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {order.notes && (
                      <p className="mt-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                        <span className="font-bold">Catatan: </span>
                        {order.notes}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                      <div className="space-y-0.5 text-slate-600">
                        {order.customer_name && (
                          <p>Tamu: {order.customer_name}</p>
                        )}
                        {order.kode_redeem_dipakai && (
                          <p className="font-bold text-emerald-700">
                            Kode Hadiah: {order.kode_redeem_dipakai} (−
                            {formatRupiah(order.discount_amount)})
                          </p>
                        )}
                      </div>
                      <p className="text-base font-extrabold text-[#2F5BFF]">
                        {formatRupiah(order.total_rupiah)}
                      </p>
                    </div>

                    {order.status === "PENDING_PAYMENT" && (
                      <div className="mt-3.5 grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleProcessOrder(order, "PROCESSED")
                          }
                          className="col-span-2 min-h-[46px] rounded-xl bg-[#2F5BFF] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#2148DB] disabled:opacity-60"
                        >
                          {isBusy ? "Memproses..." : "Terima & Proses"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleProcessOrder(order, "CANCELLED")
                          }
                          className="min-h-[46px] rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                        >
                          Batalkan
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Kolom Kanan: Panel Cepat Barista (5 kolom) */}
        <aside className="space-y-5 lg:col-span-5">
          {/* Penyesuaian Cuaca Hari Ini (Ubah Manual) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Penyesuaian Cuaca Hari Ini (Ubah Manual)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Cuaca aktif di buku menu:{" "}
              <span className="font-bold text-[#2F5BFF]">
                {effectiveWeather === "PANAS"
                  ? "Panas"
                  : effectiveWeather === "HUJAN_SEJUK"
                  ? "Hujan / Teduh"
                  : "Netral"}
              </span>
              . Pengaturan manual otomatis kembali ke Otomatis setelah 3 jam.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(
                [
                  { value: "AUTO", label: "Otomatis" },
                  { value: "PANAS", label: "Panas" },
                  { value: "HUJAN_SEJUK", label: "Hujan/Teduh" },
                ] as const
              ).map((opt) => {
                const active = weatherMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={busyWeather}
                    onClick={() => void handleWeatherOverride(opt.value)}
                    className={`min-h-[42px] rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                      active
                        ? "bg-[#2F5BFF] text-white shadow-xs"
                        : "border border-slate-200 bg-white text-[#0F172A] hover:border-[#2F5BFF]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {weatherMode !== "AUTO" && weatherUntil && (
              <p className="mt-2 text-[11px] font-medium text-amber-700">
                Mode manual aktif hingga pukul {formatShortTimeWib(weatherUntil)}{" "}
                WIB.
              </p>
            )}
          </section>

          {/* Kontrol Cepat Stok Menu */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Kontrol Cepat Stok Menu (1-Klik)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Ubah ketersediaan stok untuk langsung memperbarui buku menu di
              meja tamu.
            </p>
            <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">
              {menuItems.map((item) => {
                const isUpdating = busyMenuId === item.id_menu;
                return (
                  <div
                    key={item.id_menu}
                    className="rounded-xl border border-slate-200 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-[#0F172A]">
                        {item.nama_menu}
                      </p>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {formatRupiah(item.harga)}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {(["Tersedia", "Prioritas", "Habis"] as const).map(
                        (st) => {
                          const active = item.status_stok === st;
                          const activeColor =
                            st === "Prioritas"
                              ? "bg-[#2F5BFF] text-white"
                              : st === "Habis"
                              ? "bg-rose-600 text-white"
                              : "bg-emerald-600 text-white";
                          return (
                            <button
                              key={st}
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                void handleStockChange(
                                  item.id_menu,
                                  item.nama_menu,
                                  st
                                )
                              }
                              className={`min-h-[34px] rounded-lg text-[11px] font-bold transition ${
                                active
                                  ? activeColor
                                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                              }`}
                            >
                              {st}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </div>

      {/* Modal + Pesanan Manual (Non-QR) */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pesanan Manual"
        >
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0F172A]">
                  + Pesanan Manual (Tamu Non-QR)
                </h2>
                <p className="text-xs text-slate-500">
                  Catat pesanan langsung di meja kasir
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={manualTableNo}
                  onChange={(e) => setManualTableNo(e.target.value)}
                  placeholder="Nomor meja (opsional)"
                  className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
                />
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Nama tamu (opsional)"
                  className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <input
                type="tel"
                value={manualWa}
                onChange={(e) => setManualWa(e.target.value)}
                placeholder="No. WhatsApp untuk kumpulkan poin (opsional)"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <input
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Catatan pesanan (opsional)"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Pilih Sajian Tersedia
                </p>
                {menuItems
                  .filter((i) => i.isAvailable)
                  .map((item) => {
                    const qty = manualQtyMap[item.id_menu] ?? 0;
                    return (
                      <div
                        key={item.id_menu}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#0F172A]">
                            {item.nama_menu}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatRupiah(item.harga)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setManualQtyMap((prev) => ({
                                ...prev,
                                [item.id_menu]: Math.max(0, qty - 1),
                              }))
                            }
                            className="h-8 w-8 rounded-lg border border-slate-300 text-sm font-bold"
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-xs font-bold">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setManualQtyMap((prev) => ({
                                ...prev,
                                [item.id_menu]: qty + 1,
                              }))
                            }
                            className="h-8 w-8 rounded-lg bg-[#2F5BFF] text-sm font-bold text-white"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                disabled={submittingManual}
                onClick={() => void handleCreateManualOrder()}
                className="w-full min-h-[46px] rounded-xl bg-[#2F5BFF] px-5 py-3 text-sm font-bold text-white hover:bg-[#2148DB] disabled:opacity-60"
              >
                {submittingManual
                  ? "Menyimpan Pesanan..."
                  : "Masukkan ke Antrean Kasir"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
