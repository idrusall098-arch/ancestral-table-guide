# ANCESTRAL TABLE GUIDE v1.0

Buku Menu Meja QR Adaptif, AI Sommelier, Antrean Kasir Real-Time, dan Orkestrasi WhatsApp Otomatis untuk Kafe modern — tanpa perlu mengganti mesin kasir (POS) yang sudah ada.

---

## Arsitektur Sistem

```mermaid
flowchart LR
    Guest["Tamu di Meja (Mobile QR)"] -->|GET /api/menu, POST /api/sommelier, POST /api/orders| Next["Next.js App Router (Vercel)"]
    Cashier["Layar Kasir & Barista (PIN)"] -->|POST /process, PATCH /stock, POST /weather-override| Next
    Next -->|Read/Write + Realtime| Supa["Supabase PostgreSQL (Multi-Tenant)"]
    Next -->|30m Cache| Meteo["Open-Meteo Weather API"]
    Next -->|Structured JSON + Quota Guard| Gemini["Gemini 3.5 Flash Lite"]
    Next -->|Service Account API v4| Sheets["Google Sheets (5 Tab Analitik)"]
    Next -->|Webhook ORDER_PROCESSED| WF01["n8n WF01: Nota WA & Scheduler +40m"]
    WF01 --> Fonnte["Fonnte WhatsApp Gateway"]
    WF01 --> Supa
    Fonnte -->|Inbound WA| WF02["n8n WF02: Hybrid Deterministic + AI Router"]
    WF02 --> Supa
    WF02 --> Gemini
    WF02 --> Fonnte
    WF03["n8n WF03: Scheduled Jobs Runner (40m/120m/14d)"] --> Supa
    WF03 --> Fonnte
```

### Komponen Utama

1. **Next.js App Router + TypeScript + Tailwind CSS + Zod**
   - **Deterministic Menu & Weather Engine (100% Non-LLM):** Cache cuaca 30 menit dari Open-Meteo + koreksi manual barista (auto-reset 3 jam). Hierarki pengurutan katalog ketat: *Pilihan Spesial Hari Ini* (`Prioritas` / `Menu Baru`) selalu menang di atas cuaca → *Cocok Cuaca Aktif* → *Katalog Standar* per kategori → *Sedang Habis* (nonaktif halus).
   - **Bantu Pilihkan Sajian (Gemini AI Sommelier):** Output JSON terstruktur tervalidasi **Zod** + katalog aktif, retry 2x pada error transient, *Honest Fallback* ke barista untuk pertanyaan halal/alergen di luar data, Demo Quota Guard (5 sesi/hari/perangkat, reset 00:00 WIB), serta pencatatan token & biaya ke `llm_usage_logs`.
   - **Zero Technical Jargon UI:** Seluruh antarmuka 6 layar menggunakan bahasa ramah tamu kafe (mobile-first, `#FFFFFF`, Biru ANCESTRAL `#2F5BFF`, `#0F172A`).
2. **Supabase Multi-Tenant PostgreSQL + Realtime + RLS**
   - Skema relasional terisolasi per `cafe_id` (`cafes`, `menu_items`, `customers`, `orders`, `scheduled_jobs`, `processed_events`, `demo_quotas`, `llm_usage_logs`) dengan generator harian `next_daily_order_code` (`#001`, `#002`, ... WIB).
3. **Orkestrasi 3 Workflow n8n + Hybrid Deterministic-AI WhatsApp Bot (Fonnte)**
   - **WF01 (`wf01_order_nota_poin_scheduler.json`):** Menerima webhook `ORDER_PROCESSED`, mengirim Nota WA + pertanyaan durasi kunjungan (Templat 1), menjadwalkan 1 job tunggal `RATING_40M` (+40 menit) ke `public.scheduled_jobs`, dan mengirim Redeem Code saat poin mencapai ambang.
   - **WF02 (`wf02_wa_inbound_router_hybrid_ai.json`):** Router WA 2-lapis. Pesan deterministik (`STOK ...`, `1`/WFC, `2`/Sebentar, bintang `1–5`, `STOP`) diproses **0 token**. Pesan bahasa bebas/logat daerah dari tamu jatuh ke cabang **Hybrid AI Fallback** (mengambil konteks menu tersedia & pesanan terakhir dari Supabase → Gemini 3.5 Flash Lite JSON terstruktur → eksekusi otomatis `DURATION_LONG`, `DURATION_SHORT`, `COMPLAINT` + alert pemilik, atau `MENU_QUESTION`/`GENERAL_CHAT`).
   - **WF03 (`wf03_scheduled_jobs_runner_retention.json`):** Runner berkala yang mengeksekusi job jatuh tempo `RATING_40M`, `WFC_120M`, dan `RETENTION_14D`, lalu menandai status `SENT`.
4. **Google Sheets API v4 Auto-Log (5 Tab)**
   - Skrip Apps Script siap tempel (`scripts/sheets-setup.gs`) membentuk tab `Profil_Kafe`, `Katalog_Menu`, `Pelanggan_Poin_Redeem`, `Log_Transaksi_Rating`, dan `Analitik_Menu` (3 tabel `QUERY` otomatis). Sinkronisasi berjalan dengan *graceful fallback* jika spreadsheet belum ditautkan.

