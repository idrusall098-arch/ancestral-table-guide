"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import CartCheckoutDrawer, {
  type CartEntry,
} from "@/components/CartCheckoutDrawer";
import SommelierDrawer from "@/components/SommelierDrawer";
import {
  formatRupiah,
  getOrCreateDeviceKey,
  getWeatherGreeting,
} from "@/lib/format";
import type { EnrichedMenuItem, SortedMenuCatalog } from "@/lib/menu-engine";
import type { MenuCategory, WeatherStatus } from "@/types/database";

interface MenuApiResponse {
  ok: boolean;
  cafe?: {
    id: string;
    slug: string;
    nama_kafe: string;
    alamat: string;
    jam_buka: string;
    jam_tutup: string;
  };
  weather?: {
    actualStatus: WeatherStatus;
    effectiveStatus: WeatherStatus;
    tempC: number | null;
  };
  catalog?: SortedMenuCatalog;
  error?: string;
}

const CATEGORY_TABS: Array<"Semua" | MenuCategory> = [
  "Semua",
  "Kopi",
  "Non-Kopi",
  "Makanan Berat",
  "Camilan/Pastry",
];

interface MenuTableClientProps {
  slug: string;
  tableNo: string;
}

export default function MenuTableClient({
  slug,
  tableNo,
}: MenuTableClientProps) {
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cafeInfo, setCafeInfo] = useState<MenuApiResponse["cafe"] | null>(null);
  const [weatherStatus, setWeatherStatus] = useState<WeatherStatus>("NETRAL");
  const [tempC, setTempC] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<SortedMenuCatalog | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<
    "Semua" | MenuCategory
  >("Semua");
  const [cartMap, setCartMap] = useState<Record<string, number>>({});
  const [sommelierOpen, setSommelierOpen] = useState<boolean>(false);
  const [cartOpen, setCartOpen] = useState<boolean>(false);

  const [deviceKey, setDeviceKey] = useState<string>("web-preview");
  const [remainingQuota, setRemainingQuota] = useState<number>(5);
  const [quotaLimit, setQuotaLimit] = useState<number>(5);

  const fetchMenu = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/menu?cafe=${encodeURIComponent(slug)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as MenuApiResponse;
      if (!res.ok || !data.ok || !data.catalog || !data.cafe) {
        setErrorMessage(
          data.error ?? "Buku menu belum dapat dimuat saat ini."
        );
        return;
      }
      setCafeInfo(data.cafe);
      setWeatherStatus(data.weather?.effectiveStatus ?? "NETRAL");
      setTempC(data.weather?.tempC ?? null);
      setCatalog(data.catalog);
      setErrorMessage(null);
    } catch {
      setErrorMessage("Koneksi sedang terganggu. Silakan muat ulang halaman.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void fetchMenu();
    const interval = setInterval(() => {
      void fetchMenu();
    }, 25_000);
    return () => clearInterval(interval);
  }, [fetchMenu]);

  useEffect(() => {
    const key = getOrCreateDeviceKey();
    setDeviceKey(key);
    void fetch(`/api/quota?deviceKey=${encodeURIComponent(key)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((d: { remainingQuota?: number; limit?: number }) => {
        if (typeof d.remainingQuota === "number") {
          setRemainingQuota(d.remainingQuota);
        }
        if (typeof d.limit === "number") {
          setQuotaLimit(d.limit);
        }
      })
      .catch(() => {});
  }, []);

  const itemLookup = useMemo(() => {
    const map = new Map<string, EnrichedMenuItem>();
    for (const item of catalog?.orderedItems ?? []) {
      map.set(item.id_menu, item);
    }
    return map;
  }, [catalog]);

  const handleChangeQty = useCallback(
    (idMenu: string, delta: number) => {
      const target = itemLookup.get(idMenu);
      if (delta > 0 && target && !target.isAvailable) {
        return;
      }
      setCartMap((prev) => {
        const nextQty = (prev[idMenu] ?? 0) + delta;
        if (nextQty <= 0) {
          const copy = { ...prev };
          delete copy[idMenu];
          return copy;
        }
        return { ...prev, [idMenu]: Math.min(99, nextQty) };
      });
    },
    [itemLookup]
  );

  const handleRemoveItem = useCallback((idMenu: string) => {
    setCartMap((prev) => {
      const copy = { ...prev };
      delete copy[idMenu];
      return copy;
    });
  }, []);

  const cartEntries: CartEntry[] = useMemo(() => {
    return Object.entries(cartMap)
      .map(([idMenu, qty]) => {
        const item = itemLookup.get(idMenu);
        if (!item || !item.isAvailable || qty <= 0) return null;
        return { item, qty };
      })
      .filter((entry): entry is CartEntry => entry !== null);
  }, [cartMap, itemLookup]);

  const totalItems = cartEntries.reduce((sum, e) => sum + e.qty, 0);
  const totalPrice = cartEntries.reduce(
    (sum, e) => sum + e.item.harga * e.qty,
    0
  );

  // Katalog standar (rak #3 + item habis rak #4) difilter tab kategori
  const standardItems = useMemo(() => {
    if (!catalog) return [];
    const regularAll = [
      ...catalog.regularByCategory["Kopi"],
      ...catalog.regularByCategory["Non-Kopi"],
      ...catalog.regularByCategory["Makanan Berat"],
      ...catalog.regularByCategory["Camilan/Pastry"],
    ];
    const combined = [...regularAll, ...catalog.unavailableItems];
    if (selectedCategory === "Semua") return combined;
    return combined.filter((item) => item.kategori === selectedCategory);
  }, [catalog, selectedCategory]);

  const weatherGreeting = getWeatherGreeting(weatherStatus, tempC);

  const renderMenuCard = (item: EnrichedMenuItem) => {
    const qtyInCart = cartMap[item.id_menu] ?? 0;
    const isSoldOut = !item.isAvailable;

    return (
      <article
        key={item.id_menu}
        className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
          isSoldOut
            ? "border-slate-200 bg-slate-50/80 opacity-65"
            : "border-slate-200 bg-white shadow-2xs"
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.status_stok === "Prioritas" && !isSoldOut && (
                  <span className="rounded-full bg-[#2F5BFF]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#2F5BFF]">
                    Pilihan Hari Ini
                  </span>
                )}
                {item.is_menu_baru && !isSoldOut && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    Menu Baru
                  </span>
                )}
                {isSoldOut && (
                  <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                    Sedang Habis
                  </span>
                )}
              </div>
              <h3 className="mt-1.5 text-base font-bold text-[#0F172A]">
                {item.nama_menu}
              </h3>
            </div>
            <p className="shrink-0 text-sm font-extrabold text-[#0F172A]">
              {formatRupiah(item.harga)}
            </p>
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {item.deskripsi_rasa}
          </p>

          {item.catatan_alergen && (
            <p className="mt-2 text-[11px] text-slate-500">
              Info bahan: {item.catatan_alergen}
            </p>
          )}
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] font-medium text-slate-500">
            {item.kategori}
          </span>

          {isSoldOut ? (
            <button
              type="button"
              disabled
              className="min-h-[38px] cursor-not-allowed rounded-xl bg-slate-200 px-3.5 text-xs font-semibold text-slate-500"
            >
              Sedang Habis
            </button>
          ) : qtyInCart > 0 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleChangeQty(item.id_menu, -1)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 text-sm font-bold text-[#0F172A] hover:bg-slate-100"
                aria-label={`Kurangi ${item.nama_menu}`}
              >
                −
              </button>
              <span className="w-5 text-center text-sm font-bold text-[#0F172A]">
                {qtyInCart}
              </span>
              <button
                type="button"
                onClick={() => handleChangeQty(item.id_menu, 1)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#2F5BFF] text-sm font-bold text-white hover:bg-[#2148DB]"
                aria-label={`Tambah ${item.nama_menu}`}
              >
                +
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleChangeQty(item.id_menu, 1)}
              className="min-h-[38px] rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#2148DB]"
            >
              + Tambah
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <main className="min-h-screen bg-[#FFFFFF] pb-28 text-[#0F172A]">
      {/* Sticky Clean Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0">
            <Link
              href="/"
              className="text-[11px] font-bold uppercase tracking-wider text-[#2F5BFF]"
            >
              ANCESTRAL TABLE GUIDE
            </Link>
            <h1 className="truncate text-lg font-extrabold text-[#0F172A]">
              {cafeInfo?.nama_kafe ?? "Memuat Kafe..."}
            </h1>
          </div>
          <span className="shrink-0 rounded-full bg-[#2F5BFF] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs">
            Meja #{tableNo}
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-2xl space-y-6 px-4 pt-4">
        {/* Sapaan Cuaca Aktif */}
        <section
          className={`rounded-2xl border px-4 py-3.5 ${weatherGreeting.badgeClass}`}
        >
          <p className="text-xs font-bold">{weatherGreeting.label}</p>
          <p className="mt-0.5 text-xs leading-relaxed">
            {weatherGreeting.greeting}
          </p>
        </section>

        {/* Tombol Bantu Pilihkan Sajian */}
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-[#2F5BFF]/25 bg-[#2F5BFF]/5 p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F172A]">
              Bingung mau pesan apa?
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Ceritakan suasana Anda untuk mendapat Saran Paduan Sajian. Sisa
              Sesi Coba Hari Ini:{" "}
              <span className="font-bold text-[#2F5BFF]">
                {remainingQuota}/{quotaLimit}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSommelierOpen(true)}
            className="shrink-0 min-h-[44px] rounded-xl bg-[#2F5BFF] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#2148DB]"
          >
            Bantu Pilihkan Sajian
          </button>
        </section>

        {loading ? (
          <div className="space-y-3">
            <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        ) : errorMessage ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
            <p className="font-semibold">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void fetchMenu()}
              className="mt-3 rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
            >
              Muat Ulang Menu
            </button>
          </div>
        ) : catalog ? (
          <>
            {/* Rak 1: Pilihan Spesial Hari Ini */}
            {catalog.spotlightRack.length > 0 && (
              <section aria-labelledby="rak-spesial">
                <div className="mb-3 flex items-center justify-between">
                  <h2
                    id="rak-spesial"
                    className="text-base font-extrabold text-[#0F172A]"
                  >
                    Pilihan Spesial Hari Ini
                  </h2>
                  <span className="text-xs font-semibold text-[#2F5BFF]">
                    Sorotan Barista
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {catalog.spotlightRack.map(renderMenuCard)}
                </div>
              </section>
            )}

            {/* Rak 2: Cocok untuk Cuaca Hari Ini */}
            {catalog.weatherMatched.length > 0 && (
              <section aria-labelledby="rak-cuaca">
                <div className="mb-3 flex items-center justify-between">
                  <h2
                    id="rak-cuaca"
                    className="text-base font-extrabold text-[#0F172A]"
                  >
                    Cocok untuk Cuaca Hari Ini
                  </h2>
                  <span className="text-xs font-medium text-slate-500">
                    {weatherStatus === "PANAS"
                      ? "Pilihan Segar"
                      : "Pilihan Hangat"}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {catalog.weatherMatched.map(renderMenuCard)}
                </div>
              </section>
            )}

            {/* Rak 3: Katalog Standar + Tab Kategori */}
            <section aria-labelledby="rak-standar">
              <div className="mb-3">
                <h2
                  id="rak-standar"
                  className="text-base font-extrabold text-[#0F172A]"
                >
                  Katalog Standar
                </h2>
                <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
                  {CATEGORY_TABS.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`shrink-0 min-h-[38px] rounded-full px-4 py-1.5 text-xs font-bold transition ${
                          active
                            ? "bg-[#0F172A] text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:border-[#2F5BFF]"
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {standardItems.length === 0 ? (
                <p className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                  Seluruh sajian pada kategori ini sudah ditampilkan di rak atas.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {standardItems.map(renderMenuCard)}
                </div>
              )}
            </section>
          </>
        ) : null}
      </div>

      {/* Sticky Bottom Cart Bar */}
      {totalItems > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-500">
                {totalItems} sajian dipilih
              </p>
              <p className="text-base font-extrabold text-[#0F172A]">
                {formatRupiah(totalPrice)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="min-h-[46px] rounded-xl bg-[#2F5BFF] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#2148DB]"
            >
              Lihat Pesanan
            </button>
          </div>
        </div>
      )}

      {/* Drawer Bantu Pilihkan Sajian */}
      <SommelierDrawer
        open={sommelierOpen}
        onClose={() => setSommelierOpen(false)}
        cafeSlug={slug}
        cafeName={cafeInfo?.nama_kafe ?? slug}
        deviceKey={deviceKey}
        remainingQuota={remainingQuota}
        quotaLimit={quotaLimit}
        onQuotaUpdate={(rem, lim) => {
          setRemainingQuota(rem);
          setQuotaLimit(lim);
        }}
        onAddMenuById={(idMenu) => handleChangeQty(idMenu, 1)}
      />

      {/* Drawer Layar 3: Ringkasan Pesanan & Redeem Code */}
      <CartCheckoutDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cafeSlug={slug}
        tableNo={tableNo}
        cart={cartEntries}
        onChangeQty={handleChangeQty}
        onRemoveItem={handleRemoveItem}
        onOrderCreated={() => {
          setCartMap({});
          setCartOpen(false);
        }}
      />
    </main>
  );
}
