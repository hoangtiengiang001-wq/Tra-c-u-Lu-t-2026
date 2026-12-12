(function () {
  'use strict';

  const DB_NAME = 'TraCuuLuat2026_OTA';
  const DB_VER = 1;
  const ENDPOINT_KEY = 'tcl2026_ota_endpoint';
  const FALLBACK_DOCS_KEY = 'tcl2026_ota_docs_fallback';
  const FALLBACK_META_KEY = 'tcl2026_ota_meta_fallback';
  const BASE_VERSION = '2026.12.5';
  const BUNDLED_VERSION = BASE_VERSION;
  const APP_VERSION = '2.3.1';
  const APP_VERSION_CODE = 14;
  const OFFICIAL_OTA_URL = 'https://hoangtiengiang001-wq.github.io/Tra-c-u-Lu-t-2026/updates/manifest.json';
  const GITHUB_REPO = 'hoangtiengiang001-wq/Tra-c-u-Lu-t-2026';
  const GITHUB_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
  const GITHUB_RELEASE_PAGE = `https://github.com/${GITHUB_REPO}/releases/latest`;
  const GITHUB_LATEST_APK_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/TraCuuLuat2026.apk`;
  const RELEASE_CACHE_KEY = 'tcl2026_gh_release_cache';
  const DISMISSED_RELEASE_KEY = 'tcl2026_dismissed_app_release';
  const RELEASE_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours for quiet background checks

  const BUNDLED_DOC_MAP = new Map(
    (Array.isArray(window.LUAT_DATA_DOCS) ? window.LUAT_DATA_DOCS : []).map((d) => [d.id, d])
  );

  let dbPromise = null;
  let currentVersion = BUNDLED_VERSION;
  let lastManifestAppRelease = null;

  function getInstalledAppVersion() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionName === 'function') {
        const v = String(window.AndroidBridge.getAppVersionName() || '').trim();
        if (v) return v.replace(/^v/i, '');
      }
    } catch (_) {}
    return APP_VERSION;
  }

  function getInstalledAppVersionCode() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionCode === 'function') {
        const c = Number(window.AndroidBridge.getAppVersionCode());
        if (Number.isFinite(c) && c > 0) return c;
      }
    } catch (_) {}
    return APP_VERSION_CODE;
  }

  function openApkDownload(url) {
    const target = String(url || GITHUB_LATEST_APK_URL).trim();
    if (!/^https:\/\//i.test(target)) return false;
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
        window.AndroidBridge.openExternalUrl(target);
        return true;
      }
    } catch (_) {}
    try {
      window.open(target, '_blank', 'noopener,noreferrer');
      return true;
    } catch (_) {
      window.location.href = target;
      return true;
    }
  }

  function getDismissedReleaseVersion() {
    try {
      return localStorage.getItem(DISMISSED_RELEASE_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function dismissReleaseVersion(ver) {
    try {
      if (ver) localStorage.setItem(DISMISSED_RELEASE_KEY, String(ver));
    } catch (_) {}
  }

  function compareVersions(a, b) {
    const pa = String(a || '0').replace(/[^0-9.]/g, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').replace(/[^0-9.]/g, '').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da !== db) return da - db;
    }
    return 0;
  }

  function isStaleAgainstBundled(doc, fallbackVersion) {
    if (!doc || !doc.id) return true;
    if (doc._otaManual === true) return false;
    const bundled = BUNDLED_DOC_MAP.get(doc.id);
    if (!bundled) return false;
    const docVer = doc._otaVersion || fallbackVersion || '0.0.0';
    if (compareVersions(docVer, BUNDLED_VERSION) <= 0) return true;
    // Also reject stale pre-lawEra records when bundled doc already has lawEra metadata
    if (bundled.lawEra && !doc.lawEra) return true;
    return false;
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err || new Error('IndexedDB open failed'));
      };
      const timer = setTimeout(() => fail(new Error('IndexedDB open timed out')), 1500);
      try {
        const req = indexedDB.open(DB_NAME, DB_VER);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('docs')) {
            db.createObjectStore('docs', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'key' });
          }
        };
        req.onsuccess = () => {
          if (settled) {
            try { req.result.close(); } catch (_) {}
            return;
          }
          settled = true;
          clearTimeout(timer);
          resolve(req.result);
        };
        req.onerror = () => fail(req.error);
        req.onblocked = () => fail(new Error('IndexedDB open blocked'));
      } catch (err) {
        fail(err);
      }
    });
    return dbPromise;
  }

  async function readAllStoredDocs() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('docs', 'readonly');
        const req = tx.objectStore('docs').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      try {
        return JSON.parse(localStorage.getItem(FALLBACK_DOCS_KEY) || '[]');
      } catch (_) {
        return [];
      }
    }
  }

  async function saveDocsToStore(docs) {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('docs', 'readwrite');
        const store = tx.objectStore('docs');
        docs.forEach((d) => store.put(d));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      try {
        const prev = JSON.parse(localStorage.getItem(FALLBACK_DOCS_KEY) || '[]');
        const map = new Map(prev.map((x) => [x.id, x]));
        docs.forEach((d) => map.set(d.id, d));
        localStorage.setItem(FALLBACK_DOCS_KEY, JSON.stringify(Array.from(map.values())));
      } catch (_) {}
    }
  }

  async function deleteDocsFromStore(ids) {
    if (!ids || !ids.length) return;
    try {
      const db = await openDb();
      await new Promise((resolve) => {
        const tx = db.transaction('docs', 'readwrite');
        const store = tx.objectStore('docs');
        ids.forEach((id) => store.delete(id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {
      try {
        const delSet = new Set(ids);
        const prev = JSON.parse(localStorage.getItem(FALLBACK_DOCS_KEY) || '[]');
        localStorage.setItem(FALLBACK_DOCS_KEY, JSON.stringify(prev.filter((x) => !delSet.has(x.id))));
      } catch (_) {}
    }
  }

  async function readMeta(key, fallback) {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction('meta', 'readonly');
        const req = tx.objectStore('meta').get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
        req.onerror = () => resolve(fallback);
      });
    } catch (e) {
      try {
        const all = JSON.parse(localStorage.getItem(FALLBACK_META_KEY) || '{}');
        return all[key] !== undefined ? all[key] : fallback;
      } catch (_) {
        return fallback;
      }
    }
  }

  async function writeMeta(key, value) {
    try {
      const db = await openDb();
      await new Promise((resolve) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {
      try {
        const all = JSON.parse(localStorage.getItem(FALLBACK_META_KEY) || '{}');
        all[key] = value;
        localStorage.setItem(FALLBACK_META_KEY, JSON.stringify(all));
      } catch (_) {}
    }
  }

  // Compact pure-JS SHA-256 fallback when crypto.subtle is unavailable
  function sha256Fallback(bytes) {
    const K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    const rotr = (n, x) => (x >>> n) | (x << (32 - n));
    const l = bytes.length;
    const bitLenHi = Math.floor((l * 8) / 0x100000000);
    const bitLenLo = (l * 8) >>> 0;
    const padLen = ((l + 9 + 63) & ~63);
    const buf = new Uint8Array(padLen);
    buf.set(bytes);
    buf[l] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, bitLenHi, false);
    dv.setUint32(padLen - 4, bitLenLo, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const W = new Uint32Array(64);

    for (let i = 0; i < padLen; i += 64) {
      for (let t = 0; t < 16; t++) W[t] = dv.getUint32(i + t * 4, false);
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
        const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
        const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
  }

  async function computeSha256Hex(uint8) {
    if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function') {
      try {
        const hashBuf = await window.crypto.subtle.digest('SHA-256', uint8);
        return Array.from(new Uint8Array(hashBuf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } catch (e) {}
    }
    return sha256Fallback(uint8);
  }

  function validateSafeDoc(doc) {
    if (!doc || typeof doc !== 'object' || !doc.id || !doc.code || !doc.title) {
      throw new Error('Thiếu trường định danh văn bản (id, code, title)');
    }
    const checkStr = `${doc.title}\n${(doc.body || []).slice(0, 25).join('\n')}`;
    if (/(?:^|[^0-9A-Za-zÀ-ỹĐđ])(TUYỆT MẬT|TỐI MẬT|LƯU HÀNH NỘI BỘ)(?=[^0-9A-Za-zÀ-ỹĐđ]|$)/i.test(checkStr)) {
      throw new Error('Từ chối tích hợp: phát hiện dấu hiệu văn bản mật / nội bộ');
    }
    if (!Array.isArray(doc.targetCodes)) doc.targetCodes = [];
    if (!Array.isArray(doc.guidingLinks)) doc.guidingLinks = [];
    if (!Array.isArray(doc.body)) doc.body = [];
    return doc;
  }

  function mergeDocsIntoRuntime(otaDocs, fallbackVersion) {
    if (!window.LUAT_DATA_DOCS) window.LUAT_DATA_DOCS = [];
    const existingIdx = new Map(window.LUAT_DATA_DOCS.map((d, i) => [d.id, i]));
    let added = 0;
    otaDocs.forEach((doc) => {
      if (isStaleAgainstBundled(doc, fallbackVersion)) return;
      if (existingIdx.has(doc.id)) {
        window.LUAT_DATA_DOCS[existingIdx.get(doc.id)] = doc;
      } else {
        window.LUAT_DATA_DOCS.push(doc);
        existingIdx.set(doc.id, window.LUAT_DATA_DOCS.length - 1);
        added++;
      }
    });
    return added;
  }

  function getDefaultEndpoint() {
    if (window.location.protocol === 'file:' || window.LUAT_SINGLE_FILE || window.AndroidBridge) {
      return OFFICIAL_OTA_URL;
    }
    return './updates/manifest.json';
  }

  function getEndpoint() {
    try {
      return localStorage.getItem(ENDPOINT_KEY) || getDefaultEndpoint();
    } catch (e) {
      return getDefaultEndpoint();
    }
  }

  function setEndpoint(url) {
    try {
      if (url) localStorage.setItem(ENDPOINT_KEY, url);
      else localStorage.removeItem(ENDPOINT_KEY);
    } catch (e) {}
  }

  async function hydrateFromIndexedDB() {
    const savedVer = await readMeta('currentVersion', '0.0.0');
    const storedDocs = await readAllStoredDocs();
    const staleIds = [];
    const freshDocs = [];

    storedDocs.forEach((doc) => {
      if (isStaleAgainstBundled(doc, savedVer)) {
        staleIds.push(doc.id);
      } else {
        freshDocs.push(doc);
      }
    });

    if (staleIds.length) {
      await deleteDocsFromStore(staleIds);
    }

    currentVersion = compareVersions(savedVer, BUNDLED_VERSION) >= 0 ? savedVer : BUNDLED_VERSION;
    if (compareVersions(savedVer, BUNDLED_VERSION) < 0 || staleIds.length) {
      await writeMeta('currentVersion', currentVersion);
    }

    if (freshDocs.length) {
      mergeDocsIntoRuntime(freshDocs, currentVersion);
    }
    const bundledCount = (window.LUAT_DATA_DOCS || []).length;
    if (typeof window.__onLuatOtaUpdated === 'function') {
      window.__onLuatOtaUpdated({
        version: currentVersion,
        appVersion: APP_VERSION,
        addedCount: 0,
        dataChanged: freshDocs.length > 0,
        showBanner: false,
        summaryText: freshDocs.length
          ? `Đang dùng bộ dữ liệu tích hợp v${BUNDLED_VERSION} (${bundledCount} văn bản) + ${freshDocs.length} VBQPPL đồng bộ bổ sung ngoại tuyến.`
          : `Đang sử dụng bộ dữ liệu chuẩn hóa v${BUNDLED_VERSION} (${bundledCount} văn bản hướng dẫn, đối chiếu đúng đời luật 2015/2026) — hoạt động 100% ngoại tuyến.`
      });
    }
  }

  async function checkAndSync(opts = {}) {
    const endpoint = getEndpoint();
    if (typeof navigator !== 'undefined' && navigator.onLine === false && /^https?:/i.test(endpoint)) {
      return { offline: true, addedCount: 0, version: currentVersion };
    }
    if ((window.location.protocol === 'file:' || window.LUAT_SINGLE_FILE) && endpoint.startsWith('./')) {
      return { offline: !navigator.onLine, addedCount: 0, version: currentVersion };
    }

    try {
      const resp = await fetch(endpoint, { cache: 'no-store' });
      if (!resp.ok) {
        return { offline: false, addedCount: 0, version: currentVersion };
      }
      const manifest = await resp.json();
      if (manifest && manifest.appRelease && manifest.appRelease.versionName) {
        lastManifestAppRelease = {
          versionName: String(manifest.appRelease.versionName).replace(/^v/i, '').trim(),
          versionCode: Number(manifest.appRelease.versionCode || 0),
          releasedAt: manifest.appRelease.releasedAt || manifest.publishedAt || '',
          apkUrl: manifest.appRelease.apkUrl || GITHUB_LATEST_APK_URL,
          apkName: manifest.appRelease.apkName || 'TraCuuLuat2026.apk',
          apkSizeBytes: Number(manifest.appRelease.apkSizeBytes || 0),
          apkSha256: manifest.appRelease.apkSha256 || '',
          releasePageUrl: manifest.appRelease.releasePageUrl || GITHUB_RELEASE_PAGE,
          notes: manifest.appRelease.notes || '',
          source: 'manifest'
        };
      }
      const applied = new Set(await readMeta('appliedPacks', []));
      const packs = Array.isArray(manifest.packs) ? manifest.packs : [];
      const baseUrl = new URL(endpoint, window.location.href);
      let totalAdded = 0;
      const newlyFetchedDocs = [];

      for (const pack of packs) {
        if (!pack || !pack.version) continue;
        // Never allow an older/already-bundled remote OTA pack to downgrade bundled app data
        if (compareVersions(pack.version, BUNDLED_VERSION) <= 0) continue;
        const packKey = pack.sha256 ? `${pack.version}:${String(pack.sha256).slice(0, 12)}` : pack.version;
        if (applied.has(packKey) || (!pack.sha256 && applied.has(pack.version))) continue;

        const packUrl = new URL(pack.url.replace(/^\.\/updates\//, './'), baseUrl).href;
        const pResp = await fetch(packUrl, { cache: 'no-store' });
        if (!pResp.ok) continue;
        const buf = new Uint8Array(await pResp.arrayBuffer());
        if (pack.sha256) {
          const actualHash = await computeSha256Hex(buf);
          if (actualHash.toLowerCase() !== String(pack.sha256).toLowerCase()) {
            throw new Error(`Sai lệch mã kiểm tra SHA-256 của gói ${pack.version}`);
          }
        }
        const packJson = JSON.parse(new TextDecoder('utf-8').decode(buf));
        const validDocs = (packJson.documents || []).map((rawDoc) => {
          const d = validateSafeDoc(rawDoc);
          d._otaVersion = pack.version;
          return d;
        });
        newlyFetchedDocs.push(...validDocs);
        applied.add(pack.version);
        applied.add(packKey);
      }

      if (newlyFetchedDocs.length) {
        await saveDocsToStore(newlyFetchedDocs);
        totalAdded = mergeDocsIntoRuntime(newlyFetchedDocs, manifest.version || currentVersion);
      }
      if (manifest.version && compareVersions(manifest.version, currentVersion) > 0) {
        currentVersion = manifest.version;
        await writeMeta('currentVersion', currentVersion);
      }
      await writeMeta('appliedPacks', Array.from(applied));
      await writeMeta('lastCheckedAt', new Date().toISOString());

      const allStored = await readAllStoredDocs();
      if (typeof window.__onLuatOtaUpdated === 'function') {
        window.__onLuatOtaUpdated({
          version: currentVersion,
          appVersion: APP_VERSION,
          addedCount: totalAdded,
          dataChanged: newlyFetchedDocs.length > 0,
          showBanner: totalAdded > 0 && !opts.manual,
          summaryText: allStored.length
            ? `Đã đồng bộ ${allStored.length} VBQPPL hướng dẫn bổ sung trong IndexedDB (Phiên bản dữ liệu: ${currentVersion}).`
            : `Dữ liệu ở phiên bản mới nhất (${currentVersion}) — chưa phát sinh thêm gói VBQPPL mới.`
        });
      }
      return { offline: false, addedCount: totalAdded, version: currentVersion };
    } catch (err) {
      if (opts.manual) throw err;
      return { offline: true, addedCount: 0, version: currentVersion };
    }
  }

  async function importPackJson(rawJsonText) {
    const parsed = JSON.parse(rawJsonText);
    const rawDocs = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.documents)
        ? parsed.documents
        : [parsed];
    const manualVer = parsed.packVersion ? String(parsed.packVersion) : '9999.0.0';
    const validDocs = rawDocs.map((rawDoc) => {
      const d = validateSafeDoc(rawDoc);
      d._otaManual = true;
      d._otaVersion = manualVer;
      return d;
    });
    await saveDocsToStore(validDocs);
    mergeDocsIntoRuntime(validDocs, manualVer);
    if (parsed.packVersion && compareVersions(String(parsed.packVersion), currentVersion) > 0) {
      currentVersion = String(parsed.packVersion);
      await writeMeta('currentVersion', currentVersion);
    }
    const allStored = await readAllStoredDocs();
    if (typeof window.__onLuatOtaUpdated === 'function') {
      window.__onLuatOtaUpdated({
        version: currentVersion,
        appVersion: APP_VERSION,
        addedCount: validDocs.length,
        dataChanged: validDocs.length > 0,
        showBanner: true,
        summaryText: `Đang lưu ${allStored.length} VBQPPL cập nhật bổ sung trong IndexedDB (dùng được 100% ngoại tuyến).`
      });
    }
    return validDocs.length;
  }

  function parseGitHubReleasePayload(gh) {
    if (!gh || typeof gh !== 'object' || !gh.tag_name) return null;
    const ver = String(gh.tag_name).replace(/^v/i, '').trim();
    const assets = Array.isArray(gh.assets) ? gh.assets : [];
    const apkAsset = assets.find((a) => a && /\.apk$/i.test(String(a.name || ''))) || null;
    return {
      versionName: ver,
      versionCode: 0,
      releasedAt: gh.published_at || gh.created_at || '',
      apkUrl: (apkAsset && apkAsset.browser_download_url) || GITHUB_LATEST_APK_URL,
      apkName: (apkAsset && apkAsset.name) || 'TraCuuLuat2026.apk',
      apkSizeBytes: (apkAsset && Number(apkAsset.size || 0)) || 0,
      apkSha256: '',
      releasePageUrl: gh.html_url || GITHUB_RELEASE_PAGE,
      notes: String(gh.body || gh.name || '').trim(),
      source: 'github_releases'
    };
  }

  function pickNewerRelease(relA, relB) {
    if (!relA) return relB || null;
    if (!relB) return relA;
    const cmp = compareVersions(relA.versionName, relB.versionName);
    if (cmp > 0) return relA;
    if (cmp < 0) return relB;
    // Same versionName: prefer GitHub release with direct asset info, merging versionCode/sha256 from manifest
    return {
      ...relB,
      ...relA,
      versionCode: Math.max(Number(relA.versionCode || 0), Number(relB.versionCode || 0)),
      apkSha256: relA.apkSha256 || relB.apkSha256 || '',
      apkSizeBytes: relA.apkSizeBytes || relB.apkSizeBytes || 0,
      notes: relA.notes || relB.notes || ''
    };
  }

  async function checkAppReleaseUpdate(opts = {}) {
    const installedVer = getInstalledAppVersion();
    const installedCode = getInstalledAppVersionCode();
    const releaseApiUrl = opts.apiUrl || GITHUB_RELEASE_API;
    let ghRel = null;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const out = {
        offline: true,
        installedVersion: installedVer,
        installedVersionCode: installedCode,
        latest: lastManifestAppRelease,
        hasUpdate: false,
        dismissed: false
      };
      if (typeof window.__onAppReleaseChecked === 'function') window.__onAppReleaseChecked(out);
      return out;
    }

    // Read short-lived local cache for background checks to avoid GitHub API 60 req/hr IP limit
    if (!opts.manual && !opts.apiUrl) {
      try {
        const cached = JSON.parse(localStorage.getItem(RELEASE_CACHE_KEY) || 'null');
        if (cached && cached.ts && Date.now() - cached.ts < RELEASE_CACHE_TTL_MS && cached.release) {
          ghRel = cached.release;
        }
      } catch (_) {}
    }

    const isLocalHost = window.location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '');
    if (!ghRel && (opts.manual || opts.apiUrl || !isLocalHost)) {
      try {
        const resp = await fetch(releaseApiUrl, {
          cache: 'no-store',
          headers: { Accept: 'application/vnd.github+json' }
        });
        if (resp.ok) {
          const payload = await resp.json();
          ghRel = parseGitHubReleasePayload(payload);
          if (ghRel && !opts.apiUrl) {
            try {
              localStorage.setItem(RELEASE_CACHE_KEY, JSON.stringify({ ts: Date.now(), release: ghRel }));
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    // Also pull manifest.appRelease if we haven't fetched manifest yet (zero rate-limit fallback!)
    if (!lastManifestAppRelease && !opts.skipManifest) {
      try {
        const ep = getEndpoint();
        if (!((window.location.protocol === 'file:' || window.LUAT_SINGLE_FILE) && ep.startsWith('./'))) {
          const mr = await fetch(ep, { cache: 'no-store' });
          if (mr.ok) {
            const m = await mr.json();
            if (m && m.appRelease && m.appRelease.versionName) {
              lastManifestAppRelease = {
                versionName: String(m.appRelease.versionName).replace(/^v/i, '').trim(),
                versionCode: Number(m.appRelease.versionCode || 0),
                releasedAt: m.appRelease.releasedAt || m.publishedAt || '',
                apkUrl: m.appRelease.apkUrl || GITHUB_LATEST_APK_URL,
                apkName: m.appRelease.apkName || 'TraCuuLuat2026.apk',
                apkSizeBytes: Number(m.appRelease.apkSizeBytes || 0),
                apkSha256: m.appRelease.apkSha256 || '',
                releasePageUrl: m.appRelease.releasePageUrl || GITHUB_RELEASE_PAGE,
                notes: m.appRelease.notes || '',
                source: 'manifest'
              };
            }
          }
        }
      } catch (_) {}
    }

    const latest = pickNewerRelease(ghRel, lastManifestAppRelease);
    let hasUpdate = false;
    if (latest && latest.versionName) {
      const cmp = compareVersions(latest.versionName, installedVer);
      if (cmp > 0) hasUpdate = true;
      else if (cmp === 0 && latest.versionCode > installedCode) hasUpdate = true;
    }

    const dismissed = Boolean(latest && latest.versionName && getDismissedReleaseVersion() === latest.versionName);
    const result = {
      offline: false,
      installedVersion: installedVer,
      installedVersionCode: installedCode,
      latest,
      hasUpdate,
      dismissed,
      manual: Boolean(opts.manual)
    };
    if (typeof window.__onAppReleaseChecked === 'function') {
      window.__onAppReleaseChecked(result);
    }
    return result;
  }

  window.LuatOtaSync = {
    APP_VERSION,
    APP_VERSION_CODE,
    BUNDLED_VERSION,
    GITHUB_REPO,
    GITHUB_RELEASE_API,
    GITHUB_RELEASE_PAGE,
    GITHUB_LATEST_APK_URL,
    compareVersions,
    getInstalledAppVersion,
    getInstalledAppVersionCode,
    openApkDownload,
    dismissReleaseVersion,
    checkAppReleaseUpdate,
    hydrateFromIndexedDB,
    checkAndSync,
    importPackJson,
    getEndpoint,
    setEndpoint
  };
})();

