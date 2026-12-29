import Link from "next/link";
import HomeSimulationWidget from "@/components/HomeSimulationWidget";
import { buildWhatsAppLink } from "@/lib/format";

export default function HomePage() {
  const studioConsultLink = buildWhatsAppLink(
    "6281200000001",
    "Halo tim Ancestral Studio, saya ingin berdiskusi tentang kebutuhan khusus ANCESTRAL TABLE GUIDE untuk kafe kami."
  );

  return (
    <main className="min-h-screen bg-[#FFFFFF] text-[#0F172A]">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2F5BFF]">
              ANCESTRAL TABLE GUIDE
            </p>
            <p className="text-xs text-slate-500">
              Buku Menu Meja Adaptif &amp; Antrean Kasir Kafe
            </p>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <Link
              href="/kafe-contoh/kasir"
              className="rounded-lg border border-slate-200 px-3 py-2 text-[#0F172A] transition hover:border-[#2F5BFF] hover:text-[#2F5BFF]"
            >
              Layar Pantau Kasir
            </Link>
            <Link
              href="/kafe-contoh/pemilik"
              className="rounded-lg border border-slate-200 px-3 py-2 text-[#0F172A] transition hover:border-[#2F5BFF] hover:text-[#2F5BFF]"
            >
              Panel Pemilik
            </Link>
          </nav>
        </header>

        {/* Hero 3 Detik */}
        <section className="py-8 sm:py-10">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#0F172A] sm:text-4xl">
            Buku Menu Meja yang Menjual Sajian Tepat di Waktu yang Tepat.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
            Tamu cukup memindai kode meja — menu otomatis menyorot stok
            prioritas dan sajian yang pas dengan cuaca hari ini, membantu tamu
            memilih paduan makanan &amp; minuman, lalu meneruskan kode pesanan
            langsung ke kasir.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/kafe-contoh/meja/04"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#2F5BFF] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#2148DB]"
            >
              Coba untuk Kafe Anda
            </Link>
            <a
              href={studioConsultLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-[#0F172A] transition hover:border-[#2F5BFF] hover:text-[#2F5BFF]"
            >
              Diskusi Kebutuhan Khusus (Ancestral Studio)
            </a>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-bold text-[#2F5BFF]">
                1. Adaptif Cuaca &amp; Stok
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Stok prioritas &amp; menu baru selalu tampil teratas, diikuti
                sajian yang cocok dengan cuaca panas atau hujan.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-bold text-[#2F5BFF]">
                2. Bantu Pilihkan Sajian
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Tamu yang bingung cukup memilih suasana hati atau selera untuk
                mendapat saran paduan sajian instan.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-bold text-[#2F5BFF]">
                3. Bayar di Kasir &amp; Perisai Bintang 5
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Tanpa ganti mesin kasir. Pembayaran tetap di kasir memakai Kode
                Pesanan, lengkap dengan pengumpulan poin WhatsApp.
              </p>
            </div>
          </div>
        </section>

        {/* Widget Simulasi Interaktif */}
        <HomeSimulationWidget />

        {/* Tautan Demo Cepat */}
        <section className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Akses Cepat Alur Demo Lengkap
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Link
              href="/kafe-contoh/meja/04"
              className="rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-[#2F5BFF]"
            >
              <p className="text-sm font-bold text-[#0F172A]">
                Buku Menu Meja #04
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Pesan menu, coba Bantu Pilihkan Sajian, &amp; uji kode hadiah{" "}
                <span className="font-semibold text-[#2F5BFF]">ATG-DEMO1</span>.
              </p>
            </Link>
            <Link
              href="/kafe-contoh/kasir"
              className="rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-[#2F5BFF]"
            >
              <p className="text-sm font-bold text-[#0F172A]">
                Layar Pantau Kasir
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Terima pesanan, ubah stok 1 klik, &amp; penyesuaian cuaca manual
                (PIN demo: <span className="font-semibold">1234</span>).
              </p>
            </Link>
            <Link
              href="/kafe-contoh/pemilik"
              className="rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-[#2F5BFF]"
            >
              <p className="text-sm font-bold text-[#0F172A]">Panel Pemilik</p>
              <p className="mt-1 text-xs text-slate-600">
                Buka lembar katalog &amp; analitik, atur poin, serta konsultasi
                Ancestral Custom.
              </p>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
