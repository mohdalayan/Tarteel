/* ============================================================
   المصحف الشريف - 604-Page Madani Mushaf Application Logic
   API: AlQuran.cloud (https://api.alquran.cloud/v1)
   ============================================================ */

(() => {
  'use strict';

  const API_BASE = 'https://api.alquran.cloud/v1';
  const QURAN_COM_API = 'https://api.quran.com/api/v4';
  const QCF_FONT_BASE = 'https://verses.quran.foundation/fonts/quran/hafs/v1/woff2';
  const TOTAL_PAGES = 604;
  const SPREAD_MIN_WIDTH = 1024;

  const RECITERS = [
    { id: 'ar.alafasy', name: 'مشاري راشد العفاسي' },
    { id: 'ar.abdulbasitmurattal', name: 'عبد الباسط عبد الصمد' },
    { id: 'ar.husary', name: 'محمود خليل الحصري' },
    { id: 'ar.minshawi', name: 'محمد صديق المنشاوي' },
    { id: 'ar.mahermuaiqly', name: 'ماهر المعيقلي' },
    { id: 'ar.shaatree', name: 'أبو بكر الشاطري' }
  ];

  const THEMES = ['light', 'sepia', 'dark'];
  const STORAGE_KEYS = {
    theme: 'quran_app_theme',
    fontSize: 'quran_app_font_size',
    reciter: 'quran_app_reciter',
    bookmarks: 'quran_app_bookmarks',
    lastRead: 'quran_app_last_read',
    viewMode: 'quran_app_view_mode',
    tafsirEdition: 'quran_app_tafsir_edition',
    surahsCache: 'quran_app_surahs_v1',
    surahStartPages: 'quran_app_surah_start_pages_v1',
    metaCache: 'quran_app_meta_v1',
    ayahPageCache: 'quran_app_ayah_page_cache_v1'
  };

  const VALID_TAFSIRS = ['ar.muyassar', 'ar.jalalayn', 'en.sahih'];

  // State
  const savedLastRead = loadStorage(STORAGE_KEYS.lastRead, null);
  const state = {
    theme: loadStorage(STORAGE_KEYS.theme, 'light'),
    fontSize: clamp(Number(loadStorage(STORAGE_KEYS.fontSize, 22)) || 22, 16, 36),
    fontOffset: 0,
    reciter: loadStorage(STORAGE_KEYS.reciter, 'ar.alafasy'),
    bookmarks: loadStorage(STORAGE_KEYS.bookmarks, []),
    lastRead: savedLastRead,
    viewMode: loadStorage(STORAGE_KEYS.viewMode, 'spread') === 'single' ? 'single' : 'spread',
    tafsirEdition: VALID_TAFSIRS.includes(loadStorage(STORAGE_KEYS.tafsirEdition, 'ar.muyassar'))
      ? loadStorage(STORAGE_KEYS.tafsirEdition, 'ar.muyassar')
      : 'ar.muyassar',
    tafsirCache: new Map(), // `${page}:${edition}` -> Map<globalNumber, text>
    sidebarTab: 'surahs',
    meta: loadStorage(STORAGE_KEYS.metaCache, null),
    ayahPageCache: loadStorage(STORAGE_KEYS.ayahPageCache, {}),
    currentPage: clamp(Number(savedLastRead?.page) || 1, 1, TOTAL_PAGES),
    currentSurahNumber: 1,
    surahs: [],
    surahStartPages: loadStorage(STORAGE_KEYS.surahStartPages, {}),
    pageCache: new Map(), // `${page}:${reciter}` -> pageData
    loadedPageFonts: new Set(), // page numbers whose QCF_P{n} font loaded
    visiblePagesData: [], // array of pageData currently shown
    playlist: [], // flattened ayahs across visible pages
    selectedAyah: null, // { globalNumber, surahNumber, surahName, numberInSurah, page, text, tafsir, audio }
    isSpreadActive: window.innerWidth >= SPREAD_MIN_WIDTH,
    // Audio state
    audio: new Audio(),
    isPlaying: false,
    isRepeat: false,
    playingGlobalNumber: null,
    playingPlaylistIndex: -1,
    playerVisible: false,
    renderToken: 0,
    isPageAnimating: false,
    flipQueue: [],
    rapidStreak: 0,
    lastFlipClickTime: 0,
    lastFlipDir: null,
    // Tasmee' (Tarteel-style AI recitation) state
    tasmee: {
      active: false,
      listening: false,
      locked: false,
      pendingAnchorTokens: [],
      startCursor: 0,
      cursor: 0,
      words: [],
      ayahEndMap: new Map(),
      ayahLastWordIdx: new Map(),
      mistakes: 0,
      recognition: null,
      session: {
        recitedWords: 0,
        mistakes: 0,
        hints: 0,
        reviewAyahs: new Map() // globalNumber -> { surahName, numberInSurah, page, mistakes, hints }
      }
    }
  };

  // DOM References
  const el = {
    html: document.documentElement,
    body: document.body,
    menuToggleBtn: document.getElementById('menuToggleBtn'),
    closeSidebarBtn: document.getElementById('closeSidebarBtn'),
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    brandBtn: document.getElementById('brandBtn'),
    continueReadBtn: document.getElementById('continueReadBtn'),
    continueReadLabel: document.getElementById('continueReadLabel'),
    viewModeToggleBtn: document.getElementById('viewModeToggleBtn'),
    viewModeIcon: document.getElementById('viewModeIcon'),
    viewModeLabel: document.getElementById('viewModeLabel'),
    searchModalBtn: document.getElementById('searchModalBtn'),
    bookmarksModalBtn: document.getElementById('bookmarksModalBtn'),
    bookmarkCountBadge: document.getElementById('bookmarkCountBadge'),
    fontDecreaseBtn: document.getElementById('fontDecreaseBtn'),
    fontIncreaseBtn: document.getElementById('fontIncreaseBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeIcon: document.getElementById('themeIcon'),
    tabSurahsBtn: document.getElementById('tabSurahsBtn'),
    tabJuzBtn: document.getElementById('tabJuzBtn'),
    sidebarSearchWrap: document.getElementById('sidebarSearchWrap'),
    surahFilterInput: document.getElementById('surahFilterInput'),
    surahList: document.getElementById('surahList'),
    juzList: document.getElementById('juzList'),
    prevPageBtn: document.getElementById('prevPageBtn'),
    nextPageBtn: document.getElementById('nextPageBtn'),
    pageJumpForm: document.getElementById('pageJumpForm'),
    pageInput: document.getElementById('pageInput'),
    playPageBtn: document.getElementById('playPageBtn'),
    tasmeeToggleBtn: document.getElementById('tasmeeToggleBtn'),
    tasmeeBar: document.getElementById('tasmeeBar'),
    tasmeeMicBtn: document.getElementById('tasmeeMicBtn'),
    tasmeeStatusDot: document.getElementById('tasmeeStatusDot'),
    tasmeeStatusText: document.getElementById('tasmeeStatusText'),
    tasmeeProgress: document.getElementById('tasmeeProgress'),
    tasmeeMistakes: document.getElementById('tasmeeMistakes'),
    tasmeeTranscript: document.getElementById('tasmeeTranscript'),
    tasmeeHintBtn: document.getElementById('tasmeeHintBtn'),
    tasmeeResetBtn: document.getElementById('tasmeeResetBtn'),
    tasmeeSummaryBtn: document.getElementById('tasmeeSummaryBtn'),
    tasmeeCloseBtn: document.getElementById('tasmeeCloseBtn'),
    reciterSelectHeader: document.getElementById('reciterSelectHeader'),
    reciterSelectPlayer: document.getElementById('reciterSelectPlayer'),
    mushafViewport: document.getElementById('mushafViewport'),
    turnPrevBtn: document.getElementById('turnPrevBtn'),
    turnNextBtn: document.getElementById('turnNextBtn'),
    mushafBook: document.getElementById('mushafBook'),
    statusState: document.getElementById('statusState'),
    // Popover
    ayahPopover: document.getElementById('ayahPopover'),
    popoverTitle: document.getElementById('popoverTitle'),
    popoverPlayBtn: document.getElementById('popoverPlayBtn'),
    popoverTasmeeBtn: document.getElementById('popoverTasmeeBtn'),
    popoverTafsirBtn: document.getElementById('popoverTafsirBtn'),
    popoverBookmarkBtn: document.getElementById('popoverBookmarkBtn'),
    popoverCopyBtn: document.getElementById('popoverCopyBtn'),
    popoverCloseBtn: document.getElementById('popoverCloseBtn'),
    popoverTafsir: document.getElementById('popoverTafsir'),
    tafsirEditionSelect: document.getElementById('tafsirEditionSelect'),
    popoverTafsirText: document.getElementById('popoverTafsirText'),
    // Audio player
    audioPlayerBar: document.getElementById('audioPlayerBar'),
    progressBarContainer: document.getElementById('progressBarContainer'),
    progressBarFill: document.getElementById('progressBarFill'),
    playerTrackTitle: document.getElementById('playerTrackTitle'),
    playerTrackAyah: document.getElementById('playerTrackAyah'),
    playerTimeCurrent: document.getElementById('playerTimeCurrent'),
    playerTimeDuration: document.getElementById('playerTimeDuration'),
    playerRepeatBtn: document.getElementById('playerRepeatBtn'),
    playerPrevBtn: document.getElementById('playerPrevBtn'),
    playerPlayPauseBtn: document.getElementById('playerPlayPauseBtn'),
    playPauseIcon: document.getElementById('playPauseIcon'),
    playerNextBtn: document.getElementById('playerNextBtn'),
    playerCloseBtn: document.getElementById('playerCloseBtn'),
    // Modals & Toasts
    searchModal: document.getElementById('searchModal'),
    globalSearchForm: document.getElementById('globalSearchForm'),
    globalSearchInput: document.getElementById('globalSearchInput'),
    searchResultsMeta: document.getElementById('searchResultsMeta'),
    searchResults: document.getElementById('searchResults'),
    bookmarksModal: document.getElementById('bookmarksModal'),
    bookmarksList: document.getElementById('bookmarksList'),
    tasmeeSummaryModal: document.getElementById('tasmeeSummaryModal'),
    summaryAccuracy: document.getElementById('summaryAccuracy'),
    summaryWords: document.getElementById('summaryWords'),
    summaryMistakes: document.getElementById('summaryMistakes'),
    summaryHints: document.getElementById('summaryHints'),
    summaryReviewList: document.getElementById('summaryReviewList'),
    toastContainer: document.getElementById('toastContainer')
  };

  // Helpers
  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors
    }
  }

  function clamp(num, min, max) {
    return Math.min(Math.max(num, min), max);
  }

  function toArabicDigits(num) {
    const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/\d/g, (d) => map[Number(d)]);
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function getRevelationLabel(type) {
    return type === 'Meccan' ? 'مكية' : 'مدنية';
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function stripBismillahPrefix(text, surahNumber, ayahNumber) {
    if (surahNumber === 1 || surahNumber === 9 || ayahNumber !== 1) return text;
    const trimmed = text.trimStart();
    const normalized = trimmed
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[ٱإأآ]/g, 'ا')
      .replace(/ی/g, 'ي');
    if (normalized.startsWith('بسم الله الرحمن الرحيم')) {
      const parts = trimmed.split(/\s+/);
      if (parts.length > 4) {
        return parts.slice(4).join(' ').trim();
      }
    }
    return text;
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 2200);
  }

  function isSpreadModeEffective() {
    return state.viewMode === 'spread' && window.innerWidth >= SPREAD_MIN_WIDTH;
  }

  function getVisiblePages(targetPage = state.currentPage) {
    const p = clamp(Number(targetPage) || 1, 1, TOTAL_PAGES);
    if (isSpreadModeEffective()) {
      const right = p % 2 === 0 ? p - 1 : p;
      return right < TOTAL_PAGES ? [right, right + 1] : [right];
    }
    return [p];
  }

  // Theme, Font Size, View Mode
  function applyTheme(theme) {
    state.theme = THEMES.includes(theme) ? theme : 'light';
    el.html.setAttribute('data-theme', state.theme);
    saveStorage(STORAGE_KEYS.theme, state.theme);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = state.theme === 'dark' ? '#0b110f' : state.theme === 'sepia' ? '#5b4628' : '#1b5e4a';
    }

    const icons = {
      light: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
      sepia: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
      dark: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`
    };
    const labels = {
      light: 'المظهر الحالي: فاتح (اضغط للتبديل إلى الدافئ)',
      sepia: 'المظهر الحالي: دافئ (اضغط للتبديل إلى الليلي)',
      dark: 'المظهر الحالي: ليلي (اضغط للتبديل إلى الفاتح)'
    };
    el.themeIcon.innerHTML = icons[state.theme];
    el.themeToggleBtn.title = labels[state.theme];
  }

  function applyFontSize(size) {
    state.fontSize = clamp(size, 16, 36);
    el.html.style.setProperty('--quran-font-size', `${state.fontSize}px`);
    saveStorage(STORAGE_KEYS.fontSize, state.fontSize);
    fitMushafPagesToViewport();
  }

  let fitRafId = null;
  function fitMushafPagesToViewport() {
    if (fitRafId) cancelAnimationFrame(fitRafId);
    fitRafId = requestAnimationFrame(() => {
      fitRafId = null;
      const bodies = [...el.mushafBook.querySelectorAll('.mushaf-page-body.exact-lines')];
      if (!bodies.length) return;

      const fittedSizes = bodies.map((body) => {
        const h = body.clientHeight;
        const w = body.clientWidth;
        if (h < 80 || w < 80) return 18;

        const isOpening = body.classList.contains('ornate-opening');
        const lineEstimate = isOpening ? 9 : 15;
        const lineFactor = body.classList.contains('qcf-mode') ? 1.54 : 1.62;
        let size = Math.min(34, Math.max(12, Math.floor(h / lineEstimate / lineFactor) + state.fontOffset));
        body.style.setProperty('--mushaf-fit-font', `${size}px`);

        const lines = [...body.querySelectorAll('.mushaf-line')];
        let guard = 0;
        while (size > 11 && guard < 48) {
          guard++;
          const vOverflow = body.scrollHeight > body.clientHeight + 1;
          const hOverflow = lines.some((ln) => ln.scrollWidth > w + 2);
          if (!vOverflow && !hOverflow) break;
          size -= 0.5;
          body.style.setProperty('--mushaf-fit-font', `${size}px`);
        }
        return size;
      });

      // Keep both facing pages in spread mode at an identical balanced font size
      const shared = Math.min(...fittedSizes);
      bodies.forEach((body) => {
        body.style.setProperty('--mushaf-fit-font', `${shared}px`);
      });

      // Re-align continuous ayah highlight bars after auto-fit font resize
      renderAyahHighlightBars();
    });
  }

  function updateViewModeUI() {
    const spread = state.viewMode === 'spread';
    el.viewModeLabel.textContent = spread ? 'صفحة واحدة' : 'صفحتان متقابلتان';
    el.viewModeIcon.innerHTML = spread
      ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="2"/></svg>`
      : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22V5.5z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5a2.5 2.5 0 0 1 2.5 2V5.5z"/></svg>`;
  }

  function populateReciterSelects() {
    if (!RECITERS.some((r) => r.id === state.reciter)) {
      state.reciter = RECITERS[0].id;
    }
    const html = RECITERS.map((r) => `<option value="${r.id}">${r.name}</option>`).join('');
    el.reciterSelectHeader.innerHTML = html;
    el.reciterSelectPlayer.innerHTML = html;
    el.reciterSelectHeader.value = state.reciter;
    el.reciterSelectPlayer.value = state.reciter;
  }

  function updateBookmarkBadge() {
    const count = state.bookmarks.length;
    el.bookmarkCountBadge.textContent = toArabicDigits(count);
    el.bookmarkCountBadge.classList.toggle('hidden', count === 0);
  }

  function updateContinueReadBtn() {
    if (state.lastRead && state.lastRead.page) {
      el.continueReadLabel.textContent = `متابعة: ص ${toArabicDigits(state.lastRead.page)}`;
      el.continueReadBtn.classList.remove('hidden');
    } else {
      el.continueReadBtn.classList.add('hidden');
    }
  }

  // Sidebar
  function openSidebar() {
    el.sidebar.classList.add('open');
    el.sidebarBackdrop.classList.remove('hidden');
  }

  function closeSidebar() {
    el.sidebar.classList.remove('open');
    el.sidebarBackdrop.classList.add('hidden');
  }

  async function loadSurahs() {
    const cached = loadStorage(STORAGE_KEYS.surahsCache, null);
    if (Array.isArray(cached) && cached.length === 114) {
      state.surahs = cached;
      renderSurahList(state.surahs);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/surah`);
      if (!res.ok) throw new Error('تعذر تحميل قائمة السور');
      const json = await res.json();
      if (json.code !== 200 || !Array.isArray(json.data)) throw new Error('بيانات السور غير صالحة');
      state.surahs = json.data;
      saveStorage(STORAGE_KEYS.surahsCache, state.surahs);
      renderSurahList(state.surahs);
    } catch {
      el.surahList.innerHTML = `<div class="sidebar-loading">تعذر تحميل الفهرس.<br><button class="retry-btn" id="retrySurahsBtn" style="margin-top:10px">إعادة المحاولة</button></div>`;
      const retryBtn = document.getElementById('retrySurahsBtn');
      if (retryBtn) retryBtn.addEventListener('click', loadSurahs);
    }
  }

  function renderSurahList(list) {
    if (!list.length) {
      el.surahList.innerHTML = `<div class="sidebar-loading">لا توجد سور مطابقة</div>`;
      return;
    }

    const fragment = document.createDocumentFragment();
    list.forEach((surah) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `surah-item${surah.number === state.currentSurahNumber ? ' active' : ''}`;
      btn.dataset.surahNumber = String(surah.number);
      btn.innerHTML = `
        <span class="surah-num-diamond">${toArabicDigits(surah.number)}</span>
        <div class="surah-item-info">
          <div class="surah-item-name">${escapeHtml(surah.name)}</div>
          <div class="surah-item-meta">
            <span class="revelation-tag">${getRevelationLabel(surah.revelationType)}</span>
            <span>${toArabicDigits(surah.numberOfAyahs)} آية</span>
          </div>
        </div>
      `;
      btn.addEventListener('click', () => {
        closeSidebar();
        jumpToSurah(surah.number);
      });
      fragment.appendChild(btn);
    });
    el.surahList.innerHTML = '';
    el.surahList.appendChild(fragment);
  }

  function highlightActiveSurahInSidebar(surahNumber) {
    state.currentSurahNumber = surahNumber;
    el.surahList.querySelectorAll('.surah-item').forEach((item) => {
      item.classList.toggle('active', Number(item.dataset.surahNumber) === surahNumber);
    });
  }

  function filterSurahs(query) {
    const q = query.trim();
    if (!q) {
      renderSurahList(state.surahs);
      return;
    }
    const norm = (s) => s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[ٱإأآ]/g, 'ا').replace(/ة/g, 'ه').toLowerCase();
    const nq = norm(q);
    const filtered = state.surahs.filter((s) =>
      String(s.number) === q ||
      norm(s.name).includes(nq) ||
      s.englishName.toLowerCase().includes(q.toLowerCase())
    );
    renderSurahList(filtered);
  }

  async function resolveSurahStartPage(surahNumber) {
    if (state.surahStartPages[surahNumber]) {
      return state.surahStartPages[surahNumber];
    }
    const res = await fetch(`${API_BASE}/ayah/${surahNumber}:1/quran-uthmani`);
    if (!res.ok) throw new Error('تعذر تحديد صفحة السورة');
    const json = await res.json();
    const page = json?.data?.page;
    if (!page) throw new Error('رقم الصفحة غير متوفر');
    state.surahStartPages[surahNumber] = page;
    saveStorage(STORAGE_KEYS.surahStartPages, state.surahStartPages);
    return page;
  }

  async function jumpToSurah(surahNumber) {
    try {
      el.statusState.classList.remove('hidden');
      el.statusState.innerHTML = `<div class="spinner"></div><p>جارٍ الانتقال إلى السورة...</p>`;
      const page = await resolveSurahStartPage(surahNumber);
      await goToPage(page, { targetAyah: { surahNumber, ayahNumber: 1 }, direction: page >= state.currentPage ? 'next' : 'prev' });
    } catch {
      el.statusState.classList.add('hidden');
      showToast('تعذر الانتقال إلى السورة');
    }
  }

  async function loadPageFont(pageNumber) {
    const p = clamp(Number(pageNumber), 1, TOTAL_PAGES);
    if (state.loadedPageFonts.has(p)) return true;
    if (typeof FontFace === 'undefined' || !document.fonts) return false;
    try {
      const fontName = `QCF_P${p}`;
      const font = new FontFace(fontName, `url(${QCF_FONT_BASE}/p${p}.woff2) format('woff2')`);
      const loaded = await font.load();
      document.fonts.add(loaded);
      state.loadedPageFonts.add(p);
      return true;
    } catch {
      return false;
    }
  }

  // Page API Fetching (Exact 15-Line Madani Mushaf via Quran.com v4 + QCF v1 Font + Tafsir/Audio via AlQuran.cloud)
  async function fetchPageData(pageNumber, reciter = state.reciter) {
    const p = clamp(Number(pageNumber), 1, TOTAL_PAGES);
    const key = `${p}:${reciter}`;
    if (state.pageCache.has(key)) {
      return state.pageCache.get(key);
    }

    const qcomPromise = fetch(
      `${QURAN_COM_API}/verses/by_page/${p}?words=true&word_fields=code_v1,text_uthmani,line_number,verse_key&per_page=50`
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    const fontPromise = loadPageFont(p);

    const [uthRes, tafRes, audRes, qcomJson, hasQcfFont] = await Promise.all([
      fetch(`${API_BASE}/page/${p}/quran-uthmani`),
      fetch(`${API_BASE}/page/${p}/ar.muyassar`),
      fetch(`${API_BASE}/page/${p}/${reciter}`),
      qcomPromise,
      fontPromise
    ]);

    if (!uthRes.ok || !tafRes.ok || !audRes.ok) {
      throw new Error('تعذر جلب بيانات الصفحة');
    }

    const [uthJson, tafJson, audJson] = await Promise.all([
      uthRes.json(),
      tafRes.json(),
      audRes.json()
    ]);

    const uthAyahs = uthJson?.data?.ayahs || [];
    const tafAyahs = tafJson?.data?.ayahs || [];
    const audAyahs = audJson?.data?.ayahs || [];

    if (!uthAyahs.length) {
      throw new Error('بيانات الصفحة فارغة');
    }

    const surahNames = [];
    const juz = uthAyahs[0].juz;
    const verseMap = new Map();

    const ayahs = uthAyahs.map((a, idx) => {
      const sNum = a.surah.number;
      const sName = a.surah.name;
      if (!surahNames.includes(sName)) surahNames.push(sName);
      if (a.numberInSurah === 1 && !state.surahStartPages[sNum]) {
        state.surahStartPages[sNum] = p;
        saveStorage(STORAGE_KEYS.surahStartPages, state.surahStartPages);
      }
      const ayahObj = {
        globalNumber: a.number,
        numberInSurah: a.numberInSurah,
        surahNumber: sNum,
        surahName: sName,
        page: p,
        text: stripBismillahPrefix(a.text, sNum, a.numberInSurah),
        tafsir: tafAyahs[idx]?.text || '',
        audio: audAyahs[idx]?.audio || ''
      };
      verseMap.set(`${sNum}:${a.numberInSurah}`, ayahObj);
      return ayahObj;
    });

    // Build exact 15-line layout map from Quran.com v4 words
    let exactLines = null;
    let surahStarts = {};
    const qVerses = qcomJson?.verses || [];
    if (qVerses.length) {
      const lineMap = new Map();
      qVerses.forEach((v) => {
        const verseObj = verseMap.get(v.verse_key);
        if (!verseObj || !Array.isArray(v.words) || !v.words.length) return;
        const [sNum, aNum] = v.verse_key.split(':').map(Number);

        if (aNum === 1) {
          const firstLine = v.words[0].line_number;
          if (!surahStarts[firstLine]) surahStarts[firstLine] = [];
          surahStarts[firstLine].push({
            surahNumber: sNum,
            surahName: verseObj.surahName,
            showBismillah: sNum !== 1 && sNum !== 9
          });
        }

        v.words.forEach((w) => {
          const ln = w.line_number;
          if (!ln) return;
          if (!lineMap.has(ln)) lineMap.set(ln, []);
          lineMap.get(ln).push({
            text: w.text_uthmani,
            codeV1: w.code_v1 || '',
            type: w.char_type_name === 'end' ? 'end' : 'word',
            globalNumber: verseObj.globalNumber,
            surahNumber: verseObj.surahNumber,
            numberInSurah: verseObj.numberInSurah
          });
        });
      });

      if (lineMap.size > 0) {
        exactLines = [...lineMap.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([lineNumber, tokens]) => ({ lineNumber, tokens }));
      }
    }

    const pageData = { pageNumber: p, juz, surahNames, ayahs, exactLines, surahStarts, hasQcfFont };
    state.pageCache.set(key, pageData);
    return pageData;
  }

  function buildPreloadQueue(visiblePages) {
    const first = visiblePages[0];
    const last = visiblePages[visiblePages.length - 1];
    const offsets = [1, 2, -1, -2, 3, 4, -3, -4, 5, -5];
    const seen = new Set(visiblePages);
    const queue = [];

    for (const off of offsets) {
      const p = off > 0 ? last + off : first + off;
      if (p >= 1 && p <= TOTAL_PAGES && !seen.has(p)) {
        seen.add(p);
        queue.push(p);
      }
    }
    return queue;
  }

  let preloadRunId = 0;
  function preloadAdjacentPages(visiblePages) {
    const runId = ++preloadRunId;
    const queue = buildPreloadQueue(visiblePages).filter(
      (p) => !state.pageCache.has(`${p}:${state.reciter}`)
    );
    if (!queue.length) return;

    // Load 5 ahead & 5 behind in smooth batches of 2 so flipping is instantaneous
    let idx = 0;
    const runBatch = () => {
      if (runId !== preloadRunId || idx >= queue.length) return;
      const batch = queue.slice(idx, idx + 2);
      idx += 2;
      Promise.allSettled(batch.map((p) => fetchPageData(p, state.reciter))).then(() => {
        if (runId === preloadRunId && idx < queue.length) {
          setTimeout(runBatch, 40);
        }
      });
    };
    runBatch();
  }

  function getUnderlayTarget(dir, visiblePages = getVisiblePages()) {
    const spread = isSpreadModeEffective();
    if (spread) {
      const right = visiblePages[0];
      const left = visiblePages[1];
      if (dir === 'next') {
        const target = (left !== undefined ? left : right + 1) + 2;
        return target <= TOTAL_PAGES ? { page: target, sideClass: 'left-page' } : null;
      }
      const target = right - 2;
      return target >= 1 ? { page: target, sideClass: 'right-page' } : null;
    }

    const current = visiblePages[0];
    if (dir === 'next') {
      return current < TOTAL_PAGES ? { page: current + 1, sideClass: 'single-page' } : null;
    }
    return current > 1 ? { page: current - 1, sideClass: 'single-page' } : null;
  }

  function clearUnderlayPages() {
    el.mushafBook.querySelectorAll('.mushaf-underlay-page').forEach((n) => n.remove());
  }

  function mountUnderlayPage(dir) {
    clearUnderlayPages();
    const target = getUnderlayTarget(dir);
    if (!target) return;

    const cached = state.pageCache.get(`${target.page}:${state.reciter}`);
    if (!cached) return;

    const underlay = buildPageElement(cached, target.sideClass);
    underlay.classList.add('mushaf-underlay-page');
    underlay.setAttribute('aria-hidden', 'true');

    // Match the current spread's auto-fitted font size so revealed text stays crisp & uniform
    const liveBody = el.mushafBook.querySelector('.mushaf-page:not(.mushaf-underlay-page) .mushaf-page-body');
    const underlayBody = underlay.querySelector('.mushaf-page-body');
    if (liveBody && underlayBody) {
      const fitFont = liveBody.style.getPropertyValue('--mushaf-fit-font');
      if (fitFont) underlayBody.style.setProperty('--mushaf-fit-font', fitFont);
    }

    el.mushafBook.insertBefore(underlay, el.mushafBook.firstChild);
  }

  function clearFlipSheet() {
    el.mushafBook.querySelectorAll('.mushaf-flip-sheet').forEach((s) => s.remove());
    el.mushafBook.querySelectorAll('.lift-placeholder').forEach((p) => p.classList.remove('lift-placeholder'));
    clearUnderlayPages();
  }

  function getFlipBackTarget(dir, visiblePages = getVisiblePages()) {
    const spread = isSpreadModeEffective();
    if (!spread) return null;
    const right = visiblePages[0];
    const left = visiblePages[1];
    if (dir === 'next') {
      const backPage = (left !== undefined ? left : right + 1) + 1;
      return backPage <= TOTAL_PAGES ? { page: backPage, sideClass: 'right-page' } : null;
    }
    const backPage = right - 1;
    return backPage >= 1 ? { page: backPage, sideClass: 'left-page' } : null;
  }

  function mountDoubleSidedFlipSheet(dir) {
    clearFlipSheet();
    const spread = isSpreadModeEffective();
    const isNext = dir === 'next';
    const leafSel = spread ? (isNext ? '.left-page' : '.right-page') : '.single-page';
    const origLeaf = el.mushafBook.querySelector(`.mushaf-page:not(.mushaf-underlay-page)${leafSel}`);
    if (!origLeaf) return null;

    // 1. Place the actual next/previous page directly underneath
    mountUnderlayPage(dir);

    // 2. Build the 3D double-sided sheet
    const sheet = document.createElement('div');
    sheet.className = `mushaf-flip-sheet ${spread ? (isNext ? 'from-left' : 'from-right') : 'from-single'}`;
    if (!spread) {
      sheet.style.transformOrigin = isNext ? 'right center' : 'left center';
    }

    // Grab current auto-fitted font size so front & back match identically
    const liveBody = origLeaf.querySelector('.mushaf-page-body');
    const fitFont = liveBody ? liveBody.style.getPropertyValue('--mushaf-fit-font') : '';

    // Front face (clone of the lifted page)
    const frontFace = document.createElement('div');
    frontFace.className = 'mushaf-flip-face front';
    const frontClone = origLeaf.cloneNode(true);
    frontClone.classList.remove('turning', 'snap-back', 'complete-turn', 'btn-flip-next', 'btn-flip-prev');
    frontClone.style.transform = '';
    frontFace.appendChild(frontClone);

    // Back face (opposite side of the physical paper sheet)
    const backFace = document.createElement('div');
    backFace.className = 'mushaf-flip-face back';
    const backTarget = getFlipBackTarget(dir);
    let backEl = null;
    if (backTarget) {
      const cachedBack = state.pageCache.get(`${backTarget.page}:${state.reciter}`);
      if (cachedBack) {
        backEl = buildPageElement(cachedBack, backTarget.sideClass);
        const backBody = backEl.querySelector('.mushaf-page-body');
        if (backBody && fitFont) backBody.style.setProperty('--mushaf-fit-font', fitFont);
      }
    }
    if (!backEl) {
      backEl = document.createElement('article');
      backEl.className = `mushaf-page empty-leaf ${spread ? (isNext ? 'right-page' : 'left-page') : 'single-page'}`;
    }
    backFace.appendChild(backEl);

    sheet.appendChild(frontFace);
    sheet.appendChild(backFace);

    origLeaf.classList.add('lift-placeholder');
    el.mushafBook.appendChild(sheet);

    return { sheet, frontPage: frontClone, backPage: backEl, origLeaf };
  }

  // Rendering Mushaf Pages (Exact line-by-line when available)
  function buildPageElement(pageData, sideClass) {
    const article = document.createElement('article');
    article.className = `mushaf-page ${sideClass}`;
    article.dataset.page = String(pageData.pageNumber);

    const headerTitle = pageData.surahNames.join(' • ');
    let bodyClasses = 'mushaf-page-body';
    let bodyStyle = '';
    let bodyHtml = '';

    if (pageData.exactLines && pageData.exactLines.length) {
      const useQcf = Boolean(
        pageData.hasQcfFont &&
        pageData.exactLines.every((l) => l.tokens.every((t) => t.codeV1))
      );

      bodyClasses += ' exact-lines';
      if (useQcf) {
        bodyClasses += ' qcf-mode';
        bodyStyle = ` style="font-family: 'QCF_P${pageData.pageNumber}', 'Amiri Quran', serif;"`;
      }
      if (pageData.pageNumber <= 2) bodyClasses += ' ornate-opening';

      pageData.exactLines.forEach(({ lineNumber, tokens }) => {
        const starts = pageData.surahStarts?.[lineNumber] || [];
        starts.forEach((st) => {
          bodyHtml += `<div class="mushaf-surah-ribbon">${escapeHtml(st.surahName)}</div>`;
          if (st.showBismillah) {
            bodyHtml += `<div class="mushaf-bismillah">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>`;
          }
        });

        const isCentered = pageData.pageNumber <= 2 || tokens.length <= 3;
        const lineHtml = tokens
          .map((t) => {
            const bookmarked = isBookmarked(t.surahNumber, t.numberInSurah);
            const isSelected = state.selectedAyah?.globalNumber === t.globalNumber;
            const isPlaying = state.playerVisible && state.playingGlobalNumber === t.globalNumber;
            const baseClass = t.type === 'end' ? (useQcf ? 'mushaf-qcf-end' : 'ayah-end-ornament') : 'mushaf-word';
            const cls = [
              baseClass,
              bookmarked ? 'bookmarked-ayah' : '',
              isSelected ? 'selected' : '',
              isPlaying ? 'playing' : ''
            ].filter(Boolean).join(' ');
            const glyph = useQcf ? t.codeV1 : t.text;
            const textAttr = t.type === 'word' ? ` data-text="${escapeHtml(t.text)}"` : '';
            return `<span class="${cls}" data-global="${t.globalNumber}" data-page="${pageData.pageNumber}"${textAttr}>${escapeHtml(glyph)}</span>`;
          })
          .join('');

        bodyHtml += `<div class="mushaf-line${isCentered ? ' centered-line' : ''}" data-line="${lineNumber}">${lineHtml}</div>`;
      });
    } else {
      // Fallback continuous text rendering
      pageData.ayahs.forEach((ayah) => {
        if (ayah.numberInSurah === 1) {
          bodyHtml += `<div class="mushaf-surah-ribbon">${escapeHtml(ayah.surahName)}</div>`;
          if (ayah.surahNumber !== 1 && ayah.surahNumber !== 9) {
            bodyHtml += `<div class="mushaf-bismillah">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>`;
          }
        }

        const bookmarked = isBookmarked(ayah.surahNumber, ayah.numberInSurah);
        const isSelected = state.selectedAyah?.globalNumber === ayah.globalNumber;
        const isPlaying = state.playerVisible && state.playingGlobalNumber === ayah.globalNumber;
        const classes = [
          'mushaf-ayah',
          bookmarked ? 'bookmarked-ayah' : '',
          isSelected ? 'selected' : '',
          isPlaying ? 'playing' : ''
        ].filter(Boolean).join(' ');

        bodyHtml += `<span class="${classes}" data-global="${ayah.globalNumber}" data-page="${pageData.pageNumber}">${escapeHtml(ayah.text)}<span class="ayah-end-ornament" data-global="${ayah.globalNumber}" aria-hidden="true">${toArabicDigits(ayah.numberInSurah)}</span></span> `;
      });
    }

    article.innerHTML = `
      <header class="mushaf-page-header">
        <span>${escapeHtml(headerTitle)}</span>
        <span>الجزء ${toArabicDigits(pageData.juz)}</span>
      </header>
      <div class="${bodyClasses}"${bodyStyle}>${bodyHtml}</div>
      <footer class="mushaf-page-footer">
        <span class="page-num-pill">${toArabicDigits(pageData.pageNumber)}</span>
      </footer>
    `;
    return article;
  }

  function updateNavControls(visiblePages) {
    const first = visiblePages[0];
    const last = visiblePages[visiblePages.length - 1];
    el.pageInput.value = String(first);

    const atStart = first <= 1;
    const atEnd = last >= TOTAL_PAGES;
    el.prevPageBtn.disabled = atStart;
    el.turnPrevBtn.disabled = atStart;
    el.nextPageBtn.disabled = atEnd;
    el.turnNextBtn.disabled = atEnd;
  }

  async function goToPage(pageNumber, options = {}) {
    const { direction = null, targetAyah = null, autoPlay = false, silent = false, skipAnim = false } = options;
    const token = ++state.renderToken;
    const spread = isSpreadModeEffective();
    const visiblePages = getVisiblePages(pageNumber);
    state.currentPage = visiblePages[0];

    el.mushafBook.classList.toggle('spread', spread);
    el.mushafBook.classList.toggle('single', !spread);
    updateNavControls(visiblePages);

    if (!silent) {
      el.statusState.classList.remove('hidden');
      el.statusState.innerHTML = `<div class="spinner"></div><p>جارٍ تحميل الصفحة...</p>`;
    }

    try {
      const pagesData = await Promise.all(visiblePages.map((p) => fetchPageData(p, state.reciter)));
      if (token !== state.renderToken) return;

      state.visiblePagesData = pagesData;
      state.playlist = pagesData.flatMap((pd) => pd.ayahs);

      // Render pages
      el.mushafBook.innerHTML = '';
      if (spread) {
        const rightPage = buildPageElement(pagesData[0], 'right-page');
        el.mushafBook.appendChild(rightPage);
        if (pagesData[1]) {
          const leftPage = buildPageElement(pagesData[1], 'left-page');
          el.mushafBook.appendChild(leftPage);
        } else {
          const empty = document.createElement('article');
          empty.className = 'mushaf-page left-page empty-leaf';
          empty.textContent = 'صَدَقَ اللَّهُ الْعَظِيمُ';
          el.mushafBook.appendChild(empty);
        }
      } else {
        el.mushafBook.appendChild(buildPageElement(pagesData[0], 'single-page'));
      }

      if (!skipAnim && (direction === 'next' || direction === 'prev')) {
        el.mushafBook.classList.remove('turn-next', 'turn-prev');
        void el.mushafBook.offsetWidth;
        el.mushafBook.classList.add(direction === 'next' ? 'turn-next' : 'turn-prev');
      }

      el.statusState.classList.add('hidden');

      // Highlight surah & save last read
      const firstAyah = pagesData[0]?.ayahs[0];
      if (firstAyah) {
        highlightActiveSurahInSidebar(firstAyah.surahNumber);
        saveLastRead(pagesData[0].pageNumber, firstAyah.surahNumber, firstAyah.surahName, firstAyah.numberInSurah);
      }

      // Target ayah highlight & select
      if (targetAyah) {
        const found = state.playlist.find(
          (a) => a.surahNumber === targetAyah.surahNumber && a.numberInSurah === targetAyah.ayahNumber
        );
        if (found) {
          selectAyah(found, false);
          const targetEl = el.mushafBook.querySelector(`[data-global="${found.globalNumber}"]`);
          if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else if (!autoPlay && !silent) {
        closePopover();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      if (autoPlay && state.playlist.length) {
        playPlaylistIndex(0);
      } else {
        updateAyahHighlights();
      }

      if (state.tasmee.active) {
        initTasmeeForCurrentPages(null, {
          keepSession: Boolean(options.continueTasmee),
          autoLockStart: Boolean(options.continueTasmee)
        });
      }

      preloadAdjacentPages(visiblePages);
      fitMushafPagesToViewport();
    } catch {
      if (token !== state.renderToken) return;
      el.statusState.classList.remove('hidden');
      el.statusState.innerHTML = `
        <p>تعذر تحميل الصفحة. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.</p>
        <button class="retry-btn" id="retryPageLoadBtn">إعادة المحاولة</button>
      `;
      const btn = document.getElementById('retryPageLoadBtn');
      if (btn) btn.addEventListener('click', () => goToPage(pageNumber, options));
    }
  }

  function getFlipDurationMs(streak, queuedCount) {
    const level = Math.max(streak, queuedCount + 1);
    if (level >= 4) return 110;
    if (level === 3) return 180;
    if (level === 2) return 300;
    return 500;
  }

  function turnPageWith3DFlip(dir, opts = {}) {
    const step = isSpreadModeEffective() ? 2 : 1;
    const visible = getVisiblePages();
    const isNext = dir === 'next';

    if (!opts.skipAnim && !opts.fromQueue) {
      const now = Date.now();
      if (now - state.lastFlipClickTime < 750 && state.lastFlipDir === dir) {
        state.rapidStreak = Math.min(8, state.rapidStreak + 1);
      } else {
        state.rapidStreak = 1;
      }
      state.lastFlipClickTime = now;
      state.lastFlipDir = dir;

      if (state.isPageAnimating) {
        // Queue consecutive clicks (reset queue if user switches direction)
        if (state.flipQueue.length && state.flipQueue[0] !== dir) {
          state.flipQueue = [];
        }
        if (state.flipQueue.length < 10) {
          state.flipQueue.push(dir);
        }
        return;
      }
    }

    if (isNext && visible[visible.length - 1] >= TOTAL_PAGES) {
      state.flipQueue = [];
      return;
    }
    if (!isNext && visible[0] <= 1) {
      state.flipQueue = [];
      return;
    }

    const targetPage = isNext
      ? Math.min(TOTAL_PAGES, visible[0] + step)
      : Math.max(1, visible[0] - step);

    if (opts.skipAnim) {
      goToPage(targetPage, { direction: dir, ...opts });
      return;
    }

    const duration = getFlipDurationMs(state.rapidStreak, state.flipQueue.length);

    const flip = mountDoubleSidedFlipSheet(dir);
    if (!flip) {
      goToPage(targetPage, { direction: dir, ...opts });
      return;
    }

    state.isPageAnimating = true;
    const animClass = isNext ? 'btn-flip-next' : 'btn-flip-prev';
    flip.sheet.style.animationDuration = `${duration}ms`;
    void flip.sheet.offsetWidth;
    flip.sheet.classList.add(animClass);

    setTimeout(async () => {
      try {
        clearFlipSheet();
        await goToPage(targetPage, {
          direction: dir,
          skipAnim: true,
          silent: state.flipQueue.length > 0,
          ...opts
        });
      } finally {
        state.isPageAnimating = false;
      }

      if (state.flipQueue.length > 0) {
        const nextDir = state.flipQueue.shift();
        turnPageWith3DFlip(nextDir, { fromQueue: true });
      }
    }, duration);
  }

  function nextPage(opts = {}) {
    turnPageWith3DFlip('next', opts);
  }

  function prevPage(opts = {}) {
    turnPageWith3DFlip('prev', opts);
  }

  // Last Read
  function saveLastRead(page, surahNumber, surahName, ayahNumber) {
    state.lastRead = { page, surahNumber, surahName, ayahNumber };
    saveStorage(STORAGE_KEYS.lastRead, state.lastRead);
    updateContinueReadBtn();
  }

  // Ayah Selection & Popover
  function drawContinuousHighlight(globalNumber, variantClass) {
    if (!globalNumber) return;
    const byLine = new Map();
    el.mushafBook.querySelectorAll(`[data-global="${globalNumber}"]`).forEach((node) => {
      const line = node.closest('.mushaf-line');
      if (!line) return;
      if (!byLine.has(line)) byLine.set(line, []);
      byLine.get(line).push(node);
    });

    byLine.forEach((nodes, line) => {
      let minLeft = Infinity;
      let maxRight = -Infinity;
      nodes.forEach((n) => {
        const left = n.offsetLeft;
        const right = left + n.offsetWidth;
        if (left < minLeft) minLeft = left;
        if (right > maxRight) maxRight = right;
      });
      if (!Number.isFinite(minLeft) || !Number.isFinite(maxRight)) return;

      const pad = 3;
      const clampedLeft = Math.max(0, minLeft - pad);
      const clampedRight = Math.min(line.clientWidth || maxRight + pad, maxRight + pad);
      const bar = document.createElement('span');
      bar.className = `ayah-highlight-bar ${variantClass}`;
      bar.setAttribute('aria-hidden', 'true');
      bar.style.left = `${clampedLeft}px`;
      bar.style.width = `${Math.max(0, clampedRight - clampedLeft)}px`;
      line.insertBefore(bar, line.firstChild);
    });
  }

  function renderAyahHighlightBars() {
    el.mushafBook.querySelectorAll('.ayah-highlight-bar').forEach((bar) => bar.remove());
    if (state.selectedAyah?.globalNumber) {
      drawContinuousHighlight(state.selectedAyah.globalNumber, 'selected');
    }
    if (state.playerVisible && state.playingGlobalNumber) {
      drawContinuousHighlight(state.playingGlobalNumber, 'playing');
    }
  }

  function updateAyahHighlights() {
    el.mushafBook.querySelectorAll('.mushaf-word, .mushaf-qcf-end, .ayah-end-ornament, .mushaf-ayah').forEach((node) => {
      const gn = Number(node.dataset.global);
      if (!gn) return;
      node.classList.toggle('selected', state.selectedAyah?.globalNumber === gn);
      node.classList.toggle('playing', state.playerVisible && state.playingGlobalNumber === gn);
    });
    renderAyahHighlightBars();
  }

  function selectAyah(ayah, showTafsir = false) {
    state.selectedAyah = ayah;
    el.popoverTitle.textContent = `${ayah.surahName} — الآية ${toArabicDigits(ayah.numberInSurah)} (ص ${toArabicDigits(ayah.page)})`;

    const bookmarked = isBookmarked(ayah.surahNumber, ayah.numberInSurah);
    el.popoverBookmarkBtn.classList.toggle('bookmarked', bookmarked);
    el.popoverBookmarkBtn.querySelector('svg').setAttribute('fill', bookmarked ? 'currentColor' : 'none');

    if (showTafsir) {
      el.popoverTafsir.classList.remove('hidden');
      el.popoverTafsirBtn.classList.add('active');
      loadAndRenderPopoverTafsir(ayah);
    } else {
      el.popoverTafsir.classList.add('hidden');
      el.popoverTafsirBtn.classList.remove('active');
    }

    el.ayahPopover.classList.remove('hidden');
    updateAyahHighlights();
  }

  async function loadAndRenderPopoverTafsir(ayah) {
    if (!ayah) return;
    const edition = state.tafsirEdition;
    el.tafsirEditionSelect.value = edition;
    el.popoverTafsirText.classList.toggle('ltr-text', edition === 'en.sahih');

    if (edition === 'ar.muyassar' && ayah.tafsir) {
      el.popoverTafsirText.textContent = ayah.tafsir;
      return;
    }

    const cacheKey = `${ayah.page}:${edition}`;
    if (state.tafsirCache.has(cacheKey)) {
      const map = state.tafsirCache.get(cacheKey);
      el.popoverTafsirText.textContent = map.get(ayah.globalNumber) || 'النص غير متوفر لهذه الآية.';
      return;
    }

    el.popoverTafsirText.textContent = edition === 'en.sahih' ? 'Loading translation...' : 'جارٍ تحميل التفسير...';
    try {
      const res = await fetch(`${API_BASE}/page/${ayah.page}/${edition}`);
      if (!res.ok) throw new Error('tafsir fetch failed');
      const json = await res.json();
      const ayahs = json?.data?.ayahs || [];
      const map = new Map();
      ayahs.forEach((a) => map.set(a.number, a.text));
      state.tafsirCache.set(cacheKey, map);
      if (state.selectedAyah?.globalNumber === ayah.globalNumber && state.tafsirEdition === edition) {
        el.popoverTafsirText.textContent = map.get(ayah.globalNumber) || 'النص غير متوفر لهذه الآية.';
      }
    } catch {
      if (state.selectedAyah?.globalNumber === ayah.globalNumber) {
        el.popoverTafsirText.textContent = edition === 'en.sahih'
          ? 'Could not load translation. Please check your connection.'
          : 'تعذر تحميل التفسير. تأكد من الاتصال بالإنترنت.';
      }
    }
  }

  // Sidebar Tabs + Juz & Hizb Index
  function switchSidebarTab(tab) {
    state.sidebarTab = tab === 'juz' ? 'juz' : 'surahs';
    const isJuz = state.sidebarTab === 'juz';
    el.tabSurahsBtn.classList.toggle('active', !isJuz);
    el.tabSurahsBtn.setAttribute('aria-selected', String(!isJuz));
    el.tabJuzBtn.classList.toggle('active', isJuz);
    el.tabJuzBtn.setAttribute('aria-selected', String(isJuz));
    el.sidebarSearchWrap.classList.toggle('hidden', isJuz);
    el.surahList.classList.toggle('hidden', isJuz);
    el.juzList.classList.toggle('hidden', !isJuz);
    if (isJuz) loadAndRenderJuzList();
  }

  async function resolveAyahPage(surahNumber, ayahNumber) {
    const key = `${surahNumber}:${ayahNumber}`;
    if (state.ayahPageCache[key]) return state.ayahPageCache[key];
    if (ayahNumber === 1 && state.surahStartPages[surahNumber]) {
      return state.surahStartPages[surahNumber];
    }
    const res = await fetch(`${API_BASE}/ayah/${surahNumber}:${ayahNumber}/quran-uthmani`);
    if (!res.ok) throw new Error('page lookup failed');
    const json = await res.json();
    const page = json?.data?.page;
    if (!page) throw new Error('missing page');
    state.ayahPageCache[key] = page;
    saveStorage(STORAGE_KEYS.ayahPageCache, state.ayahPageCache);
    return page;
  }

  async function jumpToAyahRef(surahNumber, ayahNumber) {
    closeSidebar();
    try {
      el.statusState.classList.remove('hidden');
      el.statusState.innerHTML = `<div class="spinner"></div><p>جارٍ الانتقال إلى الموضع...</p>`;
      const page = await resolveAyahPage(surahNumber, ayahNumber);
      await goToPage(page, {
        targetAyah: { surahNumber, ayahNumber },
        direction: page >= state.currentPage ? 'next' : 'prev'
      });
    } catch {
      el.statusState.classList.add('hidden');
      showToast('تعذر الانتقال إلى هذا الموضع');
    }
  }

  async function loadAndRenderJuzList() {
    if (el.juzList.dataset.loaded === 'true') return;
    let meta = state.meta;
    if (!meta || !meta.juzs?.references || !meta.hizbQuarters?.references) {
      el.juzList.innerHTML = `<div class="sidebar-loading">جارٍ تحميل الأجزاء والأحزاب...</div>`;
      try {
        const res = await fetch(`${API_BASE}/meta`);
        if (!res.ok) throw new Error('meta failed');
        const json = await res.json();
        meta = json?.data;
        if (!meta?.juzs?.references || !meta?.hizbQuarters?.references) throw new Error('invalid meta');
        state.meta = meta;
        saveStorage(STORAGE_KEYS.metaCache, meta);
      } catch {
        el.juzList.innerHTML = `<div class="sidebar-loading">تعذر تحميل الأجزاء.<br><button class="retry-btn" id="retryJuzBtn" style="margin-top:8px">إعادة المحاولة</button></div>`;
        const retryBtn = document.getElementById('retryJuzBtn');
        if (retryBtn) retryBtn.addEventListener('click', loadAndRenderJuzList);
        return;
      }
    }

    const juzRefs = meta.juzs.references;
    const hizbQuarters = meta.hizbQuarters.references;
    const getSurahLabel = (num) => {
      const s = state.surahs.find((x) => x.number === num);
      return s ? s.name : `سورة ${toArabicDigits(num)}`;
    };

    const fragment = document.createDocumentFragment();
    juzRefs.forEach((jRef, idx) => {
      const juzNum = idx + 1;
      const h1Num = idx * 2 + 1;
      const h2Num = idx * 2 + 2;
      const h1Ref = hizbQuarters[(h1Num - 1) * 4];
      const h2Ref = hizbQuarters[(h2Num - 1) * 4];

      const card = document.createElement('div');
      card.className = 'juz-card';
      card.innerHTML = `
        <button type="button" class="juz-header-btn" data-surah="${jRef.surah}" data-ayah="${jRef.ayah}">
          <strong>الجزء ${toArabicDigits(juzNum)}</strong>
          <span>${escapeHtml(getSurahLabel(jRef.surah))} (${toArabicDigits(jRef.ayah)})</span>
        </button>
        <div class="hizb-row">
          <button type="button" class="hizb-pill-btn" data-surah="${h1Ref?.surah || jRef.surah}" data-ayah="${h1Ref?.ayah || jRef.ayah}">
            الحزب ${toArabicDigits(h1Num)}
          </button>
          <button type="button" class="hizb-pill-btn" data-surah="${h2Ref?.surah || jRef.surah}" data-ayah="${h2Ref?.ayah || jRef.ayah}">
            الحزب ${toArabicDigits(h2Num)}
          </button>
        </div>
      `;
      card.querySelectorAll('button[data-surah]').forEach((btn) => {
        btn.addEventListener('click', () => {
          jumpToAyahRef(Number(btn.dataset.surah), Number(btn.dataset.ayah));
        });
      });
      fragment.appendChild(card);
    });

    el.juzList.innerHTML = '';
    el.juzList.appendChild(fragment);
    el.juzList.dataset.loaded = 'true';
  }

  function closePopover() {
    state.selectedAyah = null;
    el.ayahPopover.classList.add('hidden');
    el.popoverTafsir.classList.add('hidden');
    el.popoverTafsirBtn.classList.remove('active');
    updateAyahHighlights();
  }

  // Bookmarks
  function isBookmarked(surahNumber, ayahNumber) {
    return state.bookmarks.some((b) => b.surahNumber === surahNumber && b.ayahNumber === ayahNumber);
  }

  function toggleBookmarkForAyah(ayah) {
    if (!ayah) return;
    const idx = state.bookmarks.findIndex((b) => b.surahNumber === ayah.surahNumber && b.ayahNumber === ayah.numberInSurah);
    const added = idx < 0;
    if (added) {
      state.bookmarks.unshift({
        surahNumber: ayah.surahNumber,
        surahName: ayah.surahName,
        ayahNumber: ayah.numberInSurah,
        page: ayah.page,
        text: ayah.text
      });
      showToast('تمت الإضافة إلى العلامات المرجعية');
    } else {
      state.bookmarks.splice(idx, 1);
      showToast('تمت إزالة العلامة المرجعية');
    }

    saveStorage(STORAGE_KEYS.bookmarks, state.bookmarks);
    updateBookmarkBadge();

    el.popoverBookmarkBtn.classList.toggle('bookmarked', added);
    el.popoverBookmarkBtn.querySelector('svg').setAttribute('fill', added ? 'currentColor' : 'none');

    el.mushafBook.querySelectorAll(`[data-global="${ayah.globalNumber}"]`).forEach((node) => {
      node.classList.toggle('bookmarked-ayah', added);
    });
  }

  function renderBookmarksModal() {
    if (!state.bookmarks.length) {
      el.bookmarksList.innerHTML = `<div class="empty-hint">لا توجد علامات مرجعية محفوظة بعد. اضغط على أي آية في المصحف لحفظها.</div>`;
      return;
    }

    const fragment = document.createDocumentFragment();
    state.bookmarks.forEach((b) => {
      const item = document.createElement('div');
      item.className = 'bookmark-item';
      const pageLabel = b.page ? ` • ص ${toArabicDigits(b.page)}` : '';
      item.innerHTML = `
        <div class="result-meta">
          <span>${escapeHtml(b.surahName)} — الآية ${toArabicDigits(b.ayahNumber)}${pageLabel}</span>
          <div class="bookmark-item-actions">
            <button type="button" class="bookmark-jump-btn">انتقال</button>
            <button type="button" class="bookmark-del-btn">حذف</button>
          </div>
        </div>
        <div class="result-text">${escapeHtml(b.text)}</div>
      `;
      item.querySelector('.bookmark-jump-btn').addEventListener('click', async () => {
        closeModal('bookmarksModal');
        let page = b.page;
        if (!page) {
          try {
            const res = await fetch(`${API_BASE}/ayah/${b.surahNumber}:${b.ayahNumber}/quran-uthmani`);
            const json = await res.json();
            page = json?.data?.page || 1;
            b.page = page;
            saveStorage(STORAGE_KEYS.bookmarks, state.bookmarks);
          } catch {
            page = 1;
          }
        }
        goToPage(page, { targetAyah: { surahNumber: b.surahNumber, ayahNumber: b.ayahNumber } });
      });
      item.querySelector('.bookmark-del-btn').addEventListener('click', () => {
        state.bookmarks = state.bookmarks.filter((x) => !(x.surahNumber === b.surahNumber && x.ayahNumber === b.ayahNumber));
        saveStorage(STORAGE_KEYS.bookmarks, state.bookmarks);
        updateBookmarkBadge();
        renderBookmarksModal();
        showToast('تم حذف العلامة المرجعية');
      });
      fragment.appendChild(item);
    });
    el.bookmarksList.innerHTML = '';
    el.bookmarksList.appendChild(fragment);
  }

  // Copy Ayah
  async function copyAyah(ayah) {
    if (!ayah) return;
    const formatted = `${ayah.text} ﴿${toArabicDigits(ayah.numberInSurah)}﴾ [${ayah.surahName}]`;
    try {
      await navigator.clipboard.writeText(formatted);
      showToast('تم نسخ الآية');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = formatted;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('تم نسخ الآية');
    }
  }

  // Audio Engine (continuous across pages)
  function showPlayer() {
    state.playerVisible = true;
    el.audioPlayerBar.classList.remove('hidden');
    el.body.classList.add('has-player');
    fitMushafPagesToViewport();
  }

  function hidePlayer() {
    state.audio.pause();
    state.isPlaying = false;
    state.playerVisible = false;
    state.playingGlobalNumber = null;
    state.playingPlaylistIndex = -1;
    el.audioPlayerBar.classList.add('hidden');
    el.body.classList.remove('has-player');
    updatePlayPauseIcon();
    updateAyahHighlights();
    fitMushafPagesToViewport();
  }

  function updatePlayPauseIcon() {
    el.playPauseIcon.innerHTML = state.isPlaying
      ? `<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>`
      : `<polygon points="7,4 20,12 7,20"/>`;
  }

  function playPlaylistIndex(index) {
    const ayah = state.playlist[index];
    if (!ayah) return;
    if (!ayah.audio) {
      showToast('الصوت غير متوفر لهذه الآية حالياً');
      return;
    }

    state.playingPlaylistIndex = index;
    state.playingGlobalNumber = ayah.globalNumber;
    showPlayer();

    el.playerTrackTitle.textContent = ayah.surahName;
    el.playerTrackAyah.textContent = `الآية ${toArabicDigits(ayah.numberInSurah)} • ص ${toArabicDigits(ayah.page)}`;
    el.progressBarFill.style.width = '0%';
    el.playerTimeCurrent.textContent = '0:00';
    el.playerTimeDuration.textContent = '0:00';

    state.audio.src = ayah.audio;
    state.audio.play().then(() => {
      state.isPlaying = true;
      updatePlayPauseIcon();
    }).catch(() => {
      state.isPlaying = false;
      updatePlayPauseIcon();
      showToast('تعذر تشغيل التلاوة الصوتية');
    });

    saveLastRead(ayah.page, ayah.surahNumber, ayah.surahName, ayah.numberInSurah);
    updateAyahHighlights();
  }

  function togglePlayPause() {
    if (!state.playlist.length) return;
    if (state.playingPlaylistIndex < 0) {
      playPlaylistIndex(0);
      return;
    }
    if (state.audio.paused) {
      state.audio.play().then(() => {
        state.isPlaying = true;
        updatePlayPauseIcon();
      }).catch(() => showToast('تعذر استئناف التشغيل'));
    } else {
      state.audio.pause();
      state.isPlaying = false;
      updatePlayPauseIcon();
    }
  }

  function playNextAyah() {
    if (state.playingPlaylistIndex + 1 < state.playlist.length) {
      playPlaylistIndex(state.playingPlaylistIndex + 1);
      return;
    }
    const visible = getVisiblePages();
    const last = visible[visible.length - 1];
    if (last < TOTAL_PAGES) {
      nextPage({ autoPlay: true });
    } else {
      state.isPlaying = false;
      updatePlayPauseIcon();
      showToast('انتهت تلاوة المصحف الشريف');
    }
  }

  function playPrevAyah() {
    if (state.playingPlaylistIndex > 0) {
      playPlaylistIndex(state.playingPlaylistIndex - 1);
    } else {
      playPlaylistIndex(0);
    }
  }

  async function changeReciter(newReciter) {
    if (newReciter === state.reciter) return;
    state.reciter = newReciter;
    saveStorage(STORAGE_KEYS.reciter, state.reciter);
    el.reciterSelectHeader.value = state.reciter;
    el.reciterSelectPlayer.value = state.reciter;

    const wasPlaying = state.isPlaying;
    const prevGlobal = state.playingGlobalNumber;
    const reciterName = (RECITERS.find((r) => r.id === state.reciter) || {}).name || '';
    showToast(`تم اختيار القارئ: ${reciterName}`);

    await goToPage(state.currentPage, { silent: true });
    if (state.playerVisible && prevGlobal) {
      const idx = state.playlist.findIndex((a) => a.globalNumber === prevGlobal);
      if (idx >= 0) {
        if (wasPlaying) playPlaylistIndex(idx);
        else {
          state.playingPlaylistIndex = idx;
          state.audio.src = state.playlist[idx].audio;
        }
      }
    }
  }

  // Global Search
  async function performGlobalSearch(query) {
    const q = query.trim();
    if (!q) return;

    el.searchResultsMeta.textContent = '';
    el.searchResults.innerHTML = `<div class="empty-hint">جارٍ البحث في المصحف...</div>`;

    try {
      const res = await fetch(`${API_BASE}/search/${encodeURIComponent(q)}/all/quran-simple-clean`);
      if (res.status === 404) {
        el.searchResults.innerHTML = `<div class="empty-hint">لم يتم العثور على نتائج لـ "${escapeHtml(q)}".</div>`;
        return;
      }
      if (!res.ok) throw new Error('خطأ في البحث');
      const json = await res.json();
      const matches = json?.data?.matches || [];

      if (!matches.length) {
        el.searchResults.innerHTML = `<div class="empty-hint">لم يتم العثور على نتائج لـ "${escapeHtml(q)}".</div>`;
        return;
      }

      const shown = matches.slice(0, 60);
      el.searchResultsMeta.textContent = `تم العثور على ${toArabicDigits(matches.length)} نتيجة${matches.length > 60 ? ' (عرض أول ٦٠ نتيجة)' : ''}`;

      const fragment = document.createDocumentFragment();
      shown.forEach((m) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'result-item';
        btn.innerHTML = `
          <div class="result-meta">
            <span>${escapeHtml(m.surah.name)}</span>
            <span>الآية ${toArabicDigits(m.numberInSurah)}</span>
          </div>
          <div class="result-text">${escapeHtml(m.text)}</div>
        `;
        btn.addEventListener('click', async () => {
          closeModal('searchModal');
          let page = m.page;
          if (!page) {
            try {
              const r = await fetch(`${API_BASE}/ayah/${m.surah.number}:${m.numberInSurah}/quran-uthmani`);
              const j = await r.json();
              page = j?.data?.page;
            } catch {
              page = null;
            }
          }
          if (page) {
            goToPage(page, { targetAyah: { surahNumber: m.surah.number, ayahNumber: m.numberInSurah } });
          } else {
            showToast('تعذر تحديد صفحة الآية');
          }
        });
        fragment.appendChild(btn);
      });
      el.searchResults.innerHTML = '';
      el.searchResults.appendChild(fragment);
    } catch {
      el.searchResults.innerHTML = `<div class="empty-hint">تعذر إجراء البحث حالياً. تأكد من الاتصال بالإنترنت.</div>`;
    }
  }

  // Modals
  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('hidden');
    if (id === 'searchModal') {
      setTimeout(() => el.globalSearchInput.focus(), 50);
    } else if (id === 'bookmarksModal') {
      renderBookmarksModal();
    }
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.classList.add('hidden');
  }

  // Interactive 3D Double-Sided 180° Page-Drag Physics (Touch & Mouse)
  function bindSwipeGestures() {
    let active = false;
    let locked = false;
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let flipCtx = null;
    let dragDir = null; // 'next' | 'prev'
    let suppressClickUntil = 0;

    function canTurn(dir) {
      const visible = getVisiblePages();
      if (dir === 'next') return visible[visible.length - 1] < TOTAL_PAGES;
      return visible[0] > 1;
    }

    function onStart(clientX, clientY, target) {
      if (state.isPageAnimating) return;
      if (target.closest('button, input, select, .ayah-popover')) return;
      active = true;
      locked = false;
      startX = clientX;
      startY = clientY;
      dx = 0;
      dragDir = null;
      flipCtx = null;
    }

    function onMove(clientX, clientY, e) {
      if (!active) return;
      dx = clientX - startX;
      const dy = clientY - startY;

      if (!locked) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx)) {
          active = false;
          return;
        }
        locked = true;
        dragDir = dx > 0 ? 'next' : 'prev';
        if (!canTurn(dragDir)) {
          active = false;
          return;
        }
        el.mushafBook.classList.add('is-dragging');
        if (window.getSelection) {
          const sel = window.getSelection();
          if (sel && sel.rangeCount) sel.removeAllRanges();
        }
        flipCtx = mountDoubleSidedFlipSheet(dragDir);
        if (!flipCtx) {
          el.mushafBook.classList.remove('is-dragging');
          active = false;
          return;
        }
      }

      if (e && e.cancelable) e.preventDefault();
      if (!flipCtx) return;

      const spread = isSpreadModeEffective();
      const span = Math.max(240, el.mushafBook.clientWidth * (spread ? 0.72 : 0.85));
      const effectiveDx = dragDir === 'next' ? Math.max(0, dx) : Math.min(0, dx);
      const effProgress = clamp(Math.abs(effectiveDx) / span, 0, 1);

      // True full 0° -> 180° page turn following the finger / mouse
      const angle = dragDir === 'next' ? effProgress * 180 : -effProgress * 180;
      flipCtx.sheet.style.transform = `rotateY(${angle}deg)`;
    }

    function onEnd() {
      if (!active) return;
      active = false;
      if (!locked || !flipCtx) return;

      suppressClickUntil = Date.now() + 260;
      const spread = isSpreadModeEffective();
      const span = Math.max(240, el.mushafBook.clientWidth * (spread ? 0.72 : 0.85));
      const effectiveDx = dragDir === 'next' ? Math.max(0, dx) : Math.min(0, dx);
      const progress = clamp(Math.abs(effectiveDx) / span, 0, 1);
      const ctx = flipCtx;
      const dir = dragDir;
      flipCtx = null;

      if (progress >= 0.25 && canTurn(dir)) {
        state.isPageAnimating = true;
        ctx.sheet.classList.add('complete-turn');
        ctx.sheet.style.transform = dir === 'next' ? 'rotateY(180deg)' : 'rotateY(-180deg)';
        setTimeout(() => {
          state.isPageAnimating = false;
          el.mushafBook.classList.remove('is-dragging');
          clearFlipSheet();
          if (dir === 'next') nextPage({ skipAnim: true });
          else prevPage({ skipAnim: true });
        }, 380);
      } else {
        ctx.sheet.classList.add('snap-back');
        ctx.sheet.style.transform = 'rotateY(0deg)';
        setTimeout(() => {
          el.mushafBook.classList.remove('is-dragging');
          clearFlipSheet();
        }, 280);
      }
    }

    // Touch events
    el.mushafViewport.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      onStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }, { passive: true });

    el.mushafViewport.addEventListener('touchmove', (e) => {
      if (!active || e.touches.length !== 1) return;
      onMove(e.touches[0].clientX, e.touches[0].clientY, e);
    }, { passive: false });

    el.mushafViewport.addEventListener('touchend', onEnd, { passive: true });
    el.mushafViewport.addEventListener('touchcancel', onEnd, { passive: true });

    // Mouse pointer events
    el.mushafViewport.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      onStart(e.clientX, e.clientY, e.target);
    });

    window.addEventListener('pointermove', (e) => {
      if (!active || e.pointerType !== 'mouse') return;
      onMove(e.clientX, e.clientY, e);
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') return;
      onEnd();
    });

    // Expose click suppression helper on viewport
    el.mushafBook._shouldSuppressClick = () => Date.now() < suppressClickUntil;
  }

  // ============================================================
  // Tasmee' (Tarteel-style Smart Memorization & Recitation)
  // ============================================================
  function normalizeQuranicArabic(str) {
    if (!str) return '';
    return str
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '') // diacritics, dagger alef, pause marks, tatweel
      .replace(/[^\u0621-\u064A\u0671\u06CC\u06A9\s]/g, '') // keep Arabic letters and spaces
      .replace(/[ٱأإآ]/g, 'ا')
      .replace(/[ىی]/g, 'ي')
      .replace(/ک/g, 'ك')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      // Common Uthmani -> standard spoken spelling equivalences
      .replace(/\bالصلوه\b/g, 'الصلاه')
      .replace(/\bالحيوه\b/g, 'الحياه')
      .replace(/\bالزكوه\b/g, 'الزكاه')
      .replace(/\bالسموت\b/g, 'السموات')
      .replace(/\bالرحمن\b/g, 'الرحمن')
      .replace(/\bذالك\b/g, 'ذلك')
      .replace(/\bاوليك\b/g, 'اولئك')
      .replace(/\bالعالمين\b/g, 'العلمين')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function wordsMatch(spokenRaw, expectedRaw) {
    const a = normalizeQuranicArabic(spokenRaw);
    const b = normalizeQuranicArabic(expectedRaw);
    if (!a || !b) return false;
    if (a === b) return true;
    // Handle silent dagger alef / dropped vowel differences (e.g., الرحمن vs الرحمان, العالمين vs العلمين)
    const aNoA = a.replace(/ا/g, '');
    const bNoA = b.replace(/ا/g, '');
    if (aNoA.length >= 2 && aNoA === bNoA) return true;
    const maxLen = Math.max(a.length, b.length);
    if (maxLen >= 3) {
      const dist = levenshtein(a, b);
      if (1 - dist / maxLen >= 0.68) return true;
      if ((a.includes(b) || b.includes(a)) && Math.abs(a.length - b.length) <= 1) return true;
    }
    return false;
  }

  function updateTasmeeStats() {
    const done = Math.max(0, state.tasmee.cursor - state.tasmee.startCursor);
    const total = Math.max(0, state.tasmee.words.length - state.tasmee.startCursor);
    el.tasmeeProgress.textContent = `${toArabicDigits(done)} / ${toArabicDigits(total)} كلمة`;
    el.tasmeeMistakes.textContent = `${toArabicDigits(state.tasmee.mistakes)} تنبيه`;
  }

  function refreshTasmeeWordClasses() {
    const words = state.tasmee.words;
    const cur = state.tasmee.cursor;
    words.forEach((w, idx) => {
      w.el.classList.remove('tasmee-hidden', 'tasmee-current');
      if (idx > cur) {
        if (!w.el.classList.contains('tasmee-revealed') && !w.el.classList.contains('tasmee-hinted')) {
          w.el.classList.add('tasmee-hidden');
        }
      } else if (idx === cur) {
        if (!w.el.classList.contains('tasmee-revealed') && !w.el.classList.contains('tasmee-hinted')) {
          w.el.classList.add('tasmee-hidden', 'tasmee-current');
        }
      }
    });

    // Keep ayah end markers hidden until all words of that ayah are revealed
    el.mushafBook.querySelectorAll('.mushaf-qcf-end, .ayah-end-ornament').forEach((endEl) => {
      const gn = Number(endEl.dataset.global);
      const anyHidden = words.some(
        (w, idx) => w.globalNumber === gn && idx >= cur && !w.el.classList.contains('tasmee-revealed') && !w.el.classList.contains('tasmee-hinted')
      );
      endEl.classList.toggle('tasmee-hidden', anyHidden);
    });
  }

  function scrollWordIfNeeded(node) {
    if (!node || typeof node.getBoundingClientRect !== 'function') return;
    const rect = node.getBoundingClientRect();
    const topMargin = 140;
    const bottomMargin = 110;
    if (rect.top < topMargin || rect.bottom > window.innerHeight - bottomMargin) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function revealRangeFast(fromIdx, toIdx, cls = 'tasmee-revealed') {
    const words = state.tasmee.words;
    const endMap = state.tasmee.ayahEndMap;
    const lastWordMap = state.tasmee.ayahLastWordIdx;

    if (fromIdx >= 0 && fromIdx < words.length) {
      words[fromIdx].el.classList.remove('tasmee-current');
    }

    for (let k = fromIdx; k <= toIdx && k < words.length; k++) {
      const w = words[k];
      w.el.classList.remove('tasmee-hidden', 'tasmee-current', 'tasmee-mistake');
      w.el.classList.add(cls);

      // Reveal ayah end rosette in O(1) as soon as its last word is reached
      const lastIdx = lastWordMap.get(w.globalNumber);
      if (lastIdx !== undefined && k >= lastIdx) {
        const endEls = endMap.get(w.globalNumber);
        if (endEls) {
          for (let e = 0; e < endEls.length; e++) {
            endEls[e].classList.remove('tasmee-hidden');
          }
        }
      }
    }

    const nextIdx = toIdx + 1;
    if (nextIdx < words.length) {
      const nextEl = words[nextIdx].el;
      if (!nextEl.classList.contains('tasmee-revealed') && !nextEl.classList.contains('tasmee-hinted')) {
        nextEl.classList.add('tasmee-current');
      }
    }
  }

  function resetTasmeeSession() {
    state.tasmee.session = {
      recitedWords: 0,
      mistakes: 0,
      hints: 0,
      reviewAyahs: new Map()
    };
  }

  function recordReviewAyah(globalNumber, kind) {
    if (!globalNumber) return;
    const map = state.tasmee.session.reviewAyahs;
    let entry = map.get(globalNumber);
    if (!entry) {
      const meta = state.playlist.find((a) => a.globalNumber === globalNumber);
      entry = {
        globalNumber,
        surahNumber: meta?.surahNumber || state.currentSurahNumber,
        surahName: meta?.surahName || '',
        numberInSurah: meta?.numberInSurah || 1,
        page: meta?.page || state.currentPage,
        mistakes: 0,
        hints: 0
      };
      map.set(globalNumber, entry);
    }
    if (kind === 'mistake') entry.mistakes++;
    if (kind === 'hint') entry.hints++;
  }

  function renderTasmeeSummary() {
    const s = state.tasmee.session;
    const totalAttempted = s.recitedWords;
    const accuracy = totalAttempted > 0
      ? Math.max(0, Math.round(((totalAttempted - s.mistakes) / totalAttempted) * 100))
      : 100;

    el.summaryAccuracy.textContent = `${accuracy}%`;
    el.summaryWords.textContent = toArabicDigits(s.recitedWords);
    el.summaryMistakes.textContent = toArabicDigits(s.mistakes);
    el.summaryHints.textContent = toArabicDigits(s.hints);

    const items = [...s.reviewAyahs.values()];
    if (!items.length) {
      el.summaryReviewList.innerHTML = `<div class="empty-hint">ما شاء الله! لا توجد آيات تحتاج لمراجعة في هذه الجلسة.</div>`;
      return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'summary-review-item';
      const parts = [];
      if (it.mistakes > 0) parts.push(`${toArabicDigits(it.mistakes)} تنبيه`);
      if (it.hints > 0) parts.push(`${toArabicDigits(it.hints)} تلميح`);
      row.innerHTML = `
        <div>
          <div class="summary-review-meta">${escapeHtml(it.surahName)} — الآية ${toArabicDigits(it.numberInSurah)} (ص ${toArabicDigits(it.page)})</div>
          <div class="summary-review-badges">${parts.join(' • ')}</div>
        </div>
        <button type="button" class="bookmark-jump-btn">مراجعة</button>
      `;
      row.querySelector('.bookmark-jump-btn').addEventListener('click', () => {
        closeModal('tasmeeSummaryModal');
        goToPage(it.page, { targetAyah: { surahNumber: it.surahNumber, ayahNumber: it.numberInSurah } });
      });
      fragment.appendChild(row);
    });
    el.summaryReviewList.innerHTML = '';
    el.summaryReviewList.appendChild(fragment);
  }

  function handleTasmeePageComplete() {
    const visible = getVisiblePages();
    const lastVisible = visible[visible.length - 1];
    if (lastVisible < TOTAL_PAGES) {
      showToast('أحسنت! الانتقال تلقائياً للصفحة التالية...');
      nextPage({ continueTasmee: true });
    } else {
      stopTasmeeListening();
      showToast('ما شاء الله! أتممت تسميع المصحف الشريف 🎉');
      renderTasmeeSummary();
      openModal('tasmeeSummaryModal');
    }
  }

  function initTasmeeForCurrentPages(startGlobalNumber = null, opts = {}) {
    const { keepSession = false, autoLockStart = false } = opts;
    if (!keepSession) {
      resetTasmeeSession();
    }

    const nodes = [...el.mushafBook.querySelectorAll('.mushaf-word[data-text]')];
    if (!nodes.length) {
      state.tasmee.words = [];
      state.tasmee.ayahEndMap = new Map();
      state.tasmee.ayahLastWordIdx = new Map();
      state.tasmee.startCursor = 0;
      state.tasmee.cursor = 0;
      updateTasmeeStats();
      showToast('هذه الصفحة لا تدعم إخفاء الكلمات حالياً (وضع العرض البديل).');
      return;
    }

    state.tasmee.words = nodes.map((node) => ({
      el: node,
      text: node.dataset.text || '',
      norm: normalizeQuranicArabic(node.dataset.text || ''),
      globalNumber: Number(node.dataset.global)
    }));

    // Pre-index ayah end rosettes and last word index for O(1) reveal updates
    const endMap = new Map();
    el.mushafBook.querySelectorAll('.mushaf-qcf-end, .ayah-end-ornament').forEach((endEl) => {
      const gn = Number(endEl.dataset.global);
      if (!gn) return;
      if (!endMap.has(gn)) endMap.set(gn, []);
      endMap.get(gn).push(endEl);
    });
    const lastWordMap = new Map();
    state.tasmee.words.forEach((w, idx) => {
      lastWordMap.set(w.globalNumber, idx);
    });
    state.tasmee.ayahEndMap = endMap;
    state.tasmee.ayahLastWordIdx = lastWordMap;

    let startIdx = 0;
    const explicitStart = startGlobalNumber !== null && startGlobalNumber !== undefined;
    if (explicitStart) {
      const foundIdx = state.tasmee.words.findIndex((w) => w.globalNumber === Number(startGlobalNumber));
      if (foundIdx >= 0) startIdx = foundIdx;
    }

    state.tasmee.startCursor = startIdx;
    state.tasmee.cursor = startIdx;
    state.tasmee.locked = autoLockStart || (explicitStart && startIdx > 0);
    state.tasmee.pendingAnchorTokens = [];
    state.tasmee.mistakes = 0;

    state.tasmee.words.forEach((w) => {
      w.el.classList.remove('tasmee-revealed', 'tasmee-hinted', 'tasmee-mistake', 'tasmee-hidden', 'tasmee-current');
    });

    el.mushafBook.classList.add('tasmee-active');
    refreshTasmeeWordClasses();
    updateTasmeeStats();

    if (startIdx > 0) {
      const curEl = state.tasmee.words[startIdx]?.el;
      if (curEl) curEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function setTasmeeStartAtAyah(globalNumber) {
    if (!state.tasmee.active || !state.tasmee.words.length) return;
    const foundIdx = state.tasmee.words.findIndex((w) => w.globalNumber === Number(globalNumber));
    if (foundIdx < 0) return;

    state.tasmee.startCursor = foundIdx;
    state.tasmee.cursor = foundIdx;
    state.tasmee.locked = true;
    state.tasmee.pendingAnchorTokens = [];
    state.tasmee.mistakes = 0;

    state.tasmee.words.forEach((w) => {
      w.el.classList.remove('tasmee-revealed', 'tasmee-hinted', 'tasmee-mistake', 'tasmee-hidden', 'tasmee-current');
    });

    refreshTasmeeWordClasses();
    updateTasmeeStats();

    const ayahMeta = state.playlist.find((a) => a.globalNumber === Number(globalNumber));
    if (ayahMeta) {
      showToast(`بدء التسميع من: ${ayahMeta.surahName} — الآية ${toArabicDigits(ayahMeta.numberInSurah)}`);
    } else {
      showToast('تم تحديد نقطة بدء التسميع');
    }

    const curEl = state.tasmee.words[foundIdx]?.el;
    if (curEl) curEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function enterTasmeeMode(startGlobalNumber = null) {
    state.tasmee.active = true;
    el.tasmeeToggleBtn.classList.add('active');
    el.tasmeeBar.classList.remove('hidden');
    el.tasmeeTranscript.textContent = 'ابدأ التلاوة من أي موضع في الصفحة وسيتعرف التطبيق تلقائياً...';
    closePopover();
    if (state.isPlaying) {
      state.audio.pause();
      state.isPlaying = false;
      updatePlayPauseIcon();
    }
    initTasmeeForCurrentPages(startGlobalNumber);
    if (startGlobalNumber !== null && startGlobalNumber !== undefined) {
      const ayahMeta = state.playlist.find((a) => a.globalNumber === Number(startGlobalNumber));
      if (ayahMeta) {
        showToast(`بدء التسميع من: ${ayahMeta.surahName} — الآية ${toArabicDigits(ayahMeta.numberInSurah)}`);
      }
    }
    fitMushafPagesToViewport();
  }

  function exitTasmeeMode(showSummary = false) {
    const hadActivity = state.tasmee.session.recitedWords > 0 || state.tasmee.session.mistakes > 0 || state.tasmee.session.hints > 0;
    stopTasmeeListening();
    state.tasmee.active = false;
    el.tasmeeToggleBtn.classList.remove('active');
    el.tasmeeBar.classList.add('hidden');
    el.mushafBook.classList.remove('tasmee-active');
    el.mushafBook.querySelectorAll('.tasmee-hidden, .tasmee-current, .tasmee-revealed, .tasmee-hinted, .tasmee-mistake').forEach((n) => {
      n.classList.remove('tasmee-hidden', 'tasmee-current', 'tasmee-revealed', 'tasmee-hinted', 'tasmee-mistake');
    });
    fitMushafPagesToViewport();
    if (showSummary && hadActivity) {
      renderTasmeeSummary();
      openModal('tasmeeSummaryModal');
    }
  }

  function flashMistakeOnCurrent() {
    const curWord = state.tasmee.words[state.tasmee.cursor];
    if (!curWord) return;
    curWord.el.classList.remove('tasmee-mistake');
    void curWord.el.offsetWidth;
    curWord.el.classList.add('tasmee-mistake');
    setTimeout(() => curWord.el.classList.remove('tasmee-mistake'), 550);
    state.tasmee.mistakes++;
    state.tasmee.session.mistakes++;
    recordReviewAyah(curWord.globalNumber, 'mistake');
    updateTasmeeStats();
  }

  function findAnchorMatch(tokenList, words) {
    const REQUIRED = 4;
    if (tokenList.length < REQUIRED || words.length < REQUIRED) return null;

    // Require 4 consecutive spoken words matching in sequence (allowing a 1-word skip between adjacent tokens)
    for (let p = 0; p <= tokenList.length - REQUIRED; p++) {
      const firstToken = tokenList[p];
      if (!firstToken) continue;

      for (let i = 0; i < words.length; i++) {
        if (!wordsMatch(firstToken, words[i].text)) continue;

        let cur = i;
        let ok = true;
        for (let step = 1; step < REQUIRED; step++) {
          const nextToken = tokenList[p + step];
          if (!nextToken) {
            ok = false;
            break;
          }
          if (cur + 1 < words.length && wordsMatch(nextToken, words[cur + 1].text)) {
            cur = cur + 1;
          } else if (cur + 2 < words.length && wordsMatch(nextToken, words[cur + 2].text)) {
            cur = cur + 2;
          } else {
            ok = false;
            break;
          }
        }

        if (ok) {
          return { anchorIdx: i, endIdx: cur, consumedTokenOffset: p + REQUIRED - 1 };
        }
      }
    }

    return null;
  }

  function processSpokenWords(spokenWords, isFinal) {
    if (!state.tasmee.active || !state.tasmee.words.length) return -1;
    const words = state.tasmee.words;
    let lastMatchedTokenIdx = -1;
    let mistakeFlashed = false;
    let anchorNotFoundWarned = false;

    for (let tIdx = 0; tIdx < spokenWords.length; tIdx++) {
      if (state.tasmee.cursor >= words.length) break;
      const normSpoken = normalizeQuranicArabic(spokenWords[tIdx]);
      if (!normSpoken) continue;

      if (!state.tasmee.locked) {
        // Strictly require 4 consecutive matching words before locking (including at cursor 0)
        state.tasmee.pendingAnchorTokens.push(normSpoken);
        if (state.tasmee.pendingAnchorTokens.length > 10) {
          state.tasmee.pendingAnchorTokens.shift();
        }

        const anchor = findAnchorMatch(state.tasmee.pendingAnchorTokens, words);
        if (anchor) {
          state.tasmee.startCursor = anchor.anchorIdx;
          state.tasmee.cursor = anchor.endIdx + 1;
          state.tasmee.locked = true;
          state.tasmee.pendingAnchorTokens = [];
          state.tasmee.mistakes = 0;

          words.forEach((w) => {
            w.el.classList.remove('tasmee-revealed', 'tasmee-hinted', 'tasmee-mistake', 'tasmee-hidden', 'tasmee-current');
          });
          for (let k = anchor.anchorIdx; k <= anchor.endIdx; k++) {
            words[k].el.classList.add('tasmee-revealed');
          }
          state.tasmee.session.recitedWords += anchor.endIdx - anchor.anchorIdx + 1;

          lastMatchedTokenIdx = tIdx;
          refreshTasmeeWordClasses();
          updateTasmeeStats();

          const anchorWord = words[anchor.anchorIdx];
          const ayahMeta = state.playlist.find((a) => a.globalNumber === anchorWord?.globalNumber);
          if (ayahMeta) {
            showToast(`تم تحديد موضع التلاوة تلقائياً: ${ayahMeta.surahName} — الآية ${toArabicDigits(ayahMeta.numberInSurah)}`);
          }

          const curEl = words[state.tasmee.cursor]?.el || words[anchor.endIdx]?.el;
          scrollWordIfNeeded(curEl);

          if (state.tasmee.cursor >= words.length) {
            handleTasmeePageComplete();
            return lastMatchedTokenIdx;
          }
        } else if (isFinal && state.tasmee.pendingAnchorTokens.length >= 6 && !anchorNotFoundWarned) {
          anchorNotFoundWarned = true;
          showToast('لم يتم العثور على هذا الموضع في الصفحة الحالية');
        }
        continue;
      }

      // Locked mode: look ahead up to 2 words so a skipped short particle doesn't stall the user
      let matchedIdx = -1;
      const maxLookahead = Math.min(words.length - 1, state.tasmee.cursor + 2);
      for (let i = state.tasmee.cursor; i <= maxLookahead; i++) {
        if (wordsMatch(normSpoken, words[i].text)) {
          matchedIdx = i;
          break;
        }
      }

      if (matchedIdx >= 0) {
        const newlyRevealed = matchedIdx - state.tasmee.cursor + 1;
        revealRangeFast(state.tasmee.cursor, matchedIdx, 'tasmee-revealed');
        state.tasmee.cursor = matchedIdx + 1;
        state.tasmee.session.recitedWords += newlyRevealed;
        lastMatchedTokenIdx = tIdx;
        updateTasmeeStats();

        const curEl = words[state.tasmee.cursor]?.el;
        scrollWordIfNeeded(curEl);

        if (state.tasmee.cursor >= words.length) {
          handleTasmeePageComplete();
          return lastMatchedTokenIdx;
        }
      } else if (isFinal && !mistakeFlashed) {
        // Ignore tiny 1-character noise tokens
        if (normSpoken.length < 2) continue;
        // Ignore recently revealed words replayed when SpeechRecognition finalizes after a breath pause
        const lookbackStart = Math.max(0, state.tasmee.cursor - 8);
        let isReplay = false;
        for (let j = lookbackStart; j < state.tasmee.cursor; j++) {
          if (wordsMatch(normSpoken, words[j].text)) {
            isReplay = true;
            break;
          }
        }
        if (isReplay) continue;
        flashMistakeOnCurrent();
        mistakeFlashed = true;
      }
    }
    return lastMatchedTokenIdx;
  }

  function updateTasmeeMicUI() {
    el.tasmeeMicBtn.classList.toggle('listening', state.tasmee.listening);
    el.tasmeeStatusText.textContent = state.tasmee.listening ? 'جارٍ الاستماع...' : 'اضغط للتسميع';
  }

  function startTasmeeListening() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('التعرف الصوتي غير مدعوم في هذا المتصفح — يُنصح بـ Chrome أو Edge، ويمكنك استخدام زر تلميح.');
      return;
    }

    if (!state.tasmee.words.length) {
      initTasmeeForCurrentPages();
      if (!state.tasmee.words.length) return;
    }

    const rec = new SpeechRec();
    rec.lang = 'ar-SA';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 2;

    let lastFinalResultIdx = -1;
    const consumedTokenIdxByResult = new Map();

    rec.onresult = (event) => {
      let displayText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        displayText += transcript + ' ';

        const tokens = transcript.trim().split(/\s+/).filter(Boolean);
        const rawConsumed = consumedTokenIdxByResult.get(i) || 0;
        // Guard against Chrome merging interim tokens and shrinking tokens.length
        const alreadyConsumed = rawConsumed > tokens.length
          ? Math.max(0, tokens.length - 1)
          : rawConsumed;
        const freshTokens = tokens.slice(alreadyConsumed);

        if (res.isFinal && i > lastFinalResultIdx) {
          lastFinalResultIdx = i;
          if (freshTokens.length) {
            const lastMatchedOffset = processSpokenWords(freshTokens, true);
            if (lastMatchedOffset >= 0) {
              consumedTokenIdxByResult.set(i, alreadyConsumed + lastMatchedOffset + 1);
            }
          }
        } else if (!res.isFinal && freshTokens.length) {
          // On interim results, only match & advance (never penalize partial words)
          const lastMatchedOffset = processSpokenWords(freshTokens, false);
          if (lastMatchedOffset >= 0) {
            consumedTokenIdxByResult.set(i, alreadyConsumed + lastMatchedOffset + 1);
          } else if (state.tasmee.locked && res[1]?.transcript) {
            // Try second interim recognition alternative for faster word reveal
            const altTokens = res[1].transcript.trim().split(/\s+/).filter(Boolean);
            const altFresh = altTokens.slice(Math.min(alreadyConsumed, Math.max(0, altTokens.length - 1)));
            if (altFresh.length) {
              const altOffset = processSpokenWords(altFresh, false);
              if (altOffset >= 0) {
                consumedTokenIdxByResult.set(i, Math.min(tokens.length, alreadyConsumed + altOffset + 1));
              }
            }
          }
        }
      }
      if (displayText.trim()) {
        el.tasmeeTranscript.textContent = displayText.trim();
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        showToast('يرجى السماح بالوصول إلى الميكروفون لتشغيل التسميع.');
        stopTasmeeListening();
      }
    };

    rec.onend = () => {
      if (state.tasmee.listening && state.tasmee.active) {
        try {
          lastFinalResultIdx = -1;
          consumedTokenIdxByResult.clear();
          rec.start();
        } catch {
          stopTasmeeListening();
        }
      }
    };

    state.tasmee.recognition = rec;
    state.tasmee.listening = true;
    updateTasmeeMicUI();

    try {
      rec.start();
      showToast('بدأ الاستماع... ابدأ التلاوة الآن');
    } catch {
      stopTasmeeListening();
      showToast('تعذر تشغيل الميكروفون');
    }
  }

  function stopTasmeeListening() {
    state.tasmee.listening = false;
    if (state.tasmee.recognition) {
      const rec = state.tasmee.recognition;
      state.tasmee.recognition = null;
      try { rec.onend = null; rec.stop(); } catch { /* ignore */ }
    }
    updateTasmeeMicUI();
  }

  function revealHintWord() {
    if (!state.tasmee.active || state.tasmee.cursor >= state.tasmee.words.length) return;
    const idx = state.tasmee.cursor;
    const w = state.tasmee.words[idx];
    revealRangeFast(idx, idx, 'tasmee-hinted');
    state.tasmee.cursor = idx + 1;
    state.tasmee.session.hints++;
    state.tasmee.session.recitedWords++;
    recordReviewAyah(w.globalNumber, 'hint');
    updateTasmeeStats();
    scrollWordIfNeeded(state.tasmee.words[state.tasmee.cursor]?.el);
    if (state.tasmee.cursor >= state.tasmee.words.length) {
      handleTasmeePageComplete();
    }
  }

  function resetTasmee() {
    if (!state.tasmee.active) return;
    el.tasmeeTranscript.textContent = state.tasmee.startCursor > 0
      ? 'تمت الإعادة — ابدأ التلاوة من الموضع المحدد...'
      : 'تمت الإعادة — ابدأ التلاوة من أي موضع وسيتعرف التطبيق تلقائياً...';
    state.tasmee.cursor = state.tasmee.startCursor;
    state.tasmee.locked = state.tasmee.startCursor > 0;
    state.tasmee.pendingAnchorTokens = [];
    state.tasmee.mistakes = 0;
    state.tasmee.words.forEach((w) => {
      w.el.classList.remove('tasmee-revealed', 'tasmee-hinted', 'tasmee-mistake', 'tasmee-hidden', 'tasmee-current');
    });
    refreshTasmeeWordClasses();
    updateTasmeeStats();
  }

  // Event Binding
  function bindEvents() {
    el.menuToggleBtn.addEventListener('click', openSidebar);
    el.closeSidebarBtn.addEventListener('click', closeSidebar);
    el.sidebarBackdrop.addEventListener('click', closeSidebar);

    el.brandBtn.addEventListener('click', () => goToPage(1, { direction: 'prev' }));

    el.continueReadBtn.addEventListener('click', () => {
      if (state.lastRead?.page) {
        goToPage(state.lastRead.page, {
          targetAyah: state.lastRead.surahNumber
            ? { surahNumber: state.lastRead.surahNumber, ayahNumber: state.lastRead.ayahNumber || 1 }
            : null
        });
      }
    });

    el.viewModeToggleBtn.addEventListener('click', () => {
      state.viewMode = state.viewMode === 'spread' ? 'single' : 'spread';
      saveStorage(STORAGE_KEYS.viewMode, state.viewMode);
      updateViewModeUI();
      showToast(state.viewMode === 'spread' ? 'وضع العرض: صفحتان متقابلتان' : 'وضع العرض: صفحة واحدة');
      goToPage(state.currentPage);
    });

    el.searchModalBtn.addEventListener('click', () => openModal('searchModal'));
    el.bookmarksModalBtn.addEventListener('click', () => openModal('bookmarksModal'));

    el.fontDecreaseBtn.addEventListener('click', () => {
      state.fontOffset = clamp(state.fontOffset - 1, -6, 6);
      applyFontSize(state.fontSize - 2);
    });
    el.fontIncreaseBtn.addEventListener('click', () => {
      state.fontOffset = clamp(state.fontOffset + 1, -6, 6);
      applyFontSize(state.fontSize + 2);
    });

    el.themeToggleBtn.addEventListener('click', () => {
      const nextIdx = (THEMES.indexOf(state.theme) + 1) % THEMES.length;
      applyTheme(THEMES[nextIdx]);
    });

    el.surahFilterInput.addEventListener('input', (e) => filterSurahs(e.target.value));
    el.tabSurahsBtn.addEventListener('click', () => switchSidebarTab('surahs'));
    el.tabJuzBtn.addEventListener('click', () => switchSidebarTab('juz'));

    // Page navigation
    el.prevPageBtn.addEventListener('click', () => prevPage());
    el.nextPageBtn.addEventListener('click', () => nextPage());
    el.turnPrevBtn.addEventListener('click', () => prevPage());
    el.turnNextBtn.addEventListener('click', () => nextPage());

    el.pageJumpForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const target = clamp(parseInt(el.pageInput.value, 10) || 1, 1, TOTAL_PAGES);
      goToPage(target, { direction: target >= state.currentPage ? 'next' : 'prev' });
      el.pageInput.blur();
    });

    el.pageInput.addEventListener('change', () => {
      const target = clamp(parseInt(el.pageInput.value, 10) || 1, 1, TOTAL_PAGES);
      goToPage(target, { direction: target >= state.currentPage ? 'next' : 'prev' });
    });

    el.playPageBtn.addEventListener('click', () => {
      if (state.playlist.length) playPlaylistIndex(0);
    });

    // Tasmee' (Tarteel-style) controls
    el.tasmeeToggleBtn.addEventListener('click', () => {
      if (state.tasmee.active) exitTasmeeMode(true);
      else enterTasmeeMode();
    });
    el.tasmeeMicBtn.addEventListener('click', () => {
      if (state.tasmee.listening) stopTasmeeListening();
      else startTasmeeListening();
    });
    el.tasmeeHintBtn.addEventListener('click', revealHintWord);
    el.tasmeeResetBtn.addEventListener('click', resetTasmee);
    el.tasmeeSummaryBtn.addEventListener('click', () => {
      renderTasmeeSummary();
      openModal('tasmeeSummaryModal');
    });
    el.tasmeeCloseBtn.addEventListener('click', () => exitTasmeeMode(true));

    el.reciterSelectHeader.addEventListener('change', (e) => changeReciter(e.target.value));
    el.reciterSelectPlayer.addEventListener('change', (e) => changeReciter(e.target.value));

    // Clicking any word / ayah marker inside Mushaf
    el.mushafBook.addEventListener('click', (e) => {
      if (el.mushafBook._shouldSuppressClick && el.mushafBook._shouldSuppressClick()) return;
      const target = e.target.closest('.mushaf-word, .mushaf-qcf-end, .ayah-end-ornament, .mushaf-ayah');
      if (!target) return;
      const gn = Number(target.dataset.global);
      if (state.tasmee.active) {
        setTasmeeStartAtAyah(gn);
        return;
      }
      const ayah = state.playlist.find((a) => a.globalNumber === gn);
      if (ayah) selectAyah(ayah, false);
    });

    // Popover actions
    el.popoverPlayBtn.addEventListener('click', () => {
      if (!state.selectedAyah) return;
      const idx = state.playlist.findIndex((a) => a.globalNumber === state.selectedAyah.globalNumber);
      if (idx >= 0) playPlaylistIndex(idx);
    });

    el.popoverTasmeeBtn.addEventListener('click', () => {
      if (!state.selectedAyah) return;
      enterTasmeeMode(state.selectedAyah.globalNumber);
    });

    el.popoverTafsirBtn.addEventListener('click', () => {
      if (!state.selectedAyah) return;
      const hidden = el.popoverTafsir.classList.contains('hidden');
      if (hidden) {
        el.popoverTafsir.classList.remove('hidden');
        el.popoverTafsirBtn.classList.add('active');
        loadAndRenderPopoverTafsir(state.selectedAyah);
      } else {
        el.popoverTafsir.classList.add('hidden');
        el.popoverTafsirBtn.classList.remove('active');
      }
    });

    el.tafsirEditionSelect.addEventListener('change', (e) => {
      state.tafsirEdition = e.target.value;
      saveStorage(STORAGE_KEYS.tafsirEdition, state.tafsirEdition);
      if (state.selectedAyah && !el.popoverTafsir.classList.contains('hidden')) {
        loadAndRenderPopoverTafsir(state.selectedAyah);
      }
    });

    el.popoverBookmarkBtn.addEventListener('click', () => toggleBookmarkForAyah(state.selectedAyah));
    el.popoverCopyBtn.addEventListener('click', () => copyAyah(state.selectedAyah));
    el.popoverCloseBtn.addEventListener('click', closePopover);

    // Audio player controls
    el.playerPlayPauseBtn.addEventListener('click', togglePlayPause);
    el.playerPrevBtn.addEventListener('click', playPrevAyah);
    el.playerNextBtn.addEventListener('click', playNextAyah);
    el.playerCloseBtn.addEventListener('click', hidePlayer);
    el.playerRepeatBtn.addEventListener('click', () => {
      state.isRepeat = !state.isRepeat;
      el.playerRepeatBtn.classList.toggle('active', state.isRepeat);
      showToast(state.isRepeat ? 'تم تفعيل تكرار الآية' : 'تم إيقاف التكرار');
    });

    el.progressBarContainer.addEventListener('click', (e) => {
      if (!Number.isFinite(state.audio.duration) || state.audio.duration <= 0) return;
      const rect = el.progressBarContainer.getBoundingClientRect();
      const ratio = clamp((rect.right - e.clientX) / rect.width, 0, 1);
      state.audio.currentTime = ratio * state.audio.duration;
    });

    state.audio.addEventListener('timeupdate', () => {
      const { currentTime, duration } = state.audio;
      el.playerTimeCurrent.textContent = formatTime(currentTime);
      if (Number.isFinite(duration) && duration > 0) {
        const pct = (currentTime / duration) * 100;
        el.progressBarFill.style.width = `${pct}%`;
        el.progressBarContainer.setAttribute('aria-valuenow', String(Math.round(pct)));
      }
    });

    state.audio.addEventListener('loadedmetadata', () => {
      el.playerTimeDuration.textContent = formatTime(state.audio.duration);
    });

    state.audio.addEventListener('ended', () => {
      if (state.isRepeat) {
        state.audio.currentTime = 0;
        state.audio.play().catch(() => {});
      } else {
        playNextAyah();
      }
    });

    state.audio.addEventListener('error', () => {
      state.isPlaying = false;
      updatePlayPauseIcon();
      if (state.playerVisible) showToast('حدث خطأ أثناء تحميل الصوت');
    });

    // Global Search
    el.globalSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      performGlobalSearch(el.globalSearchInput.value);
    });

    // Close modals
    document.querySelectorAll('[data-close-modal]').forEach((node) => {
      node.addEventListener('click', () => closeModal(node.dataset.closeModal));
    });

    // Responsive resize: re-render spread <-> single if breakpoint crossed, and re-fit pages
    window.addEventListener('resize', () => {
      const spreadNow = window.innerWidth >= SPREAD_MIN_WIDTH;
      if (spreadNow !== state.isSpreadActive) {
        state.isSpreadActive = spreadNow;
        if (state.viewMode === 'spread') {
          goToPage(state.currentPage, { silent: true });
          return;
        }
      }
      fitMushafPagesToViewport();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeModal('searchModal');
        closeModal('bookmarksModal');
        closePopover();
        closeSidebar();
        return;
      }

      const tag = (document.activeElement?.tagName || '').toLowerCase();
      const typing = ['input', 'textarea', 'select'].includes(tag);
      if (typing) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nextPage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        prevPage();
      } else if (e.code === 'Space' && state.playerVisible && tag !== 'button') {
        e.preventDefault();
        togglePlayPause();
      }
    });

    bindSwipeGestures();
  }

  // Init
  async function init() {
    applyTheme(state.theme);
    applyFontSize(state.fontSize);
    updateViewModeUI();
    populateReciterSelects();
    updateBookmarkBadge();
    updateContinueReadBtn();
    bindEvents();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    el.tafsirEditionSelect.value = state.tafsirEdition;
    await Promise.all([
      loadSurahs(),
      goToPage(state.currentPage)
    ]);
  }

  init();
})();
