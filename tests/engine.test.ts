import { describe, expect, it, vi } from "vitest";
import { sortMenuCatalog } from "@/lib/menu-engine";
import {
  checkAndConsumeSommelierQuota,
  InMemoryQuotaStore,
  MAX_DAILY_SOMMELIER_QUOTA,
  QUOTA_EXCEEDED_MESSAGE,
} from "@/lib/quota";
import { calculateEarnedPoints, validateRedeemRecord } from "@/lib/redeem";
import {
  containsTechnicalJargon,
  runSommelierEngine,
  validateSommelierOutputAgainstCatalog,
} from "@/lib/sommelier-engine";
import {
  computeWeatherOverrideUntil,
  evaluateManualWeatherOverride,
  mapOpenMeteoToWeatherStatus,
  resolveEffectiveWeather,
} from "@/lib/weather";
import type { LlmUsageLog, MenuItem } from "@/types/database";

const DEMO_CAFE_ID = "00000000-0000-0000-0000-000000000001";

function buildDemoMenuItems(): MenuItem[] {
  const updatedAt = "2026-12-24T08:00:00.000Z";
  return [
    {
      id: "m1",
      cafe_id: DEMO_CAFE_ID,
      id_menu: "KOP-01",
      nama_menu: "Es Kopi Susu Gula Aren Ancestral",
      kategori: "Kopi",
      harga: 28000,
      deskripsi_rasa: "Creamy gula aren organik.",
      tag_cuaca: "Panas",
      status_stok: "Prioritas",
      is_menu_baru: false,
      rekomendasi_pasangan_id: "PST-01",
      catatan_alergen: "Mengandung susu sapi (tersedia opsi oat milk)",
      updated_at: updatedAt,
    },
    {
      id: "m2",
      cafe_id: DEMO_CAFE_ID,
      id_menu: "PST-01",
      nama_menu: "Butter Croissant Hangat",
      kategori: "Camilan/Pastry",
      harga: 25000,
      deskripsi_rasa: "Croissant mentega renyah.",
      tag_cuaca: "Hujan",
      status_stok: "Prioritas",
      is_menu_baru: false,
      rekomendasi_pasangan_id: "KOP-01",
      catatan_alergen: "Mengandung gluten, susu sapi, telur",
      updated_at: updatedAt,
    },
    {
      id: "m3",
      cafe_id: DEMO_CAFE_ID,
      id_menu: "NKP-02",
      nama_menu: "Matcha Oat Cloud",
      kategori: "Non-Kopi",
      harga: 35000,
      deskripsi_rasa: "Matcha Jepang dengan susu oat.",
      tag_cuaca: "Netral",
      status_stok: "Tersedia",
      is_menu_baru: true,
      rekomendasi_pasangan_id: "PST-01",
      catatan_alergen: "Bebas susu sapi (mengandung oat)",
      updated_at: updatedAt,
    },
    {
      id: "m4",
      cafe_id: DEMO_CAFE_ID,
      id_menu: "NKP-03",
      nama_menu: "Lychee Mint Sparkling Tea",
      kategori: "Non-Kopi",
      harga: 27000,
      deskripsi_rasa: "Teh leci bersoda dingin segar.",
      tag_cuaca: "Panas",
      status_stok: "Tersedia",
      is_menu_baru: false,
      rekomendasi_pasangan_id: "MKN-01",
      catatan_alergen: "Bebas susu, bebas gluten, bebas kacang",
      updated_at: updatedAt,
    },
    {
      id: "m5",
      cafe_id: DEMO_CAFE_ID,
      id_menu: "KOP-02",
      nama_menu: "Hot Cappuccino Cinnamon",
      kategori: "Kopi",
      harga: 32000,
      deskripsi_rasa: "Cappuccino hangat dengan kayu manis.",
      tag_cuaca: "Hujan",
      status_stok: "Tersedia",
      is_menu_baru: false,
      rekomendasi_pasangan_id: "PST-01",
      catatan_alergen: "Mengandung susu sapi",
      updated_at: updatedAt,
    },
    {
      id: "m6",
      cafe_id: DEMO_CAFE_ID,
      id_menu: "MKN-01",
      nama_menu: "Nasi Ayam Sambal Matah",
      kategori: "Makanan Berat",
      harga: 45000,
      deskripsi_rasa: "Ayam crispy dengan sambal matah.",
      tag_cuaca: "Netral",
      status_stok: "Tersedia",
      is_menu_baru: false,
      rekomendasi_pasangan_id: "NKP-03",
      catatan_alergen: "Mengandung gluten dan terasi udang",
      updated_at: updatedAt,
    },
    {
      id: "m7",
      cafe_id: DEMO_CAFE_ID,
      id_menu: "PST-03",
      nama_menu: "Burnt Basque Cheesecake",
      kategori: "Camilan/Pastry",
      harga: 38000,
      deskripsi_rasa: "Cheesecake panggang lembut.",
      tag_cuaca: "Netral",
      status_stok: "Habis",
      is_menu_baru: false,
      rekomendasi_pasangan_id: null,
      catatan_alergen: "Mengandung susu sapi dan telur",
      updated_at: updatedAt,
    },
  ];
}

