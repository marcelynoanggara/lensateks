'use strict';
    const $ = (id) => document.getElementById(id);
    const els = {
      netChip: $('netChip'), netChipText: $('netChipText'),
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
      kvOnline: $('kvOnline'), kvType: $('kvType'), kvDown: $('kvDown'), kvPing: $('kvPing'),
      decisionBox: $('decisionBox'), decisionTitle: $('decisionTitle'), decisionText: $('decisionText'),
      btnPing: $('btnPing'), btnShare: $('btnShare'), btnMailto: $('btnMailto'),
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
      btnCapturePage: $('btnCapturePage'), btnCameraDone: $('btnCameraDone')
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
      lastPing: null,
      netClass: 'unknown',     // 'good' | 'slow' | 'off'
      srcImgUrl: null,
      ocrConfidence: null,
      bright: 0,
      contrast: 0,
      warpAdj: null,
      ocrWorker: null,
      ocrWorkerStarting: null,
      ocrCancel: false,
      ocrPass: { index: 0, total: 1, label: '' },
      pages: [],              // [{dataUrl, w, h}] halaman tersimpan, hanya di memori tab
      multiBusy: false,
      cameraBatchStream: null,
      cameraBatchBusy: false,
      ocrRunning: false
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
      state.srcCanvas.width = canvas.width;
      state.srcCanvas.height = canvas.height;
      state.srcCanvas.getContext('2d').drawImage(canvas, 0, 0);
      state.origBytes = bytes;
      state.origLabel = label;
      state.srcCanvas.toBlob((b) => {
        if (!b) return;
        if (state.srcImgUrl) URL.revokeObjectURL(state.srcImgUrl);
        state.srcImgUrl = URL.createObjectURL(b);
        els.srcImg.src = state.srcImgUrl;
      }, 'image/png');
      resetCorners();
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
      if (opts && opts.skipAuto) {
        els.cropStatus.textContent = 'Sudut halaman pada foto contoh telah terpasang. Anda dapat menggeser titik penanda apabila posisinya belum tepat.';
      } else {
        scheduleAutoDetect();
      }
    }

    let autoDetectTries = 0;
    function scheduleAutoDetect() {
      autoDetectTries = 0;
      els.cropStatus.textContent = 'Mendeteksi sudut halaman secara otomatis…';
      const poll = setInterval(() => {
        autoDetectTries++;
        if (cvReady) {
          clearInterval(poll);
          runAutoCrop();
          return;
        }
        if (autoDetectTries >= 12) {
          clearInterval(poll);
          els.cropStatus.textContent = 'OpenCV belum siap. Anda dapat menggeser empat titik penanda secara manual atau memilih Deteksi Sudut Otomatis.';
        }
      }, 600);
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
        'Karena itu, mendigitalisasi buku menjadi teks adalah cara paling hemat untuk menyimpan dan membagikan isi bacaan, terutama ketika koneksi internet sedang lambat.'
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

    /* ================= EDITOR SUDUT CROP ================= */
    function resetCorners() {
      const w = state.srcCanvas.width, h = state.srcCanvas.height;
      const mx = w * 0.06, my = h * 0.06;
      state.corners = [
        { x: mx, y: my }, { x: w - mx, y: my },
        { x: w - mx, y: h - my }, { x: mx, y: h - my }
      ];
      drawCropOverlay();
    }
    els.btnResetCorners.addEventListener('click', resetCorners);

    function cropDims() {
      if (!state.corners) return null;
      const c = state.corners;
      return {
        w: Math.round(Math.max(dist(c[0], c[1]), dist(c[3], c[2]))),
        h: Math.round(Math.max(dist(c[0], c[3]), dist(c[1], c[2])))
      };
    }
    function updateCropThumb() {
      if (!els.cropThumb || !state.srcCanvas.width || !state.corners) return;
      const ctx = els.cropThumb.getContext('2d');
      if (!ctx) return;
      const xs = state.corners.map(p => p.x), ys = state.corners.map(p => p.y);
      const x0 = Math.max(0, Math.min.apply(null, xs)), y0 = Math.max(0, Math.min.apply(null, ys));
      const x1 = Math.min(state.srcCanvas.width, Math.max.apply(null, xs)), y1 = Math.min(state.srcCanvas.height, Math.max.apply(null, ys));
      ctx.fillStyle = '#EFEFEA'; ctx.fillRect(0, 0, els.cropThumb.width, els.cropThumb.height);
      if (x1 > x0 && y1 > y0) {
        try { ctx.drawImage(state.srcCanvas, x0, y0, x1 - x0, y1 - y0, 0, 0, els.cropThumb.width, els.cropThumb.height); } catch (e) {}
      }
    }
    function drawCropOverlay() {
      if (!state.corners) return;
      const w = state.srcCanvas.width, h = state.srcCanvas.height;
      if (els.cropSvg) els.cropSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      els.cropPoly.setAttribute('points', state.corners.map(p => p.x + ',' + p.y).join(' '));
      const xs = state.corners.map(p => p.x), ys = state.corners.map(p => p.y);
      const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
      const minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
      const setLine = (el, x1, y1, x2, y2) => {
        if (!el) return;
        el.setAttribute('x1', x1); el.setAttribute('y1', y1);
        el.setAttribute('x2', x2); el.setAttribute('y2', y2);
      };
      setLine(els.gridV1, minX + (maxX - minX) / 3, minY, minX + (maxX - minX) / 3, maxY);
      setLine(els.gridV2, minX + 2 * (maxX - minX) / 3, minY, minX + 2 * (maxX - minX) / 3, maxY);
      setLine(els.gridH1, minX, minY + (maxY - minY) / 3, maxX, minY + (maxY - minY) / 3);
      setLine(els.gridH2, minX, minY + 2 * (maxY - minY) / 3, maxX, minY + 2 * (maxY - minY) / 3);
      document.querySelectorAll('.handle').forEach((hd) => {
        const p = state.corners[Number(hd.dataset.i)];
        hd.style.left = (p.x / w * 100) + '%';
        hd.style.top = (p.y / h * 100) + '%';
      });
      const mids = [
        { x: (state.corners[0].x + state.corners[1].x) / 2, y: (state.corners[0].y + state.corners[1].y) / 2 },
        { x: (state.corners[1].x + state.corners[2].x) / 2, y: (state.corners[1].y + state.corners[2].y) / 2 },
        { x: (state.corners[2].x + state.corners[3].x) / 2, y: (state.corners[2].y + state.corners[3].y) / 2 },
        { x: (state.corners[3].x + state.corners[0].x) / 2, y: (state.corners[3].y + state.corners[0].y) / 2 }
      ];
      document.querySelectorAll('.edge-handle').forEach((hd) => {
        const p = mids[Number(hd.dataset.edge)];
        hd.style.left = (p.x / w * 100) + '%';
        hd.style.top = (p.y / h * 100) + '%';
      });
      const d = cropDims();
      if (els.cropSize && d) els.cropSize.textContent = 'Ukuran area potong: ' + d.w + ' x ' + d.h + ' px';
      updateCropThumb();
    }
    function showLoupe(ev, idx) {
      if (!els.loupe || !els.loupeCanvas || !state.corners || !state.srcCanvas.width) return;
      const labels = ['1, Kiri Atas', '2, Kanan Atas', '3, Kanan Bawah', '4, Kiri Bawah'];
      const p = state.corners[idx];
      const wrapRect = els.cropWrap.getBoundingClientRect();
      const px = (ev.clientX - wrapRect.left) / wrapRect.width * wrapRect.width;
      const py = (ev.clientY - wrapRect.top) / wrapRect.height * wrapRect.height;
      els.loupe.hidden = false;
      els.loupe.style.left = Math.min(Math.max(px - 66, 0), Math.max(0, wrapRect.width - 132)) + 'px';
      els.loupe.style.top = Math.min(Math.max(py - 168, 0), Math.max(0, wrapRect.height - 150)) + 'px';
      if (els.loupeLabel) els.loupeLabel.textContent = labels[idx] || '';
      const ctx = els.loupeCanvas.getContext('2d');
      if (!ctx) return;
      const s = 90;
      const sx = Math.min(Math.max(p.x - s / 2, 0), Math.max(0, state.srcCanvas.width - s));
      const sy = Math.min(Math.max(p.y - s / 2, 0), Math.max(0, state.srcCanvas.height - s));
      try {
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 120, 120);
        ctx.drawImage(state.srcCanvas, sx, sy, s, s, 0, 0, 120, 120);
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

    document.querySelectorAll('.handle').forEach((hd) => {
      hd.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hd.setPointerCapture(e.pointerId);
        const idx = Number(hd.dataset.i);
        const move = (ev) => {
          const rect = els.srcImg.getBoundingClientRect();
          const nx = (ev.clientX - rect.left) / rect.width * state.srcCanvas.width;
          const ny = (ev.clientY - rect.top) / rect.height * state.srcCanvas.height;
          state.corners[idx].x = Math.min(Math.max(nx, 0), state.srcCanvas.width);
          state.corners[idx].y = Math.min(Math.max(ny, 0), state.srcCanvas.height);
          drawCropOverlay();
          showLoupe(ev, idx);
        };
        const up = () => {
          hd.removeEventListener('pointermove', move);
          hd.removeEventListener('pointerup', up);
          hd.removeEventListener('pointercancel', up);
          hideLoupe();
          maybeRefreshWarp();
        };
        hd.addEventListener('pointermove', move);
        hd.addEventListener('pointerup', up);
        hd.addEventListener('pointercancel', up);
      });
    });

    // Geser sisi: dua titik ujung sisi ikut bergerak sejajar.
    const edgePairs = [[0, 1], [1, 2], [2, 3], [3, 0]];
    document.querySelectorAll('.edge-handle').forEach((hd) => {
      hd.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hd.setPointerCapture(e.pointerId);
        const pair = edgePairs[Number(hd.dataset.edge)];
        let lastX = e.clientX, lastY = e.clientY;
        const move = (ev) => {
          const rect = els.srcImg.getBoundingClientRect();
          const dx = (ev.clientX - lastX) / rect.width * state.srcCanvas.width;
          const dy = (ev.clientY - lastY) / rect.height * state.srcCanvas.height;
          lastX = ev.clientX; lastY = ev.clientY;
          pair.forEach((idx) => {
            state.corners[idx].x = Math.min(Math.max(state.corners[idx].x + dx, 0), state.srcCanvas.width);
            state.corners[idx].y = Math.min(Math.max(state.corners[idx].y + dy, 0), state.srcCanvas.height);
          });
          drawCropOverlay();
        };
        const up = () => {
          hd.removeEventListener('pointermove', move);
          hd.removeEventListener('pointerup', up);
          hd.removeEventListener('pointercancel', up);
          maybeRefreshWarp();
        };
        hd.addEventListener('pointermove', move);
        hd.addEventListener('pointerup', up);
        hd.addEventListener('pointercancel', up);
      });
    });

    // Geser tengah poligon: seluruh crop berpindah.
    els.cropWrap.addEventListener('pointerdown', (e) => {
      if (!state.corners || !state.srcCanvas.width) return;
      if (e.target.closest('.handle, .edge-handle')) return;
      e.preventDefault();
      const rect = els.srcImg.getBoundingClientRect();
      let lastX = e.clientX, lastY = e.clientY;
      const start = state.corners.map(p => ({ x: p.x, y: p.y }));
      const move = (ev) => {
        const dx = (ev.clientX - lastX) / rect.width * state.srcCanvas.width;
        const dy = (ev.clientY - lastY) / rect.height * state.srcCanvas.height;
        lastX = ev.clientX; lastY = ev.clientY;
        const xs = state.corners.map(p => p.x), ys = state.corners.map(p => p.y);
        const cx = Math.min(0, Math.min.apply(null, xs)) * -1;
        const maxDx = Math.max(0, state.srcCanvas.width - Math.max.apply(null, xs));
        const minDx = -Math.min.apply(null, xs);
        const minDy = -Math.min.apply(null, ys);
        const maxDy = Math.max(0, state.srcCanvas.height - Math.max.apply(null, ys));
        const useDx = Math.min(Math.max(dx, minDx), maxDx);
        const useDy = Math.min(Math.max(dy, minDy), maxDy);
        state.corners.forEach((p, i) => { p.x = start[i].x + 0; p.x = Math.min(Math.max(p.x + useDx, 0), state.srcCanvas.width); p.y = Math.min(Math.max(p.y + useDy, 0), state.srcCanvas.height); });
        // Koreksi: hitung dari posisi awal agar tidak menumpuk.
        const totalDx = state.corners[0].x - start[0].x, totalDy = state.corners[0].y - start[0].y;
        state.corners.forEach((p, i) => { p.x = start[i].x + totalDx; p.y = start[i].y + totalDy; });
        drawCropOverlay();
      };
      const up = (ev) => {
        els.cropWrap.removeEventListener('pointermove', move);
        els.cropWrap.removeEventListener('pointerup', up);
        els.cropWrap.removeEventListener('pointercancel', up);
        maybeRefreshWarp();
      };
      els.cropWrap.addEventListener('pointermove', move);
      els.cropWrap.addEventListener('pointerup', up);
      els.cropWrap.addEventListener('pointercancel', up);
    });

    // Putar foto: canvas diputar, sudut kembali ke bingkai penuh.
    function rotateSource(deg) {
      if (!state.srcCanvas.width) { toast('Silakan ambil atau unggah foto terlebih dahulu.'); return; }
      const rad = deg * Math.PI / 180;
      const w = state.srcCanvas.width, h = state.srcCanvas.height;
      const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
      const nw = Math.round(w * cos + h * sin), nh = Math.round(w * sin + h * cos);
      const c = document.createElement('canvas'); c.width = nw; c.height = nh;
      const x = c.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, nw, nh);
      x.translate(nw / 2, nh / 2); x.rotate(rad);
      x.drawImage(state.srcCanvas, -w / 2, -h / 2);
      setSourceFromCanvas(c, state.origBytes, 'Foto diputar');
      toast('Foto telah diputar ' + deg + ' derajat. Titik sudut dikembalikan ke bingkai penuh.');
    }
    els.btnRotateLeft.addEventListener('click', () => rotateSource(-90));
    els.btnRotateRight.addEventListener('click', () => rotateSource(90));
    els.btnRotateFineLeft.addEventListener('click', () => rotateSource(-5));
    els.btnRotateFineRight.addEventListener('click', () => rotateSource(5));

    // Keyboard: panah menggeser sudut, Shift = 1 px, tanpa Shift = 10 px.
    document.querySelectorAll('.handle').forEach((hd) => {
      hd.addEventListener('keydown', (e) => {
        const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (!map[e.key] || !state.corners) return;
        e.preventDefault();
        const step = e.shiftKey ? 1 : 10;
        const idx = Number(hd.dataset.i);
        const dx = map[e.key][0] * step, dy = map[e.key][1] * step;
        state.corners[idx].x = Math.min(Math.max(state.corners[idx].x + dx, 0), state.srcCanvas.width);
        state.corners[idx].y = Math.min(Math.max(state.corners[idx].y + dy, 0), state.srcCanvas.height);
        drawCropOverlay();
      });
    });


    /* ================= OPENCV AUTO-CROP ================= */
    let cvReady = false;
    if (els.opencvScript) {
      els.opencvScript.addEventListener('error', () => {
        clearInterval(cvPoll);
        els.cvStatus.textContent = 'OpenCV.js tidak berhasil dimuat dari jaringan CDN. Pemotongan manual dengan empat titik penanda tetap dapat digunakan.';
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
        els.cvStatus.textContent = 'OpenCV.js tidak berhasil dimuat dari jaringan CDN. Pemotongan manual dengan empat titik penanda tetap dapat digunakan.';
      }
    }, 25000);

    function orderPoints(pts) {
      const sum = pts.map(p => p.x + p.y), diff = pts.map(p => p.x - p.y);
      const tl = pts[sum.indexOf(Math.min.apply(null, sum))];
      const br = pts[sum.indexOf(Math.max.apply(null, sum))];
      const tr = pts[diff.indexOf(Math.max.apply(null, diff))];
      const bl = pts[diff.indexOf(Math.min.apply(null, diff))];
      return [tl, tr, br, bl];
    }
    function runAutoCrop() {
      if (!state.srcCanvas.width) { toast('Silakan ambil atau unggah foto terlebih dahulu.'); return false; }
      if (!cvReady) { toast('OpenCV belum siap. Anda dapat mengatur empat titik penanda secara manual.'); return false; }
      els.btnAutoCrop.click();
      return true;
    }
    // Deteksi sudut halaman pada canvas mana pun, dipakai crop manual
    // dan upload banyak foto. Mengembalikan 4 sudut terurut, atau null
    // bila tepi halaman tidak ditemukan jelas.
    function detectCorners(srcCanvas) {
      if (!srcCanvas || !srcCanvas.width || !cvReady) return null;
      const mats = [];
      const track = (m) => { mats.push(m); return m; };
      try {
        const sw = srcCanvas.width, sh = srcCanvas.height;
        const detScale = Math.min(1, 1000 / Math.max(sw, sh));
        const dw = Math.max(2, Math.round(sw * detScale)), dh = Math.max(2, Math.round(sh * detScale));
        const small = document.createElement('canvas'); small.width = dw; small.height = dh;
        small.getContext('2d').drawImage(srcCanvas, 0, 0, dw, dh);
        const src = track(cv.imread(small));
        const gray = track(new cv.Mat());
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
        // Ambang Canny adaptif dari median intensitas (tahan terhadap foto gelap/terang).
        const hist = new Array(256).fill(0);
        const gdata = gray.data;
        for (let i = 0; i < gdata.length; i += 4) hist[gdata[i]]++;
        let acc = 0, median = 127;
        const half = gdata.length / 4 / 2;
        for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= half) { median = i; break; } }
        const lo = Math.max(0, Math.round(0.66 * median));
        const hi = Math.min(255, Math.round(1.33 * median));
        const blur = track(new cv.Mat());
        cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
        const edges = track(new cv.Mat());
        cv.Canny(blur, edges, lo, hi);
        const kernel = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3)));
        cv.dilate(edges, edges, kernel);
        const contours = track(new cv.MatVector());
        const hier = track(new cv.Mat());
        cv.findContours(edges, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
        let best = null, bestArea = 0;
        const tryContour = (cnt) => {
          const area = cv.contourArea(cnt);
          if (area <= bestArea) return;
          const peri = cv.arcLength(cnt, true);
          const approx = track(new cv.Mat());
          cv.approxPolyDP(cnt, approx, 0.02 * peri, true);
          if (approx.rows === 4) {
            const pts = [];
            for (let j = 0; j < 4; j++) pts.push({ x: approx.data32S[j * 2], y: approx.data32S[j * 2 + 1] });
            best = pts; bestArea = area;
          }
        };
        for (let i = 0; i < contours.size(); i++) {
          const cnt = contours.get(i);
          try { tryContour(cnt); } finally { cnt.delete(); }
        }
        if (!best) {
          // Cadangan: convex hull dari kontur terbesar, lalu minAreaRect.
          let big = null, bigArea = 0;
          for (let i = 0; i < contours.size(); i++) {
            const cnt = contours.get(i);
            const a = cv.contourArea(cnt);
            if (a > bigArea) { if (big) big.delete(); big = cnt; bigArea = a; } else cnt.delete();
          }
          if (big) {
            try {
              const hull = track(new cv.Mat());
              cv.convexHull(big, hull, false, true);
              const peri = cv.arcLength(hull, true);
              const approx = track(new cv.Mat());
              cv.approxPolyDP(hull, approx, 0.02 * peri, true);
              if (approx.rows === 4) {
                const pts = [];
                for (let j = 0; j < 4; j++) pts.push({ x: approx.data32S[j * 2], y: approx.data32S[j * 2 + 1] });
                best = pts; bestArea = bigArea;
              }
              if (!best) {
                const rect = cv.minAreaRect(big);
                const box = track(cv.RotatedRect.points(rect));
                best = [];
                for (let j = 0; j < 4; j++) best.push({ x: box.data32F[j * 2], y: box.data32F[j * 2 + 1] });
                bestArea = bigArea;
              }
            } finally { big.delete(); }
          }
        }
        if (best && bestArea > dw * dh * 0.15) {
          return orderPoints(best.map((p) => ({ x: p.x / detScale, y: p.y / detScale })));
        }
        return null;
      } catch (err) {
        return null;
      } finally {
        for (const m of mats) { try { m.delete(); } catch (e) {} }
      }
    }
    els.btnAutoCrop.addEventListener('click', () => {
      if (!state.srcCanvas.width) { toast('Silakan ambil atau unggah foto terlebih dahulu.'); return; }
      if (!cvReady) { toast('OpenCV belum siap. Anda dapat mengatur empat titik penanda secara manual.'); return; }
      const found = detectCorners(state.srcCanvas);
      if (found) {
        state.corners = found;
        drawCropOverlay();
        els.cropStatus.textContent = 'Sudut halaman terdeteksi secara otomatis. Anda dapat menggeser titik penanda apabila posisinya belum tepat.';
        toast('Sudut halaman berhasil terdeteksi. Silakan periksa titik penanda, kemudian terapkan pemotongan dan pelurusan.');
      } else {
        els.cropStatus.textContent = 'Sudut halaman belum terdeteksi dengan jelas. Silakan geser empat titik penanda secara manual.';
        toast('Tepi halaman tidak terdeteksi dengan jelas. Silakan geser empat titik penanda secara manual.');
      }
    });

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

    function warpPerspectiveCv(srcCanvas, corners) {
      // Jalur cepat dan tajam lewat OpenCV; null kalau gagal agar fallback JS dipakai.
      if (!cvReady) return null;
      let W = Math.round(Math.max(dist(corners[0], corners[1]), dist(corners[3], corners[2])));
      let H = Math.round(Math.max(dist(corners[0], corners[3]), dist(corners[1], corners[2])));
      const cap = 2400, s = Math.min(1, cap / Math.max(W, H));
      W = Math.max(2, Math.round(W * s)); H = Math.max(2, Math.round(H * s));
      const mats = [];
      try {
        const src = cv.imread(srcCanvas); mats.push(src);
        const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [corners[0].x, corners[0].y, corners[1].x, corners[1].y, corners[2].x, corners[2].y, corners[3].x, corners[3].y]); mats.push(srcPts);
        const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]); mats.push(dstPts);
        const M = cv.getPerspectiveTransform(srcPts, dstPts); mats.push(M);
        const dst = new cv.Mat(); mats.push(dst);
        cv.warpPerspective(src, dst, M, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
        const out = document.createElement('canvas'); out.width = W; out.height = H;
        cv.imshow(out, dst);
        return out;
      } catch (e) { return null; }
      finally { for (const m of mats) { try { m.delete(); } catch (e2) {} } }
    }
    function warpPerspective(srcCanvas, corners) {
      const cvOut = warpPerspectiveCv(srcCanvas, corners);
      if (cvOut) return cvOut;
      let W = Math.round(Math.max(dist(corners[0], corners[1]), dist(corners[3], corners[2])));
      let H = Math.round(Math.max(dist(corners[0], corners[3]), dist(corners[1], corners[2])));
      const cap = 2400, s = Math.min(1, cap / Math.max(W, H));
      W = Math.max(2, Math.round(W * s)); H = Math.max(2, Math.round(H * s));
      const dst = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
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
          const sx = (Hm[0] * x + Hm[1] * y + Hm[2]) / w;
          const sy = (Hm[3] * x + Hm[4] * y + Hm[5]) / w;
          const o = (y * W + x) * 4;
          if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) { od[o + 3] = 255; continue; }
          const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
          const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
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
          if (els.btnSavePage) els.btnSavePage.disabled = false;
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
    // Halaman tersimpan hanya sebagai JPEG dataURL kecil di memori tab,
    // tidak pernah ke localStorage dan tidak diunggah ke mana pun.
    // Batas 100 halaman supaya memori HP tidak habis di tengah pindai.
    const MAX_PAGES = 100;
    function renderPageList() {
      const n = state.pages.length;
      if (els.pageCount) els.pageCount.textContent = n + ' halaman';
      if (els.pageListEmpty) els.pageListEmpty.hidden = n > 0;
      if (els.btnClearPages) els.btnClearPages.disabled = n === 0 || state.multiBusy;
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
          const img = document.createElement('img');
          img.src = pg.dataUrl;
          img.alt = 'Halaman ' + (i + 1);
          const num = document.createElement('div');
          num.className = 'page-num';
          num.textContent = 'Halaman ' + (i + 1);
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'page-del';
          del.textContent = 'Hapus';
          del.setAttribute('aria-label', 'Hapus halaman ' + (i + 1));
          del.addEventListener('click', () => {
            state.pages.splice(i, 1);
            renderPageList();
            toast('Halaman ' + (i + 1) + ' telah dihapus dari daftar.');
          });
          item.appendChild(img); item.appendChild(num); item.appendChild(del);
          els.pageList.appendChild(item);
        });
      }
      if (n > 0) {
        els.cardCapture.classList.add('done');
        if (els.btnDlPdf) els.btnDlPdf.disabled = false;
      }
      updateProgress();
    }
    // Simpan satu canvas hasil luruskan sebagai halaman: kecilkan ke
    // lebar maks 1600px, JPEG kualitas 0,8, cukup tajam untuk OCR dan PDF.
    function addPageFromCanvas(canvas) {
      if (state.pages.length >= MAX_PAGES) return false;
      const maxW = 1600;
      const s = Math.min(1, maxW / canvas.width);
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(canvas.width * s));
      out.height = Math.max(1, Math.round(canvas.height * s));
      out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height);
      const dataUrl = out.toDataURL('image/jpeg', 0.8);
      out.width = 0; out.height = 0;
      state.pages.push({ dataUrl, w: Math.max(1, Math.round(canvas.width * s)), h: Math.max(1, Math.round(canvas.height * s)) });
      renderPageList();
      return true;
    }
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
          if (addPageFromCanvas(warped)) added++; else skippedCap++;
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
        renderPageList();
        refreshOutputs();
        toast('Seluruh halaman telah dihapus dari daftar.');
      });
    }
    // Jalur kamera berurutan: simpan halaman yang sudah lurus, lalu
    // kosongkan Bab 1 dan Bab 2 supaya siap foto halaman berikutnya.
    function resetForNextPhoto() {
      state.warpColor = null; state.warpBw = null; state.warpAdj = null;
      state.origBytes = 0; state.origLabel = '-'; state.corners = null;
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
        if (!state.warpColor) { toast('Silakan luruskan foto terlebih dahulu sebelum menyimpan halaman.'); return; }
        if (state.pages.length >= MAX_PAGES) {
          toast('Daftar halaman telah mencapai batas maksimum ' + MAX_PAGES + ' halaman. Silakan hapus sebagian halaman atau proses daftar yang tersedia terlebih dahulu.');
          return;
        }
        addPageFromCanvas(state.warpAdj || state.warpColor);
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
        if (!addPageFromCanvas(warped)) {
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
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan periksa koneksi Anda, kemudian coba kembali.'); return; }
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
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan periksa koneksi Anda, kemudian coba kembali.'); return; }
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
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan periksa koneksi Anda, kemudian coba kembali.'); return; }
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
      if (typeof Tesseract === 'undefined') { toast('Pustaka OCR (Tesseract.js) belum berhasil dimuat. Silakan periksa koneksi Anda, kemudian coba kembali.'); return; }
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
          sections.push('--- Halaman ' + (i + 1) + ' ---\n' + (text || '(Halaman ini tidak berhasil dibaca)'));
          els.ocrText.value = sections.join('\n\n');
          await tick();
        }
        els.ocrProgressBar.style.width = '100%';
        const combined = sections.join('\n\n');
        const meanConf = confCount ? Math.round(confSum / confCount) : 0;
        state.ocrConfidence = confCount ? meanConf : null;
        els.ocrText.value = combined;
        els.ocrText.scrollTop = 0;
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
          updateShareAvailability();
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
      // Daftar Halaman terisi: satu gambar halaman per halaman PDF, pas A4.
      if (state.pages.length) {
        const m = 36, maxW = pageW - m * 2, maxH = pageH - m * 2 - 18;
        state.pages.forEach((pg, i) => {
          if (i > 0) doc.addPage();
          const s = Math.min(maxW / pg.w, maxH / pg.h);
          const wPt = pg.w * s, hPt = pg.h * s;
          doc.addImage(pg.dataUrl, 'JPEG', (pageW - wPt) / 2, m, wPt, hPt);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(120);
          doc.text('Dipindai oleh ' + name + ' · LensaTeks · Halaman ' + (i + 1) + ' dari ' + state.pages.length, m, pageH - 24);
          doc.setTextColor(0);
        });
        doc.save('lensateks-halaman.pdf');
        toast('Berkas PDF berisi ' + state.pages.length + ' halaman telah dibuat dengan penanda nama pemindai.');
        return;
      }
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
      const footer = () => {
        doc.setFontSize(9); doc.setTextColor(120);
        doc.text('Dipindai oleh ' + name + ' · LensaTeks', margin, pageH - 30);
        doc.setTextColor(0);
      };
      lines.forEach((ln) => {
        if (y > pageH - margin) { footer(); doc.addPage(); y = margin; }
        doc.text(ln, margin, y); y += 16.5;
      });
      footer();
      doc.save('lensateks-teks.pdf');
      toast('Berkas PDF telah dibuat dengan penanda nama pemindai.');
    });

    /* ================= JARINGAN + DISTRIBUSI ================= */
    function classifyNetwork() {
      if (!navigator.onLine) return 'off';
      const c = navigator.connection;
      const slowType = c && (c.effectiveType === 'slow-2g' || c.effectiveType === '2g' || c.effectiveType === '3g');
      const slowPing = state.lastPing != null && state.lastPing > 600;
      const fastPing = state.lastPing != null && state.lastPing <= 600;
      if (slowType || slowPing) return 'slow';
      if (fastPing) return 'good';
      if (c && c.effectiveType === '4g') return 'good';
      return 'unknown';
    }
    function renderNetwork() {
      const c = navigator.connection;
      const online = navigator.onLine;
      els.kvOnline.textContent = online ? 'Terhubung' : 'Tidak terhubung';
      els.kvType.textContent = !online ? 'Tidak terhubung' : (c && c.effectiveType ? c.effectiveType.toUpperCase() : 'Tidak tersedia pada peramban ini');
      els.kvDown.textContent = !online ? '-' : (c && c.downlink ? '~' + c.downlink + ' Mbps' : '-');
      els.kvPing.textContent = state.lastPing != null ? Math.round(state.lastPing) + ' ms' : 'Belum diuji';
      const cls = classifyNetwork();
      state.netClass = cls;
      els.netChip.className = 'net-chip ' + (cls === 'good' ? 'good' : cls === 'slow' ? 'slow' : cls === 'off' ? 'off' : '');
      els.netChipText.textContent =
        cls === 'good' ? 'Jaringan stabil' :
        cls === 'slow' ? 'Jaringan lambat · mode teks' :
        cls === 'off' ? 'Tidak terhubung' : 'Jaringan belum diuji';
      els.decisionBox.className = 'decision ' + (cls === 'good' ? 'good' : cls === 'slow' ? 'slow' : cls === 'off' ? 'off' : 'good');
      if (cls === 'off') {
        els.decisionTitle.textContent = 'Tidak terhubung: hasil belum dapat dikirim';
        els.decisionText.textContent = 'Silakan unduh berkas .txt dan .jpg ke perangkat Anda, kemudian kirimkan setelah koneksi tersedia. Ukuran berkas teks berada pada kisaran kilobyte.';
      } else if (cls === 'slow') {
        els.decisionTitle.textContent = 'Mode hemat aktif: hanya teks yang dikirim';
        els.decisionText.textContent = 'Berdasarkan kondisi jaringan, JPEG cadangan tidak disertakan. Berkas teks sebesar ' + (els.ocrText.value.trim() ? fmtBytes(new Blob([buildTxt()]).size) : 'beberapa kilobyte') + ' akan dikirim agar proses transfer tetap ringan.';
      } else if (cls === 'good') {
        els.decisionTitle.textContent = 'Jaringan stabil: paket lengkap dapat dikirim';
        els.decisionText.textContent = 'Teks hasil OCR dan JPEG cadangan akan dikirim secara bersamaan ketika Anda memilih Bagikan Hasil.';
      } else {
        els.decisionTitle.textContent = 'Uji jaringan untuk menentukan metode pengiriman';
        els.decisionText.textContent = 'Sistem akan mengukur latensi, kemudian memilih pengiriman teks saja untuk jaringan lambat atau teks beserta JPEG untuk jaringan stabil.';
      }
      updateShareAvailability();
    }
    function updateShareAvailability() { /* btnShare mengikuti ketersediaan teks */ updateTextStatsSoft(); }
    function updateTextStatsSoft() { els.btnShare.disabled = !els.ocrText.value.trim(); }

    els.btnPing.addEventListener('click', async () => {
      els.btnPing.disabled = true;
      els.btnPing.textContent = 'Mengukur latensi…';
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const t0 = performance.now();
      try {
        await fetch('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/package.json', { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
        state.lastPing = performance.now() - t0;
        toast('Latensi jaringan: ' + Math.round(state.lastPing) + ' ms.');
      } catch (e) {
        state.lastPing = null;
        toast('Pengujian latensi belum berhasil. Koneksi Anda mungkin terputus.');
      } finally {
        clearTimeout(timer);
        els.btnPing.disabled = false;
        els.btnPing.textContent = 'Uji Jaringan';
      }
      renderNetwork();
    });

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
      let modeNote = 'teks saja';
      if (state.netClass === 'good' && state.jpegBlob) {
        files.push(new File([state.jpegBlob], 'lensateks-pindai.jpg', { type: 'image/jpeg' }));
        modeNote = 'teks dan JPEG cadangan';
      }
      try {
        if (navigator.canShare && navigator.canShare({ files })) {
          await navigator.share({ files, title: 'Hasil Pemindaian LensaTeks' });
          toast('Paket ' + modeNote + ' telah dibagikan.');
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
    window.addEventListener('online', renderNetwork);
    window.addEventListener('offline', renderNetwork);
    if (navigator.connection && navigator.connection.addEventListener) {
      navigator.connection.addEventListener('change', renderNetwork);
    }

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
    renderNetwork();
    refreshOutputs();
    updateProgress();
