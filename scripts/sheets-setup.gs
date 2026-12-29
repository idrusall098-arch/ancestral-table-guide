/**
 * ============================================================================
 * ANCESTRAL TABLE GUIDE v1.0 — Fase 1B: Setup 5 Tab Google Sheets
 * File: scripts/sheets-setup.gs
 *
 * Cara pakai:
 * 1. Buka Google Spreadsheet baru.
 * 2. Pilih menu Extensions -> Apps Script.
 * 3. Hapus isi bawaan, tempel seluruh kode ini, lalu simpan.
 * 4. Jalankan fungsi setupAncestralTableGuideSheets() dan beri izin akses.
 * ============================================================================
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Ancestral Table Guide")
    .addItem("Setup / Inisialisasi 5 Tab", "setupAncestralTableGuideSheets")
    .addToUi();
}

function setupAncestralTableGuideSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  setupProfilKafe_(ss);
  setupKatalogMenu_(ss);
  setupPelangganPoinRedeem_(ss);
  setupLogTransaksiRating_(ss);
  setupAnalitikMenu_(ss);

  // Hapus tab default "Sheet1" jika masih ada dan tidak diperlukan
  var defaultSheet = ss.getSheetByName("Sheet1");
  if (defaultSheet && ss.getSheets().length > 5) {
    ss.deleteSheet(defaultSheet);
  }

  SpreadsheetApp.flush();
}

function getOrCreateSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  } else {
    sheet.clear();
  }
  return sheet;
}

function styleHeaderRow_(sheet, colCount) {
  var headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange
    .setBackground("#3E2723")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold")
    .setHorizontalAlignment("left");
  sheet.setFrozenRows(1);
}

// ----------------------------------------------------------------------------
// Tab 1: Profil_Kafe
// ----------------------------------------------------------------------------
function setupProfilKafe_(ss) {
  var sheet = getOrCreateSheet_(ss, "Profil_Kafe");
  var headers = [
    "slug",
    "nama_kafe",
    "alamat",
    "lat_koordinat",
    "lon_koordinat",
    "jam_buka",
    "jam_tutup",
    "link_gmaps_review",
    "no_wa_pemilik",
    "no_wa_barista",
    "gaya_bahasa",
    "aturan_poin_per_rupiah",
    "ambang_redeem_poin",
  ];

  var demoRow = [
    "kafe-contoh",
    "Kafe Contoh Ancestral",
    "Jl. Kemang Raya No. 18, Jakarta Selatan",
    -6.2607,
    106.8133,
    "08:00",
    "22:00",
    "https://g.page/r/ancestral-kafe-contoh/review",
    "6281200000001",
    "6281200000002",
    "Ramah, santai, hangat seperti barista lokal",
    10000,
    100,
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(2, 1, 1, demoRow.length).setValues([demoRow]);
  styleHeaderRow_(sheet, headers.length);
  sheet.autoResizeColumns(1, headers.length);
}

// ----------------------------------------------------------------------------
// Tab 2: Katalog_Menu (12 Menu Contoh — Sinkron dengan Seed Supabase)
// ----------------------------------------------------------------------------
function setupKatalogMenu_(ss) {
  var sheet = getOrCreateSheet_(ss, "Katalog_Menu");
  var headers = [
    "id_menu",
    "nama_menu",
    "kategori",
    "harga",
    "deskripsi_rasa",
    "tag_cuaca",
    "status_stok",
    "is_menu_baru",
    "rekomendasi_pasangan_id",
    "catatan_alergen",
    "updated_at",
  ];

  var nowIso = new Date().toISOString();
  var demoMenus = [
    [
      "KOP-01",
      "Es Kopi Susu Gula Aren Ancestral",
      "Kopi",
      28000,
      "Espresso house blend creamy dengan gula aren organik dan aroma karamel lembut.",
      "Panas",
      "Prioritas",
      false,
      "PST-01",
      "Mengandung susu sapi (tersedia opsi oat milk)",
      nowIso,
    ],
    [
      "KOP-02",
      "Hot Cappuccino Cinnamon",
      "Kopi",
      32000,
      "Double shot espresso dengan microfoam hangat dan taburan kayu manis wangi.",
      "Hujan",
      "Tersedia",
      false,
      "PST-02",
      "Mengandung susu sapi",
      nowIso,
    ],
    [
      "KOP-03",
      "Yuzu Espresso Tonic",
      "Kopi",
      34000,
      "Espresso cold-brew segar berpadu tonic water dingin dan sirup yuzu citrus.",
      "Panas",
      "Tersedia",
      true,
      "PST-01",
      "Bebas susu, bebas gluten, bebas kacang",
      nowIso,
    ],
    [
      "KOP-04",
      "V60 Manual Brew Gayo Wine",
      "Kopi",
      36000,
      "Seduhan pour-over berkarakter buah beri, floral ringan, dan aftertaste bersih.",
      "Netral",
      "Tersedia",
      false,
      "PST-02",
      "Bebas susu, bebas gluten, bebas kacang",
      nowIso,
    ],
    [
      "NKP-01",
      "Wedang Jahe Madu Lemon",
      "Non-Kopi",
      26000,
      "Seduhan jahe merah geprek hangat dengan madu hutan dan perasan lemon segar.",
      "Hujan",
      "Tersedia",
      false,
      "PST-02",
      "Bebas susu, bebas gluten, bebas kacang",
      nowIso,
    ],
    [
      "NKP-02",
      "Matcha Oat Cloud",
      "Non-Kopi",
      35000,
      "Ceremonial matcha Jepang dingin dengan susu oat lembut tanpa rasa pahit berlebih.",
      "Netral",
      "Tersedia",
      true,
      "PST-01",
      "Bebas susu sapi (mengandung oat/gluten ringan)",
      nowIso,
    ],
    [
      "NKP-03",
      "Lychee Mint Sparkling Tea",
      "Non-Kopi",
      27000,
      "Teh melati dingin bersoda ringan dengan buah leci utuh dan daun mint segar.",
      "Panas",
      "Tersedia",
      false,
      "MKN-02",
      "Bebas susu, bebas gluten, bebas kacang",
      nowIso,
    ],
    [
      "MKN-01",
      "Nasi Ayam Sambal Matah",
      "Makanan Berat",
      45000,
      "Ayam crispy gurih disajikan hangat dengan nasi pulen dan sambal matah segar khas Bali.",
      "Netral",
      "Tersedia",
      false,
      "NKP-03",
      "Mengandung gluten (tepung), bawang, dan sedikit terasi udang",
      nowIso,
    ],
    [
      "MKN-02",
      "Rice Bowl Beef Yakiniku",
      "Makanan Berat",
      52000,
      "Irisan daging sapi empuk saus yakiniku manis-gurih dengan telur setengah matang dan wijen.",
      "Hujan",
      "Tersedia",
      false,
      "KOP-02",
      "Mengandung kedelai (kecap), telur, wijen, dan gluten",
      nowIso,
    ],
    [
      "PST-01",
      "Butter Croissant Hangat",
      "Camilan/Pastry",
      25000,
      "Croissant renyah berlapis mentega Prancis, dipanggang segar setiap pagi.",
      "Hujan",
      "Prioritas",
      false,
      "KOP-01",
      "Mengandung gluten (gandum), susu sapi (mentega), dan telur",
      nowIso,
    ],
    [
      "PST-02",
      "Pisang Goreng Madu Wijen",
      "Camilan/Pastry",
      24000,
      "Pisang kepok manis berbalut karamel madu renyah dengan taburan wijen panggang.",
      "Hujan",
      "Tersedia",
      false,
      "NKP-01",
      "Mengandung gluten (tepung) dan wijen",
      nowIso,
    ],
    [
      "PST-03",
      "Burnt Basque Cheesecake",
      "Camilan/Pastry",
      38000,
      "Cheesecake panggang lembut dengan permukaan karamel gelap dan rasa krim keju kaya.",
      "Netral",
      "Habis",
      false,
      "KOP-04",
      "Mengandung susu sapi (krim keju), telur, dan sedikit gluten",
      nowIso,
    ],
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(2, 1, demoMenus.length, headers.length).setValues(demoMenus);
  styleHeaderRow_(sheet, headers.length);

  // Format angka harga & dropdown validasi
  sheet.getRange(2, 4, 200, 1).setNumberFormat("#,##0");
  sheet
    .getRange(2, 3, 200, 1)
    .setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList(["Kopi", "Non-Kopi", "Makanan Berat", "Camilan/Pastry"], true)
        .build()
    );
  sheet
    .getRange(2, 6, 200, 1)
    .setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList(["Panas", "Hujan", "Netral"], true)
        .build()
    );
  sheet
    .getRange(2, 7, 200, 1)
    .setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList(["Tersedia", "Prioritas", "Habis"], true)
        .build()
    );

  sheet.autoResizeColumns(1, headers.length);
}

// ----------------------------------------------------------------------------
// Tab 3: Pelanggan_Poin_Redeem
// ----------------------------------------------------------------------------
function setupPelangganPoinRedeem_(ss) {
  var sheet = getOrCreateSheet_(ss, "Pelanggan_Poin_Redeem");
  var headers = [
    "no_wa_hash",
    "no_wa",
    "nama_panggilan",
    "total_poin",
    "tgl_kunjungan_terakhir",
    "menu_favorit_terakhir",
    "status_optin_promo",
    "kode_redeem_aktif",
    "nilai_potongan",
    "tgl_expired_redeem",
    "status_redeem",
    "updated_at",
  ];

  var today = new Date();
  var expDate = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
  var expDateStr = Utilities.formatDate(expDate, "Asia/Jakarta", "yyyy-MM-dd");

  var demoCustomer = [
    "demo-hash-raka",
    "6281234567890",
    "Raka (Pelanggan Demo)",
    120,
    today.toISOString(),
    "Es Kopi Susu Gula Aren Ancestral",
    "Aktif",
    "ATG-DEMO1",
    15000,
    expDateStr,
    "Aktif",
    today.toISOString(),
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(2, 1, 1, demoCustomer.length).setValues([demoCustomer]);
  styleHeaderRow_(sheet, headers.length);

  sheet
    .getRange(2, 7, 500, 1)
    .setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(["Aktif", "Stop"], true).build()
    );
  sheet
    .getRange(2, 11, 500, 1)
    .setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList(["Aktif", "Terpakai", "Kedaluwarsa"], true)
        .build()
    );
  sheet.getRange(2, 9, 500, 1).setNumberFormat("#,##0");
  sheet.autoResizeColumns(1, headers.length);
}

// ----------------------------------------------------------------------------
// Tab 4: Log_Transaksi_Rating
// ----------------------------------------------------------------------------
function setupLogTransaksiRating_(ss) {
  var sheet = getOrCreateSheet_(ss, "Log_Transaksi_Rating");
  var headers = [
    "order_code",
    "tanggal_transaksi",
    "waktu_pesan",
    "table_no",
    "menu_utama",
    "ringkasan_items",
    "subtotal",
    "discount_amount",
    "total_rupiah",
    "kode_redeem_dipakai",
    "sumber",
    "status",
    "skor_bintang",
    "alasan_keluhan",
    "status_tindak_lanjut",
    "waktu_lunas_kasir",
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  styleHeaderRow_(sheet, headers.length);

  sheet.getRange(2, 2, 1000, 1).setNumberFormat("yyyy-mm-dd");
  sheet.getRange(2, 7, 1000, 3).setNumberFormat("#,##0");
  sheet.autoResizeColumns(1, headers.length);
}

// ----------------------------------------------------------------------------
// Tab 5: Analitik_Menu (Filter Periode + 3 Tabel QUERY Otomatis)
// ----------------------------------------------------------------------------
function setupAnalitikMenu_(ss) {
  var sheet = getOrCreateSheet_(ss, "Analitik_Menu");

  // Judul & Filter Periode
  sheet.getRange("A1").setValue("ANALITIK MENU — ANCESTRAL TABLE GUIDE v1.0").setFontSize(13).setFontWeight("bold");
  sheet.getRange("A2").setValue("Periode Laporan:").setFontWeight("bold");
  sheet.getRange("B2").setValue("Mingguan").setBackground("#FFF8E1").setFontWeight("bold");
  sheet
    .getRange("B2")
    .setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(["Mingguan", "Bulanan"], true).build()
    );

  sheet.getRange("C2").setValue("Mulai Tanggal:").setFontWeight("bold");
  sheet.getRange("D2").setFormula('=IF(B2="Mingguan", TODAY()-7, TODAY()-30)');
  sheet.getRange("D2").setNumberFormat("yyyy-mm-dd");

  // (a) Top Menu Favorit
  sheet
    .getRange("A4:C4")
    .merge()
    .setValue("A. TOP MENU FAVORIT (PERIODE AKTIF)")
    .setBackground("#3E2723")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold");

  sheet
    .getRange("A5")
    .setFormula(
      '=IFERROR(QUERY(Log_Transaksi_Rating!A2:P, "SELECT E, COUNT(A), SUM(I) WHERE L = \'PROCESSED\' AND B >= date \'"&TEXT($D$2,"yyyy-mm-dd")&"\' GROUP BY E ORDER BY COUNT(A) DESC LIMIT 10 LABEL E \'Nama Menu\', COUNT(A) \'Jumlah Pesanan\', SUM(I) \'Total Omzet (Rp)\'", 0), "Belum ada transaksi lunas pada periode ini")'
    );

  // (b) Top Menu Jarang / 0 Pesanan
  sheet
    .getRange("E4:H4")
    .merge()
    .setValue("B. TOP MENU JARANG / 0 PESANAN (PERIODE AKTIF)")
    .setBackground("#5D4037")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold");

  sheet
    .getRange("E5")
    .setFormula(
      '=IFERROR(QUERY(ARRAYFORMULA({FILTER(Katalog_Menu!A2:C, Katalog_Menu!A2:A<>""), COUNTIFS(Log_Transaksi_Rating!E2:E, FILTER(Katalog_Menu!B2:B, Katalog_Menu!A2:A<>""), Log_Transaksi_Rating!L2:L, "PROCESSED", Log_Transaksi_Rating!B2:B, ">="&$D$2)}), "SELECT Col1, Col2, Col3, Col4 ORDER BY Col4 ASC LIMIT 10 LABEL Col1 \'ID Menu\', Col2 \'Nama Menu\', Col3 \'Kategori\', Col4 \'Jumlah Pesanan\'", 0), "Belum ada data katalog menu")'
    );

  // (c) Top Menu Paling Sering Dikomplain (Bintang 1–3)
  sheet
    .getRange("J4:L4")
    .merge()
    .setValue("C. TOP MENU PALING SERING DIKOMPLAIN (BINTANG 1-3)")
    .setBackground("#8D2C24")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold");

  sheet
    .getRange("J5")
    .setFormula(
      '=IFERROR(QUERY(Log_Transaksi_Rating!A2:P, "SELECT E, COUNT(A), AVG(M) WHERE M >= 1 AND M <= 3 AND B >= date \'"&TEXT($D$2,"yyyy-mm-dd")&"\' GROUP BY E ORDER BY COUNT(A) DESC, AVG(M) ASC LIMIT 10 LABEL E \'Nama Menu\', COUNT(A) \'Jumlah Komplain\', AVG(M) \'Rata-rata Bintang\'", 0), "Belum ada keluhan bintang 1-3 pada periode ini")'
    );

  sheet.setFrozenRows(3);
  sheet.autoResizeColumns(1, 12);
}
