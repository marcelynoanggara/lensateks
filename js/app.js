/* =========================================================================
   KONFIGURASI FIREBASE
   Ganti nilai placeholder di bawah ini dengan kredensial proyek Firebase kamu
   (Firebase Console -> Project Settings -> Your apps -> Web app).
   Jika belum diisi, LensaTeks otomatis berjalan dengan Mode Akun Lokal
   (IndexedDB + localStorage) agar semua fitur langsung bisa digunakan.
   ========================================================================= */
const firebaseConfig = {
  apiKey: "AIzaSyBpKS8i3tFipEPdj4Z35E7is9LaetlhWvs",
  authDomain: "lensateks-9ec74.firebaseapp.com",
  projectId: "lensateks-9ec74",
  storageBucket: "lensateks-9ec74.firebasestorage.app",
  messagingSenderId: "1004735252554",
  appId: "1:1004735252554:web:681f1be735cb795cdc3eb3",
  measurementId: "G-SMHMQ4Z4QV"
};

const MAX_FIRESTORE_BASE64_BYTES = 600 * 1024; // 600 KB batas aman string Base64 di dokumen Firestore (< 1 MB)
const MAX_COVER_BASE64_BYTES = 150 * 1024; // 150 KB batas ringan Base64 cover buku (< 400px)
const SCANNER_KEY = 'lensateks_scanner_name';
const LOCAL_SESSION_KEY = 'lensateks_local_session_v1';
const LOCAL_DB_NAME = 'lensateks_local_db';
const LOCAL_DB_VERSION = 2;

function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== 'YOUR_API_KEY' &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== 'YOUR_PROJECT_ID'
  );
}

const fb = {
  ready: false,
  failed: false,
  app: null,
  auth: null,
  db: null,
  googleProvider: null,
  sdk: {}
};

async function initFirebaseModules() {
  if (!isFirebaseConfigured()) {
    fb.ready = false;
    return false;
  }
  if (fb.ready) return true;
  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore')
    ]);
    fb.app = appMod.initializeApp(firebaseConfig);
    fb.auth = authMod.getAuth(fb.app);
    try {
      fb.db = fsMod.initializeFirestore(fb.app, {
        experimentalForceLongPolling: true,
        useFetchStreams: false
      });
    } catch (e) {
      fb.db = fsMod.getFirestore(fb.app);
    }
    fb.googleProvider = new authMod.GoogleAuthProvider();
    fb.googleProvider.setCustomParameters({ prompt: 'select_account' });
    fb.sdk = {
      signInWithPopup: authMod.signInWithPopup,
      signOut: authMod.signOut,
      onAuthStateChanged: authMod.onAuthStateChanged,
      collection: fsMod.collection,
      doc: fsMod.doc,
      setDoc: fsMod.setDoc,
      addDoc: fsMod.addDoc,
      getDocs: fsMod.getDocs,
      deleteDoc: fsMod.deleteDoc,
      query: fsMod.query,
      orderBy: fsMod.orderBy,
      serverTimestamp: fsMod.serverTimestamp
    };
    fb.ready = true;
    fb.failed = false;
    return true;
  } catch (err) {
    fb.failed = true;
    fb.ready = false;
    console.warn('Firebase gagal dimuat, beralih ke Mode Akun Lokal:', err);
    return false;
  }
}

/* =========================================================================
   LAYER PENYIMPANAN LOKAL (INDEXEDDB) UNTUK MODE AKUN LOKAL
   ========================================================================= */
let localDbPromise = null;
const localBlobUrls = new Map();

function openLocalDb() {
  if (localDbPromise) return localDbPromise;
  localDbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB tidak didukung di browser ini.'));
      return;
    }
    const req = window.indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
    req.onupgradeneeded = (ev) => {
      const db = ev.target.result;
      if (!db.objectStoreNames.contains('books')) {
        db.createObjectStore('books', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('pages')) {
        const pageStore = db.createObjectStore('pages', { keyPath: 'id' });
        pageStore.createIndex('by_book', 'bookId', { unique: false });
      }
      if (!db.objectStoreNames.contains('drafts')) {
        db.createObjectStore('drafts', { keyPath: 'uid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka IndexedDB.'));
  });
  return localDbPromise;
}

async function idbGet(storeName, key) {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(storeName) {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetPagesByBook(bookId) {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pages', 'readonly');
    const idx = tx.objectStore('pages').index('by_book');
    const req = idx.getAll(bookId);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, value) {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName, key) {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getLocalBlobUrl(pageId, blob) {
  if (!blob) return '';
  if (localBlobUrls.has(pageId)) return localBlobUrls.get(pageId);
  const url = URL.createObjectURL(blob);
  localBlobUrls.set(pageId, url);
  return url;
}

function revokeLocalBlobUrl(pageId) {
  if (!localBlobUrls.has(pageId)) return;
  URL.revokeObjectURL(localBlobUrls.get(pageId));
  localBlobUrls.delete(pageId);
}

function revokeAllLocalBlobUrls() {
  localBlobUrls.forEach((url) => URL.revokeObjectURL(url));
  localBlobUrls.clear();
}

/* =========================================================================
   REFERENSI ELEMEN DOM
   ========================================================================= */
const $ = (id) => document.getElementById(id);
const els = {
  progressLine: $('progressLine'), progressFill: $('progressFill'),
  // Topbar (hanya tampil setelah login)
  appTopbar: $('appTopbar'), btnBrandHome: $('btnBrandHome'),
  navHome: $('navHome'), navLibrary: $('navLibrary'), navArchive: $('navArchive'),
  btnAdvanced: $('btnAdvanced'), btnLogout: $('btnLogout'),
  userAvatar: $('userAvatar'), userInitial: $('userInitial'), userName: $('userName'),
  // Halaman Utama
  viewAuthGate: $('viewAuthGate'),
  viewHome: $('viewHome'),
  viewLibrary: $('viewLibrary'),
  viewArchive: $('viewArchive'),
  viewScan: $('viewScan'),
  viewBookDetail: $('viewBookDetail'),
  // Halaman 1: Auth Gate
  btnGoogleLogin: $('btnGoogleLogin'), authGateNote: $('authGateNote'),
  // Menu 1: Home / Beranda
  hHomeGreeting: $('hHomeGreeting'), homeSummary: $('homeSummary'),
  btnNewScanHero: $('btnNewScanHero'),
  statTotalBooks: $('statTotalBooks'), statBooksBreakdown: $('statBooksBreakdown'),
  statTotalPages: $('statTotalPages'), statPagesBreakdown: $('statPagesBreakdown'),
  draftBanner: $('draftBanner'), draftBannerSub: $('draftBannerSub'),
  btnOpenDraftDetail: $('btnOpenDraftDetail'),
  homeRecentLabel: $('homeRecentLabel'), btnHomeSeeAllLibrary: $('btnHomeSeeAllLibrary'),
  homeRecentEmpty: $('homeRecentEmpty'), btnHomeEmptyScan: $('btnHomeEmptyScan'),
  homeRecentGrid: $('homeRecentGrid'),
  // Menu 2: Perpustakaan
  btnLibraryNewScan: $('btnLibraryNewScan'), searchBooksInput: $('searchBooksInput'),
  filterAll: $('filterAll'), filterBuku: $('filterBuku'), filterJurnal: $('filterJurnal'),
  libraryCountLabel: $('libraryCountLabel'), btnRefreshLibrary: $('btnRefreshLibrary'),
  libraryEmpty: $('libraryEmpty'), libraryEmptyTitle: $('libraryEmptyTitle'),
  libraryEmptyDesc: $('libraryEmptyDesc'), btnEmptyStartScan: $('btnEmptyStartScan'),
  btnEmptyResetFilter: $('btnEmptyResetFilter'), libraryGrid: $('libraryGrid'),
  // Menu 3: Arsip Gambar
  btnArchiveRefresh: $('btnArchiveRefresh'), archiveBookFilter: $('archiveBookFilter'),
  archiveCountLabel: $('archiveCountLabel'), archiveEmpty: $('archiveEmpty'),
  btnArchiveEmptyScan: $('btnArchiveEmptyScan'), archiveGroups: $('archiveGroups'),
  // Modal Info Buku / Jurnal sebelum scan
  modalBookSetup: $('modalBookSetup'), formBookSetup: $('formBookSetup'),
  setupModeNew: $('setupModeNew'), setupModeExisting: $('setupModeExisting'),
  setupNewFields: $('setupNewFields'), setupExistingFields: $('setupExistingFields'),
  setupTitle: $('setupTitle'), setupCategory: $('setupCategory'), setupAuthor: $('setupAuthor'),
  setupCoverPreview: $('setupCoverPreview'), setupCoverPlaceholder: $('setupCoverPlaceholder'),
  btnSetupCoverCam: $('btnSetupCoverCam'), btnSetupCoverUpload: $('btnSetupCoverUpload'),
  btnSetupCoverClear: $('btnSetupCoverClear'), setupCoverNote: $('setupCoverNote'),
  setupCoverInput: $('setupCoverInput'), setupCoverCamInput: $('setupCoverCamInput'),
  setupExistingSelect: $('setupExistingSelect'), setupExistingHint: $('setupExistingHint'),
  btnStartScanFlow: $('btnStartScanFlow'),
  // Halaman 3: Workspace Scan (Context Bar + Stepper)
  scanContextCategory: $('scanContextCategory'), scanContextText: $('scanContextText'),
  btnChangeScanBook: $('btnChangeScanBook'), btnExitScan: $('btnExitScan'),
  stepNav1: $('stepNav1'), stepNav2: $('stepNav2'), stepNav3: $('stepNav3'),
  cardCapture: $('cardCapture'), cardProcess: $('cardProcess'), cardWorkspace: $('cardWorkspace'),
  statusCapture: $('statusCapture'), statusProcess: $('statusProcess'), statusOcr: $('statusOcr'),
  // Step 1
  btnCamera: $('btnCamera'), btnUpload: $('btnUpload'), btnSample: $('btnSample'),
  fileInput: $('fileInput'), camStage: $('camStage'), camVideo: $('camVideo'),
  btnSnap: $('btnSnap'), btnCamStop: $('btnCamStop'), btnNext1: $('btnNext1'),
  // Step 2
  cropStage: $('cropStage'), cropWrap: $('cropWrap'), srcImg: $('srcImg'),
  cropSvg: $('cropSvg'), cropPoly: $('cropPoly'), cropStatus: $('cropStatus'),
  cropSize: $('cropSize'), cropThumb: $('cropThumb'),
  loupe: $('loupe'), loupeCanvas: $('loupeCanvas'), loupeLabel: $('loupeLabel'),
  gridV1: $('gridV1'), gridV2: $('gridV2'), gridH1: $('gridH1'), gridH2: $('gridH2'),
  btnAutoCrop: $('btnAutoCrop'), btnResetCorners: $('btnResetCorners'),
  btnRotateLeft: $('btnRotateLeft'), btnRotateRight: $('btnRotateRight'),
  btnRotateFineLeft: $('btnRotateFineLeft'), btnRotateFineRight: $('btnRotateFineRight'),
  brightRange: $('brightRange'), brightOut: $('brightOut'),
  contrastRange: $('contrastRange'), contrastOut: $('contrastOut'),
  btnWarp: $('btnWarp'), warpStage: $('warpStage'), warpCanvas: $('warpCanvas'),
  modeColor: $('modeColor'), modeBw: $('modeBw'),
  btnNext2: $('btnNext2'), btnBackToStep1: $('btnBackToStep1'),
  // Step 3 Workspace
  tabOcr: $('tabOcr'), tabSave: $('tabSave'), colOcr: $('colOcr'), colSave: $('colSave'),
  ocrProgressWrap: $('ocrProgressWrap'), ocrProgressBar: $('ocrProgressBar'),
  ocrProgressRow: $('ocrProgressRow'), ocrProgressLabel: $('ocrProgressLabel'),
  btnOcrCancel: $('btnOcrCancel'),
  ocrText: $('ocrText'), statChars: $('statChars'), statWords: $('statWords'), statTxtSize: $('statTxtSize'),
  btnCopyText: $('btnCopyText'), btnDlTxt: $('btnDlTxt'), btnDlPdf: $('btnDlPdf'),
  btnCompressSettings: $('btnCompressSettings'),
  compressedPreview: $('compressedPreview'), compressionInfo: $('compressionInfo'),
  saveTargetCategory: $('saveTargetCategory'), saveTargetTitle: $('saveTargetTitle'),
  saveTargetAuthor: $('saveTargetAuthor'), pageNumberInput: $('pageNumberInput'),
  btnSaveToCloud: $('btnSaveToCloud'), saveCloudHint: $('saveCloudHint'),
  postSaveActions: $('postSaveActions'), postSaveTitle: $('postSaveTitle'), postSaveSub: $('postSaveSub'),
  btnPostSaveNext: $('btnPostSaveNext'), btnPostSaveViewBook: $('btnPostSaveViewBook'),
  btnBackToStep2: $('btnBackToStep2'),
  // Halaman 4: Mode Baca Buku Digital (E-Reader)
  btnDetailBackHome: $('btnDetailBackHome'), btnDetailRefresh: $('btnDetailRefresh'),
  bookDetailCoverWrap: $('bookDetailCoverWrap'),
  bookDetailCategory: $('bookDetailCategory'), bookDetailTitle: $('bookDetailTitle'),
  bookDetailAuthor: $('bookDetailAuthor'), bookDetailStats: $('bookDetailStats'),
  btnDetailAddPage: $('btnDetailAddPage'), btnDetailExportAllTxt: $('btnDetailExportAllTxt'),
  btnDetailExportAllPdf: $('btnDetailExportAllPdf'), bookDetailEmpty: $('bookDetailEmpty'),
  btnDetailEmptyAdd: $('btnDetailEmptyAdd'),
  readerNavBar: $('readerNavBar'), btnReaderPrev: $('btnReaderPrev'),
  readerPageSelect: $('readerPageSelect'), btnReaderNext: $('btnReaderNext'),
  btnReaderModeToggle: $('btnReaderModeToggle'),
  bookDetailPages: $('bookDetailPages'),
  // Modal Lightbox Foto Cadangan + Teks OCR
  modalBackupImage: $('modalBackupImage'), hModalBackupImg: $('hModalBackupImg'),
  backupImgMeta: $('backupImgMeta'), backupModalImg: $('backupModalImg'),
  btnBackupOpenTab: $('btnBackupOpenTab'), backupImgDetailMeta: $('backupImgDetailMeta'),
  backupModalOcrText: $('backupModalOcrText'), btnBackupCopyText: $('btnBackupCopyText'),
  btnBackupOpenBook: $('btnBackupOpenBook'),
  // Modal Pengaturan Lanjutan
  modalAdvanced: $('modalAdvanced'),
  scannerName: $('scannerName'),
  netChip: $('netChip'), netChipText: $('netChipText'),
  kvOnline: $('kvOnline'), kvType: $('kvType'), kvDown: $('kvDown'), kvPing: $('kvPing'),
  decisionBox: $('decisionBox'), decisionTitle: $('decisionTitle'), decisionText: $('decisionText'),
  btnPing: $('btnPing'), cvStatus: $('cvStatus'), fbStatus: $('fbStatus'),
  // Modal Pengaturan Kompresi
  modalCompress: $('modalCompress'),
  qualityRange: $('qualityRange'), qualityOut: $('qualityOut'), widthSelect: $('widthSelect'),
  sizeOrig: $('sizeOrig'), sizeJpeg: $('sizeJpeg'), sizeTxt: $('sizeTxt'), sizeTotal: $('sizeTotal'),
  btnCompressAutoReset: $('btnCompressAutoReset'), btnDlJpeg: $('btnDlJpeg'),
  // Modal Detail Draft
  modalDraftDetail: $('modalDraftDetail'), draftDetailMeta: $('draftDetailMeta'),
  draftDetailCategory: $('draftDetailCategory'), draftDetailTitle: $('draftDetailTitle'),
  draftDetailPage: $('draftDetailPage'), draftDetailThumbWrap: $('draftDetailThumbWrap'),
  draftDetailThumb: $('draftDetailThumb'), draftDetailSnippetWrap: $('draftDetailSnippetWrap'),
  draftDetailSnippet: $('draftDetailSnippet'), btnDraftResume: $('btnDraftResume'),
  btnDraftDelete: $('btnDraftDelete'),
  // Lainnya
  toast: $('toast'), opencvScript: $('opencvScript')
};

/* =========================================================================
   STATE APLIKASI
   ========================================================================= */
const state = {
  view: 'auth', // 'auth' | 'home' | 'library' | 'archive' | 'scan' | 'detail'
  step: 1,
  // Koleksi, Arsip & Filter
  user: null,
  books: [],
  allPages: [],
  libraryLoading: false,
  archiveLoading: false,
  libraryFilter: 'Semua', // 'Semua' | 'Buku' | 'Jurnal'
  librarySearch: '',
  archiveBookId: '__all__',
  setupMode: 'new', // 'new' | 'existing'
  setupCoverDataUrl: '',
  // Buku yang sedang dipindai (Halaman 3)
  activeScanBook: null, // { id, title, category, author, coverUrl, pageCount, nextPageIndex }
  // Buku yang sedang dibuka di Mode Baca (Halaman 4)
  activeDetailBook: null,
  activeDetailPages: [],
  readerPageIndex: 0,
  readerShowAll: false,
  activeLightboxPage: null,
  // Auto-save Draft Pemindaian (per uid di IndexedDB)
  activeDraft: null,
  draftThumbUrl: null,
  draftSrcBlob: null,
  draftWarpBlob: null,
  scanJustSaved: false,
  // State pemindai (OpenCV, OCR, Kompresi)
  stream: null,
  srcCanvas: document.createElement('canvas'),
  origBytes: 0,
  origLabel: '—',
  corners: null,
  warpColor: null,
  warpAdj: null,
  warpBw: null,
  warpDirty: true,
  needsOcr: true,
  viewMode: 'color',
  jpegBlob: null,
  jpegDataUrl: null,
  compressedPreviewUrl: null,
  compressedMeta: null,
  lastPing: null,
  netClass: 'unknown',
  srcImgUrl: null,
  ocrConfidence: null,
  bright: 0,
  contrast: 0,
  ocrWorker: null,
  ocrWorkerStarting: null,
  ocrRunning: false,
  ocrCancel: false,
  ocrPass: { index: 0, total: 1, label: '' }
};

/* =========================================================================
   UTILITAS UMUM & MODAL
   ========================================================================= */
let toastTimer = null;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3400);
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
  return ' <span class="save-badge">hemat ' + p + '%</span>';
}

function slugifyBookId(title) {
  const clean = String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || ('koleksi-' + Date.now());
}

function formatDateValue(ts) {
  try {
    const d = ts && typeof ts.toDate === 'function' ? ts.toDate() : (ts ? new Date(ts) : null);
    if (!d || isNaN(d.getTime())) return 'Baru saja';
    return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  } catch (e) {
    return 'Baru saja';
  }
}

function normalizeCategory(cat) {
  return cat === 'Jurnal' ? 'Jurnal' : 'Buku';
}

function applyCategoryBadge(el, cat) {
  if (!el) return;
  const c = normalizeCategory(cat);
  el.textContent = c;
  el.setAttribute('data-cat', c);
}

function openModal(dialog) {
  if (!dialog) return;
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

function closeModal(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === 'function' && dialog.open) {
    dialog.close();
  } else {
    dialog.removeAttribute('open');
  }
}

document.querySelectorAll('dialog.modal').forEach((dlg) => {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) closeModal(dlg);
  });
  dlg.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(dlg));
  });
});

