import { z } from "zod";
import { sortMenuCatalog } from "@/lib/menu-engine";
import type {
  Cafe,
  LlmUsageLog,
  MenuCategory,
  MenuItem,
  WeatherStatus,
} from "@/types/database";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const SommelierRecommendationItemSchema = z.object({
  id_menu: z.string().min(1),
  reason: z.string().min(1).max(300),
});

export const SommelierStructuredResponseSchema = z.object({
  recommendations: z.array(SommelierRecommendationItemSchema).min(1).max(3),
  explanation: z.string().min(1).max(700),
  pairing_note: z.string().max(400),
  honest_fallback_triggered: z.boolean(),
});

export type SommelierStructuredResponse = z.infer<
  typeof SommelierStructuredResponseSchema
>;

export interface SommelierEngineInput {
  cafe: Pick<Cafe, "id" | "nama_kafe" | "gaya_bahasa">;
  menuItems: MenuItem[];
  activeWeather: WeatherStatus;
  moodPreset?: string | null;
  customNote?: string | null;
}

export interface SommelierEnrichedRecommendation {
  id_menu: string;
  nama_menu: string;
  kategori: MenuCategory;
  harga: number;
  catatan_alergen: string | null;
  reason: string;
}

export interface SommelierEngineOutput {
  recommendations: SommelierEnrichedRecommendation[];
  explanation: string;
  pairing_note: string;
  honest_fallback_triggered: boolean;
  meta: {
    model: string;
    isFallback: boolean;
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  };
}

export interface SommelierEngineDeps {
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
  maxRetries?: number;
  logUsage?: (entry: LlmUsageLog) => Promise<void>;
}

const TECHNICAL_JARGON_PATTERNS: RegExp[] = [
  /\bLLM\b/gi,
  /\btokens?\b/gi,
  /\bprompts?\b/gi,
  /\bAPIs?\b/gi,
  /\bdatabases?\b/gi,
  /\bJSON\b/gi,
  /\bGemini\b/gi,
  /\bOpenAI\b/gi,
  /\bSQL\b/gi,
  /\bmodel AI\b/gi,
  /\bserver error\b/gi,
];

const SENSITIVE_DIETARY_KEYWORDS: RegExp[] = [
  /\bhalal\b/i,
  /\bharam\b/i,
  /\bmui\b/i,
  /\bbabi\b/i,
  /\bpork\b/i,
  /\blard\b/i,
  /\balkohol\b/i,
  /\balcohol\b/i,
  /\brum\b/i,
  /\bmirin\b/i,
  /\bangkak\b/i,
  /\balergi\b/i,
  /\balergen\b/i,
  /\bgluten\b/i,
  /\bkacang\b/i,
  /\bpeanut\b/i,
  /\blaktosa\b/i,
  /\bdairy\b/i,
  /\bvegan\b/i,
  /\bvegetarian\b/i,
  /\bshellfish\b/i,
  /\bkerang\b/i,
  /\bkepiting\b/i,
  /\bdiabetes\b/i,
  /\bkalori\b/i,
  /\bkomposisi lengkap\b/i,
  /\bbahan dapur\b/i,
  /\bbersertifikat\b/i,
];

/**
 * Cek apakah teks mengandung jargon teknis AI yang dilarang tampil ke pelanggan.
 */
export function containsTechnicalJargon(text: string): boolean {
  return TECHNICAL_JARGON_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });
}

/**
 * Bersihkan jargon teknis AI jika tidak sengaja keluar dari generator.
 */
export function sanitizeUserFacingText(text: string): string {
  let cleaned = text.trim();
  for (const pattern of TECHNICAL_JARGON_PATTERNS) {
    pattern.lastIndex = 0;
    cleaned = cleaned.replace(pattern, "sistem rekomendasi");
  }
  return cleaned;
}

/**
 * Deteksi apakah tamu menanyakan alergen, status halal, atau detail bahan di luar catatan_alergen.
 */
