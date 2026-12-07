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
    }
  };

  const STORAGE_KEYS = {
    theme: 'tcl2026_theme',
    fontScale: 'tcl2026_font_scale',
    bookmarks: 'tcl2026_bookmarks',
    notes: 'tcl2026_personal_notes'
  };

  const state = {
    page: 'lookup',
    code: 'blhs',
    filter: 'all',
    immediateOnly: false,
    lawGuidingOnly: false,
    globalSearch: false,
    bookmarksOnly: false,
    query: '',
    selectedId: null,
    selectedCodeOverride: null, // used when opening an item from globalSearch or lawGuidingOnly
    detailTab: 'content',
    diffMode: 'inline',
    savedScrollY: 0,
    deferredPrompt: null,
    theme: 'light',
    fontScale: 100,
    bookmarks: new Set(),
    personalNotes: {},
    xrefTarget: null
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
    applyReadingPrefs();
    updateBookmarkCounter();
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

  function rebuildGuidingIndex() {
    guidingIndex.byCode = { blhs: [], bltths: [], cqdt: [], xlvphc: [] };
    guidingIndex.byArticle = {};
    const docs = window.LUAT_DATA_DOCS || [];
    docs.forEach((doc) => {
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

  function highlightQueryHtml(text) {
    const safe = escapeHtml(text);
    const q = state.query.trim();
    if (!q || q.length < 2 || /^\d+[a-z]?$/i.test(q)) return safe;
    try {
      const re = new RegExp(`(${escapeRegExp(escapeHtml(q))})`, 'gi');
      return safe.replace(re, '<mark class="search-hl">$1</mark>');
    } catch (e) {
      return safe;
    }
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
    }
  }

  async function ensureAllCodesLoaded() {
    await Promise.all([
      ensureCodeLoaded('bltths'),
      ensureCodeLoaded('cqdt'),
      ensureCodeLoaded('xlvphc')
    ]);
  }

  function getExtraSearch(item, code) {
    if (item._extraSearch !== undefined) return item._extraSearch;
    const parts = [];
    if (item.code) parts.push(item.code);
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
    if (code && code !== 'docs') {
      const gEntries = getArticleGuidingEntries(code, item.id);
      gEntries.forEach((ge) => parts.push(ge.doc.code + ' ' + ge.link.sourceRef + ' ' + ge.link.summary));
    }
    item._extraSearch = stripAccents(parts.join(' '));
    return item._extraSearch;
  }

  function matchesQueryItem(item, code, qNorm, numMatch, proxRe) {
    if (!qNorm) return true;
    if (numMatch) {
      const target = numMatch[1].toLowerCase();
      if (item.num != null && String(item.num).toLowerCase() === target) return true;
      if (item.oldNum && String(item.oldNum).toLowerCase() === target) return true;
      if (Array.isArray(item.relatedOld) && item.relatedOld.some((r) => String(r).toLowerCase() === target)) return true;
      if (item.code && stripAccents(item.code).includes(target)) return true;
    }
    const direct =
      (item.searchKey && item.searchKey.includes(qNorm)) ||
      (item.bodySearch && item.bodySearch.includes(qNorm)) ||
      getExtraSearch(item, code).includes(qNorm);
    if (direct) return true;
    if (proxRe) {
      const blob = (item.searchKey || '') + ' ' + (item.bodySearch || '') + ' ' + getExtraSearch(item, code);
      return proxRe.test(blob);
    }
    return false;
  }

  function passesCodeFilter(item, code) {
    if (state.bookmarksOnly) {
      return state.bookmarks.has(`${code}:${item.id}`);
    }
    if (code === 'docs') {
      if (state.filter === 'added' && item.category !== 'nghi_quyet') return false;
      if (state.filter === 'major' && item.category !== 'phu_luc_1') return false;
      if (state.filter === 'abolished' && item.category !== 'phu_luc_2') return false;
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

  function filterDatasetForCode(code, qNorm, numMatch) {
    const data = getDataset(code);
    const basePool = data.filter((item) => passesCodeFilter(item, code));
    if (!qNorm) return basePool;

    let items = basePool.filter((item) => matchesQueryItem(item, code, qNorm, numMatch, null));
    if (!items.length && !numMatch) {
      const proxRe = buildProxRegex(qNorm, numMatch);
      if (proxRe) {
        items = basePool.filter((item) => matchesQueryItem(item, code, qNorm, numMatch, proxRe));
      }
    }

    if (numMatch && items.length > 1) {
      const target = numMatch[1].toLowerCase();
      items = items.slice().sort((a, b) => {
        const aExact = String(a.num || '').toLowerCase() === target ? 0 : (String(a.oldNum || '').toLowerCase() === target ? 1 : 2);
        const bExact = String(b.num || '').toLowerCase() === target ? 0 : (String(b.oldNum || '').toLowerCase() === target ? 1 : 2);
        return aExact - bExact;
      });
    }
    return items;
  }

  function getFilteredItems() {
    const qRaw = state.query.trim();
    const qNorm = stripAccents(qRaw);
    const numMatch = qNorm.match(/^(?:dieu\s*)?(\d+[a-z]?)$/i);

    if (state.lawGuidingOnly && state.code !== 'docs') {
      const gDocs = guidingIndex.byCode[state.code] || [];
      if (!qNorm) return gDocs;
      return gDocs.filter((d) => matchesQueryItem(d, 'docs', qNorm, numMatch, buildProxRegex(qNorm, numMatch)));
    }

    return filterDatasetForCode(state.code, qNorm, numMatch);
  }

  function getGlobalFilteredGroups() {
    const qRaw = state.query.trim();
    const qNorm = stripAccents(qRaw);
    const numMatch = qNorm.match(/^(?:dieu\s*)?(\d+[a-z]?)$/i);
    const codes = ['blhs', 'bltths', 'cqdt', 'xlvphc', 'docs'];
    const groups = [];
    codes.forEach((c) => {
      const data = getDataset(c);
      let pool = state.bookmarksOnly
        ? data.filter((it) => state.bookmarks.has(`${c}:${it.id}`))
        : data;
      if (qNorm) {
        let matched = pool.filter((it) => matchesQueryItem(it, c, qNorm, numMatch, null));
        if (!matched.length && !numMatch) {
          const proxRe = buildProxRegex(qNorm, numMatch);
          if (proxRe) matched = pool.filter((it) => matchesQueryItem(it, c, qNorm, numMatch, proxRe));
        }
        if (numMatch && matched.length > 1) {
          const target = numMatch[1].toLowerCase();
          matched = matched.slice().sort((a, b) => {
            const aExact = String(a.num || '').toLowerCase() === target ? 0 : 1;
            const bExact = String(b.num || '').toLowerCase() === target ? 0 : 1;
            return aExact - bExact;
          });
        }
        pool = matched;
      }
      if (pool.length) {
        groups.push({ code: c, items: qNorm ? pool.slice(0, 60) : pool, total: pool.length });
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
        added: data.filter((x) => x.category === 'nghi_quyet').length,
        major: data.filter((x) => x.category === 'phu_luc_1').length,
        abolished: data.filter((x) => x.category === 'phu_luc_2').length
      };
      const labels = {
        all: 'Tất cả văn bản',
        added: 'Nghị quyết & Hướng dẫn',
        major: 'Phụ lục I — Loại trừ TNHS',
        abolished: 'Phụ lục II — Thay đổi CTTP'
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

  function renderDocRowHtml(doc, codeContext) {
    const activeCode = state.selectedCodeOverride || state.code;
    const sel = activeCode === 'docs' && state.selectedId === doc.id ? ' is-selected' : '';
    const targetPills = (doc.targetCodes || [])
      .map((tc) => `<span class="badge badge-guiding">${escapeHtml(CODE_META[tc] ? CODE_META[tc].title : tc)}</span>`)
      .join('');
    const ctxAttr = codeContext ? ` data-item-code="docs"` : '';
    return `
      <button type="button" class="article-row${sel}" data-id="${escapeHtml(doc.id)}"${ctxAttr}>
        <div class="article-num-col" style="width: 108px;">
          <span class="article-num">${escapeHtml(doc.code)}</span>
          ${doc.issuingBody ? `<span class="article-old-num">${escapeHtml(doc.issuingBody)}</span>` : ''}
        </div>
        <div class="article-main-col">
          <div class="article-row-title">${highlightQueryHtml(doc.title)}</div>
          <div class="article-row-badges">
            <span class="badge badge-immediate">${escapeHtml(doc.badge || 'Văn bản hướng dẫn')}</span>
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
      document.getElementById('listSubtitle').textContent = 'BLHS · BLTTHS · Luật CQĐT · Luật XLVPHC · VB hướng dẫn';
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
          if (g.code === 'docs') {
            html += renderDocRowHtml(item, true);
          } else {
            const isSel = (state.selectedCodeOverride || state.code) === g.code && state.selectedId === item.id ? ' is-selected' : '';
            const shortNum = item.status === 'abolished' ? `Điều ${item.num}` : item.label;
            const oldSub =
              item.status !== 'abolished' && item.oldNum && item.oldNum !== item.num
                ? `<span class="article-old-num">Cũ: Đ.${escapeHtml(item.oldNum)}</span>`
                : '';
            html += `
              <button type="button" class="article-row${isSel}" data-id="${escapeHtml(item.id)}" data-item-code="${g.code}">
                <div class="article-num-col">
                  <span class="article-num">${escapeHtml(shortNum)}</span>
                  ${oldSub}
                </div>
                <div class="article-main-col">
                  <div class="article-row-title">${highlightQueryHtml(item.title)}</div>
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

    const lawDocs = state.code !== 'docs' ? guidingIndex.byCode[state.code] || [] : [];
    guideBtn.hidden = state.code === 'docs';
    if (state.code !== 'docs') {
      guideBtn.textContent = `📜 Hướng dẫn (${lawDocs.length})`;
      guideBtn.classList.toggle('is-active', state.lawGuidingOnly);
    }

    immBtn.hidden = state.code === 'docs' || state.code === 'cqdt' || state.lawGuidingOnly;
    immBtn.textContent = state.code === 'xlvphc' ? '⚡ Từ ngày công bố' : '⚡ Từ 03/12/2026';
    immBtn.title =
      state.code === 'xlvphc'
        ? 'Lọc các điều áp dụng ngay kể từ ngày Luật XLVPHC 40/2026 được công bố'
        : 'Lọc các điều áp dụng ngay từ 03/12/2026';
    immBtn.classList.toggle('is-active', state.immediateOnly);

    const items = getFilteredItems();

    if (state.lawGuidingOnly && state.code !== 'docs') {
      document.getElementById('listHeading').textContent = `VB hướng dẫn ${meta.title}`;
      document.getElementById('listCountPill').textContent = `${items.length} văn bản`;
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
      state.code === 'docs'
        ? `${items.length} văn bản`
        : state.code === 'cqdt'
          ? `${items.length} điều`
          : `${items.length} mục`;
    document.getElementById('listSubtitle').textContent = meta.subtitle;
    chapRow.hidden = state.code === 'docs';

    if (!items.length) {
      const suggestGlobal =
        state.query.trim() && !state.globalSearch
          ? `<div style="margin-top:10px;"><button type="button" class="tool-chip" id="emptyTryGlobalBtn">🌐 Tìm "${escapeHtml(state.query.trim())}" trên toàn bộ 4 Bộ luật &amp; Văn bản</button></div>`
          : '';
      listEl.innerHTML = `<div class="empty-list-msg">Không tìm thấy mục nào phù hợp với từ khóa hoặc bộ lọc hiện tại.${suggestGlobal}</div>`;
      document.getElementById('chapterJumpSelect').innerHTML = '<option value="">Chuyển nhanh tới Chương...</option>';
      return;
    }

    if (state.code === 'docs') {
      listEl.innerHTML = items.map((doc) => renderDocRowHtml(doc, false)).join('');
      return;
    }

    let html = '';
    let lastPart = null;
    let lastChap = null;
    let lastSec = null;
    let enteredAbolished = false;
    const chapOptions = [];
    let chapCounter = 0;

    items.forEach((item) => {
      if (item.status === 'abolished') {
        if (!enteredAbolished) {
          enteredAbolished = true;
          const cid = `chap_${++chapCounter}`;
          chapOptions.push({ id: cid, label: `CÁC ĐIỀU ĐÃ BỊ BÃI BỎ (${meta.oldLabel.toUpperCase()})` });
          html += `<div class="group-part" id="${cid}" style="background:#FCE9E8;color:#9B1C1C;border-color:#F5C6C4;">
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
          const cid = `chap_${++chapCounter}`;
          chapOptions.push({ id: cid, label: `${cLabel} — ${cRest.join(' · ')}` });
          html += `<div class="group-chapter" id="${cid}">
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

      const activeCode = state.selectedCodeOverride || state.code;
      const sel = activeCode === state.code && state.selectedId === item.id ? ' is-selected' : '';
      const oldSub =
        item.status !== 'abolished' && item.oldNum && item.oldNum !== item.num
          ? `<span class="article-old-num">Cũ: Đ.${escapeHtml(item.oldNum)}</span>`
          : '';
      const shortNum = item.status === 'abolished' ? `Điều ${item.num}` : item.label;

      html += `
        <button type="button" class="article-row${sel}" data-id="${escapeHtml(item.id)}">
          <div class="article-num-col">
            <span class="article-num">${escapeHtml(shortNum)}</span>
            ${oldSub}
          </div>
          <div class="article-main-col">
            <div class="article-row-title">${highlightQueryHtml(item.title)}</div>
            <div class="article-row-badges">${statusBadgeHtml(item, state.code)}</div>
          </div>
          <span class="article-chevron" aria-hidden="true">›</span>
        </button>
      `;
    });

    listEl.innerHTML = html;

    const chapSel = document.getElementById('chapterJumpSelect');
    chapSel.innerHTML =
      '<option value="">Chuyển nhanh tới Chương...</option>' +
      chapOptions.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');
  }

  function linkifyLegalCrossRefs(escapedHtml, currentCode) {
    if (!currentCode || currentCode === 'docs') return escapedHtml;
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
      );
  }

  function formatBodyParagraphs(paragraphs, opts = {}) {
    if (!paragraphs || !paragraphs.length) {
      return '<p class="legal-para" style="color:var(--muted);"><em>(Không có nội dung chi tiết)</em></p>';
    }
    const clauses = [];
    const parasHtml = paragraphs
      .map((p) => {
        const isPoint = /^[a-zđ]\)/i.test(p);
        const cls = isPoint ? 'legal-para legal-para-point' : 'legal-para';
        const clauseMatch = opts.withClauseAnchors ? p.match(/^(\d+)\.\s/) : null;
        let idAttr = '';
        if (clauseMatch) {
          const cNum = clauseMatch[1];
          const anchorId = `clause_anchor_${cNum}`;
          if (!clauses.some((c) => c.num === cNum)) {
            clauses.push({ num: cNum, id: anchorId });
            idAttr = ` id="${anchorId}" style="scroll-margin-top:68px;"`;
          }
        }
        let escaped = escapeHtml(p).replace(/^(\d+\.|[a-zđ]\))/i, '<strong>$1</strong>');
        if (opts.code) {
          escaped = linkifyLegalCrossRefs(escaped, opts.code);
        }
        return `<p class="${cls}"${idAttr}>${escaped}</p>`;
      })
      .join('');

    if (opts.withClauseAnchors && clauses.length >= 4) {
      const jumpBar = `
        <div class="clause-jump-bar" aria-label="Chuyển nhanh tới khoản">
          <span style="font-size:12px;color:var(--muted);font-weight:600;">Khoản:</span>
          ${clauses.map((c) => `<button type="button" class="clause-pill" data-clause-target="${c.id}">K.${c.num}</button>`).join('')}
        </div>
      `;
      return jumpBar + parasHtml;
    }
    return parasHtml;
  }

  function renderDiffOps(ops) {
    return ops
      .map(([op, txt]) => {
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

    const oldShort = activeCode === 'xlvphc' ? '63/VBHN' : '2015';
    const toolbar = `
      <div class="diff-toolbar">
        <div class="diff-mode-pills">
          <button type="button" class="diff-mode-btn${state.diffMode === 'inline' ? ' is-active' : ''}" data-diff-mode="inline">Xem gộp (Tô màu)</button>
          <button type="button" class="diff-mode-btn${state.diffMode === 'side' ? ' is-active' : ''}" data-diff-mode="side">Song song ${oldShort} | 2026</button>
        </div>
        <div class="diff-legend">
          <span><del class="diff-del">Bỏ (${oldShort})</del></span>
          <span><ins class="diff-add">Thêm/Sửa (2026)</ins></span>
        </div>
      </div>
    `;

    if (state.diffMode === 'side') {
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

    const blocksHtml = (item.diff || [])
      .map((blk) => {
        if (blk.t === 'eq') return `<div class="diff-block diff-block-eq">${escapeHtml(blk.o)}</div>`;
        if (blk.t === 'del') return `<div class="diff-block diff-block-del">− ${escapeHtml(blk.o)}</div>`;
        if (blk.t === 'add') return `<div class="diff-block diff-block-add">+ ${escapeHtml(blk.n)}</div>`;
        if (blk.t === 'mod') return `<div class="diff-block diff-block-mod">${renderDiffOps(blk.ops)}</div>`;
        return '';
      })
      .join('');

    return toolbar + blocksHtml;
  }

  function renderGuidingPanel(item, meta, activeCode) {
    const entries = getArticleGuidingEntries(activeCode, item.id);
    let html = '';

    if (entries.length) {
      html += `
        <div class="note-card note-card-emerald">
          <h4>📎 Có ${entries.length} văn bản / mục hướng dẫn trực tiếp điều này</h4>
          <p style="margin:0;font-size:13.8px;">Các Nghị quyết của Quốc hội, Công văn hướng dẫn của TANDTC và VBQPPL dưới đây được liên kết tự động với <strong>${escapeHtml(item.label || `Điều ${item.num}`)} ${escapeHtml(meta.pill)}</strong>.</p>
        </div>
      `;
      entries.forEach(({ doc, link }) => {
        html += `
          <div class="note-card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
              <div>
                <span class="code-pill-green">${escapeHtml(doc.code)}</span>
                <span class="badge badge-guiding" style="margin-left:4px;">${escapeHtml(doc.issuingBody || 'Văn bản hướng dẫn')}</span>
              </div>
              <button type="button" class="jump-art-btn" data-jump-code="docs" data-jump-id="${escapeHtml(doc.id)}">Mở toàn văn →</button>
            </div>
            <h4 style="margin-top:4px;">${escapeHtml(link.sourceRef)}</h4>
            <p style="margin:0;font-size:14px;">${escapeHtml(link.summary)}</p>
            ${link.excerpt ? `<div class="pl-quote-box">${escapeHtml(link.excerpt)}</div>` : ''}
          </div>
        `;
      });
    } else {
      const codeDocs = guidingIndex.byCode[activeCode] || [];
      html += `
        <div class="note-card">
          <h4>Chưa có mục hướng dẫn cá biệt riêng cho điều này</h4>
          <p style="margin:0 0 10px;font-size:14px;">
            Điều luật này áp dụng theo quy tắc hiệu lực chung của <strong>${escapeHtml(meta.pill)}</strong>. Khi Chính phủ, Hội đồng Thẩm phán TANDTC, VKSNDTC hoặc Bộ Công an ban hành Nghị định, Thông tư, Án lệ hướng dẫn mới có viện dẫn điều này, hệ thống cập nhật tự động sẽ gắn trực tiếp vào đây.
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${codeDocs.map((d) => `<button type="button" class="jump-art-btn" data-jump-code="docs" data-jump-id="${escapeHtml(d.id)}">Xem ${escapeHtml(d.code)} →</button>`).join('')}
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

  function renderDocDetail(doc) {
    const targetBadges = (doc.targetCodes || [])
      .map((tc) => `<span class="badge badge-guiding">Hướng dẫn ${escapeHtml(CODE_META[tc] ? CODE_META[tc].title : tc)}</span>`)
      .join('');
    document.getElementById('detailBadges').innerHTML = `
      <span class="code-pill-green">${escapeHtml(doc.code)}</span>
      <span class="badge badge-immediate">${escapeHtml(doc.badge || 'Đang có hiệu lực')}</span>
      ${targetBadges}
    `;
    document.getElementById('detailBreadcrumb').textContent = `${doc.docTypeLabel || 'Văn bản triển khai thi hành'} · ${doc.issuingBody || 'Năm 2026'}`;
    document.getElementById('detailTitle').textContent = doc.title;
    document.getElementById('detailCompareBox').innerHTML = `<div class="compare-label">Tóm tắt văn bản</div><div>${escapeHtml(doc.subtitle || '')}</div>`;

    const tabsEl = document.getElementById('detailTabs');
    tabsEl.querySelector('[data-tab="changes"]').hidden = false;
    tabsEl.querySelector('[data-tab="guiding"]').hidden = true;
    if (state.detailTab === 'guiding') state.detailTab = 'content';
    tabsEl.querySelector('[data-tab="content"]').textContent = 'Toàn văn';
    tabsEl.querySelector('[data-tab="changes"]').textContent =
      doc.tableRows && doc.tableRows.length ? `Danh mục (${doc.tableRows.length})` : 'Điều liên quan';
    tabsEl.querySelector('[data-tab="notes"]').textContent = 'Lưu ý';

    document.getElementById('panel-content').innerHTML = `<div class="legal-body">${formatBodyParagraphs(doc.body)}</div>`;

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
    } else {
      const gLinks = Array.isArray(doc.guidingLinks) && doc.guidingLinks.length
        ? doc.guidingLinks.map((gl) => ({
            code: gl.targetCode,
            num: gl.articleId,
            label: `${CODE_META[gl.targetCode] ? CODE_META[gl.targetCode].title : gl.targetCode} — Đ.${gl.articleId.replace(/^old_/, '')}`
          }))
        : doc.linkedArticles || [];
      const uniq = [];
      const seen = new Set();
      gLinks.forEach((lnk) => {
        const k = `${lnk.code}:${lnk.num}`;
        if (!seen.has(k)) {
          seen.add(k);
          uniq.push(lnk);
        }
      });
      const links = uniq
        .map((lnk) => `<button type="button" class="jump-art-btn" data-jump-code="${escapeHtml(lnk.code)}" data-jump-id="${escapeHtml(lnk.num)}">${escapeHtml(lnk.label)} →</button>`)
        .join(' ');
      document.getElementById('panel-changes').innerHTML = `
        <div class="note-card">
          <h4>Các điều luật được hướng dẫn / viện dẫn trực tiếp (${uniq.length})</h4>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">
            ${links || '<span style="color:var(--muted);font-size:14px;">Xem đầy đủ các quy định chi tiết ở thẻ Toàn văn.</span>'}
          </div>
        </div>
      `;
    }

    document.getElementById('panel-notes').innerHTML = `
      <div class="note-card note-card-urgent">
        <h4>Lưu ý áp dụng thực tiễn</h4>
        <p style="margin:0;font-size:14px;">${escapeHtml(doc.subtitle || '')}</p>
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

    // Update bookmark star button state
    const bmBtn = document.getElementById('bookmarkArticleBtn');
    const bmIcon = document.getElementById('bookmarkStarIcon');
    const isBm = state.bookmarks.has(`${activeCode}:${item.id}`);
    bmBtn.classList.toggle('is-bookmarked', isBm);
    bmIcon.textContent = isBm ? '★' : '☆';

    if (activeCode === 'docs') {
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
      document.getElementById('panel-content').innerHTML = `<div class="legal-body">${formatBodyParagraphs(item.body, { code: activeCode, withClauseAnchors: true })}</div>`;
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
    const titleStr = activeCode === 'docs' ? item.title : `${item.label}. ${item.title}`;
    const newParas = (item.body || []).map((p) => `<p style="margin:0 0 6pt;text-align:justify;">${escapeHtml(p)}</p>`).join('');
    const oldParas = (item.oldBody || []).map((p) => `<p style="margin:0 0 6pt;text-align:justify;">${escapeHtml(p)}</p>`).join('');
    const gEntries = activeCode !== 'docs' ? getArticleGuidingEntries(activeCode, item.id) : [];
    const gHtml = gEntries.length
      ? `<h3>Văn bản hướng dẫn thi hành liên quan</h3><ul>${gEntries.map((ge) => `<li><strong>${escapeHtml(ge.doc.code)} (${escapeHtml(ge.link.sourceRef)}):</strong> ${escapeHtml(ge.link.summary)}</li>`).join('')}</ul>`
      : '';
    const pNote = state.personalNotes[`${activeCode}:${item.id}`];
    const pNoteHtml = pNote ? `<h3>Ghi chú nghiệp vụ cá nhân</h3><p>${escapeHtml(pNote)}</p>` : '';

    const compareSection =
      activeCode !== 'docs' && item.oldBody && item.oldBody.length
        ? `<table border="1" cellspacing="0" cellpadding="8" style="width:100%;border-collapse:collapse;font-family:'Times New Roman',serif;font-size:12pt;">
            <tr style="background:#EAF4F0;font-weight:bold;">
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

  // Phase 3: Statutory Effective-Date & Transition Rule Evaluator
  function evaluateTransitionRule() {
    const code = document.getElementById('transCodeSelect').value;
    const rawArt = document.getElementById('transArtInput').value.trim().replace(/^điều\s*/i, '');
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
    const matchedItem = rawArt
      ? ds.find((x) => String(x.num || '').toLowerCase() === rawArt.toLowerCase() || String(x.oldNum || '').toLowerCase() === rawArt.toLowerCase())
      : null;

    const bullets = [];
    let headline = '';

    if (code === 'blhs') {
      const isAfterEff = actDate >= '2027-03-01';
      if (isAfterEff) {
        headline = 'Áp dụng Bộ luật Hình sự năm 2026 (Luật số 36/2026/QH16)';
        bullets.push('Căn cứ khoản 1 Điều 1 Nghị quyết 54/2026/QH16: Hành vi thực hiện từ 00h00 ngày 01/3/2027 áp dụng thống nhất theo BLHS năm 2026.');
        if (rawArt === '304' || (matchedItem && matchedItem.id === '304')) {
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
        if (rawArt === '113') {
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
      if (['111', '112', '113', '114', '115', '116', '117'].includes(rawArt)) {
        headline = '⚡ Áp dụng NGAY từ ngày công bố 03/12/2026 (Khoản 2 Điều 1 NQ 60/2026/QH16)';
        bullets.push('Thực hiện ngay từ 03/12/2026 đối với điểm đ khoản 3 Điều 111 và các điều 112–117 BLTTHS 2026 về xử lý sớm vật chứng, tài sản (kể cả tài sản số, tiền, tài sản phong tỏa) theo hướng dẫn tại Mục II Công văn 732/TANDTC-PC.');
      } else if (rawArt === '134') {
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
      if (rawArt === '9' || rawArt === '11') {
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

    const jumpBtnHtml = matchedItem
      ? `<div style="margin-top:10px;"><button type="button" class="jump-art-btn" id="transJumpArtBtn" data-jump-code="${code}" data-jump-id="${escapeHtml(matchedItem.id)}">Mở ${escapeHtml(matchedItem.label || `Điều ${matchedItem.num}`)} (${escapeHtml(matchedItem.title)}) →</button></div>`
      : '';

    box.innerHTML = `
      <h4>${escapeHtml(headline)}</h4>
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
      const docs = guidingIndex.byCode[c] || [];
      const docNames = docs.length ? docs.map((d) => d.code).join(', ') : 'Theo dõi tự động VBQPPL mới';
      return `<div class="source-item"><strong>${escapeHtml(m.title)} (${docs.length} VB hướng dẫn):</strong> ${escapeHtml(docNames)}</div>`;
    });
    container.innerHTML = rows.join('');
  }

  async function openXrefPreview(targetCode, targetId) {
    await ensureCodeLoaded(targetCode);
    const ds = getDataset(targetCode);
    const item = ds.find((x) => x.id === targetId || String(x.num || '') === targetId);
    if (!item) {
      showToast('Không tìm thấy điều luật viện dẫn');
      return;
    }
    state.xrefTarget = { code: targetCode, id: item.id };
    const meta = CODE_META[targetCode];
    document.getElementById('xrefModalTitle').textContent =
      targetCode === 'docs' ? `${item.code} — ${item.title}` : `${meta.pill} — ${item.label}. ${item.title}`;
    const paras = item.status === 'abolished' ? item.oldBody : item.body;
    document.getElementById('xrefModalBody').innerHTML = formatBodyParagraphs((paras || []).slice(0, 18));
    document.getElementById('xrefModal').hidden = false;
  }

  function closeAllModals() {
    let closed = false;
    ['readingModal', 'transitionModal', 'otaModal', 'xrefModal', 'installModal'].forEach((mid) => {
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
      renderList();
      if (state.globalSearch) {
        searchInput.blur();
        return;
      }
      const items = getFilteredItems();
      if (items.length === 1) {
        openItem(items[0].id, true, state.lawGuidingOnly ? 'docs' : null);
      } else if (items.length > 1) {
        const qNorm = stripAccents(state.query.trim());
        const m = qNorm.match(/^(?:dieu\s*)?(\d+[a-z]?)$/i);
        if (m) {
          const target = m[1].toLowerCase();
          const hit = items.find(
            (x) =>
              String(x.num || '').toLowerCase() === target ||
              String(x.oldNum || '').toLowerCase() === target ||
              (x.code && stripAccents(x.code).includes(target))
          );
          if (hit) openItem(hit.id, true, state.lawGuidingOnly ? 'docs' : null);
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

    // Suggestions
    document.getElementById('suggestionChips').addEventListener('click', (e) => {
      const btn = e.target.closest('.suggestion-chip');
      if (!btn) return;
      const val = btn.dataset.suggest;
      searchInput.value = val;
      clearBtn.hidden = false;
      state.query = val;
      renderList();
    });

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

    // Chapter jump
    document.getElementById('chapterJumpSelect').addEventListener('change', (e) => {
      const cid = e.target.value;
      if (!cid) return;
      const target = document.getElementById(cid);
      if (!target) return;
      const listEl = document.getElementById('articleList');
      if (window.innerWidth >= 960 && getComputedStyle(listEl).overflowY === 'auto') {
        listEl.scrollTo({ top: Math.max(0, target.offsetTop - listEl.offsetTop), behavior: 'smooth' });
      } else {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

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

    // Detail card interactive delegates (diff mode, jump links, clause anchors, xrefs, OTA shortcut)
    document.getElementById('detailCard').addEventListener('click', async (e) => {
      const diffBtn = e.target.closest('.diff-mode-btn');
      if (diffBtn) {
        state.diffMode = diffBtn.dataset.diffMode;
        renderDetail();
        return;
      }
      const clauseBtn = e.target.closest('[data-clause-target]');
      if (clauseBtn) {
        const el = document.getElementById(clauseBtn.dataset.clauseTarget);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const xrefBtn = e.target.closest('.xref-link');
      if (xrefBtn) {
        openXrefPreview(xrefBtn.dataset.xrefCode, xrefBtn.dataset.xrefId);
        return;
      }
      if (e.target.closest('[data-open-ota]')) {
        document.getElementById('otaModal').hidden = false;
        return;
      }
      const jumpBtn = e.target.closest('.jump-art-btn');
      if (jumpBtn) {
        const targetCode = jumpBtn.dataset.jumpCode;
        const targetId = jumpBtn.dataset.jumpId;
        state.detailTab = 'content';
        await selectCode(targetCode, { selectedId: targetId });
        openItem(targetId);
      }
    });

    // Detail action buttons: Bookmark, Export Word, Copy, Share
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
        activeCode === 'docs'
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
      document.getElementById('transCodeSelect').value = state.code === 'docs' ? 'blhs' : state.code;
      await ensureAllCodesLoaded();
      evaluateTransitionRule();
      document.getElementById('transitionModal').hidden = false;
    });
    ['transCodeSelect', 'transArtInput', 'transActDate', 'transStageSelect'].forEach((id) => {
      const el = document.getElementById(id);
      el.addEventListener('input', evaluateTransitionRule);
      el.addEventListener('change', evaluateTransitionRule);
    });
    document.getElementById('transitionResultBox').addEventListener('click', async (e) => {
      const jb = e.target.closest('#transJumpArtBtn');
      if (!jb) return;
      document.getElementById('transitionModal').hidden = true;
      const tc = jb.dataset.jumpCode;
      const tid = jb.dataset.jumpId;
      state.detailTab = 'notes';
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

    // OTA Update Center Modal
    const openOtaModal = () => {
      renderOtaPerLawStats();
      if (window.LuatOtaSync) {
        document.getElementById('otaEndpointInput').value = window.LuatOtaSync.getEndpoint();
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
      // Clear cached _extraSearch on articles so newly attached guidingLinks are searchable immediately
      ['blhs', 'bltths', 'cqdt', 'xlvphc', 'docs'].forEach((c) => {
        getDataset(c).forEach((it) => {
          delete it._extraSearch;
        });
      });
      rebuildGuidingIndex();
      if (info && info.version) {
        const pill = document.getElementById('otaCurrentVerPill');
        if (pill) pill.textContent = `Phiên bản dữ liệu ${info.version}`;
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
      renderFilterButtons();
      renderList();
      if (state.selectedId) renderDetail();
    };
  }

  async function boot() {
    loadUserPrefs();
    rebuildGuidingIndex();
    initEvents();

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

    // Handle deep link hash e.g. #blhs/156 or #xlvphc/old_96
    const hash = window.location.hash.replace(/^#/, '');
    if (hash.includes('/')) {
      const [c, id] = hash.split('/');
      if (CODE_META[c]) {
        await selectCode(c, { selectedId: id, skipHash: true });
        openItem(id, false);
        return;
      }
    }

    await selectCode('blhs');

    if (!window.LUAT_SINGLE_FILE) {
      setTimeout(() => {
        if (!window.LUAT_DATA_BLTTHS) loadScriptOnce('./data/bltths.js').catch(() => {});
        if (!window.LUAT_DATA_CQDT) loadScriptOnce('./data/cqdt.js').catch(() => {});
        if (!window.LUAT_DATA_XLVPHC) loadScriptOnce('./data/xlvphc.js').catch(() => {});
      }, 700);
    }

    // Quiet background OTA check when online
    if (window.LuatOtaSync && navigator.onLine) {
      setTimeout(() => {
        window.LuatOtaSync.checkAndSync({ manual: false }).catch(() => {});
      }, 1800);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