els.btnAdvanced.addEventListener('click', () => {
  renderNetwork();
  openModal(els.modalAdvanced);
});

els.btnCompressSettings.addEventListener('click', () => {
  openModal(els.modalCompress);
});

/* =========================================================================
   ROUTER HALAMAN (AUTH GATE -> HOME -> PERPUSTAKAAN -> ARSIP -> SCAN -> DETAIL)
   ========================================================================= */
function setPageView(viewName) {
  const prevView = state.view;
  const target = state.user ? viewName : 'auth';
  if (prevView === 'scan' && target !== 'scan' && hasUnsavedScanProgress()) {
    saveDraftNow();
  }
  state.view = target;

  const loggedIn = Boolean(state.user);
  els.appTopbar.hidden = !loggedIn;
  els.progressLine.hidden = target !== 'scan';

  els.viewAuthGate.hidden = target !== 'auth';
  els.viewHome.hidden = target !== 'home';
  els.viewLibrary.hidden = target !== 'library';
  els.viewArchive.hidden = target !== 'archive';
  els.viewScan.hidden = target !== 'scan';
  els.viewBookDetail.hidden = target !== 'detail';

  if (els.navHome) els.navHome.classList.toggle('active', target === 'home');
  if (els.navLibrary) els.navLibrary.classList.toggle('active', target === 'library' || target === 'detail');
  if (els.navArchive) els.navArchive.classList.toggle('active', target === 'archive');

  if (target !== 'scan') stopCamera();

  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (target === 'scan' && state.step === 2) {
    requestAnimationFrame(() => drawCropOverlay());
  }
}

function openHomePage() {
  if (!state.user) return;
  setPageView('home');
  renderHome();
}

function openLibraryPage() {
  if (!state.user) return;
  setPageView('library');
  renderLibrary();
}

els.btnBrandHome.addEventListener('click', openHomePage);
els.navHome.addEventListener('click', openHomePage);
els.navLibrary.addEventListener('click', openLibraryPage);
els.navArchive.addEventListener('click', () => {
  if (!state.user) return;
  openArchivePage();
});
els.btnHomeSeeAllLibrary.addEventListener('click', openLibraryPage);

/* =========================================================================
   HELPER COVER & KARTU BUKU/JURNAL + MENU 1 (HOME / BERANDA)
   ========================================================================= */
function getTitleMonogram(title) {
  const words = String(title || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'LT';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function buildCoverThumb(book) {
  const wrap = document.createElement('div');
  wrap.className = 'book-cover-thumb';
  if (book && book.coverUrl) {
    const img = document.createElement('img');
    img.src = book.coverUrl;
    img.alt = 'Cover ' + (book.title || 'buku');
    img.loading = 'lazy';
    wrap.appendChild(img);
    return wrap;
  }
  const ph = document.createElement('div');
  ph.className = 'book-cover-placeholder';
  ph.setAttribute('data-cat', normalizeCategory(book && book.category));
  ph.innerHTML =
    '<span class="book-cover-monogram"></span>' +
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>';
  ph.querySelector('.book-cover-monogram').textContent = getTitleMonogram(book && book.title);
  wrap.appendChild(ph);
  return wrap;
}

function createBookCard(book) {
  const card = document.createElement('article');
  card.className = 'library-card';
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', 'Buka ' + book.title);

  const cat = normalizeCategory(book.category);

  const row = document.createElement('div');
  row.className = 'library-card-row';
  row.appendChild(buildCoverThumb(book));

  const body = document.createElement('div');
  body.className = 'book-card-body';

  const top = document.createElement('div');
  top.className = 'library-card-top';
  const badge = document.createElement('span');
  badge.className = 'cat-badge';
  applyCategoryBadge(badge, cat);
  const countBadge = document.createElement('span');
  countBadge.className = 'book-folder-count';
  countBadge.textContent = (book.pageCount || 0) + ' hal.';
  top.appendChild(badge);
  top.appendChild(countBadge);

  const title = document.createElement('h3');
  title.className = 'library-card-title';
  title.textContent = book.title;

  body.appendChild(top);
  body.appendChild(title);

  if (book.author) {
    const author = document.createElement('p');
    author.className = 'library-card-author';
    author.textContent = book.author;
    body.appendChild(author);
  }

  row.appendChild(body);
  card.appendChild(row);

  const foot = document.createElement('div');
  foot.className = 'library-card-foot';
  const meta = document.createElement('span');
  meta.className = 'library-card-meta';
  meta.textContent = formatDateValue(book.updatedAt || book.updatedAtMs);

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'btn btn-sm';
  openBtn.textContent = 'Baca';
  openBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openBookDetailPage(book);
  });

  foot.appendChild(meta);
  foot.appendChild(openBtn);
  card.appendChild(foot);

  card.addEventListener('click', () => openBookDetailPage(book));
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openBookDetailPage(book);
    }
  });
  return card;
}

function renderHome() {
  if (!state.user) return;
  const full = state.user.displayName || state.user.email || 'Pengguna';
  const first = full.includes('@') ? full.split('@')[0] : full.split(' ')[0];
  els.hHomeGreeting.textContent = 'Halo, ' + first;

  const totalBooks = state.books.filter((b) => normalizeCategory(b.category) === 'Buku').length;
  const totalJournals = state.books.filter((b) => normalizeCategory(b.category) === 'Jurnal').length;
  const totalPages = state.books.reduce((sum, b) => sum + (b.pageCount || 0), 0);

  els.statTotalBooks.textContent = String(state.books.length);
  els.statBooksBreakdown.textContent = totalBooks + ' Buku · ' + totalJournals + ' Jurnal';
  els.statTotalPages.textContent = String(totalPages);
  els.statPagesBreakdown.textContent = usingCloud()
    ? 'Tersinkron di Cloud'
    : 'Mode Akun Lokal';

  els.homeSummary.textContent = state.books.length === 0
    ? 'Mulai pindai buku atau jurnal pertamamu.'
    : state.books.length + ' koleksi · ' + totalPages + ' halaman tersimpan.';

  els.homeRecentGrid.innerHTML = '';
  if (state.libraryLoading) {
    els.homeRecentLabel.textContent = 'Memuat koleksi…';
    els.homeRecentEmpty.hidden = true;
    return;
  }

  const recent = state.books.slice(0, 6);
  els.homeRecentLabel.textContent = recent.length
    ? recent.length + ' koleksi terbaru'
    : 'Belum ada koleksi';

  if (recent.length === 0) {
    els.homeRecentEmpty.hidden = false;
    return;
  }
  els.homeRecentEmpty.hidden = true;
  recent.forEach((book) => els.homeRecentGrid.appendChild(createBookCard(book)));
  renderDraftBanner();
}

/* =========================================================================
   AUTO-SAVE DRAFT PEMINDAIAN (PER USER UID DI INDEXEDDB)
   ========================================================================= */
function formatRelativeTime(ms) {
  if (!ms) return 'Baru saja';
  const diff = Math.max(0, Date.now() - ms);
  if (diff < 60000) return 'Baru saja';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' menit lalu';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' jam lalu';
  return formatDateValue(ms);
}

function hasUnsavedScanProgress() {
  return Boolean(
    state.user &&
    state.activeScanBook &&
    !state.scanJustSaved &&
    (state.origBytes > 0 || (els.ocrText && els.ocrText.value.trim()))
  );
}

function renderDraftBanner() {
  if (!els.draftBanner) return;
  const d = state.activeDraft;
  const valid = Boolean(d && state.user && d.uid === state.user.uid);
  els.draftBanner.hidden = !valid;
  if (!valid) return;
  const title = (d.book && d.book.title) || 'Tanpa judul';
  const stepNum = d.step || 1;
  els.draftBannerSub.textContent = title + ' · Langkah ' + stepNum + '/3';
}

async function loadUserDraft() {
  if (!state.user) {
    state.activeDraft = null;
    renderDraftBanner();
    return null;
  }
  try {
    const draft = await idbGet('drafts', state.user.uid);
    state.activeDraft = draft || null;
  } catch (e) {
    state.activeDraft = null;
  }
  renderDraftBanner();
  return state.activeDraft;
}

let draftSaveTimer = null;
let draftSavingPromise = null;

async function encodeCanvasForDraft(canvas, maxEdge, quality) {
  if (!canvas || !canvas.width || !canvas.height) return null;
  const s = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
  if (s >= 1) return canvasToBlob(canvas, 'image/jpeg', quality);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(canvas.width * s));
  c.height = Math.max(1, Math.round(canvas.height * s));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return canvasToBlob(c, 'image/jpeg', quality);
}

async function saveDraftNow() {
  clearTimeout(draftSaveTimer);
  if (!hasUnsavedScanProgress()) return;
  const uid = state.user.uid;
  const book = { ...state.activeScanBook };
  const pageNumber = els.pageNumberInput ? els.pageNumberInput.value.trim() : '';
  const step = state.step || 1;
  const corners = state.corners ? state.corners.map((p) => ({ x: p.x, y: p.y })) : null;
  const ocrText = els.ocrText ? els.ocrText.value : '';

  const run = async () => {
    try {
      if (!state.draftSrcBlob && state.srcCanvas && state.srcCanvas.width > 0) {
        state.draftSrcBlob = await encodeCanvasForDraft(state.srcCanvas, 1800, 0.85);
      }
      if (!state.draftWarpBlob && state.warpColor && state.warpColor.width > 0) {
        state.draftWarpBlob = await encodeCanvasForDraft(state.warpColor, 1800, 0.85);
      }
      if (!hasUnsavedScanProgress() || !state.user || state.user.uid !== uid) return;

      const draft = {
        uid,
        book,
        pageNumber,
        step,
        origBytes: state.origBytes || 0,
        origLabel: state.origLabel || 'Foto draft',
        corners,
        bright: state.bright || 0,
        contrast: state.contrast || 0,
        viewMode: state.viewMode || 'color',
        srcBlob: state.draftSrcBlob || null,
        warpBlob: state.draftWarpBlob || null,
        jpegBlob: state.jpegBlob || null,
        jpegDataUrl: state.jpegDataUrl || null,
        ocrText,
        ocrConfidence: state.ocrConfidence || null,
        updatedAtMs: Date.now()
      };
      await idbPut('drafts', draft);
      state.activeDraft = draft;
      renderDraftBanner();
    } catch (err) {
      console.warn('Auto-save draft gagal:', err);
    }
  };

  draftSavingPromise = run();
  return draftSavingPromise;
}

function scheduleDraftSave(delayMs = 500) {
  if (!hasUnsavedScanProgress()) return;
  clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(() => { saveDraftNow(); }, delayMs);
}

async function clearUserDraft() {
  clearTimeout(draftSaveTimer);
  const uid = state.user ? state.user.uid : (state.activeDraft ? state.activeDraft.uid : null);
  state.activeDraft = null;
  state.draftSrcBlob = null;
  state.draftWarpBlob = null;
  if (state.draftThumbUrl) {
    URL.revokeObjectURL(state.draftThumbUrl);
    state.draftThumbUrl = null;
  }
  if (uid) {
    try { await idbDelete('drafts', uid); } catch (e) {}
  }
  renderDraftBanner();
}

function openDraftDetailModal() {
  const d = state.activeDraft;
  if (!d) return;
  const book = d.book || {};
  applyCategoryBadge(els.draftDetailCategory, book.category);
  els.draftDetailTitle.textContent = book.title || 'Tanpa judul';
  els.draftDetailPage.textContent = d.pageNumber || ('Halaman ' + (book.nextPageIndex || 1));
  els.draftDetailMeta.textContent = 'Langkah ' + (d.step || 1) + '/3 · ' + formatRelativeTime(d.updatedAtMs);

  const previewBlob = d.jpegBlob || d.warpBlob || d.srcBlob;
  if (state.draftThumbUrl) {
    URL.revokeObjectURL(state.draftThumbUrl);
    state.draftThumbUrl = null;
  }
  if (previewBlob) {
    state.draftThumbUrl = URL.createObjectURL(previewBlob);
    els.draftDetailThumb.src = state.draftThumbUrl;
    els.draftDetailThumbWrap.hidden = false;
  } else {
    els.draftDetailThumb.removeAttribute('src');
    els.draftDetailThumbWrap.hidden = true;
  }

  const snippet = (d.ocrText || '').trim();
  if (snippet) {
    els.draftDetailSnippet.textContent = snippet.slice(0, 260);
    els.draftDetailSnippetWrap.hidden = false;
  } else {
    els.draftDetailSnippet.textContent = '';
    els.draftDetailSnippetWrap.hidden = true;
  }

  openModal(els.modalDraftDetail);
}

async function blobToCanvas(blob) {
  if (!blob) return null;
  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      return c;
    }
  } catch (e) {}
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('Gagal memuat gambar draft.'));
      im.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function resumeDraft() {
  const d = state.activeDraft;
  if (!d) return;
  els.btnDraftResume.disabled = true;
  els.btnDraftResume.textContent = 'Memulihkan…';

  try {
    state.activeScanBook = {
      id: (d.book && d.book.id) || slugifyBookId('koleksi'),
      title: (d.book && d.book.title) || 'Koleksi',
      category: normalizeCategory(d.book && d.book.category),
      author: (d.book && d.book.author) || '',
      coverUrl: (d.book && d.book.coverUrl) || '',
      pageCount: (d.book && d.book.pageCount) || 0,
      nextPageIndex: (d.book && d.book.nextPageIndex) || 1
    };
    resetScanInputs(true);
    state.scanJustSaved = false;

    if (d.pageNumber) els.pageNumberInput.value = d.pageNumber;
    state.bright = Number(d.bright) || 0;
    state.contrast = Number(d.contrast) || 0;
    if (els.brightRange) { els.brightRange.value = String(state.bright); els.brightOut.textContent = String(state.bright); }
    if (els.contrastRange) { els.contrastRange.value = String(state.contrast); els.contrastOut.textContent = String(state.contrast); }
    setViewMode(d.viewMode === 'bw' ? 'bw' : 'color');

    if (d.srcBlob) {
      const srcC = await blobToCanvas(d.srcBlob);
      if (srcC) {
        state.srcCanvas.width = srcC.width;
        state.srcCanvas.height = srcC.height;
        state.srcCanvas.getContext('2d', { willReadFrequently: true }).drawImage(srcC, 0, 0);
        state.origBytes = d.origBytes || d.srcBlob.size;
        state.origLabel = d.origLabel || 'Foto draft';
        state.draftSrcBlob = d.srcBlob;
        if (state.srcImgUrl) URL.revokeObjectURL(state.srcImgUrl);
        state.srcImgUrl = URL.createObjectURL(d.srcBlob);
        els.srcImg.src = state.srcImgUrl;
        els.cardCapture.classList.add('done');
        els.statusCapture.textContent = state.origLabel + ' · ' + fmtBytes(state.origBytes);
        els.btnWarp.disabled = false;
      }
    }

    if (Array.isArray(d.corners) && d.corners.length === 4) {
      state.corners = d.corners.map((p) => ({ x: p.x, y: p.y }));
    } else if (state.srcCanvas.width > 0) {
      resetCorners();
    }

    if (d.warpBlob) {
      const warpC = await blobToCanvas(d.warpBlob);
      if (warpC) {
        state.warpColor = warpC;
        state.warpAdj = applyBrightContrast(warpC);
        state.warpBw = makeBw(state.warpAdj);
        state.warpDirty = false;
        state.draftWarpBlob = d.warpBlob;
        els.warpStage.hidden = false;
        renderWarpPreview();
        els.cardProcess.classList.add('done');
        els.statusProcess.textContent = 'Lurus · ' + warpC.width + '×' + warpC.height + ' px';
      }
    }

    if (d.ocrText) {
      els.ocrText.value = d.ocrText;
      state.ocrConfidence = d.ocrConfidence || null;
      state.needsOcr = false;
      els.cardWorkspace.classList.add('done');
      els.statusOcr.textContent = d.ocrConfidence
        ? 'Draft dipulihkan · keyakinan ' + d.ocrConfidence + '%'
        : 'Draft dipulihkan';
    }

    if (d.jpegBlob && d.jpegDataUrl) {
      state.jpegBlob = d.jpegBlob;
      state.jpegDataUrl = d.jpegDataUrl;
      if (state.compressedPreviewUrl) URL.revokeObjectURL(state.compressedPreviewUrl);
      state.compressedPreviewUrl = URL.createObjectURL(d.jpegBlob);
      if (els.compressedPreview) els.compressedPreview.src = state.compressedPreviewUrl;
      const origRef = state.origBytes || d.jpegBlob.size;
      els.compressionInfo.textContent = origRef > d.jpegBlob.size
        ? 'Ukuran: ' + fmtBytes(origRef) + ' → ' + fmtBytes(d.jpegBlob.size)
        : 'Ukuran: ' + fmtBytes(d.jpegBlob.size);
      els.btnDlJpeg.disabled = false;
    } else if (state.warpColor) {
      refreshOutputs();
    }

    updateScanContextUi();
    updateTextStats();
    closeModal(els.modalDraftDetail);
    setPageView('scan');
    goToStep(d.step || (state.warpColor ? 3 : (state.origBytes > 0 ? 2 : 1)));
    toast('Draft berhasil dipulihkan.');
  } catch (err) {
    console.error('Gagal memulihkan draft:', err);
    toast('Gagal memulihkan draft.');
  } finally {
    els.btnDraftResume.disabled = false;
    els.btnDraftResume.textContent = 'Lanjutkan';
  }
}

