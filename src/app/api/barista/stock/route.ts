import { z } from "zod";
import { errorNoStore, jsonNoStore, verifyCashierPin } from "@/lib/http";
import { syncMenuStockToSheets } from "@/lib/sheets";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { Cafe, MenuItem } from "@/types/database";

export const dynamic = "force-dynamic";

const UpdateStockSchema = z.object({
  cafeSlug: z.string().trim().min(1).default("kafe-contoh"),
  idMenu: z.string().trim().min(1),
  statusStok: z.enum(["Tersedia", "Prioritas", "Habis"]),
});

export async function PATCH(request: Request) {
  try {
    const cashierPinHeader = request.headers.get("x-cashier-pin");
    if (!cashierPinHeader) {
      return errorNoStore("Header x-cashier-pin wajib disertakan.", 401);
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = UpdateStockSchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorNoStore("Data pembaruan stok tidak valid.", 400, {
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { cafeSlug, idMenu, statusStok } = parsed.data;
    const supabase = getSupabaseAdmin();

    const { data: cafe, error: cafeError } = await supabase
      .from("cafes")
      .select("id, slug, cashier_pin, sheets_spreadsheet_id")
      .eq("slug", cafeSlug)
      .maybeSingle<
        Pick<Cafe, "id" | "slug" | "cashier_pin" | "sheets_spreadsheet_id">
      >();

    if (cafeError) {
      return errorNoStore("Gagal memuat profil kafe.", 500);
    }

    if (!cafe) {
      return errorNoStore(`Kafe "${cafeSlug}" tidak ditemukan.`, 404);
    }

    if (!verifyCashierPin(cashierPinHeader, cafe.cashier_pin)) {
      return errorNoStore("PIN Kasir salah.", 401);
    }

    const updatedAtIso = new Date().toISOString();
    const { data: updatedItem, error: updateError } = await supabase
      .from("menu_items")
      .update({
        status_stok: statusStok,
        updated_at: updatedAtIso,
      })
      .eq("cafe_id", cafe.id)
      .ilike("id_menu", idMenu)
      .select("*")
      .maybeSingle<MenuItem>();

    if (updateError) {
      return errorNoStore("Gagal memperbarui status stok menu.", 500);
    }

    if (!updatedItem) {
      return errorNoStore(
        `Menu dengan kode "${idMenu}" tidak ditemukan pada kafe ini.`,
        404
      );
    }

    const sheetsSync = await syncMenuStockToSheets({
      spreadsheetId: cafe.sheets_spreadsheet_id,
      idMenu: updatedItem.id_menu,
      statusStok: updatedItem.status_stok,
      updatedAtIso: updatedItem.updated_at,
    });

    return jsonNoStore({
      ok: true,
      menuItem: updatedItem,
      sheetsSync,
    });
  } catch (err) {
    console.error("[PATCH /api/barista/stock] Unexpected error:", err);
    return errorNoStore("Terjadi kendala saat memperbarui stok menu.", 500);
  }
}
