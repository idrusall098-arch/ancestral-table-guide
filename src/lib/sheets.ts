import crypto from "node:crypto";
import { getWibDateString } from "@/lib/http";
import type { Customer, Order, StockStatus } from "@/types/database";

const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export interface SheetsSyncResult {
  synced: boolean;
  skipped: boolean;
  reason?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: CachedToken | null = null;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function getSheetsCredentials(): {
  clientEmail: string;
  privateKey: string;
} | null {
  const clientEmail = process.env.GOOGLE_SHEETS_CLIENT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_SHEETS_PRIVATE_KEY?.trim();

  if (!clientEmail || !rawPrivateKey) {
    return null;
  }

  // Tangani private key yang disimpan dengan literal \n di .env
  const privateKey = rawPrivateKey.replace(/\\n/g, "\n");
  if (!privateKey.includes("BEGIN PRIVATE KEY") && !privateKey.includes("BEGIN RSA PRIVATE KEY")) {
    return null;
  }

  return { clientEmail, privateKey };
}

async function getGoogleAccessToken(): Promise<string | null> {
  const creds = getSheetsCredentials();
  if (!creds) {
    return null;
  }

  const nowMs = Date.now();
  if (cachedToken && cachedToken.expiresAtMs - 60_000 > nowMs) {
    return cachedToken.accessToken;
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + 3600;

  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: SHEETS_SCOPE,
      aud: GOOGLE_OAUTH_TOKEN_URL,
      exp,
      iat,
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const response = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Google OAuth token error (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as {
    access_token: string;
    expires_in?: number;
  };

  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs: nowMs + (data.expires_in ?? 3600) * 1000,
  };

  return data.access_token;
}

function logSheetsFallback(action: string, reason: string): SheetsSyncResult {
  console.warn(`[GoogleSheets] Graceful fallback (${action}): ${reason}`);
  return {
    synced: false,
    skipped: true,
    reason,
  };
}

async function ensureSheetsReady(
  spreadsheetId: string | null | undefined,
  action: string
): Promise<{ accessToken: string; spreadsheetId: string } | SheetsSyncResult> {
  if (!spreadsheetId || !spreadsheetId.trim()) {
    return logSheetsFallback(
      action,
      "sheets_spreadsheet_id belum diatur pada profil kafe; melanjutkan dengan Supabase saja."
    );
  }

  if (!getSheetsCredentials()) {
    return logSheetsFallback(
      action,
      "GOOGLE_SHEETS_CLIENT_EMAIL / GOOGLE_SHEETS_PRIVATE_KEY belum diisi; melanjutkan dengan Supabase saja."
    );
  }

  try {
    const accessToken = await getGoogleAccessToken();
    if (!accessToken) {
      return logSheetsFallback(action, "Kredensial Google Sheets tidak tersedia.");
    }
    return { accessToken, spreadsheetId: spreadsheetId.trim() };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return logSheetsFallback(action, `Gagal autentikasi Google Sheets API v4: ${message}`);
  }
}

/**
 * Sinkronkan perubahan status_stok ke Tab 2: Katalog_Menu (Kolom G & K).
 */
export async function syncMenuStockToSheets(params: {
  spreadsheetId: string | null | undefined;
  idMenu: string;
  statusStok: StockStatus;
  updatedAtIso?: string;
}): Promise<SheetsSyncResult> {
  const ready = await ensureSheetsReady(params.spreadsheetId, "syncMenuStock");
  if ("skipped" in ready) {
    return ready;
  }

  try {
    const readRange = encodeURIComponent("Katalog_Menu!A2:A500");
    const readRes = await fetch(
      `${SHEETS_API_BASE}/${ready.spreadsheetId}/values/${readRange}`,
      {
        headers: { Authorization: `Bearer ${ready.accessToken}` },
      }
    );

    if (!readRes.ok) {
      return logSheetsFallback(
        "syncMenuStock",
        `Gagal membaca Katalog_Menu (${readRes.status})`
      );
    }

    const readJson = (await readRes.json()) as { values?: string[][] };
    const rows = readJson.values ?? [];
    const matchIndex = rows.findIndex(
      (row) => (row[0] ?? "").trim().toUpperCase() === params.idMenu.trim().toUpperCase()
    );

    if (matchIndex === -1) {
      return logSheetsFallback(
        "syncMenuStock",
        `id_menu ${params.idMenu} tidak ditemukan di Tab Katalog_Menu`
      );
    }

    const rowNumber = matchIndex + 2;
    const updatedAt = params.updatedAtIso ?? new Date().toISOString();

    const batchRes = await fetch(
      `${SHEETS_API_BASE}/${ready.spreadsheetId}/values:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ready.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          valueInputOption: "USER_ENTERED",
          data: [
            {
              range: `Katalog_Menu!G${rowNumber}`,
              values: [[params.statusStok]],
            },
            {
              range: `Katalog_Menu!K${rowNumber}`,
              values: [[updatedAt]],
            },
          ],
        }),
      }
    );

    if (!batchRes.ok) {
      return logSheetsFallback(
        "syncMenuStock",
        `Gagal update status_stok di Katalog_Menu (${batchRes.status})`
      );
    }

    return { synced: true, skipped: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return logSheetsFallback("syncMenuStock", message);
  }
}

/**
 * Tambah baris transaksi ke Tab 4: Log_Transaksi_Rating (Kolom A:P).
 */
export async function appendOrderToSheets(params: {
  spreadsheetId: string | null | undefined;
  order: Order;
}): Promise<SheetsSyncResult> {
  const ready = await ensureSheetsReady(params.spreadsheetId, "appendOrder");
  if ("skipped" in ready) {
    return ready;
  }

  try {
    const { order } = params;
    const items = Array.isArray(order.items_json) ? order.items_json : [];
    const primaryMenu = items[0]?.nama_menu ?? "-";
    const summaryItems = items
      .map((item) => `${item.qty}x ${item.nama_menu}`)
      .join(", ");
    const transactionDateWib = getWibDateString(new Date(order.waktu_pesan));

    const rowValues = [
      order.order_code,
      transactionDateWib,
      order.waktu_pesan,
      order.table_no ?? "",
      primaryMenu,
      summaryItems,
      order.subtotal,
      order.discount_amount,
      order.total_rupiah,
      order.kode_redeem_dipakai ?? "",
      order.sumber,
      order.status,
      order.skor_bintang ?? "",
      order.alasan_keluhan ?? "",
      order.status_tindak_lanjut ?? "",
      order.waktu_lunas_kasir ?? "",
    ];

    const range = encodeURIComponent("Log_Transaksi_Rating!A:P");
    const appendRes = await fetch(
      `${SHEETS_API_BASE}/${ready.spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ready.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          values: [rowValues],
        }),
      }
    );

    if (!appendRes.ok) {
      return logSheetsFallback(
        "appendOrder",
        `Gagal menulis ke Log_Transaksi_Rating (${appendRes.status})`
      );
    }

    return { synced: true, skipped: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return logSheetsFallback("appendOrder", message);
  }
}

/**
 * Sinkronkan data pelanggan & poin/redeem ke Tab 3: Pelanggan_Poin_Redeem (Kolom A:L).
 */
export async function upsertCustomerToSheets(params: {
  spreadsheetId: string | null | undefined;
  customer: Customer;
}): Promise<SheetsSyncResult> {
  const ready = await ensureSheetsReady(params.spreadsheetId, "upsertCustomer");
  if ("skipped" in ready) {
    return ready;
  }

  try {
    const { customer } = params;
    const readRange = encodeURIComponent("Pelanggan_Poin_Redeem!A2:A2000");
    const readRes = await fetch(
      `${SHEETS_API_BASE}/${ready.spreadsheetId}/values/${readRange}`,
      {
        headers: { Authorization: `Bearer ${ready.accessToken}` },
      }
    );

    if (!readRes.ok) {
      return logSheetsFallback(
        "upsertCustomer",
        `Gagal membaca Pelanggan_Poin_Redeem (${readRes.status})`
      );
    }

    const readJson = (await readRes.json()) as { values?: string[][] };
    const rows = readJson.values ?? [];
    const matchIndex = rows.findIndex(
      (row) => (row[0] ?? "").trim() === customer.no_wa_hash
    );

    const rowValues = [
      customer.no_wa_hash,
      customer.no_wa,
      customer.nama_panggilan ?? "",
      customer.total_poin,
      customer.tgl_kunjungan_terakhir ?? "",
      customer.menu_favorit_terakhir ?? "",
      customer.status_optin_promo,
      customer.kode_redeem_aktif ?? "",
      customer.nilai_potongan,
      customer.tgl_expired_redeem ?? "",
      customer.status_redeem ?? "",
      customer.updated_at,
    ];

    if (matchIndex !== -1) {
      const rowNumber = matchIndex + 2;
      const updateRange = encodeURIComponent(
        `Pelanggan_Poin_Redeem!A${rowNumber}:L${rowNumber}`
      );
      const updateRes = await fetch(
        `${SHEETS_API_BASE}/${ready.spreadsheetId}/values/${updateRange}?valueInputOption=USER_ENTERED`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${ready.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ values: [rowValues] }),
        }
      );

      if (!updateRes.ok) {
        return logSheetsFallback(
          "upsertCustomer",
          `Gagal update Pelanggan_Poin_Redeem (${updateRes.status})`
        );
      }
      return { synced: true, skipped: false };
    }

    const appendRange = encodeURIComponent("Pelanggan_Poin_Redeem!A:L");
    const appendRes = await fetch(
      `${SHEETS_API_BASE}/${ready.spreadsheetId}/values/${appendRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ready.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ values: [rowValues] }),
      }
    );

    if (!appendRes.ok) {
      return logSheetsFallback(
        "upsertCustomer",
        `Gagal append Pelanggan_Poin_Redeem (${appendRes.status})`
      );
    }

    return { synced: true, skipped: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return logSheetsFallback("upsertCustomer", message);
  }
}
