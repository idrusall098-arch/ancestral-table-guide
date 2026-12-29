-- ============================================================================
-- ANCESTRAL TABLE GUIDE v1.0 — Perbaikan Hak Akses (GRANT) Role Supabase
-- File: supabase/migrations/002_grant_service_role_permissions.sql
--
-- Akar masalah: proyek Supabase baru tidak otomatis memberikan GRANT tabel
-- pada schema public ke service_role / anon / authenticated saat tabel dibuat
-- lewat SQL Editor (error PostgreSQL 42501: permission denied for table ...).
-- Jalankan file ini di Supabase Dashboard -> SQL Editor -> Run.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Berikan hak penuh pada seluruh tabel, sequence, & fungsi public untuk service_role (Backend API)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Hak baca publik aman untuk Realtime Layar Kasir & Buku Menu QR (dilindungi RLS)
GRANT SELECT ON public.menu_items, public.orders, public.cafes_public TO anon, authenticated;

-- Pastikan objek baru di masa depan pada schema public juga mewarisi GRANT untuk service_role
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;