els.btnOpenDraftDetail.addEventListener('click', openDraftDetailModal);
els.btnDraftResume.addEventListener('click', resumeDraft);
els.btnDraftDelete.addEventListener('click', async () => {
  await clearUserDraft();
  closeModal(els.modalDraftDetail);
  toast('Draft dihapus.');
});

/* =========================================================================
   MENU 2: PERPUSTAKAAN (KOLEKSI, PENCARIAN & FILTER)
   ========================================================================= */
function getFilteredBooks() {
  const q = state.librarySearch.trim().toLowerCase();
  return state.books.filter((b) => {
    const cat = normalizeCategory(b.category);
    if (state.libraryFilter !== 'Semua' && cat !== state.libraryFilter) return false;
    if (!q) return true;
    const hay = (b.title + ' ' + (b.author || '') + ' ' + cat).toLowerCase();
    return hay.includes(q);
  });
}

function renderLibrary() {
  renderHome();
  els.libraryGrid.innerHTML = '';

  if (state.libraryLoading) {
    els.libraryCountLabel.textContent = usingCloud() ? 'Memuat koleksi dari Firestore…' : 'Memuat koleksi dari penyimpanan lokal…';
    els.libraryEmpty.hidden = true;
    return;
  }

  const filtered = getFilteredBooks();
  const hasFilter = state.libraryFilter !== 'Semua' || state.librarySearch.trim().length > 0;
  els.libraryCountLabel.textContent = hasFilter
    ? 'Menampilkan ' + filtered.length + ' dari ' + state.books.length + ' koleksi'
    : state.books.length + ' koleksi tersimpan';

  if (filtered.length === 0) {
    els.libraryEmpty.hidden = false;
    if (state.books.length === 0) {
      els.libraryEmptyTitle.textContent = 'Perpustakaan masih kosong';
      els.libraryEmptyDesc.textContent = 'Mulai pindai halaman buku atau jurnal pertamamu untuk menyimpannya di sini.';
      els.btnEmptyStartScan.hidden = false;
      els.btnEmptyResetFilter.hidden = true;
    } else {
      els.libraryEmptyTitle.textContent = 'Koleksi tidak ditemukan';
      els.libraryEmptyDesc.textContent = 'Tidak ada buku atau jurnal yang cocok dengan pencarian atau filter aktif.';
      els.btnEmptyStartScan.hidden = true;
      els.btnEmptyResetFilter.hidden = false;
    }
    return;
  }

  els.libraryEmpty.hidden = true;
  filtered.forEach((book) => els.libraryGrid.appendChild(createBookCard(book)));
}

function setLibraryFilter(filterVal) {
  state.libraryFilter = filterVal;
  [els.filterAll, els.filterBuku, els.filterJurnal].forEach((btn) => {
    if (!btn) return;
    btn.setAttribute('aria-pressed', btn.dataset.filter === filterVal ? 'true' : 'false');
  });
  renderLibrary();
}

[els.filterAll, els.filterBuku, els.filterJurnal].forEach((btn) => {
  if (btn) btn.addEventListener('click', () => setLibraryFilter(btn.dataset.filter));
});

els.searchBooksInput.addEventListener('input', () => {
  state.librarySearch = els.searchBooksInput.value;
  renderLibrary();
});

els.btnEmptyResetFilter.addEventListener('click', () => {
  state.librarySearch = '';
  els.searchBooksInput.value = '';
  setLibraryFilter('Semua');
});

els.btnNewScanHero.addEventListener('click', () => openBookSetupModal());
els.btnHomeEmptyScan.addEventListener('click', () => openBookSetupModal());
els.btnLibraryNewScan.addEventListener('click', () => openBookSetupModal());
els.btnEmptyStartScan.addEventListener('click', () => openBookSetupModal());
els.btnArchiveEmptyScan.addEventListener('click', () => openBookSetupModal());
els.btnRefreshLibrary.addEventListener('click', async () => {
  if (!state.user) return;
  await refreshLibrary(true);
});

/* =========================================================================
   MENU 3: ARSIP (DETAIL SCAN & FOTO CADANGAN)
   ========================================================================= */
function populateArchiveBookFilter() {
  if (!els.archiveBookFilter) return;
  const prev = state.archiveBookId || '__all__';
  els.archiveBookFilter.innerHTML = '';

  const optAll = document.createElement('option');
  optAll.value = '__all__';
  optAll.textContent = 'Semua Buku / Jurnal (' + state.books.length + ')';
  els.archiveBookFilter.appendChild(optAll);

  state.books.forEach((b) => {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = '[' + normalizeCategory(b.category) + '] ' + b.title + ' (' + (b.pageCount || 0) + ' foto)';
    els.archiveBookFilter.appendChild(opt);
  });

  if (prev === '__all__' || state.books.some((b) => b.id === prev)) {
    els.archiveBookFilter.value = prev;
  } else {
    state.archiveBookId = '__all__';
    els.archiveBookFilter.value = '__all__';
  }
}

function renderArchive() {
  populateArchiveBookFilter();
  els.archiveGroups.innerHTML = '';

  if (state.archiveLoading) {
    els.archiveCountLabel.textContent = 'Memuat arsip foto…';
    els.archiveEmpty.hidden = true;
    return;
  }

  const filterId = state.archiveBookId || '__all__';
  const pagesWithImage = state.allPages.filter((p) => Boolean(p.imageUrl));
  const filteredPages = filterId === '__all__'
    ? pagesWithImage
    : pagesWithImage.filter((p) => p.bookId === filterId);

  els.archiveCountLabel.textContent = filteredPages.length + ' foto cadangan';

  if (filteredPages.length === 0) {
    els.archiveEmpty.hidden = false;
    return;
  }
  els.archiveEmpty.hidden = true;

  // Kelompokkan halaman per bookId berdasarkan urutan buku
  const groupMap = new Map();
  filteredPages.forEach((pg) => {
    const key = pg.bookId || slugifyBookId(pg.bookTitle || 'koleksi');
    if (!groupMap.has(key)) {
      const bookInfo = state.books.find((b) => b.id === key);
      groupMap.set(key, {
        book: bookInfo || {
          id: key,
          title: pg.bookTitle || key,
          category: normalizeCategory(pg.category),
          author: pg.author || '',
          pageCount: 0
        },
        pages: []
      });
    }
    groupMap.get(key).pages.push(pg);
  });

  groupMap.forEach(({ book, pages }) => {
    pages.sort((a, b) => (a.pageOrder || 0) - (b.pageOrder || 0));

    const groupCard = document.createElement('section');
    groupCard.className = 'card archive-group-card';

    const head = document.createElement('div');
    head.className = 'archive-group-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'archive-group-title-wrap';
    const badge = document.createElement('span');
    badge.className = 'cat-badge';
    applyCategoryBadge(badge, book.category);
    const titleEl = document.createElement('h2');
    titleEl.textContent = book.title;
    const countEl = document.createElement('span');
    countEl.className = 'book-folder-count';
    countEl.textContent = pages.length + ' foto';
    titleWrap.appendChild(badge);
    titleWrap.appendChild(titleEl);
    titleWrap.appendChild(countEl);

    const openDetailBtn = document.createElement('button');
    openDetailBtn.type = 'button';
    openDetailBtn.className = 'btn btn-sm';
    openDetailBtn.textContent = 'Mode Baca';
    openDetailBtn.addEventListener('click', () => openBookDetailPage(book));

    head.appendChild(titleWrap);
    head.appendChild(openDetailBtn);

    const grid = document.createElement('div');
    grid.className = 'archive-grid';

    pages.forEach((pg, idx) => {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'archive-thumb-card';

      const img = document.createElement('img');
      img.className = 'archive-thumb-img';
      img.src = pg.imageUrl;
      img.alt = (pg.pageNumber || ('Halaman ' + (idx + 1))) + ' — ' + book.title;
      img.loading = 'lazy';

      const body = document.createElement('div');
      body.className = 'archive-thumb-body';

      const pgTitle = document.createElement('div');
      pgTitle.className = 'archive-thumb-title';
      pgTitle.textContent = pg.pageNumber || ('Halaman ' + (idx + 1));

      const sizeText = pg.fileSizeKB != null ? fmtBytes(Math.round(pg.fileSizeKB * 1024)) : '';
      const dateText = formatDateValue(pg.createdAt || pg.createdAtMs);
      const pgMeta = document.createElement('div');
      pgMeta.className = 'archive-thumb-meta';
      pgMeta.textContent = [sizeText, dateText].filter(Boolean).join(' · ');

      const pgSnip = document.createElement('div');
      pgSnip.className = 'archive-thumb-snippet';
      pgSnip.textContent = pg.ocrText ? pg.ocrText.slice(0, 100) : '(tanpa teks OCR)';

      body.appendChild(pgTitle);
      body.appendChild(pgMeta);
      body.appendChild(pgSnip);

      itemBtn.appendChild(img);
      itemBtn.appendChild(body);
      itemBtn.addEventListener('click', () => openBackupImageModal(pg));

      grid.appendChild(itemBtn);
    });

    groupCard.appendChild(head);
    groupCard.appendChild(grid);
    els.archiveGroups.appendChild(groupCard);
  });
}

async function openArchivePage() {
  if (!state.user) {
    setPageView('auth');
    return;
  }
  setPageView('archive');
  state.archiveLoading = true;
  renderArchive();
  try {
    await storageLoadBooks();
    state.allPages = await storageLoadAllPages();
  } catch (err) {
    console.error('Gagal memuat arsip gambar:', err);
    toast('Gagal memuat arsip gambar.');
  } finally {
    state.archiveLoading = false;
    renderArchive();
  }
}

els.archiveBookFilter.addEventListener('change', () => {
  state.archiveBookId = els.archiveBookFilter.value || '__all__';
  renderArchive();
});

els.btnArchiveRefresh.addEventListener('click', async () => {
  await openArchivePage();
  toast('Arsip gambar diperbarui.');
});

/* =========================================================================
   MODAL INFO BUKU / JURNAL (SEBELUM MASUK STEPPER SCAN)
   ========================================================================= */
function setSetupMode(mode) {
  state.setupMode = mode;
  const isNew = mode === 'new';
  els.setupModeNew.setAttribute('aria-pressed', String(isNew));
  els.setupModeExisting.setAttribute('aria-pressed', String(!isNew));
  els.setupNewFields.hidden = !isNew;
  els.setupExistingFields.hidden = isNew;
  if (isNew) {
    setTimeout(() => els.setupTitle.focus(), 30);
  }
}

els.setupModeNew.addEventListener('click', () => setSetupMode('new'));
els.setupModeExisting.addEventListener('click', () => {
  if (state.books.length === 0) {
    toast('Belum ada koleksi tersimpan. Buat buku atau jurnal baru terlebih dahulu.');
    return;
  }
  setSetupMode('existing');
});

function populateSetupExistingSelect(preselectId) {
  els.setupExistingSelect.innerHTML = '';
  state.books.forEach((b) => {
    const opt = document.createElement('option');
    opt.value = b.id;
    const cat = normalizeCategory(b.category);
    opt.textContent = '[' + cat + '] ' + b.title + (b.author ? ' — ' + b.author : '') + ' (' + (b.pageCount || 0) + ' hal.)';
    els.setupExistingSelect.appendChild(opt);
  });
  if (preselectId && state.books.some((b) => b.id === preselectId)) {
    els.setupExistingSelect.value = preselectId;
  }
}

function clearSetupCover() {
  state.setupCoverDataUrl = '';
  if (els.setupCoverPreview) {
    els.setupCoverPreview.removeAttribute('src');
    els.setupCoverPreview.hidden = true;
  }
  if (els.setupCoverPlaceholder) els.setupCoverPlaceholder.hidden = false;
  if (els.btnSetupCoverClear) els.btnSetupCoverClear.hidden = true;
  if (els.setupCoverNote) els.setupCoverNote.textContent = 'Otomatis dikompres ringan (< 150 KB).';
}

async function compressCoverFile(file) {
  if (!file) return null;
  let source = null;
  let sw = 0, sh = 0;
  let cleanup = null;

  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      source = bmp; sw = bmp.width; sh = bmp.height;
      cleanup = () => { if (bmp.close) bmp.close(); };
    }
  } catch (e) {}

  if (!source) {
    const url = URL.createObjectURL(file);
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Gambar cover tidak valid.'));
      img.src = url;
    });
    sw = source.naturalWidth; sh = source.naturalHeight;
    cleanup = () => URL.revokeObjectURL(url);
  }

  try {
    let scale = Math.min(1, 400 / Math.max(1, sw));
    if (sh * scale > 600) scale = Math.min(scale, 600 / sh);
    let quality = 0.72;
    let dataUrl = '';

    for (let attempt = 0; attempt < 12; attempt++) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(sw * scale));
      c.height = Math.max(1, Math.round(sh * scale));
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, c.width, c.height);
      dataUrl = c.toDataURL('image/jpeg', quality);
      if (dataUrl.length < MAX_COVER_BASE64_BYTES) break;
      quality = Math.max(0.35, Number((quality - 0.08).toFixed(2)));
      scale = Math.max(0.25, scale * 0.84);
    }
    return dataUrl;
  } finally {
    if (cleanup) cleanup();
  }
}

async function handleSetupCoverPick(file) {
  if (!file) return;
  if (els.setupCoverNote) els.setupCoverNote.textContent = 'Mengompres cover…';
  try {
    const dataUrl = await compressCoverFile(file);
    if (!dataUrl) throw new Error('Gagal memproses cover.');
    state.setupCoverDataUrl = dataUrl;
    els.setupCoverPreview.src = dataUrl;
    els.setupCoverPreview.hidden = false;
    els.setupCoverPlaceholder.hidden = true;
    els.btnSetupCoverClear.hidden = false;
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    els.setupCoverNote.textContent = 'Cover siap (' + fmtBytes(approxBytes) + ').';
  } catch (err) {
    clearSetupCover();
    toast('Gagal memproses foto cover.');
  }
}

els.btnSetupCoverUpload.addEventListener('click', () => els.setupCoverInput.click());
els.btnSetupCoverCam.addEventListener('click', () => els.setupCoverCamInput.click());
els.btnSetupCoverClear.addEventListener('click', clearSetupCover);
els.setupCoverInput.addEventListener('change', () => {
  const f = els.setupCoverInput.files && els.setupCoverInput.files[0];
  els.setupCoverInput.value = '';
  handleSetupCoverPick(f);
});
els.setupCoverCamInput.addEventListener('change', () => {
  const f = els.setupCoverCamInput.files && els.setupCoverCamInput.files[0];
  els.setupCoverCamInput.value = '';
  handleSetupCoverPick(f);
});

function openBookSetupModal(opts) {
  const hasExisting = state.books.length > 0;
  els.setupModeExisting.disabled = !hasExisting;
  populateSetupExistingSelect(opts && opts.preselectId ? opts.preselectId : (state.activeScanBook ? state.activeScanBook.id : null));
  clearSetupCover();

  if (opts && opts.mode === 'existing' && hasExisting) {
    setSetupMode('existing');
  } else {
    els.setupTitle.value = '';
    els.setupCategory.value = 'Buku';
    els.setupAuthor.value = '';
    setSetupMode('new');
  }
  openModal(els.modalBookSetup);
}

