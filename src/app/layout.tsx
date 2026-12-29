import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ANCESTRAL TABLE GUIDE — Buku Menu Meja Adaptif untuk Kafe",
  description:
    "Buku menu meja yang otomatis menyesuaikan sajian dengan cuaca dan ketersediaan stok kafe, dilengkapi saran paduan sajian, antrean kasir, dan perisai ulasan bintang 5.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFFFFF",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#FFFFFF] text-[#0F172A] selection:bg-[#2F5BFF]/15 selection:text-[#2F5BFF]">
        {children}
      </body>
    </html>
  );
}
