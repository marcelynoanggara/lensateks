'use strict';
    const $ = (id) => document.getElementById(id);
    const els = {
      netChip: $('netChip'), netChipText: $('netChipText'),
      tabScan: $('tabScan'), tabArch: $('tabArch'),
      viewScan: $('viewScan'), viewArch: $('viewArch'),
      btnCamera: $('btnCamera'), btnUpload: $('btnUpload'), btnSample: $('btnSample'),
      fileInput: $('fileInput'), camStage: $('camStage'), camVideo: $('camVideo'),
      btnSnap: $('btnSnap'), btnCamStop: $('btnCamStop'),
      cropStage: $('cropStage'), cropWrap: $('cropWrap'), srcImg: $('srcImg'),
      cropPoly: $('cropPoly'), cvStatus: $('cvStatus'),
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
      toast: $('toast')
    };

    const state = {
      stream: null,
      srcCanvas: document.createElement('canvas'), // foto asli resolusi penuh
      origBytes: 0,
      origLabel: '—',
      corners: null,          // [{x,y}x4] koordinat natural: TL TR BR BL
      warpColor: null,        // canvas hasil luruskan (warna)
      warpBw: null,           // canvas hasil luruskan (hitam putih)
      viewMode: 'color',
      jpegBlob: null,
      lastPing: null,
      netClass: 'unknown'     // 'good' | 'slow' | 'off'
    };

    let toastTimer = null;
    function toast(msg) {
      els.toast.textContent = msg;
      els.toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3200);
    }
    function fmtBytes(n) {
      if (n == null || isNaN(n)) return '—';
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace('.', ',') + ' KB';
      return (n / (1024 * 1024)).toFixed(2).replace('.', ',') + ' MB';
    }
    function pctSaved(orig, now) {
      if (!orig || now == null) return '';
      const p = Math.max(0, Math.round((1 - now / orig) * 100));
      return '<span class="save-badge">hemat ' + p + '%</span>';
    }

    /* ================= TABS ================= */
    function showView(which) {
      const scan = which === 'scan';
      els.viewScan.hidden = !scan;
      els.viewArch.hidden = scan;
      els.tabScan.setAttribute('aria-selected', scan ? 'true' : 'false');
      els.tabArch.setAttribute('aria-selected', scan ? 'false' : 'true');
      window.scrollTo({ top: 0 });
    }
    els.tabScan.addEventListener('click', () => showView('scan'));
    els.tabArch.addEventListener('click', () => showView('arch'));

    /* ================= SUMBER FOTO ================= */
    function setSourceFromCanvas(canvas, bytes, label) {
      state.srcCanvas.width = canvas.width;
      state.srcCanvas.height = canvas.height;
      state.srcCanvas.getContext('2d').drawImage(canvas, 0, 0);
      state.origBytes = bytes;
      state.origLabel = label;
      state.srcCanvas.toBlob((b) => {
        if (b) els.srcImg.src = URL.createObjectURL(b);
      }, 'image/png');
      resetCorners();
      els.cropStage.hidden = false;
      state.warpColor = null; state.warpBw = null;
      els.warpStage.hidden = true;
      els.btnWarp.disabled = false;
      els.btnOcr.disabled = true;
      els.cardCapture.classList.add('done');
      els.statusCapture.textContent = label + ' · ' + fmtBytes(bytes);
      els.cardProcess.classList.remove('done');
      els.statusProcess.textContent = 'Siap diluruskan';
      els.cardOcr.classList.remove('done');
      els.statusOcr.textContent = 'Menunggu hasil luruskan';
      refreshOutputs();
    }

    els.btnUpload.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', () => {
      const f = els.fileInput.files && els.fileInput.files[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        setSourceFromCanvas(c, f.size, 'Foto unggahan');
      };
      img.onerror = () => toast('Berkas itu tidak bisa dibaca sebagai gambar.');
      img.src = url;
      els.fileInput.value = '';
    });

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('Browser ini tidak memberi akses kamera. Pakai Unggah Foto.');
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
        toast('Kamera tidak bisa dibuka (izin ditolak atau tidak ada kamera). Pakai Unggah Foto atau Foto Contoh.');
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
      if (!v.videoWidth) { toast('Kamera belum siap.'); return; }
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      c.toBlob((b) => {
        stopCamera();
        setSourceFromCanvas(c, b ? b.size : 0, 'Foto kamera');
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
      wrapText(x, 'BAB 4 — PENGOLAHAN CITRA DIGITAL', tx, ty, tw, 52); ty += 120;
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
      x.fillText('Sistem Multimedia — bahan bacaan contoh untuk LensaTeks', tx, ph / 2 - 74);
      x.restore();
      // sudut halaman hasil rotasi, untuk default crop
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const rot = (px, py) => ({ x: cx + px * cos - py * sin, y: cy + px * sin + py * cos });
      const corners = [rot(-pw / 2, -ph / 2), rot(pw / 2, -ph / 2), rot(pw / 2, ph / 2), rot(-pw / 2, ph / 2)];
      c.toBlob((b) => {
        setSourceFromCanvas(c, b ? b.size : 0, 'Foto contoh');
        state.corners = corners;
        drawCropOverlay();
        els.cropStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast('Foto contoh dimuat. Coba Deteksi Sudut Otomatis, lalu Terapkan Crop.');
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

    function drawCropOverlay() {
      if (!state.corners) return;
      const w = state.srcCanvas.width, h = state.srcCanvas.height;
      els.cropPoly.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      els.cropPoly.setAttribute('points', state.corners.map(p => p.x + ',' + p.y).join(' '));
      document.querySelectorAll('.handle').forEach((hd) => {
        const p = state.corners[Number(hd.dataset.i)];
        hd.style.left = (p.x / w * 100) + '%';
        hd.style.top = (p.y / h * 100) + '%';
      });
    }
    els.srcImg.addEventListener('load', drawCropOverlay);

    document.querySelectorAll('.handle').forEach((hd) => {
      hd.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        hd.setPointerCapture(e.pointerId);
        const idx = Number(hd.dataset.i);
        const rect = els.srcImg.getBoundingClientRect();
        const move = (ev) => {
          const nx = (ev.clientX - rect.left) / rect.width * state.srcCanvas.width;
          const ny = (ev.clientY - rect.top) / rect.height * state.srcCanvas.height;
          state.corners[idx].x = Math.min(Math.max(nx, 0), state.srcCanvas.width);
          state.corners[idx].y = Math.min(Math.max(ny, 0), state.srcCanvas.height);
          drawCropOverlay();
        };
        const up = () => {
          hd.removeEventListener('pointermove', move);
          hd.removeEventListener('pointerup', up);
          hd.removeEventListener('pointercancel', up);
        };
        hd.addEventListener('pointermove', move);
        hd.addEventListener('pointerup', up);
        hd.addEventListener('pointercancel', up);
      });
    });

    /* ================= OPENCV AUTO-CROP ================= */
    let cvReady = false;
    const cvPoll = setInterval(() => {
      if (typeof cv !== 'undefined' && cv && typeof cv.Mat === 'function') {
        cvReady = true;
        els.cvStatus.textContent = 'OpenCV.js: siap. Deteksi tepi Canny + kontur terbesar aktif.';
        clearInterval(cvPoll);
      }
    }, 600);
    setTimeout(() => {
      if (!cvReady) {
        clearInterval(cvPoll);
        els.cvStatus.textContent = 'OpenCV.js: tidak termuat (jaringan CDN). Crop manual dengan empat titik tetap berfungsi penuh.';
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
    els.btnAutoCrop.addEventListener('click', () => {
      if (!state.srcCanvas.width) { toast('Ambil foto dulu.'); return; }
      if (!cvReady) { toast('OpenCV belum siap. Atur empat titik secara manual, hasilnya sama.'); return; }
      try {
        const src = cv.imread(state.srcCanvas);
        const gray = new cv.Mat();
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
        const blur = new cv.Mat();
        cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
        const edges = new cv.Mat();
        cv.Canny(blur, edges, 50, 150);
        const contours = new cv.MatVector();
        const hier = new cv.Mat();
        cv.findContours(edges, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
        let best = null, bestArea = 0;
        for (let i = 0; i < contours.size(); i++) {
          const cnt = contours.get(i);
          const area = cv.contourArea(cnt);
          if (area > bestArea) {
            const peri = cv.arcLength(cnt, true);
            const approx = new cv.Mat();
            cv.approxPolyDP(cnt, approx, 0.02 * peri, true);
            if (approx.rows === 4) {
              const pts = [];
              for (let j = 0; j < 4; j++) pts.push({ x: approx.data32S[j * 2], y: approx.data32S[j * 2 + 1] });
              best = pts; bestArea = area;
            }
            approx.delete();
          }
          cnt.delete();
        }
        src.delete(); gray.delete(); blur.delete(); edges.delete(); contours.delete(); hier.delete();
        if (best && bestArea > state.srcCanvas.width * state.srcCanvas.height * 0.15) {
          state.corners = orderPoints(best);
          drawCropOverlay();
          toast('Sudut halaman terdeteksi. Periksa titiknya, lalu Terapkan Crop.');
        } else {
          toast('Tepi halaman tidak ditemukan jelas. Geser empat titik secara manual.');
        }
      } catch (err) {
        toast('Deteksi otomatis gagal. Crop manual tetap bisa dipakai.');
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

    function warpPerspective(srcCanvas, corners) {
      let W = Math.round(Math.max(dist(corners[0], corners[1]), dist(corners[3], corners[2])));
      let H = Math.round(Math.max(dist(corners[0], corners[3]), dist(corners[1], corners[2])));
      const cap = 1600, s = Math.min(1, cap / Math.max(W, H));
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

    function makeBw(src) {
      const w = src.width, h = src.height;
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      ctx.drawImage(src, 0, 0);
      const img = ctx.getImageData(0, 0, w, h), d = img.data;
      const gray = new Uint8ClampedArray(w * h);
      let min = 255, max = 0;
      for (let i = 0; i < w * h; i++) {
        const g = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
        gray[i] = g;
        if (g < min) min = g;
        if (g > max) max = g;
      }
      // rentangkan kontras, lalu ambang Otsu
      const range = Math.max(1, max - min);
      const hist = new Array(256).fill(0);
      for (let i = 0; i < gray.length; i++) {
        gray[i] = Math.round((gray[i] - min) / range * 255);
        hist[gray[i]]++;
      }
      const total = gray.length;
      let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
      let sumB = 0, wB = 0, bestVar = 0, thr = 127;
      for (let t = 0; t < 256; t++) {
        wB += hist[t]; if (!wB) continue;
        const wF = total - wB; if (!wF) break;
        sumB += t * hist[t];
        const mB = sumB / wB, mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > bestVar) { bestVar = between; thr = t; }
      }
      for (let i = 0; i < gray.length; i++) {
        const v = gray[i] > thr ? 255 : 0;
        d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return out;
    }

    function renderWarpPreview() {
      const src = state.viewMode === 'bw' ? state.warpBw : state.warpColor;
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

    els.btnWarp.addEventListener('click', () => {
      if (!state.corners) { toast('Ambil foto dulu.'); return; }
      els.btnWarp.disabled = true;
      els.btnWarp.textContent = 'Meluruskan…';
      setTimeout(() => {
        try {
          state.warpColor = warpPerspective(state.srcCanvas, state.corners);
          state.warpBw = makeBw(state.warpColor);
          els.warpStage.hidden = false;
          renderWarpPreview();
          els.cardProcess.classList.add('done');
          els.statusProcess.textContent = 'Lurus · ' + state.warpColor.width + '×' + state.warpColor.height + ' px';
          els.btnOcr.disabled = false;
          els.statusOcr.textContent = 'Siap di-OCR';
          els.warpStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
          refreshOutputs();
        } catch (e) {
          toast('Pelurusan gagal. Coba atur ulang titik sudutnya.');
        }
        els.btnWarp.disabled = false;
        els.btnWarp.textContent = 'Terapkan Crop & Luruskan';
      }, 30);
    });

    /* ================= OCR (TESSERACT) ================= */
    els.btnOcr.addEventListener('click', async () => {
      if (!state.warpBw) { toast('Luruskan foto dulu sebelum OCR.'); return; }
      if (typeof Tesseract === 'undefined') { toast('Library OCR (Tesseract.js) belum termuat. Cek koneksi lalu coba lagi.'); return; }
      els.btnOcr.disabled = true;
      els.ocrProgressWrap.hidden = false;
      els.ocrProgressLabel.hidden = false;
      els.ocrProgressBar.style.width = '0%';
      els.ocrProgressLabel.textContent = 'Menyiapkan mesin OCR…';
      try {
        const worker = await Tesseract.createWorker('ind+eng', 1, {
          logger: (m) => {
            if (m.status === 'recognizing text') {
              const p = Math.round((m.progress || 0) * 100);
              els.ocrProgressBar.style.width = p + '%';
              els.ocrProgressLabel.textContent = 'Membaca teks… ' + p + '%';
            } else if (m.status) {
              els.ocrProgressLabel.textContent = 'Status: ' + m.status;
            }
          }
        });
        const result = await worker.recognize(state.warpBw);
        await worker.terminate();
        const text = (result.data.text || '').replace(/\n{3,}/g, '\n\n').trim();
        els.ocrText.value = text;
        els.cardOcr.classList.add('done');
        els.statusOcr.textContent = text ? 'OCR selesai' : 'Tidak ada teks terbaca';
        toast(text ? 'OCR selesai. Teks bisa disunting.' : 'Tidak ada teks yang terbaca dari foto ini.');
      } catch (e) {
        toast('OCR gagal berjalan. Coba lagi, atau pakai foto yang lebih terang.');
      }
      els.ocrProgressWrap.hidden = true;
      els.ocrProgressLabel.hidden = true;
      els.btnOcr.disabled = false;
      updateTextStats();
      refreshOutputs();
    });

    function updateTextStats() {
      const t = els.ocrText.value;
      const words = t.trim() ? t.trim().split(/\s+/).length : 0;
      els.statChars.textContent = t.length + ' karakter';
      els.statWords.textContent = words + ' kata';
      els.btnCopyText.disabled = !t;
      els.btnShare.disabled = !t;
      updateMailto();
    }
    els.ocrText.addEventListener('input', () => { updateTextStats(); refreshOutputs(); });
    els.btnCopyText.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(els.ocrText.value); toast('Teks tersalin.'); }
      catch (e) { els.ocrText.select(); document.execCommand('copy'); toast('Teks tersalin.'); }
    });

    /* ================= WATERMARK + EKSPOR ================= */
    function scannerLabel() {
      const n = els.scannerName.value.trim();
      return n || '(nama pemindai belum diisi)';
    }
    function dateLabel() {
      return new Date().toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' });
    }
    function buildTxt() {
      const name = scannerLabel();
      const bar = '='.repeat(46);
      return bar + '\n' +
        'LENSATEKS — HASIL PINDAI\n' +
        'Dipindai oleh: ' + name + '\n' +
        'Tanggal: ' + dateLabel() + '\n' +
        bar + '\n\n' +
        els.ocrText.value.trim() + '\n\n' +
        bar + '\n' +
        'Dokumen hasil digitisasi LensaTeks. Watermark nama\n' +
        'pemindai disisipkan otomatis untuk menandai kepemilikan\n' +
        'dan mencegah penyebaran massal tanpa izin.\n';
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
    function refreshOutputs() {
      if (refreshQueued) return;
      refreshQueued = true;
      requestAnimationFrame(() => {
        refreshQueued = false;
        els.sizeOrig.innerHTML = state.origBytes ? fmtBytes(state.origBytes) : '—';
        const txt = els.ocrText.value.trim() ? buildTxt() : null;
        const txtBytes = txt ? new Blob([txt], { type: 'text/plain;charset=utf-8' }).size : null;
        els.sizeTxt.innerHTML = txtBytes != null ? fmtBytes(txtBytes) : '—';
        els.statTxtSize.textContent = 'teks: ' + (txtBytes != null ? fmtBytes(txtBytes) : '0 KB');
        els.btnDlTxt.disabled = !txt;
        els.btnDlPdf.disabled = !txt;
        const jc = buildJpegCanvas();
        if (!jc) {
          state.jpegBlob = null;
          els.sizeJpeg.textContent = '—';
          els.sizeTotal.textContent = '—';
          els.btnDlJpeg.disabled = true;
          return;
        }
        jc.toBlob((b) => {
          state.jpegBlob = b;
          const jb = b ? b.size : null;
          els.sizeJpeg.innerHTML = jb != null ? fmtBytes(jb) + pctSaved(state.origBytes, jb) : '—';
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
      if (!window.jspdf || !window.jspdf.jsPDF) { toast('Library PDF (jsPDF) belum termuat. Coba lagi sebentar.'); return; }
      const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
      const name = scannerLabel();
      const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
      const margin = 56, maxW = pageW - margin * 2;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
      doc.text('LENSATEKS — HASIL PINDAI', margin, margin);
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
      toast('PDF dibuat dengan watermark nama pemindai.');
    });

    /* ================= JARINGAN + DISTRIBUSI ================= */
    function classifyNetwork() {
      if (!navigator.onLine) return 'off';
      const c = navigator.connection;
      const slowType = c && (c.effectiveType === 'slow-2g' || c.effectiveType === '2g' || c.effectiveType === '3g');
      const slowPing = state.lastPing != null && state.lastPing > 600;
      const fastPing = state.lastPing != null && state.lastPing <= 600;
      if (slowType || slowPing) return 'slow';
      if (c || fastPing) return 'good';
      return 'unknown';
    }
    function renderNetwork() {
      const c = navigator.connection;
      const online = navigator.onLine;
      els.kvOnline.textContent = online ? 'Online' : 'Offline';
      els.kvType.textContent = !online ? '— (offline)' : (c && c.effectiveType ? c.effectiveType.toUpperCase() : 'tidak tersedia di browser ini');
      els.kvDown.textContent = !online ? '—' : (c && c.downlink ? '~' + c.downlink + ' Mbps' : '—');
      els.kvPing.textContent = state.lastPing != null ? Math.round(state.lastPing) + ' ms' : 'belum dites';
      const cls = classifyNetwork();
      state.netClass = cls;
      els.netChip.className = 'net-chip ' + (cls === 'good' ? 'good' : cls === 'slow' ? 'slow' : cls === 'off' ? 'off' : '');
      els.netChipText.textContent =
        cls === 'good' ? 'Jaringan stabil' :
        cls === 'slow' ? 'Jaringan lambat · mode teks' :
        cls === 'off' ? 'Offline' : 'Jaringan belum dites';
      els.decisionBox.className = 'decision ' + (cls === 'good' ? 'good' : cls === 'slow' ? 'slow' : cls === 'off' ? 'off' : 'good');
      if (cls === 'off') {
        els.decisionTitle.textContent = 'Offline: hasil tidak bisa dikirim sekarang';
        els.decisionText.textContent = 'Unduh .txt dan .jpg ke perangkat, kirim nanti saat ada sinyal. Ukuran teks hanya hitungan KB.';
      } else if (cls === 'slow') {
        els.decisionTitle.textContent = 'Mode hemat aktif: kirim teks saja';
        els.decisionText.textContent = 'Sesuai logika proposal, JPEG cadangan ditahan. Teks ' + (els.ocrText.value.trim() ? fmtBytes(new Blob([buildTxt()]).size) : 'beberapa KB') + ' terkirim nyaris instan.';
      } else if (cls === 'good') {
        els.decisionTitle.textContent = 'Jaringan stabil: kirim paket lengkap';
        els.decisionText.textContent = 'Teks hasil OCR dan JPEG cadangan dikirim bersamaan saat kamu menekan Bagikan Hasil.';
      } else {
        els.decisionTitle.textContent = 'Tekan Tes Jaringan untuk keputusan kirim';
        els.decisionText.textContent = 'Sistem mengukur latensi, lalu memilih: teks saja (lambat) atau teks + JPEG (stabil).';
      }
      updateShareAvailability();
    }
    function updateShareAvailability() { /* btnShare mengikuti ketersediaan teks */ updateTextStatsSoft(); }
    function updateTextStatsSoft() { els.btnShare.disabled = !els.ocrText.value.trim(); }

    els.btnPing.addEventListener('click', async () => {
      els.btnPing.disabled = true;
      els.btnPing.textContent = 'Mengukur…';
      const times = [];
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        try {
          await fetch('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/package.json', { mode: 'no-cors', cache: 'no-store' });
          times.push(performance.now() - t0);
        } catch (e) { /* abaikan percobaan gagal */ }
      }
      els.btnPing.disabled = false;
      els.btnPing.textContent = 'Tes Jaringan';
      if (times.length) {
        times.sort((a, b) => a - b);
        state.lastPing = times[Math.floor(times.length / 2)];
        toast('Latensi jaringan: ' + Math.round(state.lastPing) + ' ms.');
      } else {
        state.lastPing = null;
        toast('Tes ping gagal. Kemungkinan koneksi terputus.');
      }
      renderNetwork();
    });

    function updateMailto() {
      const t = els.ocrText.value.trim();
      if (!t) { els.btnMailto.setAttribute('aria-disabled', 'true'); els.btnMailto.href = '#'; return; }
      const bodyText = buildTxt();
      const body = bodyText.length > 1800 ? bodyText.slice(0, 1800) + '\n\n[teks dipotong di email — unduh .txt untuk versi lengkap]' : bodyText;
      els.btnMailto.href = 'mailto:?subject=' + encodeURIComponent('Hasil Pindai LensaTeks — ' + scannerLabel()) + '&body=' + encodeURIComponent(body);
      els.btnMailto.removeAttribute('aria-disabled');
    }
    els.scannerName.addEventListener('input', updateMailto);

    els.btnShare.addEventListener('click', async () => {
      const txt = buildTxt();
      const txtFile = new File([txt], 'lensateks-teks.txt', { type: 'text/plain' });
      const files = [txtFile];
      let modeNote = 'teks saja';
      if (state.netClass === 'good' && state.jpegBlob) {
        files.push(new File([state.jpegBlob], 'lensateks-pindai.jpg', { type: 'image/jpeg' }));
        modeNote = 'teks + JPEG cadangan';
      }
      try {
        if (navigator.canShare && navigator.canShare({ files })) {
          await navigator.share({ files, title: 'Hasil Pindai LensaTeks' });
          toast('Paket ' + modeNote + ' dibagikan.');
          return;
        }
        if (navigator.share) {
          await navigator.share({ title: 'Hasil Pindai LensaTeks', text: txt });
          toast('Teks dibagikan.');
          return;
        }
        throw new Error('no-share');
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        toast('Browser ini tidak mendukung bagikan langsung. Pakai tombol Unduh atau Kirim via Email.');
      }
    });

    window.addEventListener('online', renderNetwork);
    window.addEventListener('offline', renderNetwork);
    if (navigator.connection && navigator.connection.addEventListener) {
      navigator.connection.addEventListener('change', renderNetwork);
    }

    /* ================= INIT ================= */
    updateTextStats();
    renderNetwork();
    refreshOutputs();