els.formBookSetup.addEventListener('submit', (e) => {
  e.preventDefault();
  let targetBook = null;

  if (state.setupMode === 'existing') {
    const id = els.setupExistingSelect.value;
    const found = state.books.find((b) => b.id === id);
    if (!found) {
      toast('Pilih koleksi buku atau jurnal terlebih dahulu.');
      return;
    }
    targetBook = {
      id: found.id,
      title: found.title,
      category: normalizeCategory(found.category),
      author: found.author || '',
      coverUrl: found.coverUrl || '',
      pageCount: found.pageCount || 0,
      nextPageIndex: (found.pageCount || 0) + 1
    };
  } else {
    const title = els.setupTitle.value.trim();
    const category = normalizeCategory(els.setupCategory.value);
    const author = els.setupAuthor.value.trim();
    if (!title) {
      els.setupTitle.focus();
      toast('Isi Judul Buku atau Jurnal terlebih dahulu.');
      return;
    }
    const id = slugifyBookId(title);
    const existing = state.books.find((b) => b.id === id);
    const count = existing ? (existing.pageCount || 0) : 0;
    targetBook = {
      id,
      title,
      category,
      author,
      coverUrl: state.setupCoverDataUrl || (existing ? (existing.coverUrl || '') : ''),
      pageCount: count,
      nextPageIndex: count + 1
    };
  }

  closeModal(els.modalBookSetup);
  startScanForBook(targetBook);
});

/* =========================================================================
   HALAMAN 3: WORKSPACE SCAN & STEPPER 3 LANGKAH
   ========================================================================= */
function updateScanContextUi() {
  const b = state.activeScanBook;
  if (!b) return;
  const cat = normalizeCategory(b.category);
  const pageNum = b.nextPageIndex || 1;

  applyCategoryBadge(els.scanContextCategory, cat);
  els.scanContextText.textContent = 'Memindai untuk: ' + b.title + ' • Halaman ke-' + pageNum;

  applyCategoryBadge(els.saveTargetCategory, cat);
  els.saveTargetTitle.textContent = b.title;
  els.saveTargetAuthor.textContent = b.author ? b.author : ('Koleksi ' + cat);
}

function resetScanInputs(keepBookContext) {
  if (state.ocrRunning) state.ocrCancel = true;
  state.scanJustSaved = false;
  state.draftSrcBlob = null;
  state.draftWarpBlob = null;
  state.origBytes = 0;
  state.origLabel = '—';
  state.corners = null;
  state.warpColor = null;
  state.warpAdj = null;
  state.warpBw = null;
  state.warpDirty = true;
  state.needsOcr = true;
  state.jpegBlob = null;
  state.jpegDataUrl = null;
  state.compressedMeta = null;
  state.ocrConfidence = null;

  els.ocrText.value = '';
  els.warpStage.hidden = true;
  els.postSaveActions.hidden = true;
  els.btnSaveToCloud.hidden = false;
  els.btnSaveToCloud.disabled = false;
  els.btnSaveToCloud.textContent = 'Simpan';

  els.cardCapture.classList.remove('done');
  els.cardProcess.classList.remove('done');
  els.cardWorkspace.classList.remove('done');
  els.statusCapture.textContent = 'Belum ada foto';
  els.statusProcess.textContent = 'Menunggu foto';
  els.statusOcr.textContent = 'Menyiapkan OCR';
  els.compressionInfo.textContent = 'Menyiapkan kompresi otomatis…';
  if (els.compressedPreview) els.compressedPreview.removeAttribute('src');

  if (keepBookContext && state.activeScanBook) {
    const nextIdx = state.activeScanBook.nextPageIndex || 1;
    els.pageNumberInput.value = 'Halaman ' + nextIdx;
    els.pageNumberInput.placeholder = 'cth. Halaman ' + nextIdx + ' — Bab 4';
    updateScanContextUi();
  }

  setWorkspaceTab('ocr');
  updateTextStats();
}

function startScanForBook(bookObj) {
  state.activeScanBook = {
    id: bookObj.id,
    title: bookObj.title,
    category: normalizeCategory(bookObj.category),
    author: bookObj.author || '',
    coverUrl: bookObj.coverUrl || '',
    pageCount: bookObj.pageCount || 0,
    nextPageIndex: bookObj.nextPageIndex || ((bookObj.pageCount || 0) + 1)
  };
  resetScanInputs(true);
  setPageView('scan');
  goToStep(1);
}

els.btnChangeScanBook.addEventListener('click', () => openBookSetupModal());
els.btnExitScan.addEventListener('click', openHomePage);

function completedStages() {
  let n = 0;
  if (state.origBytes > 0) n++;
  if (state.warpColor && !state.warpDirty) n++;
  if (els.ocrText.value.trim()) n++;
  return n;
}

function updateProgress() {
  const done = completedStages();
  const pct = Math.round((done / 3) * 100);
  if (els.progressFill) els.progressFill.style.width = pct + '%';
  if (els.progressLine) els.progressLine.setAttribute('aria-valuenow', String(pct));

  const hasPhoto = state.origBytes > 0;
  const hasWarp = Boolean(state.warpColor);
  const hasText = Boolean(els.ocrText.value.trim());

  if (els.btnNext1) els.btnNext1.hidden = !hasPhoto;
  if (els.btnNext2) els.btnNext2.disabled = !hasPhoto;

  const navs = [els.stepNav1, els.stepNav2, els.stepNav3];
  navs.forEach((nav, idx) => {
    if (!nav) return;
    const stepNum = idx + 1;
    nav.classList.toggle('active', state.step === stepNum);
    if (state.step === stepNum) nav.setAttribute('aria-current', 'step');
    else nav.removeAttribute('aria-current');
  });

  if (els.stepNav1) els.stepNav1.classList.toggle('done', hasPhoto && state.step > 1);
  if (els.stepNav2) {
    els.stepNav2.disabled = !hasPhoto;
    els.stepNav2.classList.toggle('done', hasWarp && !state.warpDirty && state.step > 2);
  }
  if (els.stepNav3) {
    els.stepNav3.disabled = !(hasWarp || hasText);
    els.stepNav3.classList.toggle('done', hasText && state.step === 3);
  }
}

function goToStep(stepNum) {
  state.step = stepNum;
  els.cardCapture.hidden = stepNum !== 1;
  els.cardProcess.hidden = stepNum !== 2;
  els.cardWorkspace.hidden = stepNum !== 3;

  if (stepNum !== 1) stopCamera();

  updateProgress();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (stepNum === 2) {
    requestAnimationFrame(() => drawCropOverlay());
  }
}

els.stepNav1.addEventListener('click', () => goToStep(1));
els.stepNav2.addEventListener('click', () => { if (state.origBytes > 0) goToStep(2); });
els.stepNav3.addEventListener('click', () => {
  if (state.warpColor || els.ocrText.value.trim()) goToStep(3);
});
if (els.btnNext1) els.btnNext1.addEventListener('click', () => goToStep(2));
els.btnBackToStep1.addEventListener('click', () => goToStep(1));
els.btnBackToStep2.addEventListener('click', () => goToStep(2));

function setWorkspaceTab(tab) {
  const isOcr = tab === 'ocr';
  els.tabOcr.setAttribute('aria-selected', String(isOcr));
  els.tabOcr.setAttribute('aria-pressed', String(isOcr));
  els.tabSave.setAttribute('aria-selected', String(!isOcr));
  els.tabSave.setAttribute('aria-pressed', String(!isOcr));
  els.colOcr.classList.toggle('active', isOcr);
  els.colSave.classList.toggle('active', !isOcr);
}
els.tabOcr.addEventListener('click', () => setWorkspaceTab('ocr'));
els.tabSave.addEventListener('click', () => setWorkspaceTab('save'));

// Post-save quick action 1: Pindai Halaman Berikutnya (buku sama, halaman ke-(X+1))
els.btnPostSaveNext.addEventListener('click', () => {
  if (!state.activeScanBook) {
    openBookSetupModal();
    return;
  }
  state.activeScanBook.nextPageIndex = (state.activeScanBook.nextPageIndex || 1) + 1;
  resetScanInputs(true);
  goToStep(1);
  toast('Siap memindai halaman ke-' + state.activeScanBook.nextPageIndex + '.');
});

// Post-save quick action 2: Lihat di Perpustakaan (buka Detail Buku / Mode Baca)
els.btnPostSaveViewBook.addEventListener('click', () => {
  if (!state.activeScanBook) {
    setPageView('home');
    return;
  }
  const latest = state.books.find((b) => b.id === state.activeScanBook.id) || state.activeScanBook;
  openBookDetailPage(latest);
});

/* =========================================================================
   STEP 1: SUMBER FOTO (KAMERA, UNGGAH, FOTO CONTOH)
   ========================================================================= */
function setSourceFromCanvas(canvas, bytes, label, opts) {
  state.srcCanvas.width = canvas.width;
  state.srcCanvas.height = canvas.height;
  state.srcCanvas.getContext('2d', { willReadFrequently: true }).drawImage(canvas, 0, 0);
  state.origBytes = bytes || 0;
  state.origLabel = label;
  state.scanJustSaved = false;
  state.draftSrcBlob = null;
  state.draftWarpBlob = null;

  state.srcCanvas.toBlob((b) => {
    if (!b) return;
    if (state.origBytes <= 0) state.origBytes = b.size;
    if (state.srcImgUrl) URL.revokeObjectURL(state.srcImgUrl);
    state.srcImgUrl = URL.createObjectURL(b);
    els.srcImg.src = state.srcImgUrl;
    els.statusCapture.textContent = label + ' · ' + fmtBytes(state.origBytes);
    updateProgress();
  }, 'image/png');

  resetCorners();
  state.warpColor = null;
  state.warpAdj = null;
  state.warpBw = null;
  state.warpDirty = true;
  state.needsOcr = true;
  state.jpegBlob = null;
  state.jpegDataUrl = null;
  els.warpStage.hidden = true;
  els.postSaveActions.hidden = true;
  els.btnSaveToCloud.hidden = false;
  els.btnWarp.disabled = false;
  terminateOcrWorker();

  els.cardCapture.classList.add('done');
  els.statusCapture.textContent = label + ' · ' + fmtBytes(state.origBytes);
  els.cardProcess.classList.remove('done');
  els.statusProcess.textContent = 'Siap diluruskan';
  els.cardWorkspace.classList.remove('done');
  els.statusOcr.textContent = 'Menunggu hasil luruskan';

  updateProgress();
  if (!opts || !opts.stayOnStep) {
    goToStep(2);
  }

  if (opts && opts.skipAuto) {
    els.cropStatus.textContent = 'Sudut halaman sudah pas di foto contoh. Geser titik kalau kurang pas.';
  } else {
    scheduleAutoDetect();
  }
  scheduleDraftSave(350);
}

let autoDetectPoll = null;
let autoDetectTries = 0;
function scheduleAutoDetect() {
  clearInterval(autoDetectPoll);
  autoDetectTries = 0;
  els.cropStatus.textContent = 'Mendeteksi sudut halaman otomatis…';
  autoDetectPoll = setInterval(() => {
    autoDetectTries++;
    if (cvReady) {
      clearInterval(autoDetectPoll);
      runAutoCrop();
      return;
    }
    if (autoDetectTries >= 12) {
      clearInterval(autoDetectPoll);
      els.cropStatus.textContent = 'OpenCV belum siap, geser empat titik secara manual atau tekan Deteksi Sudut (OpenCV).';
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
  c.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, c.width, c.height);
  setSourceFromCanvas(c, bytes, label);
}

els.fileInput.addEventListener('change', async () => {
  const f = els.fileInput.files && els.fileInput.files[0];
  if (!f) return;
  els.fileInput.value = '';
  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
      drawOrientedToCanvas(bmp, bmp.width, bmp.height, f.size, 'Foto unggahan');
      if (bmp.close) bmp.close();
      return;
    }
  } catch (e) { }
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => {
    drawOrientedToCanvas(img, img.naturalWidth, img.naturalHeight, f.size, 'Foto unggahan');
    URL.revokeObjectURL(url);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    toast('Berkas itu tidak bisa dibaca sebagai gambar.');
  };
  img.src = url;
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
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  if (els.camVideo) els.camVideo.srcObject = null;
  if (els.camStage) els.camStage.hidden = true;
}

els.btnCamera.addEventListener('click', startCamera);
els.btnCamStop.addEventListener('click', stopCamera);
els.btnSnap.addEventListener('click', () => {
  const v = els.camVideo;
  if (!v.videoWidth) { toast('Kamera belum siap.'); return; }
  const c = document.createElement('canvas');
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0);
  c.toBlob((b) => {
    stopCamera();
    setSourceFromCanvas(c, b ? b.size : 0, 'Foto kamera');
  }, 'image/jpeg', 0.95);
});

els.btnSample.addEventListener('click', () => {
  const W = 1300, H = 1750;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#4a4238';
  x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(0,0,0,0.25)';
  for (let i = 0; i < 900; i++) x.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  const ang = -2.2 * Math.PI / 180;
  const cx = W / 2, cy = H / 2;
  const pw = 1020, ph = 1420;
  x.save();
  x.translate(cx, cy);
  x.rotate(ang);
  x.fillStyle = 'rgba(0,0,0,0.45)';
  x.fillRect(-pw / 2 + 16, -ph / 2 + 22, pw, ph);
  x.fillStyle = '#fdfcf7';
  x.fillRect(-pw / 2, -ph / 2, pw, ph);
  x.fillStyle = '#1d1d1b';
  x.textBaseline = 'top';
  let ty = -ph / 2 + 84;
  const tx = -pw / 2 + 84, tw = pw - 168;
  x.font = '700 40px Georgia, serif';
  wrapText(x, 'BAB 4 — PENGOLAHAN CITRA DIGITAL', tx, ty, tw, 52);
  ty += 120;
  x.font = '400 31px Georgia, serif';
  const paras = [
    'Perpustakaan kampus menyimpan ribuan buku yang hanya boleh dibaca di tempat. Mahasiswa yang ingin mempelajari kembali isinya di rumah biasanya memotret halaman buku dengan kamera ponsel.',
    'Foto halaman buku sering miring, berbayang, dan teksnya tidak dapat disalin. Selain itu, ukuran berkas foto yang besar memenuhi memori ponsel dan lambat dibagikan melalui grup percakapan.',
    'Kompresi JPEG bekerja dengan membagi citra menjadi blok delapan kali delapan piksel, lalu menerapkan transformasi kosinus diskret. Koefisien hasil transformasi dikuantisasi sehingga detail yang tidak peka bagi mata manusia dibuang.',
    'Berbeda dengan foto, teks murni hanya menyimpan kode karakter. Satu halaman buku yang dipotret dapat berukuran dua megabyte, sedangkan teks hasil ekstraksinya hanya beberapa kilobyte saja.',
    'Karena itu, mendigitalisasi buku menjadi teks adalah cara paling hemat untuk menyimpan dan membagikan isi bacaan, terutama ketika koneksi internet sedang lambat.'
  ];
  paras.forEach((p) => { ty = wrapText(x, p, tx, ty, tw, 46) + 34; });
  x.font = '400 24px Georgia, serif';
  x.fillStyle = '#6b675c';
  x.fillText('Sistem Multimedia — bahan bacaan contoh untuk LensaTeks', tx, ph / 2 - 74);
  x.restore();

  const cos = Math.cos(ang), sin = Math.sin(ang);
  const rot = (px, py) => ({ x: cx + px * cos - py * sin, y: cy + px * sin + py * cos });
  const corners = [rot(-pw / 2, -ph / 2), rot(pw / 2, -ph / 2), rot(pw / 2, ph / 2), rot(-pw / 2, ph / 2)];
  c.toBlob((b) => {
    setSourceFromCanvas(c, b ? b.size : 0, 'Foto contoh', { skipAuto: true });
    state.corners = corners;
    drawCropOverlay();
    toast('Foto contoh dimuat. Periksa sudutnya, lalu klik Lanjut & Baca Teks.');
  }, 'image/jpeg', 0.92);
});

function wrapText(x, text, tx, ty, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (x.measureText(test).width > maxW && line) {
      x.fillText(line, tx, ty);
      ty += lh;
      line = w;
    } else {
      line = test;
    }
  }
  if (line) { x.fillText(line, tx, ty); ty += lh; }
  return ty;
}

/* =========================================================================
   STEP 2: EDITOR SUDUT CROP & OPENCV AUTO-CROP
   ========================================================================= */
function markCropDirty() {
  state.warpDirty = true;
  state.needsOcr = true;
  state.draftWarpBlob = null;
  scheduleDraftSave(500);
}

function resetCorners() {
  const w = state.srcCanvas.width, h = state.srcCanvas.height;
  const mx = w * 0.06, my = h * 0.06;
  state.corners = [
    { x: mx, y: my }, { x: w - mx, y: my },
    { x: w - mx, y: h - my }, { x: mx, y: h - my }
  ];
  markCropDirty();
  drawCropOverlay();
}
els.btnResetCorners.addEventListener('click', () => {
  resetCorners();
  maybeRefreshWarp();
});

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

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
  const ctx = els.cropThumb.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const xs = state.corners.map((p) => p.x), ys = state.corners.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys));
  const x1 = Math.min(state.srcCanvas.width, Math.max(...xs)), y1 = Math.min(state.srcCanvas.height, Math.max(...ys));
  ctx.fillStyle = '#EFEFEA';
  ctx.fillRect(0, 0, els.cropThumb.width, els.cropThumb.height);
  if (x1 > x0 && y1 > y0) {
    try {
      ctx.drawImage(state.srcCanvas, x0, y0, x1 - x0, y1 - y0, 0, 0, els.cropThumb.width, els.cropThumb.height);
    } catch (e) { }
  }
}

