# LensaTeks

Pindai satu atau banyak halaman buku menjadi teks. Seluruh pemrosesan berjalan di peramban.

Tugas Besar Sistem Multimedia (CBK2CAB3), Ide 6 SnapToDoc, Kelompok 1.

## Fitur

- Foto satu halaman via kamera atau unggahan.
- Foto Banyak Halaman: kamera tetap terbuka, halaman tersimpan berurutan.
- Pilih Banyak Foto dari galeri, maksimal 100 halaman.
- Deteksi sudut otomatis (OpenCV.js), potong manual, pelurusan perspektif.
- Ketuk halaman untuk meluruskan ulang.
- OCR teks cetak Indonesia dan Inggris (Tesseract.js): standar, Akurat, Maksimal, Per Baris.
- OCR Semua Halaman, teks terpisah per halaman.
- Unduh .txt, JPEG, dan PDF. PDF teks terpisah per halaman buku.
- Penanda nama pemindai pada hasil.
- Bagikan hasil atau kirim via email.
- Riwayat lokal, 10 hasil terakhir.
- Foto hanya tersimpan di memori tab, tidak diunggah.

## Teknologi

HTML, CSS, JavaScript. OpenCV.js 4.8.0, Tesseract.js 5, jsPDF 2.5.1 via CDN. Tanpa backend.

## Menjalankan

Buka situs GitHub Pages, atau jalankan server statis lokal:

```bash
python3 -m http.server 8000
```

Lalu buka `http://localhost:8000`. Kamera memerlukan HTTPS atau localhost.

## Kelompok 1

- Helven Marcelyno Aldy Dwy Anggara
- Fitriani Latifah
- Muhammad Ariq Wira Buana
- Azril Maulana
- Ahmad Surur Fajry