// ============================================================================
// 1. Hierarki Pengurutan Menu (Stok Prioritas / Menu Baru menang di atas Cuaca)
// ============================================================================
describe("1. Deterministic Menu Sorting Hierarchy", () => {
  it("menempatkan Prioritas & Menu Baru di Rak Sorotan Hari Ini di atas menu cocok cuaca", () => {
    const items = buildDemoMenuItems();
    const sorted = sortMenuCatalog(items, "PANAS");

    expect(sorted.spotlightTitle).toBe("Rak Sorotan Hari Ini");

    // PST-01 bertag Hujan tapi berstatus Prioritas -> HARUS tetap di Rak Sorotan (#1), menang di atas NKP-03 yang bertag Panas!
    const spotlightIds = sorted.spotlightRack.map((i) => i.id_menu);
    expect(spotlightIds).toContain("KOP-01");
    expect(spotlightIds).toContain("PST-01");
    expect(spotlightIds).toContain("NKP-02");
    expect(sorted.spotlightRack.every((i) => i.priorityRank === 1)).toBe(true);

    // Prioritas #2: hanya NKP-03 (tag Panas, bukan Prioritas & bukan Menu Baru)
    expect(sorted.weatherMatched.map((i) => i.id_menu)).toEqual(["NKP-03"]);
    expect(sorted.weatherMatched[0].priorityRank).toBe(2);

    // Prioritas #3: KOP-02 & MKN-01 (tersedia reguler)
    expect(sorted.regularByCategory["Kopi"].map((i) => i.id_menu)).toEqual([
      "KOP-02",
    ]);
    expect(
      sorted.regularByCategory["Makanan Berat"].map((i) => i.id_menu)
    ).toEqual(["MKN-01"]);

    // Prioritas #4: PST-03 (Habis) tetap tampil dengan isAvailable: false
    expect(sorted.unavailableItems.map((i) => i.id_menu)).toEqual(["PST-03"]);
    expect(sorted.unavailableItems[0].isAvailable).toBe(false);
    expect(sorted.unavailableItems[0].priorityRank).toBe(4);

    // Urutan flat harus monotonik 1 -> 2 -> 3 -> 4
    const ranks = sorted.orderedItems.map((i) => i.priorityRank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it("mendukung parameter simulasi publik (simWeather & simPriorityId) tanpa memutasi data asli", () => {
    const items = buildDemoMenuItems();
    const originalStatusMkn01 = items.find(
      (i) => i.id_menu === "MKN-01"
    )?.status_stok;

    const simulated = sortMenuCatalog(items, "NETRAL", {
      simWeather: "HUJAN_SEJUK",
      simPriorityId: "MKN-01",
    });

    expect(simulated.isSimulated).toBe(true);
    expect(simulated.effectiveWeather).toBe("HUJAN_SEJUK");
    expect(simulated.spotlightRack[0].id_menu).toBe("MKN-01");
    expect(simulated.spotlightRack[0].isSimulatedPriority).toBe(true);
    expect(simulated.weatherMatched.map((i) => i.id_menu)).toEqual(["KOP-02"]);

    // Objek sumber tidak berubah
    expect(items.find((i) => i.id_menu === "MKN-01")?.status_stok).toBe(
      originalStatusMkn01
    );
  });
});

// ============================================================================
// 2. Auto-Reset Koreksi Cuaca Manual Setelah 3 Jam + Pemetaan Open-Meteo
// ============================================================================
describe("2. Weather Engine & 3-Hour Manual Override Auto-Reset", () => {
  it("memetakan suhu & kode WMO Open-Meteo secara tepat ke PANAS, HUJAN_SEJUK, dan NETRAL", () => {
    expect(mapOpenMeteoToWeatherStatus(33.2, 0)).toBe("PANAS");
    expect(mapOpenMeteoToWeatherStatus(24.0, 1)).toBe("HUJAN_SEJUK");
    expect(mapOpenMeteoToWeatherStatus(29.0, 61)).toBe("HUJAN_SEJUK"); // hujan
    expect(mapOpenMeteoToWeatherStatus(31.0, 3)).toBe("HUJAN_SEJUK"); // mendung/overcast
    expect(mapOpenMeteoToWeatherStatus(27.5, 1)).toBe("NETRAL");
  });

  it("mempertahankan koreksi manual sebelum 3 jam dan auto-reset ke AUTO tepat setelah 3 jam", async () => {
    const start = new Date("2026-12-24T02:00:00.000Z");
    const overrideUntil = computeWeatherOverrideUntil(start); // +3 jam = 05:00:00Z

    // 2 jam 59 menit kemudian -> masih aktif
    const beforeExpiry = new Date("2026-12-24T04:59:00.000Z");
    const activeEval = evaluateManualWeatherOverride(
      "HUJAN_SEJUK",
      overrideUntil,
      beforeExpiry
    );
    expect(activeEval.isOverrideActive).toBe(true);
    expect(activeEval.shouldResetToAuto).toBe(false);

    // 3 jam 1 menit kemudian -> auto-reset ke AUTO & ambil cache/Open-Meteo
    const afterExpiry = new Date("2026-12-24T05:01:00.000Z");
    const onResetOverride = vi.fn(async () => {});
    const onUpdateCache = vi.fn(async () => {});
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          current: { temperature_2m: 32.4, weather_code: 0 },
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const resolved = await resolveEffectiveWeather(
      {
        lat_koordinat: -6.2607,
        lon_koordinat: 106.8133,
        weather_cache_status: "NETRAL",
        weather_cache_temp_c: 28,
        weather_cache_updated_at: "2026-12-24T04:00:00.000Z", // > 30 menit -> stale
        weather_override_mode: "HUJAN_SEJUK",
        weather_override_until: overrideUntil,
      },
      {
        now: afterExpiry,
        fetchFn: mockFetch,
        onResetOverride,
        onUpdateCache,
      }
    );

    expect(onResetOverride).toHaveBeenCalledTimes(1);
    expect(onUpdateCache).toHaveBeenCalledTimes(1);
    expect(resolved.overrideWasAutoReset).toBe(true);
    expect(resolved.overrideActive).toBe(false);
    expect(resolved.overrideMode).toBe("AUTO");
    expect(resolved.status).toBe("PANAS");
    expect(resolved.source).toBe("OPEN_METEO");
  });
});

// ============================================================================
// 3. Validasi Redeem Code (Menolak Terpakai & Kedaluwarsa)
// ============================================================================
describe("3. Redeem Code Validator & Points Calculator", () => {
  const today = "2026-12-24";

  it("menerima kode Aktif yang belum kedaluwarsa (case-insensitive)", () => {
    const res = validateRedeemRecord(
      {
        id: "cust-1",
        nama_panggilan: "Raka",
        kode_redeem_aktif: "ATG-DEMO1",
        nilai_potongan: 15000,
        tgl_expired_redeem: "2026-12-31",
        status_redeem: "Aktif",
      },
      "atg-demo1",
      today
    );

    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.code).toBe("ATG-DEMO1");
      expect(res.discountAmount).toBe(15000);
    }
  });

  it("menolak kode yang sudah Terpakai", () => {
    const res = validateRedeemRecord(
      {
        id: "cust-1",
        nama_panggilan: "Raka",
        kode_redeem_aktif: "ATG-DEMO1",
        nilai_potongan: 15000,
        tgl_expired_redeem: "2026-12-31",
        status_redeem: "Terpakai",
      },
      "ATG-DEMO1",
      today
    );

    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.reason).toBe("ALREADY_USED");
    }
  });

  it("menolak kode yang sudah melewati tgl_expired_redeem maupun berstatus Kedaluwarsa", () => {
    const expiredDateRes = validateRedeemRecord(
      {
        id: "cust-1",
        nama_panggilan: "Raka",
        kode_redeem_aktif: "ATG-OLD1",
        nilai_potongan: 10000,
        tgl_expired_redeem: "2026-12-23",
        status_redeem: "Aktif",
      },
      "ATG-OLD1",
      today
    );
    expect(expiredDateRes.valid).toBe(false);
    if (!expiredDateRes.valid) {
      expect(expiredDateRes.reason).toBe("EXPIRED");
    }

    const expiredStatusRes = validateRedeemRecord(
      {
        id: "cust-2",
        nama_panggilan: "Dina",
        kode_redeem_aktif: "ATG-OLD2",
        nilai_potongan: 10000,
        tgl_expired_redeem: "2026-12-31",
        status_redeem: "Kedaluwarsa",
      },
      "ATG-OLD2",
      today
    );
    expect(expiredStatusRes.valid).toBe(false);
    if (!expiredStatusRes.valid) {
      expect(expiredStatusRes.reason).toBe("EXPIRED");
    }
  });

  it("menghitung poin transaksi berdasarkan aturan Rp10.000 = 10 poin", () => {
    expect(calculateEarnedPoints(58000, 10000)).toBe(50);
    expect(calculateEarnedPoints(9900, 10000)).toBe(0);
    expect(calculateEarnedPoints(100000, 10000)).toBe(100);
  });
});