function drawCropOverlay() {
  if (!state.corners || !state.srcCanvas.width) return;
  const w = state.srcCanvas.width, h = state.srcCanvas.height;
  if (els.cropSvg) els.cropSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
  els.cropPoly.setAttribute('points', state.corners.map((p) => p.x + ',' + p.y).join(' '));
  const xs = state.corners.map((p) => p.x), ys = state.corners.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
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
  if (els.cropSize && d) els.cropSize.textContent = 'Ukuran crop: ' + d.w + ' x ' + d.h + ' px';
  updateCropThumb();
}

function showLoupe(ev, idx) {
  if (!els.loupe || !els.loupeCanvas || !state.corners || !state.srcCanvas.width) return;
  const labels = ['1, Kiri Atas', '2, Kanan Atas', '3, Kanan Bawah', '4, Kiri Bawah'];
  const p = state.corners[idx];
  const wrapRect = els.cropWrap.getBoundingClientRect();
  const px = ev.clientX - wrapRect.left;
  const py = ev.clientY - wrapRect.top;
  els.loupe.hidden = false;
  els.loupe.style.left = Math.min(Math.max(px - 66, 0), Math.max(0, wrapRect.width - 132)) + 'px';
  els.loupe.style.top = Math.min(Math.max(py - 168, 0), Math.max(0, wrapRect.height - 150)) + 'px';
  if (els.loupeLabel) els.loupeLabel.textContent = labels[idx] || '';
  const ctx = els.loupeCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const s = 90;
  const sx = Math.min(Math.max(p.x - s / 2, 0), Math.max(0, state.srcCanvas.width - s));
  const sy = Math.min(Math.max(p.y - s / 2, 0), Math.max(0, state.srcCanvas.height - s));
  try {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 120, 120);
    ctx.drawImage(state.srcCanvas, sx, sy, s, s, 0, 0, 120, 120);
    ctx.strokeStyle = '#0A0A0A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(60, 0); ctx.lineTo(60, 120);
    ctx.moveTo(0, 60); ctx.lineTo(120, 60);
    ctx.stroke();
  } catch (e) { }
}

function hideLoupe() { if (els.loupe) els.loupe.hidden = true; }

function maybeRefreshWarp() {
  if (!state.warpColor || !state.corners || els.warpStage.hidden) return;
  try { doWarp(false); } catch (e) { }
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
      if (!rect.width || !rect.height) return;
      const nx = (ev.clientX - rect.left) / rect.width * state.srcCanvas.width;
      const ny = (ev.clientY - rect.top) / rect.height * state.srcCanvas.height;
      state.corners[idx].x = Math.min(Math.max(nx, 0), state.srcCanvas.width);
      state.corners[idx].y = Math.min(Math.max(ny, 0), state.srcCanvas.height);
      markCropDirty();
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
      if (!rect.width || !rect.height) return;
      const dx = (ev.clientX - lastX) / rect.width * state.srcCanvas.width;
      const dy = (ev.clientY - lastY) / rect.height * state.srcCanvas.height;
      lastX = ev.clientX;
      lastY = ev.clientY;
      pair.forEach((idx) => {
        state.corners[idx].x = Math.min(Math.max(state.corners[idx].x + dx, 0), state.srcCanvas.width);
        state.corners[idx].y = Math.min(Math.max(state.corners[idx].y + dy, 0), state.srcCanvas.height);
      });
      markCropDirty();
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

els.cropWrap.addEventListener('pointerdown', (e) => {
  if (!state.corners || !state.srcCanvas.width) return;
  if (e.target.closest('.handle, .edge-handle')) return;
  e.preventDefault();
  const rect = els.srcImg.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  let lastX = e.clientX, lastY = e.clientY;
  const start = state.corners.map((p) => ({ x: p.x, y: p.y }));
  const move = (ev) => {
    const dx = (ev.clientX - lastX) / rect.width * state.srcCanvas.width;
    const dy = (ev.clientY - lastY) / rect.height * state.srcCanvas.height;
    lastX = ev.clientX;
    lastY = ev.clientY;
    const xs = state.corners.map((p) => p.x), ys = state.corners.map((p) => p.y);
    const maxDx = Math.max(0, state.srcCanvas.width - Math.max(...xs));
    const minDx = -Math.min(...xs);
    const minDy = -Math.min(...ys);
    const maxDy = Math.max(0, state.srcCanvas.height - Math.max(...ys));
    const useDx = Math.min(Math.max(dx, minDx), maxDx);
    const useDy = Math.min(Math.max(dy, minDy), maxDy);
    state.corners.forEach((p) => {
      p.x = Math.min(Math.max(p.x + useDx, 0), state.srcCanvas.width);
      p.y = Math.min(Math.max(p.y + useDy, 0), state.srcCanvas.height);
    });
    const totalDx = state.corners[0].x - start[0].x;
    const totalDy = state.corners[0].y - start[0].y;
    state.corners.forEach((p, i) => {
      p.x = start[i].x + totalDx;
      p.y = start[i].y + totalDy;
    });
    markCropDirty();
    drawCropOverlay();
  };
  const up = () => {
    els.cropWrap.removeEventListener('pointermove', move);
    els.cropWrap.removeEventListener('pointerup', up);
    els.cropWrap.removeEventListener('pointercancel', up);
    maybeRefreshWarp();
  };
  els.cropWrap.addEventListener('pointermove', move);
  els.cropWrap.addEventListener('pointerup', up);
  els.cropWrap.addEventListener('pointercancel', up);
});

function rotateSource(deg) {
  if (!state.srcCanvas.width) { toast('Ambil foto dulu.'); return; }
  const rad = deg * Math.PI / 180;
  const w = state.srcCanvas.width, h = state.srcCanvas.height;
  const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const nw = Math.round(w * cos + h * sin), nh = Math.round(w * sin + h * cos);
  const c = document.createElement('canvas');
  c.width = nw;
  c.height = nh;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, nw, nh);
  x.translate(nw / 2, nh / 2);
  x.rotate(rad);
  x.drawImage(state.srcCanvas, -w / 2, -h / 2);
  setSourceFromCanvas(c, state.origBytes, 'Foto diputar', { stayOnStep: true });
  toast('Foto diputar ' + deg + '°. Sudut direset ke bingkai penuh.');
}
els.btnRotateLeft.addEventListener('click', () => rotateSource(-90));
els.btnRotateRight.addEventListener('click', () => rotateSource(90));
els.btnRotateFineLeft.addEventListener('click', () => rotateSource(-5));
els.btnRotateFineRight.addEventListener('click', () => rotateSource(5));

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
    markCropDirty();
    drawCropOverlay();
  });
});

/* ================= OPENCV AUTO-CROP ================= */
let cvReady = false;
if (els.opencvScript) {
  els.opencvScript.addEventListener('error', () => {
    clearInterval(cvPoll);
    els.cvStatus.textContent = 'OpenCV.js: tidak termuat (jaringan CDN). Crop manual dengan empat titik tetap berfungsi penuh.';
  });
}
const cvPoll = setInterval(() => {
  if (typeof window.cv !== 'undefined' && window.cv && typeof window.cv.Mat === 'function') {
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
  const sum = pts.map((p) => p.x + p.y), diff = pts.map((p) => p.x - p.y);
  const tl = pts[sum.indexOf(Math.min(...sum))];
  const br = pts[sum.indexOf(Math.max(...sum))];
  const tr = pts[diff.indexOf(Math.max(...diff))];
  const bl = pts[diff.indexOf(Math.min(...diff))];
  return [tl, tr, br, bl];
}

function runAutoCrop() {
  if (!state.srcCanvas.width) { toast('Ambil foto dulu.'); return false; }
  if (!cvReady) { toast('OpenCV belum siap. Atur empat titik secara manual, hasilnya sama.'); return false; }
  els.btnAutoCrop.click();
  return true;
}

els.btnAutoCrop.addEventListener('click', () => {
  const cv = window.cv;
  if (!state.srcCanvas.width) { toast('Ambil foto dulu.'); return; }
  if (!cvReady || !cv) { toast('OpenCV belum siap. Atur empat titik secara manual, hasilnya sama.'); return; }
  const mats = [];
  const track = (m) => { mats.push(m); return m; };
  try {
    const sw = state.srcCanvas.width, sh = state.srcCanvas.height;
    const detScale = Math.min(1, 1000 / Math.max(sw, sh));
    const dw = Math.max(2, Math.round(sw * detScale)), dh = Math.max(2, Math.round(sh * detScale));
    const small = document.createElement('canvas');
    small.width = dw; small.height = dh;
    small.getContext('2d', { willReadFrequently: true }).drawImage(state.srcCanvas, 0, 0, dw, dh);

    const src = track(cv.imread(small));
    const gray = track(new cv.Mat());
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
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
        best = pts;
        bestArea = area;
      }
    };
    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i);
      try { tryContour(cnt); } finally { cnt.delete(); }
    }
    if (!best) {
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
      state.corners = orderPoints(best.map((p) => ({ x: p.x / detScale, y: p.y / detScale })));
      markCropDirty();
      drawCropOverlay();
      els.cropStatus.textContent = 'Sudut terdeteksi otomatis, geser titik kalau kurang pas.';
      toast('Sudut halaman terdeteksi.');
    } else {
      els.cropStatus.textContent = 'Tidak terdeteksi jelas, geser empat titik secara manual.';
      toast('Tepi halaman tidak ditemukan jelas. Geser empat titik secara manual.');
    }
  } catch (err) {
    els.cropStatus.textContent = 'Deteksi otomatis gagal, geser empat titik secara manual.';
    toast('Deteksi otomatis gagal. Crop manual tetap bisa dipakai.');
  } finally {
    for (const m of mats) { try { m.delete(); } catch (e) { } }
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
  return M.map((r) => r[n]);
}

function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solveLinear(A, b);
  h.push(1);
  return h;
}

function warpPerspectiveCv(srcCanvas, corners) {
  const cv = window.cv;
  if (!cvReady || !cv) return null;
  let W = Math.round(Math.max(dist(corners[0], corners[1]), dist(corners[3], corners[2])));
  let H = Math.round(Math.max(dist(corners[0], corners[3]), dist(corners[1], corners[2])));
  const cap = 2400, s = Math.min(1, cap / Math.max(W, H));
  W = Math.max(2, Math.round(W * s)); H = Math.max(2, Math.round(H * s));
  const mats = [];
  try {
    const src = cv.imread(srcCanvas); mats.push(src);
    const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [
      corners[0].x, corners[0].y, corners[1].x, corners[1].y,
      corners[2].x, corners[2].y, corners[3].x, corners[3].y
    ]); mats.push(srcPts);
    const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]); mats.push(dstPts);
    const M = cv.getPerspectiveTransform(srcPts, dstPts); mats.push(M);
    const dst = new cv.Mat(); mats.push(dst);
    cv.warpPerspective(src, dst, M, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    cv.imshow(out, dst);
    return out;
  } catch (e) { return null; }
  finally { for (const m of mats) { try { m.delete(); } catch (e2) { } } }
}

function warpPerspective(srcCanvas, corners) {
  const cvOut = warpPerspectiveCv(srcCanvas, corners);
  if (cvOut) return cvOut;
  let W = Math.round(Math.max(dist(corners[0], corners[1]), dist(corners[3], corners[2])));
  let H = Math.round(Math.max(dist(corners[0], corners[3]), dist(corners[1], corners[2])));
  const cap = 2400, s = Math.min(1, cap / Math.max(W, H));
  W = Math.max(2, Math.round(W * s)); H = Math.max(2, Math.round(H * s));
  const dst = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  const Hm = homography(dst, corners);
  const sw = srcCanvas.width, sh = srcCanvas.height;
  const sdata = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const octx = out.getContext('2d', { willReadFrequently: true });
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

function grayNormalized(src) {
  const w = src.width, h = src.height;
  const ctx = src.getContext('2d', { willReadFrequently: true });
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
      const v = gray[i] / bg * 200;
      out[i] = v;
      if (v < lo) lo = v; if (v > hi) hi = v;
    }
  }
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

function makeOcrGray(src, targetW) {
  const norm = grayNormalized(src);
  const sharp = unsharp(norm.gray, norm.w, norm.h);
  targetW = targetW || 2400;
  const scale = norm.w < targetW ? targetW / norm.w : 1;
  const out = document.createElement('canvas');
  out.width = Math.round(norm.w * scale); out.height = Math.round(norm.h * scale);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const tmp = document.createElement('canvas'); tmp.width = norm.w; tmp.height = norm.h;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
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

function rotateCanvas(src, angleDeg) {
  if (!angleDeg) return src;
  const rad = angleDeg * Math.PI / 180;
  const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const out = document.createElement('canvas');
  out.width = Math.round(src.width * cos + src.height * sin);
  out.height = Math.round(src.width * sin + src.height * cos);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

function estimateSkewAngle(src) {
  const cv = window.cv;
  if (!cvReady || !cv) return 0;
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
  finally { for (const mm of mats) { try { mm.delete(); } catch (e2) { } } }
}

function deskewCanvas(src) {
  try {
    const angle = estimateSkewAngle(src);
    if (!angle) return src;
    return rotateCanvas(src, angle);
  } catch (e) { return src; }
}

function denoiseCanvas(src) {
  const cv = window.cv;
  if (cvReady && cv) {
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
    } catch (e) { }
    finally { for (const mm of mats) { try { mm.delete(); } catch (e2) { } } }
  }
  let work = src;
  if (src.width * src.height > 3000000) {
    const s = Math.sqrt(3000000 / (src.width * src.height));
    work = upscaleCanvas(src, s);
  }
  const w = work.width, h = work.height;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const octx = out.getContext('2d', { willReadFrequently: true });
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

function makeOtsuCanvas(grayCanvas) {
  const w = grayCanvas.width, h = grayCanvas.height;
  const ctx = grayCanvas.getContext('2d', { willReadFrequently: true });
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
  const octx = out.getContext('2d', { willReadFrequently: true });
  const oimg = octx.createImageData(w, h), od = oimg.data;
  for (let i = 0; i < w * h; i++) {
    const v = d[i * 4] > thr ? 255 : 0;
    od[i * 4] = v; od[i * 4 + 1] = v; od[i * 4 + 2] = v; od[i * 4 + 3] = 255;
  }
  octx.putImageData(oimg, 0, 0);
  return out;
}

function makeBw(src) {
  const w = src.width, h = src.height;
  const cv = window.cv;
  if (cvReady && cv) {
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
    } catch (e) { }
    finally { for (const mm of mats) { try { mm.delete(); } catch (e2) { } } }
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
  const ctx = out.getContext('2d', { willReadFrequently: true });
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
  const ctx = out.getContext('2d', { willReadFrequently: true });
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
  state.needsOcr = true;
  renderWarpPreview();
  refreshOutputs();
}

function renderWarpPreview() {
  const src = state.viewMode === 'bw' ? state.warpBw : (state.warpAdj || state.warpColor);
  if (!src) return;
  els.warpCanvas.width = src.width;
  els.warpCanvas.height = src.height;
  els.warpCanvas.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0);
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
  return new Promise((resolve) => {
    if (!state.corners) { toast('Ambil foto dulu.'); resolve(false); return; }
    els.btnWarp.disabled = true;
    els.btnWarp.textContent = 'Meluruskan…';
    setTimeout(() => {
      let ok = false;
      try {
        state.warpColor = warpPerspective(state.srcCanvas, state.corners);
        state.warpAdj = applyBrightContrast(state.warpColor);
        state.warpBw = makeBw(state.warpAdj);
        state.warpDirty = false;
        state.draftWarpBlob = null;
        els.warpStage.hidden = false;
        renderWarpPreview();
        els.cardProcess.classList.add('done');
        els.statusProcess.textContent = 'Lurus · ' + state.warpColor.width + '×' + state.warpColor.height + ' px';
        els.statusOcr.textContent = 'Siap di-OCR';
        if (scroll) els.warpStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
        ok = true;
      } catch (e) {
        toast('Pelurusan gagal. Coba atur ulang titik sudutnya.');
      }
      els.btnWarp.disabled = false;
      els.btnWarp.textContent = 'Pratinjau Pelurusan';
      updateProgress();
      if (ok) {
        refreshOutputs();
        scheduleDraftSave(350);
      }
      resolve(ok);
    }, 30);
  });
}

els.btnWarp.addEventListener('click', () => doWarp(true));

els.btnNext2.addEventListener('click', async () => {
  if (!state.corners) { toast('Ambil foto dulu.'); return; }
  els.btnNext2.disabled = true;
  els.btnNext2.textContent = 'Memproses…';
  const needWarp = !state.warpColor || state.warpDirty;
  const ok = needWarp ? await doWarp(false) : true;
  els.btnNext2.textContent = 'Lanjut';
  els.btnNext2.disabled = false;
  if (!ok) return;

  setWorkspaceTab('ocr');
  goToStep(3);
  await refreshOutputs();

  if (state.needsOcr || !els.ocrText.value.trim()) {
    state.needsOcr = false;
    runOcr(false);
  }
});

let bcTimer = null;
function onBcChange() {
  if (els.brightRange) { state.bright = Number(els.brightRange.value) || 0; els.brightOut.textContent = String(state.bright); }
  if (els.contrastRange) { state.contrast = Number(els.contrastRange.value) || 0; els.contrastOut.textContent = String(state.contrast); }
  state.needsOcr = true;
  clearTimeout(bcTimer);
  bcTimer = setTimeout(() => {
    if (!state.warpColor && state.corners) doWarp(false);
    else refreshWarpAdj();
  }, 150);
}
if (els.brightRange) els.brightRange.addEventListener('input', onBcChange);
if (els.contrastRange) els.contrastRange.addEventListener('input', onBcChange);

/* =========================================================================
   STEP 3: OCR (TESSERACT.JS) — SEMUA MODE DIPERTAHANKAN
   ========================================================================= */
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
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, out.width, out.height);
  return out;
}