---

## Rute Demo & Uji Cepat

| Layar | Rute | Keterangan Uji |
|---|---|---|
| **Layar 1 — Beranda & Simulasi Publik** | `/` | Sakelar cuaca & toggle stok `Prioritas`/`Habis` secara real-time + indikator Sisa Sesi Coba (X/5) |
| **Layar 2 & 3 — Buku Menu Meja & Keranjang** | `/kafe-contoh/meja/04` | Pesan menu, coba *Bantu Pilihkan Sajian*, dan uji Kode Hadiah **`ATG-DEMO1`** (potongan Rp15.000) |
| **Layar 4 — Kode Pesanan & Perisai Bintang 5** | `/kafe-contoh/pesanan/001` & `/kafe-contoh/rating/001` | Kode pesanan besar untuk bayar di kasir, tombol Nota WA, dan Perisai Ulasan (bintang 4–5 ke Google Maps, 1–3 ke jalur keluhan privat) |
| **Layar 5 — Layar Pantau Kasir & Barista** | `/kafe-contoh/kasir` | PIN Demo: **`1234`** — Terima/Batalkan pesanan, `+ Pesanan Manual`, stok 1-klik, & Penyesuaian Cuaca Manual |
| **Layar 6 — Panel Pemilik** | `/kafe-contoh/pemilik` | Tautan 1-klik Google Sheets, konfigurasi poin, & konsultasi Ancestral Studio |

---

## Struktur Direktori

```text
├── n8n/                                      # Backup workflow n8n tersanitasi (aman untuk Git & import Docker/VPS)
│   ├── wf01_order_nota_poin_scheduler.json
│   ├── wf02_wa_inbound_router_hybrid_ai.json
│   └── wf03_scheduled_jobs_runner_retention.json
├── scripts/
│   └── sheets-setup.gs                       # Google Apps Script pembuat 5 tab Google Sheets + seed 12 menu
├── supabase/
│   └── migrations/
│       ├── 001_table_guide_init.sql          # Skema 8 tabel, RLS, Realtime, & seed kafe-contoh
│       └── 002_grant_service_role_permissions.sql
├── src/
│   ├── app/                                  # Next.js App Router (6 layar UI + 10 endpoint API)
│   ├── components/                           # Komponen UI mobile-first bebas jargon teknis
│   ├── lib/                                  # Menu engine, weather cache, quota, sommelier, redeem, sheets, webhook
│   └── types/                                # Tipe TypeScript domain database
├── tests/
│   └── engine.test.ts                        # 12 unit test deterministik (Vitest)
├── .env.example                              # Daftar variabel lingkungan tanpa nilai rahasia
└── next.config.ts
```

---

## Instalasi & Menjalankan Secara Lokal

1. **Pasang dependensi:**
   ```bash
   npm install
   ```
2. **Siapkan environment variable:**
   Salin `.env.example` menjadi `.env.local` dan lengkapi kredensial Supabase, Gemini, Google Sheets (opsional), dan `N8N_WEBHOOK_SECRET`.
3. **Jalankan migrasi Supabase:**
   Eksekusi `supabase/migrations/001_table_guide_init.sql` (dan `002_grant_service_role_permissions.sql` bila diperlukan) di Supabase SQL Editor.
4. **Verifikasi unit test & build:**
   ```bash
   npm run test:engine
   npx tsc --noEmit
   npx next build --no-lint
   ```
5. **Jalankan aplikasi:**
   ```bash
   npm run dev
   ```

---

## Catatan Arsitektur Skalabilitas Multi-Kafe

- **Isolasi Tenant via `cafe_id` & `slug`:** Seluruh data (`menu_items`, `customers`, `orders`, `scheduled_jobs`, `llm_usage_logs`) dipartisi menggunakan `cafe_id` FK. Menambah kafe baru cukup menambah 1 baris di `public.cafes` dengan `slug`, `cashier_pin`, `lat_koordinat`/`lon_koordinat`, `sheets_spreadsheet_id`, dan `n8n_webhook_url` masing-masing — tanpa perubahan kode.
- **Migrasi n8n ke Docker / Self-Hosted VPS:** Ketiga file di folder `n8n/` sudah disanitasi memakai placeholder (`<SUPABASE_SERVICE_ROLE_KEY>`, `<FONNTE_API_TOKEN>`, `<GEMINI_API_KEY>`, `<N8N_WEBHOOK_SECRET>`) sehingga siap di-import ke instance n8n mandiri dengan n8n Credentials terenkripsi saat trafik tumbuh melewati batas trial cloud.
- **Zero-Token Deterministic Core:** Pengurutan menu berbasis stok & cuaca, validasi kode hadiah, serta perintah WA terstruktur berjalan 100% deterministik tanpa biaya LLM; AI hanya dipanggil saat dibutuhkan (*Bantu Pilihkan Sajian* berkuota & *Hybrid AI Fallback* pesan bebas tamu).