// ============================================================================
// 4. Demo Quota Guard (Menolak Percobaan ke-6 + Reset 00:00 WIB)
// ============================================================================
describe("4. Demo Quota Guard (Max 5/Day/Device, Reset 00:00 WIB)", () => {
  it("mengizinkan 5 percobaan pertama dan menolak percobaan ke-6 dengan pesan ramah tanpa jargon teknis", async () => {
    const store = new InMemoryQuotaStore();
    const deviceKey = "device-test-001";
    const beforeMidnightWib = new Date("2026-12-24T16:55:00.000Z"); // 23:55 WIB

    for (let attempt = 1; attempt <= MAX_DAILY_SOMMELIER_QUOTA; attempt++) {
      const res = await checkAndConsumeSommelierQuota({
        deviceKey,
        store,
        now: beforeMidnightWib,
      });
      expect(res.allowed).toBe(true);
      expect(res.remainingQuota).toBe(MAX_DAILY_SOMMELIER_QUOTA - attempt);
    }

    // Percobaan ke-6 harus ditolak
    const sixth = await checkAndConsumeSommelierQuota({
      deviceKey,
      store,
      now: beforeMidnightWib,
    });
    expect(sixth.allowed).toBe(false);
    expect(sixth.remainingQuota).toBe(0);
    expect(sixth.message).toBe(QUOTA_EXCEEDED_MESSAGE);
    expect(containsTechnicalJargon(sixth.message ?? "")).toBe(false);

    // Setelah 00:00 WIB hari berikutnya (17:01 UTC = 00:01 WIB) -> kuota reset otomatis!
    const afterMidnightWib = new Date("2026-12-24T17:01:00.000Z");
    const nextDay = await checkAndConsumeSommelierQuota({
      deviceKey,
      store,
      now: afterMidnightWib,
    });
    expect(nextDay.allowed).toBe(true);
    expect(nextDay.remainingQuota).toBe(4);
    expect(nextDay.quotaDateWib).toBe("2026-12-25");
  });
});