async function getOcrWorker() {
  if (state.ocrWorker) return state.ocrWorker;
  if (state.ocrWorkerStarting) return state.ocrWorkerStarting;
  state.ocrWorkerStarting = (async () => {
    const worker = await window.Tesseract.createWorker('ind+eng', 1, {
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
  if (w && w.terminate) { try { const r = w.terminate(); if (r && r.catch) r.catch(() => { }); } catch (e) { } }
}

let ocrPreloadStarted = false;
function preloadOcrWorker() {
  if (ocrPreloadStarted) return;
  ocrPreloadStarted = true;
  if (typeof window.Tesseract === 'undefined') return;
  getOcrWorker().catch(() => { });
}
window.addEventListener('pointerdown', preloadOcrWorker, { once: true });
window.addEventListener('keydown', preloadOcrWorker, { once: true });
setTimeout(preloadOcrWorker, 4000);

function setOcrButtons(disabled) {
  state.ocrRunning = disabled;
  if (els.ocrProgressWrap) els.ocrProgressWrap.hidden = !disabled;
  if (els.ocrProgressRow) els.ocrProgressRow.hidden = !disabled;
  if (els.btnOcrCancel) { els.btnOcrCancel.hidden = !disabled; els.btnOcrCancel.disabled = false; }
}

function tick() { return new Promise((r) => setTimeout(r, 0)); }

function setWorkerPsm(worker, psm) {
  if (worker && worker.setParameters) {
    return worker.setParameters({
      tessedit_pageseg_mode: String(psm),
      preserve_interword_spaces: '1',
      user_defined_dpi: '300'
    });
  }
  return Promise.resolve();
}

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

function mergePassLines(passes) {
  const maxLines = Math.max(...passes.map((p) => p.lines.length), 0);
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
  if (!state.warpColor) { toast('Luruskan foto dulu sebelum OCR.'); return; }
  if (typeof window.Tesseract === 'undefined') {
    toast('Library OCR (Tesseract.js) belum termuat. Cek koneksi lalu coba lagi.');
    return;
  }
  setOcrButtons(true);
  els.ocrProgressBar.style.width = '0%';
  els.ocrProgressLabel.textContent = accurate ? 'Mode akurat: membaca dengan resolusi lebih tinggi…' : 'Menyiapkan mesin OCR…';
  els.statusOcr.textContent = 'Membaca teks…';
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
      els.ocrProgressLabel.textContent = 'Keyakinan rendah, mencoba varian lain…';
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
    els.cardWorkspace.classList.add('done');
    els.statusOcr.textContent = best.text
      ? 'OCR selesai · keyakinan ' + Math.round(best.conf) + '%' + (accurate ? ' · mode akurat' : '')
      : 'Tidak ada teks terbaca';
    toast(best.text ? 'OCR selesai. Teks bisa disunting dan disimpan.' : 'Tidak ada teks yang terbaca dari foto ini.');
  } catch (e) {
    els.statusOcr.textContent = 'OCR gagal';
    toast('OCR gagal berjalan. Coba lagi, atau pakai foto yang lebih terang.');
  }
  setOcrButtons(false);
  updateTextStats();
  refreshOutputs();
  scheduleDraftSave(300);
}

async function runOcrMax() {
  if (!state.warpColor) { toast('Luruskan foto dulu sebelum OCR.'); return; }
  if (typeof window.Tesseract === 'undefined') {
    toast('Library OCR (Tesseract.js) belum termuat. Cek koneksi lalu coba lagi.');
    return;
  }
  state.ocrCancel = false;
  setOcrButtons(true);
  els.ocrProgressBar.style.width = '0%';
  els.statusOcr.textContent = 'OCR Maksimal berjalan…';
  const totalPasses = 5;
  const variantNames = ['grayscale', 'biner adaptif', 'biner Otsu'];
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
      state.ocrPass = { index, total: totalPasses, label: 'Pass ' + (index + 1) + '/' + totalPasses + ': ' + label };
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
    if (!state.ocrCancel) passes.push(await runPass(3, variants[bestVariant], 4, variantNames[bestVariant] + ', PSM 4'));
    if (!state.ocrCancel) passes.push(await runPass(4, variants[bestVariant], 11, variantNames[bestVariant] + ', PSM 11'));

    if (state.ocrCancel) {
      els.statusOcr.textContent = 'OCR dibatalkan';
      toast('OCR Maksimal dibatalkan. Teks sebelumnya tetap tersimpan.');
    } else {
      const merged = mergePassLines(passes);
      state.ocrConfidence = merged.text ? Math.round(merged.conf) : null;
      els.ocrText.value = merged.text;
      els.ocrText.scrollTop = 0;
      els.cardWorkspace.classList.add('done');
      els.statusOcr.textContent = merged.text
        ? 'OCR Maksimal selesai · keyakinan ' + Math.round(merged.conf) + '%'
        : 'Tidak ada teks terbaca';
      toast(merged.text ? 'OCR Maksimal selesai. Teks bisa disunting.' : 'Tidak ada teks yang terbaca dari foto ini.');
    }
  } catch (e) {
    if (!state.ocrCancel) toast('OCR Maksimal gagal berjalan. Coba lagi, atau pakai foto yang lebih terang.');
  }
  state.ocrCancel = false;
  setOcrButtons(false);
  updateTextStats();
  refreshOutputs();
  scheduleDraftSave(300);
}

function segmentTextLines(grayCanvas) {
  const w = grayCanvas.width, h = grayCanvas.height;
  if (!w || !h) return [];
  const smallW = Math.min(1200, w);
  const scale = smallW / w;
  const smallH = Math.max(1, Math.round(h * scale));
  const small = document.createElement('canvas');
  small.width = smallW; small.height = smallH;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  if (!sctx) return [];
  sctx.drawImage(grayCanvas, 0, 0, smallW, smallH);
  const data = sctx.getImageData(0, 0, smallW, smallH).data;
  const minInk = Math.max(4, Math.round(smallW * 0.02));
  const isTextRow = new Array(smallH).fill(false);
  for (let y = 0; y < smallH; y++) {
    let ink = 0;
    const rowOff = y * smallW * 4;
    for (let x = 0; x < smallW; x++) if (data[rowOff + x * 4] < 160) ink++;
    isTextRow[y] = ink >= minInk;
  }
  const mergeGap = 10, minH = 6, maxH = 120;
  const groups = [];
  let start = -1, last = -1;
  for (let y = 0; y <= smallH; y++) {
    const on = y < smallH && isTextRow[y];
    if (on) { if (start < 0) start = y; last = y; }
    else if (start >= 0 && y - last > mergeGap) { groups.push([start, last]); start = -1; }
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
  out.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, box.y0, src.width, out.height, 0, 0, src.width, out.height);
  return out;
}

function upscaleLineCanvas(src) {
  const targetH = 70;
  if (src.height >= targetH) return src;
  return upscaleCanvas(src, targetH / src.height);
}

async function runOcrLine() {
  if (!state.warpColor) { toast('Luruskan foto dulu sebelum OCR.'); return; }
  if (typeof window.Tesseract === 'undefined') {
    toast('Library OCR (Tesseract.js) belum termuat. Cek koneksi lalu coba lagi.');
    return;
  }
  state.ocrCancel = false;
  setOcrButtons(true);
  els.ocrProgressBar.style.width = '0%';
  els.statusOcr.textContent = 'OCR Per Baris berjalan…';
  try {
    els.ocrProgressLabel.textContent = 'Mendeteksi baris teks…';
    await tick();
    const ocrSrc = state.warpAdj || state.warpColor;
    const gray = makeOcrGray(ocrSrc);
    const boxes = segmentTextLines(gray);
    if (boxes.length < 3 || boxes.length > 80) {
      const found = boxes.length;
      setOcrButtons(false);
      await runOcr(false);
      els.statusOcr.textContent = 'Segmentasi baris menemukan ' + found + ' baris, memakai baca halaman penuh. ' + els.statusOcr.textContent;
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
      els.statusOcr.textContent = 'OCR dibatalkan';
      toast('OCR Per Baris dibatalkan. Teks sebelumnya tetap tersimpan.');
    } else {
      const merged = cleanOcrText(lines.join('\n'));
      const meanConf = confCount ? confSum / confCount : 0;
      state.ocrConfidence = merged ? Math.round(meanConf) : null;
      els.ocrText.value = merged;
      els.ocrText.scrollTop = 0;
      els.cardWorkspace.classList.add('done');
      els.statusOcr.textContent = merged
        ? 'OCR Per Baris selesai · ' + boxes.length + ' baris · keyakinan ' + Math.round(meanConf) + '%'
        : 'Tidak ada teks terbaca';
      toast(merged ? 'OCR Per Baris selesai. Teks bisa disunting.' : 'Tidak ada teks yang terbaca dari foto ini.');
    }
  } catch (e) {
    if (!state.ocrCancel) toast('OCR Per Baris gagal berjalan. Coba lagi, atau pakai foto yang lebih terang.');
  }
  state.ocrCancel = false;
  setOcrButtons(false);
  updateTextStats();
  refreshOutputs();
  scheduleDraftSave(300);
}

if (els.btnOcrCancel) {
  els.btnOcrCancel.addEventListener('click', () => {
    state.ocrCancel = true;
    els.btnOcrCancel.disabled = true;
    els.ocrProgressLabel.textContent = 'Membatalkan setelah pass ini selesai…';
  });
}

function updateTextStats() {
  const t = els.ocrText.value;
  const words = t.trim() ? t.trim().split(/\s+/).length : 0;
  els.statChars.textContent = t.length + ' karakter';
  els.statWords.textContent = words + ' kata';
  els.btnCopyText.disabled = !t;
  els.btnDlTxt.disabled = !t.trim();
  els.btnDlPdf.disabled = !t.trim();
  updateProgress();
}
els.ocrText.addEventListener('input', () => {
  updateTextStats();
  updateTextSizeDisplay();
  scheduleDraftSave(500);
});
if (els.pageNumberInput) {
  els.pageNumberInput.addEventListener('input', () => scheduleDraftSave(500));
}

els.btnCopyText.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(els.ocrText.value); toast('Teks tersalin.'); }
  catch (e) { els.ocrText.select(); document.execCommand('copy'); toast('Teks tersalin.'); }
});

/* =========================================================================
   KOMPRESI OTOMATIS VIA HTML5 CANVAS + WATERMARK & EKSPOR
   ========================================================================= */
function scannerLabel() {
  const n = els.scannerName.value.trim();
  if (n) return n;
  if (state.user && state.user.displayName) return state.user.displayName;
  return '(nama pemindai belum diisi)';
}

function dateLabel() {
  return new Date().toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' });
}

function buildTxt(textOverride, scannerOverride) {
  const name = scannerOverride || scannerLabel();
  const body = (textOverride != null ? textOverride : els.ocrText.value).trim();
  const bar = '='.repeat(46);
  return bar + '\n' +
    'LENSATEKS — HASIL PINDAI\n' +
    'Dipindai oleh: ' + name + '\n' +
    'Tanggal: ' + dateLabel() + '\n' +
    bar + '\n\n' +
    body + '\n\n' +
    bar + '\n' +
    'Dokumen hasil digitisasi LensaTeks. Watermark nama\n' +
    'pemindai disisipkan otomatis untuk menandai kepemilikan\n' +
    'dan mencegah penyebaran massal tanpa izin.\n';
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function renderScaledCanvas(src, scale) {
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, w, h);

  const name = els.scannerName.value.trim() || (state.user && state.user.displayName) || '';
  if (name) {
    const strip = Math.max(26, Math.round(h * 0.045));
    x.fillStyle = 'rgba(10,10,10,0.78)';
    x.fillRect(0, h - strip, w, strip);
    x.fillStyle = '#ffffff';
    x.font = '600 ' + Math.round(strip * 0.48) + 'px sans-serif';
    x.textBaseline = 'middle';
    x.fillText('Dipindai oleh ' + name + ' · LensaTeks', 12, h - strip / 2 + 1);
  }
  return c;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Gagal mengubah gambar ke Base64.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',');
  if (parts.length < 2) return null;
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const bin = atob(parts[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function autoCompressBackup(srcCanvas) {
  if (!srcCanvas || !srcCanvas.width) return null;

  const widthMode = els.widthSelect ? els.widthSelect.value : 'auto';
  const targetQuality = Math.min(0.95, Math.max(0.2, (Number(els.qualityRange.value) || 85) / 100));

  // Kompresi otomatis khusus Firestore: batasi dimensi awal maks 960px agar Base64 aman < 600 KB
  let scale = 1;
  if (widthMode === 'auto') {
    const maxEdge = Math.max(srcCanvas.width, srcCanvas.height);
    const cap = 960;
    if (maxEdge > cap) scale = cap / maxEdge;
  } else {
    const maxW = Number(widthMode) || 0;
    const effectiveCap = maxW > 0 ? Math.min(maxW, 1000) : 1000;
    if (srcCanvas.width > effectiveCap) scale = effectiveCap / srcCanvas.width;
  }

  let quality = widthMode === 'auto' ? Math.min(0.80, targetQuality) : targetQuality;
  let canvas = renderScaledCanvas(srcCanvas, scale);
  let dataUrl = canvas.toDataURL('image/jpeg', quality);

  // Loop jaminan ukuran string Base64 PASTI di bawah 600 KB (aman untuk limit 1 MB Firestore)
  let attempts = 0;
  while (dataUrl && dataUrl.length >= MAX_FIRESTORE_BASE64_BYTES && attempts < 24) {
    attempts++;
    if (quality > 0.45) {
      quality = Math.max(0.40, Number((quality - 0.08).toFixed(2)));
    } else {
      quality = Math.max(0.24, Number((quality - 0.05).toFixed(2)));
    }
    if (dataUrl.length > MAX_FIRESTORE_BASE64_BYTES * 1.25 || quality <= 0.58) {
      scale = Math.max(0.18, scale * 0.82);
    }
    canvas = renderScaledCanvas(srcCanvas, scale);
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  const blob = (await canvasToBlob(canvas, 'image/jpeg', quality)) || dataUrlToBlob(dataUrl);
  return blob && dataUrl
    ? { blob, dataUrl, width: canvas.width, height: canvas.height, quality, base64Bytes: dataUrl.length }
    : null;
}

function updateTextSizeDisplay() {
  const txt = els.ocrText.value.trim() ? buildTxt() : null;
  const txtBytes = txt ? new Blob([txt], { type: 'text/plain;charset=utf-8' }).size : null;
  els.sizeTxt.innerHTML = txtBytes != null ? fmtBytes(txtBytes) : '—';
  els.statTxtSize.textContent = 'teks: ' + (txtBytes != null ? fmtBytes(txtBytes) : '0 KB');
  if (state.jpegBlob && txtBytes != null) {
    els.sizeTotal.innerHTML = fmtBytes(state.jpegBlob.size + txtBytes) + pctSaved(state.origBytes, state.jpegBlob.size + txtBytes);
  } else if (state.jpegBlob) {
    els.sizeTotal.textContent = fmtBytes(state.jpegBlob.size);
  } else {
    els.sizeTotal.textContent = '—';
  }
}

let compressVersion = 0;
async function refreshOutputs() {
  const myVersion = ++compressVersion;
  els.sizeOrig.innerHTML = state.origBytes ? fmtBytes(state.origBytes) : '—';
  updateTextSizeDisplay();

  const src = state.warpAdj || state.warpColor;
  if (!src) {
    state.jpegBlob = null;
    state.jpegDataUrl = null;
    state.compressedMeta = null;
    els.sizeJpeg.textContent = '—';
    els.btnDlJpeg.disabled = true;
    return;
  }

  els.compressionInfo.textContent = 'Mengoptimalkan ukuran foto…';
  const result = await autoCompressBackup(src);
  if (myVersion !== compressVersion) return;

  if (!result || !result.blob || !result.dataUrl) {
    state.jpegBlob = null;
    state.jpegDataUrl = null;
    els.sizeJpeg.textContent = '—';
    els.btnDlJpeg.disabled = true;
    els.compressionInfo.textContent = 'Gagal membuat pratinjau kompresi.';
    return;
  }

  state.jpegBlob = result.blob;
  state.jpegDataUrl = result.dataUrl;
  state.compressedMeta = {
    width: result.width,
    height: result.height,
    quality: Math.round(result.quality * 100),
    bytes: result.blob.size,
    base64Bytes: result.base64Bytes
  };

  if (state.compressedPreviewUrl) URL.revokeObjectURL(state.compressedPreviewUrl);
  state.compressedPreviewUrl = URL.createObjectURL(result.blob);
  if (els.compressedPreview) els.compressedPreview.src = state.compressedPreviewUrl;

  const origRef = state.origBytes || result.blob.size;
  if (origRef > result.blob.size) {
    els.compressionInfo.textContent =
      'Ukuran: ' + fmtBytes(origRef) + ' → ' + fmtBytes(result.blob.size);
  } else {
    els.compressionInfo.textContent =
      'Ukuran: ' + fmtBytes(result.blob.size);
  }

  els.sizeJpeg.innerHTML = fmtBytes(result.blob.size) + pctSaved(state.origBytes, result.blob.size);
  els.btnDlJpeg.disabled = false;
  updateTextSizeDisplay();
}

els.qualityRange.addEventListener('input', () => {
  els.qualityOut.textContent = els.qualityRange.value + '%';
  refreshOutputs();
});
els.widthSelect.addEventListener('change', refreshOutputs);
els.btnCompressAutoReset.addEventListener('click', () => {
  els.qualityRange.value = '85';
  els.qualityOut.textContent = '85%';
  els.widthSelect.value = 'auto';
  refreshOutputs();
  toast('Pengaturan kompresi dikembalikan ke otomatis.');
});

function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Ekspor satu atau banyak halaman ke berkas PDF menggunakan jsPDF. */
function exportPagesToPdf({ title, pages, scannerName, filename }) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    toast('Library PDF (jsPDF) belum termuat. Coba lagi sebentar.');
    return false;
  }
  const list = (pages || []).filter((p) => (p.text || '').trim());
  if (!list.length) {
    toast('Tidak ada teks OCR untuk diekspor ke PDF.');
    return false;
  }
  const docPdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  const name = scannerName || scannerLabel();
  const pageW = docPdf.internal.pageSize.getWidth();
  const pageH = docPdf.internal.pageSize.getHeight();
  const margin = 56, maxW = pageW - margin * 2;
  const footer = () => {
    docPdf.setFontSize(9); docPdf.setTextColor(120);
    docPdf.text('Dipindai oleh ' + name + ' · LensaTeks', margin, pageH - 30);
    docPdf.setTextColor(0);
  };

  docPdf.setFont('helvetica', 'bold'); docPdf.setFontSize(13);
  docPdf.text(title || 'LENSATEKS — HASIL PINDAI', margin, margin);
  docPdf.setFont('helvetica', 'normal'); docPdf.setFontSize(10);
  docPdf.text('Dipindai oleh: ' + name, margin, margin + 16);
  docPdf.text('Tanggal: ' + dateLabel(), margin, margin + 30);
  docPdf.setLineWidth(0.7); docPdf.line(margin, margin + 40, pageW - margin, margin + 40);

  let y = margin + 64;
  list.forEach((item, idx) => {
    if (idx > 0) {
      if (y > pageH - margin - 40) { footer(); docPdf.addPage(); y = margin; }
      else { y += 10; }
    }
    if (item.heading) {
      docPdf.setFont('helvetica', 'bold'); docPdf.setFontSize(11.5);
      docPdf.text(item.heading, margin, y);
      y += 18;
    }
    docPdf.setFont('helvetica', 'normal'); docPdf.setFontSize(11);
    const lines = docPdf.splitTextToSize(item.text.trim(), maxW);
    lines.forEach((ln) => {
      if (y > pageH - margin) { footer(); docPdf.addPage(); y = margin; }
      docPdf.text(ln, margin, y);
      y += 16;
    });
  });

  footer();
  docPdf.save(filename || 'lensateks-teks.pdf');
  toast('PDF dibuat dengan watermark nama pemindai.');
  return true;
}

els.btnDlJpeg.addEventListener('click', () => {
  if (state.jpegBlob) download(state.jpegBlob, 'lensateks-pindai.jpg');
});
els.btnDlTxt.addEventListener('click', () => {
  download(new Blob([buildTxt()], { type: 'text/plain;charset=utf-8' }), 'lensateks-teks.txt');
});
els.btnDlPdf.addEventListener('click', () => {
  exportPagesToPdf({
    title: state.activeScanBook ? ('LENSATEKS — ' + state.activeScanBook.title) : 'LENSATEKS — HASIL PINDAI',
    pages: [{ heading: els.pageNumberInput.value.trim(), text: els.ocrText.value.trim() }],
    scannerName: scannerLabel(),
    filename: 'lensateks-teks.pdf'
  });
});

/* =========================================================================
   JARINGAN & DISTRIBUSI (DI DALAM PENGATURAN LANJUTAN + BAGIKAN)
   ========================================================================= */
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
    els.decisionText.textContent = 'Unduh .txt dan .jpg ke perangkat, kirim atau simpan ke akun saat ada sinyal.';
  } else if (cls === 'slow') {
    els.decisionTitle.textContent = 'Mode hemat aktif: kirim teks saja';
    els.decisionText.textContent = 'JPEG cadangan ditahan saat bagikan langsung. Teks terkirim nyaris instan.';
  } else if (cls === 'good') {
    els.decisionTitle.textContent = 'Jaringan stabil: kirim paket lengkap';
    els.decisionText.textContent = 'Teks hasil OCR dan JPEG cadangan dikirim bersamaan saat menekan Bagikan Hasil.';
  } else {
    els.decisionTitle.textContent = 'Tekan Tes Jaringan untuk keputusan kirim';
    els.decisionText.textContent = 'Sistem mengukur latensi, lalu memilih: teks saja (lambat) atau teks + JPEG (stabil).';
  }
}

