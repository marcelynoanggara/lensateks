# LensaTeks

Aplikasi web *client-side* untuk memindai halaman buku atau jurnal fisik menjadi teks digital (OCR) dan arsip foto cadangan terkompresi langsung dari browser HP maupun desktop.

Tugas Besar Sistem Multimedia (CBK2CAB3), Ide 6 SnapToDoc — Kelompok 1.

## Fitur Utama

- **Login Akun Google (Firebase Authentication):** Setiap pengguna memiliki koleksi buku, jurnal, dan arsip pribadi yang tersinkronisasi per akun (dilengkapi dukungan Mode Akun Lokal berbasis IndexedDB saat Firebase belum dikonfigurasi).
- **Dashboard Home & Auto-Save Draft:** Menampilkan ringkasan koleksi, daftar buku/jurnal terbaru lengkap dengan foto cover (atau sampul minimalis), serta **Auto-Save Draft** di IndexedDB per pengguna agar progres pindai tidak hilang jika tidak sengaja keluar, berpindah menu, atau memuat ulang halaman.
- **Alur Pindai 3 Langkah (Stepper):**
  1. **Ambil:** Foto langsung dari kamera, unggah gambar dari perangkat, atau coba pakai foto contoh.
  2. **Crop:** Deteksi sudut halaman otomatis (OpenCV.js), koreksi perspektif, rotasi, serta penyesuaian kecerahan dan kontras opsional.
  3. **Hasil:** Sunting teks hasil OCR, periksa foto cadangan hasil kompresi otomatis, lalu simpan ke koleksi.
- **OCR Otomatis (`ocrPageAuto`):** Ekstraksi teks bahasa Indonesia dan Inggris (`ind+eng`) satu langkah dengan eskalasi bertahap (normalisasi grayscale, biner adaptif, koreksi kemiringan/deskew, denoise, hingga pembacaan per baris) langsung di browser.
- **Perpustakaan (Mode Baca Digital):** Tampilan baca bersih layaknya e-reader dengan navigasi halaman (`Sebelumnya` / `Berikutnya` dan `Semua Halaman`), pencarian, filter kategori (`Buku` / `Jurnal`), serta ekspor teks ke `.txt` dan `.pdf` ber-watermark.
- **Arsip:** Daftar terpusat untuk memeriksa seluruh foto cadangan terkompresi otomatis (disimpan sebagai Base64 ringan di Cloud Firestore) lengkap dengan detail nomor halaman, tanggal pindai, ukuran file, dan pratinjau lightbox bersandingan teks OCR.

## Teknologi yang Digunakan

- **Frontend:** HTML5, CSS3 (Tema Redline Bracket dengan dukungan Dark Mode otomatis), Vanilla JavaScript (ES Module)
- **Pengolahan Citra & OCR:** OpenCV.js 4.8.0, Tesseract.js 5, HTML5 Canvas
- **Ekspor Dokumen:** jsPDF 2.5.1
- **Autentikasi & Penyimpanan:** Firebase Modular SDK via CDN (Firebase Authentication & Cloud Firestore) dan IndexedDB (Auto-Save Draft & Mode Lokal)

## Struktur Proyek

```text
.
├── index.html
├── css/
│   └── style.css
├── js/
│   └── app.js
├── .gitignore
├── CNAME
└── README.md
```

## Cara Menjalankan Secara Lokal

Karena aplikasi menggunakan JavaScript ES Module (`type="module"`), jalankan melalui server HTTP lokal (bukan membuka file HTML langsung):

1. Menggunakan **Live Server** (VS Code), atau
2. Jalankan perintah berikut dari folder proyek:
   ```bash
   python3 -m http.server 5500
   ```
3. Buka browser dan akses:
   `http://localhost:5500`

> **Catatan:** Koneksi internet diperlukan saat pertama kali membuka aplikasi untuk memuat library CDN (OpenCV.js, Tesseract.js, jsPDF, dan Firebase). Pastikan `firebaseConfig` di bagian atas `js/app.js` sudah terisi dan domain `localhost` terdaftar pada *Authorized domains* di Firebase Console.

## Kelompok 1

- Helven Marcelyno Aldy Dwy Anggara
- Fitriani Latifah
- Muhammad Ariq Wira Buana
- Azril Maulana
- Ahmad Surur Fajry