// ============================================================================
// 5. Validasi Skema JSON AI Sommelier, Retry 2x, & Honest Fallback
// ============================================================================
describe("5. AI Sommelier Structured JSON Validation & Honest Fallback", () => {
  it("menolak id_menu yang halusinasi atau berstatus Habis dari katalog aktif", () => {
    const items = buildDemoMenuItems();

    const hallucinated = validateSommelierOutputAgainstCatalog(
      {
        recommendations: [
          { id_menu: "FAKE-999", reason: "Menu karangan." },
          { id_menu: "PST-03", reason: "Cheesecake yang sebenarnya Habis." },
        ],
        explanation: "Pilihan terbaik hari ini.",
        pairing_note: "Cocok dengan kopi.",
        honest_fallback_triggered: false,
      },
      items
    );

    expect(hallucinated.ok).toBe(false);

    const valid = validateSommelierOutputAgainstCatalog(
      {
        recommendations: [
          { id_menu: "KOP-01", reason: "Segar dan creamy untuk cuaca panas." },
          { id_menu: "PST-01", reason: "Croissant hangat renyah." },
        ],
        explanation: "Kombinasi favorit untuk menemani sore Anda.",
        pairing_note: "Es Kopi Susu sangat pas dipadukan dengan Butter Croissant.",
        honest_fallback_triggered: false,
      },
      items
    );

    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.recommendations).toHaveLength(2);
    }
  });

  it("melakukan retry 2x pada error transient 429/503 dan mencatat biaya token ke logger", async () => {
    const items = buildDemoMenuItems();
    const usageLogs: LlmUsageLog[] = [];
    let callCount = 0;

    const mockFetch = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response("Rate limit", { status: 429 });
      }
      if (callCount === 2) {
        return new Response("Service unavailable", { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      recommendations: [
                        {
                          id_menu: "NKP-03",
                          reason: "Sangat segar untuk melepas dahaga di siang panas.",
                        },
                      ],
                      explanation: "Pilihan menyegarkan tanpa kopi untuk menemani santai Anda.",
                      pairing_note: "Cocok ditemani Butter Croissant Hangat.",
                      honest_fallback_triggered: false,
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 420,
            candidatesTokenCount: 110,
          },
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const output = await runSommelierEngine(
      {
        cafe: {
          id: DEMO_CAFE_ID,
          nama_kafe: "Kafe Contoh Ancestral",
          gaya_bahasa: "Ramah dan hangat",
        },
        menuItems: items,
        activeWeather: "PANAS",
        moodPreset: "Butuh yang segar non-kopi",
      },
      {
        apiKey: "test-api-key",
        model: "gemini-3.5-flash-lite",
        fetchFn: mockFetch,
        retryDelayMs: 1,
        maxRetries: 2,
        logUsage: async (entry) => {
          usageLogs.push(entry);
        },
      }
    );

    expect(callCount).toBe(3);
    expect(output.meta.isFallback).toBe(false);
    expect(output.recommendations[0].id_menu).toBe("NKP-03");
    expect(usageLogs).toHaveLength(1);
    expect(usageLogs[0].input_tokens).toBe(420);
    expect(usageLogs[0].output_tokens).toBe(110);
    expect(usageLogs[0].cost_usd).toBeGreaterThan(0);
    expect(containsTechnicalJargon(output.explanation)).toBe(false);
  });

  it("memicu Honest Fallback yang mengarahkan ke barista tanpa jargon AI saat ditanya halal/alergen di luar data", async () => {
    const items = buildDemoMenuItems();
    const usageLogs: LlmUsageLog[] = [];

    const output = await runSommelierEngine(
      {
        cafe: {
          id: DEMO_CAFE_ID,
          nama_kafe: "Kafe Contoh Ancestral",
          gaya_bahasa: "Ramah dan jujur",
        },
        menuItems: items,
        activeWeather: "HUJAN_SEJUK",
        moodPreset: "Tanya bahan",
        customNote: "Apakah semua menu sudah bersertifikat halal MUI dan bebas rum/alkohol?",
      },
      {
        apiKey: "", // uji jalur honest fallback deterministik
        logUsage: async (entry) => {
          usageLogs.push(entry);
        },
      }
    );

    expect(output.honest_fallback_triggered).toBe(true);
    expect(output.meta.isFallback).toBe(true);
    expect(output.explanation.toLowerCase()).toContain("barista");
    expect(containsTechnicalJargon(output.explanation)).toBe(false);
    expect(containsTechnicalJargon(output.pairing_note)).toBe(false);
    expect(output.recommendations.length).toBeGreaterThan(0);
    expect(output.recommendations.length).toBeLessThanOrEqual(3);
    expect(
      output.recommendations.every((r) => r.id_menu !== "PST-03")
    ).toBe(true); // menu Habis tidak pernah direkomendasikan
    expect(usageLogs).toHaveLength(1);
    expect(usageLogs[0].is_fallback).toBe(true);
  });
});