export function requiresBaristaAllergenConfirmation(
  queryText: string,
  availableItems: MenuItem[]
): { needed: boolean; matchedTerm: string | null } {
  const normalizedQuery = queryText.trim().toLowerCase();
  if (!normalizedQuery) {
    return { needed: false, matchedTerm: null };
  }

  // Sertifikasi halal / alkohol / babi selalu tidak tercakup penuh di catatan_alergen
  const alwaysConfirmPatterns = [
    /\bhalal\b/i,
    /\bharam\b/i,
    /\bmui\b/i,
    /\bbabi\b/i,
    /\bpork\b/i,
    /\blard\b/i,
    /\balkohol\b/i,
    /\balcohol\b/i,
    /\brum\b/i,
    /\bmirin\b/i,
    /\bkalori\b/i,
    /\bdiabetes\b/i,
    /\bkomposisi lengkap\b/i,
    /\bbahan dapur\b/i,
  ];

  for (const p of alwaysConfirmPatterns) {
    const m = normalizedQuery.match(p);
    if (m) {
      return { needed: true, matchedTerm: m[0] };
    }
  }

  // Untuk pertanyaan alergen/bahan spesifik, cek apakah semua catatan_alergen punya informasi eksplisit tentang istilah tsb
  for (const p of SENSITIVE_DIETARY_KEYWORDS) {
    const m = normalizedQuery.match(p);
    if (m) {
      const term = m[0].toLowerCase();
      const anyExplicitMention = availableItems.some((item) =>
        (item.catatan_alergen ?? "").toLowerCase().includes(term)
      );
      if (!anyExplicitMention) {
        return { needed: true, matchedTerm: m[0] };
      }
      // Jika user menyebut kata "alergi" langsung, tetap wajib konfirmasi silang ke barista untuk keamanan pangan
      if (/\balergi\b/i.test(normalizedQuery)) {
        return { needed: true, matchedTerm: m[0] };
      }
    }
  }

  return { needed: false, matchedTerm: null };
}

/**
 * Estimasi biaya USD berdasarkan jumlah token input & output.
 */
