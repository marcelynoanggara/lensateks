# LensaTeks

Ubah foto buku perpustakaan jadi teks ringan, langsung dari browser HP.

Tugas Besar Sistem Multimedia (CBK2CAB3), Ide 6 SnapToDoc, Kelompok 1.

## Fitur

- Scan dari kamera HP atau upload foto
- Auto-crop dan pelurusan halaman (OpenCV.js), plus crop manual
- OCR Bahasa Indonesia dan Inggris (Tesseract.js)
- Kompresi JPEG cadangan via canvas, dengan perbandingan ukuran asli vs hasil
- Distribusi teks saja saat internet lambat, teks + JPEG saat internet stabil
- Watermark nama pemindai di header, footer, dan metadata file
- Riwayat pindai tersimpan di browser (localStorage)
- Tab Arsitektur yang menjelaskan cara kerja sistem

## Teknologi

- HTML untuk struktur halaman
- CSS untuk tampilan (`css/style.css`)
- JavaScript untuk semua logika (`js/app.js`)
- OpenCV.js 4.8.0, Tesseract.js 5, jsPDF 2.5.1 (dimuat dari CDN)
- Tanpa backend dan tanpa database server, semua proses berjalan di browser

## Struktur

```
index.html
css/style.css
js/app.js
```

## Cara menjalankan

1. Buka situs GitHub Pages repo ini, atau
2. Jalankan server statis lokal dari folder ini, contoh: `python3 -m http.server 8000`, lalu buka `http://localhost:8000`

Butuh internet untuk memuat library CDN saat pertama kali dibuka. Kamera hanya bisa diuji di HP atau browser dengan kamera.

## Kelompok 1

- Helven Marcelyno Aldy Dwy Anggara
- Fitriani Latifah
- Muhammad Ariq Wira Buana
- Azril Maulana
- Ahmad Surur Fajry
