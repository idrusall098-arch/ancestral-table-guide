import type {
  MenuCategory,
  MenuItem,
  MenuWeatherTag,
  WeatherStatus,
} from "@/types/database";

export const CATEGORY_DISPLAY_ORDER: MenuCategory[] = [
  "Kopi",
  "Non-Kopi",
  "Makanan Berat",
  "Camilan/Pastry",
];

export type MenuPrioritySection =
  | "SPOTLIGHT"
  | "WEATHER_MATCH"
  | "REGULAR"
  | "UNAVAILABLE";

export interface PairedMenuSummary {
  id_menu: string;
  nama_menu: string;
  harga: number;
  isAvailable: boolean;
}

export interface EnrichedMenuItem extends MenuItem {
  priorityRank: 1 | 2 | 3 | 4;
  section: MenuPrioritySection;
  isAvailable: boolean;
  isWeatherMatch: boolean;
  isSimulatedPriority: boolean;
  badges: string[];
  pairedMenu: PairedMenuSummary | null;
}

export interface MenuSimulationOptions {
  simWeather?: "PANAS" | "HUJAN_SEJUK" | null;
  simPriorityId?: string | null;
  simOutOfStockId?: string | null;
}

export interface SortedMenuCatalog {
  effectiveWeather: WeatherStatus;
  isSimulated: boolean;
  simulation: {
    simWeather: "PANAS" | "HUJAN_SEJUK" | null;
    simPriorityId: string | null;
    simOutOfStockId: string | null;
  };
  spotlightTitle: string;
  spotlightRack: EnrichedMenuItem[];
  weatherMatched: EnrichedMenuItem[];
  regularByCategory: Record<MenuCategory, EnrichedMenuItem[]>;
  unavailableItems: EnrichedMenuItem[];
  orderedItems: EnrichedMenuItem[];
}

export function doesMenuMatchWeather(
  tagCuaca: MenuWeatherTag,
  activeWeather: WeatherStatus
): boolean {
  if (activeWeather === "PANAS") {
    return tagCuaca === "Panas";
  }
  if (activeWeather === "HUJAN_SEJUK") {
    return tagCuaca === "Hujan";
  }
  return false;
}

function getCategoryOrderIndex(kategori: MenuCategory): number {
  const idx = CATEGORY_DISPLAY_ORDER.indexOf(kategori);
  return idx === -1 ? CATEGORY_DISPLAY_ORDER.length : idx;
}

function compareByCategoryThenName(a: MenuItem, b: MenuItem): number {
  const catDiff =
    getCategoryOrderIndex(a.kategori) - getCategoryOrderIndex(b.kategori);
  if (catDiff !== 0) {
    return catDiff;
  }
  return a.nama_menu.localeCompare(b.nama_menu, "id");
}

/**
 * Mesin Pengurutan Katalog Deterministik (100% NON-LLM):
 * - Prioritas #1: status_stok === 'Prioritas' ATAU is_menu_baru === true (Rak Sorotan Hari Ini — selalu menang di atas cuaca)
 * - Prioritas #2: tag_cuaca cocok dengan cuaca aktif (PANAS -> Panas, HUJAN_SEJUK -> Hujan)
 * - Prioritas #3: Menu reguler tersedia rapi per kategori
 * - Prioritas #4: status_stok === 'Habis' tetap tampil dengan isAvailable: false
 */