export function estimateGeminiCostUsd(
  inputTokens: number,
  outputTokens: number
): number {
  const inputRatePerMillion = 0.075;
  const outputRatePerMillion = 0.3;
  const raw =
    (Math.max(0, inputTokens) / 1_000_000) * inputRatePerMillion +
    (Math.max(0, outputTokens) / 1_000_000) * outputRatePerMillion;
  return Number(raw.toFixed(8));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildHonestDeterministicFallback(params: {
  availableItems: MenuItem[];
  activeWeather: WeatherStatus;
  moodPreset?: string | null;
  customNote?: string | null;
  allergenWarning: boolean;
}): SommelierStructuredResponse {
  const sorted = sortMenuCatalog(params.availableItems, params.activeWeather);
  const candidates = sorted.orderedItems.filter((item) => item.isAvailable);

  const query = `${params.moodPreset ?? ""} ${params.customNote ?? ""}`.toLowerCase();

  // Saring ringan berdasarkan preferensi sederhana (non-kopi / lapar / segar / hangat)
  let filtered = candidates;
  if (/\b(non[- ]?kopi|tanpa kopi|no coffee|teh|matcha)\b/i.test(query)) {
    const nonCoffee = candidates.filter((i) => i.kategori === "Non-Kopi");
    if (nonCoffee.length > 0) filtered = nonCoffee;
  } else if (/\b(lapar|makan|kenyang|berat)\b/i.test(query)) {
    const food = candidates.filter(
      (i) => i.kategori === "Makanan Berat" || i.kategori === "Camilan/Pastry"
    );
    if (food.length > 0) filtered = food;
  }

  const picked = filtered.slice(0, 3);
  const primary = picked[0];

  const recommendations = picked.map((item) => ({
    id_menu: item.id_menu,
    reason: item.isWeatherMatch
      ? `${item.nama_menu} cocok dinikmati saat kondisi cuaca sedang ${
          params.activeWeather === "PANAS" ? "panas" : "sejuk/hujan"
        } — ${item.deskripsi_rasa}`
      : item.deskripsi_rasa || `${item.nama_menu} menjadi pilihan favorit yang tersedia hari ini.`,
  }));

  const pairingTarget = primary?.pairedMenu?.isAvailable
    ? primary.pairedMenu.nama_menu
    : picked[1]?.nama_menu ?? null;

  const explanation = params.allergenWarning
    ? "Informasi detail mengenai bahan khusus, alergen, atau sertifikasi halal di luar catatan menu kami tidak tercantum lengkap di daftar ini. Demi keamanan dan kenyamanan Anda, silakan konfirmasi langsung ke barista di meja kasir sebelum memesan. Sementara itu, berikut beberapa pilihan menu tersedia yang bisa Anda pertimbangkan."
    : `Berikut rekomendasi pilihan yang paling pas untuk menemani waktu Anda di kafe hari ini${
        params.moodPreset ? ` sesuai suasana "${params.moodPreset}"` : ""
      }. Semua menu di bawah ini sedang tersedia dan siap dibuatkan barista.`;

  const pairing_note = pairingTarget
    ? `Pasangan yang nikmat untuk melengkapi pesanan Anda: ${pairingTarget}.`
    : "Anda juga bisa menambahkan camilan hangat di etalase kasir untuk menemani minuman pilihan Anda.";

  return {
    recommendations,
    explanation,
    pairing_note,
    honest_fallback_triggered: true,
  };
}

/**
 * Validasi output JSON terstruktur terhadap skema Zod DAN pastikan seluruh id_menu ada di katalog aktif (tidak habis).
 */
export function validateSommelierOutputAgainstCatalog(
  rawJson: unknown,
  availableItems: MenuItem[]
): { ok: true; data: SommelierStructuredResponse } | { ok: false; error: string } {
  const parsed = SommelierStructuredResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Skema respons tidak valid: ${parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
    };
  }

  const activeIds = new Map<string, MenuItem>();
  for (const item of availableItems) {
    if (item.status_stok !== "Habis") {
      activeIds.set(item.id_menu.toUpperCase(), item);
    }
  }

  const seen = new Set<string>();
  const validRecs: Array<{ id_menu: string; reason: string }> = [];

  for (const rec of parsed.data.recommendations) {
    const key = rec.id_menu.trim().toUpperCase();
    const matched = activeIds.get(key);
    if (!matched || seen.has(key)) {
      continue;
    }
    seen.add(key);
    validRecs.push({
      id_menu: matched.id_menu,
      reason: sanitizeUserFacingText(rec.reason),
    });
  }

  if (validRecs.length === 0) {
    return {
      ok: false,
      error: "Tidak ada rekomendasi id_menu yang valid dari katalog aktif.",
    };
  }

  return {
    ok: true,
    data: {
      recommendations: validRecs.slice(0, 3),
      explanation: sanitizeUserFacingText(parsed.data.explanation),
      pairing_note: sanitizeUserFacingText(parsed.data.pairing_note),
      honest_fallback_triggered: parsed.data.honest_fallback_triggered,
    },
  };
}

