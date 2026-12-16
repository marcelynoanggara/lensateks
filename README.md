# LensaTeks

## Digitalisasi Halaman Buku Menjadi Teks

LensaTeks membantu Anda memindai satu atau banyak halaman buku, meluruskan perspektif halaman, dan mengubah teks cetak menjadi teks digital yang dapat disalin serta disunting. Seluruh pemrosesan dilakukan di peramban perangkat Anda, dengan hasil teks berukuran ringan untuk dibagikan pada koneksi terbatas.

Aplikasi ini dikembangkan oleh Kelompok 1 untuk Tugas Besar Sistem Multimedia (CBK2CAB3), Ide 6 SnapToDoc.

## Fitur Utama

- Pengambilan foto satu halaman melalui kamera perangkat atau unggahan berkas.
- Pemindaian banyak halaman secara berurutan langsung melalui kamera ponsel. Kamera tetap terbuka setelah setiap halaman disimpan, sehingga Anda dapat melanjutkan ke halaman berikutnya tanpa kembali ke formulir utama.
- Pemilihan beberapa foto sekaligus dari galeri untuk ditambahkan ke Daftar Halaman.
- Deteksi sudut halaman secara otomatis dengan OpenCV.js, pemotongan manual dengan empat titik penanda, dan pelurusan perspektif.
- Daftar Halaman dengan pratinjau, penomoran, penghapusan halaman tertentu, dan batas maksimum 100 halaman. Foto halaman hanya disimpan di memori tab peramban dan tidak diunggah ke server.
- Pengenalan teks cetak berbahasa Indonesia dan Inggris menggunakan Tesseract.js, dengan mode OCR standar, Akurat, Maksimal, dan Per Baris.
- OCR Semua Halaman untuk memproses daftar halaman secara berurutan dan menggabungkan hasilnya menurut urutan halaman, lengkap dengan indikator kemajuan dan tombol pembatalan.
- Kompresi JPEG sebagai cadangan visual, disertai perbandingan ukuran foto asli dan berkas hasil.
- Pengunduhan hasil dalam format teks dan PDF. Apabila Daftar Halaman terisi, PDF dibuat dalam format banyak halaman dengan satu gambar pada setiap halaman.
- Penanda nama pemindai pada teks, PDF, dan JPEG hasil unduhan untuk menandai kepemilikan hasil pemindaian.
- Penyesuaian metode distribusi berdasarkan kondisi jaringan: hanya teks pada jaringan lambat, atau teks beserta JPEG cadangan pada jaringan stabil.
- Riwayat hasil pemindaian yang disimpan secara lokal di peramban, dengan batas 10 hasil terakhir.

## Teknologi

- HTML untuk struktur halaman.
- CSS untuk tampilan antarmuka (`css/style.css`).
- JavaScript untuk logika aplikasi (`js/app.js`).
- OpenCV.js 4.8.0 untuk deteksi sudut dan pelurusan perspektif.
- Tesseract.js 5 untuk pengenalan teks.
- jsPDF 2.5.1 untuk pembuatan berkas PDF.
- Pustaka dimuat melalui CDN. Aplikasi tidak menggunakan backend maupun basis data server, dan seluruh pemrosesan foto serta teks dilakukan di peramban pengguna.

## Struktur Berkas

```text
index.html
css/style.css
js/app.js
README.md
CNAME
```

## Cara Menjalankan

1. Buka situs LensaTeks yang diterbitkan melalui GitHub Pages, atau
2. Jalankan server statis lokal dari folder ini, misalnya dengan perintah `python3 -m http.server 8000`, kemudian buka `http://localhost:8000` pada peramban.

Koneksi internet diperlukan untuk memuat pustaka CDN pada saat aplikasi pertama kali dibuka. Fitur kamera memerlukan perangkat dengan kamera, izin akses kamera dari peramban, dan konteks aman, misalnya HTTPS atau localhost.

## Kelompok 1

- Helven Marcelyno Aldy Dwy Anggara
- Fitriani Latifah
- Muhammad Ariq Wira Buana
- Azril Maulana
- Ahmad Surur Fajry