export function sortMenuCatalog(
  rawItems: MenuItem[],
  activeWeather: WeatherStatus,
  options: MenuSimulationOptions = {}
): SortedMenuCatalog {
  const simWeather = options.simWeather ?? null;
  const simPriorityId = options.simPriorityId?.trim() || null;
  const simOutOfStockId = options.simOutOfStockId?.trim() || null;
  const effectiveWeather: WeatherStatus = simWeather ?? activeWeather;
  const isSimulated = Boolean(simWeather || simPriorityId || simOutOfStockId);

  // Terapkan simulasi prioritas/habis tanpa mengubah objek asli maupun database
  const workingItems: Array<{ item: MenuItem; isSimulatedPriority: boolean }> =
    rawItems.map((item) => {
      const isSimOut =
        Boolean(simOutOfStockId) &&
        item.id_menu.toUpperCase() === simOutOfStockId!.toUpperCase();

      if (isSimOut) {
        return {
          item: {
            ...item,
            status_stok: "Habis",
          },
          isSimulatedPriority: false,
        };
      }

      const isSimPriority =
        Boolean(simPriorityId) &&
        item.id_menu.toUpperCase() === simPriorityId!.toUpperCase();

      if (isSimPriority) {
        return {
          item: {
            ...item,
            status_stok: "Prioritas",
          },
          isSimulatedPriority: true,
        };
      }
      return { item, isSimulatedPriority: false };
    });

  const itemByCode = new Map<string, MenuItem>();
  for (const entry of workingItems) {
    itemByCode.set(entry.item.id_menu.toUpperCase(), entry.item);
  }

  const spotlightRack: EnrichedMenuItem[] = [];
  const weatherMatched: EnrichedMenuItem[] = [];
  const regularItems: EnrichedMenuItem[] = [];
  const unavailableItems: EnrichedMenuItem[] = [];

  for (const { item, isSimulatedPriority } of workingItems) {
    const isAvailable = item.status_stok !== "Habis";
    const isWeatherMatch = doesMenuMatchWeather(item.tag_cuaca, effectiveWeather);

    const pairedRaw = item.rekomendasi_pasangan_id
      ? itemByCode.get(item.rekomendasi_pasangan_id.toUpperCase())
      : undefined;

    const pairedMenu: PairedMenuSummary | null = pairedRaw
      ? {
          id_menu: pairedRaw.id_menu,
          nama_menu: pairedRaw.nama_menu,
          harga: pairedRaw.harga,
          isAvailable: pairedRaw.status_stok !== "Habis",
        }
      : null;

    const badges: string[] = [];
    if (!isAvailable) {
      badges.push("Habis");
    } else {
      if (item.status_stok === "Prioritas") {
        badges.push("Pilihan Barista");
      }
      if (item.is_menu_baru) {
        badges.push("Menu Baru");
      }
      if (isWeatherMatch) {
        badges.push(
          effectiveWeather === "PANAS" ? "Segar untuk Cuaca Panas" : "Hangat untuk Hujan/Sejuk"
        );
      }
    }

    if (!isAvailable) {
      unavailableItems.push({
        ...item,
        priorityRank: 4,
        section: "UNAVAILABLE",
        isAvailable: false,
        isWeatherMatch,
        isSimulatedPriority,
        badges,
        pairedMenu,
      });
      continue;
    }

    if (item.status_stok === "Prioritas" || item.is_menu_baru) {
      spotlightRack.push({
        ...item,
        priorityRank: 1,
        section: "SPOTLIGHT",
        isAvailable: true,
        isWeatherMatch,
        isSimulatedPriority,
        badges,
        pairedMenu,
      });
      continue;
    }

    if (isWeatherMatch) {
      weatherMatched.push({
        ...item,
        priorityRank: 2,
        section: "WEATHER_MATCH",
        isAvailable: true,
        isWeatherMatch: true,
        isSimulatedPriority,
        badges,
        pairedMenu,
      });
      continue;
    }

    regularItems.push({
      ...item,
      priorityRank: 3,
      section: "REGULAR",
      isAvailable: true,
      isWeatherMatch: false,
      isSimulatedPriority,
      badges,
      pairedMenu,
    });
  }

  // Urutan internal Rak Sorotan: Prioritas dulu, lalu Menu Baru, lalu kecocokan cuaca, lalu kategori & nama
  spotlightRack.sort((a, b) => {
    const aSim = a.isSimulatedPriority ? 1 : 0;
    const bSim = b.isSimulatedPriority ? 1 : 0;
    if (aSim !== bSim) return bSim - aSim;

    const aPrio = a.status_stok === "Prioritas" ? 1 : 0;
    const bPrio = b.status_stok === "Prioritas" ? 1 : 0;
    if (aPrio !== bPrio) return bPrio - aPrio;

    const aNew = a.is_menu_baru ? 1 : 0;
    const bNew = b.is_menu_baru ? 1 : 0;
    if (aNew !== bNew) return bNew - aNew;

    const aWeather = a.isWeatherMatch ? 1 : 0;
    const bWeather = b.isWeatherMatch ? 1 : 0;
    if (aWeather !== bWeather) return bWeather - aWeather;

    return compareByCategoryThenName(a, b);
  });

  weatherMatched.sort(compareByCategoryThenName);
  regularItems.sort(compareByCategoryThenName);
  unavailableItems.sort(compareByCategoryThenName);

  const regularByCategory: Record<MenuCategory, EnrichedMenuItem[]> = {
    Kopi: [],
    "Non-Kopi": [],
    "Makanan Berat": [],
    "Camilan/Pastry": [],
  };

  for (const item of regularItems) {
    regularByCategory[item.kategori].push(item);
  }

  const orderedItems: EnrichedMenuItem[] = [
    ...spotlightRack,
    ...weatherMatched,
    ...regularItems,
    ...unavailableItems,
  ];

  return {
    effectiveWeather,
    isSimulated,
    simulation: {
      simWeather,
      simPriorityId,
      simOutOfStockId,
    },
    spotlightTitle: "Rak Sorotan Hari Ini",
    spotlightRack,
    weatherMatched,
    regularByCategory,
    unavailableItems,
    orderedItems,
  };
}
