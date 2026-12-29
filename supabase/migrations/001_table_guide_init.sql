-- ============================================================================
-- ANCESTRAL TABLE GUIDE v1.0 — Fase 1A: Skema Database Supabase & Seed Demo
-- File: supabase/migrations/001_table_guide_init.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Helper trigger: auto-update kolom updated_at
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Tabel cafes (Profil Kafe, Cuaca Cache/Override, Integrasi)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cafes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  nama_kafe TEXT NOT NULL,
  alamat TEXT NOT NULL DEFAULT '',
  lat_koordinat DOUBLE PRECISION NOT NULL,
  lon_koordinat DOUBLE PRECISION NOT NULL,
  jam_buka TEXT NOT NULL DEFAULT '08:00',
  jam_tutup TEXT NOT NULL DEFAULT '22:00',
  link_gmaps_review TEXT,
  no_wa_pemilik TEXT,
  no_wa_barista TEXT,
  gaya_bahasa TEXT NOT NULL DEFAULT 'Ramah, santai, hangat seperti barista lokal',
  cashier_pin TEXT NOT NULL,
  aturan_poin_per_rupiah INTEGER NOT NULL DEFAULT 10000 CHECK (aturan_poin_per_rupiah > 0),
  ambang_redeem_poin INTEGER NOT NULL DEFAULT 100 CHECK (ambang_redeem_poin > 0),
  weather_cache_status TEXT NOT NULL DEFAULT 'NETRAL'
    CHECK (weather_cache_status IN ('PANAS', 'HUJAN_SEJUK', 'NETRAL')),
  weather_cache_temp_c DOUBLE PRECISION,
  weather_cache_updated_at TIMESTAMPTZ,
  weather_override_mode TEXT NOT NULL DEFAULT 'AUTO'
    CHECK (weather_override_mode IN ('AUTO', 'PANAS', 'HUJAN_SEJUK')),
  weather_override_until TIMESTAMPTZ,
  sheets_spreadsheet_id TEXT,
  n8n_webhook_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. Tabel menu_items (Mirror Tab 2: Katalog_Menu)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  id_menu TEXT NOT NULL,
  nama_menu TEXT NOT NULL,
  kategori TEXT NOT NULL
    CHECK (kategori IN ('Kopi', 'Non-Kopi', 'Makanan Berat', 'Camilan/Pastry')),
  harga INTEGER NOT NULL CHECK (harga >= 0),
  deskripsi_rasa TEXT NOT NULL DEFAULT '',
  tag_cuaca TEXT NOT NULL DEFAULT 'Netral'
    CHECK (tag_cuaca IN ('Panas', 'Hujan', 'Netral')),
  status_stok TEXT NOT NULL DEFAULT 'Tersedia'
    CHECK (status_stok IN ('Tersedia', 'Prioritas', 'Habis')),
  is_menu_baru BOOLEAN NOT NULL DEFAULT FALSE,
  rekomendasi_pasangan_id TEXT,
  catatan_alergen TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_menu_items_cafe_id_menu UNIQUE (cafe_id, id_menu)
);