function buildGeminiPrompt(input: SommelierEngineInput, availableItems: MenuItem[]): string {
  const compactCatalog = availableItems.map((item) => ({
    id_menu: item.id_menu,
    nama_menu: item.nama_menu,
    kategori: item.kategori,
    harga: item.harga,
    deskripsi_rasa: item.deskripsi_rasa,
    tag_cuaca: item.tag_cuaca,
    status_stok: item.status_stok,
    is_menu_baru: item.is_menu_baru,
    rekomendasi_pasangan_id: item.rekomendasi_pasangan_id,
    catatan_alergen: item.catatan_alergen ?? "Tidak tercantum",
  }));

  return [
    `Anda adalah barista sommelier ramah untuk "${input.cafe.nama_kafe}".`,
    `Gaya bahasa kafe: ${input.cafe.gaya_bahasa}.`,
    `Cuaca aktif saat ini: ${input.activeWeather}.`,
    `Preferensi tamu — Mood: "${input.moodPreset ?? "-"}", Catatan tambahan: "${input.customNote ?? "-"}".`,
    "",
    "ATURAN KETAT:",
    "1. Pilih maksimal 3 rekomendasi yang HANYA berasal dari daftar id_menu di katalog aktif berikut.",
    "2. Prioritaskan menu berstatus Prioritas / is_menu_baru / cocok dengan cuaca aktif jika relevan dengan keinginan tamu.",
    "3. Jika tamu bertanya tentang alergen, sertifikasi halal, alkohol, atau detail bahan yang TIDAK tertulis jelas pada catatan_alergen, WAJIB set honest_fallback_triggered=true dan jelaskan dengan jujur untuk mengonfirmasi langsung ke barista di kasir.",
    "4. DILARANG KERAS menyebut kata teknis seperti LLM, token, prompt, API, database, JSON, Gemini, atau model AI di seluruh teks jawaban.",
    "5. Kembalikan HANYA objek JSON valid dengan kunci persis: recommendations ([{ id_menu, reason }]), explanation (string), pairing_note (string), honest_fallback_triggered (boolean).",
    "",
    `KATALOG AKTIF (JSON): ${JSON.stringify(compactCatalog)}`,
  ].join("\n");
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

/**
 * Jalankan AI Sommelier Engine dengan Gemini Structured JSON, Zod Validation,
 * 2x retry untuk transient 429/503, Honest Fallback, dan Token Cost Logger.
 */
export async function runSommelierEngine(
  input: SommelierEngineInput,
  deps: SommelierEngineDeps = {}
): Promise<SommelierEngineOutput> {
  const startedAt = Date.now();
  const model = deps.model || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const apiKey = deps.apiKey ?? process.env.GEMINI_API_KEY;
  const fetchFn = deps.fetchFn ?? fetch;
  const maxRetries = deps.maxRetries ?? 2;
  const retryDelayMs = deps.retryDelayMs ?? 350;

  const availableItems = input.menuItems.filter(
    (item) => item.status_stok !== "Habis"
  );

  const itemLookup = new Map<string, MenuItem>();
  for (const item of availableItems) {
    itemLookup.set(item.id_menu.toUpperCase(), item);
  }

  const combinedQuery = `${input.moodPreset ?? ""} ${input.customNote ?? ""}`.trim();
  const allergenCheck = requiresBaristaAllergenConfirmation(
    combinedQuery,
    availableItems
  );

  const finalize = async (params: {
    structured: SommelierStructuredResponse;
    isFallback: boolean;
    inputTokens: number;
    outputTokens: number;
  }): Promise<SommelierEngineOutput> => {
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const costUsd = estimateGeminiCostUsd(
      params.inputTokens,
      params.outputTokens
    );

    if (deps.logUsage) {
      try {
        await deps.logUsage({
          cafe_id: input.cafe.id,
          feature: "ai_sommelier",
          model,
          input_tokens: params.inputTokens,
          output_tokens: params.outputTokens,
          cost_usd: costUsd,
          latency_ms: latencyMs,
          is_fallback: params.isFallback,
        });
      } catch (logErr) {
        console.warn(
          `[SommelierEngine] Gagal mencatat llm_usage_logs: ${
            logErr instanceof Error ? logErr.message : String(logErr)
          }`
        );
      }
    }

    const enrichedRecs: SommelierEnrichedRecommendation[] =
      params.structured.recommendations
        .map((rec) => {
          const menu = itemLookup.get(rec.id_menu.toUpperCase());
          if (!menu) return null;
          return {
            id_menu: menu.id_menu,
            nama_menu: menu.nama_menu,
            kategori: menu.kategori,
            harga: menu.harga,
            catatan_alergen: menu.catatan_alergen,
            reason: sanitizeUserFacingText(rec.reason),
          };
        })
        .filter((x): x is SommelierEnrichedRecommendation => x !== null);

    let explanation = sanitizeUserFacingText(params.structured.explanation);
    let honestFallbackTriggered = params.structured.honest_fallback_triggered;

    // Pastikan jika pertanyaan menyangkut alergen/halal di luar data, jawaban jujur ke barista selalu hadir
    if (allergenCheck.needed) {
      honestFallbackTriggered = true;
      if (!/barista/i.test(explanation)) {
        explanation = `${explanation} Untuk kepastian bahan, alergen, atau status halal menu ini, silakan konfirmasi langsung ke barista kami di kasir sebelum memesan.`;
      }
    }

    return {
      recommendations: enrichedRecs,
      explanation,
      pairing_note: sanitizeUserFacingText(params.structured.pairing_note),
      honest_fallback_triggered: honestFallbackTriggered,
      meta: {
        model,
        isFallback: params.isFallback,
        latencyMs,
        inputTokens: params.inputTokens,
        outputTokens: params.outputTokens,
        costUsd,
      },
    };
  };

  if (availableItems.length === 0) {
    return finalize({
      structured: {
        recommendations: [],
        explanation:
          "Saat ini seluruh menu sedang diperbarui oleh tim dapur. Silakan tanyakan langsung ketersediaan menu terbaru kepada barista di kasir.",
        pairing_note: "",
        honest_fallback_triggered: true,
      },
      isFallback: true,
      inputTokens: 0,
      outputTokens: 0,
    });
  }

  // Jika API key belum tersedia saat dev lokal atau pertanyaan alergen/halal wajib fallback jujur cepat tanpa risiko halusinasi
  if (!apiKey) {
    const fallback = buildHonestDeterministicFallback({
      availableItems,
      activeWeather: input.activeWeather,
      moodPreset: input.moodPreset,
      customNote: input.customNote,
      allergenWarning: allergenCheck.needed,
    });
    return finalize({
      structured: fallback,
      isFallback: true,
      inputTokens: 0,
      outputTokens: 0,
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const promptText = buildGeminiPrompt(input, availableItems);

  let lastInputTokens = 0;
  let lastOutputTokens = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchFn(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: promptText }],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.4,
          },
        }),
      });

      if ((response.status === 429 || response.status === 503) && attempt < maxRetries) {
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }

      if (!response.ok) {
        break;
      }

      const payload = (await response.json()) as GeminiGenerateResponse;
      lastInputTokens = payload.usageMetadata?.promptTokenCount ?? 0;
      lastOutputTokens = payload.usageMetadata?.candidatesTokenCount ?? 0;

      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        break;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        break;
      }

      const validated = validateSommelierOutputAgainstCatalog(
        parsedJson,
        availableItems
      );

      if (!validated.ok) {
        break;
      }

      return finalize({
        structured: validated.data,
        isFallback: false,
        inputTokens: lastInputTokens,
        outputTokens: lastOutputTokens,
      });
    } catch {
      if (attempt < maxRetries) {
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }
      break;
    }
  }

  // Fallback jujur & deterministik jika panggilan eksternal gagal atau respons tidak sesuai skema
  const fallback = buildHonestDeterministicFallback({
    availableItems,
    activeWeather: input.activeWeather,
    moodPreset: input.moodPreset,
    customNote: input.customNote,
    allergenWarning: allergenCheck.needed,
  });

  return finalize({
    structured: fallback,
    isFallback: true,
    inputTokens: lastInputTokens,
    outputTokens: lastOutputTokens,
  });
}