els.btnPing.addEventListener('click', async () => {
  els.btnPing.disabled = true;
  els.btnPing.textContent = 'Mengukur…';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  const t0 = performance.now();
  try {
    await fetch('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/package.json', { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
    state.lastPing = performance.now() - t0;
    toast('Latensi jaringan: ' + Math.round(state.lastPing) + ' ms.');
  } catch (e) {
    state.lastPing = null;
    toast('Tes ping gagal. Kemungkinan koneksi terputus.');
  } finally {
    clearTimeout(timer);
    els.btnPing.disabled = false;
    els.btnPing.textContent = 'Tes Jaringan';
  }
  renderNetwork();
});

/* =========================================================================
   UNIFIED STORAGE ADAPTER (FIREBASE CLOUD VS MODE AKUN LOKAL INDEXEDDB)
   ========================================================================= */
function usingCloud() {
  return Boolean(isFirebaseConfigured() && fb.ready && state.user && !state.user.isLocalDemo);
}

function renderFirebaseStatus() {
  if (!els.fbStatus) return;
  if (!isFirebaseConfigured()) {
    els.fbStatus.textContent = 'Penyimpanan: Mode Akun Lokal (IndexedDB). Isi firebaseConfig di js/app.js untuk sinkronisasi Firebase.';
    if (els.authGateNote) {
      els.authGateNote.textContent = 'Masuk dengan akun Google untuk mulai memindai. Jika Firebase belum dikonfigurasi, aplikasi berjalan dalam Mode Akun Lokal di browser.';
    }
  } else if (fb.failed) {
    els.fbStatus.textContent = 'Penyimpanan: Mode Akun Lokal (Firebase tidak terjangkau saat ini).';
  } else if (usingCloud()) {
    els.fbStatus.textContent = 'Firebase Cloud: terhubung sebagai ' + (state.user.email || state.user.displayName || state.user.uid) + '.';
  } else if (state.user && state.user.isLocalDemo) {
    els.fbStatus.textContent = 'Penyimpanan: Mode Akun Lokal (Demo/Offline).';
  } else {
    els.fbStatus.textContent = 'Firebase Cloud: siap (belum masuk akun Google).';
    if (els.authGateNote) {
      els.authGateNote.textContent = 'Masuk dengan akun Google untuk mengakses pemindai, Perpustakaan, dan Arsip Gambar.';
    }
  }
}

function renderAuthProfile() {
  const u = state.user;
  if (u) {
    const display = u.displayName || u.email || 'Pengguna';
    els.userName.textContent = display;
    els.userInitial.textContent = display.trim().charAt(0).toUpperCase() || 'U';
    if (u.photoURL) {
      els.userAvatar.src = u.photoURL;
      els.userAvatar.hidden = false;
      els.userInitial.hidden = true;
    } else {
      els.userAvatar.hidden = true;
      els.userInitial.hidden = false;
    }
    if (!els.scannerName.value.trim() && u.displayName && !u.isLocalDemo) {
      els.scannerName.value = u.displayName;
      try { localStorage.setItem(SCANNER_KEY, u.displayName); } catch (e) { }
    }
  }
  renderFirebaseStatus();
}

function enterLocalDemoSession(reasonMsg) {
  const savedName = els.scannerName.value.trim();
  state.user = {
    uid: 'local-demo-user',
    displayName: savedName || 'Pengguna Lokal',
    email: 'Mode Lokal (Demo/Offline)',
    photoURL: null,
    isLocalDemo: true
  };
  try { localStorage.setItem(LOCAL_SESSION_KEY, '1'); } catch (e) { }
  renderAuthProfile();
  setPageView('home');
  toast(reasonMsg || 'Masuk dalam Mode Akun Lokal (tersimpan di browser).');
  refreshLibrary(false);
  loadUserDraft();
}

async function signInWithGoogle() {
  if (!isFirebaseConfigured()) {
    enterLocalDemoSession('Masuk dalam Mode Akun Lokal (tersimpan di browser).');
    return state.user;
  }

  els.btnGoogleLogin.disabled = true;
  try {
    const ok = await initFirebaseModules();
    if (!ok || !fb.auth) {
      enterLocalDemoSession('Firebase belum terjangkau. Masuk dalam Mode Akun Lokal.');
      return state.user;
    }
    const cred = await fb.sdk.signInWithPopup(fb.auth, fb.googleProvider);
    try { localStorage.removeItem(LOCAL_SESSION_KEY); } catch (e) { }
    state.user = cred.user;
    renderAuthProfile();
    setPageView('home');
    toast('Selamat datang, ' + (cred.user.displayName || cred.user.email) + '.');
    await Promise.all([refreshLibrary(false), loadUserDraft()]);
    return cred.user;
  } catch (err) {
    if (err && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) {
      toast('Login Google dibatalkan.');
    } else {
      console.error('Google Sign-In error:', err);
      toast('Gagal masuk dengan Google. Periksa konfigurasi Firebase Auth & domain terotorisasi.');
    }
    return null;
  } finally {
    els.btnGoogleLogin.disabled = false;
  }
}

els.btnGoogleLogin.addEventListener('click', () => { signInWithGoogle(); });

els.btnLogout.addEventListener('click', async () => {
  try {
    if (usingCloud() && fb.auth) {
      await fb.sdk.signOut(fb.auth);
    }
    try { localStorage.removeItem(LOCAL_SESSION_KEY); } catch (e) { }
    revokeAllLocalBlobUrls();
    state.user = null;
    state.books = [];
    state.allPages = [];
    state.activeScanBook = null;
    state.activeDetailBook = null;
    state.activeDetailPages = [];
    state.activeLightboxPage = null;
    state.activeDraft = null;
    if (state.draftThumbUrl) {
      URL.revokeObjectURL(state.draftThumbUrl);
      state.draftThumbUrl = null;
    }
    closeModal(els.modalBookSetup);
    closeModal(els.modalBackupImage);
    closeModal(els.modalAdvanced);
    closeModal(els.modalCompress);
    closeModal(els.modalDraftDetail);
    renderAuthProfile();
    setPageView('auth');
    toast('Kamu sudah keluar dari akun.');
  } catch (err) {
    toast('Gagal keluar dari akun.');
  }
});

/* ---------- Operasi Penyimpanan (Cloud Firestore/Storage vs IndexedDB) ---------- */
function sortBooksLatest(books) {
  books.sort((a, b) => {
    const ta = a.updatedAt && a.updatedAt.toMillis ? a.updatedAt.toMillis() : (a.updatedAtMs || 0);
    const tb = b.updatedAt && b.updatedAt.toMillis ? b.updatedAt.toMillis() : (b.updatedAtMs || 0);
    return tb - ta || a.title.localeCompare(b.title, 'id');
  });
  return books;
}

function sortPagesSequential(pages) {
  pages.sort((a, b) => {
    const oa = typeof a.pageOrder === 'number' ? a.pageOrder : Number.MAX_SAFE_INTEGER;
    const ob = typeof b.pageOrder === 'number' ? b.pageOrder : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    const ta = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : (a.createdAtMs || 0);
    const tb = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : (b.createdAtMs || 0);
    return ta - tb;
  });
  return pages;
}

function withTimeout(promise, ms, timeoutMessage) {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      const err = new Error(timeoutMessage || 'Koneksi Firestore terlalu lama (timeout).');
      err.code = 'timeout';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId) clearTimeout(timerId);
  });
}

function formatFirestoreError(err) {
  const code = err && err.code ? String(err.code) : '';
  if (code === 'permission-denied') {
    return 'Akses ditolak oleh Firestore Rules. Izinkan read/write untuk user yang login di Firebase Console > Firestore > Rules.';
  }
  if (code === 'not-found') {
    return 'Database Cloud Firestore belum dibuat di Firebase Console.';
  }
  if (code === 'timeout' || code === 'unavailable') {
    return 'Firestore tidak merespons. Pastikan Cloud Firestore Database sudah dibuat (mode Native) di Firebase Console dan koneksi stabil.';
  }
  return (err && err.message) ? err.message : 'Periksa koneksi internet dan aturan Firestore.';
}

async function storageLoadBooks() {
  if (!state.user) {
    state.books = [];
    return [];
  }
  if (usingCloud()) {
    const uid = state.user.uid;
    const { collection, getDocs } = fb.sdk;
    const booksSnap = await withTimeout(
      getDocs(collection(fb.db, 'users', uid, 'books')),
      12000,
      'Memuat koleksi dari Firestore terlalu lama.'
    );
    const books = await Promise.all(
      booksSnap.docs.map(async (bookDoc) => {
        const data = bookDoc.data() || {};
        let pageCount = 0;
        try {
          const pSnap = await getDocs(collection(fb.db, 'users', uid, 'books', bookDoc.id, 'pages'));
          pageCount = pSnap.size;
        } catch (e) { }
        return {
          id: bookDoc.id,
          title: data.title || bookDoc.id,
          category: normalizeCategory(data.category),
          author: data.author || '',
          coverUrl: data.coverUrl || '',
          updatedAt: data.updatedAt || null,
          pageCount
        };
      })
    );
    state.books = sortBooksLatest(books);
    return state.books;
  }

  const [rawBooks, rawPages] = await Promise.all([idbGetAll('books'), idbGetAll('pages')]);
  const counts = new Map();
  rawPages.forEach((p) => counts.set(p.bookId, (counts.get(p.bookId) || 0) + 1));
  const books = rawBooks.map((b) => ({
    id: b.id,
    title: b.title || b.id,
    category: normalizeCategory(b.category),
    author: b.author || '',
    coverUrl: b.coverUrl || '',
    updatedAt: b.updatedAtMs || null,
    updatedAtMs: b.updatedAtMs || 0,
    pageCount: counts.get(b.id) || 0
  }));
  state.books = sortBooksLatest(books);
  return state.books;
}

async function storageLoadBookPages(bookId) {
  if (!state.user) return [];
  if (usingCloud()) {
    const uid = state.user.uid;
    const { collection, getDocs, query, orderBy } = fb.sdk;
    const pagesCol = collection(fb.db, 'users', uid, 'books', bookId, 'pages');
    let snap;
    try {
      snap = await getDocs(query(pagesCol, orderBy('createdAt', 'asc')));
    } catch (e) {
      snap = await getDocs(pagesCol);
    }
    return sortPagesSequential(snap.docs.map((d) => {
      const data = d.data() || {};
      return {
        id: d.id,
        bookId,
        ...data,
        imageUrl: data.imageUrl || data.imageBase64 || ''
      };
    }));
  }

  const rawPages = await idbGetPagesByBook(bookId);
  const mapped = rawPages.map((p) => ({
    ...p,
    createdAt: p.createdAtMs || null,
    imageUrl: p.imageBlob ? getLocalBlobUrl(p.id, p.imageBlob) : (p.imageUrl || p.imageBase64 || '')
  }));
  return sortPagesSequential(mapped);
}

async function storageLoadAllPages() {
  if (!state.user) return [];
  if (usingCloud()) {
    const groups = await Promise.all(state.books.map((b) => storageLoadBookPages(b.id).catch(() => [])));
    return groups.flat();
  }
  const rawPages = await idbGetAll('pages');
  return rawPages.map((p) => ({
    ...p,
    createdAt: p.createdAtMs || null,
    imageUrl: p.imageBlob ? getLocalBlobUrl(p.id, p.imageBlob) : (p.imageUrl || p.imageBase64 || '')
  }));
}