CREATE INDEX IF NOT EXISTS idx_menu_items_cafe_id ON public.menu_items (cafe_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_status_stok ON public.menu_items (cafe_id, status_stok);

DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON public.menu_items;
CREATE TRIGGER trg_menu_items_updated_at
  BEFORE UPDATE ON public.menu_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Tabel customers (Mirror Tab 3: Pelanggan_Poin_Redeem)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  no_wa_hash TEXT NOT NULL,
  no_wa TEXT NOT NULL,
  nama_panggilan TEXT,
  total_poin INTEGER NOT NULL DEFAULT 0 CHECK (total_poin >= 0),
  tgl_kunjungan_terakhir TIMESTAMPTZ,
  menu_favorit_terakhir TEXT,
  status_optin_promo TEXT NOT NULL DEFAULT 'Aktif'
    CHECK (status_optin_promo IN ('Aktif', 'Stop')),
  kode_redeem_aktif TEXT,
  nilai_potongan INTEGER NOT NULL DEFAULT 0 CHECK (nilai_potongan >= 0),
  tgl_expired_redeem DATE,
  status_redeem TEXT
    CHECK (status_redeem IS NULL OR status_redeem IN ('Aktif', 'Terpakai', 'Kedaluwarsa')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_customers_cafe_wa_hash UNIQUE (cafe_id, no_wa_hash)
);

CREATE INDEX IF NOT EXISTS idx_customers_cafe_redeem
  ON public.customers (cafe_id, kode_redeem_aktif)
  WHERE kode_redeem_aktif IS NOT NULL;

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Tabel orders (Antrean Kasir & Mirror Tab 4: Log_Transaksi_Rating)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  order_code TEXT NOT NULL,
  table_no TEXT,
  sumber TEXT NOT NULL DEFAULT 'QR' CHECK (sumber IN ('QR', 'Non-QR')),
  items_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  notes TEXT,
  subtotal INTEGER NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_rupiah INTEGER NOT NULL DEFAULT 0 CHECK (total_rupiah >= 0),
  kode_redeem_dipakai TEXT,
  customer_name TEXT,
  customer_wa TEXT,
  pilihan_durasi TEXT CHECK (pilihan_durasi IS NULL OR pilihan_durasi IN ('WFC', 'Sebentar')),
  status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK (status IN ('PENDING_PAYMENT', 'PROCESSED', 'CANCELLED')),
  skor_bintang INTEGER CHECK (skor_bintang IS NULL OR (skor_bintang BETWEEN 1 AND 5)),
  alasan_keluhan TEXT,
  status_tindak_lanjut TEXT,
  waktu_pesan TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  waktu_lunas_kasir TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_orders_cafe_status_waktu
  ON public.orders (cafe_id, status, waktu_pesan DESC);
CREATE INDEX IF NOT EXISTS idx_orders_cafe_waktu
  ON public.orders (cafe_id, waktu_pesan DESC);

-- ----------------------------------------------------------------------------
-- 5. Tabel scheduled_jobs (Antrean Otomasi Rating 40M, WFC 120M, Retensi 14D)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scheduled_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('RATING_40M', 'WFC_120M', 'RETENTION_14D')),
  run_at TIMESTAMPTZ NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SENT', 'CANCELLED', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_pending
  ON public.scheduled_jobs (status, run_at)
  WHERE status = 'PENDING';

-- ----------------------------------------------------------------------------
-- 6. Tabel processed_events (Idempotency Webhook)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.processed_events (
  event_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. Tabel demo_quotas (Guard Kuota Demo Harian per Perangkat — Reset 00:00 WIB)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.demo_quotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_key TEXT NOT NULL,
  quota_date_wib DATE NOT NULL,
  web_sommelier_count INTEGER NOT NULL DEFAULT 0 CHECK (web_sommelier_count >= 0),
  wa_sim_count INTEGER NOT NULL DEFAULT 0 CHECK (wa_sim_count >= 0),
  CONSTRAINT uq_demo_quotas_device_date UNIQUE (device_key, quota_date_wib)
);

CREATE INDEX IF NOT EXISTS idx_demo_quotas_lookup
  ON public.demo_quotas (device_key, quota_date_wib);

