(function () {
  'use strict';

  const CODE_META = {
    blhs: {
      title: 'BLHS 2026',
      subtitle: 'BLHS 2026 · BLHS 2015',
      pill: 'BLHS 2026',
      oldLabel: 'BLHS 2015',
      listHeading: 'Danh sách điều luật',
      suggestions: ['Điều 173', 'trộm cắp tài sản', 'bỏ tử hình', 'Điều 304']
    },
    bltths: {
      title: 'BLTTHS 2026',
      subtitle: 'BLTTHS 2026 · BLTTHS 2015',
      pill: 'BLTTHS 2026',
      oldLabel: 'BLTTHS 2015',
      listHeading: 'Danh sách điều luật',
      suggestions: ['Điều 111', 'Điều 112', 'tố tụng điện tử', 'rút gọn']
    },
    cqdt: {
      title: 'Luật CQĐT 2026',
      subtitle: 'Luật số 35/2026/QH16 · Hiệu lực từ 01/3/2027',
      pill: 'Luật CQĐT 35/2026',
      oldLabel: 'Luật CQĐT 2015',
      listHeading: 'Danh sách điều luật',
      suggestions: ['Điều 4', 'Công an cấp xã', 'Bộ đội Biên phòng', 'Điều tra viên']
    },
    xlvphc: {
      title: 'Luật XLVPHC 2026',
      subtitle: 'Luật XLVPHC 40/2026 · 63/VBHN-VPQH',
      pill: 'Luật XLVPHC 40/2026',
      oldLabel: 'Luật XLVPHC (63/VBHN)',
      listHeading: 'Danh sách điều luật',
      suggestions: ['Điều 9', 'Điều 24', 'môi trường điện tử', 'cấp xã']
    },
    docs: {
      title: 'Văn bản thi hành',
      subtitle: 'Nghị quyết 54, NQ 60 · Công văn 732 & VBQPPL hướng dẫn',
      pill: 'Văn bản 2026',
      oldLabel: 'Triển khai thi hành',
      listHeading: 'Danh sách văn bản & phụ lục',
      suggestions: ['03/12/2026', 'tử hình', 'Điều 156', 'tài sản số']
    },
    anle: {
      title: 'Án lệ TANDTC',
      subtitle: '90 Án lệ hiện hành (01/2016/AL → 90/2026/AL) · QĐ 162/QĐ-CA',
      pill: 'Án lệ TANDTC',
      oldLabel: 'Án lệ trước 2026',
      listHeading: 'Danh sách 90 Án lệ hiện hành',
      suggestions: ['giả mạo', 'cướp tài sản', 'chuyển nhượng đất', 'thừa kế']
    }
  };

  const STORAGE_KEYS = {
    theme: 'tcl2026_theme',
    fontScale: 'tcl2026_font_scale',
    bookmarks: 'tcl2026_bookmarks',
    notes: 'tcl2026_personal_notes',
    searchHistory: 'tcl2026_search_history'
  };

  const state = {
    page: 'lookup',
    code: 'blhs',
    filter: 'all',
    selectedChapter: '',
    immediateOnly: false,
    lawGuidingOnly: false,
    globalSearch: false,
    bookmarksOnly: false,
    query: '',
    selectedId: null,
    selectedCodeOverride: null, // used when opening an item from globalSearch or lawGuidingOnly
    detailTab: 'content',
    diffMode: 'inline',
    diffOnlyChanged: false,
    diffCursor: -1,
    savedScrollY: 0,
    deferredPrompt: null,
    theme: 'light',
    fontScale: 100,
    bookmarks: new Set(),
    personalNotes: {},
    searchHistory: [],
    xrefTarget: null,
    latestAppRelease: null
  };

  const loadedScripts = new Set();
  const guidingIndex = {
    byCode: { blhs: [], bltths: [], cqdt: [], xlvphc: [] },
    byArticle: {}
  };

  function safeReadStorage(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function safeWriteStorage(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (e) {}
  }

  function loadUserPrefs() {
    const savedTheme = safeReadStorage(STORAGE_KEYS.theme, 'light');
    if (['light', 'sepia', 'dark'].includes(savedTheme)) {
      state.theme = savedTheme;
    }
    const savedScale = parseInt(safeReadStorage(STORAGE_KEYS.fontScale, '100'), 10);
    if (!Number.isNaN(savedScale) && savedScale >= 85 && savedScale <= 135) {
      state.fontScale = savedScale;
    }
    try {
      const bm = JSON.parse(safeReadStorage(STORAGE_KEYS.bookmarks, '[]'));
      if (Array.isArray(bm)) state.bookmarks = new Set(bm);
    } catch (e) {}
    try {
      const pn = JSON.parse(safeReadStorage(STORAGE_KEYS.notes, '{}'));
      if (pn && typeof pn === 'object') state.personalNotes = pn;
    } catch (e) {}
    try {
      const sh = JSON.parse(safeReadStorage(STORAGE_KEYS.searchHistory, '[]'));
      if (Array.isArray(sh)) state.searchHistory = sh.slice(0, 8);
    } catch (e) {}
    applyReadingPrefs();
    updateBookmarkCounter();
    renderSearchHistory();
  }

  function recordSearchHistory(raw) {
    const clean = (raw || '').trim();
    if (clean.length < 2) return;
    const key = stripAccents(clean);
    state.searchHistory = [clean, ...state.searchHistory.filter((x) => stripAccents(x) !== key)].slice(0, 8);
    safeWriteStorage(STORAGE_KEYS.searchHistory, JSON.stringify(state.searchHistory));
    renderSearchHistory();
  }

  function renderSearchHistory() {
    const row = document.getElementById('searchHistoryRow');
    const chips = document.getElementById('searchHistoryChips');
    if (!row || !chips) return;
    if (!state.searchHistory.length) {
      row.hidden = true;
      chips.innerHTML = '';
      return;
    }
    row.hidden = false;
    chips.innerHTML = state.searchHistory
      .map((q) => `<button type="button" class="suggestion-chip history-chip" data-history-query="${escapeHtml(q)}">${escapeHtml(q)}</button>`)
      .join('');
  }

  function applyReadingPrefs() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const px = Math.round((15 * state.fontScale) / 100 * 10) / 10;
    document.documentElement.style.setProperty('--legal-font-size', `${px}px`);
    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.setTheme === state.theme);
    });
    const lbl = document.getElementById('fontScaleLabel');
    if (lbl) {
      lbl.textContent = state.fontScale === 100 ? '100% (Mặc định)' : `${state.fontScale}% (${px}px)`;
    }
  }

  function updateBookmarkCounter() {
    const el = document.getElementById('bookmarkCount');
    if (el) el.textContent = String(state.bookmarks.size);
    const btn = document.getElementById('bookmarksToggleBtn');
    if (btn) btn.classList.toggle('is-active', state.bookmarksOnly);
  }

  function toggleBookmark(code, id) {
    const key = `${code}:${id}`;
    if (state.bookmarks.has(key)) {
      state.bookmarks.delete(key);
      showToast('Đã bỏ đánh dấu điều luật');
    } else {
      state.bookmarks.add(key);
      showToast('Đã lưu vào mục Đã lưu ★');
    }
    safeWriteStorage(STORAGE_KEYS.bookmarks, JSON.stringify(Array.from(state.bookmarks)));
    updateBookmarkCounter();
    renderDetail();
    if (state.bookmarksOnly) renderList();
  }

  const ANLE_CRIMINAL_FIELD = 'Hình sự & Tố tụng hình sự';
  const ANLE_CIVIL_FIELDS = new Set([
    'Dân sự & Tố tụng dân sự',
    'Hôn nhân & Gia đình',
    'Dân sự · Đất đai & Nhà ở',
    'Dân sự · Thừa kế'
  ]);

  function isDocLikeCode(code) {
    return code === 'docs' || code === 'anle';
  }

  function getAnLeFieldGroup(item) {
    if (!item || !item.field) return 'other';
    if (item.field === ANLE_CRIMINAL_FIELD) return 'criminal';
    if (ANLE_CIVIL_FIELDS.has(item.field)) return 'civil';
    return 'other';
  }

  function hydrateAnLeList() {
    const list = window.LUAT_DATA_ANLE;
    if (!Array.isArray(list)) return [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!Array.isArray(it.body) || !it.body.length) {
        it.body = [
          'I. Khái quát nội dung của án lệ',
          ...(Array.isArray(it.overview) ? it.overview : []),
          'II. Quy định pháp luật liên quan đến án lệ',
          ...(Array.isArray(it.provisions) ? it.provisions : []),
          'III. Nội dung vụ án',
          ...(Array.isArray(it.case) ? it.case : []),
          'IV. Nội dung án lệ',
          ...(Array.isArray(it.holding) ? it.holding : [])
        ];
      }
    }
    const anleCountEl = document.getElementById('count-anle');
    if (anleCountEl) anleCountEl.textContent = `${list.length} án lệ`;
    return list;
  }

  function clearExtraSearchCache(codes) {
    const targets = Array.isArray(codes) ? codes : ['blhs', 'bltths', 'cqdt', 'xlvphc', 'docs', 'anle'];
    targets.forEach((c) => {
      getDataset(c).forEach((it) => {
        delete it._extraSearch;
      });
    });
  }

  function rebuildGuidingIndex() {
    guidingIndex.byCode = { blhs: [], bltths: [], cqdt: [], xlvphc: [] };
    guidingIndex.byArticle = {};
    const docs = window.LUAT_DATA_DOCS || [];
    const anle = hydrateAnLeList();
    [docs, anle].forEach((list) => {
      list.forEach((doc) => {
        const targets = Array.isArray(doc.targetCodes) ? doc.targetCodes : [];
        targets.forEach((c) => {
          if (guidingIndex.byCode[c] && !guidingIndex.byCode[c].some((d) => d.id === doc.id)) {
            guidingIndex.byCode[c].push(doc);
          }
        });
        const glinks = Array.isArray(doc.guidingLinks) ? doc.guidingLinks : [];
        glinks.forEach((gl) => {
          const k = `${gl.targetCode}:${gl.articleId}`;
          if (!guidingIndex.byArticle[k]) guidingIndex.byArticle[k] = [];
          guidingIndex.byArticle[k].push({ doc, link: gl });
        });
      });
    });
    const docsCountEl = document.getElementById('count-docs');
    if (docsCountEl) docsCountEl.textContent = `${docs.length} văn bản`;
    renderOtaPerLawStats();
  }

  function getArticleGuidingEntries(code, articleId) {
    return guidingIndex.byArticle[`${code}:${articleId}`] || [];
  }

  function loadScriptOnce(src) {
    if (loadedScripts.has(src)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => {
        loadedScripts.add(src);
        resolve();
      };
      s.onerror = reject;
      document.body.appendChild(s);
    });
  }

  function stripAccents(str) {
    if (!str) return '';
    return str
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function formatRichLegalText(str) {
    return escapeHtml(str)
      .replace(/~~([\s\S]*?)~~/g, '<del class="diff-del">$1</del>')
      .replace(/\*\*\*([\s\S]*?)\*\*\*/g, '<strong class="pl-hi">$1</strong>')
      .replace(/\*\*([\s\S]*?)\*\*/g, '<strong>$1</strong>');
  }

  function parseSearchQuery(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
      return { raw: '', qNorm: '', phrases: [], restNorm: '', tokens: [], numMatch: null };
    }
    const phrases = [];
    const withoutQuotes = trimmed.replace(/"([^"]+)"/g, (_, ph) => {
      const n = stripAccents(ph.trim());
      if (n) phrases.push(n);
      return ' ';
    });
    const restNorm = stripAccents(withoutQuotes.replace(/\s+/g, ' ').trim());
    const qNorm = stripAccents(trimmed.replace(/"/g, '').replace(/\s+/g, ' ').trim());
    const tokens = restNorm ? restNorm.split(/\s+/).filter(Boolean) : [];
    const numMatch = !phrases.length ? qNorm.match(/^(?:dieu\s*)?(\d+[a-z]?)$/i) : null;
    return { raw: trimmed, qNorm, phrases, restNorm, tokens, numMatch };
  }

  function highlightQueryHtml(text) {
    const safe = escapeHtml(text);
    const q = state.query.trim().replace(/"/g, '').trim();
    if (!q || q.length < 2 || /^\d+[a-z]?$/i.test(q)) return safe;
    try {
      const re = new RegExp(`(${escapeRegExp(escapeHtml(q))})`, 'gi');
      if (re.test(safe)) {
        return safe.replace(re, '<mark class="search-hl">$1</mark>');
      }
      const toks = q.split(/\s+/).filter((t) => t.length >= 2).slice(0, 5);
      if (toks.length >= 2) {
        const tre = new RegExp(`(${toks.map((t) => escapeRegExp(escapeHtml(t))).join('|')})`, 'gi');
        return safe.replace(tre, '<mark class="search-hl">$1</mark>');
      }
      return safe;
    } catch (e) {
      return safe;
    }
  }

  function buildSearchSnippetHtml(item, parsed) {
    if (!parsed || !parsed.qNorm || parsed.numMatch) return '';
    const paras = item.status === 'abolished' ? (item.oldBody || []) : (item.body || []);
    if (!paras.length) return '';
    const needles = parsed.phrases.length ? parsed.phrases : (parsed.restNorm ? [parsed.restNorm, ...parsed.tokens.filter((t) => t.length >= 2)] : []);
    if (!needles.length) return '';
    const titleNorm = stripAccents(item.title || '');
    // Skip snippet if primary phrase already appears directly in title
    if (titleNorm.includes(needles[0])) return '';
    for (let i = 0; i < paras.length; i++) {
      const p = String(paras[i] || '');
      const pNorm = stripAccents(p);
      let hitPos = -1;
      for (let j = 0; j < needles.length; j++) {
        const idx = pNorm.indexOf(needles[j]);
        if (idx >= 0) {
          hitPos = idx;
          break;
        }
      }
      if (hitPos >= 0) {
        const start = Math.max(0, hitPos - 42);
        const end = Math.min(p.length, hitPos + 108);
        const rawSlice = (start > 0 ? '…' : '') + p.slice(start, end).trim() + (end < p.length ? '…' : '');
        return `<div class="article-row-snippet">${highlightQueryHtml(rawSlice)}</div>`;
      }
    }
    return '';
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  function copyText(text, okMsg) {
    if (window.AndroidBridge && typeof window.AndroidBridge.copyText === 'function') {
      window.AndroidBridge.copyText(text);
      showToast(okMsg || 'Đã sao chép vào bộ nhớ tạm');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(okMsg || 'Đã sao chép vào bộ nhớ tạm'),
        () => fallbackCopy(text, okMsg)
      );
    } else {
      fallbackCopy(text, okMsg);
    }
  }

  function fallbackCopy(text, okMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(okMsg || 'Đã sao chép vào bộ nhớ tạm');
    } catch (e) {
      showToast('Không thể sao chép tự động');
    }
    document.body.removeChild(ta);
  }

  function getDataset(code) {
    if (code === 'blhs') return window.LUAT_DATA_BLHS || [];
    if (code === 'bltths') return window.LUAT_DATA_BLTTHS || [];
    if (code === 'cqdt') return window.LUAT_DATA_CQDT || [];
    if (code === 'xlvphc') return window.LUAT_DATA_XLVPHC || [];
    if (code === 'docs') return window.LUAT_DATA_DOCS || [];
    if (code === 'anle') return hydrateAnLeList();
    return [];
  }

  async function ensureCodeLoaded(code) {
    if (code === 'bltths' && !window.LUAT_DATA_BLTTHS) {
      showToast('Đang tải dữ liệu BLTTHS 2026...');
      await loadScriptOnce('./data/bltths.js');
    } else if (code === 'cqdt' && !window.LUAT_DATA_CQDT) {
      showToast('Đang tải dữ liệu Luật Tổ chức CQĐT 2026...');
      await loadScriptOnce('./data/cqdt.js');
    } else if (code === 'xlvphc' && !window.LUAT_DATA_XLVPHC) {
      showToast('Đang tải dữ liệu đối chiếu Luật XLVPHC 2026...');
      await loadScriptOnce('./data/xlvphc.js');
    } else if (code === 'anle' && !window.LUAT_DATA_ANLE) {
      showToast('Đang tải 90 Án lệ TANDTC...');
      await loadScriptOnce('./data/anle.js');
      hydrateAnLeList();
      clearExtraSearchCache();
      rebuildGuidingIndex();
    }
  }

  async function ensureAllCodesLoaded() {
    await Promise.all([
      ensureCodeLoaded('bltths'),
      ensureCodeLoaded('cqdt'),
      ensureCodeLoaded('xlvphc'),
      ensureCodeLoaded('anle')
    ]);
  }

  function getExtraSearch(item, code) {
    if (item._extraSearch !== undefined) return item._extraSearch;
    const parts = [];
    if (item.code) parts.push(item.code);
    if (item.officialCode) parts.push(item.officialCode);
    if (item.field) parts.push(item.field);
    if (item.decisionRef) parts.push(item.decisionRef);
    if (item.decisionText) parts.push(item.decisionText);
    if (item.caseSource) parts.push(item.caseSource);
    if (item.keywords) parts.push(item.keywords);
    if (item.docTypeLabel) parts.push(item.docTypeLabel);
    if (item.issuingBody) parts.push(item.issuingBody);
    if (item.subtitle) parts.push(item.subtitle);
    if (item.effectiveNote) parts.push(item.effectiveNote);
    if (Array.isArray(item.notes)) parts.push(item.notes.join(' '));
    if (!item.bodySearch && Array.isArray(item.body)) parts.push(item.body.join(' '));
    if (Array.isArray(item.plRefs)) {
      item.plRefs.forEach((p) => parts.push((p.ref || '') + ' ' + (p.content || '').replace(/[*~]/g, '')));
    }
    if (Array.isArray(item.linkedArticles)) {
      item.linkedArticles.forEach((l) => parts.push((l.label || '') + ' ' + (l.num || '')));
    }
    if (Array.isArray(item.guidingLinks)) {
      item.guidingLinks.forEach((g) => parts.push((g.sourceRef || '') + ' ' + (g.summary || '')));
    }
    if (Array.isArray(item.tableRows)) {
      item.tableRows.forEach((r) => parts.push((r.ref || '') + ' ' + (r.content || '').replace(/[*~]/g, '')));
    }
    if (code && !isDocLikeCode(code)) {
      const gEntries = getArticleGuidingEntries(code, item.id);
      gEntries.forEach((ge) => parts.push(ge.doc.code + ' ' + ge.link.sourceRef + ' ' + ge.link.summary));
    }
    item._extraSearch = stripAccents(parts.join(' '));
    return item._extraSearch;
  }

  function matchesQueryItem(item, code, parsed, proxRe) {
    if (!parsed || !parsed.qNorm) return true;
    const { qNorm, phrases, restNorm, tokens, numMatch } = parsed;
    if (numMatch) {
      const target = numMatch[1].toLowerCase();
      if (item.num != null && String(item.num).toLowerCase() === target) return true;
      if (item.oldNum && String(item.oldNum).toLowerCase() === target) return true;
      if (Array.isArray(item.relatedOld) && item.relatedOld.some((r) => String(r).toLowerCase() === target)) return true;
      if (item.code && stripAccents(item.code).includes(target)) return true;
    }
    const sk = item.searchKey || '';
    const bs = item.bodySearch || '';
    const ex = getExtraSearch(item, code);
    const blob = `${sk} ${bs} ${ex}`;

    // All exact quoted phrases must appear verbatim
    if (phrases.length) {
      for (let i = 0; i < phrases.length; i++) {
        if (!blob.includes(phrases[i])) return false;
      }
      if (!restNorm) return true;
    }

    const term = restNorm || qNorm;
    if (sk.includes(term) || bs.includes(term) || ex.includes(term)) return true;
    if (proxRe && proxRe.test(blob)) return true;
    // Multi-word AND match when all meaningful tokens appear inside the article
    const sigTokens = tokens.filter((t) => t.length >= 2);
    if (sigTokens.length >= 2 && sigTokens.length <= 7 && sigTokens.every((t) => blob.includes(t))) {
      return true;
    }
    return false;
  }

  function scoreSearchItem(item, code, parsed) {
    if (!parsed || !parsed.qNorm) return 0;
    let score = 0;
    const { qNorm, phrases, restNorm, tokens, numMatch } = parsed;
    if (numMatch) {
      const target = numMatch[1].toLowerCase();
      if (String(item.num || '').toLowerCase() === target) score += 1200;
      else if (String(item.oldNum || '').toLowerCase() === target) score += 900;
      else if (Array.isArray(item.relatedOld) && item.relatedOld.some((r) => String(r).toLowerCase() === target)) score += 600;
    }
    const titleNorm = stripAccents(item.title || '');
    const sk = item.searchKey || '';
    const bs = item.bodySearch || getExtraSearch(item, code);
    const primary = phrases[0] || restNorm || qNorm;
    if (primary) {
      if (titleNorm.includes(primary)) score += 500;
      else if (sk.includes(primary)) score += 380;
      if (bs.includes(primary)) {
        score += 200;
        let idx = 0;
        let hits = 0;
        while (hits < 8 && (idx = bs.indexOf(primary, idx)) !== -1) {
          hits++;
          idx += primary.length;
        }
        score += hits * 10;
      }
    }
    if (tokens.length >= 2 && tokens.every((t) => titleNorm.includes(t))) {
      score += 300;
    }
    if (score === 0 && getExtraSearch(item, code).includes(primary)) {
      score += 90;
    }
    if (item.status === 'abolished') score -= 40;
    return score;
  }

  function passesCodeFilter(item, code, ignoreChapter) {
    if (state.bookmarksOnly) {
      return state.bookmarks.has(`${code}:${item.id}`);
    }
    if (code === 'docs') {
      if (state.filter === 'added' && item.lawEra === 'current_2015') return false;
      if (state.filter === 'major' && item.lawEra !== 'current_2015') return false;
      if (state.filter === 'abolished' && item.category !== 'phu_luc_1' && item.category !== 'phu_luc_2') return false;
    } else if (code === 'anle') {
      const grp = getAnLeFieldGroup(item);
      if (state.filter === 'added' && grp !== 'criminal') return false;
      if (state.filter === 'major' && grp !== 'civil') return false;
      if (state.filter === 'abolished' && grp !== 'other') return false;
    } else if (code === 'cqdt') {
      if (state.filter === 'added' && item.group !== 'p1') return false;
      if (state.filter === 'major' && item.group !== 'p2') return false;
      if (state.filter === 'abolished' && item.group !== 'p3') return false;
    } else {
      if (state.filter === 'added' && item.status !== 'added') return false;
      if (state.filter === 'major' && item.status !== 'major') return false;
      if (state.filter === 'abolished' && item.status !== 'abolished') return false;
      if (state.immediateOnly && !item.immediate) return false;
    }
    if (!ignoreChapter && code !== 'docs' && state.selectedChapter) {
      if (code === 'anle') {
        if (item.field !== state.selectedChapter) return false;
      } else if (state.selectedChapter === '__ABOLISHED__') {
        if (item.status !== 'abolished') return false;
      } else if (item.chapter !== state.selectedChapter) {
        return false;
      }
    }
    return true;
  }

  function buildProxRegex(qNorm, numMatch) {
    if (!qNorm || numMatch) return null;
    const tokens = qNorm.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2 && tokens.length <= 8) {
      try {
        return new RegExp('\\b' + tokens.map(escapeRegExp).join('(?:\\W+\\w+){0,3}\\W+') + '\\b');
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  function filterDatasetForCode(code, parsed, ignoreChapter) {
    const data = getDataset(code);
    const basePool = data.filter((item) => passesCodeFilter(item, code, ignoreChapter));
    if (!parsed || !parsed.qNorm) return basePool;

    const proxRe = buildProxRegex(parsed.restNorm || parsed.qNorm, parsed.numMatch);
    let items = basePool.filter((item) => matchesQueryItem(item, code, parsed, proxRe));

    if (items.length > 1) {
      items = items
        .map((it, idx) => ({ it, idx, sc: scoreSearchItem(it, code, parsed) }))
        .sort((a, b) => (b.sc !== a.sc ? b.sc - a.sc : a.idx - b.idx))
        .map((x) => x.it);
    }
    return items;
  }

  function getFilteredItems(ignoreChapter) {
    const parsed = parseSearchQuery(state.query);

    if (state.lawGuidingOnly && !isDocLikeCode(state.code)) {
      const gDocs = guidingIndex.byCode[state.code] || [];
      if (!parsed.qNorm) return gDocs;
      const proxRe = buildProxRegex(parsed.restNorm || parsed.qNorm, parsed.numMatch);
      return gDocs.filter((d) => matchesQueryItem(d, d.docType === 'an_le' ? 'anle' : 'docs', parsed, proxRe));
    }

    return filterDatasetForCode(state.code, parsed, ignoreChapter);
  }

  function getGlobalFilteredGroups() {
    const parsed = parseSearchQuery(state.query);
    const proxRe = buildProxRegex(parsed.restNorm || parsed.qNorm, parsed.numMatch);
    const codes = ['blhs', 'bltths', 'cqdt', 'xlvphc', 'docs', 'anle'];
    const groups = [];
    codes.forEach((c) => {
      const data = getDataset(c);
      let pool = state.bookmarksOnly
        ? data.filter((it) => state.bookmarks.has(`${c}:${it.id}`))
        : data;
      if (parsed.qNorm) {
        let matched = pool.filter((it) => matchesQueryItem(it, c, parsed, proxRe));
        if (matched.length > 1) {
          matched = matched
            .map((it, idx) => ({ it, idx, sc: scoreSearchItem(it, c, parsed) }))
            .sort((a, b) => (b.sc !== a.sc ? b.sc - a.sc : a.idx - b.idx))
            .map((x) => x.it);
        }
        pool = matched;
      }
      if (pool.length) {
        groups.push({ code: c, items: parsed.qNorm ? pool.slice(0, 60) : pool, total: pool.length });
      }
    });
    return groups;
  }

  function renderFilterButtons() {
    const data = getDataset(state.code);
    const filterGrid = document.getElementById('filterGrid');
    filterGrid.hidden = state.globalSearch || state.lawGuidingOnly;
    const btns = filterGrid.querySelectorAll('.filter-card');

    if (state.code === 'docs') {
      const counts = {
        all: data.length,
        added: data.filter((x) => x.lawEra !== 'current_2015').length,
        major: data.filter((x) => x.lawEra === 'current_2015').length,
        abolished: data.filter((x) => x.category === 'phu_luc_1' || x.category === 'phu_luc_2').length
      };
      const labels = {
        all: 'Tất cả văn bản',
        added: 'Thi hành Luật mới 2026',
        major: 'Luật hiện hành 2015/2025',
        abolished: 'Phụ lục CV 732 (I & II)'
      };
      btns.forEach((btn) => {
        const f = btn.dataset.filter;
        btn.classList.toggle('is-active', state.filter === f);
        btn.innerHTML = `<span>${labels[f]}</span><span class="filter-count">${counts[f]}</span>`;
      });
    } else if (state.code === 'anle') {
      const counts = {
        all: data.length,
        added: data.filter((x) => getAnLeFieldGroup(x) === 'criminal').length,
        major: data.filter((x) => getAnLeFieldGroup(x) === 'civil').length,
        abolished: data.filter((x) => getAnLeFieldGroup(x) === 'other').length
      };
      const labels = {
        all: 'Tất cả Án lệ',
        added: 'Hình sự & Tố tụng hình sự',
        major: 'Dân sự · Đất đai · Thừa kế · HN&GĐ',
        abolished: 'Kinh doanh - TM · Hành chính · LĐ'
      };
      btns.forEach((btn) => {
        const f = btn.dataset.filter;
        btn.classList.toggle('is-active', state.filter === f);
        btn.innerHTML = `<span>${labels[f]}</span><span class="filter-count">${counts[f]}</span>`;
      });
    } else if (state.code === 'cqdt') {
      const counts = {
        all: data.length,
        added: data.filter((x) => x.group === 'p1').length,
        major: data.filter((x) => x.group === 'p2').length,
        abolished: data.filter((x) => x.group === 'p3').length
      };
      const labels = {
        all: 'Tất cả điều luật',
        added: 'Hệ thống & Thẩm quyền CQĐT (Ch. I–III)',
        major: 'Cơ quan được giao ĐT & Phối hợp (Ch. IV–V)',
        abolished: 'Điều tra viên & Thi hành (Ch. VI–VIII)'
      };
      btns.forEach((btn) => {
        const f = btn.dataset.filter;
        btn.classList.toggle('is-active', state.filter === f);
        btn.innerHTML = `<span>${labels[f]}</span><span class="filter-count">${counts[f]}</span>`;
      });
    } else {
      const counts = {
        all: data.length,
        added: data.filter((x) => x.status === 'added').length,
        major: data.filter((x) => x.status === 'major').length,
        abolished: data.filter((x) => x.status === 'abolished').length
      };
      const labels = {
        all: 'Tất cả',
        added: 'Điều luật mới được bổ sung',
        major: 'Điều có sửa đổi trọng tâm',
        abolished: 'Điều đã bị bãi bỏ'
      };
      btns.forEach((btn) => {
        const f = btn.dataset.filter;
        btn.classList.toggle('is-active', state.filter === f);
        btn.innerHTML = `<span>${labels[f]}</span><span class="filter-count">${counts[f]}</span>`;
      });
    }
  }

  function renderSuggestions() {
    const meta = CODE_META[state.code];
    const box = document.getElementById('suggestionChips');
    box.innerHTML = meta.suggestions
      .map((s) => `<button type="button" class="suggestion-chip" data-suggest="${escapeHtml(s)}">${escapeHtml(s)}</button>`)
      .join('');
  }

  function statusBadgeHtml(item, codeOverride) {
    const c = codeOverride || state.code;
    const out = [];
    if (item.status === 'major') out.push('<span class="badge badge-major">Sửa đổi trọng tâm</span>');
    else if (item.status === 'added') out.push('<span class="badge badge-added">Mới bổ sung</span>');
    else if (item.status === 'abolished') out.push('<span class="badge badge-abolished">Đã bãi bỏ</span>');
    if (item.immediate) {
      out.push(
        c === 'xlvphc'
          ? '<span class="badge badge-immediate">Áp dụng từ ngày công bố</span>'
          : '<span class="badge badge-immediate">Áp dụng từ 03/12/2026</span>'
      );
    } else if (c !== 'xlvphc' && item.effectiveNote && /01\/01\/2028/.test(item.effectiveNote)) {
      out.push('<span class="badge badge-minor">Hiệu lực 01/01/2028</span>');
    }
    const gList = getArticleGuidingEntries(c, item.id);
    if (gList.length) {
      out.push(`<span class="badge badge-guiding">📎 ${gList.length} hướng dẫn</span>`);
    }
    if (state.bookmarks.has(`${c}:${item.id}`)) {
      out.push('<span class="badge badge-immediate">★ Đã lưu</span>');
    }
    return out.join('');
  }

  function getDocEditionForCode(doc, code) {
    if (doc && doc.targetLawEditions && doc.targetLawEditions[code]) {
      return doc.targetLawEditions[code];
    }
    if (doc && doc.lawEra === 'current_2015') {
      return code === 'xlvphc' ? '2012_2025' : '2015';
    }
    return '2026';
  }

  function getDocCodeEditionLabel(doc, code) {
    const ed = getDocEditionForCode(doc, code);
    if (ed !== '2026') {
      return {
        blhs: 'BLHS 2015',
        bltths: 'BLTTHS 2015',
        cqdt: 'Luật CQĐT 2015',
        xlvphc: 'Luật XLVPHC 2012/2025'
      }[code] || `${code.toUpperCase()} (${ed})`;
    }
    return CODE_META[code] ? CODE_META[code].title : code.toUpperCase();
  }

  function renderDocRowHtml(doc, codeContext) {
    const isAnLe = doc.docType === 'an_le';
    const docCode = isAnLe ? 'anle' : 'docs';
    const activeCode = state.selectedCodeOverride || state.code;
    const sel = activeCode === docCode && state.selectedId === doc.id ? ' is-selected' : '';
    const isLegacy = doc.lawEra === 'current_2015';
    const targetPills = (doc.targetCodes || [])
      .map((tc) => {
        const lbl = getDocCodeEditionLabel(doc, tc);
        return (isLegacy && !isAnLe)
          ? `<span class="badge badge-legacy">Theo ${escapeHtml(lbl)}</span>`
          : `<span class="badge badge-guiding">${escapeHtml(lbl)}</span>`;
      })
      .join('');
    const ctxAttr = codeContext ? ` data-item-code="${docCode}"` : '';
    const leftMain = isAnLe ? (doc.code || doc.officialCode) : doc.code;
    const leftSub = isAnLe
      ? (doc.decisionRef ? `QĐ ${doc.decisionRef}` : (doc.issuingBody || ''))
      : (doc.issuingBody || '');
    const primaryBadge = isAnLe
      ? `<span class="badge badge-anle">${escapeHtml(doc.field || 'Án lệ')}</span>`
      : `<span class="badge badge-immediate">${escapeHtml(doc.badge || 'Văn bản hướng dẫn')}</span>`;
    const dateBadge = isAnLe && doc.applyDate
      ? `<span class="badge badge-immediate">Từ ${escapeHtml(doc.applyDate)}</span>`
      : '';
    const snippetHtml = isAnLe && state.query.trim()
      ? buildSearchSnippetHtml(doc, parseSearchQuery(state.query))
      : '';
    return `
      <button type="button" class="article-row${sel}" data-id="${escapeHtml(doc.id)}"${ctxAttr}>
        <div class="article-num-col" style="width: ${isAnLe ? '118px' : '108px'};">
          <span class="article-num${isAnLe ? ' article-num-anle' : ''}">${escapeHtml(leftMain)}</span>
          ${leftSub ? `<span class="article-old-num">${escapeHtml(leftSub)}</span>` : ''}
        </div>
        <div class="article-main-col">
          <div class="article-row-title">${highlightQueryHtml(doc.title)}</div>
          ${snippetHtml}
          <div class="article-row-badges">
            ${primaryBadge}
            ${dateBadge}
            ${targetPills}
          </div>
        </div>
        <span class="article-chevron" aria-hidden="true">›</span>
      </button>
    `;
  }

  function renderList() {
    const meta = CODE_META[state.code];
    const listEl = document.getElementById('articleList');
    const immBtn = document.getElementById('immediateToggleBtn');
    const guideBtn = document.getElementById('lawGuidingToggleBtn');
    const chapRow = document.getElementById('chapterJumpRow');
    const globalBtn = document.getElementById('globalSearchToggle');
    globalBtn.classList.toggle('is-active', state.globalSearch);

    // Global Search / Cross-Code Bookmarks view
    if (state.globalSearch || (state.bookmarksOnly && state.query.trim())) {
      const groups = getGlobalFilteredGroups();
      const totalHits = groups.reduce((acc, g) => acc + g.total, 0);
      document.getElementById('listHeading').textContent = state.bookmarksOnly
        ? 'Điều luật đã đánh dấu sao'
        : 'Kết quả trên toàn hệ thống';
      document.getElementById('listCountPill').textContent = `${totalHits} kết quả`;
      document.getElementById('listSubtitle').textContent = 'BLHS · BLTTHS · Luật CQĐT · Luật XLVPHC · Văn bản · 90 Án lệ';
      immBtn.hidden = true;
      guideBtn.hidden = true;
      chapRow.hidden = true;

      if (!groups.length) {
        listEl.innerHTML = `<div class="empty-list-msg">Không tìm thấy mục nào phù hợp trên toàn bộ hệ thống.</div>`;
        return;
      }

      let html = '';
      groups.forEach((g) => {
        const gMeta = CODE_META[g.code];
        html += `<div class="group-part">
          <div class="group-part-label">${escapeHtml(gMeta.subtitle)}</div>
          <div class="group-part-title">${escapeHtml(gMeta.title)} (${g.total} mục)</div>
        </div>`;
        g.items.forEach((item) => {
          if (isDocLikeCode(g.code)) {
            html += renderDocRowHtml(item, true);
          } else {
            const isSel = (state.selectedCodeOverride || state.code) === g.code && state.selectedId === item.id ? ' is-selected' : '';
            const shortNum = item.status === 'abolished' ? `Điều ${item.num}` : item.label;
            const oldSub =
              item.status !== 'abolished' && item.oldNum && item.oldNum !== item.num
                ? `<span class="article-old-num">Cũ: Đ.${escapeHtml(item.oldNum)}</span>`
                : '';
            const snippetHtml = buildSearchSnippetHtml(item, parseSearchQuery(state.query));
            html += `
              <button type="button" class="article-row${isSel}" data-id="${escapeHtml(item.id)}" data-item-code="${g.code}">
                <div class="article-num-col">
                  <span class="article-num">${escapeHtml(shortNum)}</span>
                  ${oldSub}
                </div>
                <div class="article-main-col">
                  <div class="article-row-title">${highlightQueryHtml(item.title)}</div>
                  ${snippetHtml}
                  <div class="article-row-badges">${statusBadgeHtml(item, g.code)}</div>
                </div>
                <span class="article-chevron" aria-hidden="true">›</span>
              </button>
            `;
          }
        });
      });
      listEl.innerHTML = html;
      return;
    }

    const lawDocs = !isDocLikeCode(state.code) ? guidingIndex.byCode[state.code] || [] : [];
    guideBtn.hidden = isDocLikeCode(state.code);
    if (!isDocLikeCode(state.code)) {
      guideBtn.textContent = `📜 Hướng dẫn (${lawDocs.length})`;
      guideBtn.classList.toggle('is-active', state.lawGuidingOnly);
    }

    immBtn.hidden = isDocLikeCode(state.code) || state.code === 'cqdt' || state.lawGuidingOnly;
    immBtn.textContent = state.code === 'xlvphc' ? '⚡ Từ ngày công bố' : '⚡ Từ 03/12/2026';
    immBtn.title =
      state.code === 'xlvphc'
        ? 'Lọc các điều áp dụng ngay kể từ ngày Luật XLVPHC 40/2026 được công bố'
        : 'Lọc các điều áp dụng ngay từ 03/12/2026';
    immBtn.classList.toggle('is-active', state.immediateOnly);

    const items = getFilteredItems();

    if (state.lawGuidingOnly && !isDocLikeCode(state.code)) {
      document.getElementById('listHeading').textContent = `VB hướng dẫn & Án lệ ${meta.title}`;
      document.getElementById('listCountPill').textContent = `${items.length} mục`;
      document.getElementById('listSubtitle').textContent = `Gắn trực tiếp với ${meta.title}`;
      chapRow.hidden = true;

      if (!items.length) {
        const transHint =
          state.code === 'cqdt'
            ? 'Hiện tại hiệu lực và quy định chuyển tiếp của Luật Tổ chức CQĐT hình sự số 35/2026/QH16 được quy định trực tiếp tại <strong>Điều 53 và Điều 54</strong> của Luật này (hiệu lực từ 01/3/2027).'
            : 'Hiện tại hiệu lực và quy định chuyển tiếp của Luật Xử lý vi phạm hành chính số 40/2026/QH16 được quy định trực tiếp tại <strong>Điều 130 và Điều 131</strong> của Luật này (hiệu lực chung 01/01/2028; khoản 1 Điều 131 áp dụng ngay từ ngày công bố đối với Điều 9, Điều 11).';
        listEl.innerHTML = `
          <div style="padding:18px 16px;">
            <div class="note-card note-card-emerald">
              <h4>Chưa phát sinh Nghị định / Thông tư hướng dẫn riêng mới</h4>
              <p style="margin:0 0 10px;font-size:13.8px;">${transHint}</p>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="tool-chip" id="inlineCheckOtaBtn">🔄 Kiểm tra cập nhật VBQPPL mới</button>
                <button type="button" class="tool-chip" id="inlineExitGuidingBtn">← Quay lại danh sách điều luật</button>
              </div>
            </div>
          </div>
        `;
        return;
      }

      listEl.innerHTML = items.map((doc) => renderDocRowHtml(doc, true)).join('');
      return;
    }

    document.getElementById('listHeading').textContent = meta.listHeading;
    document.getElementById('listCountPill').textContent =
      state.code === 'anle'
        ? `${items.length} án lệ`
        : state.code === 'docs'
          ? `${items.length} văn bản`
          : state.code === 'cqdt'
            ? `${items.length} điều`
            : `${items.length} mục`;
    document.getElementById('listSubtitle').textContent = meta.subtitle;
    chapRow.hidden = state.code === 'docs';

    const parsedQ = parseSearchQuery(state.query);
    const isRelevanceRanked = Boolean(parsedQ.qNorm && !parsedQ.numMatch);

    // Populate chapter / field filter options from all items passing non-chapter filters
    if (state.code === 'anle') {
      const chapPool = getFilteredItems(true);
      const fieldMap = new Map();
      chapPool.forEach((it) => {
        if (it.field) fieldMap.set(it.field, (fieldMap.get(it.field) || 0) + 1);
      });
      const chapSel = document.getElementById('chapterJumpSelect');
      const opts = ['<option value="">Tất cả các Lĩnh vực (' + chapPool.length + ')</option>'];
      fieldMap.forEach((cnt, fld) => {
        opts.push(`<option value="${escapeHtml(fld)}"${state.selectedChapter === fld ? ' selected' : ''}>${escapeHtml(fld)} (${cnt})</option>`);
      });
      chapSel.innerHTML = opts.join('');
      const clrChapBtn = document.getElementById('chapterFilterClearBtn');
      if (clrChapBtn) clrChapBtn.hidden = !state.selectedChapter;
    } else if (state.code !== 'docs') {
      const chapPool = getFilteredItems(true);
      const chapMap = new Map();
      let abCount = 0;
      chapPool.forEach((it) => {
        if (it.status === 'abolished') {
          abCount++;
        } else if (it.chapter) {
          chapMap.set(it.chapter, (chapMap.get(it.chapter) || 0) + 1);
        }
      });
      const chapSel = document.getElementById('chapterJumpSelect');
      const opts = ['<option value="">Tất cả các Chương (' + chapPool.length + ')</option>'];
      chapMap.forEach((cnt, ch) => {
        const [cLabel, ...cRest] = ch.split(' · ');
        const lbl = cRest.length ? `${cLabel} — ${cRest.join(' · ')} (${cnt})` : `${cLabel} (${cnt})`;
        opts.push(`<option value="${escapeHtml(ch)}"${state.selectedChapter === ch ? ' selected' : ''}>${escapeHtml(lbl)}</option>`);
      });
      if (abCount > 0) {
        opts.push(`<option value="__ABOLISHED__"${state.selectedChapter === '__ABOLISHED__' ? ' selected' : ''}>CÁC ĐIỀU ĐÃ BỊ BÃI BỎ (${abCount})</option>`);
      }
      chapSel.innerHTML = opts.join('');
      const clrChapBtn = document.getElementById('chapterFilterClearBtn');
      if (clrChapBtn) clrChapBtn.hidden = !state.selectedChapter;
    }

    if (!items.length) {
      const suggestGlobal =
        state.query.trim() && !state.globalSearch
          ? `<div style="margin-top:10px;"><button type="button" class="tool-chip" id="emptyTryGlobalBtn">🌐 Tìm "${escapeHtml(state.query.trim())}" trên toàn bộ 4 Bộ luật, Văn bản &amp; 90 Án lệ</button></div>`
          : '';
      listEl.innerHTML = `<div class="empty-list-msg">Không tìm thấy mục nào phù hợp với từ khóa hoặc bộ lọc hiện tại.${suggestGlobal}</div>`;
      return;
    }

    if (isDocLikeCode(state.code)) {
      listEl.innerHTML = items.map((doc) => renderDocRowHtml(doc, false)).join('');
      return;
    }

    let html = '';
    if (isRelevanceRanked) {
      html += `<div class="search-rank-bar">Đã sắp xếp ${items.length} kết quả theo mức độ liên quan${parsedQ.phrases.length ? ' (khớp cụm từ chính xác)' : ''}</div>`;
    }
    let lastPart = null;
    let lastChap = null;
    let lastSec = null;
    let enteredAbolished = false;

    items.forEach((item) => {
      if (!isRelevanceRanked) {
        if (item.status === 'abolished') {
          if (!enteredAbolished) {
            enteredAbolished = true;
            html += `<div class="group-part" style="background:#FCE9E8;color:#9B1C1C;border-color:#F5C6C4;">
              <div class="group-part-label">Đối chiếu ${escapeHtml(meta.oldLabel)}</div>
              <div class="group-part-title">${state.code === 'xlvphc' ? 'CÁC ĐIỀU ĐÃ BÃI BỎ / CHUYỂN QUY ĐỊNH' : 'CÁC ĐIỀU LUẬT ĐÃ BỊ BÃI BỎ'}</div>
            </div>`;
          }
        } else {
          if (item.part && item.part !== lastPart) {
            lastPart = item.part;
            const [pLabel, ...pRest] = item.part.split(' · ');
            html += `<div class="group-part">
              <div class="group-part-label">${escapeHtml(pLabel)}</div>
              <div class="group-part-title">${escapeHtml(pRest.join(' · '))}</div>
            </div>`;
            lastChap = null;
            lastSec = null;
          }
          if (item.chapter && item.chapter !== lastChap) {
            lastChap = item.chapter;
            const [cLabel, ...cRest] = item.chapter.split(' · ');
            html += `<div class="group-chapter">
              <div class="group-chapter-label">${escapeHtml(cLabel)}</div>
              <div class="group-chapter-title">${escapeHtml(cRest.join(' · '))}</div>
            </div>`;
            lastSec = null;
          }
          if (item.section && item.section !== lastSec) {
            lastSec = item.section;
            html += `<div class="group-section">${escapeHtml(item.section)}</div>`;
          }
        }
      }

      const activeCode = state.selectedCodeOverride || state.code;
      const sel = activeCode === state.code && state.selectedId === item.id ? ' is-selected' : '';
      const oldSub =
        item.status !== 'abolished' && item.oldNum && item.oldNum !== item.num
          ? `<span class="article-old-num">Cũ: Đ.${escapeHtml(item.oldNum)}</span>`
          : '';
      const shortNum = item.status === 'abolished' ? `Điều ${item.num}` : item.label;
      const snippetHtml = buildSearchSnippetHtml(item, parsedQ);

      html += `
        <button type="button" class="article-row${sel}" data-id="${escapeHtml(item.id)}">
          <div class="article-num-col">
            <span class="article-num">${escapeHtml(shortNum)}</span>
            ${oldSub}
          </div>
          <div class="article-main-col">
            <div class="article-row-title">${highlightQueryHtml(item.title)}</div>
            ${snippetHtml}
            <div class="article-row-badges">${statusBadgeHtml(item, state.code)}</div>
          </div>
          <span class="article-chevron" aria-hidden="true">›</span>
        </button>
      `;
    });

    listEl.innerHTML = html;
  }

  function linkifyLegalCrossRefs(escapedHtml, currentCode) {
    if (!currentCode || isDocLikeCode(currentCode)) return escapedHtml;
    return escapedHtml
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])(Điều\s+(\d+[a-z]?)\s+(?:của\s+)?(?:Bộ\s+luật|Luật)\s+này)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/g,
        (full, sep, phrase, num) => `${sep}<button type="button" class="xref-link" data-xref-code="${currentCode}" data-xref-id="${num}">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])(Nghị\s+quyết\s+(?:số\s+)?54\/2026\/QH16)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/g,
        (full, sep, phrase) => `${sep}<button type="button" class="xref-link" data-xref-code="docs" data-xref-id="nq54">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])(Nghị\s+quyết\s+(?:số\s+)?60\/2026\/QH16)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/g,
        (full, sep, phrase) => `${sep}<button type="button" class="xref-link" data-xref-code="docs" data-xref-id="nq60">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])(Công\s+văn\s+(?:số\s+)?732\/TANDTC-PC)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/g,
        (full, sep, phrase) => `${sep}<button type="button" class="xref-link" data-xref-code="docs" data-xref-id="cv732">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])(Án\s+lệ\s+(?:số\s+)?(\d{1,2})\/(\d{4})\/AL)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/gi,
        (full, sep, phrase, num, yr) => `${sep}<button type="button" class="xref-link" data-xref-code="anle" data-xref-id="al-${String(num).padStart(2, '0')}-${yr}">${phrase}</button>`
      );
  }

  function formatBodyParagraphs(paragraphs, opts = {}) {
    if (!paragraphs || !paragraphs.length) {
      return '<p class="legal-para" style="color:var(--muted);"><em>(Không có nội dung chi tiết)</em></p>';
    }
    const gEntries = (opts.withClauseAnchors && opts.code && opts.articleId)
      ? getArticleGuidingEntries(opts.code, opts.articleId)
      : [];
    const byClauseNum = new Map();
    const generalEntries = [];
    gEntries.forEach((entry) => {
      const nums = Array.isArray(entry.link && entry.link.clauseMatchNums) ? entry.link.clauseMatchNums : [];
      if (nums.length) {
        nums.forEach((cn) => {
          const k = String(cn);
          if (!byClauseNum.has(k)) byClauseNum.set(k, []);
          byClauseNum.get(k).push(entry);
        });
      } else {
        generalEntries.push(entry);
      }
    });

    const clauses = [];
    const parasHtml = paragraphs
      .map((p) => {
        const isPoint = /^[a-zđ]\)/i.test(p);
        const cls = isPoint ? 'legal-para legal-para-point' : 'legal-para';
        const clauseMatch = opts.withClauseAnchors ? p.match(/^(\d+)\.\s/) : null;
        let idAttr = '';
        let inlineGuideHtml = '';
        if (clauseMatch) {
          const cNum = clauseMatch[1];
          const anchorId = `clause_anchor_${cNum}`;
          if (!clauses.some((c) => c.num === cNum)) {
            clauses.push({ num: cNum, id: anchorId });
            idAttr = ` id="${anchorId}" style="scroll-margin-top:68px;"`;
            const cGuides = byClauseNum.get(cNum) || [];
            if (cGuides.length) {
              const docCodes = Array.from(new Set(cGuides.map((g) => g.doc.code)));
              const previewTxt = docCodes.slice(0, 2).join(', ') + (docCodes.length > 2 ? ` (+${docCodes.length - 2})` : '');
              inlineGuideHtml = `<div class="clause-guide-inline"><button type="button" class="clause-guide-pill" data-open-guide-clause="${escapeHtml(cNum)}">📎 Hướng dẫn Khoản ${escapeHtml(cNum)}: ${escapeHtml(previewTxt)} (${cGuides.length}) →</button></div>`;
            }
          }
        }
        let escaped = escapeHtml(p).replace(/^(\d+\.|[a-zđ]\))/i, '<strong>$1</strong>');
        if (opts.code) {
          escaped = linkifyLegalCrossRefs(escaped, opts.code);
        }
        return `<p class="${cls}"${idAttr}>${escaped}</p>${inlineGuideHtml}`;
      })
      .join('');

    let topBars = '';
    if (gEntries.length) {
      const clauseChips = Array.from(byClauseNum.keys())
        .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
        .map((cn) => `<button type="button" class="clause-guide-pill" data-open-guide-clause="${escapeHtml(cn)}">Khoản ${escapeHtml(cn)} (${byClauseNum.get(cn).length})</button>`)
        .join('');
      const genChip = generalEntries.length
        ? `<button type="button" class="clause-guide-pill" data-open-guide-clause="all">Toàn điều (${generalEntries.length})</button>`
        : '';
      topBars += `
        <div class="article-guide-summary-bar" aria-label="Liên kết hướng dẫn áp dụng">
          <span class="article-guide-summary-lbl">📎 ${gEntries.length} hướng dẫn áp dụng:</span>
          <div class="article-guide-summary-chips">
            ${clauseChips}${genChip}
            <button type="button" class="clause-guide-pill clause-guide-pill-all" data-open-guide-clause="">Xem tất cả →</button>
          </div>
        </div>
      `;
    }
    if (opts.withClauseAnchors && clauses.length >= 4) {
      topBars += `
        <div class="clause-jump-bar" aria-label="Chuyển nhanh tới khoản">
          <span style="font-size:12px;color:var(--muted);font-weight:600;">Khoản:</span>
          ${clauses.map((c) => `<button type="button" class="clause-pill" data-clause-target="${c.id}">K.${c.num}</button>`).join('')}
        </div>
      `;
    }
    return topBars + parasHtml;
  }

  function computeWordDiffOps(oldStr, newStr) {
    const tokRe = /(\s+|[^\s]+)/g;
    const a = String(oldStr || '').match(tokRe) || [];
    const b = String(newStr || '').match(tokRe) || [];
    if (a.length * b.length > 90000) {
      return [['-', oldStr], ['+', newStr]];
    }
    const n = a.length;
    const m = b.length;
    const dp = new Array(n + 1);
    for (let i = 0; i <= n; i++) dp[i] = new Int32Array(m + 1);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
    const ops = [];
    const pushOp = (op, txt) => {
      if (!txt) return;
      if (ops.length && ops[ops.length - 1][0] === op) ops[ops.length - 1][1] += txt;
      else ops.push([op, txt]);
    };
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        pushOp('=', a[i]);
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        pushOp('-', a[i]);
        i++;
      } else {
        pushOp('+', b[j]);
        j++;
      }
    }
    while (i < n) pushOp('-', a[i++]);
    while (j < m) pushOp('+', b[j++]);
    return ops;
  }

  function normalizeDiffBlocks(rawDiff) {
    const list = Array.isArray(rawDiff) ? rawDiff : [];
    const cleaned = list.filter((blk) => {
      if ((blk.t === 'del' || blk.t === 'add') && /^Điều\s+\d+[a-z]?\./i.test(String(blk.o || blk.n || '').trim())) {
        return false;
      }
      return true;
    });
    const out = [];
    let i = 0;
    while (i < cleaned.length) {
      if (cleaned[i].t === 'del') {
        const dels = [];
        while (i < cleaned.length && cleaned[i].t === 'del') dels.push(cleaned[i++]);
        const adds = [];
        while (i < cleaned.length && cleaned[i].t === 'add') adds.push(cleaned[i++]);
        if (!adds.length) {
          dels.forEach((d) => out.push(d));
          continue;
        }
        // Pair matching numbered clauses or sequential paragraphs into crisp word-level 'mod' blocks
        const pairCount = Math.min(dels.length, adds.length);
        for (let k = 0; k < pairCount; k++) {
          const ops = computeWordDiffOps(dels[k].o, adds[k].n);
          const sameChars = ops.reduce((s, [op, txt]) => s + (op === '=' ? txt.length : 0), 0);
          const minLen = Math.max(1, Math.min(String(dels[k].o || '').length, String(adds[k].n || '').length));
          if (sameChars / minLen >= 0.22) {
            out.push({ t: 'mod', o: dels[k].o, n: adds[k].n, ops });
          } else {
            out.push(dels[k]);
            out.push(adds[k]);
          }
        }
        for (let k = pairCount; k < dels.length; k++) out.push(dels[k]);
        for (let k = pairCount; k < adds.length; k++) out.push(adds[k]);
      } else {
        out.push(cleaned[i++]);
      }
    }
    return out;
  }

  function renderDiffOps(ops, sideFilter) {
    return (ops || [])
      .map(([op, txt]) => {
        if (sideFilter === 'old' && op === '+') return '';
        if (sideFilter === 'new' && op === '-') return '';
        const safe = escapeHtml(txt);
        if (op === '=') return safe;
        if (op === '-') return `<del class="diff-del">${safe}</del>`;
        if (op === '+') return `<ins class="diff-add">${safe}</ins>`;
        return safe;
      })
      .join('');
  }

  function renderChangesPanel(item, meta, activeCode) {
    if (item.status === 'unchanged') {
      return `
        <div class="note-card note-card-emerald">
          <h4>Giữ nguyên nội dung</h4>
          <p style="margin:0;font-size:14px;">Nội dung Điều này trong ${meta.pill} giữ nguyên như ${meta.oldLabel}${item.oldNum && item.oldNum !== item.num ? ` (chuyển số điều từ Điều ${escapeHtml(item.oldNum)} sang Điều ${escapeHtml(item.num)})` : ''}.</p>
        </div>
        <div class="legal-body">${formatBodyParagraphs(item.body, { code: activeCode })}</div>
      `;
    }

    if (item.status === 'added') {
      return `
        <div class="note-card note-card-emerald">
          <h4>Điều luật bổ sung mới năm 2026</h4>
          <p style="margin:0;font-size:14px;">Điều luật này chưa có trong ${meta.oldLabel} và được bổ sung mới vào ${meta.pill}.</p>
        </div>
        <div class="legal-body">${formatBodyParagraphs(item.body, { code: activeCode })}</div>
      `;
    }

    if (item.status === 'abolished') {
      return `
        <div class="note-card" style="background:#FEF2F2;border-color:#F5C6C4;">
          <h4 style="color:#9B1C1C;">${activeCode === 'xlvphc' ? 'Điều luật đã bãi bỏ / chuyển quy định' : 'Điều luật đã bị bãi bỏ'}</h4>
          <p style="margin:0;font-size:14px;">Quy định tại Điều ${escapeHtml(item.num)} ${meta.oldLabel} đã được bãi bỏ hoặc không còn quy định riêng trong ${meta.pill}.</p>
        </div>
        <div class="sbs-col">
          <h4>Nội dung gốc trong ${meta.oldLabel}</h4>
          <div class="legal-body">${formatBodyParagraphs(item.oldBody)}</div>
        </div>
      `;
    }

    const diffList = normalizeDiffBlocks(item.diff);
    const stats = { mod: 0, add: 0, del: 0, eq: 0 };
    diffList.forEach((b) => {
      if (stats[b.t] !== undefined) stats[b.t]++;
    });
    const totalChanged = stats.mod + stats.add + stats.del;

    const oldShort = activeCode === 'xlvphc' ? '63/VBHN' : '2015';
    const statPills = [
      stats.mod ? `<span class="diff-stat-pill diff-stat-mod">~ ${stats.mod} đoạn sửa</span>` : '',
      stats.add ? `<span class="diff-stat-pill diff-stat-add">+ ${stats.add} đoạn thêm</span>` : '',
      stats.del ? `<span class="diff-stat-pill diff-stat-del">− ${stats.del} đoạn bỏ</span>` : '',
      stats.eq ? `<span class="diff-stat-pill diff-stat-eq">${stats.eq} đoạn giữ nguyên</span>` : ''
    ].filter(Boolean).join('');

    const toolbar = `
      <div class="diff-toolbar">
        <div class="diff-mode-pills">
          <button type="button" class="diff-mode-btn${state.diffMode === 'inline' ? ' is-active' : ''}" data-diff-mode="inline">Xem gộp (Tô màu)</button>
          <button type="button" class="diff-mode-btn${state.diffMode === 'side' ? ' is-active' : ''}" data-diff-mode="side">Song song ${oldShort} | 2026</button>
        </div>
        <div class="diff-extra-actions">
          ${stats.eq && totalChanged ? `<button type="button" class="doc-toolbar-btn${state.diffOnlyChanged ? ' is-active' : ''}" data-diff-only="1">${state.diffOnlyChanged ? '👁 Hiện cả đoạn giữ nguyên' : `🔍 Chỉ xem điểm sửa (${totalChanged})`}</button>` : ''}
          ${totalChanged > 1 ? `<button type="button" class="doc-toolbar-btn" data-diff-next="1">Điểm sửa tiếp ›</button>` : ''}
        </div>
      </div>
      <div class="diff-summary-bar">
        <div class="diff-stats-row">${statPills}</div>
        <div class="diff-legend">
          <span><del class="diff-del">Bỏ (${oldShort})</del></span>
          <span><ins class="diff-add">Thêm/Sửa (2026)</ins></span>
        </div>
      </div>
    `;

    if (state.diffMode === 'side') {
      if (diffList.length) {
        const rowsHtml = diffList
          .filter((blk) => !state.diffOnlyChanged || blk.t !== 'eq')
          .map((blk) => {
            if (blk.t === 'eq') {
              return `<div class="sbs-diff-row sbs-row-eq">
                <div class="sbs-cell sbs-cell-old">${escapeHtml(blk.o)}</div>
                <div class="sbs-cell sbs-cell-new">${escapeHtml(blk.o)}</div>
              </div>`;
            }
            if (blk.t === 'del') {
              return `<div class="sbs-diff-row sbs-row-del diff-changed-anchor">
                <div class="sbs-cell sbs-cell-old sbs-cell-del">− <del class="diff-del">${escapeHtml(blk.o)}</del></div>
                <div class="sbs-cell sbs-cell-new sbs-cell-empty"><em>(Đã bỏ trong ${meta.pill})</em></div>
              </div>`;
            }
            if (blk.t === 'add') {
              return `<div class="sbs-diff-row sbs-row-add diff-changed-anchor">
                <div class="sbs-cell sbs-cell-old sbs-cell-empty"><em>(Chưa có trong ${meta.oldLabel})</em></div>
                <div class="sbs-cell sbs-cell-new sbs-cell-add">+ <ins class="diff-add">${escapeHtml(blk.n)}</ins></div>
              </div>`;
            }
            if (blk.t === 'mod') {
              return `<div class="sbs-diff-row sbs-row-mod diff-changed-anchor">
                <div class="sbs-cell sbs-cell-old">${renderDiffOps(blk.ops, 'old')}</div>
                <div class="sbs-cell sbs-cell-new">${renderDiffOps(blk.ops, 'new')}</div>
              </div>`;
            }
            return '';
          })
          .join('');

        return (
          toolbar +
          `<div class="sbs-aligned-wrap">
            <div class="sbs-aligned-header">
              <div class="sbs-head-old">${meta.oldLabel} — Điều ${escapeHtml(item.oldNum)}. ${escapeHtml(item.oldTitle)}</div>
              <div class="sbs-head-new">${meta.pill} — ${escapeHtml(item.label)}. ${escapeHtml(item.title)}</div>
            </div>
            ${rowsHtml}
          </div>`
        );
      }

      const oldBody = item.oldBody || item.body;
      return (
        toolbar +
        `<div class="side-by-side-grid">
          <div class="sbs-col">
            <h4>${meta.oldLabel} — Điều ${escapeHtml(item.oldNum)}. ${escapeHtml(item.oldTitle)}</h4>
            <div class="legal-body">${formatBodyParagraphs(oldBody)}</div>
          </div>
          <div class="sbs-col sbs-col-new">
            <h4>${meta.pill} — ${escapeHtml(item.label)}. ${escapeHtml(item.title)}</h4>
            <div class="legal-body">${formatBodyParagraphs(item.body, { code: activeCode })}</div>
          </div>
        </div>`
      );
    }

    let skippedEq = 0;
    const outBlocks = [];
    diffList.forEach((blk) => {
      if (state.diffOnlyChanged && blk.t === 'eq') {
        skippedEq++;
        return;
      }
      if (skippedEq > 0) {
        outBlocks.push(`<div class="diff-collapsed-gap">… Ẩn ${skippedEq} đoạn giữ nguyên nội dung …</div>`);
        skippedEq = 0;
      }
      if (blk.t === 'eq') outBlocks.push(`<div class="diff-block diff-block-eq">${escapeHtml(blk.o)}</div>`);
      else if (blk.t === 'del') outBlocks.push(`<div class="diff-block diff-block-del diff-changed-anchor">− ${escapeHtml(blk.o)}</div>`);
      else if (blk.t === 'add') outBlocks.push(`<div class="diff-block diff-block-add diff-changed-anchor">+ ${escapeHtml(blk.n)}</div>`);
      else if (blk.t === 'mod') outBlocks.push(`<div class="diff-block diff-block-mod diff-changed-anchor">${renderDiffOps(blk.ops)}</div>`);
    });
    if (skippedEq > 0) {
      outBlocks.push(`<div class="diff-collapsed-gap">… Ẩn ${skippedEq} đoạn giữ nguyên nội dung …</div>`);
    }

    return toolbar + outBlocks.join('');
  }

  function formatGuidingExcerptHtml(excerptText, doc) {
    const lines = String(excerptText || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!lines.length) return '';
    return `<div class="pl-quote-box guide-excerpt-box">${lines.map((ln) => formatStructuredDocPara(ln, '', doc)).join('')}</div>`;
  }

  function renderGuidingPanel(item, meta, activeCode) {
    const entries = getArticleGuidingEntries(activeCode, item.id);
    let html = '';

    const renderEntryCard = ({ doc, link }) => {
      const isAnLe = doc.docType === 'an_le';
      const jumpCode = isAnLe ? 'anle' : 'docs';
      const isLegacy = doc.lawEra === 'current_2015' || (link.citedEdition && link.citedEdition !== '2026');
      const citedVerLabel = link.citedEdition === '1999' ? 'BLHS 1999' : getDocCodeEditionLabel(doc, activeCode);
      const eraBadge = isAnLe
        ? `<span class="badge badge-anle" style="margin-left:4px;">Án lệ${link.citedArticleNum ? ` (${escapeHtml(citedVerLabel)} Đ.${escapeHtml(link.citedArticleNum)} → Đ.${escapeHtml(String(item.num || item.id).replace(/^old_/, ''))})` : ''}</span>`
        : isLegacy
          ? `<span class="badge badge-legacy" style="margin-left:4px;">Theo ${escapeHtml(citedVerLabel)}${link.citedArticleNum ? ` (Đ.${escapeHtml(link.citedArticleNum)} → Đ.${escapeHtml(String(item.num || item.id).replace(/^old_/, ''))})` : ''}</span>`
          : `<span class="badge badge-guiding" style="margin-left:4px;">Thi hành ${escapeHtml(meta.pill)}</span>`;
      const clauseLabel = link.clause2026 && link.clause2026 !== 'Toàn điều'
        ? link.clause2026
        : (link.citedClause && link.citedClause !== 'Toàn điều' ? link.citedClause : '');
      const clauseBadge = clauseLabel
        ? `<span class="badge badge-clause-target" style="margin-left:4px;">Áp dụng: ${escapeHtml(clauseLabel)}</span>`
        : `<span class="badge badge-minor" style="margin-left:4px;">Toàn điều</span>`;
      const clauseNumsAttr = Array.isArray(link.clauseMatchNums) && link.clauseMatchNums.length
        ? link.clauseMatchNums.join(',')
        : 'all';
      const anchorAttr = link.sectionAnchor && link.sectionAnchor !== 'Toàn văn'
        ? ` data-jump-doc-anchor="${escapeHtml(link.sectionAnchor)}"`
        : '';
      const jumpLabel = link.sectionAnchor && link.sectionAnchor !== 'Toàn văn'
        ? `Mở ${link.sectionAnchor} →`
        : 'Mở toàn văn →';
      const hasClauseShift = Boolean(link.citedClause && link.clause2026 && link.citedClause !== link.clause2026);
      const shiftBar = hasClauseShift
        ? `<div class="guide-clause-shift">⚖️ <strong>Đối chiếu khoản/điểm:</strong> ${escapeHtml(citedVerLabel)}: <em>${escapeHtml(link.citedClause)} Đ.${escapeHtml(link.citedArticleNum || '')}</em> → ${escapeHtml(meta.pill)}: <strong>${escapeHtml(link.clause2026)} Đ.${escapeHtml(String(item.num || item.id).replace(/^old_/, ''))}</strong></div>`
        : '';
      const correctionBar = doc.id === 'cv-89-tandtc-pc' && link.sectionAnchor === 'Mục I.13'
        ? `<div class="guide-correction-note">📌 <strong>Lưu ý đính chính:</strong> Ví dụ tại Mục I.13 CV 89/TANDTC-PC đã được đính chính bỏ cụm từ "xóc đĩa" bởi <button type="button" class="xref-link" data-xref-code="docs" data-xref-id="cv-136-tandtc-pc">Công văn số 136/TANDTC-PC</button>.</div>`
        : '';

      return `
        <div class="note-card guide-entry-card${isLegacy && !isAnLe ? ' note-card-legacy' : ''}" data-guide-clauses="${escapeHtml(clauseNumsAttr)}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
              <span class="code-pill-green">${escapeHtml(doc.officialCode || doc.code)}</span>
              ${eraBadge}
              ${clauseBadge}
            </div>
            <button type="button" class="jump-art-btn" data-jump-code="${jumpCode}" data-jump-id="${escapeHtml(doc.id)}"${anchorAttr}>${escapeHtml(jumpLabel)}</button>
          </div>
          <h4 style="margin-top:4px;">${escapeHtml(link.sourceRef)}</h4>
          ${shiftBar}
          ${correctionBar}
          <p class="guide-summary-lead">${escapeHtml(link.summary)}</p>
          ${link.excerpt ? formatGuidingExcerptHtml(link.excerpt, doc) : ''}
        </div>
      `;
    };

    if (entries.length) {
      const clauseSet = new Set();
      let hasGeneral = false;
      entries.forEach(({ link }) => {
        const nums = Array.isArray(link && link.clauseMatchNums) ? link.clauseMatchNums : [];
        if (nums.length) nums.forEach((n) => clauseSet.add(String(n)));
        else hasGeneral = true;
      });
      if (entries.length >= 2 && clauseSet.size > 0) {
        const sortedClauses = Array.from(clauseSet).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
        html += `
          <div class="guide-clause-filter-bar" id="guideClauseFilterBar" aria-label="Lọc hướng dẫn theo khoản">
            <span class="guide-filter-lbl">Lọc theo khoản:</span>
            <button type="button" class="guide-filter-chip is-active" data-filter-guide-clause="">Tất cả (${entries.length})</button>
            ${sortedClauses.map((cn) => {
              const cnt = entries.filter(({ link }) => Array.isArray(link.clauseMatchNums) && link.clauseMatchNums.includes(cn)).length;
              return `<button type="button" class="guide-filter-chip" data-filter-guide-clause="${escapeHtml(cn)}">Khoản ${escapeHtml(cn)} (${cnt})</button>`;
            }).join('')}
            ${hasGeneral ? `<button type="button" class="guide-filter-chip" data-filter-guide-clause="all">Toàn điều (${entries.filter(({ link }) => !Array.isArray(link.clauseMatchNums) || !link.clauseMatchNums.length).length})</button>` : ''}
          </div>
        `;
      }

      const anLeEntries = entries.filter(({ doc }) => doc.docType === 'an_le');
      const docEntries = entries.filter(({ doc }) => doc.docType !== 'an_le');
      const direct2026 = docEntries.filter(({ doc, link }) => doc.lawEra !== 'current_2015' && (!link.citedEdition || link.citedEdition === '2026'));
      const legacyMapped = docEntries.filter(({ doc, link }) => doc.lawEra === 'current_2015' || (link.citedEdition && link.citedEdition !== '2026'));

      if (anLeEntries.length) {
        html += `
          <div class="note-card guide-group-banner" style="border-left:4px solid #9F1239;">
            <h4>⚖️ Án lệ Tòa án nhân dân tối cao (${anLeEntries.length} án lệ)</h4>
            <p style="margin:0;font-size:13.6px;">Án lệ do Hội đồng Thẩm phán TANDTC thông qua, Chánh án TANDTC công bố; đã đối chiếu quy đổi từ điều khoản BLHS/BLTTHS trước đây sang <strong>${escapeHtml(item.label || `Điều ${item.num}`)} ${escapeHtml(meta.pill)}</strong>.</p>
          </div>
        `;
        html += anLeEntries.map(renderEntryCard).join('');
      }

      if (direct2026.length) {
        html += `
          <div class="note-card note-card-emerald guide-group-banner">
            <h4>📎 Văn bản triển khai trực tiếp ${escapeHtml(meta.pill)} (${direct2026.length} mục)</h4>
            <p style="margin:0;font-size:13.8px;">Các Nghị quyết của Quốc hội, Công văn hướng dẫn và VBQPPL ban hành trực tiếp cho <strong>${escapeHtml(item.label || `Điều ${item.num}`)} ${escapeHtml(meta.pill)}</strong>.</p>
          </div>
        `;
        html += direct2026.map(renderEntryCard).join('');
      }

      if (legacyMapped.length) {
        html += `
          <div class="note-card note-card-urgent guide-group-banner">
            <h4>⚖️ Văn bản hướng dẫn ${escapeHtml(meta.oldLabel)} — Quy đổi đối chiếu (${legacyMapped.length} mục)</h4>
            <p style="margin:0;font-size:13.6px;">Các văn bản dưới đây ban hành căn cứ <strong>${escapeHtml(meta.oldLabel)}</strong> (hiện hành trước 01/3/2027), đã được hệ thống quy đổi tự động từ <strong>${item.oldNum ? `Điều ${escapeHtml(item.oldNum)} ${escapeHtml(meta.oldLabel)}` : 'số điều cũ'}</strong> sang điều tương ứng này để phục vụ đối chiếu chuyển tiếp và tham khảo áp dụng pháp luật.</p>
          </div>
        `;
        html += legacyMapped.map(renderEntryCard).join('');
      }
    } else {
      const codeDocs = guidingIndex.byCode[activeCode] || [];
      html += `
        <div class="note-card">
          <h4>Chưa có mục hướng dẫn cá biệt riêng cho điều này</h4>
          <p style="margin:0 0 10px;font-size:14px;">
            Điều luật này áp dụng theo quy tắc hiệu lực chung của <strong>${escapeHtml(meta.pill)}</strong>. Khi Chính phủ, Hội đồng Thẩm phán TANDTC, VKSNDTC hoặc Bộ Công an ban hành Nghị định, Thông tư, Án lệ hướng dẫn mới có viện dẫn điều này, hệ thống cập nhật tự động sẽ gắn trực tiếp vào đây.
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${codeDocs.map((d) => `<button type="button" class="jump-art-btn" data-jump-code="${d.docType === 'an_le' ? 'anle' : 'docs'}" data-jump-id="${escapeHtml(d.id)}">Xem ${escapeHtml(d.code)} →</button>`).join('')}
            <button type="button" class="tool-chip" data-open-ota="1">🔄 Kiểm tra VBQPPL mới</button>
          </div>
        </div>
      `;
    }
    return html;
  }

  function renderNotesPanel(item, meta, activeCode) {
    const immClass = item.immediate ? 'note-card note-card-urgent' : 'note-card note-card-emerald';
    let effHeader = item.immediate
      ? '⚡ Hiệu lực áp dụng ngay từ ngày 03/12/2026'
      : '📅 Thời điểm hiệu lực & áp dụng chung';

    let effText = '';
    if (activeCode === 'cqdt') {
      effHeader = '📅 Thời điểm hiệu lực thi hành';
      effText = 'Có hiệu lực thi hành từ <strong>01/3/2027</strong>, thay thế Luật Tổ chức cơ quan điều tra hình sự số 99/2015/QH13 (theo Điều 53 Luật Tổ chức cơ quan điều tra hình sự số 35/2026/QH16).';
    } else if (activeCode === 'xlvphc') {
      effHeader = item.status === 'abolished'
        ? '📅 Hiệu lực của quy định trong 63/VBHN-VPQH'
        : item.immediate
          ? '⚡ Áp dụng ngay từ ngày công bố (khoản 1 Điều 131)'
          : '📅 Thời điểm hiệu lực thi hành (01/01/2028)';
      effText = escapeHtml(item.effectiveNote);
    } else if (item.effectiveNote) {
      effHeader = item.immediate ? '⚡ Hiệu lực áp dụng ngay từ ngày 03/12/2026' : '📅 Thời điểm hiệu lực riêng biệt';
      effText = escapeHtml(item.effectiveNote);
    } else if (item.immediate) {
      effText = `Điều luật này có quy định được triển khai áp dụng NGAY kể từ ngày công bố <strong>03/12/2026</strong> theo Nghị quyết thi hành (${activeCode === 'blhs' ? 'khoản 11 Điều 1 NQ 54/2026/QH16' : 'khoản 2 Điều 1 NQ 60/2026/QH16'}).`;
    } else {
      effText = `Có hiệu lực thi hành từ <strong>01/3/2027</strong> (${activeCode === 'blhs' ? 'Nghị quyết số 54/2026/QH16' : 'Nghị quyết số 60/2026/QH16'}). Các quy định có lợi cho người phạm tội có thể được áp dụng đối với hành vi xảy ra trước 01/3/2027 theo quy tắc chuyển tiếp.`;
    }

    let html = `
      <div class="${immClass}">
        <h4>${effHeader}</h4>
        <p style="margin:0;font-size:14px;">${effText}</p>
      </div>
    `;

    if (item.notes && item.notes.length) {
      html += `
        <div class="note-card">
          <h4>Phân tích thay đổi &amp; lưu ý áp dụng</h4>
          <ul class="note-list">
            ${item.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}
          </ul>
        </div>
      `;
    }

    if (item.plRefs && item.plRefs.length) {
      html += item.plRefs
        .map(
          (pl) => `
        <div class="note-card note-card-urgent">
          <h4>Trích dẫn ${escapeHtml(pl.src)} (${escapeHtml(pl.ref)})</h4>
          <div class="pl-quote-box">${formatRichLegalText(pl.content)}</div>
        </div>
      `
        )
        .join('');
    }

    if (item.oldNum || (Array.isArray(item.relatedOld) && item.relatedOld.length)) {
      const oldLine = item.oldNum
        ? `<p style="margin:0 0 6px;font-size:14px;"><strong>${meta.oldLabel} — Điều ${escapeHtml(item.oldNum)}.</strong> ${escapeHtml(item.oldTitle || '')}</p>`
        : '';
      const relLine = Array.isArray(item.relatedOld) && item.relatedOld.length
        ? `<p style="margin:0;font-size:13.5px;color:var(--muted);">Các điều liên quan${item.oldNum ? ' khác' : ''} trong ${meta.oldLabel}: Điều ${item.relatedOld.map(escapeHtml).join(', Điều ')}</p>`
        : '';
      html += `
        <div class="note-card">
          <h4>Văn bản đối chiếu (${meta.oldLabel})</h4>
          ${oldLine}
          ${relLine}
        </div>
      `;
    }

    const noteKey = `${activeCode}:${item.id}`;
    const savedNote = state.personalNotes[noteKey] || '';
    html += `
      <div class="note-card">
        <h4>📝 Ghi chú nghiệp vụ cá nhân (lưu trên thiết bị)</h4>
        <textarea class="personal-note-ta" id="personalNoteInput" data-note-key="${escapeHtml(noteKey)}" placeholder="Nhập ghi chú nghiên cứu hồ sơ, viện dẫn thực tiễn đối với điều luật này...">${escapeHtml(savedNote)}</textarea>
      </div>
    `;

    return html;
  }

  function linkifyDocCrossRefs(escapedHtml, doc) {
    const pickEd = (code, phrase) => {
      if (/năm\s+2026/i.test(phrase)) return '2026';
      if (/năm\s+2015/i.test(phrase)) return '2015';
      if (/năm\s+2012/i.test(phrase)) return '2012_2025';
      return getDocEditionForCode(doc, code);
    };
    const cvMap = [
      [/Công\s+văn\s+(?:số\s+)?732\/TANDTC-PC/gi, 'cv732'],
      [/Công\s+văn\s+(?:số\s+)?0?1\/TANDTC-PC/gi, 'cv-01-tandtc-pc'],
      [/(?:Công\s+văn|Giải\s+đáp)\s+(?:số\s+)?01\/GĐ-TANDTC/gi, 'cv-01-gd-tandtc'],
      [/(?:Công\s+văn|Giải\s+đáp)\s+(?:số\s+)?01\/2017\/GĐ-TANDTC/gi, 'cv-01-2017-gd-tandtc'],
      [/Giải\s+đáp\s+(?:HĐTP\s+|trực\s+tuyến\s+ngày\s+)?01\/0?4\/2026/gi, 'gd-hdtp-01-04-2026'],
      [/Công\s+văn\s+(?:số\s+)?45\/TANDTC-PC/gi, 'cv-45-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?64\/TANDTC-PC/gi, 'cv-64-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?89\/TANDTC-PC/gi, 'cv-89-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?136\/TANDTC-PC/gi, 'cv-136-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?163\/TANDTC-PC/gi, 'cv-163-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?196\/TANDTC-PC/gi, 'cv-196-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?212\/TANDTC-PC/gi, 'cv-212-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?233\/TANDTC-PC/gi, 'cv-233-tandtc-pc'],
      [/Công\s+văn\s+(?:số\s+)?300\/TANDTC-V1/gi, 'cv-300-tandtc-v1'],
      [/Công\s+văn\s+(?:số\s+)?1557\/VKSTC-V1\b/gi, 'cv-1557-vkstc-v1'],
      [/Công\s+văn\s+(?:số\s+)?2160\/VKSTC-V14/gi, 'cv-2160-vkstc-v14'],
      [/Công\s+văn\s+(?:số\s+)?3671\/VKSTC-V7/gi, 'cv-3671-vkstc-v7'],
      [/Công\s+văn\s+(?:số\s+)?4962\/VKSTC-V14/gi, 'cv-4962-vkstc-v14'],
      [/Công\s+văn\s+(?:số\s+)?5024\/VKSTC-V14/gi, 'cv-5024-vkstc-v14'],
      [/Công\s+văn\s+(?:số\s+)?5442\/VKSTC-V14/gi, 'cv-5442-vkstc-v14'],
      [/Công\s+văn\s+(?:số\s+)?5887\/VKSTC-V14/gi, 'cv-5887-vkstc-v14'],
      [/Công\s+văn\s+(?:số\s+)?851\/VKSTC-V2/gi, 'cv-851-vkstc-v2'],
      [/Hướng\s+dẫn\s+(?:liên\s+ngành\s+)?(?:số\s+)?218\/HDLN-VKSTC-BCA/gi, 'hdln-218-hdln-vkstc-bca'],
      [/Hướng\s+dẫn\s+(?:liên\s+ngành\s+)?(?:số\s+)?14\/HDLN-BCA-VKSNDTC/gi, 'hdln-14-hdln-bca-vksndtc'],
      [/Hướng\s+dẫn\s+(?:liên\s+ngành\s+)?(?:số\s+)?2010\/HDLN\b/gi, 'hdln-2010-hdln'],
      [/Nghị\s+quyết\s+(?:số\s+)?01\/2016\/NQ-HĐTP/gi, 'nq-01-2016-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?01\/2018\/NQ-HĐTP/gi, 'nq-01-2018-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?02\/2018\/NQ-HĐTP/gi, 'nq-02-2018-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?05\/2018\/NQ-HĐTP/gi, 'nq-05-2018-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?02\/2019\/NQ-HĐTP/gi, 'nq-02-2019-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?03\/2019\/NQ-HĐTP/gi, 'nq-03-2019-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?05\/2019\/NQ-HĐTP/gi, 'nq-05-2019-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?06\/2019\/NQ-HĐTP/gi, 'nq-06-2019-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?07\/2019\/NQ-HĐTP/gi, 'nq-07-2019-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?03\/2020\/NQ-HĐTP/gi, 'nq-03-2020-nq-hdtp'],
      [/Nghị\s+quyết\s+(?:số\s+)?03\/2022\/NQ-HĐTP/gi, 'nq-03-2022-nq-hdtp'],
      [/Thông\s+tư\s+liên\s+tịch\s+(?:số\s+)?01\/2017\/TTLT-BCA-BQP-BTC-BNN&amp;PTNT-VKSNDTC/gi, 'ttlt-01-2017-ttlt-bca-bqp-btc-bnn-ptnt-vksndtc'],
      [/Thông\s+tư\s+liên\s+tịch\s+(?:số\s+)?01\/2025\/TTLT-BCA-BQP-BTP-BNN&amp;PTNT-BTC-VKSNDTC-TANDTC/gi, 'ttlt-01-2025-ttlt-bca-bqp-btp-bnn-ptnt-btc-vksndtc-tandtc'],
      [/Thông\s+tư\s+(?:số\s+)?22\/2019\/TT-BYT/gi, 'tt-22-2019-tt-byt']
    ];
    const availableDocsSet = new Set((getDataset('docs') || []).map((d) => d && d.id).filter(Boolean));
    let out = escapedHtml
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])((?:điểm\s+[a-zđ]\s+)?(?:khoản\s+\d+[a-z]?\s+)?Điều\s+(\d+[a-z]?)\s+(?:của\s+)?(?:Bộ\s+luật\s+Hình\s+sự|BLHS)(?:\s+năm\s+(?:2015|2026))?(?!\s+năm\s+1999))(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/gi,
        (full, sep, phrase, num) => `${sep}<button type="button" class="xref-link" data-xref-code="blhs" data-xref-id="${num}" data-xref-edition="${pickEd('blhs', phrase)}">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])((?:các\s+)?điều\s+(\d+[a-z]?(?:\s*,\s*\d+[a-z]?)*(?:\s*(?:,|và|hoặc)\s*\d+[a-z]?)+)\s+(?:của\s+)?(?:Bộ\s+luật\s+Hình\s+sự|BLHS)(?:\s+năm\s+(?:2015|2026))?(?!\s+năm\s+1999))(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/gi,
        (full, sep, phrase) => {
          const ed = pickEd('blhs', phrase);
          const linkedNums = phrase.replace(/\b(\d+[a-z]?)\b/g, (n) => `<button type="button" class="xref-link" data-xref-code="blhs" data-xref-id="${n}" data-xref-edition="${ed}">${n}</button>`);
          return `${sep}${linkedNums}`;
        }
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])((?:điểm\s+[a-zđ]\s+)?(?:khoản\s+\d+[a-z]?\s+)?Điều\s+(\d+[a-z]?)\s+(?:của\s+)?(?:Bộ\s+luật\s+Tố\s+tụng\s+hình\s+sự|BLTTHS)(?:\s+năm\s+(?:2015|2026))?(?!\s+năm\s+2003))(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/gi,
        (full, sep, phrase, num) => `${sep}<button type="button" class="xref-link" data-xref-code="bltths" data-xref-id="${num}" data-xref-edition="${pickEd('bltths', phrase)}">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])((?:điểm\s+[a-zđ]\s+)?(?:khoản\s+\d+[a-z]?\s+)?Điều\s+(\d+[a-z]?)\s+(?:của\s+)?(?:Luật\s+Xử\s+lý\s+vi\s+phạm\s+hành\s+chính|Luật\s+XLVPHC)(?:\s+năm\s+(?:2012|2026))?)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/gi,
        (full, sep, phrase, num) => `${sep}<button type="button" class="xref-link" data-xref-code="xlvphc" data-xref-id="${num}" data-xref-edition="${pickEd('xlvphc', phrase)}">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])((?:điểm\s+[a-zđ]\s+)?(?:khoản\s+\d+[a-z]?\s+)?Điều\s+(\d+[a-z]?)\s+(?:của\s+)?Luật\s+Tổ\s+chức\s+cơ\s+quan\s+điều\s+tra\s+hình\s+sự(?:\s+năm\s+(?:2015|2026))?)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/gi,
        (full, sep, phrase, num) => `${sep}<button type="button" class="xref-link" data-xref-code="cqdt" data-xref-id="${num}" data-xref-edition="${pickEd('cqdt', phrase)}">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])(Nghị\s+quyết\s+(?:số\s+)?54\/2026\/QH16)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/g,
        (full, sep, phrase) => `${sep}<button type="button" class="xref-link" data-xref-code="docs" data-xref-id="nq54">${phrase}</button>`
      )
      .replace(
        /(^|[^0-9A-Za-zÀ-ỹĐđ])(Nghị\s+quyết\s+(?:số\s+)?60\/2026\/QH16)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/g,
        (full, sep, phrase) => `${sep}<button type="button" class="xref-link" data-xref-code="docs" data-xref-id="nq60">${phrase}</button>`
      );

    cvMap.forEach(([rx, targetDocId]) => {
      if ((doc && doc.id === targetDocId) || !availableDocsSet.has(targetDocId)) return;
      const safeRx = new RegExp(`(^|[^0-9A-Za-zÀ-ỹĐđ])(${rx.source})(?=[^0-9A-Za-zÀ-ỹĐđ]|$)`, 'gi');
      out = out.replace(safeRx, (full, sep, phrase) => `${sep}<button type="button" class="xref-link" data-xref-code="docs" data-xref-id="${targetDocId}">${phrase}</button>`);
    });

    out = out.replace(
      /(^|[^0-9A-Za-zÀ-ỹĐđ])(Án\s+lệ\s+(?:số\s+)?(\d{1,2})\/(\d{4})\/AL)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/gi,
      (full, sep, phrase, num, yr) => {
        const tid = `al-${String(num).padStart(2, '0')}-${yr}`;
        if (doc && doc.id === tid) return full;
        return `${sep}<button type="button" class="xref-link" data-xref-code="anle" data-xref-id="${tid}">${phrase}</button>`;
      }
    );

    return out.replace(
      /(\((?:được\s+)?(?:sửa\s+đổi|bổ\s+sung|bãi\s+bỏ|thay\s+thế)[^()]{3,160}\))/gi,
      '<span class="doc-amend-tag">$1</span>'
    );
  }

  function highlightDocTextHtml(rawText, query, doc) {
    const q = (query || '').trim();
    const safe = escapeHtml(rawText || '');
    const linked = linkifyDocCrossRefs(safe, doc);
    if (!q) return linked;
    const escQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`(${escQ})`, 'gi');
    return linked.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, text) => (tag ? tag : text.replace(rx, '<mark class="search-hl">$1</mark>')));
  }

  function formatStructuredDocPara(text, query, doc) {
    const exMatch = text.match(/^(Ví\s+dụ(?:\s+\d+)?)\s*:\s*(.*)$/i);
    if (exMatch) {
      return `
        <div class="doc-example-box">
          <div class="doc-example-label">${escapeHtml(exMatch[1])} minh họa</div>
          <div>${highlightDocTextHtml(exMatch[2], query, doc)}</div>
        </div>
      `;
    }
    const clauseMatch = text.match(/^(\d+[a-z]?\.)\s+(.*)$/);
    if (clauseMatch) {
      return `
        <div class="doc-clause">
          <span class="doc-clause-num">${escapeHtml(clauseMatch[1])}</span>
          <div class="doc-clause-text">${highlightDocTextHtml(clauseMatch[2], query, doc)}</div>
        </div>
      `;
    }
    const pointMatch = text.match(/^([a-zđ]\))\s+(.*)$/i);
    if (pointMatch) {
      return `
        <div class="doc-point">
          <span class="doc-point-num">${escapeHtml(pointMatch[1])}</span>
          <div class="doc-point-text">${highlightDocTextHtml(pointMatch[2], query, doc)}</div>
        </div>
      `;
    }
    if (/^[-–•+]\s+/.test(text)) {
      return `<p class="doc-bullet">${highlightDocTextHtml(text, query, doc)}</p>`;
    }
    return `<p class="doc-lead-para">${highlightDocTextHtml(text, query, doc)}</p>`;
  }

  function parseStructuredLegalDoc(doc) {
    const lines = (doc.body || []).map((x) => String(x || '').trim()).filter(Boolean);
    const out = {
      issuedPlaceDate: '',
      editorialNotes: [],
      recipientLine: '',
      basisLines: [],
      enactingLine: '',
      introLines: [],
      nodes: [], // { type: 'chapter' | 'section' | 'article', ... }
      adoptionLines: [],
      signLines: [],
      recipients: [],
      footnotes: [],
      articles: []
    };

    if (doc && doc.docType === 'an_le') {
      const secDefs = [
        { code: 'Mục I', title: 'Khái quát nội dung của án lệ', paras: doc.overview || [] },
        { code: 'Mục II', title: 'Quy định pháp luật liên quan đến án lệ', paras: doc.provisions || [] },
        { code: 'Mục III', title: 'Nội dung vụ án', paras: doc.case || [] },
        { code: 'Mục IV', title: 'Nội dung án lệ', paras: doc.holding || [], isHolding: true }
      ];
      secDefs.forEach((sec, idx) => {
        const cleanParas = (sec.paras || []).map((x) => String(x || '').trim()).filter(Boolean);
        if (!cleanParas.length) return;
        const card = {
          type: 'article',
          id: `doc_art_${idx + 1}`,
          idx: out.articles.length,
          numLabel: sec.code,
          anchorKey: sec.code,
          title: sec.title,
          chapter: '',
          isHolding: Boolean(sec.isHolding),
          paragraphs: cleanParas
        };
        out.nodes.push(card);
        out.articles.push(card);
      });
      return out;
    }

    if (!lines.length) return out;

    // 1. Identify where actual content begins (skip raw duplicated letterhead lines)
    let startIdx = 0;
    const isContentStart = (ln) =>
      /^(?:Căn\s+cứ\s|Theo\s+đề\s+nghị\s|QUYẾT\s+NGHỊ\s*:?|Chương\s+[IVXLCDM\d]+\b|Phần\s+[IVXLCDM\d]+\b|Mục\s+\d+\b|Điều\s+\d+[a-z]?\s*[.:]|[IVX]+\.\s|[AB]\.\s+[A-ZÀ-ỸĐ]|Câu(?:\s+hỏi)?\s+\d+\s*[.:]|Kính\s+gửi\s*:|Ngày\s+\d+\s+và\s+ngày|Danh\s+mục\s)/i.test(ln);

    for (let i = 0; i < Math.min(lines.length, 20); i++) {
      if (isContentStart(lines[i])) {
        startIdx = i;
        break;
      }
    }

    for (let i = 0; i < startIdx; i++) {
      const ln = lines[i];
      const mPlace = ln.match(/((?:Hà\s+Nội|TP\.?\s*Hồ\s+Chí\s+Minh)[^·\n]*ngày\s+\d{1,2}\s+tháng\s+\d{1,2}\s+năm\s+20\d{2})/i);
      if (mPlace && !out.issuedPlaceDate) out.issuedPlaceDate = mPlace[1].trim();
      if (/^\(Lưu\s+ý\s*:/i.test(ln) || /\(ĐƯỢC\s+SỬA\s+ĐỔI[^)]+\)/i.test(ln)) {
        out.editorialNotes.push(ln);
      }
    }

    // 2. Detect trailing footnotes (e.g. "[1] ..."), Nơi nhận, Signature block, Adoption sentence
    let endIdx = lines.length;
    const firstFootnoteIdx = lines.findIndex((ln, idx) => idx >= Math.max(startIdx, lines.length - 30) && /^\[\d+\]\s+/.test(ln));
    if (firstFootnoteIdx >= 0) {
      out.footnotes = lines.slice(firstFootnoteIdx);
      endIdx = firstFootnoteIdx;
    }

    const noiNhanIdx = lines.findIndex((ln, idx) => idx < endIdx && idx >= Math.max(startIdx, endIdx - 28) && /^Nơi\s+nhận\s*:/i.test(ln));
    if (noiNhanIdx >= 0) {
      const firstRec = lines[noiNhanIdx].replace(/^Nơi\s+nhận\s*:\s*/i, '').trim();
      if (firstRec) {
        firstRec.split(/\s*;\s*(?=-)|(?<=;)\s+-\s+/).forEach((part) => {
          const clean = part.replace(/^[-–]\s*/, '').replace(/;\s*$/, '').trim();
          if (clean) out.recipients.push(clean);
        });
      }
      for (let i = noiNhanIdx + 1; i < endIdx; i++) {
        const clean = lines[i].replace(/^[-–]\s*/, '').replace(/[;.]\s*$/, '').trim();
        if (clean) out.recipients.push(clean);
      }
      endIdx = noiNhanIdx;
    }

    // Detect signature lines immediately before endIdx
    let sigStart = endIdx;
    for (let i = endIdx - 1; i >= Math.max(startIdx, endIdx - 22); i--) {
      const ln = lines[i];
      if (/^(?:Điều\s+\d+|Chương\s+|Câu(?:\s+hỏi)?\s+\d+|Trả\s+lời\b|Giải\s+đáp\b|1\.|2\.|3\.|a\)|b\))/.test(ln)) break;
      const isSigLine =
        /^(?:KT\.|TM\.|Q\.|TL\.|THỨ\s+TRƯỞNG|PHÓ\s+CHÁNH\s+ÁN|PHÓ\s+VIỆN\s+TRƯỞNG|CHỦ\s+TỊCH|BỘ\s+TRƯỞNG|CHÁNH\s+ÁN|VIỆN\s+TRƯỞNG|TOÀ\s+ÁN|TÒA\s+ÁN|BỘ\s+CÔNG\s+AN|BỘ\s+QUỐC\s+PHÒNG|BỘ\s+TÀI\s+CHÍNH|BỘ\s+NÔNG\s+NGHIỆP|Thượng\s+tướng|Trung\s+tướng|Thiếu\s+tướng|Đại\s+tướng)/i.test(ln) ||
        (sigStart < endIdx && ln.length <= 65 && !/[.;]$/.test(ln) && !/^(?:Trong\s+quá\s+trình|Nghị\s+quyết\s+này|Chánh\s+án\s+Tòa\s+án|Trên\s+đây)/i.test(ln));
      if (isSigLine) {
        sigStart = i;
      } else {
        break;
      }
    }
    if (sigStart < endIdx) {
      out.signLines = lines.slice(sigStart, endIdx);
      endIdx = sigStart;
    }

    // Check adoption / closing sentence right before signatures
    if (endIdx > startIdx && /^(?:Nghị\s+quyết\s+này\s+được\s+Quốc\s+hội|Trân\s+trọng\.)/i.test(lines[endIdx - 1])) {
      if (!/^Trân\s+trọng\./i.test(lines[endIdx - 1])) {
        out.adoptionLines.push(lines[endIdx - 1]);
      }
      endIdx -= 1;
    }

    const isGuidingNotice = doc.docType === 'cong_van_hd';
    // Treat as statute-structured only when Điều 1. exists (not inline quotes like "Điều 74: ..." inside a Công văn Q&A)
    const hasStatuteArticles = lines.slice(startIdx, endIdx).some((ln) => /^Điều\s+0?1\s*\./i.test(ln));

    // 3. Collect Legal Basis & Enacting preamble before first Chương / Điều / I. / 1.
    let i = startIdx;
    let inSecondaryHeader = false;
    let inRecipientBullets = false;
    while (i < endIdx) {
      const ln = lines[i];
      if (/^(?:Chương\s+[IVXLCDM\d]+\b|Phần\s+[IVXLCDM\d]+\b|Mục\s+\d+\b|Điều\s+\d+[a-z]?\s*[.:]|[IVX]{1,4}\.\s|[AB]\.\s+[A-ZÀ-ỸĐ]|Câu(?:\s+hỏi)?\s+\d+\s*[.:])/i.test(ln)) {
        break;
      }
      if (isGuidingNotice && !hasStatuteArticles && /^1\.\s+/.test(ln)) {
        break;
      }
      if (/^Kính\s+gửi\s*:/i.test(ln)) {
        out.recipientLine = ln;
        inRecipientBullets = true;
      } else if (inRecipientBullets && /^[-–]\s/.test(ln) && ln.length <= 130) {
        out.recipientLine += ` ${ln}`;
      } else {
        inRecipientBullets = false;
        if (/CỘNG\s+HÒA\s+XÃ\s+HỘI|Độc\s+lập\s*-\s*Tự\s+do|-{4,}/i.test(ln)) {
          inSecondaryHeader = true;
        } else if (out.basisLines.length > 0 && /^(?:Số\s*:?\s*\d+\/|NGHỊ\s+ĐỊNH|THÔNG\s+TƯ|QUYẾT\s+ĐỊNH|NGHỊ\s+QUYẾT)/i.test(ln)) {
          inSecondaryHeader = true;
          out.basisLines.push(ln);
        } else if (/^(?:Căn\s+cứ\s|Theo\s+đề\s+nghị\s)/i.test(ln)) {
          inSecondaryHeader = false;
          out.basisLines.push(ln);
        } else if (/^QUYẾT\s+NGHỊ\s*:?$/i.test(ln) || (/^(?:Viện\s+trưởng|Bộ\s+trưởng|Chánh\s+án|Thủ\s+tướng|Chính\s+phủ)\b/i.test(ln) && /(?:ban\s+hành|quy\s+định)\b/i.test(ln))) {
          inSecondaryHeader = false;
          out.enactingLine = out.enactingLine ? `${out.enactingLine} · ${ln}` : ln;
        } else if (inSecondaryHeader) {
          out.basisLines.push(ln);
        } else {
          out.introLines.push(ln);
        }
      }
      i++;
    }

    // 4. Parse structured Chapters, Sections & Articles / Roman Parts / Công văn Q&A Items
    let curChapter = '';
    let curRoman = '';
    let curArticle = null;
    let chapSeq = 0;
    let artSeq = 0;
    let quoteDepth = 0;
    let expectedNum = 1;
    const isAllCapsHeading = (s) => s && s.length >= 4 && s.length <= 150 && s === s.toUpperCase() && /[A-ZÀ-ỸĐ]/.test(s) && !/^ĐIỀU\s+\d+/.test(s);

    const romanSectionHasItems = (fromIdx, expNum) => {
      const expRx = expNum > 1 ? new RegExp(`^${expNum}\\.\\s+`) : null;
      for (let k = fromIdx + 1; k < endIdx; k++) {
        const probe = lines[k];
        if (/^([IVX]{1,4})\.\s+/.test(probe) && probe.length <= 130) return false;
        if (/^(?:1\.\s+|Câu(?:\s+hỏi)?\s+\d+\s*[.:])/i.test(probe)) return 'one';
        if (expRx && expRx.test(probe)) return 'cont';
      }
      return false;
    };
    const topNumHasSubItems = (fromIdx, numVal) => {
      const subRx = new RegExp(`^${numVal}\\.\\d+\\.\\s+`);
      const nextTopRx = new RegExp(`^${numVal + 1}\\.\\s+`);
      for (let k = fromIdx + 1; k < Math.min(endIdx, fromIdx + 8); k++) {
        if (subRx.test(lines[k])) return true;
        if (nextTopRx.test(lines[k])) return false;
      }
      return false;
    };

    for (; i < endIdx; i++) {
      const ln = lines[i];
      const mChap = ln.match(/^(Chương\s+[IVXLCDM\d]+|Phần\s+[IVXLCDM\d]+)(?:[.:]?\s*(.*))?$/i);
      if (mChap && !/^Chương\s+[IVXLCDM\d]+\s+(?:của|này|và)\b/i.test(ln) && ln.length <= 160) {
        let title = (mChap[2] || '').trim();
        if (!title && i + 1 < endIdx && isAllCapsHeading(lines[i + 1])) {
          title = lines[++i];
        }
        curChapter = title ? `${mChap[1]} — ${title}` : mChap[1];
        curArticle = null;
        quoteDepth = 0;
        out.nodes.push({ type: 'chapter', id: `doc_chap_${++chapSeq}`, code: mChap[1], title });
        continue;
      }

      const mSec = ln.match(/^(Mục\s+\d+)(?:[.:]?\s*(.*))?$/i);
      if (mSec && ln.length <= 160 && !/^Mục\s+\d+\s+(?:Chương|của|này)\b/i.test(ln)) {
        let title = (mSec[2] || '').trim();
        if (!title && i + 1 < endIdx && isAllCapsHeading(lines[i + 1])) {
          title = lines[++i];
        }
        curArticle = null;
        quoteDepth = 0;
        out.nodes.push({ type: 'section', code: mSec[1], title });
        continue;
      }

      const mArt = ln.match(/^(Điều\s+\d+[a-z]?)\s*[.:]\s*(.*)$/);
      if (mArt && (!isGuidingNotice || hasStatuteArticles)) {
        let rest = mArt[2].trim();
        let artTitle = rest;
        let leadText = '';
        if (rest.length > 125) {
          const splitM = rest.match(/^([^.]{5,115})\.\s+(.+)$/);
          if (splitM) {
            artTitle = splitM[1].trim();
            leadText = splitM[2].trim();
          }
        }
        curArticle = {
          type: 'article',
          id: `doc_art_${++artSeq}`,
          idx: artSeq - 1,
          numLabel: mArt[1],
          anchorKey: mArt[1],
          title: artTitle,
          chapter: curChapter,
          paragraphs: leadText ? [leadText] : []
        };
        out.nodes.push(curArticle);
        out.articles.push(curArticle);
        quoteDepth = 0;
        continue;
      }

      // Roman numeral sections: ALL-CAPS (e.g. CV 732) OR Công văn parts (e.g. "I. Về hình sự", "II. TỐ TỤNG HÌNH SỰ")
      const mLetterPart = isGuidingNotice && !hasStatuteArticles && ln.match(/^([AB])\.\s+([A-ZÀ-ỸĐ][^.]{2,140})$/);
      if (mLetterPart && ln === ln.toUpperCase()) {
        curRoman = '';
        expectedNum = 1;
        quoteDepth = 0;
        curChapter = `${mLetterPart[1]}. ${mLetterPart[2].trim()}`;
        curArticle = null;
        out.nodes.push({ type: 'chapter', id: `doc_chap_${++chapSeq}`, code: `Phần ${mLetterPart[1]}`, title: mLetterPart[2].trim() });
        continue;
      }
      const mRoman = ln.match(/^([IVX]{1,4})\.\s+(.{3,140})$/);
      const romMatchType = (mRoman && !/^\d/.test(mRoman[2]) && (ln === ln.toUpperCase() || (isGuidingNotice && !hasStatuteArticles)))
        ? romanSectionHasItems(i, expectedNum)
        : false;
      if (mRoman && !/^\d/.test(mRoman[2]) && (ln === ln.toUpperCase() || (isGuidingNotice && !hasStatuteArticles)) && (!ln.endsWith('.') || romMatchType)) {
        const romCode = mRoman[1].toUpperCase();
        const romTitle = mRoman[2].trim();
        curRoman = romCode;
        if (romMatchType === 'one' || romCode === 'I' || !romMatchType) expectedNum = 1;
        quoteDepth = 0;
        if (isGuidingNotice && !hasStatuteArticles && romMatchType) {
          curChapter = `${romCode}. ${romTitle}`;
          curArticle = null;
          out.nodes.push({ type: 'chapter', id: `doc_chap_${++chapSeq}`, code: `Phần ${romCode}`, title: romTitle });
        } else {
          curArticle = {
            type: 'article',
            id: `doc_art_${++artSeq}`,
            idx: artSeq - 1,
            numLabel: `Mục ${romCode}`,
            anchorKey: `Mục ${romCode}`,
            title: romTitle,
            chapter: curChapter,
            paragraphs: []
          };
          out.nodes.push(curArticle);
          out.articles.push(curArticle);
        }
        continue;
      }

      if (isGuidingNotice && !hasStatuteArticles) {
        // Explicit Q&A items ("Câu 1.", "Câu 01:", "Câu hỏi 1:") inside Giải đáp / Hướng dẫn liên ngành
        const mCau = ln.match(/^Câu(?:\s+hỏi)?\s+0*(\d+)\s*[.:]\s*(.*)$/i);
        if (mCau && quoteDepth <= 0) {
          const qNum = parseInt(mCau[1], 10);
          const rest = (mCau[2] || '').trim();
          const anchor = `Câu ${qNum}`;
          let cardTitle = rest;
          let firstPara = null;
          const mSplitAns = rest.match(/^(.*?\?)\s+(Trả\s+lời\s*:.*)$/i);
          if (mSplitAns) {
            cardTitle = mSplitAns[1].trim();
            firstPara = mSplitAns[2].trim();
          } else if (rest.length > 220 && !rest.endsWith('?')) {
            cardTitle = rest.slice(0, 125).replace(/\s+\S*$/, '') + '…';
            firstPara = ln;
          }
          curArticle = {
            type: 'article',
            id: `doc_art_${++artSeq}`,
            idx: artSeq - 1,
            numLabel: anchor,
            anchorKey: anchor,
            title: cardTitle || anchor,
            chapter: curChapter,
            paragraphs: firstPara ? [firstPara] : []
          };
          out.nodes.push(curArticle);
          out.articles.push(curArticle);
          quoteDepth = Math.max(0, (ln.match(/“/g) || []).length - (ln.match(/”/g) || []).length);
          if (rest.endsWith('?')) quoteDepth = 0;
          continue;
        }

        // Decimal sub-items: e.g. "1.1. ...", "2.1. ..."
        const mSub = ln.match(/^(\d+\.\d+)\.\s+(.*)$/);
        if (mSub && quoteDepth <= 0) {
          const subCode = mSub[1];
          const rest = mSub[2].trim();
          const isShortTitle = rest.length <= 130 && !rest.endsWith(':');
          const artTitle = isShortTitle ? rest : (rest.slice(0, 105).replace(/\s+\S*$/, '') + '…');
          curArticle = {
            type: 'article',
            id: `doc_art_${++artSeq}`,
            idx: artSeq - 1,
            numLabel: `Mục ${subCode}`,
            anchorKey: `Mục ${subCode}`,
            title: artTitle,
            chapter: curChapter,
            paragraphs: isShortTitle ? [] : [ln]
          };
          out.nodes.push(curArticle);
          out.articles.push(curArticle);
          quoteDepth = Math.max(0, (ln.match(/“/g) || []).length - (ln.match(/”/g) || []).length);
          continue;
        }

        // Top-level numbered items inside Công văn: "1. ...", "2. ..."
        const mNum = ln.match(/^(\d+)\.\s+(.*)$/);
        if (mNum) {
          const numVal = parseInt(mNum[1], 10);
          const rest = mNum[2].trim();
          if (numVal < 1 || numVal > 120) {
            if (curArticle) curArticle.paragraphs.push(ln);
            continue;
          }
          const prevLine = curArticle && curArticle.paragraphs.length
            ? curArticle.paragraphs[curArticle.paragraphs.length - 1]
            : '';
          const isExplicitItem = /^(?:Nội dung\s+thứ|Về\s+việc|Đối\s+với\s+một\s+số)\b/i.test(rest);
          // Prevent inline "1. ... 2. ..." answer sub-points from resetting outer question numbering when expectedNum exists ahead
          let hasUpcomingExpected = false;
          if (numVal === 1 && expectedNum > 2) {
            const expRx = new RegExp(`^${expectedNum}\\.\\s+`);
            for (let k = i + 1; k < Math.min(endIdx, i + 20); k++) {
              if (expRx.test(lines[k])) {
                hasUpcomingExpected = true;
                break;
              }
            }
          }
          const looksQuoted = !isExplicitItem && (
            quoteDepth > 0 ||
            hasUpcomingExpected ||
            (numVal === 1 && expectedNum > 2 && /^(?:trả\s+lời|giải\s+đáp)\s*:\s*$/i.test(prevLine)) ||
            ln.startsWith('“') ||
            /(?:quy\s+định(?:\s+như\s+sau)?|hướng\s+dẫn|như\s+sau)\s*:\s*$/i.test(prevLine)
          );
          if (!looksQuoted && (numVal === expectedNum || numVal === 1)) {
            expectedNum = numVal + 1;
            quoteDepth = Math.max(0, (ln.match(/“/g) || []).length - (ln.match(/”/g) || []).length);
            if (topNumHasSubItems(i, numVal)) {
              curChapter = `${numVal}. ${rest}`;
              curArticle = null;
              out.nodes.push({ type: 'chapter', id: `doc_chap_${++chapSeq}`, code: `Mục ${numVal}`, title: rest });
            } else {
              const anchor = curRoman ? `Mục ${curRoman}.${numVal}` : `Mục ${numVal}`;
              let cardTitle = rest;
              let firstPara = null;
              if (/^Nội dung thứ\s+/i.test(rest) && i + 1 < endIdx && lines[i + 1].startsWith('“')) {
                const qPreview = lines[i + 1].replace(/^“/, '');
                cardTitle = qPreview.length > 130 ? qPreview.slice(0, 125).replace(/\s+\S*$/, '') + '…' : qPreview;
              } else if (rest.length > 220 && !rest.endsWith('?')) {
                cardTitle = rest.slice(0, 120).replace(/\s+\S*$/, '') + '…';
                firstPara = ln;
              }
              curArticle = {
                type: 'article',
                id: `doc_art_${++artSeq}`,
                idx: artSeq - 1,
                numLabel: anchor,
                anchorKey: anchor,
                title: cardTitle,
                chapter: curChapter,
                paragraphs: firstPara ? [firstPara] : []
              };
              out.nodes.push(curArticle);
              out.articles.push(curArticle);
            }
            continue;
          }
        }
      }

      if (curArticle) {
        curArticle.paragraphs.push(ln);
        quoteDepth = Math.max(0, quoteDepth + (ln.match(/“/g) || []).length - (ln.match(/”/g) || []).length);
        if (ln.endsWith('?') || /^Về nội dung này\b/i.test(ln)) {
          quoteDepth = 0;
        }
      } else {
        out.introLines.push(ln);
      }
    }

    return out;
  }

  function renderStructuredDocHeader(doc, parsed) {
    let html = '';
    if (doc && doc.docType === 'an_le') {
      const targetNames = (doc.targetCodes || []).map((c) => getDocCodeEditionLabel(doc, c)).join(', ');
      html += `
        <div class="doc-meta-grid" aria-label="Thông tin pháp lý án lệ">
          <div class="doc-meta-cell">
            <div class="doc-meta-label">Số hiệu Án lệ</div>
            <div class="doc-meta-val">${escapeHtml(doc.officialCode || doc.code || '—')}</div>
          </div>
          <div class="doc-meta-cell">
            <div class="doc-meta-label">Lĩnh vực</div>
            <div class="doc-meta-val">${escapeHtml(doc.field || 'Án lệ TANDTC')}</div>
          </div>
          <div class="doc-meta-cell">
            <div class="doc-meta-label">Công bố &amp; Áp dụng</div>
            <div class="doc-meta-val doc-meta-val-accent">${escapeHtml(doc.decisionRef ? `QĐ ${doc.decisionRef}` : (doc.decisionText || 'QĐ TANDTC'))}${doc.applyDate ? ` · Từ ${escapeHtml(doc.applyDate)}` : ''}</div>
          </div>
          <div class="doc-meta-cell">
            <div class="doc-meta-label">Nguồn / Đối chiếu</div>
            <div class="doc-meta-val">${escapeHtml(targetNames || doc.caseSource || 'Án lệ TANDTC')}</div>
          </div>
        </div>
        <div class="anle-holding-cta-banner">
          <div style="flex:1 1 260px;min-width:0;">
            <div><strong>Nguồn án lệ:</strong> ${escapeHtml(doc.caseSource || doc.decisionText || 'Hội đồng Thẩm phán TANDTC')}</div>
            ${doc.keywords ? `<div class="anle-keywords-line"><strong>Từ khóa:</strong> ${escapeHtml(doc.keywords)}</div>` : ''}
          </div>
          <button type="button" class="search-submit-btn" data-doc-jump-in-self="Mục IV">⚖️ Mở thẳng IV. Nội dung án lệ ↓</button>
        </div>
      `;
      return html;
    }
    const isLegacy = doc.lawEra === 'current_2015';
    const targetNames = (doc.targetCodes || [])
      .map((c) => getDocCodeEditionLabel(doc, c))
      .join(', ');
    const issuedTxt = doc.issuedDate
      ? doc.issuedDate.split('-').reverse().join('/')
      : parsed.issuedPlaceDate || 'Năm 2026';
    const effTxt = doc.effectiveDate
      ? doc.effectiveDate.split('-').reverse().join('/')
      : (doc.badge || '').replace(/^Hiệu lực từ\s*/i, '') || 'Đang có hiệu lực';
    html += `
      <div class="doc-meta-grid" aria-label="Thông tin pháp lý văn bản">
        <div class="doc-meta-cell">
          <div class="doc-meta-label">Số hiệu</div>
          <div class="doc-meta-val">${escapeHtml(doc.code || '—')}</div>
        </div>
        <div class="doc-meta-cell">
          <div class="doc-meta-label">Cơ quan ban hành</div>
          <div class="doc-meta-val">${escapeHtml(doc.issuingBody || 'Cơ quan có thẩm quyền')}</div>
        </div>
        <div class="doc-meta-cell">
          <div class="doc-meta-label">Ban hành / Hiệu lực</div>
          <div class="doc-meta-val doc-meta-val-accent">${escapeHtml(issuedTxt)} · HL ${escapeHtml(effTxt)}</div>
        </div>
        <div class="doc-meta-cell">
          <div class="doc-meta-label">Đời luật áp dụng</div>
          <div class="doc-meta-val${isLegacy ? ' doc-meta-val-legacy' : ''}">${escapeHtml(targetNames || 'Văn bản hướng dẫn chung')}${isLegacy ? ' (hiện hành)' : ''}</div>
        </div>
      </div>
    `;
    if (isLegacy) {
      html += `
        <div class="doc-era-notice">
          <strong>⚖️ Văn bản hướng dẫn Luật hiện hành (${escapeHtml(targetNames)}):</strong>
          Ban hành trước thời điểm Luật mới 2026 có hiệu lực (01/3/2027). Các liên kết điều luật đã được hệ thống <strong>tự động quy đổi chính xác từ số điều cũ sang điều tương ứng của Luật 2026</strong> để phục vụ tra cứu đối chiếu chuyển tiếp — bấm vào số điều bất kỳ trong văn bản để xem nội dung gốc ${escapeHtml(targetNames)}.
        </div>
      `;
    }
    if (parsed.editorialNotes.length) {
      html += `<div class="doc-editorial-banner"><strong>Ghi chú hợp nhất:</strong> ${parsed.editorialNotes.map((n) => escapeHtml(n)).join(' · ')}</div>`;
    }
    if (parsed.recipientLine) {
      html += `<div class="doc-recipient-box">${highlightDocTextHtml(parsed.recipientLine, '', doc)}</div>`;
    }
    if (parsed.basisLines.length || parsed.enactingLine) {
      html += `
        <details class="doc-basis-accordion">
          <summary>Căn cứ ban hành &amp; Thẩm quyền (${parsed.basisLines.length || 1} mục)</summary>
          <div class="doc-basis-body">
            ${parsed.basisLines.map((b) => `<p class="doc-basis-item">${highlightDocTextHtml(b, '', doc)}</p>`).join('')}
            ${parsed.enactingLine ? `<p class="doc-basis-enacting">${highlightDocTextHtml(parsed.enactingLine, '', doc)}</p>` : ''}
          </div>
        </details>
      `;
    }
    if (parsed.introLines.length) {
      html += `<div class="note-card" style="margin-bottom:10px;">${parsed.introLines.map((p) => formatStructuredDocPara(p, '', doc)).join('')}</div>`;
    }
    if (doc.tableRows && doc.tableRows.length) {
      html += `
        <div class="note-card note-card-emerald" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">
          <div>
            <h4 style="margin-bottom:4px;">Phụ lục dạng bảng tra cứu nhanh (${doc.tableRows.length} mục)</h4>
            <p style="margin:0;font-size:13.5px;">Chuyển sang thẻ <strong>Danh mục (${doc.tableRows.length})</strong> để lọc theo tội danh, số điều và nhảy trực tiếp sang BLHS 2026.</p>
          </div>
          <button type="button" class="search-submit-btn" data-doc-switch-tab="changes">Mở bảng danh mục →</button>
        </div>
      `;
    }
    return html;
  }

  function renderStructuredDocBody(doc, parsed, query) {
    const qNorm = stripAccents((query || '').trim());
    let html = '';
    let matchedArticles = 0;

    // Render Chapters, Sections and Article Cards
    let pendingChapterHtml = '';
    let pendingSectionHtml = '';

    parsed.nodes.forEach((node) => {
      if (node.type === 'chapter') {
        pendingChapterHtml = `
          <div class="doc-chapter-banner" id="${node.id}">
            <div class="doc-chapter-kicker">${escapeHtml(node.code)}</div>
            ${node.title ? `<div class="doc-chapter-title">${escapeHtml(node.title)}</div>` : ''}
          </div>
        `;
        pendingSectionHtml = '';
        if (!qNorm) {
          html += pendingChapterHtml;
          pendingChapterHtml = '';
        }
        return;
      }
      if (node.type === 'section') {
        pendingSectionHtml = `<div class="doc-section-subbanner">${escapeHtml(node.code)}${node.title ? ' · ' + escapeHtml(node.title) : ''}</div>`;
        if (!qNorm) {
          html += pendingSectionHtml;
          pendingSectionHtml = '';
        }
        return;
      }
      if (node.type === 'article') {
        const searchBlob = stripAccents(`${node.numLabel} ${node.title} ${node.paragraphs.join(' ')}`);
        if (qNorm && !searchBlob.includes(qNorm)) return;
        matchedArticles++;
        if (qNorm) {
          if (pendingChapterHtml) {
            html += pendingChapterHtml;
            pendingChapterHtml = '';
          }
          if (pendingSectionHtml) {
            html += pendingSectionHtml;
            pendingSectionHtml = '';
          }
        }
        const anchorKey = node.anchorKey || node.numLabel;
        const cardLinks = (doc.guidingLinks || []).filter((gl) => gl.sectionAnchor && gl.sectionAnchor === anchorKey);
        const cardChipsMap = new Map();
        cardLinks.forEach((gl) => {
          const ck = `${gl.targetCode}:${gl.articleId}`;
          if (!cardChipsMap.has(ck)) {
            cardChipsMap.set(ck, { code: gl.targetCode, id: gl.articleId, citedNum: gl.citedArticleNum, clauses: [] });
          }
          if (gl.citedClause && gl.citedClause !== 'Toàn điều') {
            cardChipsMap.get(ck).clauses.push(gl.clause2026 || gl.citedClause);
          }
        });
        const cardLinksHtml = cardChipsMap.size
          ? `<div class="doc-art-links-bar">
              <span class="doc-art-links-lbl">📎 Liên kết điều luật:</span>
              ${Array.from(cardChipsMap.values()).map((c) => {
                const cTag = c.code.toUpperCase();
                const oldPart = c.citedNum && c.citedNum !== c.id ? ` (cũ Đ.${c.citedNum})` : '';
                const clPart = c.clauses.length ? ` · ${c.clauses[0]}` : '';
                return `<button type="button" class="doc-art-link-chip jump-art-btn" data-jump-code="${escapeHtml(c.code)}" data-jump-id="${escapeHtml(c.id)}" data-jump-tab="guiding">${escapeHtml(cTag)} Đ.${escapeHtml(c.id)}${escapeHtml(oldPart)}${escapeHtml(clPart)} →</button>`;
              }).join('')}
            </div>`
          : '';
        const cv89CorrectionHtml = doc.id === 'cv-89-tandtc-pc' && anchorKey === 'Mục I.13'
          ? `<div class="guide-correction-note" style="margin:0 0 10px;">📌 <strong>Đính chính:</strong> Ví dụ tại mục này đã được <button type="button" class="xref-link" data-xref-code="docs" data-xref-id="cv-136-tandtc-pc">Công văn số 136/TANDTC-PC</button> ngày 25/8/2020 đính chính bỏ cụm từ "xóc đĩa".</div>`
          : '';
        html += `
          <article class="doc-article-card${node.isHolding ? ' doc-article-card-holding' : ''}" id="${node.id}" data-doc-art-idx="${node.idx}" data-doc-anchor="${escapeHtml(anchorKey)}">
            <div class="doc-art-head" data-doc-toggle-art="${node.id}">
              <div class="doc-art-head-main">
                <span class="doc-art-badge">${escapeHtml(node.numLabel)}</span>
                <h3 class="doc-art-title">${highlightDocTextHtml(node.title || 'Quy định chung', query, doc)}</h3>
              </div>
              <div class="doc-art-actions">
                <button type="button" class="doc-art-copy-btn" data-doc-copy-idx="${node.idx}" title="Sao chép điều này">Sao chép</button>
                <span class="doc-art-chevron" aria-hidden="true">▾</span>
              </div>
            </div>
            <div class="doc-art-body">
              ${cv89CorrectionHtml}
              ${node.paragraphs.length ? node.paragraphs.map((p) => formatStructuredDocPara(p, query, doc)).join('') : '<p class="doc-lead-para" style="color:var(--muted);"><em>(Nội dung nêu tại tiêu đề điều)</em></p>'}
              ${cardLinksHtml}
            </div>
          </article>
        `;
      }
    });

    if (qNorm && matchedArticles === 0) {
      html += `<div class="note-card" style="text-align:center;color:var(--muted);">Không tìm thấy điều, khoản nào khớp từ khóa "<strong>${escapeHtml(query)}</strong>" trong văn bản này.</div>`;
    }

    // 3. Render Signature, Recipients & Footnotes footer when not filtering
    if (!qNorm && (parsed.adoptionLines.length || parsed.signLines.length || parsed.recipients.length || (parsed.footnotes && parsed.footnotes.length))) {
      const signBlocks = [];
      let curSig = [];
      parsed.signLines.forEach((ln) => {
        if (ln.includes(' · ')) {
          if (curSig.length) {
            signBlocks.push(curSig);
            curSig = [];
          }
          ln.split(' · ').forEach((p, idx) => {
            if (!signBlocks[idx]) signBlocks[idx] = [];
            signBlocks[idx].push(p.trim());
          });
        } else if (/^(?:KT\.|TM\.)\b/i.test(ln) && curSig.length) {
          signBlocks.push(curSig);
          curSig = [ln];
        } else {
          curSig.push(ln);
        }
      });
      if (curSig.length) signBlocks.push(curSig);

      const signGridHtml = signBlocks.length
        ? `<div class="doc-sign-grid">${signBlocks
            .map((blk) => {
              const last = blk[blk.length - 1] || '';
              const roles = blk.slice(0, -1);
              return `<div class="doc-sign-block">${roles.map((r) => `<div>${escapeHtml(r)}</div>`).join('')}<strong>${escapeHtml(last)}</strong></div>`;
            })
            .join('')}</div>`
        : '';

      const recHtml = parsed.recipients.length
        ? `
          <details class="doc-recipients-details">
            <summary>Nơi nhận (${parsed.recipients.length} cơ quan, đơn vị)</summary>
            <ul class="doc-recipients-list">${parsed.recipients.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>
          </details>
        `
        : '';

      const fnHtml = parsed.footnotes && parsed.footnotes.length
        ? `
          <details class="doc-recipients-details" open>
            <summary>Chú thích cuối trang (${parsed.footnotes.length})</summary>
            <div class="doc-footnotes-list">${parsed.footnotes.map((f) => `<p style="margin:4px 0;font-size:12.5px;line-height:1.5;">${highlightDocTextHtml(f, '', doc)}</p>`).join('')}</div>
          </details>
        `
        : '';

      html += `
        <footer class="doc-sign-card">
          ${parsed.adoptionLines.map((a) => `<p class="doc-sign-adoption">${escapeHtml(a)}</p>`).join('')}
          ${signGridHtml}
          ${recHtml}
          ${fnHtml}
        </footer>
      `;
    }

    return { html, matchedArticles };
  }

  function renderDocDetail(doc) {
    const parsed = parseStructuredLegalDoc(doc);
    state._currentParsedDoc = { doc, parsed };

    const isAnLeDoc = doc.docType === 'an_le';
    const isLegacyDoc = !isAnLeDoc && doc.lawEra === 'current_2015';
    const targetBadges = (doc.targetCodes || [])
      .map((tc) => {
        const lbl = getDocCodeEditionLabel(doc, tc);
        return isLegacyDoc
          ? `<span class="badge badge-legacy">Áp dụng ${escapeHtml(lbl)} · Đối chiếu 2026</span>`
          : `<span class="badge badge-guiding">Thi hành ${escapeHtml(lbl)}</span>`;
      })
      .join('');
    document.getElementById('detailBadges').innerHTML = `
      ${isAnLeDoc ? `<span class="badge badge-anle">${escapeHtml(doc.field || 'Án lệ')}</span>` : ''}
      <span class="code-pill-green">${escapeHtml(doc.officialCode || doc.code)}</span>
      <span class="badge badge-immediate">${escapeHtml(doc.badge || 'Đang có hiệu lực')}</span>
      ${targetBadges}
    `;
    document.getElementById('detailBreadcrumb').textContent = isAnLeDoc
      ? `${doc.officialCode || doc.code} · ${doc.field || 'Án lệ TANDTC'} · ${doc.issuingBody || 'Hội đồng Thẩm phán TANDTC'}`
      : `${doc.docTypeLabel || 'Văn bản triển khai thi hành'} · ${doc.issuingBody || 'Năm 2026'}`;
    document.getElementById('detailTitle').textContent = doc.title;
    document.getElementById('detailCompareBox').innerHTML = `<div class="compare-label">${isAnLeDoc ? 'Khái quát nội dung án lệ' : 'Tóm tắt văn bản'}</div><div>${escapeHtml(doc.subtitle || '')}</div>`;

    const uniqLinksMap = new Map();
    const rawLinks = Array.isArray(doc.guidingLinks) && doc.guidingLinks.length
      ? doc.guidingLinks.map((gl) => ({
          code: gl.targetCode,
          num: gl.articleId,
          citedNum: gl.citedArticleNum || '',
          citedEdition: gl.citedEdition || (isLegacyDoc ? getDocEditionForCode(doc, gl.targetCode) : '2026'),
          citedClause: gl.clause2026 || gl.citedClause || '',
          sectionAnchor: gl.sectionAnchor || '',
          mappedFromOld: Boolean(gl.mappedFromOld),
          sourceRef: gl.sourceRef || '',
          summary: gl.summary || ''
        }))
      : (doc.linkedArticles || []).map((la) => ({
          code: la.code,
          num: la.num,
          citedNum: la.citedNum || '',
          citedEdition: la.citedEdition || '2026',
          citedClause: '',
          sectionAnchor: '',
          mappedFromOld: false,
          sourceRef: la.label || '',
          summary: ''
        }));

    rawLinks.forEach((lnk) => {
      const k = `${lnk.code}:${lnk.num}:${lnk.citedNum || ''}`;
      if (!uniqLinksMap.has(k)) {
        uniqLinksMap.set(k, {
          code: lnk.code,
          num: lnk.num,
          citedNum: lnk.citedNum,
          citedEdition: lnk.citedEdition,
          mappedFromOld: lnk.mappedFromOld,
          clauses: lnk.citedClause && lnk.citedClause !== 'Toàn điều' ? [lnk.citedClause] : [],
          anchors: lnk.sectionAnchor && lnk.sectionAnchor !== 'Toàn văn' ? [lnk.sectionAnchor] : [],
          refs: lnk.sourceRef ? [lnk.sourceRef] : [],
          summary: lnk.summary
        });
      } else {
        const cur = uniqLinksMap.get(k);
        if (lnk.sourceRef && !cur.refs.includes(lnk.sourceRef)) cur.refs.push(lnk.sourceRef);
        if (lnk.citedClause && lnk.citedClause !== 'Toàn điều' && !cur.clauses.includes(lnk.citedClause)) cur.clauses.push(lnk.citedClause);
        if (lnk.sectionAnchor && lnk.sectionAnchor !== 'Toàn văn' && !cur.anchors.includes(lnk.sectionAnchor)) cur.anchors.push(lnk.sectionAnchor);
      }
    });
    const uniqLinks = Array.from(uniqLinksMap.values());

    const tabsEl = document.getElementById('detailTabs');
    tabsEl.querySelector('[data-tab="changes"]').hidden = false;
    tabsEl.querySelector('[data-tab="guiding"]').hidden = true;
    if (state.detailTab === 'guiding') state.detailTab = 'content';
    tabsEl.querySelector('[data-tab="content"]').textContent = 'Toàn văn';
    tabsEl.querySelector('[data-tab="changes"]').textContent =
      doc.tableRows && doc.tableRows.length
        ? `Danh mục (${doc.tableRows.length})`
        : `Điều liên quan (${uniqLinks.length})`;
    tabsEl.querySelector('[data-tab="notes"]').textContent = 'Thông tin & Lưu ý';

    // Build In-Document Toolbar + TOC Drawer when document has >= 2 articles/sections
    let toolbarHtml = '';
    let tocDrawerHtml = '';
    if (parsed.articles.length >= 2) {
      const selectGroups = [];
      let curGrp = null;
      parsed.articles.forEach((a) => {
        const gName = a.chapter || 'Nội dung văn bản';
        if (!curGrp || curGrp.name !== gName) {
          curGrp = { name: gName, items: [] };
          selectGroups.push(curGrp);
        }
        curGrp.items.push(a);
      });

      const optionsHtml = selectGroups
        .map((g) => {
          const opts = g.items
            .map((a) => `<option value="${a.id}">${escapeHtml(a.numLabel)}${a.title ? '. ' + escapeHtml(a.title.slice(0, 65)) : ''}</option>`)
            .join('');
          return selectGroups.length > 1 ? `<optgroup label="${escapeHtml(g.name)}">${opts}</optgroup>` : opts;
        })
        .join('');

      toolbarHtml = `
        <div class="doc-reader-toolbar" aria-label="Công cụ tra cứu trong văn bản">
          <div class="doc-toolbar-row">
            <input type="search" id="docInSearchInput" class="doc-in-search" placeholder="Tìm nhanh trong văn bản này...">
            <select id="docTocSelect" class="doc-toc-select" aria-label="Chuyển nhanh tới điều trong văn bản">
              <option value="">Nhảy tới điều (${parsed.articles.length})...</option>
              ${optionsHtml}
            </select>
            <button type="button" class="doc-toolbar-btn" id="docToggleTocBtn">📑 Mục lục</button>
            <button type="button" class="doc-toolbar-btn" id="docCollapseAllBtn" data-collapsed="0">Thu gọn</button>
            <span class="doc-search-stat" id="docSearchStat">${parsed.articles.length} mục</span>
          </div>
        </div>
      `;

      tocDrawerHtml = `
        <div class="doc-toc-drawer" id="docTocDrawer" hidden>
          ${selectGroups
            .map(
              (g) => `
                ${selectGroups.length > 1 ? `<div class="doc-toc-chap">${escapeHtml(g.name)}</div>` : ''}
                <div class="doc-toc-list">
                  ${g.items
                    .map(
                      (a) => `<button type="button" class="doc-toc-item" data-doc-jump="${a.id}"><span class="doc-toc-item-num">${escapeHtml(a.numLabel)}</span><span>${escapeHtml(a.title || '')}</span></button>`
                    )
                    .join('')}
                </div>
              `
            )
            .join('')}
        </div>
      `;
    }

    const headerHtml = renderStructuredDocHeader(doc, parsed);
    const initialRender = renderStructuredDocBody(doc, parsed, '');
    document.getElementById('panel-content').innerHTML = `
      ${headerHtml}
      ${toolbarHtml}
      ${tocDrawerHtml}
      <div id="docStructuredBody" class="legal-body">${initialRender.html}</div>
    `;

    // Wire live in-document search, TOC jump, TOC drawer & collapse-all
    const inSearch = document.getElementById('docInSearchInput');
    const tocSelect = document.getElementById('docTocSelect');
    const tocBtn = document.getElementById('docToggleTocBtn');
    const tocDrawer = document.getElementById('docTocDrawer');
    const collapseBtn = document.getElementById('docCollapseAllBtn');
    const statEl = document.getElementById('docSearchStat');
    const bodyEl = document.getElementById('docStructuredBody');

    if (inSearch && bodyEl) {
      const applyFilter = () => {
        const qVal = inSearch.value;
        const res = renderStructuredDocBody(doc, parsed, qVal);
        bodyEl.innerHTML = res.html;
        if (statEl) {
          statEl.textContent = qVal.trim()
            ? `Khớp ${res.matchedArticles} / ${parsed.articles.length} mục`
            : `${parsed.articles.length} mục`;
        }
      };
      let t = null;
      inSearch.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(applyFilter, 60);
      });
      inSearch.addEventListener('search', applyFilter);
      inSearch.addEventListener('change', applyFilter);
    }
    if (tocSelect) {
      tocSelect.addEventListener('change', () => {
        const targetId = tocSelect.value;
        if (!targetId) return;
        const card = document.getElementById(targetId);
        if (card) {
          card.classList.remove('is-collapsed');
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }
    if (tocBtn && tocDrawer) {
      tocBtn.addEventListener('click', () => {
        tocDrawer.hidden = !tocDrawer.hidden;
        tocBtn.classList.toggle('is-active', !tocDrawer.hidden);
      });
    }
    if (collapseBtn && bodyEl) {
      collapseBtn.addEventListener('click', () => {
        const nextCollapsed = collapseBtn.dataset.collapsed !== '1';
        collapseBtn.dataset.collapsed = nextCollapsed ? '1' : '0';
        collapseBtn.textContent = nextCollapsed ? 'Mở rộng tất cả' : 'Thu gọn các điều';
        bodyEl.querySelectorAll('.doc-article-card').forEach((card) => {
          card.classList.toggle('is-collapsed', nextCollapsed);
        });
      });
    }

    // Tab 2: Danh mục bảng (Phụ lục) OR Điều liên quan được nhóm theo từng Bộ luật
    if (doc.tableRows && doc.tableRows.length) {
      const qInit = state.query.trim();
      const qInitNorm = stripAccents(qInit);
      const hasRowMatch = qInitNorm
        ? doc.tableRows.some((r) => stripAccents(r.content.replace(/[*~]/g, '') + ' ' + r.ref).includes(qInitNorm))
        : false;
      const seedFilter = hasRowMatch ? qInit : '';
      document.getElementById('panel-changes').innerHTML = `
        <input type="search" class="doc-table-filter" id="plTableFilter" placeholder="Lọc nhanh trong bảng (ví dụ: trộm cắp, 156, PCCC, đánh bạc)...">
        <div id="plTableRows"></div>
      `;
      const filterInput = document.getElementById('plTableFilter');
      filterInput.value = seedFilter;
      renderPhuLucRows(doc.tableRows, seedFilter);
      filterInput.addEventListener('input', () => renderPhuLucRows(doc.tableRows, filterInput.value));
    } else if (uniqLinks.length) {
      const byLaw = new Map();
      uniqLinks.forEach((lnk) => {
        if (!byLaw.has(lnk.code)) byLaw.set(lnk.code, []);
        byLaw.get(lnk.code).push(lnk);
      });
      const LAW_FULL_NAMES = {
        blhs: 'Bộ luật Hình sự 2026',
        bltths: 'Bộ luật Tố tụng hình sự 2026',
        cqdt: 'Luật Tổ chức CQĐT hình sự 2026',
        xlvphc: 'Luật Xử lý vi phạm hành chính 2026'
      };
      const buildLinkedGroupsHtml = () =>
        Array.from(byLaw.entries())
          .map(([code, items]) => {
            const ed = getDocEditionForCode(doc, code);
            const oldLbl = getDocCodeEditionLabel(doc, code);
            const lawTitle =
              ed !== '2026'
                ? `${oldLbl} → Quy đổi đối chiếu ${LAW_FULL_NAMES[code] || code.toUpperCase()}`
                : LAW_FULL_NAMES[code] || (CODE_META[code] ? CODE_META[code].title : code.toUpperCase());
            const ds = getDataset(code);
            const dsMap = new Map(ds.map((x) => [String(x.id), x]));
            const rowsHtml = items
              .map((lnk) => {
                const artObj = dsMap.get(String(lnk.num));
                const cleanNum = String(lnk.num).replace(/^old_/, '');
                const artName = artObj ? artObj.title : '';
                let titleHtml = '';
                if (lnk.citedEdition && lnk.citedEdition !== '2026' && lnk.citedNum) {
                  const mapBadge =
                    lnk.citedNum !== cleanNum
                      ? `<span class="badge badge-legacy">Đ.${escapeHtml(lnk.citedNum)} ${escapeHtml(oldLbl)}</span> <span style="color:var(--muted);">→</span> <span class="badge badge-guiding">Đ.${escapeHtml(cleanNum)} (${escapeHtml(CODE_META[code] ? CODE_META[code].title : code.toUpperCase())})</span>`
                      : `<span class="badge badge-legacy">Đ.${escapeHtml(lnk.citedNum)} ${escapeHtml(oldLbl)}</span> <span class="badge badge-guiding">Giữ nguyên Đ.${escapeHtml(cleanNum)}</span>`;
                  titleHtml = `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:3px;">${mapBadge}</div><div class="doc-linked-item-title">${escapeHtml(artName || `Điều ${cleanNum}`)}</div>`;
                } else {
                  const titleText = artObj ? `${artObj.label}. ${artObj.title}` : `Điều ${cleanNum}`;
                  titleHtml = `<div class="doc-linked-item-title">${escapeHtml(titleText)}</div>`;
                }
                const refsText = lnk.refs.length ? `Hướng dẫn tại: ${lnk.refs.slice(0, 3).join(' · ')}${lnk.refs.length > 3 ? ` (+${lnk.refs.length - 3})` : ''}` : '';
                const clausesBadge = lnk.clauses && lnk.clauses.length
                  ? `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px;">${lnk.clauses.slice(0, 4).map((cl) => `<span class="badge badge-clause-target">${escapeHtml(cl)}</span>`).join('')}</div>`
                  : '';
                const btnLabel = lnk.citedEdition && lnk.citedEdition !== '2026' ? `Đối chiếu Đ.${cleanNum} →` : 'Xem điều luật →';
                return `
                  <div class="doc-linked-item">
                    <div class="doc-linked-item-main">
                      ${titleHtml}
                      ${clausesBadge}
                      ${refsText ? `<div class="doc-linked-item-ref">${escapeHtml(refsText)}</div>` : ''}
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;">
                      ${lnk.anchors && lnk.anchors.length ? `<button type="button" class="tool-chip" data-doc-jump-in-self="${escapeHtml(lnk.anchors[0])}" style="padding:5px 9px;font-size:12px;">Xem ${escapeHtml(lnk.anchors[0])}</button>` : ''}
                      <button type="button" class="jump-art-btn" data-jump-code="${escapeHtml(lnk.code)}" data-jump-id="${escapeHtml(lnk.num)}" data-jump-tab="guiding">${escapeHtml(btnLabel)}</button>
                    </div>
                  </div>
                `;
              })
              .join('');
            return `
              <div class="doc-linked-group">
                <div class="doc-linked-group-title">${escapeHtml(lawTitle)} (${items.length} điều)</div>
                ${rowsHtml}
              </div>
            `;
          })
          .join('');

      document.getElementById('panel-changes').innerHTML = buildLinkedGroupsHtml();
      const missingCodes = Array.from(byLaw.keys()).filter((c) => !getDataset(c).length);
      if (missingCodes.length) {
        Promise.all(missingCodes.map((c) => ensureCodeLoaded(c))).then(() => {
          if (state.selectedId === doc.id) {
            document.getElementById('panel-changes').innerHTML = buildLinkedGroupsHtml();
          }
        });
      }
    } else {
      document.getElementById('panel-changes').innerHTML = `
        <div class="note-card">
          <h4>Phạm vi gắn kết cấp văn bản</h4>
          <p style="margin:0;font-size:14px;color:var(--muted);">Văn bản này hướng dẫn chung cho <strong>${escapeHtml((doc.targetCodes || []).map((c) => getDocCodeEditionLabel(doc, c)).join(', ') || 'hệ thống pháp luật')}</strong>${isLegacyDoc ? ' (tham khảo chuyển tiếp sang Luật 2026)' : ''} mà không tách riêng từng điều khoản viện dẫn. Xem toàn văn theo cấu trúc chương/điều ở thẻ <strong>Toàn văn</strong>.</p>
        </div>
      `;
    }

    // Tab 3: Structured Legal Properties Table + Practical Application Note
    const effDisplay = doc.effectiveDate
      ? doc.effectiveDate.split('-').reverse().join('/')
      : (doc.applyDate || doc.badge || 'Đang có hiệu lực');
    const issuedDisplay = doc.issuedDate
      ? doc.issuedDate.split('-').reverse().join('/')
      : parsed.issuedPlaceDate || '—';
    const statusLabel = doc.effectiveStatus === 'upcoming' ? 'Sắp có hiệu lực' : 'Đang có hiệu lực áp dụng';
    const targetsDisplay = (doc.targetCodes || [])
      .map((c) => getDocCodeEditionLabel(doc, c))
      .join('; ') || (isAnLeDoc ? doc.field || 'Án lệ chuyên ngành' : '—');
    const eraDisplay = isAnLeDoc
      ? 'Án lệ TANDTC hiện hành (Nghị quyết 04/2019/NQ-HĐTP)'
      : isLegacyDoc
        ? 'Luật hiện hành (trước 01/3/2027) · Đã quy đổi số điều sang Luật 2026'
        : 'Triển khai trực tiếp Luật mới 2026';
    const citeStr = isAnLeDoc
      ? `${doc.officialCode || doc.code} — ${doc.title} (${doc.decisionText || doc.badge || 'Hội đồng Thẩm phán TANDTC'})`
      : `${doc.code} — ${doc.title} (${doc.issuingBody || 'Cơ quan có thẩm quyền'}, ${doc.badge || 'hiệu lực ' + effDisplay})`;

    const propsRowsHtml = isAnLeDoc
      ? `
          <tr><th>Số hiệu Án lệ</th><td><strong>${escapeHtml(doc.officialCode || doc.code || '—')}</strong></td></tr>
          <tr><th>Lĩnh vực pháp luật</th><td>${escapeHtml(doc.field || '—')}</td></tr>
          <tr><th>Cơ quan thông qua / công bố</th><td>${escapeHtml(doc.issuingBody || 'Hội đồng Thẩm phán TANDTC')}</td></tr>
          <tr><th>Quyết định công bố</th><td>${escapeHtml(doc.decisionText || (doc.decisionRef ? `QĐ ${doc.decisionRef}` : '—'))}</td></tr>
          <tr><th>Ngày bắt đầu áp dụng</th><td><strong>${escapeHtml(doc.applyDate || effDisplay)}</strong> (${escapeHtml(statusLabel)})</td></tr>
          <tr><th>Nguồn án lệ</th><td>${escapeHtml(doc.caseSource || '—')}</td></tr>
          <tr><th>Từ khóa trọng tâm</th><td>${escapeHtml(doc.keywords || '—')}</td></tr>
          <tr><th>Đối chiếu Bộ luật 2026</th><td>${escapeHtml(uniqLinks.length ? `${targetsDisplay} (${uniqLinks.length} điều liên kết)` : 'Thuộc lĩnh vực Dân sự / Hành chính / KDTM / LĐ')}</td></tr>
        `
      : `
          <tr><th>Số hiệu văn bản</th><td><strong>${escapeHtml(doc.code || '—')}</strong></td></tr>
          <tr><th>Loại văn bản</th><td>${escapeHtml(doc.docTypeLabel || 'Văn bản triển khai thi hành')}</td></tr>
          <tr><th>Đời luật áp dụng</th><td><strong>${escapeHtml(eraDisplay)}</strong></td></tr>
          <tr><th>Cơ quan ban hành</th><td>${escapeHtml(doc.issuingBody || '—')}</td></tr>
          <tr><th>Ngày ban hành</th><td>${escapeHtml(issuedDisplay)}</td></tr>
          <tr><th>Ngày có hiệu lực</th><td><strong>${escapeHtml(effDisplay)}</strong> (${escapeHtml(statusLabel)})</td></tr>
          <tr><th>Văn bản luật căn cứ</th><td>${escapeHtml(targetsDisplay)}</td></tr>
          <tr><th>Quy mô cấu trúc</th><td>${parsed.articles.length ? `${parsed.articles.length} điều / mục` : `${(doc.body || []).length} đoạn`}${uniqLinks.length ? ` · ${uniqLinks.length} điều luật liên kết` : ''}</td></tr>
        `;

    document.getElementById('panel-notes').innerHTML = `
      <table class="doc-props-table" aria-label="Thuộc tính văn bản pháp lý">
        <tbody>${propsRowsHtml}</tbody>
      </table>
      <div class="note-card note-card-urgent">
        <h4>${isAnLeDoc ? 'Khái quát tình huống & giải pháp pháp lý' : 'Lưu ý áp dụng thực tiễn'}</h4>
        <p style="margin:0 0 10px;font-size:14px;">${escapeHtml(doc.subtitle || '')}</p>
        <button type="button" class="tool-chip" data-copy-doc-cite="${escapeHtml(citeStr)}">📋 Sao chép trích dẫn chuẩn</button>
      </div>
    `;
  }

  function renderPhuLucRows(rows, query) {
    const q = stripAccents(query.trim());
    const filtered = q
      ? rows.filter((r) => stripAccents(r.content.replace(/[*~]/g, '') + ' ' + r.ref).includes(q))
      : rows;
    const container = document.getElementById('plTableRows');
    if (!filtered.length) {
      container.innerHTML = '<p style="color:var(--muted);padding:12px 0;">Không có mục nào khớp từ khóa.</p>';
      return;
    }
    container.innerHTML = filtered
      .map((r, i) => {
        const btns = (r.articles || [])
          .map((artNum) => `<button type="button" class="jump-art-btn" data-jump-code="blhs" data-jump-id="${escapeHtml(artNum)}">Xem Điều ${escapeHtml(artNum)} BLHS 2026 →</button>`)
          .join(' ');
        return `
          <div class="pl-row-card">
            <div class="pl-row-head">
              <strong style="color:var(--emerald-dark);font-size:13.5px;">Mục ${escapeHtml(r.stt || String(i + 1))} · ${escapeHtml(r.ref)}</strong>
              <div>${btns}</div>
            </div>
            <div class="pl-row-text">${formatRichLegalText(r.content)}</div>
          </div>
        `;
      })
      .join('');
  }

  function renderDetail() {
    const emptyEl = document.getElementById('detailEmpty');
    const contentEl = document.getElementById('detailContent');
    const activeCode = state.selectedCodeOverride || state.code;
    const data = getDataset(activeCode);
    const item = data.find((x) => x.id === state.selectedId);

    if (!item) {
      emptyEl.hidden = false;
      contentEl.hidden = true;
      document.body.classList.remove('is-detail-open');
      return;
    }

    emptyEl.hidden = true;
    contentEl.hidden = false;

    // Update bookmark & case-folder button states
    const bmBtn = document.getElementById('bookmarkArticleBtn');
    const bmIcon = document.getElementById('bookmarkStarIcon');
    const isBm = state.bookmarks.has(`${activeCode}:${item.id}`);
    bmBtn.classList.toggle('is-bookmarked', isBm);
    bmIcon.textContent = isBm ? '★' : '☆';

    const caseBtn = document.getElementById('addCaseArticleBtn');
    if (caseBtn && window.LuatInvestigatorTools) {
      const inCases = window.LuatInvestigatorTools.getCasesContaining(activeCode, item.id);
      caseBtn.classList.toggle('is-bookmarked', inCases.length > 0);
      caseBtn.title = inCases.length
        ? `Đang nằm trong ${inCases.length} hồ sơ vụ việc (${inCases.map((c) => c.name).join(', ')})`
        : 'Lưu điều này vào Hồ sơ vụ việc cá nhân';
    }
    state.diffCursor = -1;

    if (isDocLikeCode(activeCode)) {
      renderDocDetail(item);
      switchDetailTab(state.detailTab);
      return;
    }

    const meta = CODE_META[activeCode];
    const isStandaloneCode = activeCode === 'cqdt';
    const tabsEl = document.getElementById('detailTabs');
    const changesTab = tabsEl.querySelector('[data-tab="changes"]');
    const guidingTab = tabsEl.querySelector('[data-tab="guiding"]');
    changesTab.hidden = isStandaloneCode;
    guidingTab.hidden = false;
    if (isStandaloneCode && state.detailTab === 'changes') {
      state.detailTab = 'content';
    }

    const gEntries = getArticleGuidingEntries(activeCode, item.id);
    const oldContentTabLabel = activeCode === 'xlvphc' ? 'Nội dung 63/VBHN' : 'Nội dung 2015';
    tabsEl.querySelector('[data-tab="content"]').textContent = item.status === 'abolished' ? oldContentTabLabel : 'Nội dung 2026';
    changesTab.textContent = 'Thay đổi';
    guidingTab.textContent = gEntries.length ? `Hướng dẫn (${gEntries.length})` : 'Hướng dẫn';
    tabsEl.querySelector('[data-tab="notes"]').textContent = 'Lưu ý';

    const officialBadgeText = 'Thông qua 20/11/2026 · Hiệu lực 01/3/2027';

    document.getElementById('detailBadges').innerHTML = `
      <span class="code-pill-green">${item.status === 'abolished' ? meta.oldLabel : meta.pill}</span>
      ${item.status === 'official' ? `<span class="badge badge-official">${officialBadgeText}</span>` : ''}
      ${statusBadgeHtml(item, activeCode)}
    `;

    const crumbs = [item.part, item.chapter, item.section].filter(Boolean);
    document.getElementById('detailBreadcrumb').innerHTML = crumbs.map(escapeHtml).join('<br>');

    document.getElementById('detailTitle').textContent =
      item.status === 'abolished'
        ? `Điều ${item.num}. ${item.title}`
        : `${item.label}. ${item.title}`;

    let compareHtml = '';
    if (activeCode === 'cqdt') {
      compareHtml = `<div class="compare-label">Thông tin văn bản</div><div>Luật Tổ chức cơ quan điều tra hình sự số 35/2026/QH16 · Thay thế Luật số 99/2015/QH13 từ 01/3/2027</div>`;
    } else if (item.status === 'added') {
      const extra =
        Array.isArray(item.relatedOld) && item.relatedOld.length
          ? ` <span style="color:var(--muted)">(kế thừa/liên quan Điều ${item.relatedOld.map(escapeHtml).join(', Điều ')})</span>`
          : '';
      compareHtml = `<div class="compare-label">Đối chiếu ${meta.oldLabel}</div><div>Bổ sung mới hoàn toàn trong ${meta.pill}${extra}</div>`;
    } else if (item.status === 'abolished') {
      compareHtml = `<div class="compare-label">Tình trạng trong ${meta.pill}</div><div>${activeCode === 'xlvphc' ? 'Không còn quy định riêng trong văn bản năm 2026 (đã bãi bỏ hoặc chuyển quy định)' : 'Đã bị bãi bỏ (không quy định trong văn bản năm 2026)'}</div>`;
    } else {
      const extra =
        Array.isArray(item.relatedOld) && item.relatedOld.length
          ? ` <span style="color:var(--muted)">(và liên quan Điều ${item.relatedOld.map(escapeHtml).join(', Điều ')})</span>`
          : '';
      compareHtml = `<div class="compare-label">Đối chiếu ${meta.oldLabel}</div><div>Điều ${escapeHtml(item.oldNum)}. ${escapeHtml(item.oldTitle)}${extra}</div>`;
    }
    document.getElementById('detailCompareBox').innerHTML = compareHtml;

    if (item.status === 'abolished') {
      document.getElementById('panel-content').innerHTML = `
        <div class="note-card" style="background:#FEF2F2;border-color:#F5C6C4;margin-bottom:14px;">
          <h4 style="color:#9B1C1C;">${activeCode === 'xlvphc' ? `Điều luật đã bãi bỏ / không còn quy định riêng trong ${meta.pill}` : `Điều luật đã bị bãi bỏ trong ${meta.pill}`}</h4>
          <p style="margin:0;font-size:14px;">Dưới đây là toàn văn Điều ${escapeHtml(item.num)} của ${meta.oldLabel} để phục vụ tra cứu, đối chiếu và xử lý chuyển tiếp.</p>
        </div>
        <div class="legal-body">${formatBodyParagraphs(item.oldBody)}</div>
      `;
    } else {
      document.getElementById('panel-content').innerHTML = `<div class="legal-body">${formatBodyParagraphs(item.body, { code: activeCode, articleId: item.id, withClauseAnchors: true })}</div>`;
    }

    document.getElementById('panel-changes').innerHTML = isStandaloneCode ? '' : renderChangesPanel(item, meta, activeCode);
    document.getElementById('panel-guiding').innerHTML = renderGuidingPanel(item, meta, activeCode);
    document.getElementById('panel-notes').innerHTML = renderNotesPanel(item, meta, activeCode);

    const noteTa = document.getElementById('personalNoteInput');
    if (noteTa) {
      noteTa.addEventListener('input', () => {
        const nk = noteTa.dataset.noteKey;
        const val = noteTa.value;
        if (val.trim()) state.personalNotes[nk] = val;
        else delete state.personalNotes[nk];
        safeWriteStorage(STORAGE_KEYS.notes, JSON.stringify(state.personalNotes));
      });
    }

    switchDetailTab(state.detailTab);
  }

  function switchDetailTab(tabName) {
    state.detailTab = tabName;
    document.querySelectorAll('.detail-tab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabName);
    });
    ['content', 'changes', 'guiding', 'notes'].forEach((t) => {
      const panel = document.getElementById(`panel-${t}`);
      if (panel) {
        panel.hidden = t !== tabName;
        panel.classList.toggle('is-active', t === tabName);
      }
    });
  }

  function syncUrlHash(mode = 'replace') {
    try {
      const activeCode = state.selectedCodeOverride || state.code;
      const showItemHash = state.selectedId && (window.innerWidth >= 960 || document.body.classList.contains('is-detail-open'));
      const nextUrl = showItemHash
        ? `#${activeCode}/${state.selectedId}`
        : window.location.pathname + window.location.search;
      if (mode === 'push' && !window.AndroidBridge) {
        history.pushState({ luatDetail: true, code: activeCode, id: state.selectedId }, '', nextUrl);
      } else {
        history.replaceState(history.state, '', nextUrl);
      }
    } catch (e) {}
  }

  function openItem(id, pushHash = true, codeOverride = null) {
    const wasOpen = document.body.classList.contains('is-detail-open');
    if (window.innerWidth < 960 && !wasOpen) {
      state.savedScrollY = window.scrollY;
    }
    state.selectedId = id;
    state.selectedCodeOverride = codeOverride || null;
    if (window.innerWidth < 960) {
      document.body.classList.add('is-detail-open');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (pushHash) {
      syncUrlHash(window.innerWidth < 960 && !wasOpen ? 'push' : 'replace');
    }
    renderList();
    renderDetail();
  }

  function closeDetailMobile(fromPopState = false) {
    document.body.classList.remove('is-detail-open');
    window.scrollTo({ top: state.savedScrollY || 0, behavior: 'instant' });
    if (!fromPopState) {
      syncUrlHash('replace');
    }
  }

  async function selectCode(code, opts = {}) {
    await ensureCodeLoaded(code);
    state.code = code;
    state.selectedCodeOverride = null;
    state.filter = 'all';
    state.selectedChapter = '';
    state.immediateOnly = false;
    state.lawGuidingOnly = false;
    if (!opts.keepGlobal) state.globalSearch = false;
    if (code === 'cqdt' && state.detailTab === 'changes') {
      state.detailTab = 'content';
    }
    if (!opts.keepQuery) state.query = '';
    document.getElementById('searchInput').value = state.query;
    document.getElementById('clearSearchBtn').hidden = !state.query;

    document.querySelectorAll('.code-card').forEach((c) => {
      const active = c.dataset.code === code;
      c.classList.toggle('is-active', active);
      c.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    const data = getDataset(code);
    state.selectedId = opts.selectedId || (window.innerWidth >= 960 && data[0] ? data[0].id : null);
    if (!opts.selectedId) {
      document.body.classList.remove('is-detail-open');
    }
    if (!opts.skipHash) {
      syncUrlHash('replace');
    }

    renderSuggestions();
    renderFilterButtons();
    renderList();
    renderDetail();
  }

  function switchPage(page) {
    state.page = page;
    document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('is-active', b.dataset.page === page));
    document.getElementById('lookupPage').hidden = page !== 'lookup';
    document.getElementById('aboutPage').hidden = page !== 'about';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function exportComparisonWordDoc() {
    const activeCode = state.selectedCodeOverride || state.code;
    const item = getDataset(activeCode).find((x) => x.id === state.selectedId);
    if (!item) return;

    const meta = CODE_META[activeCode];
    const titleStr = isDocLikeCode(activeCode) ? item.title : `${item.label}. ${item.title}`;
    const newParas = (item.body || []).map((p) => `<p style="margin:0 0 6pt;text-align:justify;">${escapeHtml(p)}</p>`).join('');
    const oldParas = (item.oldBody || []).map((p) => `<p style="margin:0 0 6pt;text-align:justify;">${escapeHtml(p)}</p>`).join('');
    const gEntries = !isDocLikeCode(activeCode) ? getArticleGuidingEntries(activeCode, item.id) : [];
    const gHtml = gEntries.length
      ? `<h3>Văn bản hướng dẫn thi hành liên quan</h3><ul>${gEntries.map((ge) => `<li><strong>${escapeHtml(ge.doc.code)} (${escapeHtml(ge.link.sourceRef)}):</strong> ${escapeHtml(ge.link.summary)}</li>`).join('')}</ul>`
      : '';
    const pNote = state.personalNotes[`${activeCode}:${item.id}`];
    const pNoteHtml = pNote ? `<h3>Ghi chú nghiệp vụ cá nhân</h3><p>${escapeHtml(pNote)}</p>` : '';

    const compareSection =
      !isDocLikeCode(activeCode) && item.oldBody && item.oldBody.length
        ? `<table border="1" cellspacing="0" cellpadding="8" style="width:100%;border-collapse:collapse;font-family:'Times New Roman',serif;font-size:12pt;">
            <tr style="background:#FDF2F2;color:#8C0D14;font-weight:bold;">
              <td style="width:50%;">${escapeHtml(meta.oldLabel)} (Điều ${escapeHtml(item.oldNum || item.num)})</td>
              <td style="width:50%;">${escapeHtml(meta.pill)} (${escapeHtml(item.label)})</td>
            </tr>
            <tr>
              <td valign="top">${oldParas}</td>
              <td valign="top">${newParas || '<em>(Đã bãi bỏ / chuyển quy định)</em>'}</td>
            </tr>
          </table>`
        : newParas;

    const docHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${escapeHtml(titleStr)}</title></head>
      <body style="font-family:'Times New Roman',serif;font-size:13pt;line-height:1.5;">
        <p style="color:#555;font-size:11pt;margin:0;">PHIẾU TRA CỨU &amp; ĐỐI CHIẾU PHÁP LUẬT — ỨNG DỤNG TRA CỨU LUẬT 2026</p>
        <h2 style="margin:6pt 0 4pt;">${escapeHtml(titleStr)}</h2>
        <p style="margin:0 0 10pt;font-style:italic;color:#333;">${escapeHtml([item.part, item.chapter, item.section].filter(Boolean).join(' — '))}</p>
        ${compareSection}
        ${item.notes && item.notes.length ? `<h3>Đánh giá &amp; Lưu ý áp dụng</h3><ul>${item.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>` : ''}
        ${gHtml}
        ${pNoteHtml}
      </body></html>`;

    if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
      const plain = `${titleStr}\n\n${((item.status === 'abolished' ? item.oldBody : item.body) || []).join('\n')}`;
      window.AndroidBridge.shareText(`Phiếu đối chiếu: ${titleStr}`, plain);
      showToast('Đã mở chia sẻ nội dung phiếu đối chiếu');
      return;
    }

    const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Phieu_Doi_Chieu_${activeCode}_Dieu_${item.num || item.id}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Đã xuất phiếu đối chiếu (.doc)');
  }

  function renderTransitionSuggestions() {
    const sugBox = document.getElementById('transSuggestBox');
    if (!sugBox) return;
    const code = document.getElementById('transCodeSelect').value;
    const raw = document.getElementById('transArtInput').value.trim();
    const qNorm = stripAccents(raw.replace(/^điều\s*/i, ''));
    if (!qNorm || qNorm.length < 1) {
      sugBox.hidden = true;
      sugBox.innerHTML = '';
      return;
    }
    const ds = getDataset(code);
    const isNum = /^\d+[a-z]?$/i.test(qNorm);
    const hits = [];
    for (let i = 0; i < ds.length; i++) {
      const it = ds[i];
      if (isNum) {
        if (String(it.num || '').toLowerCase() === qNorm || String(it.oldNum || '').toLowerCase() === qNorm) {
          hits.push({ it, prio: String(it.num || '').toLowerCase() === qNorm ? 0 : 1 });
        }
      } else {
        const hay = stripAccents(`${it.num || ''} ${it.oldNum || ''} ${it.title || ''} ${it.oldTitle || ''}`);
        const toks = qNorm.split(/\s+/).filter(Boolean);
        if (toks.every((t) => hay.includes(t))) {
          const prio = stripAccents(it.title || '').includes(qNorm) ? 0 : 1;
          hits.push({ it, prio });
        }
      }
    }
    hits.sort((a, b) => a.prio - b.prio);
    const top = hits.slice(0, 7);
    if (!top.length || (isNum && top.length === 1 && String(top[0].it.num || '').toLowerCase() === qNorm)) {
      sugBox.hidden = true;
      sugBox.innerHTML = '';
      return;
    }
    sugBox.innerHTML = top
      .map(({ it }) => {
        const numLabel = it.status === 'abolished' ? `Đ.${it.num} (bãi bỏ)` : `Đ.${it.num}${it.oldNum && it.oldNum !== it.num ? ` (cũ ${it.oldNum})` : ''}`;
        return `<button type="button" class="trans-sug-item" data-trans-pick="${escapeHtml(String(it.num || it.id))}"><strong>${escapeHtml(numLabel)}</strong> — ${escapeHtml(it.title || '')}</button>`;
      })
      .join('');
    sugBox.hidden = false;
  }

  // Phase 3 + Group A: Statutory Effective-Date, Crime-Name & Favorability Evaluator
  function evaluateTransitionRule() {
    const code = document.getElementById('transCodeSelect').value;
    const rawInput = document.getElementById('transArtInput').value.trim();
    const rawArt = rawInput.replace(/^điều\s*/i, '');
    const actDate = document.getElementById('transActDate').value || '2026-12-10';
    const stage = document.getElementById('transStageSelect').value;
    const box = document.getElementById('transitionResultBox');

    const k8OldSet = new Set([
      '189','192','193','194','195','198','200','206','211','217',
      '220','225','226','235','285','286','287','288','289','290',
      '291','302','306','313','317','320','389','390'
    ]);
    const dpNew = new Set(['95', '124', '237', '410', '411']);
    const dpOld = new Set(['112', '142', '251', '422', '423']);
    const abOld = new Set(['183', '361', '362']);

    const ds = getDataset(code);
    const qNorm = stripAccents(rawArt);
    let matchedItem = null;
    if (qNorm) {
      matchedItem =
        ds.find((x) => String(x.num || '').toLowerCase() === qNorm && x.status !== 'abolished') ||
        ds.find((x) => String(x.oldNum || '').toLowerCase() === qNorm && x.status !== 'abolished') ||
        ds.find((x) => String(x.num || '').toLowerCase() === qNorm) ||
        ds.find((x) => String(x.oldNum || '').toLowerCase() === qNorm) ||
        ds.find((x) => stripAccents(x.title || '').includes(qNorm)) ||
        ds.find((x) => {
          const toks = qNorm.split(/\s+/).filter(Boolean);
          const hay = stripAccents(`${x.title || ''} ${x.oldTitle || ''}`);
          return toks.length >= 2 && toks.every((t) => hay.includes(t));
        });
    }

    const effectiveArtNum = matchedItem ? String(matchedItem.num || '') : rawArt;
    const bullets = [];
    let headline = '';

    if (code === 'blhs') {
      const isAfterEff = actDate >= '2027-03-01';
      if (isAfterEff) {
        headline = 'Áp dụng Bộ luật Hình sự năm 2026 (Luật số 36/2026/QH16)';
        bullets.push('Căn cứ khoản 1 Điều 1 Nghị quyết 54/2026/QH16: Hành vi thực hiện từ 00h00 ngày 01/3/2027 áp dụng thống nhất theo BLHS năm 2026.');
        if (effectiveArtNum === '304' || (matchedItem && matchedItem.id === '304')) {
          bullets.push('Lưu ý riêng điểm a khoản 4 Điều 304 (PCCC): Nếu công trình đã đưa vào sử dụng trước 01/7/2025 thuộc khoản 6 Điều 55 Luật PCCC&CNCH số 55/2024/QH15 thì thời điểm bắt đầu áp dụng là từ 00h00 ngày 01/7/2028 (điểm b khoản 9 Điều 1 NQ 54).');
        }
      } else {
        headline = 'Hành vi trước 01/3/2027 — Áp dụng nguyên tắc có lợi & Quy định chuyển tiếp NQ 54/2026/QH16';
        if (dpNew.has(rawArt) || dpOld.has(rawArt) || (matchedItem && dpNew.has(matchedItem.id))) {
          bullets.push('⚡ ÁP DỤNG NGAY TỪ 03/12/2026 (Điểm a, b khoản 11 Điều 1 NQ 54): Tội danh này đã bỏ hình phạt tử hình — KHÔNG áp dụng hình phạt tử hình khi xét xử; nếu đã tuyên tử hình trước ngày công bố mà chưa thi hành thì không thi hành và Chánh án TANDTC chuyển thành tù chung thân.');
        }
        if (abOld.has(rawArt) || (matchedItem && matchedItem.status === 'abolished' && abOld.has(matchedItem.num))) {
          bullets.push('⚡ ÁP DỤNG NGAY TỪ 03/12/2026 (Điểm c, d khoản 11 Điều 1 NQ 54): Tội danh đã được bãi bỏ — không khởi tố; nếu đang điều tra, truy tố, xét xử thì phải đình chỉ; miễn chấp hành hình phạt và coi là không có án tích.');
        }
        if (rawArt === '113' || (matchedItem && matchedItem.id === 'old_113')) {
          bullets.push('⚠️ NGOẠI LỆ KHOẢN 7 ĐIỀU 1 NQ 54 (Điều 113 BLHS 2015): Nếu đang điều tra, truy tố, xét xử hoặc đang chấp hành án thì tiếp tục áp dụng BLHS 2015; nếu phát hiện sau 01/3/2027 thì xử lý theo tội danh tương ứng của BLHS 2026.');
        }
        const checkOldNum = matchedItem ? String(matchedItem.oldNum || '') : rawArt;
        if (k8OldSet.has(rawArt) || k8OldSet.has(checkOldNum)) {
          if (stage === 'pending_before_eff') {
            bullets.push(`⚠️ NGOẠI LỆ KHOẢN 8 ĐIỀU 1 NQ 54 (Điều ${checkOldNum || rawArt} BLHS 2015): Vụ án đã khởi tố, đang điều tra, truy tố, xét xử mà đến 00h00 ngày 01/3/2027 chưa kết thúc thì TIẾP TỤC áp dụng BLHS 2015 để xử lý.`);
          } else {
            bullets.push(`Căn cứ đoạn 2 khoản 8 Điều 1 NQ 54: Hành vi thuộc Điều ${checkOldNum || rawArt} BLHS 2015 xảy ra trước 01/3/2027 nhưng sau 01/3/2027 mới bị phát hiện thì áp dụng BLHS 2026 (trừ trường hợp BLHS 2015 có lợi hơn).`);
          }
        }
        if (stage === 'final_judgment') {
          bullets.push('Căn cứ khoản 5 Điều 1 NQ 54: Đã có bản án, quyết định có hiệu lực pháp luật trước 01/3/2027 thì không căn cứ vào nội dung khác của BLHS 2026 để kháng nghị giám đốc thẩm (trừ các trường hợp miễn/chuyển hình phạt tại khoản 11 Điều 1).');
        } else {
          bullets.push('Căn cứ khoản 2, 3, 6 Điều 1 NQ 54: Áp dụng quy định BLHS 2015 đối với hành vi trước 01/3/2027, TRỪ trường hợp BLHS 2026 xóa bỏ tội phạm, thu hẹp TNHS, nâng định lượng hoặc quy định hình phạt nhẹ hơn / có lợi hơn (kèm Phụ lục I & Phụ lục II Công văn 732/TANDTC-PC).');
        }
      }
    } else if (code === 'bltths') {
      if (['111', '112', '113', '114', '115', '116', '117'].includes(effectiveArtNum)) {
        headline = '⚡ Áp dụng NGAY từ ngày công bố 03/12/2026 (Khoản 2 Điều 1 NQ 60/2026/QH16)';
        bullets.push('Thực hiện ngay từ 03/12/2026 đối với điểm đ khoản 3 Điều 111 và các điều 112–117 BLTTHS 2026 về xử lý sớm vật chứng, tài sản (kể cả tài sản số, tiền, tài sản phong tỏa) theo hướng dẫn tại Mục II Công văn 732/TANDTC-PC.');
      } else if (effectiveArtNum === '134') {
        headline = '📅 Hiệu lực riêng từ ngày 01/01/2028 (Khoản 2 Điều 526 BLTTHS 2026)';
        bullets.push('Biện pháp ngăn chặn giám sát điện tử (Điều 134 BLTTHS 2026) có hiệu lực thi hành từ ngày 01/01/2028.');
      } else {
        headline = actDate >= '2027-03-01'
          ? 'Áp dụng Bộ luật Tố tụng hình sự năm 2026 (từ 01/3/2027)'
          : 'Áp dụng BLTTHS 2015 đến trước 01/3/2027 (trừ Điều 111–117 áp dụng ngay từ 03/12/2026)';
        bullets.push('Hiệu lực chung của BLTTHS số 50/2026/QH16 bắt đầu từ ngày 01/3/2027 (khoản 1 Điều 526 & Điều 1 NQ 60/2026/QH16).');
        bullets.push('Tố tụng điện tử và hồ sơ vụ án điện tử được bảo đảm thực hiện thống nhất trên toàn quốc trước ngày 31/12/2028 (Điều 2 NQ 60/2026/QH16).');
      }
    } else if (code === 'cqdt') {
      headline = actDate >= '2027-03-01'
        ? 'Áp dụng Luật Tổ chức cơ quan điều tra hình sự số 35/2026/QH16'
        : 'Trước 01/3/2027: Áp dụng Luật Tổ chức CQĐT hình sự số 99/2015/QH13';
      bullets.push('Căn cứ Điều 53 & Điều 54 Luật số 35/2026/QH16: Luật có hiệu lực từ ngày 01/3/2027 (mô hình CQĐT CAND 02 cấp Bộ và tỉnh, phân công Trưởng/Phó Trưởng Công an cấp xã thực hiện thẩm quyền điều tra theo quy định).');
    } else if (code === 'xlvphc') {
      if (effectiveArtNum === '9' || effectiveArtNum === '11') {
        headline = '⚡ Áp dụng NGAY từ ngày công bố (Khoản 1 Điều 131 Luật XLVPHC 40/2026/QH16)';
        bullets.push('Các tình tiết giảm nhẹ mới tại Điều 9 và các trường hợp không xử phạt vi phạm hành chính mới tại Điều 11 của Luật số 40/2026/QH16 được áp dụng ngay kể từ ngày Luật được công bố.');
      } else if (stage === 'enforcing_admin' && actDate < '2028-01-01') {
        headline = 'Tiếp tục áp dụng Luật XLVPHC số 15/2012/QH13 (63/VBHN-VPQH)';
        bullets.push('Căn cứ Điều 131 Luật số 40/2026/QH16: Quyết định xử phạt đang trong quá trình cưỡng chế hoặc giải quyết khiếu nại trước ngày 01/01/2028 thì tiếp tục thực hiện theo quy định của Luật số 15/2012/QH13.');
      } else {
        headline = actDate >= '2028-01-01'
          ? 'Áp dụng Luật Xử lý vi phạm hành chính số 40/2026/QH16 (từ 01/01/2028)'
          : 'Trước 01/01/2028: Áp dụng Luật hiện hành (63/VBHN-VPQH), riêng tình tiết có lợi mới tại Đ.9, Đ.11 áp dụng ngay';
        bullets.push('Hiệu lực chung của Luật XLVPHC số 40/2026/QH16 bắt đầu từ ngày 01/01/2028 (Điều 130). Đối với hành vi xảy ra trước 01/01/2028 mà sau đó mới phát hiện hoặc đang xem xét ra quyết định xử phạt thì áp dụng Luật 40/2026/QH16 nếu không quy định trách nhiệm pháp lý hoặc quy định trách nhiệm pháp lý nhẹ hơn (khoản 2 Điều 131).');
      }
    }

    const penaltyInsightHtml = (code === 'blhs' && matchedItem && window.LuatInvestigatorTools)
      ? window.LuatInvestigatorTools.getTransitionPenaltyInsight(matchedItem, actDate, stage)
      : '';

    const jumpBtnHtml = matchedItem
      ? `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="jump-art-btn" id="transJumpArtBtn" data-jump-code="${code}" data-jump-id="${escapeHtml(matchedItem.id)}" data-jump-tab="notes">Mở ${escapeHtml(matchedItem.label || `Điều ${matchedItem.num}`)} (${escapeHtml(matchedItem.title)}) →</button>
          ${code !== 'cqdt' ? `<button type="button" class="tool-chip" data-jump-code="${code}" data-jump-id="${escapeHtml(matchedItem.id)}" data-jump-tab="changes">⚖️ Đối chiếu từ 2015 ↔ 2026</button>` : ''}
        </div>`
      : '';

    box.innerHTML = `
      <h4>${escapeHtml(headline)}</h4>
      ${penaltyInsightHtml}
      <ul class="note-list">
        ${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
      </ul>
      ${jumpBtnHtml}
    `;
  }

  function renderOtaPerLawStats() {
    const container = document.getElementById('otaPerLawStats');
    if (!container) return;
    const rows = ['blhs', 'bltths', 'cqdt', 'xlvphc'].map((c) => {
      const m = CODE_META[c];
      const allEntries = guidingIndex.byCode[c] || [];
      const docsOnly = allEntries.filter((d) => d.docType !== 'an_le');
      const anLeOnly = allEntries.filter((d) => d.docType === 'an_le');
      const parts = [];
      if (docsOnly.length) parts.push(docsOnly.map((d) => d.code).join(', '));
      if (anLeOnly.length) parts.push(`${anLeOnly.length} Án lệ TANDTC (${anLeOnly.map((a) => a.officialCode || a.code).slice(0, 4).join(', ')}${anLeOnly.length > 4 ? ', …' : ''})`);
      const summary = parts.length ? parts.join(' + ') : 'Theo dõi tự động VBQPPL mới';
      return `<div class="source-item"><strong>${escapeHtml(m.title)} (${docsOnly.length} VB, ${anLeOnly.length} Án lệ):</strong> ${escapeHtml(summary)}</div>`;
    });
    container.innerHTML = rows.join('');
  }

  async function openXrefPreview(targetCode, targetId, edition) {
    await ensureCodeLoaded(targetCode);
    const ds = getDataset(targetCode);
    const meta = CODE_META[targetCode];
    let item = null;
    let isLegacyLookup = Boolean(edition && edition !== '2026' && !isDocLikeCode(targetCode));

    if (isLegacyLookup) {
      item =
        ds.find((x) => String(x.oldNum || '') === String(targetId) && x.status !== 'abolished') ||
        ds.find((x) => String(x.oldNum || '') === String(targetId)) ||
        ds.find((x) => Array.isArray(x.relatedOld) && x.relatedOld.some((r) => String(r) === String(targetId)));
      if (!item) {
        showToast(`Điều ${targetId} (${meta ? meta.oldLabel : edition}) chưa có bản quy đổi trực tiếp trong cơ sở dữ liệu 2026`);
        return;
      }
    } else {
      item = ds.find((x) => x.id === targetId || String(x.num || '') === targetId);
      if (!item) {
        showToast('Không tìm thấy điều luật viện dẫn');
        return;
      }
    }

    state.xrefTarget = { code: targetCode, id: item.id };
    if (isLegacyLookup) {
      const sameNum = String(item.num || '') === String(targetId) && item.status !== 'abolished';
      document.getElementById('xrefModalTitle').textContent = sameNum
        ? `Điều ${targetId} ${meta.oldLabel} (giữ nguyên tại ${meta.pill}) — ${item.title}`
        : `Điều ${targetId} ${meta.oldLabel} → tương ứng ${item.label} ${meta.pill}: ${item.title}`;
      const paras = (item.oldBody && item.oldBody.length) ? item.oldBody : item.body;
      const bannerHtml = `
        <div class="doc-era-notice" style="margin-bottom:12px;">
          Đang hiển thị nội dung gốc <strong>Điều ${escapeHtml(targetId)} ${escapeHtml(meta.oldLabel)}</strong> được văn bản viện dẫn.${sameNum ? '' : ` Tại <strong>${escapeHtml(meta.pill)}</strong>, nội dung này chuyển sang <strong>${escapeHtml(item.label)}</strong>.`} Nhấn nút bên dưới để mở toàn bộ bảng đối chiếu cũ/mới.
        </div>
      `;
      document.getElementById('xrefModalBody').innerHTML = bannerHtml + formatBodyParagraphs((paras || []).slice(0, 18));
    } else {
      document.getElementById('xrefModalTitle').textContent = isDocLikeCode(targetCode)
        ? `${item.officialCode || item.code} — ${item.title}`
        : `${meta.pill} — ${item.label}. ${item.title}`;
      const paras = targetCode === 'anle'
        ? ['IV. Nội dung án lệ', ...(item.holding || []), 'I. Khái quát nội dung của án lệ', ...(item.overview || [])]
        : (item.status === 'abolished' ? item.oldBody : item.body);
      document.getElementById('xrefModalBody').innerHTML = formatBodyParagraphs((paras || []).slice(0, 18));
    }
    document.getElementById('xrefModal').hidden = false;
  }

  function closeAllModals() {
    let closed = false;
    ['readingModal', 'transitionModal', 'penaltyLimitModal', 'caseFoldersModal', 'addToCaseModal', 'otaModal', 'xrefModal', 'installModal'].forEach((mid) => {
      const m = document.getElementById(mid);
      if (m && !m.hidden) {
        m.hidden = true;
        closed = true;
      }
    });
    return closed;
  }

  function initEvents() {
    // Nav tabs
    document.querySelectorAll('.nav-link').forEach((btn) => {
      btn.addEventListener('click', () => switchPage(btn.dataset.page));
    });
    document.getElementById('brandBtn').addEventListener('click', () => {
      switchPage('lookup');
      closeDetailMobile(false);
    });
    document.getElementById('backToLookupFromAbout').addEventListener('click', () => switchPage('lookup'));

    // Code selector cards
    document.querySelectorAll('.code-card').forEach((btn) => {
      btn.addEventListener('click', () => selectCode(btn.dataset.code));
    });

    // Search form & live search
    const searchInput = document.getElementById('searchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    let searchTimer = null;
    searchInput.addEventListener('input', () => {
      clearBtn.hidden = !searchInput.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.query = searchInput.value;
        renderList();
      }, 120);
    });
    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearBtn.hidden = true;
      state.query = '';
      renderList();
      searchInput.focus();
    });
    document.getElementById('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.query = searchInput.value;
      recordSearchHistory(state.query);
      renderList();
      if (state.globalSearch) {
        searchInput.blur();
        return;
      }
      const items = getFilteredItems();
      if (items.length === 1) {
        openItem(items[0].id, true, state.lawGuidingOnly ? (items[0].docType === 'an_le' ? 'anle' : 'docs') : null);
      } else if (items.length > 1) {
        const qNorm = stripAccents(state.query.trim());
        const m = qNorm.match(/^(?:dieu\s*)?(\d+[a-z]?)$/i);
        if (m) {
          const target = m[1].toLowerCase();
          // Ưu tiên khớp đúng số điều hiện hành (2026) trước, sau đó mới tới số điều cũ (2015) / số hiệu văn bản
          const hit =
            items.find((x) => String(x.num || '').toLowerCase() === target) ||
            items.find((x) => String(x.oldNum || '').toLowerCase() === target) ||
            items.find((x) => x.code && stripAccents(x.code).includes(target));
          if (hit) openItem(hit.id, true, state.lawGuidingOnly ? (hit.docType === 'an_le' ? 'anle' : 'docs') : null);
        }
      }
      searchInput.blur();
    });

    // Global search & Bookmarks toggles
    document.getElementById('globalSearchToggle').addEventListener('click', async () => {
      state.globalSearch = !state.globalSearch;
      if (state.globalSearch) {
        state.lawGuidingOnly = false;
        await ensureAllCodesLoaded();
      }
      renderFilterButtons();
      renderList();
    });

    document.getElementById('bookmarksToggleBtn').addEventListener('click', async () => {
      state.bookmarksOnly = !state.bookmarksOnly;
      if (state.bookmarksOnly) {
        await ensureAllCodesLoaded();
      }
      updateBookmarkCounter();
      renderList();
    });

    // Per-law guiding docs toggle
    document.getElementById('lawGuidingToggleBtn').addEventListener('click', () => {
      state.lawGuidingOnly = !state.lawGuidingOnly;
      renderFilterButtons();
      renderList();
    });

    // Suggestions & Recent Search History
    document.getElementById('suggestionChips').addEventListener('click', (e) => {
      const btn = e.target.closest('.suggestion-chip');
      if (!btn) return;
      const val = btn.dataset.suggest;
      searchInput.value = val;
      clearBtn.hidden = false;
      state.query = val;
      recordSearchHistory(val);
      renderList();
    });
    const histChips = document.getElementById('searchHistoryChips');
    if (histChips) {
      histChips.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-history-query]');
        if (!btn) return;
        const val = btn.dataset.historyQuery;
        searchInput.value = val;
        clearBtn.hidden = false;
        state.query = val;
        renderList();
      });
    }
    const clrHistBtn = document.getElementById('clearSearchHistoryBtn');
    if (clrHistBtn) {
      clrHistBtn.addEventListener('click', () => {
        state.searchHistory = [];
        safeWriteStorage(STORAGE_KEYS.searchHistory, '[]');
        renderSearchHistory();
      });
    }

    // Filter cards
    document.getElementById('filterGrid').addEventListener('click', (e) => {
      const card = e.target.closest('.filter-card');
      if (!card) return;
      state.filter = card.dataset.filter;
      renderFilterButtons();
      renderList();
    });

    // Immediate toggle
    document.getElementById('immediateToggleBtn').addEventListener('click', () => {
      state.immediateOnly = !state.immediateOnly;
      renderList();
    });

    // Chapter filter
    document.getElementById('chapterJumpSelect').addEventListener('change', (e) => {
      state.selectedChapter = e.target.value || '';
      renderList();
      const listEl = document.getElementById('articleList');
      if (listEl) listEl.scrollTo({ top: 0, behavior: 'smooth' });
    });
    const clrChapBtn = document.getElementById('chapterFilterClearBtn');
    if (clrChapBtn) {
      clrChapBtn.addEventListener('click', () => {
        state.selectedChapter = '';
        renderList();
      });
    }

    // Article list clicks + empty-state helper buttons
    document.getElementById('articleList').addEventListener('click', async (e) => {
      const tryGlobal = e.target.closest('#emptyTryGlobalBtn');
      if (tryGlobal) {
        state.globalSearch = true;
        await ensureAllCodesLoaded();
        renderFilterButtons();
        renderList();
        return;
      }
      if (e.target.closest('#inlineCheckOtaBtn')) {
        document.getElementById('otaModal').hidden = false;
        return;
      }
      if (e.target.closest('#inlineExitGuidingBtn')) {
        state.lawGuidingOnly = false;
        renderFilterButtons();
        renderList();
        return;
      }
      const row = e.target.closest('.article-row');
      if (!row) return;
      const itemCode = row.dataset.itemCode || null;
      if (itemCode) await ensureCodeLoaded(itemCode);
      openItem(row.dataset.id, true, itemCode);
    });

    // Back button & Browser popstate
    document.getElementById('backToListBtn').addEventListener('click', () => closeDetailMobile(false));

    window.addEventListener('popstate', async () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (hash.includes('/')) {
        const [c, id] = hash.split('/');
        if (CODE_META[c]) {
          if (state.code !== c) {
            await selectCode(c, { selectedId: id, skipHash: true });
          }
          openItem(id, false);
          return;
        }
      }
      if (document.body.classList.contains('is-detail-open')) {
        closeDetailMobile(true);
      }
    });

    // Detail tabs
    document.getElementById('detailTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.detail-tab');
      if (!btn) return;
      switchDetailTab(btn.dataset.tab);
    });

    // Detail card interactive delegates (diff mode, diff-only filter, next change, jump links, clause anchors, xrefs, OTA shortcut)
    document.getElementById('detailCard').addEventListener('click', async (e) => {
      const diffBtn = e.target.closest('.diff-mode-btn');
      if (diffBtn) {
        state.diffMode = diffBtn.dataset.diffMode;
        state.diffCursor = -1;
        renderDetail();
        return;
      }
      if (e.target.closest('[data-diff-only]')) {
        state.diffOnlyChanged = !state.diffOnlyChanged;
        state.diffCursor = -1;
        renderDetail();
        return;
      }
      if (e.target.closest('[data-diff-next]')) {
        const anchors = Array.from(document.querySelectorAll('#panel-changes .diff-changed-anchor'));
        if (anchors.length) {
          state.diffCursor = (state.diffCursor + 1) % anchors.length;
          anchors.forEach((a) => a.classList.remove('is-diff-focus'));
          const target = anchors[state.diffCursor];
          target.classList.add('is-diff-focus');
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          showToast(`Điểm sửa đổi ${state.diffCursor + 1}/${anchors.length}`);
        }
        return;
      }
      const clauseBtn = e.target.closest('[data-clause-target]');
      if (clauseBtn) {
        const el = document.getElementById(clauseBtn.dataset.clauseTarget);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const docCopyBtn = e.target.closest('[data-doc-copy-idx]');
      if (docCopyBtn) {
        e.stopPropagation();
        const cur = state._currentParsedDoc;
        const art = cur && cur.parsed.articles[Number(docCopyBtn.dataset.docCopyIdx)];
        if (art) {
          const clip = `${art.numLabel}. ${art.title} (${cur.doc.code})\n\n${art.paragraphs.join('\n')}`;
          copyText(clip, `Đã sao chép ${art.numLabel} (${cur.doc.code})`);
        }
        return;
      }
      const docToggleHead = e.target.closest('[data-doc-toggle-art]');
      if (docToggleHead) {
        const card = document.getElementById(docToggleHead.dataset.docToggleArt);
        if (card) card.classList.toggle('is-collapsed');
        return;
      }
      const docJumpBtn = e.target.closest('[data-doc-jump]');
      if (docJumpBtn) {
        const card = document.getElementById(docJumpBtn.dataset.docJump);
        const drawer = document.getElementById('docTocDrawer');
        const tocBtn = document.getElementById('docToggleTocBtn');
        if (drawer) drawer.hidden = true;
        if (tocBtn) tocBtn.classList.remove('is-active');
        if (card) {
          card.classList.remove('is-collapsed');
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      const switchTabBtn = e.target.closest('[data-doc-switch-tab]');
      if (switchTabBtn) {
        switchDetailTab(switchTabBtn.dataset.docSwitchTab);
        return;
      }
      const copyCiteBtn = e.target.closest('[data-copy-doc-cite]');
      if (copyCiteBtn) {
        copyText(copyCiteBtn.dataset.copyDocCite, 'Đã sao chép trích dẫn văn bản');
        return;
      }
      const xrefBtn = e.target.closest('.xref-link');
      if (xrefBtn) {
        openXrefPreview(xrefBtn.dataset.xrefCode, xrefBtn.dataset.xrefId, xrefBtn.dataset.xrefEdition);
        return;
      }
      if (e.target.closest('[data-open-ota]')) {
        document.getElementById('otaModal').hidden = false;
        return;
      }
      const openGuideClauseBtn = e.target.closest('[data-open-guide-clause]');
      if (openGuideClauseBtn) {
        const cNum = openGuideClauseBtn.dataset.openGuideClause;
        switchDetailTab('guiding');
        const filterBar = document.getElementById('guideClauseFilterBar');
        if (filterBar && cNum) {
          const chip = filterBar.querySelector(`[data-filter-guide-clause="${CSS.escape(cNum)}"]`);
          if (chip) chip.click();
        } else {
          const cards = document.querySelectorAll('#panel-guiding .guide-entry-card');
          cards.forEach((c) => {
            c.hidden = false;
          });
        }
        const firstVisible = Array.from(document.querySelectorAll('#panel-guiding .guide-entry-card')).find((c) => !c.hidden);
        if (firstVisible) {
          firstVisible.classList.add('is-diff-focus');
          firstVisible.scrollIntoView({ behavior: 'smooth', block: 'start' });
          setTimeout(() => firstVisible.classList.remove('is-diff-focus'), 2000);
        }
        return;
      }
      const guideFilterChip = e.target.closest('[data-filter-guide-clause]');
      if (guideFilterChip) {
        const targetClause = guideFilterChip.dataset.filterGuideClause || '';
        const filterBar = document.getElementById('guideClauseFilterBar');
        if (filterBar) {
          filterBar.querySelectorAll('[data-filter-guide-clause]').forEach((b) => {
            b.classList.toggle('is-active', b === guideFilterChip);
          });
        }
        document.querySelectorAll('#panel-guiding .guide-entry-card').forEach((card) => {
          if (!targetClause) {
            card.hidden = false;
            return;
          }
          const cardClauses = (card.dataset.guideClauses || 'all').split(',');
          card.hidden = !cardClauses.includes(targetClause);
        });
        return;
      }
      const selfAnchorBtn = e.target.closest('[data-doc-jump-in-self]');
      if (selfAnchorBtn) {
        const anchorKey = selfAnchorBtn.dataset.docJumpInSelf;
        switchDetailTab('content');
        setTimeout(() => {
          const card = document.querySelector(`#docStructuredBody [data-doc-anchor="${CSS.escape(anchorKey)}"]`);
          if (card) {
            card.classList.remove('is-collapsed');
            card.classList.add('is-diff-focus');
            card.scrollIntoView({ behavior: 'smooth', block: 'start' });
            setTimeout(() => card.classList.remove('is-diff-focus'), 2200);
          }
        }, 40);
        return;
      }
      const jumpBtn = e.target.closest('.jump-art-btn');
      if (jumpBtn) {
        const targetCode = jumpBtn.dataset.jumpCode;
        const targetId = jumpBtn.dataset.jumpId;
        const targetTab = jumpBtn.dataset.jumpTab || 'content';
        const targetDocAnchor = jumpBtn.dataset.jumpDocAnchor || '';
        state.detailTab = targetTab;
        await selectCode(targetCode, { selectedId: targetId });
        openItem(targetId);
        if (targetDocAnchor) {
          setTimeout(() => {
            const card = document.querySelector(`#docStructuredBody [data-doc-anchor="${CSS.escape(targetDocAnchor)}"]`);
            if (card) {
              card.classList.remove('is-collapsed');
              card.classList.add('is-diff-focus');
              card.scrollIntoView({ behavior: 'smooth', block: 'start' });
              setTimeout(() => card.classList.remove('is-diff-focus'), 2400);
            }
          }, 80);
        }
      }
    });

    // Detail action buttons: Case Folder, Bookmark, Export Word, Copy, Share
    const addCaseBtn = document.getElementById('addCaseArticleBtn');
    if (addCaseBtn) {
      addCaseBtn.addEventListener('click', () => {
        if (!window.LuatInvestigatorTools || !state.selectedId) return;
        const activeCode = state.selectedCodeOverride || state.code;
        const item = getDataset(activeCode).find((x) => x.id === state.selectedId);
        if (!item) return;
        const lbl = isDocLikeCode(activeCode) ? (item.officialCode || item.code) : (item.label || `Điều ${item.num}`);
        window.LuatInvestigatorTools.openAddToCaseModal(activeCode, item.id, lbl, item.title);
      });
    }

    document.getElementById('bookmarkArticleBtn').addEventListener('click', () => {
      const activeCode = state.selectedCodeOverride || state.code;
      if (state.selectedId) toggleBookmark(activeCode, state.selectedId);
    });

    document.getElementById('exportDocBtn').addEventListener('click', exportComparisonWordDoc);

    document.getElementById('copyArticleBtn').addEventListener('click', () => {
      const activeCode = state.selectedCodeOverride || state.code;
      const item = getDataset(activeCode).find((x) => x.id === state.selectedId);
      if (!item) return;
      const text =
        isDocLikeCode(activeCode)
          ? `${item.title}\n\n${(item.body || []).join('\n')}`
          : `${item.label}. ${item.title}\n\n${(item.status === 'abolished' ? item.oldBody : item.body).join('\n')}`;
      copyText(text, 'Đã sao chép toàn văn điều luật');
    });

    document.getElementById('copyLinkBtn').addEventListener('click', () => {
      const activeCode = state.selectedCodeOverride || state.code;
      const item = getDataset(activeCode).find((x) => x.id === state.selectedId);
      if (!item) return;
      const url = window.location.href;
      if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
        const snippet = `${item.label || item.code}. ${item.title}`;
        window.AndroidBridge.shareText(snippet, `${snippet}\n\n${((item.status === 'abolished' ? item.oldBody : item.body) || []).slice(0, 4).join('\n')}`);
      } else {
        copyText(url, 'Đã sao chép liên kết điều luật');
      }
    });

    // Modals close delegation
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = document.getElementById(btn.dataset.closeModal);
        if (m) m.hidden = true;
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    });

    // Reading preferences modal (Theme & Font size)
    document.getElementById('readingPrefsBtn').addEventListener('click', () => {
      document.getElementById('readingModal').hidden = false;
    });
    document.getElementById('themeSelector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-set-theme]');
      if (!btn) return;
      state.theme = btn.dataset.setTheme;
      safeWriteStorage(STORAGE_KEYS.theme, state.theme);
      applyReadingPrefs();
    });
    document.getElementById('fontDecBtn').addEventListener('click', () => {
      state.fontScale = Math.max(85, state.fontScale - 5);
      safeWriteStorage(STORAGE_KEYS.fontScale, String(state.fontScale));
      applyReadingPrefs();
    });
    document.getElementById('fontIncBtn').addEventListener('click', () => {
      state.fontScale = Math.min(130, state.fontScale + 5);
      safeWriteStorage(STORAGE_KEYS.fontScale, String(state.fontScale));
      applyReadingPrefs();
    });
    document.getElementById('fontResetBtn').addEventListener('click', () => {
      state.fontScale = 100;
      safeWriteStorage(STORAGE_KEYS.fontScale, '100');
      applyReadingPrefs();
    });

    // Transition Assistant Modal
    document.getElementById('openTransitionToolBtn').addEventListener('click', async () => {
      document.getElementById('transCodeSelect').value = isDocLikeCode(state.code) ? 'blhs' : state.code;
      await ensureAllCodesLoaded();
      evaluateTransitionRule();
      document.getElementById('transitionModal').hidden = false;
    });
    ['transCodeSelect', 'transActDate', 'transStageSelect'].forEach((id) => {
      const el = document.getElementById(id);
      el.addEventListener('input', evaluateTransitionRule);
      el.addEventListener('change', () => {
        renderTransitionSuggestions();
        evaluateTransitionRule();
      });
    });
    const transArtEl = document.getElementById('transArtInput');
    transArtEl.addEventListener('input', () => {
      renderTransitionSuggestions();
      evaluateTransitionRule();
    });
    transArtEl.addEventListener('change', evaluateTransitionRule);
    const transSugEl = document.getElementById('transSuggestBox');
    if (transSugEl) {
      transSugEl.addEventListener('click', (e) => {
        const pick = e.target.closest('[data-trans-pick]');
        if (!pick) return;
        transArtEl.value = pick.dataset.transPick;
        transSugEl.hidden = true;
        evaluateTransitionRule();
      });
    }
    document.getElementById('transitionResultBox').addEventListener('click', async (e) => {
      const jb = e.target.closest('[data-jump-code][data-jump-id]');
      if (!jb) return;
      document.getElementById('transitionModal').hidden = true;
      const tc = jb.dataset.jumpCode;
      const tid = jb.dataset.jumpId;
      state.detailTab = jb.dataset.jumpTab || 'notes';
      await selectCode(tc, { selectedId: tid });
      openItem(tid);
    });

    // Cross-Ref Quick Preview Jump Full
    document.getElementById('xrefJumpFullBtn').addEventListener('click', async () => {
      if (!state.xrefTarget) return;
      document.getElementById('xrefModal').hidden = true;
      const { code, id } = state.xrefTarget;
      state.detailTab = 'content';
      await selectCode(code, { selectedId: id });
      openItem(id);
    });

    // OTA Update Center Modal & GitHub Releases App Update
    const renderAppReleaseStatus = (info) => {
      if (!info) return;
      state.latestAppRelease = info.latest || null;
      const pill = document.getElementById('appReleaseVerPill');
      const sumEl = document.getElementById('appReleaseSummary');
      const notesEl = document.getElementById('appReleaseNotesBox');
      const dlBtn = document.getElementById('downloadLatestApkBtn');
      const banner = document.getElementById('appReleaseBanner');
      const bannerTxt = document.getElementById('appReleaseBannerText');
      const statusDot = document.getElementById('otaStatusDot');

      const curVer = info.installedVersion || (window.LuatOtaSync && window.LuatOtaSync.getInstalledAppVersion()) || '2.3.2';
      const curCode = info.installedVersionCode || (window.LuatOtaSync && window.LuatOtaSync.getInstalledAppVersionCode()) || 15;

      if (info.hasUpdate && info.latest) {
        const sizeMb = info.latest.apkSizeBytes ? ` (${(info.latest.apkSizeBytes / (1024 * 1024)).toFixed(2)} MB)` : '';
        if (pill) {
          pill.textContent = `Có bản mới: v${info.latest.versionName} (hiện tại v${curVer})`;
          pill.style.background = '#FEF3C7';
          pill.style.color = '#92400E';
        }
        if (sumEl) {
          sumEl.textContent = `Đã phát hành phiên bản mới v${info.latest.versionName}${sizeMb} trên GitHub Releases. Bấm "Tải APK phiên bản mới" để tải và cài đè trực tiếp trên điện thoại (giữ nguyên toàn bộ dấu trang, ghi chú và hồ sơ vụ việc).`;
        }
        if (notesEl) {
          if (info.latest.notes) {
            notesEl.textContent = info.latest.notes.slice(0, 600);
            notesEl.hidden = false;
          } else {
            notesEl.hidden = true;
          }
        }
        if (dlBtn) {
          dlBtn.hidden = false;
          dlBtn.textContent = `⬇️ Tải APK v${info.latest.versionName}${sizeMb}`;
        }
        if (statusDot) statusDot.hidden = false;
        if (banner && bannerTxt && !info.dismissed) {
          bannerTxt.textContent = `🚀 Đã có bản nâng cấp Tra cứu Luật 2026 v${info.latest.versionName} (đang dùng v${curVer})${sizeMb}.`;
          banner.hidden = false;
        }
      } else {
        if (pill) {
          pill.textContent = `Hiện tại: v${curVer} (Build ${curCode})`;
          pill.style.background = '';
          pill.style.color = '';
        }
        if (sumEl) {
          sumEl.textContent = info.offline
            ? `Đang ngoại tuyến — phiên bản hiện tại là v${curVer} (Build ${curCode}).`
            : info.latest
              ? `Bạn đang dùng phiên bản ứng dụng mới nhất (v${curVer} · Bản trên GitHub Releases: v${info.latest.versionName}).`
              : `Bạn đang dùng phiên bản v${curVer} (Build ${curCode}) — sẵn sàng kiểm tra bản APK mới trên GitHub Releases.`;
        }
        if (notesEl) notesEl.hidden = true;
        if (dlBtn) dlBtn.hidden = true;
        if (banner) banner.hidden = true;
      }
    };
    window.__onAppReleaseChecked = renderAppReleaseStatus;

    const triggerApkDownload = () => {
      if (!window.LuatOtaSync) return;
      const url = (state.latestAppRelease && state.latestAppRelease.apkUrl) || window.LuatOtaSync.GITHUB_LATEST_APK_URL;
      window.LuatOtaSync.openApkDownload(url);
      showToast('Đang mở tải tệp TraCuuLuat2026.apk từ GitHub Releases...');
    };
    const openReleasesPage = () => {
      if (!window.LuatOtaSync) return;
      const url = (state.latestAppRelease && state.latestAppRelease.releasePageUrl) || window.LuatOtaSync.GITHUB_RELEASE_PAGE;
      window.LuatOtaSync.openApkDownload(url);
    };

    const appRelDlBtn = document.getElementById('appReleaseDownloadBtn');
    if (appRelDlBtn) appRelDlBtn.addEventListener('click', triggerApkDownload);
    const dlLatestBtn = document.getElementById('downloadLatestApkBtn');
    if (dlLatestBtn) dlLatestBtn.addEventListener('click', triggerApkDownload);
    const instDlBtn = document.getElementById('installModalDownloadApkBtn');
    if (instDlBtn) instDlBtn.addEventListener('click', triggerApkDownload);
    const openGhRelBtn = document.getElementById('openGithubReleasesBtn');
    if (openGhRelBtn) openGhRelBtn.addEventListener('click', openReleasesPage);
    const instGhRelBtn = document.getElementById('installModalReleasesBtn');
    if (instGhRelBtn) instGhRelBtn.addEventListener('click', openReleasesPage);

    const appRelDetailBtn = document.getElementById('appReleaseDetailBtn');
    if (appRelDetailBtn) {
      appRelDetailBtn.addEventListener('click', () => {
        renderOtaPerLawStats();
        document.getElementById('otaModal').hidden = false;
      });
    }
    const appRelDismissBtn = document.getElementById('appReleaseDismissBtn');
    if (appRelDismissBtn) {
      appRelDismissBtn.addEventListener('click', () => {
        if (window.LuatOtaSync && state.latestAppRelease && state.latestAppRelease.versionName) {
          window.LuatOtaSync.dismissReleaseVersion(state.latestAppRelease.versionName);
        }
        document.getElementById('appReleaseBanner').hidden = true;
      });
    }
    const checkAppRelBtn = document.getElementById('checkAppReleaseBtn');
    if (checkAppRelBtn) {
      checkAppRelBtn.addEventListener('click', async () => {
        if (!window.LuatOtaSync) return;
        checkAppRelBtn.disabled = true;
        checkAppRelBtn.textContent = '⏳ Đang kiểm tra...';
        try {
          const res = await window.LuatOtaSync.checkAppReleaseUpdate({ manual: true });
          if (res.offline) {
            showToast('Thiết bị đang ngoại tuyến — chưa kiểm tra được GitHub Releases');
          } else if (res.hasUpdate && res.latest) {
            showToast(`Phát hiện phiên bản mới v${res.latest.versionName}! Bấm "Tải APK" để cập nhật.`);
          } else {
            showToast(`Bạn đang dùng phiên bản ứng dụng mới nhất (v${res.installedVersion})`);
          }
        } catch (_) {
          showToast('Không thể kiểm tra GitHub Releases lúc này');
        } finally {
          checkAppRelBtn.disabled = false;
          checkAppRelBtn.textContent = '🔍 Kiểm tra bản APK mới';
        }
      });
    }

    const openOtaModal = () => {
      renderOtaPerLawStats();
      if (window.LuatOtaSync) {
        document.getElementById('otaEndpointInput').value = window.LuatOtaSync.getEndpoint();
        if (!state.latestAppRelease) {
          const pill = document.getElementById('appReleaseVerPill');
          if (pill) {
            pill.textContent = `Hiện tại: v${window.LuatOtaSync.getInstalledAppVersion()} (Build ${window.LuatOtaSync.getInstalledAppVersionCode()})`;
          }
        }
      }
      document.getElementById('otaModal').hidden = false;
    };
    document.getElementById('openOtaModalBtn').addEventListener('click', openOtaModal);
    document.getElementById('openOtaFromAboutBtn').addEventListener('click', openOtaModal);

    document.getElementById('saveOtaEndpointBtn').addEventListener('click', () => {
      if (!window.LuatOtaSync) return;
      const val = document.getElementById('otaEndpointInput').value.trim();
      window.LuatOtaSync.setEndpoint(val);
      showToast('Đã lưu địa chỉ máy chủ cập nhật VBQPPL');
    });

    document.getElementById('triggerOtaCheckBtn').addEventListener('click', async () => {
      if (!window.LuatOtaSync) {
        showToast('Trình đồng bộ OTA chưa sẵn sàng');
        return;
      }
      const btn = document.getElementById('triggerOtaCheckBtn');
      btn.disabled = true;
      btn.textContent = '⏳ Đang kiểm tra...';
      try {
        const res = await window.LuatOtaSync.checkAndSync({ manual: true });
        if (res.addedCount > 0) {
          showToast(`Đã cập nhật ${res.addedCount} văn bản hướng dẫn mới!`);
        } else if (res.offline) {
          showToast('Thiết bị đang ngoại tuyến — đang dùng dữ liệu đã lưu');
        } else {
          showToast(`Dữ liệu đã ở phiên bản mới nhất (${res.version})`);
        }
      } catch (err) {
        showToast((err && err.message && /SHA-256/i.test(err.message)) ? err.message : 'Không thể kết nối máy chủ cập nhật — đang dùng dữ liệu ngoại tuyến');
      } finally {
        btn.disabled = false;
        btn.textContent = '🔄 Kiểm tra cập nhật trực tuyến';
      }
    });

    document.getElementById('importOtaFileInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !window.LuatOtaSync) return;
      try {
        const text = await file.text();
        const count = await window.LuatOtaSync.importPackJson(text);
        showToast(`Đã tích hợp ${count} văn bản hướng dẫn vào bộ nhớ máy!`);
      } catch (err) {
        showToast('Tệp cập nhật không hợp lệ: ' + (err.message || err));
      }
      e.target.value = '';
    });

    document.getElementById('otaBannerViewBtn').addEventListener('click', () => {
      document.getElementById('otaBanner').hidden = true;
      selectCode('docs');
    });
    document.getElementById('otaBannerDismissBtn').addEventListener('click', () => {
      document.getElementById('otaBanner').hidden = true;
    });

    // Install / Shortcut Modal
    const shortcutBtn = document.getElementById('shortcutBtn');
    if (window.AndroidBridge) {
      const sl = shortcutBtn.querySelector('.shortcut-label');
      if (sl) sl.textContent = 'Hướng dẫn';
    }
    shortcutBtn.addEventListener('click', () => {
      document.getElementById('installModal').hidden = false;
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      document.getElementById('pwaInstallBox').hidden = false;
    });

    document.getElementById('triggerPwaInstallBtn').addEventListener('click', async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      const res = await state.deferredPrompt.userChoice;
      if (res && res.outcome === 'accepted') {
        showToast('Đang cài đặt Tra cứu Luật 2026...');
        document.getElementById('installModal').hidden = true;
      }
      state.deferredPrompt = null;
    });

    // Android native hardware Back button hook
    window.__handleAndroidBack = function () {
      if (closeAllModals()) {
        return 'handled';
      }
      if (state.page !== 'lookup') {
        switchPage('lookup');
        return 'handled';
      }
      if (document.body.classList.contains('is-detail-open')) {
        closeDetailMobile(false);
        return 'handled';
      }
      if (state.lawGuidingOnly || state.globalSearch || state.bookmarksOnly) {
        state.lawGuidingOnly = false;
        state.globalSearch = false;
        state.bookmarksOnly = false;
        updateBookmarkCounter();
        renderFilterButtons();
        renderList();
        return 'handled';
      }
      return 'exit';
    };

    // Callback invoked by LuatOtaSync whenever IndexedDB / OTA updates arrive
    window.__onLuatOtaUpdated = function (info) {
      const hasChanges = !info || info.addedCount > 0 || info.dataChanged === true;
      if (hasChanges) {
        // Clear cached _extraSearch on articles so newly attached guidingLinks are searchable immediately
        clearExtraSearchCache();
        rebuildGuidingIndex();
      }
      if (info && info.version) {
        const pill = document.getElementById('otaCurrentVerPill');
        if (pill) {
          const appVer = info.appVersion || (window.LuatOtaSync && window.LuatOtaSync.getInstalledAppVersion && window.LuatOtaSync.getInstalledAppVersion()) || '2.3.2';
          pill.textContent = `Phiên bản ${appVer} · Dữ liệu ${info.version}`;
        }
      }
      if (info && info.summaryText) {
        const sumEl = document.getElementById('otaStatusSummary');
        if (sumEl) sumEl.textContent = info.summaryText;
      }
      if (info && info.showBanner && info.addedCount > 0) {
        document.getElementById('otaBannerText').textContent = `🔔 Đã tự động cập nhật & gắn kết ${info.addedCount} văn bản hướng dẫn mới (${info.version}).`;
        document.getElementById('otaBanner').hidden = false;
        document.getElementById('otaStatusDot').hidden = false;
      }
      if (hasChanges) {
        renderFilterButtons();
        renderList();
        if (state.selectedId) renderDetail();
      }
    };
  }

  async function boot() {
    loadUserPrefs();
    rebuildGuidingIndex();
    initEvents();

    if (window.LuatInvestigatorTools) {
      window.LuatInvestigatorTools.init({
        CODE_META,
        getDataset,
        ensureCodeLoaded,
        ensureAllCodesLoaded,
        getArticleGuidingEntries,
        showToast,
        escapeHtml,
        stripAccents,
        getPersonalNote(code, id) {
          return state.personalNotes[`${code}:${id}`] || '';
        },
        onCaseChanged() {
          if (state.selectedId) renderDetail();
        },
        async openArticle(code, id, tab) {
          state.detailTab = tab || 'content';
          await selectCode(code, { selectedId: id });
          openItem(id);
        },
        async openTransitionFor(code, artNum, actDate) {
          await ensureAllCodesLoaded();
          document.getElementById('transCodeSelect').value = code || 'blhs';
          document.getElementById('transArtInput').value = artNum || '';
          if (actDate) document.getElementById('transActDate').value = actDate;
          const sb = document.getElementById('transSuggestBox');
          if (sb) sb.hidden = true;
          evaluateTransitionRule();
          document.getElementById('transitionModal').hidden = false;
        }
      });
    }

    // Hydrate previously synced OTA documents from IndexedDB right away (100% offline-capable)
    if (window.LuatOtaSync) {
      try {
        await window.LuatOtaSync.hydrateFromIndexedDB();
      } catch (e) {}
    }

    // Register Service Worker on http(s) web PWA
    if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol) && !window.AndroidBridge && !window.LUAT_SINGLE_FILE) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    const scheduleBackgroundPreload = () => {
      if (window.LUAT_SINGLE_FILE) return;
      setTimeout(() => {
        if (!window.LUAT_DATA_BLTTHS) loadScriptOnce('./data/bltths.js').catch(() => {});
        if (!window.LUAT_DATA_CQDT) loadScriptOnce('./data/cqdt.js').catch(() => {});
        if (!window.LUAT_DATA_XLVPHC) loadScriptOnce('./data/xlvphc.js').catch(() => {});
        if (!window.LUAT_DATA_ANLE) {
          loadScriptOnce('./data/anle.js')
            .then(() => {
              hydrateAnLeList();
              clearExtraSearchCache();
              rebuildGuidingIndex();
              renderFilterButtons();
              renderList();
              if (state.selectedId) renderDetail();
            })
            .catch(() => {});
        }
      }, 350);
    };

    // Handle deep link hash e.g. #blhs/156, #anle/al-90-2026 or #xlvphc/old_96
    const hash = window.location.hash.replace(/^#/, '');
    if (hash.includes('/')) {
      const [c, id] = hash.split('/');
      if (CODE_META[c]) {
        await selectCode(c, { selectedId: id, skipHash: true });
        openItem(id, false);
        scheduleBackgroundPreload();
        return;
      }
    }

    await selectCode('blhs');
    scheduleBackgroundPreload();

    // Quiet background OTA & GitHub Releases APK update check when online
    if (window.LuatOtaSync && navigator.onLine) {
      setTimeout(() => {
        window.LuatOtaSync.checkAndSync({ manual: false })
          .catch(() => {})
          .finally(() => {
            if (typeof window.LuatOtaSync.checkAppReleaseUpdate === 'function') {
              window.LuatOtaSync.checkAppReleaseUpdate({ manual: false }).catch(() => {});
            }
          });
      }, 1800);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