async function storageSavePage({ book, pageNumber, pageOrder, ocrText, jpegBlob, jpegDataUrl, scannerName }) {
  const fileSizeKB = Math.round((jpegBlob.size / 1024) * 10) / 10;

  if (usingCloud()) {
    const uid = state.user.uid;
    const { doc, setDoc, collection, addDoc, serverTimestamp } = fb.sdk;
    const imageBase64 = jpegDataUrl || (await blobToDataUrl(jpegBlob));
    if (!imageBase64 || imageBase64.length >= MAX_FIRESTORE_BASE64_BYTES) {
      throw new Error('Ukuran gambar Base64 masih melebihi batas aman Firestore (600 KB).');
    }

    els.btnSaveToCloud.textContent = 'Menyimpan…';
    const bookPayload = {
      title: book.title,
      category: book.category,
      author: book.author || '',
      updatedAt: serverTimestamp()
    };
    if (book.coverUrl) bookPayload.coverUrl = book.coverUrl;

    const writeOps = Promise.all([
      setDoc(doc(fb.db, 'users', uid, 'books', book.id), bookPayload, { merge: true }),
      addDoc(collection(fb.db, 'users', uid, 'books', book.id, 'pages'), {
        bookTitle: book.title,
        category: book.category,
        author: book.author || '',
        pageNumber,
        pageOrder,
        ocrText,
        imageUrl: imageBase64,
        fileSizeKB,
        scannerName,
        createdAt: serverTimestamp()
      })
    ]);

    await withTimeout(
      writeOps,
      15000,
      'Penyimpanan ke Firestore timeout.'
    );
    return;
  }

  // Mode Akun Lokal (IndexedDB)
  const now = Date.now();
  const pageId = 'pg-' + now + '-' + Math.random().toString(36).slice(2, 7);
  await idbPut('books', {
    id: book.id,
    title: book.title,
    category: book.category,
    author: book.author || '',
    coverUrl: book.coverUrl || '',
    updatedAtMs: now
  });
  await idbPut('pages', {
    id: pageId,
    bookId: book.id,
    bookTitle: book.title,
    category: book.category,
    author: book.author || '',
    pageNumber,
    pageOrder,
    ocrText,
    imageBlob: jpegBlob,
    fileSizeKB,
    scannerName,
    createdAtMs: now
  });
}

async function storageDeletePage(bookId, pg) {
  if (usingCloud()) {
    const uid = state.user.uid;
    const { doc, deleteDoc } = fb.sdk;
    await deleteDoc(doc(fb.db, 'users', uid, 'books', bookId, 'pages', pg.id));
    return;
  }
  revokeLocalBlobUrl(pg.id);
  await idbDelete('pages', pg.id);
}

async function refreshLibrary(showToast) {
  state.libraryLoading = true;
  renderLibrary();
  try {
    await storageLoadBooks();
    if (showToast) toast('Perpustakaan diperbarui.');
  } catch (err) {
    console.error('Gagal memuat perpustakaan:', err);
    toast('Gagal memuat perpustakaan.');
  } finally {
    state.libraryLoading = false;
    renderLibrary();
  }
}

/* ---------- Simpan Halaman dari Step 3 ---------- */
els.btnSaveToCloud.addEventListener('click', async () => {
  if (!state.user) {
    toast('Silakan masuk dengan Google terlebih dahulu.');
    setPageView('auth');
    return;
  }
  if (!state.activeScanBook) {
    openBookSetupModal();
    return;
  }

  const book = state.activeScanBook;
  const pageNumber = els.pageNumberInput.value.trim() || ('Halaman ' + (book.nextPageIndex || 1));
  const ocrText = els.ocrText.value.trim();

  if (!ocrText && !state.jpegBlob && !state.warpColor) {
    toast('Belum ada hasil pindai yang bisa disimpan.');
    return;
  }

  els.btnSaveToCloud.disabled = true;
  const origLabel = 'Simpan';

  try {
    if ((!state.jpegBlob || !state.jpegDataUrl) && (state.warpAdj || state.warpColor)) {
      els.btnSaveToCloud.textContent = 'Mengompres…';
      await refreshOutputs();
    }
    if (!state.jpegBlob || !state.jpegDataUrl) throw new Error('Foto cadangan belum tersedia.');
    if (state.jpegDataUrl.length >= MAX_FIRESTORE_BASE64_BYTES) {
      throw new Error('Ukuran foto Base64 masih melebihi 600 KB.');
    }

    const scanner = els.scannerName.value.trim() || state.user.displayName || state.user.email || 'Pengguna LensaTeks';

    await storageSavePage({
      book,
      pageNumber,
      pageOrder: book.nextPageIndex || 1,
      ocrText,
      jpegBlob: state.jpegBlob,
      jpegDataUrl: state.jpegDataUrl,
      scannerName: scanner
    });

    state.scanJustSaved = true;
    await clearUserDraft();

    state.activeScanBook.pageCount = Math.max(state.activeScanBook.pageCount + 1, book.nextPageIndex || 1);
    els.postSaveTitle.textContent = '"' + pageNumber + '" berhasil disimpan ke ' + book.title + '.';
    els.postSaveSub.textContent = 'Lanjut memindai halaman ke-' + ((book.nextPageIndex || 1) + 1) + ' atau buka koleksi ini di Perpustakaan.';
    els.postSaveActions.hidden = false;
    els.btnSaveToCloud.hidden = true;
    toast('Halaman tersimpan di "' + book.title + '".');

    storageLoadBooks().then(() => renderLibrary()).catch(() => { });
  } catch (err) {
    console.error('Gagal menyimpan halaman:', err);
    toast('Gagal menyimpan: ' + formatFirestoreError(err));
  } finally {
    els.btnSaveToCloud.disabled = false;
    els.btnSaveToCloud.textContent = origLabel;
  }
});

/* =========================================================================
   HALAMAN 4: MODE BACA BUKU DIGITAL (E-READER) & LIGHTBOX ARSIP
   ========================================================================= */
function renderBookDetailHeader(book, pageCount) {
  if (els.bookDetailCoverWrap) {
    els.bookDetailCoverWrap.innerHTML = '';
    els.bookDetailCoverWrap.appendChild(buildCoverThumb(book));
  }
  applyCategoryBadge(els.bookDetailCategory, book.category);
  els.bookDetailTitle.textContent = book.title;
  if (book.author) {
    els.bookDetailAuthor.textContent = book.author;
    els.bookDetailAuthor.hidden = false;
  } else {
    els.bookDetailAuthor.hidden = true;
  }
  els.bookDetailStats.textContent = pageCount + ' halaman';
  if (els.btnDetailExportAllTxt) els.btnDetailExportAllTxt.disabled = pageCount === 0;
  if (els.btnDetailExportAllPdf) els.btnDetailExportAllPdf.disabled = pageCount === 0;
}

function openBackupImageModal(pg) {
  state.activeLightboxPage = pg;
  const imgSrc = pg.imageUrl || pg.imageBase64 || '';
  const sizeLabel = pg.fileSizeKB != null ? fmtBytes(Math.round(pg.fileSizeKB * 1024)) : '';
  els.hModalBackupImg.textContent = pg.pageNumber || 'Foto Cadangan';
  els.backupImgMeta.textContent = (pg.bookTitle || '') + (sizeLabel ? ' · ' + sizeLabel : '');
  els.backupImgDetailMeta.textContent =
    'Dipindai: ' + formatDateValue(pg.createdAt || pg.createdAtMs) +
    (pg.scannerName ? ' · Pemindai: ' + pg.scannerName : '');
  els.backupModalImg.src = imgSrc;
  els.btnBackupOpenTab.href = imgSrc || '#';
  els.backupModalOcrText.value = pg.ocrText || '(Tidak ada teks OCR pada halaman ini)';
  els.btnBackupCopyText.disabled = !pg.ocrText;
  els.btnBackupOpenBook.hidden = state.view === 'detail';
  openModal(els.modalBackupImage);
}

els.btnBackupOpenTab.addEventListener('click', (e) => {
  const pg = state.activeLightboxPage;
  const imgSrc = pg ? (pg.imageUrl || pg.imageBase64 || '') : '';
  if (!imgSrc) { e.preventDefault(); return; }
  if (imgSrc.startsWith('data:')) {
    e.preventDefault();
    const blob = dataUrlToBlob(imgSrc);
    if (!blob) return;
    const blobUrl = URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  }
});

els.btnBackupCopyText.addEventListener('click', async () => {
  const txt = state.activeLightboxPage ? (state.activeLightboxPage.ocrText || '') : '';
  if (!txt) { toast('Tidak ada teks OCR untuk disalin.'); return; }
  try { await navigator.clipboard.writeText(txt); toast('Teks halaman tersalin.'); }
  catch (e) { els.backupModalOcrText.select(); document.execCommand('copy'); toast('Teks halaman tersalin.'); }
});

els.btnBackupOpenBook.addEventListener('click', () => {
  const pg = state.activeLightboxPage;
  closeModal(els.modalBackupImage);
  if (!pg) return;
  const found = state.books.find((b) => b.id === pg.bookId) || {
    id: pg.bookId,
    title: pg.bookTitle || 'Koleksi',
    category: normalizeCategory(pg.category),
    author: pg.author || '',
    pageCount: 0
  };
  openBookDetailPage(found);
});

function renderReaderSheet(pg, index) {
  const sheet = document.createElement('article');
  sheet.className = 'card reader-sheet';

  const head = document.createElement('div');
  head.className = 'reader-sheet-head';

  const title = document.createElement('h2');
  title.className = 'reader-sheet-title';
  title.textContent = pg.pageNumber || ('Halaman ' + (index + 1));

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn btn-sm';
  copyBtn.textContent = 'Salin';
  copyBtn.disabled = !pg.ocrText;
  copyBtn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(pg.ocrText || ''); toast('Teks tersalin.'); }
    catch (e) { toast('Gagal menyalin teks.'); }
  });

  head.appendChild(title);
  head.appendChild(copyBtn);

  const body = document.createElement('div');
  body.className = 'reader-body';
  body.textContent = pg.ocrText || '(Tidak ada teks pada halaman ini)';

  sheet.appendChild(head);
  sheet.appendChild(body);
  return sheet;
}

function renderBookDetailPages() {
  const book = state.activeDetailBook;
  const pages = state.activeDetailPages;
  if (!book) return;

  renderBookDetailHeader(book, pages.length);
  els.bookDetailPages.innerHTML = '';

  if (pages.length === 0) {
    els.bookDetailEmpty.hidden = false;
    if (els.readerNavBar) els.readerNavBar.hidden = true;
    return;
  }
  els.bookDetailEmpty.hidden = true;

  if (state.readerPageIndex >= pages.length) state.readerPageIndex = pages.length - 1;
  if (state.readerPageIndex < 0) state.readerPageIndex = 0;

  // Populate E-Reader Navigation
  if (els.readerNavBar) {
    els.readerNavBar.hidden = false;
    els.readerPageSelect.innerHTML = '';
    pages.forEach((pg, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = (idx + 1) + ' / ' + pages.length + ' · ' + (pg.pageNumber || ('Halaman ' + (idx + 1)));
      els.readerPageSelect.appendChild(opt);
    });
    els.readerPageSelect.value = String(state.readerPageIndex);
    els.readerPageSelect.disabled = state.readerShowAll;
    els.btnReaderPrev.disabled = state.readerShowAll || state.readerPageIndex <= 0;
    els.btnReaderNext.disabled = state.readerShowAll || state.readerPageIndex >= pages.length - 1;
    els.btnReaderModeToggle.setAttribute('aria-pressed', String(state.readerShowAll));
    els.btnReaderModeToggle.textContent = state.readerShowAll ? 'Per Halaman' : 'Semua Halaman';
  }

  if (state.readerShowAll) {
    pages.forEach((pg, idx) => {
      els.bookDetailPages.appendChild(renderReaderSheet(pg, idx));
    });
  } else {
    const activePg = pages[state.readerPageIndex];
    els.bookDetailPages.appendChild(renderReaderSheet(activePg, state.readerPageIndex));
  }
}

els.btnReaderPrev.addEventListener('click', () => {
  if (state.readerPageIndex > 0) {
    state.readerPageIndex--;
    renderBookDetailPages();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

els.btnReaderNext.addEventListener('click', () => {
  if (state.readerPageIndex < state.activeDetailPages.length - 1) {
    state.readerPageIndex++;
    renderBookDetailPages();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

els.readerPageSelect.addEventListener('change', () => {
  state.readerPageIndex = Number(els.readerPageSelect.value) || 0;
  renderBookDetailPages();
});

els.btnReaderModeToggle.addEventListener('click', () => {
  state.readerShowAll = !state.readerShowAll;
  renderBookDetailPages();
});

async function openBookDetailPage(book) {
  if (!state.user) {
    setPageView('auth');
    return;
  }
  state.activeDetailBook = {
    id: book.id,
    title: book.title,
    category: normalizeCategory(book.category),
    author: book.author || '',
    coverUrl: book.coverUrl || '',
    updatedAt: book.updatedAt || book.updatedAtMs || null,
    pageCount: book.pageCount || 0
  };
  state.activeDetailPages = [];
  state.readerPageIndex = 0;
  state.readerShowAll = false;
  renderBookDetailHeader(state.activeDetailBook, state.activeDetailBook.pageCount);
  els.bookDetailEmpty.hidden = true;
  if (els.readerNavBar) els.readerNavBar.hidden = true;
  els.bookDetailPages.innerHTML = '<p class="hint">Memuat halaman…</p>';
  setPageView('detail');

  try {
    state.activeDetailPages = await storageLoadBookPages(book.id);
    state.activeDetailBook.pageCount = state.activeDetailPages.length;
    renderBookDetailPages();
  } catch (err) {
    console.error('Gagal memuat detail buku:', err);
    els.bookDetailPages.innerHTML = '';
    toast('Gagal memuat halaman.');
  }
}

async function deletePageFromDetail(book, pg) {
  if (!state.user) return;
  const ok = window.confirm('Hapus "' + (pg.pageNumber || 'halaman ini') + '" dari "' + book.title + '"?');
  if (!ok) return;
  try {
    await storageDeletePage(book.id, pg);
    toast('Halaman dihapus.');
    state.activeDetailPages = state.activeDetailPages.filter((x) => x.id !== pg.id);
    renderBookDetailPages();
    storageLoadBooks().then(() => renderLibrary()).catch(() => { });
  } catch (err) {
    console.error('Gagal menghapus halaman:', err);
    toast('Gagal menghapus halaman.');
  }
}

function addPageToDetailBook() {
  if (!state.activeDetailBook) return;
  const count = state.activeDetailPages.length;
  startScanForBook({
    ...state.activeDetailBook,
    pageCount: count,
    nextPageIndex: count + 1
  });
}

els.btnDetailBackHome.addEventListener('click', openLibraryPage);
els.btnDetailRefresh.addEventListener('click', () => {
  if (state.activeDetailBook) openBookDetailPage(state.activeDetailBook);
});
els.btnDetailAddPage.addEventListener('click', addPageToDetailBook);
els.btnDetailEmptyAdd.addEventListener('click', addPageToDetailBook);

els.btnDetailExportAllTxt.addEventListener('click', () => {
  if (!state.activeDetailBook || !state.activeDetailPages.length) return;
  const combined = state.activeDetailPages
    .map((pg, idx) => '--- ' + (pg.pageNumber || ('Halaman ' + (idx + 1))) + ' ---\n\n' + (pg.ocrText || '').trim())
    .join('\n\n\n');
  const txt = buildTxt(combined, scannerLabel());
  download(new Blob([txt], { type: 'text/plain;charset=utf-8' }), slugifyBookId(state.activeDetailBook.title) + '-lengkap.txt');
});

els.btnDetailExportAllPdf.addEventListener('click', () => {
  if (!state.activeDetailBook || !state.activeDetailPages.length) return;
  exportPagesToPdf({
    title: state.activeDetailBook.title + ' (' + state.activeDetailBook.category + ')',
    pages: state.activeDetailPages.map((pg, idx) => ({
      heading: pg.pageNumber || ('Halaman ' + (idx + 1)),
      text: pg.ocrText || ''
    })),
    scannerName: scannerLabel(),
    filename: slugifyBookId(state.activeDetailBook.title) + '-lengkap.pdf'
  });
});

/* =========================================================================
   PERSISTENSI NAMA PEMINDAI & EVENT GLOBAL
   ========================================================================= */
try {
  const savedName = localStorage.getItem(SCANNER_KEY);
  if (savedName) els.scannerName.value = savedName;
} catch (e) { }

els.scannerName.addEventListener('input', () => {
  try { localStorage.setItem(SCANNER_KEY, els.scannerName.value); } catch (e) { }
  refreshOutputs();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && state.view === 'scan' && hasUnsavedScanProgress()) {
    saveDraftNow();
  }
});
window.addEventListener('pagehide', () => {
  if (state.view === 'scan' && hasUnsavedScanProgress()) {
    saveDraftNow();
  }
  stopCamera();
  terminateOcrWorker();
});
window.addEventListener('online', renderNetwork);
window.addEventListener('offline', renderNetwork);
if (navigator.connection && navigator.connection.addEventListener) {
  navigator.connection.addEventListener('change', renderNetwork);
}

/* =========================================================================
   INISIALISASI (CLOUD FIREBASE ATAU MODE AKUN LOKAL)
   ========================================================================= */
async function initApp() {
  renderAuthProfile();
  renderNetwork();
  updateTextStats();
  setPageView('auth');

  if (isFirebaseConfigured()) {
    const ok = await initFirebaseModules();
    renderFirebaseStatus();
    if (ok && fb.auth) {
      fb.sdk.onAuthStateChanged(fb.auth, async (user) => {
        state.user = user || null;
        renderAuthProfile();
        if (user) {
          if (state.view === 'auth') setPageView('home');
          await Promise.all([refreshLibrary(false), loadUserDraft()]);
        } else {
          state.books = [];
          state.allPages = [];
          state.activeDraft = null;
          renderDraftBanner();
          setPageView('auth');
        }
      });
      return;
    }
  }

  // Pulihkan sesi Mode Akun Lokal bila sebelumnya sudah masuk
  try {
    if (localStorage.getItem(LOCAL_SESSION_KEY) === '1') {
      enterLocalDemoSession();
    }
  } catch (e) { }
}

initApp();