-- ----------------------------------------------------------------------------
-- 8. Tabel llm_usage_logs (Audit Token, Latensi, & Biaya LLM)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.llm_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id UUID REFERENCES public.cafes(id) ON DELETE SET NULL,
  feature TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_usd NUMERIC(12, 8) NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  is_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_llm_usage_logs_cafe_created
  ON public.llm_usage_logs (cafe_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- Helper SQL: Generator Order Code Harian (#001, #002, ...) per Kafe (WIB)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.next_daily_order_code(p_cafe_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_today_wib DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::DATE;
  v_lock_key BIGINT;
  v_count INTEGER;
BEGIN
  v_lock_key := hashtextextended(p_cafe_id::TEXT || ':' || v_today_wib::TEXT, 0);
  PERFORM pg_advisory_xact_lock(v_lock_key);

  SELECT COUNT(*)
    INTO v_count
    FROM public.orders
   WHERE cafe_id = p_cafe_id
     AND (waktu_pesan AT TIME ZONE 'Asia/Jakarta')::DATE = v_today_wib;

  RETURN '#' || LPAD((v_count + 1)::TEXT, 3, '0');
END;
$$;

-- ----------------------------------------------------------------------------
-- View publik kafe (tanpa cashier_pin, WA pemilik/barista, webhook rahasia)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.cafes_public AS
SELECT
  id,
  slug,
  nama_kafe,
  alamat,
  lat_koordinat,
  lon_koordinat,
  jam_buka,
  jam_tutup,
  link_gmaps_review,
  gaya_bahasa,
  aturan_poin_per_rupiah,
  ambang_redeem_poin,
  weather_cache_status,
  weather_cache_temp_c,
  weather_cache_updated_at,
  weather_override_mode,
  weather_override_until
FROM public.cafes;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT SELECT ON public.cafes_public, public.menu_items, public.orders TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 9. Supabase Realtime & Kebijakan Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders REPLICA IDENTITY FULL;
ALTER TABLE public.menu_items REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'menu_items'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.menu_items;
  END IF;
END;
$$;

ALTER TABLE public.cafes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processed_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.llm_usage_logs ENABLE ROW LEVEL SECURITY;

-- menu_items: dapat dibaca publik (Buku Menu QR & Realtime update stok)
-- Semua mutasi tetap melalui Backend API Next.js (service_role + x-cashier-pin)
DROP POLICY IF EXISTS "menu_items_public_read" ON public.menu_items;
CREATE POLICY "menu_items_public_read"
  ON public.menu_items
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- orders: dapat dibaca oleh Layar Kasir untuk langganan Realtime instan;
-- seluruh insert/update dilakukan melalui Backend API (service_role).
DROP POLICY IF EXISTS "orders_realtime_read" ON public.orders;
CREATE POLICY "orders_realtime_read"
  ON public.orders
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- Tabel sensitif (cafes, customers, scheduled_jobs, processed_events,
-- demo_quotas, llm_usage_logs) tidak diberi policy anon/authenticated sehingga
-- hanya dapat diakses oleh service_role melalui Backend API server-side.

-- ----------------------------------------------------------------------------
-- 10. Seed Data Kafe Demo ("kafe-contoh") + 12 Menu + 1 Kode Redeem Aktif
-- ----------------------------------------------------------------------------
INSERT INTO public.cafes (
  slug,
  nama_kafe,
  alamat,
  lat_koordinat,
  lon_koordinat,
  jam_buka,
  jam_tutup,
  link_gmaps_review,
  no_wa_pemilik,
  no_wa_barista,
  gaya_bahasa,
  cashier_pin,
  aturan_poin_per_rupiah,
  ambang_redeem_poin,
  weather_cache_status,
  weather_cache_temp_c,
  weather_override_mode
)
VALUES (
  'kafe-contoh',
  'Kafe Contoh Ancestral',
  'Jl. Kemang Raya No. 18, Jakarta Selatan',
  -6.2607,
  106.8133,
  '08:00',
  '22:00',
  'https://g.page/r/ancestral-kafe-contoh/review',
  '6281200000001',
  '6281200000002',
  'Ramah, santai, hangat seperti barista lokal',
  '1234',
  10000,
  100,
  'NETRAL',
  28.5,
  'AUTO'
)
ON CONFLICT (slug) DO UPDATE SET
  nama_kafe = EXCLUDED.nama_kafe,
  alamat = EXCLUDED.alamat,
  lat_koordinat = EXCLUDED.lat_koordinat,
  lon_koordinat = EXCLUDED.lon_koordinat;

WITH demo_cafe AS (
  SELECT id FROM public.cafes WHERE slug = 'kafe-contoh' LIMIT 1
)
INSERT INTO public.menu_items (
  cafe_id,
  id_menu,
  nama_menu,
  kategori,
  harga,
  deskripsi_rasa,
  tag_cuaca,
  status_stok,
  is_menu_baru,
  rekomendasi_pasangan_id,
  catatan_alergen
)
SELECT
  demo_cafe.id,
  v.id_menu,
  v.nama_menu,
  v.kategori,
  v.harga,
  v.deskripsi_rasa,
  v.tag_cuaca,
  v.status_stok,
  v.is_menu_baru,
  v.rekomendasi_pasangan_id,
  v.catatan_alergen
FROM demo_cafe
CROSS JOIN (
  VALUES
    (
      'KOP-01',
      'Es Kopi Susu Gula Aren Ancestral',
      'Kopi',
      28000,
      'Espresso house blend creamy dengan gula aren organik dan aroma karamel lembut.',
      'Panas',
      'Prioritas',
      FALSE,
      'PST-01',
      'Mengandung susu sapi (tersedia opsi oat milk)'
    ),
    (
      'KOP-02',
      'Hot Cappuccino Cinnamon',
      'Kopi',
      32000,
      'Double shot espresso dengan microfoam hangat dan taburan kayu manis wangi.',
      'Hujan',
      'Tersedia',
      FALSE,
      'PST-02',
      'Mengandung susu sapi'
    ),
    (
      'KOP-03',
      'Yuzu Espresso Tonic',
      'Kopi',
      34000,
      'Espresso cold-brew segar berpadu tonic water dingin dan sirup yuzu citrus.',
      'Panas',
      'Tersedia',
      TRUE,
      'PST-01',
      'Bebas susu, bebas gluten, bebas kacang'
    ),
    (
      'KOP-04',
      'V60 Manual Brew Gayo Wine',
      'Kopi',
      36000,
      'Seduhan pour-over berkarakter buah beri, floral ringan, dan aftertaste bersih.',
      'Netral',
      'Tersedia',
      FALSE,
      'PST-02',
      'Bebas susu, bebas gluten, bebas kacang'
    ),
    (
      'NKP-01',
      'Wedang Jahe Madu Lemon',
      'Non-Kopi',
      26000,
      'Seduhan jahe merah geprek hangat dengan madu hutan dan perasan lemon segar.',
      'Hujan',
      'Tersedia',
      FALSE,
      'PST-02',
      'Bebas susu, bebas gluten, bebas kacang'
    ),
    (
      'NKP-02',
      'Matcha Oat Cloud',
      'Non-Kopi',
      35000,
      'Ceremonial matcha Jepang dingin dengan susu oat lembut tanpa rasa pahit berlebih.',
      'Netral',
      'Tersedia',
      TRUE,
      'PST-01',
      'Bebas susu sapi (mengandung oat/gluten ringan)'
    ),
    (
      'NKP-03',
      'Lychee Mint Sparkling Tea',
      'Non-Kopi',
      27000,
      'Teh melati dingin bersoda ringan dengan buah leci utuh dan daun mint segar.',
      'Panas',
      'Tersedia',
      FALSE,
      'MKN-02',
      'Bebas susu, bebas gluten, bebas kacang'
    ),
    (
      'MKN-01',
      'Nasi Ayam Sambal Matah',
      'Makanan Berat',
      45000,
      'Ayam crispy gurih disajikan hangat dengan nasi pulen dan sambal matah segar khas Bali.',
      'Netral',
      'Tersedia',
      FALSE,
      'NKP-03',
      'Mengandung gluten (tepung), bawang, dan sedikit terasi udang'
    ),
    (
      'MKN-02',
      'Rice Bowl Beef Yakiniku',
      'Makanan Berat',
      52000,
      'Irisan daging sapi empuk saus yakiniku manis-gurih dengan telur setengah matang dan wijen.',
      'Hujan',
      'Tersedia',
      FALSE,
      'KOP-02',
      'Mengandung kedelai (kecap), telur, wijen, dan gluten'
    ),
    (
      'PST-01',
      'Butter Croissant Hangat',
      'Camilan/Pastry',
      25000,
      'Croissant renyah berlapis mentega Prancis, dipanggang segar setiap pagi.',
      'Hujan',
      'Prioritas',
      FALSE,
      'KOP-01',
      'Mengandung gluten (gandum), susu sapi (mentega), dan telur'
    ),
    (
      'PST-02',
      'Pisang Goreng Madu Wijen',
      'Camilan/Pastry',
      24000,
      'Pisang kepok manis berbalut karamel madu renyah dengan taburan wijen panggang.',
      'Hujan',
      'Tersedia',
      FALSE,
      'NKP-01',
      'Mengandung gluten (tepung) dan wijen'
    ),
    (
      'PST-03',
      'Burnt Basque Cheesecake',
      'Camilan/Pastry',
      38000,
      'Cheesecake panggang lembut dengan permukaan karamel gelap dan rasa krim keju kaya.',
      'Netral',
      'Habis',
      FALSE,
      'KOP-04',
      'Mengandung susu sapi (krim keju), telur, dan sedikit gluten'
    )
) AS v(
  id_menu,
  nama_menu,
  kategori,
  harga,
  deskripsi_rasa,
  tag_cuaca,
  status_stok,
  is_menu_baru,
  rekomendasi_pasangan_id,
  catatan_alergen
)
ON CONFLICT (cafe_id, id_menu) DO UPDATE SET
  nama_menu = EXCLUDED.nama_menu,
  kategori = EXCLUDED.kategori,
  harga = EXCLUDED.harga,
  deskripsi_rasa = EXCLUDED.deskripsi_rasa,
  tag_cuaca = EXCLUDED.tag_cuaca,
  status_stok = EXCLUDED.status_stok,
  is_menu_baru = EXCLUDED.is_menu_baru,
  rekomendasi_pasangan_id = EXCLUDED.rekomendasi_pasangan_id,
  catatan_alergen = EXCLUDED.catatan_alergen;

-- Seed 1 pelanggan demo dengan Kode Redeem Aktif: ATG-DEMO1
WITH demo_cafe AS (
  SELECT id FROM public.cafes WHERE slug = 'kafe-contoh' LIMIT 1
)
INSERT INTO public.customers (
  cafe_id,
  no_wa_hash,
  no_wa,
  nama_panggilan,
  total_poin,
  tgl_kunjungan_terakhir,
  menu_favorit_terakhir,
  status_optin_promo,
  kode_redeem_aktif,
  nilai_potongan,
  tgl_expired_redeem,
  status_redeem
)
SELECT
  demo_cafe.id,
  encode(digest('6281234567890', 'sha256'), 'hex'),
  '6281234567890',
  'Raka (Pelanggan Demo)',
  120,
  NOW() - INTERVAL '2 days',
  'Es Kopi Susu Gula Aren Ancestral',
  'Aktif',
  'ATG-DEMO1',
  15000,
  (CURRENT_DATE + INTERVAL '30 days')::DATE,
  'Aktif'
FROM demo_cafe
ON CONFLICT (cafe_id, no_wa_hash) DO UPDATE SET
  kode_redeem_aktif = EXCLUDED.kode_redeem_aktif,
  nilai_potongan = EXCLUDED.nilai_potongan,
  tgl_expired_redeem = EXCLUDED.tgl_expired_redeem,
  status_redeem = EXCLUDED.status_redeem;
