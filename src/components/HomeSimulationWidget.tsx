"use client";

import { useCallback, useEffect, useState } from "react";
import {
  formatRupiah,
  getOrCreateDeviceKey,
  getWeatherGreeting,
} from "@/lib/format";
import type { EnrichedMenuItem, SortedMenuCatalog } from "@/lib/menu-engine";
import type { WeatherStatus } from "@/types/database";

type SimWeatherChoice = "AUTO" | "PANAS" | "HUJAN_SEJUK";

interface MenuResponsePayload {
  ok: boolean;
  cafe?: {
    nama_kafe: string;
    slug: string;
  };
  weather?: {
    actualStatus: WeatherStatus;
    effectiveStatus: WeatherStatus;
    tempC: number | null;
  };
  catalog?: SortedMenuCatalog;
  error?: string;
}

const QUICK_TOGGLE_ITEMS = [
  { id: "NKP-03", label: "Lychee Mint Sparkling Tea" },
  { id: "KOP-02", label: "Hot Cappuccino Cinnamon" },
  { id: "MKN-01", label: "Nasi Ayam Sambal Matah" },
  { id: "KOP-01", label: "Es Kopi Susu Gula Aren" },
];

export default function HomeSimulationWidget() {
  const [simWeather, setSimWeather] = useState<SimWeatherChoice>("AUTO");
  const [simPriorityId, setSimPriorityId] = useState<string>("");
  const [simOutOfStockId, setSimOutOfStockId] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<SortedMenuCatalog | null>(null);
  const [effectiveWeather, setEffectiveWeather] =
    useState<WeatherStatus>("NETRAL");
  const [tempC, setTempC] = useState<number | null>(null);
  const [remainingQuota, setRemainingQuota] = useState<number>(5);
  const [quotaLimit, setQuotaLimit] = useState<number>(5);

  const loadSimulation = useCallback(
    async (
      weatherChoice: SimWeatherChoice,
      priorityId: string,
      outOfStockId: string
    ) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const params = new URLSearchParams({ cafe: "kafe-contoh" });
        if (weatherChoice !== "AUTO") {
          params.set("simWeather", weatherChoice);
        }
        if (priorityId) {
          params.set("simPriorityId", priorityId);
        }
        if (outOfStockId) {
          params.set("simOutOfStockId", outOfStockId);
        }

        const res = await fetch(`/api/menu?${params.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as MenuResponsePayload;

        if (!res.ok || !data.ok || !data.catalog) {
          setErrorMessage(
            data.error ??
              "Daftar menu contoh belum terhubung. Pastikan kafe contoh sudah disiapkan."
          );
          return;
        }

        setCatalog(data.catalog);
        setEffectiveWeather(data.weather?.effectiveStatus ?? "NETRAL");
        setTempC(data.weather?.tempC ?? null);
      } catch {
        setErrorMessage(
          "Tidak dapat memuat simulasi menu saat ini. Silakan coba muat ulang."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadSimulation(simWeather, simPriorityId, simOutOfStockId);
  }, [simWeather, simPriorityId, simOutOfStockId, loadSimulation]);

  useEffect(() => {
    const deviceKey = getOrCreateDeviceKey();
    void fetch(`/api/quota?deviceKey=${encodeURIComponent(deviceKey)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data: { remainingQuota?: number; limit?: number }) => {
        if (typeof data.remainingQuota === "number") {
          setRemainingQuota(data.remainingQuota);
        }
        if (typeof data.limit === "number") {
          setQuotaLimit(data.limit);
        }
      })
      .catch(() => {});
  }, []);

  const weatherInfo = getWeatherGreeting(effectiveWeather, tempC);

  const handleTogglePriority = (idMenu: string) => {
    setSimOutOfStockId((prev) => (prev === idMenu ? "" : prev));
    setSimPriorityId((prev) => (prev === idMenu ? "" : idMenu));
  };

  const handleToggleOutOfStock = (idMenu: string) => {
    setSimPriorityId((prev) => (prev === idMenu ? "" : prev));
    setSimOutOfStockId((prev) => (prev === idMenu ? "" : idMenu));
  };

  const renderPreviewRow = (item: EnrichedMenuItem, index: number) => (
    <div
      key={item.id_menu}
      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
        item.isAvailable
          ? "border-slate-200 bg-white"
          : "border-slate-200 bg-slate-50 opacity-60"
      }`}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
            {index + 1}
          </span>
          <p className="truncate text-sm font-semibold text-[#0F172A]">
            {item.nama_menu}
          </p>
          {item.status_stok === "Prioritas" && item.isAvailable && (
            <span className="rounded-full bg-[#2F5BFF]/10 px-2 py-0.5 text-[11px] font-semibold text-[#2F5BFF]">
              Pilihan Hari Ini
            </span>
          )}
          {item.is_menu_baru && item.isAvailable && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              Menu Baru
            </span>
          )}
          {!item.isAvailable && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              Sedang Habis
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          {item.kategori} • Cocok cuaca: {item.tag_cuaca}
        </p>
      </div>
      <span className="shrink-0 text-sm font-bold text-[#0F172A]">
        {formatRupiah(item.harga)}
      </span>
    </div>
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center rounded-full bg-[#2F5BFF]/10 px-3 py-1 text-xs font-semibold text-[#2F5BFF]">
            Simulasi Langsung — Kafe Contoh
          </span>
          <h2 className="mt-2 text-lg font-bold text-[#0F172A] sm:text-xl">
            Lihat Urutan Menu Berubah Otomatis
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Ubah cuaca atau sorotan stok di bawah ini untuk melihat bagaimana
            buku menu tamu otomatis menata ulang sajian tanpa perlu cetak ulang.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-right">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Sisa Sesi Coba Hari Ini
          </p>
          <p className="text-base font-bold text-[#2F5BFF]">
            {remainingQuota}/{quotaLimit}
          </p>
        </div>
      </div>

      {/* Kontrol Simulasi */}
      <div className="mt-5 grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            1. Kondisi Cuaca Sekitar Kafe
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                { value: "AUTO", label: "Otomatis" },
                { value: "PANAS", label: "Panas" },
                { value: "HUJAN_SEJUK", label: "Hujan/Teduh" },
              ] as const
            ).map((opt) => {
              const active = simWeather === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSimWeather(opt.value)}
                  className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-[#2F5BFF] text-white shadow-sm"
                      : "border border-slate-200 bg-white text-[#0F172A] hover:border-[#2F5BFF]/50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            2. Simulasi Stok Barista (Prioritas / Habis)
          </p>
          <div className="mt-2 space-y-2">
            {QUICK_TOGGLE_ITEMS.slice(0, 2).map((item) => {
              const isPrio = simPriorityId === item.id;
              const isOut = simOutOfStockId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5"
                >
                  <span className="truncate text-xs font-medium text-[#0F172A]">
                    {item.label}
                  </span>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleTogglePriority(item.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        isPrio
                          ? "bg-[#2F5BFF] text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      Prioritas
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleOutOfStock(item.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        isOut
                          ? "bg-rose-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      Habis
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Status Cuaca Aktif */}
      <div
        className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${weatherInfo.badgeClass}`}
      >
        <span className="font-semibold">{weatherInfo.label}</span>
        <span>{weatherInfo.greeting}</span>
      </div>

      {/* Hasil Urutan Menu Real-Time */}
      <div className="mt-4">
        {loading ? (
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : errorMessage ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {errorMessage}
          </div>
        ) : catalog ? (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#2F5BFF]">
                Rak 1 — Pilihan Spesial Hari Ini (Selalu Teratas)
              </p>
              <div className="space-y-2">
                {catalog.spotlightRack
                  .slice(0, 4)
                  .map((item, idx) => renderPreviewRow(item, idx))}
              </div>
            </div>

            {catalog.weatherMatched.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                  Rak 2 — Cocok untuk Cuaca Hari Ini
                </p>
                <div className="space-y-2">
                  {catalog.weatherMatched
                    .slice(0, 3)
                    .map((item, idx) =>
                      renderPreviewRow(item, catalog.spotlightRack.length + idx)
                    )}
                </div>
              </div>
            )}

            {catalog.unavailableItems.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                  Sedang Habis (Otomatis Dinonaktifkan Halus)
                </p>
                <div className="space-y-2">
                  {catalog.unavailableItems
                    .slice(0, 2)
                    .map((item, idx) =>
                      renderPreviewRow(
                        item,
                        catalog.orderedItems.length -
                          catalog.unavailableItems.length +
                          idx
                      )
                    )}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
