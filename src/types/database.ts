export type WeatherStatus = "PANAS" | "HUJAN_SEJUK" | "NETRAL";
export type WeatherOverrideMode = "AUTO" | "PANAS" | "HUJAN_SEJUK";

export type MenuCategory =
  | "Kopi"
  | "Non-Kopi"
  | "Makanan Berat"
  | "Camilan/Pastry";

export type MenuWeatherTag = "Panas" | "Hujan" | "Netral";
export type StockStatus = "Tersedia" | "Prioritas" | "Habis";

export type OptInStatus = "Aktif" | "Stop";
export type RedeemStatus = "Aktif" | "Terpakai" | "Kedaluwarsa";

export type OrderSource = "QR" | "Non-QR";
export type OrderDuration = "WFC" | "Sebentar";
export type OrderStatus = "PENDING_PAYMENT" | "PROCESSED" | "CANCELLED";

export type ScheduledJobType = "RATING_40M" | "WFC_120M" | "RETENTION_14D";
export type ScheduledJobStatus = "PENDING" | "SENT" | "CANCELLED" | "FAILED";

export interface Cafe {
  id: string;
  slug: string;
  nama_kafe: string;
  alamat: string;
  lat_koordinat: number;
  lon_koordinat: number;
  jam_buka: string;
  jam_tutup: string;
  link_gmaps_review: string | null;
  no_wa_pemilik: string | null;
  no_wa_barista: string | null;
  gaya_bahasa: string;
  cashier_pin: string;
  aturan_poin_per_rupiah: number;
  ambang_redeem_poin: number;
  weather_cache_status: WeatherStatus;
  weather_cache_temp_c: number | null;
  weather_cache_updated_at: string | null;
  weather_override_mode: WeatherOverrideMode;
  weather_override_until: string | null;
  sheets_spreadsheet_id: string | null;
  n8n_webhook_url: string | null;
  created_at: string;
}

export interface MenuItem {
  id: string;
  cafe_id: string;
  id_menu: string;
  nama_menu: string;
  kategori: MenuCategory;
  harga: number;
  deskripsi_rasa: string;
  tag_cuaca: MenuWeatherTag;
  status_stok: StockStatus;
  is_menu_baru: boolean;
  rekomendasi_pasangan_id: string | null;
  catatan_alergen: string | null;
  updated_at: string;
}

export interface Customer {
  id: string;
  cafe_id: string;
  no_wa_hash: string;
  no_wa: string;
  nama_panggilan: string | null;
  total_poin: number;
  tgl_kunjungan_terakhir: string | null;
  menu_favorit_terakhir: string | null;
  status_optin_promo: OptInStatus;
  kode_redeem_aktif: string | null;
  nilai_potongan: number;
  tgl_expired_redeem: string | null;
  status_redeem: RedeemStatus | null;
  updated_at: string;
}

export interface OrderItem {
  id_menu: string;
  nama_menu: string;
  qty: number;
  harga_satuan: number;
  subtotal: number;
  catatan?: string;
}

export interface Order {
  id: string;
  cafe_id: string;
  order_code: string;
  table_no: string | null;
  sumber: OrderSource;
  items_json: OrderItem[];
  notes: string | null;
  subtotal: number;
  discount_amount: number;
  total_rupiah: number;
  kode_redeem_dipakai: string | null;
  customer_name: string | null;
  customer_wa: string | null;
  pilihan_durasi: OrderDuration | null;
  status: OrderStatus;
  skor_bintang: number | null;
  alasan_keluhan: string | null;
  status_tindak_lanjut: string | null;
  waktu_pesan: string;
  waktu_lunas_kasir: string | null;
}

export interface ScheduledJob {
  id: string;
  cafe_id: string;
  order_id: string | null;
  job_type: ScheduledJobType;
  run_at: string;
  payload_json: Record<string, unknown>;
  status: ScheduledJobStatus;
  created_at: string;
}

export interface ProcessedEvent {
  event_id: string;
  source: string;
  processed_at: string;
}

export interface DemoQuota {
  id: string;
  device_key: string;
  quota_date_wib: string;
  web_sommelier_count: number;
  wa_sim_count: number;
}

export interface LlmUsageLog {
  id?: string;
  cafe_id: string | null;
  feature: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_ms: number;
  is_fallback: boolean;
  created_at?: string;
}
