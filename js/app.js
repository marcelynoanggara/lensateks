'use strict';
    const $ = (id) => document.getElementById(id);
    const els = {
      cardResult: $('cardResult'),
      progressLine: $('progressLine'), progressFill: $('progressFill'),
      btnNext1: $('btnNext1'), btnNext2: $('btnNext2'), btnNext3: $('btnNext3'),
      btnCamera: $('btnCamera'), btnUpload: $('btnUpload'), btnSample: $('btnSample'),
      fileInput: $('fileInput'), camStage: $('camStage'), camVideo: $('camVideo'),
      btnSnap: $('btnSnap'), btnCamStop: $('btnCamStop'),
      cropStage: $('cropStage'), cropWrap: $('cropWrap'), srcImg: $('srcImg'),
      cropSvg: $('cropSvg'), cropPoly: $('cropPoly'), cvStatus: $('cvStatus'),
      btnAutoCrop: $('btnAutoCrop'), btnResetCorners: $('btnResetCorners'),
      cardCapture: $('cardCapture'), statusCapture: $('statusCapture'),
      btnWarp: $('btnWarp'), warpStage: $('warpStage'), warpCanvas: $('warpCanvas'),
      modeColor: $('modeColor'), modeBw: $('modeBw'),
      cardProcess: $('cardProcess'), statusProcess: $('statusProcess'),
      btnOcr: $('btnOcr'), btnCopyText: $('btnCopyText'),
      ocrProgressWrap: $('ocrProgressWrap'), ocrProgressBar: $('ocrProgressBar'),
      ocrProgressLabel: $('ocrProgressLabel'), ocrText: $('ocrText'),
      statChars: $('statChars'), statWords: $('statWords'), statTxtSize: $('statTxtSize'),
      cardOcr: $('cardOcr'), statusOcr: $('statusOcr'),
      scannerName: $('scannerName'),
      qualityRange: $('qualityRange'), qualityOut: $('qualityOut'), widthSelect: $('widthSelect'),
      sizeOrig: $('sizeOrig'), sizeJpeg: $('sizeJpeg'), sizeTxt: $('sizeTxt'), sizeTotal: $('sizeTotal'),
      btnDlJpeg: $('btnDlJpeg'), btnDlTxt: $('btnDlTxt'), btnDlPdf: $('btnDlPdf'),
      btnShare: $('btnShare'), btnMailto: $('btnMailto'),
      toast: $('toast'),
      historyList: $('historyList'), historyEmpty: $('historyEmpty'),
      btnHistoryClear: $('btnHistoryClear'), opencvScript: $('opencvScript'),
      cropStatus: $('cropStatus'), cropSize: $('cropSize'), cropThumb: $('cropThumb'),
      loupe: $('loupe'), loupeCanvas: $('loupeCanvas'), loupeLabel: $('loupeLabel'),
      gridV1: $('gridV1'), gridV2: $('gridV2'), gridH1: $('gridH1'), gridH2: $('gridH2'),
      btnRotateLeft: $('btnRotateLeft'), btnRotateRight: $('btnRotateRight'),
      btnRotateFineLeft: $('btnRotateFineLeft'), btnRotateFineRight: $('btnRotateFineRight'),
      brightRange: $('brightRange'), brightOut: $('brightOut'),
      contrastRange: $('contrastRange'), contrastOut: $('contrastOut'),
      btnOcrAccurate: $('btnOcrAccurate'), btnOcrMax: $('btnOcrMax'), btnOcrLine: $('btnOcrLine'), btnOcrCancel: $('btnOcrCancel'),
      btnMultiUpload: $('btnMultiUpload'), multiFileInput: $('multiFileInput'),
      pageList: $('pageList'), pageCount: $('pageCount'), pageListEmpty: $('pageListEmpty'),
      btnClearPages: $('btnClearPages'), multiProgress: $('multiProgress'),
      btnSavePage: $('btnSavePage'), btnOcrAllPages: $('btnOcrAllPages'),
      btnCameraBatch: $('btnCameraBatch'), cameraBatchView: $('cameraBatchView'),
      cameraBatchVideo: $('cameraBatchVideo'), cameraBatchCount: $('cameraBatchCount'),
      cameraBatchStatus: $('cameraBatchStatus'), cameraBatchError: $('cameraBatchError'),
      btnCapturePage: $('btnCapturePage'), btnCameraDone: $('btnCameraDone'),
      editPageBanner: $('editPageBanner'), editPageLabel: $('editPageLabel'),
      btnSaveEditedPage: $('btnSaveEditedPage'), btnCancelEditPage: $('btnCancelEditPage'),
      pdfHint: $('pdfHint')
    };

    const state = {
      stream: null,
      srcCanvas: document.createElement('canvas'), // foto asli resolusi penuh
      origBytes: 0,
      origLabel: '-',
      corners: null,          // [{x,y}x4] koordinat natural: TL TR BR BL
      warpColor: null,        // canvas hasil luruskan (warna)
      warpBw: null,           // canvas hasil luruskan (hitam putih)
      viewMode: 'color',
      jpegBlob: null,
      srcImgUrl: null,
      ocrConfidence: null,
      bright: 0,
      contrast: 0,
      warpAdj: null,
      ocrWorker: null,
      ocrWorkerStarting: null,
      ocrCancel: false,
      ocrPass: { index: 0, total: 1, label: '' },
      pages: [],              // [{dataUrl,w,h,srcDataUrl,srcW,srcH,corners,ocrText}] hanya di memori tab
      editingPage: null,      // indeks halaman yang sedang diluruskan ulang, null bila tidak ada
      multiBusy: false,
      cameraBatchStream: null,
      cameraBatchBusy: false,
      ocrRunning: false,
      srcGen: 0,              // generasi foto, mencegah hasil async lama menimpa
      cornersManual: false,   // pengguna sudah menggeser sudut sendiri
      autoPoll: null,
      baseCanvas: null,       // salinan foto sebelum putar berulang
      rotTotal: 0
    };

    let toastTimer = null;
    function toast(msg) {
      els.toast.textContent = msg;
      els.toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3200);
    }
    function fmtBytes(n) {
      if (n == null || isNaN(n)) return '-';
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.', ',') + ' KB';
      return (n / (1024 * 1024)).toFixed(2).replace('.', ',') + ' MB';
    }
    function pctSaved(orig, now) {
      if (!orig || now == null) return '';
      const p = Math.max(0, Math.round((1 - now / orig) * 100));
      return ' <span class="save-badge">hemat ' + p + '%</span>';
    }

    /* ================= GARIS PROGRES + TOMBOL LANJUT ================= */
    // Garis tipis di atas layar menunjukkan tahapan yang sudah selesai:
    // foto dimuat, crop diterapkan, teks terbaca. Tombol lanjut di bawah
    // tiap bab hanya aktif kalau bab itu sudah selesai dikerjakan.
    function completedStages() {
      let n = 0;
      if (state.origBytes > 0 || state.pages.length > 0) n++;
      if (state.warpColor) n++;
      if (els.ocrText.value.trim()) n++;
      return n;
    }
    function updateProgress() {
      const done = completedStages();
      const pct = Math.round(done / 3 * 100);
      if (els.progressFill) els.progressFill.style.width = pct + '%';
      if (els.progressLine) els.progressLine.setAttribute('aria-valuenow', String(pct));
      if (els.btnNext1) els.btnNext1.disabled = state.origBytes <= 0 && state.pages.length === 0;
      if (els.btnNext2) els.btnNext2.disabled = !state.warpColor;
      if (els.btnNext3) els.btnNext3.disabled = !els.ocrText.value.trim();
    }
    function scrollToCard(el) { if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (els.btnNext1) els.btnNext1.addEventListener('click', () => scrollToCard(els.cardProcess));
    if (els.btnNext2) els.btnNext2.addEventListener('click', () => scrollToCard(els.cardOcr));
    if (els.btnNext3) els.btnNext3.addEventListener('click', () => scrollToCard(els.cardResult));

    /* ================= SUMBER FOTO ================= */
    function setSourceFromCanvas(canvas, bytes, label, opts) {
      opts = opts || {};
      const gen = ++state.srcGen;
      state.cornersManual = false;
      if (state.autoPoll) { clearInterval(state.autoPoll); state.autoPoll = null; }
      if (!opts.keepBase) { state.baseCanvas = null; state.rotTotal = 0; }
      state.srcCanvas.width = canvas.width;
      state.srcCanvas.height = canvas.height;
      state.srcCanvas.getContext('2d').drawImage(canvas, 0, 0);
      state.origBytes = bytes;
      state.origLabel = label;
      // JPEG untuk tampilan editor: jauh lebih ringan daripada PNG foto
      // 3000 px. Generasi mencegah foto lama menimpa foto yang lebih baru
      // bila pengguna memuat dua foto berurutan dengan cepat.
      state.srcCanvas.toBlob((b) => {
        if (!b || gen !== state.srcGen) return;
        if (state.srcImgUrl) URL.revokeObjectURL(state.srcImgUrl);
        state.srcImgUrl = URL.createObjectURL(b);
        els.srcImg.src = state.srcImgUrl;
      }, 'image/jpeg', 0.92);
      if (opts.corners) { state.corners = opts.corners; drawCropOverlay(); }
      else resetCorners();
      els.cropStage.hidden = false;
      state.warpColor = null; state.warpBw = null;
      els.warpStage.hidden = true;
      els.btnWarp.disabled = false;
      if (els.btnSavePage) els.btnSavePage.disabled = true;
      els.btnOcr.disabled = true;
      if (els.btnOcrAccurate) els.btnOcrAccurate.disabled = true;
      if (els.btnOcrMax) els.btnOcrMax.disabled = true;
      if (els.btnOcrLine) els.btnOcrLine.disabled = true;
      terminateOcrWorker();
      els.cardCapture.classList.add('done');
      els.statusCapture.textContent = label + ' · ' + fmtBytes(bytes);
      els.cardProcess.classList.remove('done');
      els.statusProcess.textContent = 'Siap untuk diluruskan';
      els.cardOcr.classList.remove('done');
      els.statusOcr.textContent = 'Menunggu hasil pelurusan';
      state.warpAdj = null;
      refreshOutputs();
      updateProgress();
      if (opts.skipAuto) {
        if (!opts.corners) {
          els.cropStatus.textContent = 'Sudut halaman pada foto contoh telah terpasang. Anda dapat menggeser titik penanda apabila posisinya belum tepat.';
        }
      } else {
        scheduleAutoDetect(gen);
      }
    }

    function applyAutoCrop(silent) {
      if (!state.srcCanvas.width) {
        if (!silent) toast('Silakan ambil atau unggah foto terlebih dahulu.');
        return false;
      }
      if (!cvReady) {
        if (!silent) toast('OpenCV belum siap. Anda dapat mengatur empat titik penanda secara manual.');
        return false;
      }
      const found = detectCorners(state.srcCanvas);
      if (found) {
        state.corners = found;
        drawCropOverlay();
        els.cropStatus.textContent = 'Sudut halaman terdeteksi secara otomatis. Anda dapat menggeser titik penanda apabila posisinya belum tepat.';
        if (!silent) toast('Sudut halaman berhasil terdeteksi. Silakan periksa titik penanda, kemudian terapkan pemotongan dan pelurusan.');
        return true;
      }
      els.cropStatus.textContent = 'Sudut halaman belum terdeteksi dengan jelas. Silakan geser empat titik penanda secara manual, atau atur ulang ke bingkai penuh.';
      if (!silent) toast('Tepi halaman tidak terdeteksi dengan jelas. Silakan geser empat titik penanda secara manual.');
      return false;
    }
    function scheduleAutoDetect(gen) {
      els.cropStatus.textContent = 'Mendeteksi sudut halaman secara otomatis…';
      let tries = 0;
      state.autoPoll = setInterval(() => {
        tries++;
        // Berhenti bila foto sudah diganti atau pengguna sudah menggeser
        // sudut sendiri: deteksi otomatis tidak boleh menimpa koreksi manual.
        if (gen !== state.srcGen || state.cornersManual) {
          clearInterval(state.autoPoll); state.autoPoll = null;
          return;
        }
        if (cvReady) {
          clearInterval(state.autoPoll); state.autoPoll = null;
          applyAutoCrop(true);
          return;
        }
        if (tries >= 16) {
          clearInterval(state.autoPoll); state.autoPoll = null;
          els.cropStatus.textContent = 'OpenCV belum siap. Anda dapat menggeser empat titik penanda secara manual atau memilih Deteksi Sudut Otomatis.';
        }
      }, 500);
    }

    els.btnUpload.addEventListener('click', () => els.fileInput.click());
    function drawOrientedToCanvas(source, sw, sh, bytes, label) {
      const cap = 3000;
      const s = Math.min(1, cap / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(sw * s));
      c.height = Math.max(1, Math.round(sh * s));
      c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
      setSourceFromCanvas(c, bytes, label);
    }
    els.fileInput.addEventListener('change', async () => {
      const f = els.fileInput.files && els.fileInput.files[0];
      if (!f) return;
      els.fileInput.value = '';
      try {
        if (typeof createImageBitmap === 'function') {
          const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
          drawOrientedToCanvas(bmp, bmp.width, bmp.height, f.size, 'Foto yang diunggah');
          if (bmp.close) bmp.close();
          return;
        }
      } catch (e) { /* jatuh ke jalur Image di bawah */ }
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        drawOrientedToCanvas(img, img.naturalWidth, img.naturalHeight, f.size, 'Foto yang diunggah');
        URL.revokeObjectURL(url);
      };
      img.onerror = () => { URL.revokeObjectURL(url); toast('Berkas tersebut tidak dapat dibaca sebagai gambar.'); };
      img.src = url;
    });
    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('Peramban ini tidak menyediakan akses kamera. Silakan gunakan Unggah Foto.');
        return;
      }
      try {
        state.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false
        });
        els.camVideo.srcObject = state.stream;
        els.camStage.hidden = false;
        els.camStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (e) {
        toast('Kamera tidak dapat dibuka karena izin ditolak atau kamera tidak tersedia. Silakan gunakan Unggah Foto atau Foto Contoh.');
      }
    }
    function stopCamera() {
      if (state.stream) { state.stream.getTracks().forEach(t => t.stop()); state.stream = null; }
      els.camVideo.srcObject = null;
      els.camStage.hidden = true;
    }
    els.btnCamera.addEventListener('click', startCamera);
    els.btnCamStop.addEventListener('click', stopCamera);
    els.btnSnap.addEventListener('click', () => {
      const v = els.camVideo;
      if (!v.videoWidth) { toast('Kamera belum siap. Mohon tunggu hingga pratinjau ditampilkan.'); return; }
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      c.toBlob((b) => {
        stopCamera();
        setSourceFromCanvas(c, b ? b.size : 0, 'Foto dari kamera');
        els.cropStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 'image/jpeg', 0.95);
    });

    /* Foto contoh: halaman buku digambar di canvas, teksnya asli dan tajam
       supaya seluruh pipeline (crop, OCR, kompresi) bisa didemokan. */
    els.btnSample.addEventListener('click', () => {
      const W = 1300, H = 1750;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      x.fillStyle = '#4a4238'; x.fillRect(0, 0, W, H); // meja
      x.fillStyle = 'rgba(0,0,0,0.25)';
      for (let i = 0; i < 900; i++) x.fillRect(Math.random() * W, Math.random() * H, 2, 2);
      const ang = -2.2 * Math.PI / 180, cx = W / 2, cy = H / 2;
      const pw = 1020, ph = 1420;
      x.save(); x.translate(cx, cy); x.rotate(ang);
      x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(-pw / 2 + 16, -ph / 2 + 22, pw, ph); // bayangan
      x.fillStyle = '#fdfcf7'; x.fillRect(-pw / 2, -ph / 2, pw, ph);
      x.fillStyle = '#1d1d1b';
      x.textBaseline = 'top';
      let ty = -ph / 2 + 84;
      const tx = -pw / 2 + 84, tw = pw - 168;
      x.font = '700 40px Georgia, serif';
      wrapText(x, 'BAB 4 - PENGOLAHAN CITRA DIGITAL', tx, ty, tw, 52); ty += 120;
      x.font = '400 31px Georgia, serif';
      const paras = [
        'Perpustakaan kampus menyimpan ribuan buku yang hanya boleh dibaca di tempat. Mahasiswa yang ingin mempelajari kembali isinya di rumah biasanya memotret halaman buku dengan kamera ponsel.',
        'Foto halaman buku sering miring, berbayang, dan teksnya tidak dapat disalin. Selain itu, ukuran berkas foto yang besar memenuhi memori ponsel dan lambat dibagikan melalui grup percakapan.',
        'Kompresi JPEG bekerja dengan membagi citra menjadi blok delapan kali delapan piksel, lalu menerapkan transformasi kosinus diskret. Koefisien hasil transformasi dikuantisasi sehingga detail yang tidak peka bagi mata manusia dibuang.',
        'Berbeda dengan foto, teks murni hanya menyimpan kode karakter. Satu halaman buku yang dipotret dapat berukuran dua megabyte, sedangkan teks hasil ekstraksinya hanya beberapa kilobyte saja.',
        'Karena itu, mendigitalisasi buku menjadi teks adalah cara paling hemat untuk menyimpan dan membagikan isi bacaan, sehingga isi bacaan mudah disimpan dan dibagikan kembali.'
      ];
      paras.forEach(p => { ty = wrapText(x, p, tx, ty, tw, 46) + 34; });
      x.font = '400 24px Georgia, serif'; x.fillStyle = '#6b675c';
      x.fillText('Sistem Multimedia - bahan bacaan contoh untuk LensaTeks', tx, ph / 2 - 74);
      x.restore();
      // sudut halaman hasil rotasi, untuk default crop
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const rot = (px, py) => ({ x: cx + px * cos - py * sin, y: cy + px * sin + py * cos });
      const corners = [rot(-pw / 2, -ph / 2), rot(pw / 2, -ph / 2), rot(pw / 2, ph / 2), rot(-pw / 2, ph / 2)];
      c.toBlob((b) => {
        setSourceFromCanvas(c, b ? b.size : 0, 'Foto contoh', { skipAuto: true });
        state.corners = corners;
        drawCropOverlay();
        els.cropStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast('Foto contoh telah dimuat. Anda dapat menggunakan Deteksi Sudut Otomatis, kemudian menerapkan pemotongan dan pelurusan.');
      }, 'image/jpeg', 0.92);
    });
    function wrapText(x, text, tx, ty, maxW, lh) {
      const words = text.split(' ');
      let line = '';
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (x.measureText(test).width > maxW && line) { x.fillText(line, tx, ty); ty += lh; line = w; }
        else line = test;
      }
      if (line) { x.fillText(line, tx, ty); ty += lh; }
      return ty;
    }

    /* ================= GEOMETRI + DETEKSI SUDUT ================= */
    /* === DETEKSI SUDUT MULAI === */
    function quadSignedArea(c) {
      let a = 0;
      for (let i = 0; i < 4; i++) {
        const p = c[i], q = c[(i + 1) % 4];
        a += p.x * q.y - q.x * p.y;
      }
      return a / 2;
    }
    // Ukuran keluaran warp dari rata-rata sisi berhadapan, dibatasi 2400 px.
    // Dipakai label ukuran dan warp agar keduanya selalu sama persis.
    function warpOutputSize(c) {
      let W = Math.round((dist(c[0], c[1]) + dist(c[3], c[2])) / 2);
      let H = Math.round((dist(c[0], c[3]) + dist(c[1], c[2])) / 2);
      const cap = 2400, s = Math.min(1, cap / Math.max(W, H, 1));
      W = Math.max(2, Math.round(W * s)); H = Math.max(2, Math.round(H * s));
      return { w: W, h: H };
    }
    // Quad layak warp: cembung, tidak menyilang (bow-tie), tidak runtuh,
    // sisi dan luas cukup, aspek masuk akal untuk halaman.
    function isValidQuad(c, w, h) {
      if (!c || c.length !== 4 || !w || !h) return false;
      for (const p of c) {
        if (!p || !isFinite(p.x) || !isFinite(p.y)) return false;
        if (p.x < -2 || p.y < -2 || p.x > w + 2 || p.y > h + 2) return false;
      }
      let sign = 0;
      for (let i = 0; i < 4; i++) {
        const a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4];
        const cross = (b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x);
        if (Math.abs(cross) < 300) return false;
        const s = cross > 0 ? 1 : -1;
        if (sign === 0) sign = s; else if (s !== sign) return false;
        if (dist(a, b) < Math.max(18, 0.025 * Math.min(w, h))) return false;
      }
      const area = Math.abs(quadSignedArea(c));
      if (area < 0.015 * w * h || area > 1.02 * w * h) return false;
      const size = warpOutputSize(c);
      const aspect = size.w / size.h;
      if (aspect < 0.22 || aspect > 4.5) return false;
      return true;
    }
    // Urutkan 4 titik menjadi TL TR BR BL dari sudut terhadap titik pusat.
    // Cara sum/diff lama bisa memilih titik yang sama dua kali pada halaman
    // yang terputar mendekati 45 derajat, menghasilkan sudut ganda.
    function orderPoints(pts) {
      const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
      const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
      const sorted = pts.slice().sort((a, b) =>
        Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
      let start = 0, best = Infinity;
      sorted.forEach((p, i) => { const v = p.x + p.y; if (v < best) { best = v; start = i; } });
      const out = [];
      for (let i = 0; i < 4; i++) out.push(sorted[(start + i) % 4]);
      return out;
    }
    function quadAngleDev(c) {
      // Rata-rata |cos| sudut quad: 0 untuk persegi panjang sempurna.
      let sum = 0;
      for (let i = 0; i < 4; i++) {
        const a = c[(i + 3) % 4], b = c[i], d = c[(i + 1) % 4];
        const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: d.x - b.x, y: d.y - b.y };
        const m = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1;
        sum += Math.abs((v1.x * v2.x + v1.y * v2.y) / m);
      }
      return sum / 4;
    }
    function scoreQuadCandidate(pts, contourArea, dw, dh, weight) {
      const c = orderPoints(pts);
      if (!isValidQuad(c, dw, dh)) return null;
      const areaRatio = Math.abs(quadSignedArea(c)) / (dw * dh);
      if (areaRatio < 0.16 || areaRatio > 0.985) return null;
      const size = warpOutputSize(c);
      const aspect = size.w / size.h;
      if (aspect < 0.3 || aspect > 3.4) return null;
      const dev = quadAngleDev(c);
      if (dev > 0.72) return null;
      const rect = contourArea > 0 ? Math.min(1, Math.abs(quadSignedArea(c)) / contourArea) : 0.7;
      const aspectScore = (aspect >= 0.5 && aspect <= 2.0) ? 1 : 0.82;
      const score = Math.pow(areaRatio, 0.7) * (1 - 0.45 * dev) * (0.7 + 0.3 * rect) * aspectScore * (weight || 1);
      return { corners: c, score, areaRatio };
    }
    // Deteksi sudut halaman pada canvas mana pun, dipakai crop manual,
    // upload banyak foto, dan kamera banyak halaman. Beberapa strategi
    // dicoba (Canny tetap, Canny kontras rendah, CLAHE, ambang adaptif,
    // Otsu) lalu kandidat quad terbaik dipilih dengan skor, bukan sekadar
    // kontur terbesar. Mengembalikan 4 sudut terurut atau null.
    function detectCorners(srcCanvas) {
      if (!srcCanvas || !srcCanvas.width || !cvReady) return null;
      const mats = [];
      const track = (m) => { mats.push(m); return m; };
      try {
        const sw = srcCanvas.width, sh = srcCanvas.height;
        const detScale = Math.min(1, 1100 / Math.max(sw, sh));
        const dw = Math.max(2, Math.round(sw * detScale)), dh = Math.max(2, Math.round(sh * detScale));
        const small = document.createElement('canvas'); small.width = dw; small.height = dh;
        const sctx = small.getContext('2d');
        sctx.imageSmoothingEnabled = true; sctx.imageSmoothingQuality = 'high';
        sctx.drawImage(srcCanvas, 0, 0, dw, dh);
        const src = track(cv.imread(small));
        const gray = track(new cv.Mat());
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
        const blur = track(new cv.Mat());
        cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);

        const candidates = [];
        const approxQuads = (cnt, contourArea, weight) => {
          const peri = cv.arcLength(cnt, true);
          if (!peri) return;
          const epsList = [0.01, 0.015, 0.02, 0.03, 0.04];
          for (const eps of epsList) {
            const approx = track(new cv.Mat());
            cv.approxPolyDP(cnt, approx, eps * peri, true);
            if (approx.rows === 4) {
              const pts = [];
              for (let j = 0; j < 4; j++) pts.push({ x: approx.data32S[j * 2], y: approx.data32S[j * 2 + 1] });
              const scored = scoreQuadCandidate(pts, contourArea, dw, dh, weight);
              if (scored) candidates.push(scored);
              return;
            }
          }
          // Cadangan: convex hull kontur, lalu aproksimasi lagi.
          const hull = track(new cv.Mat());
          cv.convexHull(cnt, hull, false, true);
          const hPeri = cv.arcLength(hull, true);
          for (const eps of epsList) {
            const approx = track(new cv.Mat());
            cv.approxPolyDP(hull, approx, eps * hPeri, true);
            if (approx.rows === 4) {
              const pts = [];
              for (let j = 0; j < 4; j++) pts.push({ x: approx.data32S[j * 2], y: approx.data32S[j * 2 + 1] });
              const scored = scoreQuadCandidate(pts, contourArea, dw, dh, weight);
              if (scored) candidates.push(scored);
              return;
            }
          }
        };
        const collectFrom = (binary, weight) => {
          const contours = track(new cv.MatVector());
          const hier = track(new cv.Mat());
          cv.findContours(binary, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
          const idx = [];
          for (let i = 0; i < contours.size(); i++) idx.push(i);
          const areas = idx.map((i) => {
            const cnt = contours.get(i);
            const a = cv.contourArea(cnt);
            cnt.delete();
            return a;
          });
          idx.sort((a, b) => areas[b] - areas[a]);
          for (const i of idx.slice(0, 8)) {
            if (areas[i] < dw * dh * 0.08) continue;
            const cnt = contours.get(i);
            try { approxQuads(cnt, areas[i], weight); }
            finally { cnt.delete(); }
          }
        };
        const kernel3 = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3)));
        const kernel5 = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5)));
        const kernel9 = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9)));
        const edgeStrategy = (grayIn, lo, hi) => {
          const edges = track(new cv.Mat());
          cv.Canny(grayIn, edges, lo, hi);
          cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel5);
          cv.dilate(edges, edges, kernel3);
          collectFrom(edges, 1);
        };
        const strongEnough = () =>
          candidates.some((cand) => cand.score >= 0.62);
        // Strategi 1: Canny ambang tetap, andalan foto normal. Bila
        // kandidatnya sudah kuat, strategi lain dilewati agar pemrosesan
        // banyak halaman tetap cepat.
        edgeStrategy(blur, 50, 150);
        if (!strongEnough()) {
        // Strategi 2: Canny ambang rendah untuk tepi halaman yang samar
        // (meja terang, halaman krem, bayangan menipiskan kontras tepi).
        edgeStrategy(blur, 18, 55);
        // Strategi 3: CLAHE menaikkan kontras lokal sebelum Canny.
        try {
          const clahe = new cv.CLAHE(2.0, new cv.Size(8, 8));
          const eq = track(new cv.Mat());
          clahe.apply(blur, eq);
          clahe.delete();
          edgeStrategy(eq, 30, 90);
        } catch (e) { /* CLAHE tidak tersedia di build ini */ }
        // Strategi 4: ambang adaptif, halaman terang di atas meja lebih gelap.
        try {
          const ad = track(new cv.Mat());
          cv.adaptiveThreshold(blur, ad, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 51, 10);
          cv.morphologyEx(ad, ad, cv.MORPH_CLOSE, kernel9);
          collectFrom(ad, 0.9);
        } catch (e) { /* abaikan strategi ini */ }
        // Strategi 5: Otsu dua arah, untuk halaman gelap di meja terang
        // maupun sebaliknya.
        try {
          const otsu = track(new cv.Mat());
          cv.threshold(blur, otsu, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
          const otsuClose = track(new cv.Mat());
          cv.morphologyEx(otsu, otsuClose, cv.MORPH_CLOSE, kernel9);
          collectFrom(otsuClose, 0.9);
          const inv = track(new cv.Mat());
          cv.bitwise_not(otsuClose, inv);
          collectFrom(inv, 0.9);
        } catch (e) { /* abaikan strategi ini */ }

        }
        if (!candidates.length) return null;
        candidates.sort((a, b) => b.score - a.score);
        let best = candidates[0];
        // Kandidat lemah (kecil dan miring) lebih aman ditolak daripada
        // meluruskan area yang salah; pengguna masih bisa manual.
        if (best.score < 0.18) return null;
        const corners = best.corners;
        const scaled = corners.map((p) => ({
          x: Math.min(sw, Math.max(0, p.x / detScale)),
          y: Math.min(sh, Math.max(0, p.y / detScale))
        }));
        const ordered = orderPoints(scaled);
        return isValidQuad(ordered, sw, sh) ? ordered : null;
      } catch (err) {
        return null;
      } finally {
        for (const m of mats) { try { m.delete(); } catch (e) {} }
      }
    }
    /* === DETEKSI SUDUT SELESAI === */

    /* ================= EDITOR SUDUT CROP ================= */
    function fullFrameCorners() {
      const w = state.srcCanvas.width, h = state.srcCanvas.height;
      return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
    }
    function resetCorners() {
      state.corners = fullFrameCorners();
      drawCropOverlay();
    }
    els.btnResetCorners.addEventListener('click', () => {
      if (!state.srcCanvas.width) { toast('Silakan ambil atau unggah foto terlebih dahulu.'); return; }
      state.cornersManual = true;
      resetCorners();
      els.cropStatus.textContent = 'Sudut telah diatur ulang ke bingkai penuh. Silakan geser empat titik penanda ke sudut halaman.';
    });
    function cropDims() {
      if (!state.corners) return null;
      return warpOutputSize(state.corners);
    }
    let thumbQueued = false;
    function updateCropThumb() {
      if (!els.cropThumb || !state.srcCanvas.width || !state.corners) return;
      if (thumbQueued) return;
      thumbQueued = true;
      const run = () => {
        thumbQueued = false;
        if (!state.corners || !state.srcCanvas.width) return;
        // Pratinjau adalah hasil warp sebenarnya dalam ukuran kecil,
        // bukan kotak pembatas yang diregangkan.
        const size = warpOutputSize(state.corners);
        const s = Math.min(220 / size.w, 150 / size.h, 1);
        const tw = Math.max(2, Math.round(size.w * s)), th = Math.max(2, Math.round(size.h * s));
        try {
          const thumb = warpJsTo(state.srcCanvas, state.corners, tw, th);
          els.cropThumb.width = tw; els.cropThumb.height = th;
          els.cropThumb.getContext('2d').drawImage(thumb, 0, 0);
        } catch (e) { /* pratinjau gagal tidak menghentikan editor */ }
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
      else run();
    }
    function drawCropOverlay() {
      if (!state.corners) return;
      const w = state.srcCanvas.width, h = state.srcCanvas.height;
      if (!w || !h) return;
      // viewBox hanya sah pada elemen svg; polygon dan garis grid memakai
      // koordinat piksel natural yang sama dengan titik sudut.
      if (els.cropSvg) els.cropSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      els.cropPoly.setAttribute('points', state.corners.map(p => p.x + ',' + p.y).join(' '));
      // Grid sepertiga mengikuti perspektif quad: titik pada sisi atas
      // dihubungkan ke titik yang sama pada sisi bawah, bukan kotak sumbu.
      const c = state.corners;
      const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const setLine = (el, p, q) => {
        if (!el) return;
        el.setAttribute('x1', p.x); el.setAttribute('y1', p.y);
        el.setAttribute('x2', q.x); el.setAttribute('y2', q.y);
      };
      setLine(els.gridV1, lerp(c[0], c[1], 1 / 3), lerp(c[3], c[2], 1 / 3));
      setLine(els.gridV2, lerp(c[0], c[1], 2 / 3), lerp(c[3], c[2], 2 / 3));
      setLine(els.gridH1, lerp(c[0], c[3], 1 / 3), lerp(c[1], c[2], 1 / 3));
      setLine(els.gridH2, lerp(c[0], c[3], 2 / 3), lerp(c[1], c[2], 2 / 3));
      document.querySelectorAll('.handle').forEach((hd) => {
        const p = state.corners[Number(hd.dataset.i)];
        hd.style.left = (p.x / w * 100) + '%';
        hd.style.top = (p.y / h * 100) + '%';
        hd.setAttribute('aria-valuetext', Math.round(p.x) + ', ' + Math.round(p.y));
      });
      const mids = [
        { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2 },
        { x: (c[1].x + c[2].x) / 2, y: (c[1].y + c[2].y) / 2 },
        { x: (c[2].x + c[3].x) / 2, y: (c[2].y + c[3].y) / 2 },
        { x: (c[3].x + c[0].x) / 2, y: (c[3].y + c[0].y) / 2 }
      ];
      document.querySelectorAll('.edge-handle').forEach((hd) => {
        const p = mids[Number(hd.dataset.edge)];
        hd.style.left = (p.x / w * 100) + '%';
        hd.style.top = (p.y / h * 100) + '%';
      });
      const d = cropDims();
      if (els.cropSize && d) els.cropSize.textContent = 'Ukuran hasil pelurusan: ' + d.w + ' x ' + d.h + ' px';
      updateCropThumb();
    }
    function showLoupe(idx) {
      if (!els.loupe || !els.loupeCanvas || !state.corners || !state.srcCanvas.width) return;
      const labels = ['1, Kiri Atas', '2, Kanan Atas', '3, Kanan Bawah', '4, Kiri Bawah'];
      const p = state.corners[idx];
      const wrapRect = els.cropWrap.getBoundingClientRect();
      if (!wrapRect.width) return;
      const cx = p.x / state.srcCanvas.width * wrapRect.width;
      const cy = p.y / state.srcCanvas.height * wrapRect.height;
      els.loupe.hidden = false;
      els.loupe.style.left = Math.min(Math.max(cx - 66, 0), Math.max(0, wrapRect.width - 132)) + 'px';
      // Kaca pembesar di atas jari, atau di bawahnya bila sudut dekat tepi atas.
      const top = cy > 175 ? cy - 168 : cy + 34;
      els.loupe.style.top = Math.min(Math.max(top, 0), Math.max(0, wrapRect.height - 150)) + 'px';
      if (els.loupeLabel) els.loupeLabel.textContent = labels[idx] || '';
      const ctx = els.loupeCanvas.getContext('2d');
      if (!ctx) return;
      // Sudut selalu tepat di tengah kaca pembesar, termasuk di tepi foto:
      // daerah sumber dipotong ke batas foto dan sisanya dibiarkan putih,
      // sehingga garis silang tidak pernah berbohong.
      const s = 110, out = 120, scale = out / s;
      const sx0 = p.x - s / 2, sy0 = p.y - s / 2;
      const clipX0 = Math.max(0, sx0), clipY0 = Math.max(0, sy0);
      const clipX1 = Math.min(state.srcCanvas.width, sx0 + s);
      const clipY1 = Math.min(state.srcCanvas.height, sy0 + s);
      try {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, out, out);
        if (clipX1 > clipX0 && clipY1 > clipY0) {
          ctx.drawImage(state.srcCanvas, clipX0, clipY0, clipX1 - clipX0, clipY1 - clipY0,
            (clipX0 - sx0) * scale, (clipY0 - sy0) * scale,
            (clipX1 - clipX0) * scale, (clipY1 - clipY0) * scale);
        }
        ctx.strokeStyle = '#0A0A0A'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(60, 0); ctx.lineTo(60, 120); ctx.moveTo(0, 60); ctx.lineTo(120, 60); ctx.stroke();
      } catch (e) {}
    }
    function hideLoupe() { if (els.loupe) els.loupe.hidden = true; }
    function maybeRefreshWarp() {
      if (!state.warpColor || !state.corners) return;
      try { doWarp(false); } catch (e) {}
    }
    els.srcImg.addEventListener('load', drawCropOverlay);

    function pointerToNatural(e) {
      const rect = els.srcImg.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return {
        x: (e.clientX - rect.left) / rect.width * state.srcCanvas.width,
        y: (e.clientY - rect.top) / rect.height * state.srcCanvas.height
      };
    }
    function clampToPhoto(p) {
      return {
        x: Math.min(Math.max(p.x, 0), state.srcCanvas.width),
        y: Math.min(Math.max(p.y, 0), state.srcCanvas.height)
      };
    }
    // Terapkan quad baru hanya bila tetap layak; bila tidak, coba gerak
    // satu sumbu saja supaya sudut meluncur di sepanjang batas, bukan macet.
    function trySetCorners(next) {
      if (!isValidQuad(next, state.srcCanvas.width, state.srcCanvas.height)) return false;
      state.corners = next;
      drawCropOverlay();
      return true;
    }
    function tryMoveCorner(idx, target) {
      const cur = state.corners;
      const mk = (x, y) => cur.map((p, i) => i === idx ? { x, y } : { x: p.x, y: p.y });
      if (trySetCorners(mk(target.x, target.y))) return true;
      if (trySetCorners(mk(target.x, cur[idx].y))) return true;
      if (trySetCorners(mk(cur[idx].x, target.y))) return true;
      return false;
    }
    function clampDelta(corners, dx, dy) {
      const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
      return {
        dx: Math.min(Math.max(dx, -Math.min.apply(null, xs)),
          state.srcCanvas.width - Math.max.apply(null, xs)),
        dy: Math.min(Math.max(dy, -Math.min.apply(null, ys)),
          state.srcCanvas.height - Math.max.apply(null, ys))
      };
    }
    function markManualCorners() {
      state.cornersManual = true;
      if (state.autoPoll) { clearInterval(state.autoPoll); state.autoPoll = null; }
    }
    function startDrag(el, e, onMove, onEnd) {
      e.preventDefault();
      e.stopPropagation();
      markManualCorners();
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      const move = (ev) => { ev.preventDefault(); onMove(ev); };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        if (onEnd) onEnd();
        maybeRefreshWarp();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    }

    document.querySelectorAll('.handle').forEach((hd) => {
      hd.addEventListener('pointerdown', (e) => {
        if (!state.corners) return;
        const idx = Number(hd.dataset.i);
        const start = pointerToNatural(e);
        if (!start) return;
        // Simpan selisih titik pegang terhadap sudut agar sudut tidak
        // melompat ke posisi jari saat pertama kali disentuh.
        const offset = { x: state.corners[idx].x - start.x, y: state.corners[idx].y - start.y };
        showLoupe(idx);
        startDrag(hd, e, (ev) => {
          const p = pointerToNatural(ev);
          if (!p) return;
          tryMoveCorner(idx, clampToPhoto({ x: p.x + offset.x, y: p.y + offset.y }));
          showLoupe(idx);
        }, hideLoupe);
      });
    });

    // Geser sisi: dua titik ujung sisi bergerak bersama sejauh delta yang
    // sama, dibatasi bersama agar sisi tidak terdistorsi di tepi foto.
    const edgePairs = [[0, 1], [1, 2], [2, 3], [3, 0]];
    document.querySelectorAll('.edge-handle').forEach((hd) => {
      hd.addEventListener('pointerdown', (e) => {
        if (!state.corners) return;
        const pair = edgePairs[Number(hd.dataset.edge)];
        const startPointer = pointerToNatural(e);
        if (!startPointer) return;
        const startCorners = state.corners.map(p => ({ x: p.x, y: p.y }));
        startDrag(hd, e, (ev) => {
          const p = pointerToNatural(ev);
          if (!p) return;
          const raw = { dx: p.x - startPointer.x, dy: p.y - startPointer.y };
          const tries = [raw, { dx: raw.dx, dy: 0 }, { dx: 0, dy: raw.dy }];
          for (const t of tries) {
            const d = clampDelta(startCorners, t.dx, t.dy);
            const next = startCorners.map((pt, i) =>
              pair.indexOf(i) >= 0 ? { x: pt.x + d.dx, y: pt.y + d.dy } : { x: pt.x, y: pt.y });
            if (trySetCorners(next)) break;
          }
        });
      });
    });

    // Geser tengah poligon: seluruh area potong berpindah mengikuti total
    // perpindahan jari sejak awal sentuhan.
    function pointInQuad(p, c) {
      let sign = 0;
      for (let i = 0; i < 4; i++) {
        const a = c[i], b = c[(i + 1) % 4];
        const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        const s = cross > 0 ? 1 : -1;
        if (sign === 0) sign = s; else if (s !== sign) return false;
      }
      return true;
    }
    els.cropWrap.addEventListener('pointerdown', (e) => {
      if (!state.corners || !state.srcCanvas.width) return;
      if (e.target.closest && e.target.closest('.handle, .edge-handle')) return;
      const startPointer = pointerToNatural(e);
      if (!startPointer || !pointInQuad(startPointer, state.corners)) return;
      const startCorners = state.corners.map(p => ({ x: p.x, y: p.y }));
      startDrag(els.cropWrap, e, (ev) => {
        const p = pointerToNatural(ev);
        if (!p) return;
        const d = clampDelta(startCorners, p.x - startPointer.x, p.y - startPointer.y);
        trySetCorners(startCorners.map(pt => ({ x: pt.x + d.dx, y: pt.y + d.dy })));
      });
    });

    // Putar foto dari salinan dasar yang belum terputar, sehingga putar
    // berulang (terutama +/-5 derajat) tidak menumpuk blur dan baji putih.
    // Sudut ikut ditransformasikan, bukan direset.
    function transformCorners(corners, fromW, fromH, toW, toH, deg) {
      const rad = deg * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      return corners.map((p) => {
        const dx = p.x - fromW / 2, dy = p.y - fromH / 2;
        return {
          x: toW / 2 + dx * cos - dy * sin,
          y: toH / 2 + dx * sin + dy * cos
        };
      });
    }
    function rotateSource(deg) {
      if (!state.srcCanvas.width || !state.corners) { toast('Silakan ambil atau unggah foto terlebih dahulu.'); return; }
      if (!state.baseCanvas) {
        state.baseCanvas = document.createElement('canvas');
        state.baseCanvas.width = state.srcCanvas.width;
        state.baseCanvas.height = state.srcCanvas.height;
        state.baseCanvas.getContext('2d').drawImage(state.srcCanvas, 0, 0);
        state.rotTotal = 0;
      }
      const base = state.baseCanvas;
      // Sudut saat ini dikembalikan dulu ke koordinat foto dasar.
      const cornersInBase = transformCorners(state.corners,
        state.srcCanvas.width, state.srcCanvas.height, base.width, base.height, -state.rotTotal);
      state.rotTotal = ((state.rotTotal + deg) % 360 + 360) % 360;
      const rad = state.rotTotal * Math.PI / 180;
      const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
      const nw = Math.round(base.width * cos + base.height * sin);
      const nh = Math.round(base.width * sin + base.height * cos);
      const c = document.createElement('canvas'); c.width = nw; c.height = nh;
      const x = c.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, nw, nh);
      x.translate(nw / 2, nh / 2); x.rotate(rad);
      x.drawImage(base, -base.width / 2, -base.height / 2);
      const moved = transformCorners(cornersInBase, base.width, base.height, nw, nh, state.rotTotal)
        .map(p => ({ x: Math.min(Math.max(p.x, 0), nw), y: Math.min(Math.max(p.y, 0), nh) }));
      const ordered = orderPoints(moved);
      setSourceFromCanvas(c, state.origBytes, 'Foto diputar', {
        skipAuto: true, keepBase: true,
        corners: isValidQuad(ordered, nw, nh) ? ordered : null
      });
      els.cropStatus.textContent = 'Foto telah diputar. Titik sudut mengikuti posisi halaman dan tetap dapat Anda geser.';
      toast('Foto telah diputar ' + deg + ' derajat.');
    }
    els.btnRotateLeft.addEventListener('click', () => rotateSource(-90));
    els.btnRotateRight.addEventListener('click', () => rotateSource(90));
    els.btnRotateFineLeft.addEventListener('click', () => rotateSource(-5));
    els.btnRotateFineRight.addEventListener('click', () => rotateSource(5));

    // Keyboard: panah menggeser sudut atau sisi, Shift = 1 px, tanpa Shift = 10 px.
    let kbWarpTimer = null;
    function keyboardMoved() {
      markManualCorners();
      clearTimeout(kbWarpTimer);
      kbWarpTimer = setTimeout(maybeRefreshWarp, 400);
    }
    document.querySelectorAll('.handle').forEach((hd) => {
      hd.addEventListener('keydown', (e) => {
        const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (!map[e.key] || !state.corners) return;
        e.preventDefault();
        const step = e.shiftKey ? 1 : 10;
        const idx = Number(hd.dataset.i);
        const cur = state.corners[idx];
        if (tryMoveCorner(idx, clampToPhoto({
          x: cur.x + map[e.key][0] * step, y: cur.y + map[e.key][1] * step
        }))) keyboardMoved();
      });
    });
    document.querySelectorAll('.edge-handle').forEach((hd) => {
      hd.addEventListener('keydown', (e) => {
        const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (!map[e.key] || !state.corners) return;
        e.preventDefault();
        const step = e.shiftKey ? 1 : 10;
        const pair = edgePairs[Number(hd.dataset.edge)];
        const d = clampDelta(state.corners, map[e.key][0] * step, map[e.key][1] * step);
        const next = state.corners.map((pt, i) =>
          pair.indexOf(i) >= 0 ? { x: pt.x + d.dx, y: pt.y + d.dy } : { x: pt.x, y: pt.y });
        if (trySetCorners(next)) keyboardMoved();
      });
    });

    /* ================= OPENCV AUTO-CROP ================= */
    let cvReady = false;
    if (els.opencvScript) {
      els.opencvScript.addEventListener('error', () => {
        clearInterval(cvPoll);
        els.cvStatus.textContent = 'OpenCV.js tidak berhasil dimuat. Pemotongan manual dengan empat titik penanda tetap dapat digunakan.';
      });
    }
    const cvPoll = setInterval(() => {
      if (typeof cv !== 'undefined' && cv && typeof cv.Mat === 'function') {
        cvReady = true;
        els.cvStatus.textContent = 'OpenCV.js siap digunakan. Deteksi tepi Canny dan kontur terbesar telah aktif.';
        clearInterval(cvPoll);
      }
    }, 600);
    setTimeout(() => {
      if (!cvReady) {
        clearInterval(cvPoll);
        els.cvStatus.textContent = 'OpenCV.js tidak berhasil dimuat. Pemotongan manual dengan empat titik penanda tetap dapat digunakan.';
      }
    }, 25000);

    els.btnAutoCrop.addEventListener('click', () => applyAutoCrop(false));

    /* ================= WARP PERSPEKTIF + PREPROCESSING ================= */
    function solveLinear(A, b) {
      const n = b.length;
      const M = A.map((row, i) => row.concat(b[i]));
      for (let col = 0, row = 0; col < n && row < n; col++, row++) {
        let sel = row;
        for (let i = row; i < n; i++) if (Math.abs(M[i][col]) > Math.abs(M[sel][col])) sel = i;
        const tmp = M[sel]; M[sel] = M[row]; M[row] = tmp;
        const piv = M[row][col] || 1e-12;
        for (let j = col; j <= n; j++) M[row][j] /= piv;
        for (let i = 0; i < n; i++) {
          if (i !== row && M[i][col]) {
            const f = M[i][col];
            for (let j = col; j <= n; j++) M[i][j] -= f * M[row][j];
          }
        }
      }
      return M.map(r => r[n]);
    }
    function homography(src, dst) {
      const A = [], b = [];
      for (let i = 0; i < 4; i++) {
        const x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
        A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
        A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
      }
      const h = solveLinear(A, b); h.push(1); return h;
    }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

    function warpPerspectiveCv(srcCanvas, corners, W, H) {
      // Jalur cepat dan tajam lewat OpenCV; null kalau gagal agar fallback JS dipakai.
      if (!cvReady) return null;
      const mats = [];
      try {
        const src = cv.imread(srcCanvas); mats.push(src);
        const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [corners[0].x, corners[0].y, corners[1].x, corners[1].y, corners[2].x, corners[2].y, corners[3].x, corners[3].y]); mats.push(srcPts);
        // Sudut tujuan pada pusat piksel tepi (W-1, H-1), bukan di luar
        // kanvas, agar tepi halaman tidak terpotong atau berbingkai putih.
        const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W - 1, 0, W - 1, H - 1, 0, H - 1]); mats.push(dstPts);
        const M = cv.getPerspectiveTransform(srcPts, dstPts); mats.push(M);
        const dst = new cv.Mat(); mats.push(dst);
        const downscale = Math.max(W, H) / Math.max(dist(corners[0], corners[1]), dist(corners[0], corners[3]), 1);
        const interp = downscale < 0.75 ? cv.INTER_AREA : cv.INTER_LINEAR;
        cv.warpPerspective(src, dst, M, new cv.Size(W, H), interp, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
        const out = document.createElement('canvas'); out.width = W; out.height = H;
        cv.imshow(out, dst);
        return out;
      } catch (e) { return null; }
      finally { for (const m of mats) { try { m.delete(); } catch (e2) {} } }
    }
    // Warp perspektif murni JS ke ukuran tertentu, interpolasi bilinear
    // dengan koordinat sumber dijepit ke tepi foto: tidak ada baji hitam
    // di tepi hasil seperti versi lama.
    function warpJsTo(srcCanvas, corners, W, H) {
      const dst = [{ x: 0, y: 0 }, { x: W - 1, y: 0 }, { x: W - 1, y: H - 1 }, { x: 0, y: H - 1 }];
      const Hm = homography(dst, corners); // petakan piksel keluaran -> sumber
      const sw = srcCanvas.width, sh = srcCanvas.height;
      const sdata = srcCanvas.getContext('2d').getImageData(0, 0, sw, sh);
      const out = document.createElement('canvas'); out.width = W; out.height = H;
      const octx = out.getContext('2d');
      const odata = octx.createImageData(W, H);
      const sd = sdata.data, od = odata.data;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const w = Hm[6] * x + Hm[7] * y + Hm[8];
          let sx = (Hm[0] * x + Hm[1] * y + Hm[2]) / w;
          let sy = (Hm[3] * x + Hm[4] * y + Hm[5]) / w;
          const o = (y * W + x) * 4;
          if (!isFinite(sx) || !isFinite(sy)) {
            od[o] = 255; od[o + 1] = 255; od[o + 2] = 255; od[o + 3] = 255;
            continue;
          }
          sx = Math.min(Math.max(sx, 0), sw - 1);
          sy = Math.min(Math.max(sy, 0), sh - 1);
          const x0 = Math.floor(sx), y0 = Math.floor(sy);
          const x1 = Math.min(x0 + 1, sw - 1), y1 = Math.min(y0 + 1, sh - 1);
          const fx = sx - x0, fy = sy - y0;
          const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4;
          const i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
          for (let ch = 0; ch < 3; ch++) {
            const top = sd[i00 + ch] * (1 - fx) + sd[i10 + ch] * fx;
            const bot = sd[i01 + ch] * (1 - fx) + sd[i11 + ch] * fx;
            od[o + ch] = top * (1 - fy) + bot * fy;
          }
          od[o + 3] = 255;
        }
      }
      octx.putImageData(odata, 0, 0);
      return out;
    }
    function warpPerspective(srcCanvas, corners) {
      // Quad tidak layak tidak pernah di-warp apa adanya: pakai bingkai
      // penuh agar halaman tetap utuh dan dapat diproses ulang.
      let use = corners;
      if (!isValidQuad(use, srcCanvas.width, srcCanvas.height)) {
        use = [
          { x: 0, y: 0 }, { x: srcCanvas.width, y: 0 },
          { x: srcCanvas.width, y: srcCanvas.height }, { x: 0, y: srcCanvas.height }
        ];
      }
      const size = warpOutputSize(use);
      const cvOut = warpPerspectiveCv(srcCanvas, use, size.w, size.h);
      if (cvOut) return cvOut;
      return warpJsTo(srcCanvas, use, size.w, size.h);
    }

    // Latar dinormalisasi dari blur kotak (integral image) agar bayangan tidak
    // membuat satu sisi halaman gelap; dipakai OCR dan ambang adaptif.
    function grayNormalized(src) {
      const w = src.width, h = src.height;
      const ctx = src.getContext('2d');
      const img = ctx.getImageData(0, 0, w, h), d = img.data;
      const n = w * h;
      const gray = new Float32Array(n);
      for (let i = 0; i < n; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      const r = Math.max(8, Math.round(Math.min(w, h) / 12));
      const iw = w + 1;
      const integ = new Float64Array(iw * (h + 1));
      for (let y = 0; y < h; y++) {
        let row = 0;
        for (let x = 0; x < w; x++) { row += gray[y * w + x]; integ[(y + 1) * iw + x + 1] = integ[y * iw + x + 1] + row; }
      }
      const box = (x0, y0, x1, y1) => {
        x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1);
        const a = integ[y0 * iw + x0], b = integ[y0 * iw + x1], c = integ[y1 * iw + x0], e = integ[y1 * iw + x1];
        return (e - b - c + a) / Math.max(1, (x1 - x0) * (y1 - y0));
      };
      const out = new Float32Array(n);
      let lo = 255, hi = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const bg = box(x - r, y - r, x + r, y + r) || 1;
          let v = gray[i] / bg * 200;
          out[i] = v;
          if (v < lo) lo = v; if (v > hi) hi = v;
        }
      }
      // Rentangkan kontras ke 0-255.
      const range = Math.max(1, hi - lo);
      for (let i = 0; i < n; i++) out[i] = Math.min(255, Math.max(0, (out[i] - lo) / range * 255));
      return { gray: out, w, h };
    }
    function unsharp(gray, w, h) {
      const r = 2, out = new Float32Array(gray.length);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let sum = 0, cnt = 0;
          for (let dy = -r; dy <= r; dy += r) for (let dx = -r; dx <= r; dx += r) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && xx < w && yy >= 0 && yy < h) { sum += gray[yy * w + xx]; cnt++; }
          }
          const blur = sum / Math.max(1, cnt);
          out[y * w + x] = Math.min(255, Math.max(0, gray[y * w + x] + 0.7 * (gray[y * w + x] - blur)));
        }
      }
      return out;
    }
    // Varian grayscale yang diperkuat untuk OCR: normalisasi latar, rentang
    // kontras, unsharp mask, dan upscale bila hasil warp masih kecil.
    function makeOcrGray(src, targetW) {
      const norm = grayNormalized(src);
      const sharp = unsharp(norm.gray, norm.w, norm.h);
      targetW = targetW || 2400;
      const scale = norm.w < targetW ? targetW / norm.w : 1;
      const out = document.createElement('canvas');
      out.width = Math.round(norm.w * scale); out.height = Math.round(norm.h * scale);
      const ctx = out.getContext('2d');
      const img = ctx.createImageData(out.width, out.height);
      // Gambar lewat canvas kecil dulu, lalu upscale dengan drawImage.
      const tmp = document.createElement('canvas'); tmp.width = norm.w; tmp.height = norm.h;
      const tctx = tmp.getContext('2d');
      const timg = tctx.createImageData(norm.w, norm.h);
      for (let i = 0; i < norm.w * norm.h; i++) {
        const v = sharp[i];
        timg.data[i * 4] = v; timg.data[i * 4 + 1] = v; timg.data[i * 4 + 2] = v; timg.data[i * 4 + 3] = 255;
      }
      tctx.putImageData(timg, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tmp, 0, 0, out.width, out.height);
      return out;
    }
    // Putar canvas dengan latar putih, dipakai untuk koreksi kemiringan.
    function rotateCanvas(src, angleDeg) {
      if (!angleDeg) return src;
      const rad = angleDeg * Math.PI / 180;
      const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
      const out = document.createElement('canvas');
      out.width = Math.round(src.width * cos + src.height * sin);
      out.height = Math.round(src.width * sin + src.height * cos);
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, out.width, out.height);
      ctx.translate(out.width / 2, out.height / 2);
      ctx.rotate(rad);
      ctx.drawImage(src, -src.width / 2, -src.height / 2);
      return out;
    }
    // Perkirakan kemiringan teks dari garis hampir horizontal (Hough).
    // Mengembalikan sudut derajat, 0 bila tidak ada garis yang cukup jelas.
    function estimateSkewAngle(src) {
      if (!cvReady) return 0;
      const mats = [];
      try {
        const m = cv.imread(src); mats.push(m);
        const gray = new cv.Mat(); mats.push(gray);
        cv.cvtColor(m, gray, cv.COLOR_RGBA2GRAY);
        const edges = new cv.Mat(); mats.push(edges);
        cv.Canny(gray, edges, 50, 150);
        const lines = new cv.Mat(); mats.push(lines);
        cv.HoughLinesP(edges, lines, 1, Math.PI / 180, 80, Math.max(40, Math.round(src.width * 0.08)), 10);
        const angles = [];
        for (let i = 0; i < lines.rows; i++) {
          const x1 = lines.data32S[i * 4], y1 = lines.data32S[i * 4 + 1];
          const x2 = lines.data32S[i * 4 + 2], y2 = lines.data32S[i * 4 + 3];
          const len = Math.hypot(x2 - x1, y2 - y1);
          if (len < Math.max(40, src.width * 0.08)) continue;
          let a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
          if (a > 90) a -= 180;
          if (a < -90) a += 180;
          if (Math.abs(a) > 20) continue;
          angles.push(a);
        }
        if (!angles.length) return 0;
        angles.sort((a, b) => a - b);
        const med = angles[Math.floor(angles.length / 2)];
        if (Math.abs(med) < 0.3 || Math.abs(med) > 10) return 0;
        return -med;
      } catch (e) { return 0; }
      finally { for (const mm of mats) { try { mm.delete(); } catch (e2) {} } }
    }
    // Koreksi kemiringan halaman. Tanpa OpenCV, gambar dikembalikan apa adanya.
    function deskewCanvas(src) {
      try {
        const angle = estimateSkewAngle(src);
        if (!angle) return src;
        return rotateCanvas(src, angle);
      } catch (e) { return src; }
    }
    // Denoise ringan. Dengan OpenCV pakai fastNlMeansDenoising pada
    // grayscale; tanpa OpenCV pakai median 3x3 di JS pada gambar yang
    // diperkecil dulu bila pikselnya terlalu banyak.
    function denoiseCanvas(src) {
      if (cvReady) {
        const mats = [];
        try {
          const m = cv.imread(src); mats.push(m);
          const gray = new cv.Mat(); mats.push(gray);
          cv.cvtColor(m, gray, cv.COLOR_RGBA2GRAY);
          const den = new cv.Mat(); mats.push(den);
          cv.fastNlMeansDenoising(gray, den, 10, 7, 21);
          const rgba = new cv.Mat(); mats.push(rgba);
          cv.cvtColor(den, rgba, cv.COLOR_GRAY2RGBA);
          const out = document.createElement('canvas');
          out.width = src.width; out.height = src.height;
          cv.imshow(out, rgba);
          return out;
        } catch (e) { /* jatuh ke median JS di bawah */ }
        finally { for (const mm of mats) { try { mm.delete(); } catch (e2) {} } }
      }
      let work = src;
      if (src.width * src.height > 3000000) {
        const s = Math.sqrt(3000000 / (src.width * src.height));
        work = upscaleCanvas(src, s);
      }
      const w = work.width, h = work.height;
      const ctx = work.getContext('2d');
      const img = ctx.getImageData(0, 0, w, h), d = img.data;
      const gray = new Uint8ClampedArray(w * h);
      for (let i = 0; i < w * h; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const octx = out.getContext('2d');
      const oimg = octx.createImageData(w, h), od = oimg.data;
      const win = new Array(9);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = Math.min(h - 1, Math.max(0, y + dy));
            for (let dx = -1; dx <= 1; dx++) {
              const xx = Math.min(w - 1, Math.max(0, x + dx));
              win[n++] = gray[yy * w + xx];
            }
          }
          win.sort((a, b) => a - b);
          const v = win[4], o = (y * w + x) * 4;
          od[o] = v; od[o + 1] = v; od[o + 2] = v; od[o + 3] = 255;
        }
      }
      octx.putImageData(oimg, 0, 0);
      return out;
    }
    // Ambang Otsu global dari histogram grayscale canvas.
    function makeOtsuCanvas(grayCanvas) {
      const w = grayCanvas.width, h = grayCanvas.height;
      const ctx = grayCanvas.getContext('2d');
      const d = ctx.getImageData(0, 0, w, h).data;
      const hist = new Array(256).fill(0);
      for (let i = 0; i < w * h; i++) hist[d[i * 4]]++;
      const total = w * h;
      let sum = 0;
      for (let t = 0; t < 256; t++) sum += t * hist[t];
      let sumB = 0, wB = 0, bestVar = 0, thr = 127;
      for (let t = 0; t < 256; t++) {
        wB += hist[t]; if (!wB) continue;
        const wF = total - wB; if (!wF) break;
        sumB += t * hist[t];
        const mB = sumB / wB, mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > bestVar) { bestVar = between; thr = t; }
      }
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const octx = out.getContext('2d');
      const oimg = octx.createImageData(w, h), od = oimg.data;
      for (let i = 0; i < w * h; i++) {
        const v = d[i * 4] > thr ? 255 : 0;
        od[i * 4] = v; od[i * 4 + 1] = v; od[i * 4 + 2] = v; od[i * 4 + 3] = 255;
      }
      octx.putImageData(oimg, 0, 0);
      return out;
    }
    // Ambang adaptif: halaman berbayang tetap terbaca, tidak seperti Otsu global.
    function makeBw(src) {
      const w = src.width, h = src.height;
      if (cvReady) {
        const mats = [];
        try {
          const m = cv.imread(src); mats.push(m);
          const gray = new cv.Mat(); mats.push(gray);
          cv.cvtColor(m, gray, cv.COLOR_RGBA2GRAY);
          const bw = new cv.Mat(); mats.push(bw);
          cv.adaptiveThreshold(gray, bw, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 51, 12);
          const out = document.createElement('canvas'); out.width = w; out.height = h;
          cv.imshow(out, bw);
          return out;
        } catch (e) { /* jatuh ke ambang lokal JS di bawah */ }
        finally { for (const mm of mats) { try { mm.delete(); } catch (e2) {} } }
      }
      const norm = grayNormalized(src);
      const g = norm.gray;
      const r = Math.max(10, Math.round(Math.min(w, h) / 25));
      const iw = w + 1;
      const integ = new Float64Array(iw * (h + 1));
      for (let y = 0; y < h; y++) {
        let row = 0;
        for (let x = 0; x < w; x++) { row += g[y * w + x]; integ[(y + 1) * iw + x + 1] = integ[y * iw + x + 1] + row; }
      }
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      const img = ctx.createImageData(w, h), d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r), y1 = Math.min(h, y + r);
          const mean = (integ[y1 * iw + x1] - integ[y0 * iw + x1] - integ[y1 * iw + x0] + integ[y0 * iw + x0]) / Math.max(1, (x1 - x0) * (y1 - y0));
          const v = g[i] > mean - 12 ? 255 : 0;
          d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return out;
    }

    function applyBrightContrast(src) {
      if (!src || (state.bright === 0 && state.contrast === 0)) return src;
      const w = src.width, h = src.height;
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      ctx.drawImage(src, 0, 0);
      const img = ctx.getImageData(0, 0, w, h), d = img.data;
      const c = state.contrast;
      const cf = (259 * (c + 255)) / (255 * (259 - c));
      const bAdd = state.bright * 1.5;
      for (let i = 0; i < d.length; i += 4) {
        for (let ch = 0; ch < 3; ch++) {
          d[i + ch] = Math.min(255, Math.max(0, cf * (d[i + ch] - 128) + 128 + bAdd));
        }
      }
      ctx.putImageData(img, 0, 0);
      return out;
    }
    function refreshWarpAdj() {
      if (!state.warpColor) return;
      state.warpAdj = applyBrightContrast(state.warpColor);
      state.warpBw = makeBw(state.warpAdj);
      renderWarpPreview();
      refreshOutputs();
    }
    function renderWarpPreview() {
      const src = state.viewMode === 'bw' ? state.warpBw : (state.warpAdj || state.warpColor);
      if (!src) return;
      els.warpCanvas.width = src.width; els.warpCanvas.height = src.height;
      els.warpCanvas.getContext('2d').drawImage(src, 0, 0);
    }
    function setViewMode(mode) {
      state.viewMode = mode;
      els.modeColor.setAttribute('aria-pressed', mode === 'color' ? 'true' : 'false');
      els.modeBw.setAttribute('aria-pressed', mode === 'bw' ? 'true' : 'false');
      renderWarpPreview();
    }
    els.modeColor.addEventListener('click', () => setViewMode('color'));
    els.modeBw.addEventListener('click', () => setViewMode('bw'));

    function doWarp(scroll) {
      if (!state.corners) { toast('Silakan ambil atau unggah foto terlebih dahulu.'); return; }
      if (!isValidQuad(state.corners, state.srcCanvas.width, state.srcCanvas.height)) {
        toast('Posisi titik sudut belum membentuk halaman yang wajar. Silakan atur ulang ke bingkai penuh, kemudian geser titik ke sudut halaman.');
        return;
      }
      els.btnWarp.disabled = true;
      els.btnWarp.textContent = 'Meluruskan halaman…';
      setTimeout(() => {
        try {
          state.warpColor = warpPerspective(state.srcCanvas, state.corners);
          state.warpAdj = applyBrightContrast(state.warpColor);
          state.warpBw = makeBw(state.warpAdj);
          els.warpStage.hidden = false;
          renderWarpPreview();
          els.cardProcess.classList.add('done');
          els.statusProcess.textContent = 'Telah diluruskan · ' + state.warpColor.width + '×' + state.warpColor.height + ' px';
          els.btnOcr.disabled = false;
          if (els.btnOcrAccurate) els.btnOcrAccurate.disabled = false;
          if (els.btnOcrMax) els.btnOcrMax.disabled = false;
          if (els.btnOcrLine) els.btnOcrLine.disabled = false;
          if (els.btnSavePage) els.btnSavePage.disabled = state.editingPage != null;
          els.statusOcr.textContent = 'Siap untuk OCR';
          if (scroll) els.warpStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
          refreshOutputs();
        } catch (e) {
          toast('Pelurusan belum berhasil. Silakan atur kembali titik sudut halaman.');
        }
        els.btnWarp.disabled = false;
        els.btnWarp.textContent = 'Terapkan Pemotongan dan Pelurusan';
        updateProgress();
      }, 30);
    }
    els.btnWarp.addEventListener('click', () => doWarp(true));
    let bcTimer = null;
    function onBcChange() {
      if (els.brightRange) { state.bright = Number(els.brightRange.value) || 0; els.brightOut.textContent = String(state.bright); }
      if (els.contrastRange) { state.contrast = Number(els.contrastRange.value) || 0; els.contrastOut.textContent = String(state.contrast); }
      clearTimeout(bcTimer);
      bcTimer = setTimeout(refreshWarpAdj, 150);
    }
    if (els.brightRange) els.brightRange.addEventListener('input', onBcChange);
    if (els.contrastRange) els.contrastRange.addEventListener('input', onBcChange);

    /* ================= DAFTAR HALAMAN (BANYAK HALAMAN) ================= */
    // Setiap halaman menyimpan dua JPEG kecil di memori tab: hasil
    // pelurusan untuk OCR dan PDF, serta foto asli sebelum dipotong
    // beserta koordinat sudutnya, supaya halaman dapat diluruskan ulang
    // satu per satu kapan pun. Tidak pernah ke localStorage dan tidak
    // diunggah ke mana pun. Batas 100 halaman supaya memori HP tidak
    // habis di tengah pindai.
    const MAX_PAGES = 100;
    function cloneCorners(corners) {
      return corners ? corners.map((pt) => ({ x: pt.x, y: pt.y })) : null;
    }
    // Kecilkan canvas menjadi JPEG dataURL. mode 'width' membatasi lebar,
    // mode 'longest' membatasi sisi terpanjang. Mengembalikan skala yang
    // dipakai agar koordinat sudut dapat diskalakan mengikuti gambar.
    function canvasToStoredJpeg(canvas, cap, quality, mode) {
      const base = mode === 'longest' ? Math.max(canvas.width, canvas.height) : canvas.width;
      const s = Math.min(1, cap / Math.max(1, base));
      const w = Math.max(1, Math.round(canvas.width * s));
      const h = Math.max(1, Math.round(canvas.height * s));
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      out.getContext('2d').drawImage(canvas, 0, 0, w, h);
      const dataUrl = out.toDataURL('image/jpeg', quality);
      out.width = 0; out.height = 0;
      return { dataUrl, w, h, scale: s };
    }
    // Bangun objek halaman dari hasil pelurusan, foto asli, dan sudutnya.
    // Hasil pelurusan maks lebar 1600px, foto asli maks sisi terpanjang
    // 2000px, keduanya JPEG kualitas 0,8: cukup tajam untuk diluruskan
    // ulang dan dibaca OCR, tetapi tetap ringan untuk 100 halaman.
    function buildPageRecord(warpedCanvas, srcCanvas, corners) {
      const warped = canvasToStoredJpeg(warpedCanvas, 1600, 0.8, 'width');
      const src = srcCanvas ? canvasToStoredJpeg(srcCanvas, 2000, 0.8, 'longest') : null;
      return {
        dataUrl: warped.dataUrl, w: warped.w, h: warped.h,
        srcDataUrl: src ? src.dataUrl : warped.dataUrl,
        srcW: src ? src.w : warped.w,
        srcH: src ? src.h : warped.h,
        corners: corners && src
          ? corners.map((pt) => ({ x: pt.x * src.scale, y: pt.y * src.scale }))
          : null,
        ocrText: null
      };
    }
    function pagesHaveOcrText() {
      return state.pages.some((pg) => pg.ocrText != null);
    }
    // Petunjuk dan label tombol PDF selalu menyebut jenis PDF yang akan
    // dibuat: teks terpisah per halaman, gambar per halaman, atau teks
    // satu halaman.
    function updatePdfHint() {
      const n = state.pages.length;
      if (els.btnDlPdf) {
        els.btnDlPdf.textContent = n ? 'Unduh PDF (' + n + ' halaman)' : 'Unduh PDF';
      }
      if (!els.pdfHint) return;
      if (n && pagesHaveOcrText()) {
        els.pdfHint.textContent = 'PDF berisi teks ' + n + ' halaman, satu halaman PDF untuk setiap halaman buku yang dipindai, dengan judul Halaman 1 sampai Halaman ' + n + ' dan penanda nama pemindai. Paragraf satu halaman buku tidak mengalir ke halaman berikutnya.';
      } else if (n) {
        els.pdfHint.textContent = 'PDF berisi gambar ' + n + ' halaman, satu gambar untuk setiap halaman PDF, dengan penanda nama pemindai. Jalankan OCR Semua Halaman pada Tahap 3 apabila Anda menginginkan PDF teks yang terpisah per halaman buku.';
      } else {
        els.pdfHint.textContent = 'PDF berisi teks hasil OCR dengan penanda nama pemindai.';
      }
    }
    // Susun ulang kolom teks gabungan dari teks OCR per halaman yang
    // tersimpan. Halaman yang belum dibaca, atau yang baru diluruskan
    // ulang, diberi catatan jujur, bukan teks lama yang sudah tidak cocok.
    function rebuildCombinedOcrText() {
      if (!state.pages.length) return;
      if (!pagesHaveOcrText()) {
        els.ocrText.value = '';
      } else {
        els.ocrText.value = state.pages.map((pg, i) =>
          '--- Halaman ' + (i + 1) + ' ---\n' +
          (pg.ocrText == null
            ? '(Halaman ini belum dibaca. Silakan jalankan OCR Semua Halaman.)'
            : (pg.ocrText || '(Halaman ini tidak berhasil dibaca)'))
        ).join('\n\n');
      }
      els.ocrText.scrollTop = 0;
      updateTextStats();
      refreshOutputs();
      updatePdfHint();
    }
    // Apabila pengguna menyunting kolom teks gabungan, suntingan itu
    // dikembalikan ke teks per halaman sebelum PDF dibuat atau sebelum
    // teks gabungan disusun ulang, selama pemisah halamannya utuh.
    function syncPerPageTextFromTextarea() {
      const n = state.pages.length;
      if (!n) return false;
      const parts = els.ocrText.value.split(/^--- Halaman (\d+) ---\s*$/m);
      // parts: [sebelum, nomor, isi, nomor, isi, ...]
      if (parts.length !== n * 2 + 1) return false;
      const texts = [];
      for (let i = 0; i < n; i++) {
        if (Number(parts[i * 2 + 1]) !== i + 1) return false;
        let body = (parts[i * 2 + 2] || '').trim();
        if (body === '(Halaman ini tidak berhasil dibaca)') body = '';
        else if (body.indexOf('(Halaman ini belum dibaca') === 0) body = null;
        texts.push(body);
      }
      texts.forEach((t, i) => { state.pages[i].ocrText = t; });
      return true;
    }
    function renderPageList() {
      const n = state.pages.length;
      if (els.pageCount) els.pageCount.textContent = n + ' halaman';
      if (els.pageListEmpty) els.pageListEmpty.hidden = n > 0;
      if (els.btnClearPages) els.btnClearPages.disabled = n === 0 || state.multiBusy || state.ocrRunning;
      if (els.btnMultiUpload) els.btnMultiUpload.disabled = state.multiBusy;
      if (els.btnCameraBatch) els.btnCameraBatch.disabled = state.multiBusy;
      if (els.cameraBatchCount) els.cameraBatchCount.textContent = n + ' halaman tersimpan';
      if (els.btnOcrAllPages) {
        els.btnOcrAllPages.textContent = 'OCR Semua Halaman (' + n + ' halaman)';
        els.btnOcrAllPages.disabled = n === 0 || state.ocrRunning;
      }
      if (els.pageList) {
        els.pageList.innerHTML = '';
        state.pages.forEach((pg, i) => {
          const item = document.createElement('div');
          item.className = 'page-item';
          // Gambar halaman adalah tombol: ketuk untuk meluruskan ulang
          // halaman ini saja pada Tahap 2.
          const thumbBtn = document.createElement('button');
          thumbBtn.type = 'button';
          thumbBtn.className = 'page-thumb-btn';
          thumbBtn.disabled = state.multiBusy || state.ocrRunning;
          thumbBtn.setAttribute('aria-label', 'Luruskan ulang halaman ' + (i + 1));
          const img = document.createElement('img');
          img.src = pg.dataUrl;
          img.alt = 'Halaman ' + (i + 1);
          const num = document.createElement('span');
          num.className = 'page-num';
          num.textContent = 'Halaman ' + (i + 1);
          const editLabel = document.createElement('span');
          editLabel.className = 'page-edit-label';
          editLabel.textContent = 'Ketuk untuk meluruskan';
          thumbBtn.appendChild(img); thumbBtn.appendChild(num); thumbBtn.appendChild(editLabel);
          thumbBtn.addEventListener('click', () => openPageEditor(i));
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'page-del';
          del.textContent = 'Hapus';
          del.disabled = state.multiBusy || state.ocrRunning;
          del.setAttribute('aria-label', 'Hapus halaman ' + (i + 1));
          del.addEventListener('click', () => {
            const hadText = pagesHaveOcrText();
            syncPerPageTextFromTextarea();
            state.pages.splice(i, 1);
            if (state.editingPage != null) {
              if (i === state.editingPage) exitEditMode();
              else if (i < state.editingPage) { state.editingPage--; updateEditBanner(); }
            }
            renderPageList();
            if (hadText) rebuildCombinedOcrText();
            else { refreshOutputs(); updatePdfHint(); }
            toast('Halaman ' + (i + 1) + ' telah dihapus dari daftar.');
          });
          item.appendChild(thumbBtn); item.appendChild(del);
          els.pageList.appendChild(item);
        });
      }
      if (n > 0) {
        els.cardCapture.classList.add('done');
        if (els.btnDlPdf) els.btnDlPdf.disabled = false;
      }
      updatePdfHint();
      updateProgress();
    }
    // Simpan satu halaman beserta foto asli dan sudutnya, supaya hasil
    // pelurusan otomatisnya tidak terkunci dan dapat diperbaiki manual.
    function addPageFromCanvas(warpedCanvas, srcCanvas, corners) {
      if (state.pages.length >= MAX_PAGES) return false;
      state.pages.push(buildPageRecord(warpedCanvas, srcCanvas, corners));
      renderPageList();
      return true;
    }
    /* Meluruskan ulang satu halaman dari Daftar Halaman. Foto asli dan
       sudut tersimpan dimuat ke editor Tahap 2 yang sama, diberi label
       halaman yang sedang diedit, lalu disimpan kembali ke posisi yang
       sama atau dibatalkan tanpa mengubah halaman tersebut. */
    function updateEditBanner() {
      const i = state.editingPage;
      if (els.editPageBanner) els.editPageBanner.hidden = i == null;
      if (i != null) {
        if (els.editPageLabel) els.editPageLabel.textContent = 'Mengedit Halaman ' + (i + 1);
        if (els.btnSaveEditedPage) els.btnSaveEditedPage.textContent = 'Simpan Halaman ' + (i + 1);
      }
    }
    function exitEditMode() {
      state.editingPage = null;
      updateEditBanner();
    }
    async function openPageEditor(index) {
      const pg = state.pages[index];
      if (!pg) return;
      if (state.ocrRunning) { toast('OCR Semua Halaman sedang berjalan. Mohon tunggu hingga proses selesai sebelum meluruskan ulang halaman.'); return; }
      if (state.multiBusy) { toast('Foto sedang diproses. Mohon tunggu hingga selesai sebelum meluruskan ulang halaman.'); return; }
      let canvas = null;
      try {
        canvas = await canvasFromDataUrl(pg.srcDataUrl || pg.dataUrl);
      } catch (e) {
        toast('Foto asli halaman ' + (index + 1) + ' tidak berhasil dimuat. Halaman tersebut tidak berubah.');
        return;
      }
      state.editingPage = index;
      const corners = pg.corners && isValidQuad(pg.corners, canvas.width, canvas.height)
        ? cloneCorners(pg.corners) : null;
      setSourceFromCanvas(canvas, Math.round((pg.srcDataUrl || '').length * 3 / 4),
        'Mengedit Halaman ' + (index + 1), { skipAuto: true, corners });
      if (!corners) resetCorners();
      state.cornersManual = true;
      if (els.btnSavePage) els.btnSavePage.disabled = true;
      updateEditBanner();
      els.statusProcess.textContent = 'Mengedit Halaman ' + (index + 1);
      els.cropStatus.textContent = 'Anda sedang meluruskan ulang Halaman ' + (index + 1) + '. Geser titik penanda ke sudut halaman, kemudian pilih Simpan Halaman ' + (index + 1) + '.';
      scrollToCard(els.cardProcess);
      toast('Halaman ' + (index + 1) + ' dibuka untuk diluruskan ulang. Halaman lain tidak berubah.');
    }
    function saveEditedPage() {
      const index = state.editingPage;
      if (index == null || !state.pages[index]) { exitEditMode(); return; }
      if (!state.corners || !isValidQuad(state.corners, state.srcCanvas.width, state.srcCanvas.height)) {
        toast('Posisi titik sudut belum membentuk halaman yang wajar. Silakan atur ulang ke bingkai penuh, kemudian geser titik ke sudut halaman.');
        return;
      }
      syncPerPageTextFromTextarea();
      const warped = applyBrightContrast(warpPerspective(state.srcCanvas, state.corners));
      const record = buildPageRecord(warped, state.srcCanvas, state.corners);
      record.ocrText = null; // gambar berubah, teks lama tidak lagi cocok
      state.pages[index] = record;
      exitEditMode();
      renderPageList();
      rebuildCombinedOcrText();
      resetForNextPhoto();
      scrollToCard(els.cardCapture);
      toast('Halaman ' + (index + 1) + ' telah diluruskan ulang dan disimpan. Teks OCR halaman tersebut dihapus dan perlu dibaca ulang melalui OCR Semua Halaman.');
    }
    function cancelEditPage() {
      const index = state.editingPage;
      exitEditMode();
      resetForNextPhoto();
      renderPageList();
      scrollToCard(els.cardCapture);
      if (index != null) toast('Penyuntingan Halaman ' + (index + 1) + ' dibatalkan. Halaman tersebut tidak berubah.');
    }
    if (els.btnSaveEditedPage) els.btnSaveEditedPage.addEventListener('click', saveEditedPage);
    if (els.btnCancelEditPage) els.btnCancelEditPage.addEventListener('click', cancelEditPage);
    // Baca satu berkas foto menjadi canvas, orientasi EXIF dihormati,
    // sisi terpanjang dibatasi 3000px seperti unggahan satu foto.
    async function canvasFromFile(file) {
      const cap = 3000;
      try {
        if (typeof createImageBitmap === 'function') {
          const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
          const s = Math.min(1, cap / Math.max(bmp.width, bmp.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(bmp.width * s));
          c.height = Math.max(1, Math.round(bmp.height * s));
          c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
          if (bmp.close) bmp.close();
          return c;
        }
      } catch (e) { /* jatuh ke jalur Image di bawah */ }
      return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const s = Math.min(1, cap / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * s));
          c.height = Math.max(1, Math.round(img.naturalHeight * s));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          resolve(c);
        };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      });
    }
    // Proses banyak foto satu per satu: deteksi sudut, luruskan, simpan.
    // Satu per satu supaya memori tidak meledak di HP.
    async function processMultiFiles(files) {
      if (state.multiBusy || !files.length) return;
      state.multiBusy = true;
      renderPageList();
      if (els.multiProgress) els.multiProgress.hidden = false;
      let added = 0, failed = 0, skippedCap = 0;
      const total = files.length;
      for (let i = 0; i < total; i++) {
        if (state.pages.length >= MAX_PAGES) { skippedCap = total - i; break; }
        if (els.multiProgress) els.multiProgress.textContent = 'Memproses foto ' + (i + 1) + '/' + total + '…';
        await tick();
        let canvas = null, warped = null;
        try {
          canvas = await canvasFromFile(files[i]);
          if (!canvas) { failed++; continue; }
          let corners = null;
          try { corners = detectCorners(canvas); } catch (e) { corners = null; }
          if (!corners) {
            // Deteksi gagal: pakai seluruh bingkai foto sebagai halaman.
            corners = [
              { x: 0, y: 0 }, { x: canvas.width, y: 0 },
              { x: canvas.width, y: canvas.height }, { x: 0, y: canvas.height }
            ];
          }
          warped = warpPerspective(canvas, corners);
          if (addPageFromCanvas(warped, canvas, corners)) added++; else skippedCap++;
        } catch (e) {
          failed++;
        } finally {
          if (canvas) { canvas.width = 0; canvas.height = 0; }
          if (warped) { warped.width = 0; warped.height = 0; }
        }
        await tick();
      }
      state.multiBusy = false;
      renderPageList();
      let msg = added + ' halaman berhasil ditambahkan. Daftar saat ini berisi ' + state.pages.length + ' halaman.';
      if (failed) msg += ' Sebanyak ' + failed + ' foto tidak berhasil dibaca.';
      if (skippedCap) msg += ' Daftar telah mencapai batas maksimum ' + MAX_PAGES + ' halaman, sehingga ' + skippedCap + ' foto tidak ditambahkan.';
      if (els.multiProgress) els.multiProgress.textContent = msg;
      toast(msg);
      refreshOutputs();
    }
    if (els.btnMultiUpload && els.multiFileInput) {
      els.btnMultiUpload.addEventListener('click', () => els.multiFileInput.click());
      els.multiFileInput.addEventListener('change', () => {
        const files = els.multiFileInput.files ? Array.from(els.multiFileInput.files) : [];
        els.multiFileInput.value = '';
        if (files.length) processMultiFiles(files);
      });
    }
    if (els.btnClearPages) {
      els.btnClearPages.addEventListener('click', () => {
        state.pages = [];
        exitEditMode();
        renderPageList();
        refreshOutputs();
        toast('Seluruh halaman telah dihapus dari daftar.');
      });
    }
    // Jalur kamera berurutan: simpan halaman yang sudah lurus, lalu
    // kosongkan Bab 1 dan Bab 2 supaya siap foto halaman berikutnya.
    function resetForNextPhoto() {
      exitEditMode();
      state.warpColor = null; state.warpBw = null; state.warpAdj = null;
      state.origBytes = 0; state.origLabel = '-'; state.corners = null;
      state.baseCanvas = null; state.rotTotal = 0; state.srcGen++;
      els.cropStage.hidden = true;
      els.warpStage.hidden = true;
      els.btnWarp.disabled = true;
      if (els.btnSavePage) els.btnSavePage.disabled = true;
      els.btnOcr.disabled = true;
      if (els.btnOcrAccurate) els.btnOcrAccurate.disabled = true;
      if (els.btnOcrMax) els.btnOcrMax.disabled = true;
      if (els.btnOcrLine) els.btnOcrLine.disabled = true;
      els.cardProcess.classList.remove('done');
      els.statusProcess.textContent = 'Menunggu foto';
      els.statusCapture.textContent = state.pages.length + ' halaman dalam daftar';
      els.cropStatus.textContent = 'Menunggu foto.';
      refreshOutputs();
      updateProgress();
    }
    if (els.btnSavePage) {
      els.btnSavePage.addEventListener('click', () => {
        if (state.editingPage != null) { toast('Anda sedang meluruskan ulang Halaman ' + (state.editingPage + 1) + '. Silakan gunakan tombol Simpan Halaman ' + (state.editingPage + 1) + ' pada bagian atas Tahap 2.'); return; }
        if (!state.warpColor) { toast('Silakan luruskan foto terlebih dahulu sebelum menyimpan halaman.'); return; }
        if (state.pages.length >= MAX_PAGES) {
          toast('Daftar halaman telah mencapai batas maksimum ' + MAX_PAGES + ' halaman. Silakan hapus sebagian halaman atau proses daftar yang tersedia terlebih dahulu.');
          return;
        }
        addPageFromCanvas(state.warpAdj || state.warpColor, state.srcCanvas, state.corners);
        toast('Halaman ' + state.pages.length + ' berhasil disimpan. Silakan ambil foto halaman berikutnya.');
        resetForNextPhoto();
        scrollToCard(els.cardCapture);
      });
    }


    /* Kamera banyak halaman: kamera tetap terbuka setelah setiap foto
       disimpan, sehingga pengguna dapat memotret halaman berikutnya
       secara berurutan tanpa kembali ke formulir utama. */
    function updateCameraBatchCount(message) {
      const n = state.pages.length;
      if (els.cameraBatchCount) els.cameraBatchCount.textContent = n + ' halaman tersimpan';
      if (message && els.cameraBatchStatus) els.cameraBatchStatus.textContent = message;
      if (els.btnCapturePage) {
        els.btnCapturePage.disabled = !state.cameraBatchStream || state.cameraBatchBusy || n >= MAX_PAGES;
      }
    }
    function stopCameraBatch(returnToList) {
      if (state.cameraBatchStream) {
        state.cameraBatchStream.getTracks().forEach((track) => track.stop());
        state.cameraBatchStream = null;
      }
      state.cameraBatchBusy = false;
      if (els.cameraBatchVideo) els.cameraBatchVideo.srcObject = null;
      if (els.cameraBatchView) els.cameraBatchView.hidden = true;
      if (els.btnCapturePage) els.btnCapturePage.disabled = true;
      renderPageList();
      if (returnToList) scrollToCard(els.cardCapture);
    }
    async function startCameraBatch() {
      if (!els.cameraBatchView) return;
      stopCamera();
      if (els.cameraBatchError) { els.cameraBatchError.hidden = true; els.cameraBatchError.textContent = ''; }
      els.cameraBatchView.hidden = false;
      updateCameraBatchCount('Menyiapkan kamera…');
      if (state.pages.length >= MAX_PAGES) {
        if (els.cameraBatchError) {
          els.cameraBatchError.textContent = 'Daftar halaman telah mencapai batas maksimum ' + MAX_PAGES + ' halaman. Silakan kembali dan proses atau hapus sebagian halaman terlebih dahulu.';
          els.cameraBatchError.hidden = false;
        }
        updateCameraBatchCount('Batas maksimum halaman telah tercapai.');
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (els.cameraBatchError) {
          els.cameraBatchError.textContent = 'Peramban ini tidak menyediakan akses kamera. Silakan kembali, kemudian gunakan Unggah Foto atau Pilih Banyak Foto.';
          els.cameraBatchError.hidden = false;
        }
        updateCameraBatchCount('Kamera tidak tersedia pada peramban ini.');
        return;
      }
      try {
        state.cameraBatchStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false
        });
        if (els.cameraBatchView.hidden) {
          state.cameraBatchStream.getTracks().forEach((track) => track.stop());
          state.cameraBatchStream = null;
          return;
        }
        els.cameraBatchVideo.srcObject = state.cameraBatchStream;
        if (els.cameraBatchVideo.play) {
          const played = els.cameraBatchVideo.play();
          if (played && played.catch) played.catch(() => {});
        }
        updateCameraBatchCount(state.pages.length
          ? state.pages.length + ' halaman telah tersimpan. Silakan lanjutkan ke halaman berikutnya.'
          : 'Kamera siap. Silakan ambil foto halaman pertama.');
      } catch (e) {
        state.cameraBatchStream = null;
        if (els.cameraBatchError) {
          els.cameraBatchError.textContent = 'Kamera tidak dapat dibuka. Izin kamera mungkin ditolak atau perangkat tidak memiliki kamera yang tersedia. Silakan periksa izin kamera pada peramban Anda, atau kembali untuk menggunakan Unggah Foto dan Pilih Banyak Foto.';
          els.cameraBatchError.hidden = false;
        }
        updateCameraBatchCount('Kamera tidak dapat dibuka.');
      }
    }
    async function captureCameraPage() {
      const video = els.cameraBatchVideo;
      if (state.cameraBatchBusy) return;
      if (state.pages.length >= MAX_PAGES) {
        updateCameraBatchCount('Daftar halaman telah mencapai batas maksimum ' + MAX_PAGES + ' halaman.');
        return;
      }
      if (!video || !video.videoWidth || !video.videoHeight) {
        updateCameraBatchCount('Kamera belum siap. Mohon tunggu hingga pratinjau kamera ditampilkan.');
        return;
      }
      state.cameraBatchBusy = true;
      updateCameraBatchCount('Memproses foto halaman…');
      await tick();
      let frame = null, warped = null;
      try {
        const cap = 3000;
        const scale = Math.min(1, cap / Math.max(video.videoWidth, video.videoHeight));
        frame = document.createElement('canvas');
        frame.width = Math.max(1, Math.round(video.videoWidth * scale));
        frame.height = Math.max(1, Math.round(video.videoHeight * scale));
        frame.getContext('2d').drawImage(video, 0, 0, frame.width, frame.height);
        let corners = null;
        try { corners = detectCorners(frame); } catch (e) { corners = null; }
        if (!corners) {
          corners = [
            { x: 0, y: 0 }, { x: frame.width, y: 0 },
            { x: frame.width, y: frame.height }, { x: 0, y: frame.height }
          ];
        }
        warped = warpPerspective(frame, corners);
        if (!addPageFromCanvas(warped, frame, corners)) {
          updateCameraBatchCount('Daftar halaman telah mencapai batas maksimum ' + MAX_PAGES + ' halaman.');
          return;
        }
        const saved = state.pages.length;
        updateCameraBatchCount(saved >= MAX_PAGES
          ? 'Halaman ' + saved + ' berhasil disimpan. Batas maksimum ' + MAX_PAGES + ' halaman telah tercapai, silakan pilih Selesai.'
          : 'Halaman ' + saved + ' berhasil disimpan. Silakan lanjutkan ke halaman berikutnya.');
        toast('Halaman ' + saved + ' berhasil disimpan.');
      } catch (e) {
        updateCameraBatchCount('Foto halaman belum berhasil disimpan. Silakan coba ambil foto kembali.');
      } finally {
        if (frame) { frame.width = 0; frame.height = 0; }
        if (warped) { warped.width = 0; warped.height = 0; }
        state.cameraBatchBusy = false;
        updateCameraBatchCount();
      }
    }
    if (els.btnCameraBatch) els.btnCameraBatch.addEventListener('click', startCameraBatch);
    if (els.btnCapturePage) els.btnCapturePage.addEventListener('click', captureCameraPage);
    if (els.btnCameraDone) els.btnCameraDone.addEventListener('click', () => stopCameraBatch(true));

    /* ================= OCR (TESSERACT) ================= */
    function cleanOcrText(raw) {
      let t = (raw || '')
        .replace(/-(\r?\n)\s*/g, '')
        .replace(/\u00ad/g, '');
      const lines = t.split(/\r?\n/);
      const joined = [];
      lines.forEach((ln) => {
        const line = ln.replace(/\s+/g, ' ').trim();
        if (!line) { if (joined.length && joined[joined.length - 1] !== '') joined.push(''); return; }
        const prev = joined.length ? joined[joined.length - 1] : '';
        if (prev && !/[.!?:;]$/.test(prev) && /^[a-z]/.test(line)) {
          joined[joined.length - 1] = prev + ' ' + line;
        } else {
          joined.push(line);
        }
      });
      t = joined.join('\n');
      t = t
        .replace(/\s+([,.;:!?%])/g, '$1')
        .replace(/\(\s+/g, '(')
        .replace(/\s+\)/g, ')')
        .replace(/ {2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      return t;
    }
    function ocrWords(text) {
      const t = (text || '').trim();
      return t ? t.split(/\s+/).length : 0;
    }
    function ocrScore(text, conf) {
      const len = (text || '').length;
      const words = ocrWords(text);
      if (len < 5 || words < 3) return -1;
      return (typeof conf === 'number' ? conf : 0) + Math.min(20, len / 50) + (words >= 20 ? 5 : 0);
    }
    function upscaleCanvas(src, factor) {
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(src.width * factor));
      out.height = Math.max(1, Math.round(src.height * factor));
      const ctx = out.getContext('2d');
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, out.width, out.height);
      return out;
    }
    /* Worker Tesseract dipakai ulang selama satu sesi, supaya mode
       maksimal tidak membayar biaya cold-start dua kali. Worker hanya
       dimatikan saat foto baru dimuat atau halaman ditutup. */
    async function getOcrWorker() {
      if (state.ocrWorker) return state.ocrWorker;
      if (state.ocrWorkerStarting) return state.ocrWorkerStarting;
      state.ocrWorkerStarting = (async () => {
        const worker = await Tesseract.createWorker('ind+eng', 1, {
          logger: (m) => {
            if (!state.ocrPass || !els.ocrProgressLabel) return;
            if (m.status === 'recognizing text') {
              const p = Math.round((m.progress || 0) * 100);
              const base = state.ocrPass.index / Math.max(1, state.ocrPass.total) * 100;
              const span = 100 / Math.max(1, state.ocrPass.total);
              els.ocrProgressBar.style.width = Math.round(base + p / 100 * span) + '%';
              els.ocrProgressLabel.textContent = state.ocrPass.label
                ? state.ocrPass.label + ' ' + p + '%'
                : 'Membaca teks… ' + p + '%';
            }
          }
        });
        state.ocrWorker = worker;
        state.ocrWorkerStarting = null;
        return worker;
      })();
      try { return await state.ocrWorkerStarting; }
      catch (e) { state.ocrWorkerStarting = null; throw e; }
    }
    function terminateOcrWorker() {
      const w = state.ocrWorker;
      state.ocrWorker = null;
      state.ocrWorkerStarting = null;
      if (w && w.terminate) { try { const r = w.terminate(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
    }
    let ocrPreloadStarted = false;
    function preloadOcrWorker() {
      if (ocrPreloadStarted) return;
      ocrPreloadStarted = true;
      if (typeof Tesseract === 'undefined') return;
      getOcrWorker().catch(() => {});
    }
    // Muat worker di latar belakang setelah interaksi pertama di HP,
    // dan tetap dimuat sendiri setelah beberapa detik bila tidak ada interaksi.
    window.addEventListener('pointerdown', preloadOcrWorker, { once: true });
    window.addEventListener('keydown', preloadOcrWorker, { once: true });
    setTimeout(preloadOcrWorker, 4000);
    function setOcrButtons(disabled) {
      state.ocrRunning = disabled;
      // Tombol pada Daftar Halaman ikut dikunci selama OCR berjalan agar
      // halaman tidak dihapus atau disunting di tengah proses.
      if (state.pages.length) renderPageList();
      els.btnOcr.disabled = disabled;
      if (els.btnOcrAccurate) els.btnOcrAccurate.disabled = disabled;
      if (els.btnOcrMax) els.btnOcrMax.disabled = disabled;
      if (els.btnOcrLine) els.btnOcrLine.disabled = disabled;
      if (els.btnOcrAllPages) els.btnOcrAllPages.disabled = disabled || state.pages.length === 0;
      if (els.btnOcrCancel) { els.btnOcrCancel.hidden = !disabled; els.btnOcrCancel.disabled = false; }
    }
    // Beri giliran ke event loop supaya progress bar dan tombol Batal
    // sempat tampil di antara langkah preprocessing yang berat.
    function tick() { return new Promise((r) => setTimeout(r, 0)); }
    function setWorkerPsm(worker, psm) {
      if (worker && worker.setParameters) {
        return worker.setParameters({
          tessedit_pageseg_mode: String(psm),
          tessedit_ocr_engine_mode: '1',
          preserve_interword_spaces: '1',
          user_defined_dpi: '300'
        });
      }
      return Promise.resolve();
    }
    // Baris mentah satu pass beserta keyakinan per baris. Pakai data.lines
    // Tesseract bila ada, kalau tidak, pakai keyakinan rata-rata pass.
    function passLines(result) {
      const data = (result && result.data) || {};
      const mean = typeof data.confidence === 'number' ? data.confidence : 0;
      if (Array.isArray(data.lines) && data.lines.length) {
        return data.lines.map((ln) => ({
          text: String((ln && ln.text) || '').replace(/\s+/g, ' ').trim(),
          conf: typeof ln.confidence === 'number' ? ln.confidence : mean
        }));
      }
      return String(data.text || '').split(/\r?\n/).map((ln) => ({
        text: ln.replace(/\s+/g, ' ').trim(),
        conf: mean
      }));
    }
    // Gabung beberapa pass per baris: baris dengan keyakinan tertinggi
    // menang, bila keyakinan berdekatan (selisih 5 atau kurang) baris yang
    // lebih panjang dan masuk akal menang. Baris kosong diabaikan bila pass
    // lain punya teks di posisi yang sama.
    function mergePassLines(passes) {
      const maxLines = Math.max.apply(null, passes.map((p) => p.lines.length).concat([0]));
      const merged = [];
      let confSum = 0, confCount = 0;
      for (let i = 0; i < maxLines; i++) {
        let best = null;
        for (const p of passes) {
          const ln = p.lines[i];
          if (!ln || !ln.text) continue;
          if (!best) { best = ln; continue; }
          if (ln.conf > best.conf + 5) best = ln;
          else if (Math.abs(ln.conf - best.conf) <= 5 && ln.text.length > best.text.length) best = ln;
        }
        merged.push(best ? best.text : '');
        if (best) { confSum += best.conf; confCount++; }
      }
      return {
        text: cleanOcrText(merged.join('\n')),
        conf: confCount ? confSum / confCount : 0
      };
    }
    async function runOcr(accurate) {
      if (!state.warpColor) { toast('Silakan luruskan foto terlebih dahulu sebelum menjalankan OCR.'); return; }
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan coba kembali beberapa saat lagi.'); return; }
      setOcrButtons(true);
      els.ocrProgressWrap.hidden = false;
      els.ocrProgressLabel.hidden = false;
      els.ocrProgressBar.style.width = '0%';
      els.ocrProgressLabel.textContent = accurate ? 'Mode akurat: membaca teks dengan resolusi yang lebih tinggi…' : 'Menyiapkan mesin OCR…';
      state.ocrPass = { index: 0, total: 1, label: '' };
      try {
        const worker = await getOcrWorker();
        const ocrSrc = state.warpAdj || state.warpColor;
        const grayCanvas = makeOcrGray(ocrSrc);
        const grayHi = accurate ? upscaleCanvas(grayCanvas, 2) : grayCanvas;
        const tryRecognize = async (canvas, psm) => {
          await setWorkerPsm(worker, psm);
          const r = await worker.recognize(canvas);
          return {
            text: cleanOcrText(r.data.text),
            conf: typeof r.data.confidence === 'number' ? r.data.confidence : 0
          };
        };
        let best = await tryRecognize(grayHi, 6);
        const needRetry = () => best.conf < 70 || ocrWords(best.text) < 10;
        if (needRetry() && state.warpBw) {
          els.ocrProgressLabel.textContent = 'Tingkat keyakinan rendah. Sistem mencoba varian gambar lain…';
          const alt = await tryRecognize(state.warpBw, 6);
          if (ocrScore(alt.text, alt.conf) > ocrScore(best.text, best.conf)) best = alt;
        }
        if (needRetry()) {
          const alt2 = await tryRecognize(grayHi, 4);
          if (ocrScore(alt2.text, alt2.conf) > ocrScore(best.text, best.conf)) best = alt2;
        }
        if (accurate && needRetry() && state.warpBw) {
          const alt3 = await tryRecognize(upscaleCanvas(state.warpBw, 2), 6);
          if (ocrScore(alt3.text, alt3.conf) > ocrScore(best.text, best.conf)) best = alt3;
        }
        state.ocrConfidence = best.text ? Math.round(best.conf) : null;
        els.ocrText.value = best.text;
        els.ocrText.scrollTop = 0;
        els.cardOcr.classList.add('done');
        els.statusOcr.textContent = best.text
          ? 'OCR selesai · tingkat keyakinan ' + Math.round(best.conf) + '%' + (accurate ? ' · mode akurat' : '')
          : 'Tidak ada teks yang terbaca';
        toast(best.text ? 'OCR selesai. Hasil teks dapat Anda sunting.' : 'Tidak ada teks yang terbaca dari foto ini.');
        if (best.text) saveHistoryEntry(best.text);
      } catch (e) {
        toast('OCR belum berhasil dijalankan. Silakan coba kembali atau gunakan foto dengan pencahayaan yang lebih baik.');
      }
      els.ocrProgressWrap.hidden = true;
      els.ocrProgressLabel.hidden = true;
      setOcrButtons(false);
      updateTextStats();
      refreshOutputs();
    }
    /* Mode Maksimal: 5 pass, 3 varian gambar, lalu gabung per baris.
       Pass 1-3: grayscale, biner adaptif, biner Otsu, masing-masing PSM 6.
       Pass 4-5: varian terbaik dari pass 1-3, diulang dengan PSM 4 dan PSM 11.
       Batal hanya berlaku antar pass: pass yang sedang berjalan selesai
       dulu, lalu run berhenti dan teks sebelumnya tetap tersimpan. */
    async function runOcrMax() {
      if (!state.warpColor) { toast('Silakan luruskan foto terlebih dahulu sebelum menjalankan OCR.'); return; }
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan coba kembali beberapa saat lagi.'); return; }
      const prevText = els.ocrText.value;
      state.ocrCancel = false;
      setOcrButtons(true);
      els.ocrProgressWrap.hidden = false;
      els.ocrProgressLabel.hidden = false;
      els.ocrProgressBar.style.width = '0%';
      const totalPasses = 5;
      const variantNames = ['skala abu-abu', 'biner adaptif', 'biner Otsu'];
      try {
        els.ocrProgressLabel.textContent = 'Mode Maksimal: menyiapkan gambar…';
        await tick();
        const ocrSrc = state.warpAdj || state.warpColor;
        const deskewed = deskewCanvas(ocrSrc);
        await tick();
        const denoised = denoiseCanvas(deskewed);
        await tick();
        const grayMax = makeOcrGray(denoised, 3000);
        await tick();
        const bwMax = makeBw(denoised);
        await tick();
        const otsuMax = makeOtsuCanvas(grayMax);
        await tick();
        const variants = [grayMax, bwMax, otsuMax];
        const worker = await getOcrWorker();
        const passes = [];
        const runPass = async (index, canvas, psm, label) => {
          state.ocrPass = { index, total: totalPasses, label: 'Tahap ' + (index + 1) + '/' + totalPasses + ': ' + label };
          els.ocrProgressLabel.textContent = state.ocrPass.label;
          await setWorkerPsm(worker, psm);
          const r = await worker.recognize(canvas);
          await tick();
          return { lines: passLines(r), conf: typeof r.data.confidence === 'number' ? r.data.confidence : 0 };
        };
        for (let i = 0; i < 3; i++) {
          if (state.ocrCancel) break;
          passes.push(await runPass(i, variants[i], 6, variantNames[i] + ', PSM 6'));
          await tick();
        }
        let bestVariant = 0, bestScore = -1;
        passes.forEach((p, i) => {
          const text = p.lines.map((l) => l.text).join('\n');
          const s = ocrScore(text, p.conf);
          if (s > bestScore) { bestScore = s; bestVariant = i; }
        });
        if (!state.ocrCancel) {
          passes.push(await runPass(3, variants[bestVariant], 4, variantNames[bestVariant] + ', PSM 4'));
        }
        if (!state.ocrCancel) {
          passes.push(await runPass(4, variants[bestVariant], 11, variantNames[bestVariant] + ', PSM 11'));
        }
        if (state.ocrCancel) {
          toast('OCR Maksimal telah dibatalkan. Teks sebelumnya tetap tersimpan.');
        } else {
          const merged = mergePassLines(passes);
          state.ocrConfidence = merged.text ? Math.round(merged.conf) : null;
          els.ocrText.value = merged.text;
          els.ocrText.scrollTop = 0;
          els.cardOcr.classList.add('done');
          els.statusOcr.textContent = merged.text
            ? 'OCR Maksimal selesai · tingkat keyakinan ' + Math.round(merged.conf) + '%'
            : 'Tidak ada teks yang terbaca';
          toast(merged.text ? 'OCR Maksimal selesai. Hasil teks dapat Anda sunting.' : 'Tidak ada teks yang terbaca dari foto ini.');
          if (merged.text) saveHistoryEntry(merged.text);
        }
      } catch (e) {
        if (!state.ocrCancel) toast('OCR Maksimal belum berhasil dijalankan. Silakan coba kembali atau gunakan foto dengan pencahayaan yang lebih baik.');
      }
      els.ocrProgressWrap.hidden = true;
      els.ocrProgressLabel.hidden = true;
      state.ocrCancel = false;
      setOcrButtons(false);
      updateTextStats();
      refreshOutputs();
    }
    /* OCR Per Baris: deteksi baris teks dari gambar grayscale dengan
       profil proyeksi horizontal (JS murni, tanpa OpenCV), lalu baca
       tiap baris dengan PSM 7 dan gabungkan urut. Membaca per baris
       mencegah baris tercampur saat segmentasi halaman penuh salah.
       Kalau segmentasi gagal, jatuh ke baca halaman penuh. */
    function segmentTextLines(grayCanvas) {
      const w = grayCanvas.width, h = grayCanvas.height;
      if (!w || !h) return [];
      const smallW = Math.min(1200, w);
      const scale = smallW / w;
      const smallH = Math.max(1, Math.round(h * scale));
      const small = document.createElement('canvas');
      small.width = smallW; small.height = smallH;
      const sctx = small.getContext('2d');
      if (!sctx) return [];
      sctx.drawImage(grayCanvas, 0, 0, smallW, smallH);
      const data = sctx.getImageData(0, 0, smallW, smallH).data;
      const minInk = Math.max(4, Math.round(smallW * 0.02));
      const isTextRow = new Array(smallH).fill(false);
      for (let y = 0; y < smallH; y++) {
        let ink = 0;
        const rowOff = y * smallW * 4;
        for (let x = 0; x < smallW; x++) {
          if (data[rowOff + x * 4] < 160) ink++;
        }
        isTextRow[y] = ink >= minInk;
      }
      const mergeGap = 10, minH = 6, maxH = 120;
      const groups = [];
      let start = -1, last = -1;
      for (let y = 0; y <= smallH; y++) {
        const on = y < smallH && isTextRow[y];
        if (on) { if (start < 0) start = y; last = y; }
        else if (start >= 0) {
          if (y - last > mergeGap) { groups.push([start, last]); start = -1; }
        }
      }
      if (start >= 0) groups.push([start, last]);
      const pad = 6;
      const boxes = [];
      for (const [y0, y1] of groups) {
        const hh = y1 - y0 + 1;
        if (hh < minH || hh > maxH) continue;
        let inkTotal = 0;
        for (let y = y0; y <= y1; y++) {
          const rowOff = y * smallW * 4;
          for (let x = 0; x < smallW; x++) if (data[rowOff + x * 4] < 160) inkTotal++;
        }
        if (inkTotal < hh * smallW * 0.02) continue;
        const top = Math.max(0, Math.round((y0 - pad) / scale));
        const bottom = Math.min(h, Math.round((y1 + pad + 1) / scale));
        boxes.push({ y0: top, y1: bottom });
      }
      return boxes;
    }
    function cropLineCanvas(src, box) {
      const out = document.createElement('canvas');
      out.width = src.width;
      out.height = Math.max(1, box.y1 - box.y0);
      const ctx = out.getContext('2d');
      ctx.drawImage(src, 0, box.y0, src.width, out.height, 0, 0, src.width, out.height);
      return out;
    }
    function upscaleLineCanvas(src) {
      const targetH = 70;
      if (src.height >= targetH) return src;
      return upscaleCanvas(src, targetH / src.height);
    }
    async function runOcrLine() {
      if (!state.warpColor) { toast('Silakan luruskan foto terlebih dahulu sebelum menjalankan OCR.'); return; }
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan coba kembali beberapa saat lagi.'); return; }
      const prevText = els.ocrText.value;
      state.ocrCancel = false;
      setOcrButtons(true);
      els.ocrProgressWrap.hidden = false;
      els.ocrProgressLabel.hidden = false;
      els.ocrProgressBar.style.width = '0%';
      try {
        els.ocrProgressLabel.textContent = 'Mendeteksi baris teks…';
        await tick();
        const ocrSrc = state.warpAdj || state.warpColor;
        const gray = makeOcrGray(ocrSrc);
        const boxes = segmentTextLines(gray);
        if (boxes.length < 3 || boxes.length > 80) {
          const found = boxes.length;
          els.ocrProgressWrap.hidden = true;
          els.ocrProgressLabel.hidden = true;
          setOcrButtons(false);
          await runOcr(false);
          els.statusOcr.textContent = 'Segmentasi menemukan ' + found + ' baris, sehingga sistem menggunakan pembacaan halaman penuh. ' + els.statusOcr.textContent;
          return;
        }
        const worker = await getOcrWorker();
        const lines = [];
        let confSum = 0, confCount = 0;
        for (let i = 0; i < boxes.length; i++) {
          if (state.ocrCancel) break;
          state.ocrPass = { index: i, total: boxes.length, label: 'Baris ' + (i + 1) + '/' + boxes.length };
          els.ocrProgressLabel.textContent = state.ocrPass.label;
          els.ocrProgressBar.style.width = Math.round(i / boxes.length * 100) + '%';
          await tick();
          const lineCanvas = upscaleLineCanvas(cropLineCanvas(gray, boxes[i]));
          await setWorkerPsm(worker, 7);
          const r = await worker.recognize(lineCanvas);
          const text = String((r.data && r.data.text) || '').replace(/\s+/g, ' ').trim();
          const conf = typeof r.data.confidence === 'number' ? r.data.confidence : 0;
          lines.push(text);
          if (text) { confSum += conf; confCount++; }
          await tick();
        }
        els.ocrProgressBar.style.width = '100%';
        if (state.ocrCancel) {
          toast('OCR Per Baris telah dibatalkan. Teks sebelumnya tetap tersimpan.');
        } else {
          const merged = cleanOcrText(lines.join('\n'));
          const meanConf = confCount ? confSum / confCount : 0;
          state.ocrConfidence = merged ? Math.round(meanConf) : null;
          els.ocrText.value = merged;
          els.ocrText.scrollTop = 0;
          els.cardOcr.classList.add('done');
          els.statusOcr.textContent = merged
            ? 'OCR Per Baris selesai · ' + boxes.length + ' baris · tingkat keyakinan ' + Math.round(meanConf) + '%'
            : 'Tidak ada teks yang terbaca';
          toast(merged ? 'OCR Per Baris selesai. Hasil teks dapat Anda sunting.' : 'Tidak ada teks yang terbaca dari foto ini.');
          if (merged) saveHistoryEntry(merged);
        }
      } catch (e) {
        if (!state.ocrCancel) toast('OCR Per Baris belum berhasil dijalankan. Silakan coba kembali atau gunakan foto dengan pencahayaan yang lebih baik.');
      }
      els.ocrProgressWrap.hidden = true;
      els.ocrProgressLabel.hidden = true;
      state.ocrCancel = false;
      setOcrButtons(false);
      updateTextStats();
      refreshOutputs();
    }
    // Muat gambar halaman tersimpan (dataURL) kembali menjadi canvas.
    function canvasFromDataUrl(dataUrl) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          c.getContext('2d').drawImage(img, 0, 0);
          resolve(c);
        };
        img.onerror = () => reject(new Error('Gambar halaman tidak berhasil dimuat'));
        img.src = dataUrl;
      });
    }
    /* OCR Semua Halaman: baca Daftar Halaman satu per satu dengan worker
       yang sama dan preprocessing cepat yang sama seperti OCR biasa.
       Hasil digabung urut dengan pemisah per halaman. Batal berlaku di
       antara halaman, teks yang sudah selesai tetap tersimpan. Halaman
       yang gagal dibaca diberi catatan singkat, batch tetap lanjut. */
    async function runOcrAllPages() {
      if (!state.pages.length) { toast('Daftar Halaman masih kosong. Silakan tambahkan halaman terlebih dahulu pada Tahap 1.'); return; }
      if (state.editingPage != null) { toast('Anda sedang meluruskan ulang Halaman ' + (state.editingPage + 1) + '. Silakan simpan atau batalkan penyuntingan terlebih dahulu, kemudian jalankan OCR Semua Halaman.'); return; }
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan coba kembali beberapa saat lagi.'); return; }
      const pages = state.pages.slice();
      const total = pages.length;
      state.ocrCancel = false;
      setOcrButtons(true);
      els.ocrProgressWrap.hidden = false;
      els.ocrProgressLabel.hidden = false;
      els.ocrProgressBar.style.width = '0%';
      const sections = [];
      let confSum = 0, confCount = 0, failed = 0;
      try {
        const worker = await getOcrWorker();
        for (let i = 0; i < total; i++) {
          if (state.ocrCancel) break;
          state.ocrPass = { index: i, total, label: 'Halaman ' + (i + 1) + '/' + total };
          els.ocrProgressLabel.textContent = state.ocrPass.label;
          els.ocrProgressBar.style.width = Math.round(i / total * 100) + '%';
          await tick();
          let text = '';
          let canvas = null;
          try {
            canvas = await canvasFromDataUrl(pages[i].dataUrl);
            const gray = makeOcrGray(canvas);
            await setWorkerPsm(worker, 6);
            const r = await worker.recognize(gray);
            text = cleanOcrText(r.data && r.data.text);
            const conf = r.data && typeof r.data.confidence === 'number' ? r.data.confidence : 0;
            if (text) { confSum += conf; confCount++; }
          } catch (e) {
            failed++;
            text = '';
          } finally {
            if (canvas) { canvas.width = 0; canvas.height = 0; }
          }
          // Teks disimpan per halaman, bukan hanya gabungan, supaya PDF
          // dapat memisahkan setiap halaman buku seperti aslinya.
          pages[i].ocrText = text;
          sections.push('--- Halaman ' + (i + 1) + ' ---\n' + (text || '(Halaman ini tidak berhasil dibaca)'));
          els.ocrText.value = sections.join('\n\n');
          await tick();
        }
        els.ocrProgressBar.style.width = '100%';
        const meanConf = confCount ? Math.round(confSum / confCount) : 0;
        state.ocrConfidence = confCount ? meanConf : null;
        // Kolom gabungan disusun dari teks per halaman yang tersimpan,
        // termasuk catatan jujur untuk halaman yang belum sempat dibaca
        // apabila proses dibatalkan di tengah jalan.
        rebuildCombinedOcrText();
        const combined = els.ocrText.value;
        els.cardOcr.classList.add('done');
        if (state.ocrCancel) {
          els.statusOcr.textContent = 'OCR Semua Halaman dibatalkan. Sebanyak ' + sections.length + ' dari ' + total + ' halaman selesai';
          toast('OCR Semua Halaman telah dibatalkan. Teks dari ' + sections.length + ' halaman yang selesai tetap tersimpan.');
        } else {
          els.statusOcr.textContent = 'OCR Semua Halaman selesai · ' + total + ' halaman' +
            (confCount ? ' · tingkat keyakinan rata-rata ' + meanConf + '%' : '') +
            (failed ? ' · ' + failed + ' halaman tidak berhasil dibaca' : '');
          toast('OCR Semua Halaman selesai. Teks gabungan dapat Anda sunting.');
        }
        if (combined) saveHistoryEntry(combined);
      } catch (e) {
        if (!state.ocrCancel) toast('OCR Semua Halaman belum berhasil dijalankan. Silakan coba kembali atau jalankan OCR untuk setiap halaman secara terpisah.');
      }
      els.ocrProgressWrap.hidden = true;
      els.ocrProgressLabel.hidden = true;
      state.ocrCancel = false;
      setOcrButtons(false);
      updateTextStats();
      refreshOutputs();
    }
    els.btnOcr.addEventListener('click', () => runOcr(false));
    if (els.btnOcrAccurate) els.btnOcrAccurate.addEventListener('click', () => runOcr(true));
    if (els.btnOcrMax) els.btnOcrMax.addEventListener('click', runOcrMax);
    if (els.btnOcrLine) els.btnOcrLine.addEventListener('click', runOcrLine);
    if (els.btnOcrAllPages) els.btnOcrAllPages.addEventListener('click', runOcrAllPages);
    if (els.btnOcrCancel) els.btnOcrCancel.addEventListener('click', () => {
      state.ocrCancel = true;
      els.btnOcrCancel.disabled = true;
      els.ocrProgressLabel.textContent = 'Membatalkan proses. Mohon tunggu hingga tahap yang sedang berjalan selesai…';
    });

    function updateTextStats() {
      const t = els.ocrText.value;
      const words = t.trim() ? t.trim().split(/\s+/).length : 0;
      els.statChars.textContent = t.length + ' karakter';
      els.statWords.textContent = words + ' kata';
      els.btnCopyText.disabled = !t;
      els.btnShare.disabled = !t;
      updateMailto();
      updateProgress();
    }
    els.ocrText.addEventListener('input', () => { updateTextStats(); refreshOutputs(); });
    els.btnCopyText.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(els.ocrText.value); toast('Teks berhasil disalin.'); }
      catch (e) { els.ocrText.select(); document.execCommand('copy'); toast('Teks berhasil disalin.'); }
    });

    /* ================= WATERMARK + EKSPOR ================= */
    function scannerLabel() {
      const n = els.scannerName.value.trim();
      return n || '(Nama pemindai belum diisi)';
    }
    function dateLabel() {
      return new Date().toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' });
    }
    function buildTxt() {
      const name = scannerLabel();
      const bar = '='.repeat(46);
      return bar + '\n' +
        'LENSATEKS: HASIL PEMINDAIAN\n' +
        'Dipindai oleh: ' + name + '\n' +
        'Tanggal: ' + dateLabel() + '\n' +
        bar + '\n\n' +
        els.ocrText.value.trim() + '\n\n' +
        bar + '\n' +
        'Dokumen ini merupakan hasil digitalisasi melalui LensaTeks. Penanda nama\n' +
        'pemindai dicantumkan secara otomatis untuk menandai kepemilikan\n' +
        'dan membantu mencegah penyebaran massal tanpa izin.\n';
    }
    function buildJpegCanvas() {
      if (!state.warpColor) return null;
      const src = state.warpColor;
      const maxW = Number(els.widthSelect.value) || 0;
      const scale = maxW && src.width > maxW ? maxW / src.width : 1;
      const c = document.createElement('canvas');
      c.width = Math.round(src.width * scale);
      c.height = Math.round(src.height * scale);
      const x = c.getContext('2d');
      x.drawImage(src, 0, 0, c.width, c.height);
      const name = els.scannerName.value.trim();
      if (name) {
        const strip = Math.max(26, Math.round(c.height * 0.045));
        x.fillStyle = 'rgba(10,10,10,0.78)';
        x.fillRect(0, c.height - strip, c.width, strip);
        x.fillStyle = '#ffffff';
        x.font = '600 ' + Math.round(strip * 0.48) + 'px sans-serif';
        x.textBaseline = 'middle';
        x.fillText('Dipindai oleh ' + name + ' · LensaTeks', 12, c.height - strip / 2 + 1);
      }
      return c;
    }
    function download(blob, filename) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }

    let refreshQueued = false;
    let refreshVersion = 0;
    function refreshOutputs() {
      if (refreshQueued) return;
      refreshQueued = true;
      const myVersion = ++refreshVersion;
      requestAnimationFrame(() => {
        refreshQueued = false;
        if (myVersion !== refreshVersion) return;
        els.sizeOrig.innerHTML = state.origBytes ? fmtBytes(state.origBytes) : '-';
        const txt = els.ocrText.value.trim() ? buildTxt() : null;
        const txtBytes = txt ? new Blob([txt], { type: 'text/plain;charset=utf-8' }).size : null;
        els.sizeTxt.innerHTML = txtBytes != null ? fmtBytes(txtBytes) : '-';
        els.statTxtSize.textContent = 'Ukuran teks: ' + (txtBytes != null ? fmtBytes(txtBytes) : '0 KB');
        els.btnDlTxt.disabled = !txt;
        els.btnDlPdf.disabled = !txt && state.pages.length === 0;
        updatePdfHint();
        const jc = buildJpegCanvas();
        if (!jc) {
          state.jpegBlob = null;
          els.sizeJpeg.textContent = '-';
          els.sizeTotal.textContent = '-';
          els.btnDlJpeg.disabled = true;
          return;
        }
        jc.toBlob((b) => {
          if (myVersion !== refreshVersion) return; // callback basi, abaikan
          state.jpegBlob = b;
          const jb = b ? b.size : null;
          els.sizeJpeg.innerHTML = jb != null ? fmtBytes(jb) + pctSaved(state.origBytes, jb) : '-';
          els.btnDlJpeg.disabled = !b;
          if (jb != null && txtBytes != null) {
            els.sizeTotal.innerHTML = fmtBytes(jb + txtBytes) + pctSaved(state.origBytes, jb + txtBytes);
          } else if (jb != null) {
            els.sizeTotal.textContent = fmtBytes(jb);
          }
        }, 'image/jpeg', Number(els.qualityRange.value) / 100);
      });
    }
    els.qualityRange.addEventListener('input', () => {
      els.qualityOut.textContent = els.qualityRange.value + '%';
      refreshOutputs();
    });
    els.widthSelect.addEventListener('change', refreshOutputs);
    els.scannerName.addEventListener('input', refreshOutputs);

    els.btnDlJpeg.addEventListener('click', () => { if (state.jpegBlob) download(state.jpegBlob, 'lensateks-pindai.jpg'); });
    els.btnDlTxt.addEventListener('click', () => download(new Blob([buildTxt()], { type: 'text/plain;charset=utf-8' }), 'lensateks-teks.txt'));
    els.btnDlPdf.addEventListener('click', () => {
      if (!window.jspdf || !window.jspdf.jsPDF) { toast('Pustaka PDF (jsPDF) belum berhasil dimuat. Silakan coba kembali beberapa saat lagi.'); return; }
      const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
      const name = scannerLabel();
      const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
      // Kaki halaman dicap di akhir, setelah jumlah halaman PDF pasti,
      // supaya penanda nama pemindai dan nomor halaman selalu benar.
      const footers = [];
      const stampFooters = () => {
        const totalPdf = doc.getNumberOfPages();
        for (let pno = 1; pno <= totalPdf; pno++) {
          doc.setPage(pno);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(120);
          doc.text('Dipindai oleh ' + name + ' \u00b7 LensaTeks' + (footers[pno - 1] || '') +
            ' \u00b7 Halaman PDF ' + pno + ' dari ' + totalPdf, 36, pageH - 24);
          doc.setTextColor(0);
        }
      };
      // Suntingan pengguna pada kolom teks gabungan dihormati selama
      // pemisah halamannya utuh.
      syncPerPageTextFromTextarea();
      if (state.pages.length && pagesHaveOcrText()) {
        /* PDF teks terpisah per halaman buku: satu halaman buku yang
           dipindai menjadi satu halaman PDF dengan judul Halaman N dan
           hanya teks halaman itu. Paragraf tidak pernah mengalir ke
           halaman buku berikutnya. Teks yang sangat panjang hanya boleh
           berlanjut ke halaman PDF tambahan untuk halaman buku yang
           sama, dengan judul lanjutan yang jelas. */
        const margin = 56, maxW = pageW - margin * 2;
        state.pages.forEach((pg, i) => {
          if (i > 0) doc.addPage();
          footers.push(' \u00b7 Halaman buku ' + (i + 1) + ' dari ' + state.pages.length);
          doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(0);
          doc.text('Halaman ' + (i + 1), margin, margin);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(120);
          doc.text('Dipindai oleh: ' + name + ' \u00b7 ' + dateLabel(), margin, margin + 18);
          doc.setTextColor(0); doc.setLineWidth(0.7);
          doc.line(margin, margin + 28, pageW - margin, margin + 28);
          const body = pg.ocrText == null
            ? '(Halaman ini belum dibaca. Silakan jalankan OCR Semua Halaman.)'
            : (pg.ocrText.trim() || '(Halaman ini tidak berhasil dibaca)');
          doc.setFont('helvetica', 'normal'); doc.setFontSize(11.5);
          const lines = doc.splitTextToSize(body, maxW);
          let y = margin + 52;
          lines.forEach((ln) => {
            if (y > pageH - margin) {
              doc.addPage();
              footers.push(' \u00b7 Halaman buku ' + (i + 1) + ' dari ' + state.pages.length);
              doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
              doc.text('Halaman ' + (i + 1) + ' (lanjutan)', margin, margin);
              doc.setLineWidth(0.7); doc.line(margin, margin + 12, pageW - margin, margin + 12);
              doc.setFont('helvetica', 'normal'); doc.setFontSize(11.5);
              y = margin + 36;
            }
            doc.text(ln, margin, y); y += 16.5;
          });
        });
        stampFooters();
        doc.save('lensateks-teks-per-halaman.pdf');
        toast('Berkas PDF teks berisi ' + state.pages.length + ' halaman telah dibuat, satu halaman PDF untuk setiap halaman buku yang dipindai.');
        return;
      }
      // Daftar Halaman terisi tetapi OCR belum dijalankan: satu gambar
      // halaman per halaman PDF, pas A4.
      if (state.pages.length) {
        const m = 36, maxW = pageW - m * 2, maxH = pageH - m * 2 - 18;
        state.pages.forEach((pg, i) => {
          if (i > 0) doc.addPage();
          footers.push(' \u00b7 Halaman buku ' + (i + 1) + ' dari ' + state.pages.length);
          const s = Math.min(maxW / pg.w, maxH / pg.h);
          const wPt = pg.w * s, hPt = pg.h * s;
          doc.addImage(pg.dataUrl, 'JPEG', (pageW - wPt) / 2, m, wPt, hPt);
        });
        stampFooters();
        doc.save('lensateks-halaman.pdf');
        toast('Berkas PDF gambar berisi ' + state.pages.length + ' halaman telah dibuat dengan penanda nama pemindai.');
        return;
      }
      // Tanpa Daftar Halaman: PDF teks satu alur seperti sebelumnya.
      const margin = 56, maxW = pageW - margin * 2;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
      doc.text('LENSATEKS: HASIL PEMINDAIAN', margin, margin);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
      doc.text('Dipindai oleh: ' + name, margin, margin + 16);
      doc.text('Tanggal: ' + dateLabel(), margin, margin + 30);
      doc.setLineWidth(0.7); doc.line(margin, margin + 40, pageW - margin, margin + 40);
      doc.setFontSize(11.5);
      const lines = doc.splitTextToSize(els.ocrText.value.trim(), maxW);
      let y = margin + 66;
      lines.forEach((ln) => {
        if (y > pageH - margin) { doc.addPage(); footers.push(''); y = margin; }
        doc.text(ln, margin, y); y += 16.5;
      });
      footers.unshift('');
      stampFooters();
      doc.save('lensateks-teks.pdf');
      toast('Berkas PDF telah dibuat dengan penanda nama pemindai.');
    });

    /* ================= BAGIKAN HASIL ================= */
    function updateMailto() {
      const t = els.ocrText.value.trim();
      if (!t) { els.btnMailto.setAttribute('aria-disabled', 'true'); els.btnMailto.href = '#'; return; }
      const bodyText = buildTxt();
      const body = bodyText.length > 1800 ? bodyText.slice(0, 1800) + '\n\n[Teks dipersingkat dalam email. Silakan unduh berkas .txt untuk versi lengkap.]' : bodyText;
      els.btnMailto.href = 'mailto:?subject=' + encodeURIComponent('Hasil Pemindaian LensaTeks: ' + scannerLabel()) + '&body=' + encodeURIComponent(body);
      els.btnMailto.removeAttribute('aria-disabled');
    }
    els.scannerName.addEventListener('input', updateMailto);
    els.btnMailto.addEventListener('click', (e) => {
      if (els.btnMailto.getAttribute('aria-disabled') === 'true' || !els.ocrText.value.trim()) e.preventDefault();
    });

    els.btnShare.addEventListener('click', async () => {
      const txt = buildTxt();
      const txtFile = new File([txt], 'lensateks-teks.txt', { type: 'text/plain' });
      const files = [txtFile];
      if (state.jpegBlob) {
        files.push(new File([state.jpegBlob], 'lensateks-pindai.jpg', { type: 'image/jpeg' }));
      }
      try {
        if (navigator.canShare && navigator.canShare({ files })) {
          await navigator.share({ files, title: 'Hasil Pemindaian LensaTeks' });
          toast(files.length > 1 ? 'Teks dan JPEG cadangan telah dibagikan.' : 'Teks telah dibagikan.');
          return;
        }
        if (files.length > 1 && navigator.canShare && navigator.canShare({ files: [txtFile] })) {
          await navigator.share({ files: [txtFile], title: 'Hasil Pemindaian LensaTeks' });
          toast('Teks telah dibagikan.');
          return;
        }
        if (navigator.share) {
          await navigator.share({ title: 'Hasil Pemindaian LensaTeks', text: txt });
          toast('Teks telah dibagikan.');
          return;
        }
        throw new Error('no-share');
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        toast('Peramban ini tidak mendukung fitur berbagi langsung. Silakan gunakan tombol Unduh atau Kirim melalui Email.');
      }
    });

    window.addEventListener('pagehide', () => { stopCamera(); stopCameraBatch(false); terminateOcrWorker(); });
    /* ================= RIWAYAT PINDAI ================= */
    const HISTORY_KEY = 'lensateks_history_v1';
    const SCANNER_KEY = 'lensateks_scanner_name';
    function loadHistory() {
      try { const v = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(v) ? v : []; }
      catch (e) { return []; }
    }
    function renderHistory() {
      if (!els.historyList) return;
      const items = loadHistory();
      els.historyList.innerHTML = '';
      if (els.historyEmpty) els.historyEmpty.hidden = items.length > 0;
      if (els.btnHistoryClear) els.btnHistoryClear.disabled = items.length === 0;
      items.forEach((it) => {
        const row = document.createElement('div');
        row.className = 'hist-item';
        const main = document.createElement('button');
        main.type = 'button';
        main.className = 'hist-main';
        main.innerHTML = '<b></b><span></span>';
        main.querySelector('b').textContent = (it.preview || '').slice(0, 120) || '(Teks kosong)';
        const d = it.date ? new Date(it.date) : null;
        main.querySelector('span').textContent = (d && !isNaN(d) ? d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '') +
          (it.scanner ? ' · ' + it.scanner : '') + ' · ' + (it.chars || 0) + ' karakter';
        main.addEventListener('click', () => {
          els.ocrText.value = it.text || '';
          els.ocrText.scrollTop = 0;
          updateTextStats(); refreshOutputs();
          els.ocrText.scrollIntoView({ behavior: 'smooth', block: 'center' });
          toast('Riwayat telah dimuat ke kolom hasil OCR.');
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'hist-del';
        del.textContent = 'Hapus';
        del.setAttribute('aria-label', 'Hapus riwayat ini');
        del.addEventListener('click', () => {
          const next = loadHistory().filter((x) => x.id !== it.id);
          try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch (e) {}
          renderHistory();
        });
        row.appendChild(main); row.appendChild(del);
        els.historyList.appendChild(row);
      });
    }
    function saveHistoryEntry(text) {
      const clean = (text || '').trim();
      if (!clean) return;
      const items = loadHistory();
      items.unshift({
        id: Date.now(),
        date: new Date().toISOString(),
        scanner: els.scannerName.value.trim(),
        preview: clean.slice(0, 120),
        chars: clean.length,
        text: clean
      });
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 10))); } catch (e) {}
      renderHistory();
    }
    if (els.btnHistoryClear) {
      els.btnHistoryClear.addEventListener('click', () => {
        try { localStorage.removeItem(HISTORY_KEY); } catch (e) {}
        renderHistory();
        toast('Riwayat pemindaian telah dihapus.');
      });
    }
    // Nama pemindai tersimpan di perangkat, dipulihkan saat halaman dibuka.
    try {
      const savedName = localStorage.getItem(SCANNER_KEY);
      if (savedName) els.scannerName.value = savedName;
    } catch (e) {}
    els.scannerName.addEventListener('input', () => {
      try { localStorage.setItem(SCANNER_KEY, els.scannerName.value); } catch (e) {}
    });
    renderHistory();
    renderPageList();

    /* ================= INIT ================= */
    updateTextStats();
    refreshOutputs();
    updateProgress();
