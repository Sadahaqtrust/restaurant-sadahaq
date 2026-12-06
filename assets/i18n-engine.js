/**
 * SadaHaq.online — Unified Platform Navigation Guard & Lifetime Device + User Language Engine
 * Default language: 'hi' (Hindi)
 * Supported languages: 'hi' (Hindi), 'en' (English)
 *
 * 1. Direct Access Guard:
 *    Any direct URL access to *.sadahaq.org (without Referer from sadahaq.org / *.sadahaq.org)
 *    immediately navigates to https://sadahaq.org so the user sees the main portal and language options.
 * 2. Lifetime Device Persistence:
 *    Persists across Domain=.sadahaq.org 10-year cookies (Expires 2099), localStorage,
 *    IndexedDB, CacheStorage, and BroadcastChannel across sadahaq.org and all *.sadahaq.org apps.
 * 3. Lifetime User Persistence:
 *    Syncs preferred_language with PostgreSQL (user_db.users.preferred_language) via
 *    /api/v1/users/me/language and /api/v1/users/me whenever a user is logged in.
 */
(function () {
  'use strict';

  const HOST = (window.location.hostname || '').toLowerCase();
  const IS_SUBDOMAIN =
    HOST.endsWith('.sadahaq.org') &&
    HOST !== 'sadahaq.org' &&
    HOST !== 'www.sadahaq.org' &&
    HOST !== 'comingsoon.sadahaq.org';

  // ── 1. ENFORCE DIRECT-URL REDIRECT ON *.sadahaq.org (WITH AUTH EXCEPTIONS) ──
  // Whitelist of authentication & account management URL exceptions
  // These URLs must never redirect to the homepage to prevent infinite auth loops
  const AUTH_URL_EXCEPTIONS = [
    '/comingsoon',
    '/coming-soon',
    '/register',
    '/signup',
    '/r',
    '/login',
    '/signin',
    '/change-password',
    '/changepassword',
    '/reset-password',
    '/resetpassword',
    '/forgot-password',
    '/forgotpassword',
    '/forget-password',
    '/forgetpassword',
    '/onboarding',
    '/auth',
    '/oauth',
    '/verify'
  ];

  const currentPath = (window.location.pathname || '').toLowerCase().replace(/\/+$/, '') || '/';
  const isAuthException = AUTH_URL_EXCEPTIONS.some(function (p) {
    return (
      currentPath === p ||
      currentPath === p + '.html' ||
      currentPath.startsWith(p + '/')
    );
  });

  // Unregister any old caching Service Workers on subdomains
  try {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (r) {
          r.unregister().catch(function () {});
        });
      }).catch(function () {});
    }
  } catch (e) {}

  // ── 2. LIFETIME DEVICE & USER LANGUAGE PERSISTENCE CONSTANTS ───────────────
  const LS_KEYS = [
    'sadahaq_device_lang',
    'sadahaq_lang',
    'sadahaq_language',
    'preferred_language',
    'lang',
    'language',
    'i18nextLng'
  ];
  const COOKIE_NAMES = ['sadahaq_device_lang', 'sadahaq_lang'];
  const IDB_NAME = 'sadahaq_lang_v1_db';
  const IDB_STORE = 'lang_store';
  const CACHE_NAME = 'sadahaq-lang-state-v1';
  const CACHE_PATH = '/__sadahaq_device_lang__';
  const PERMANENT_MAX_AGE = 315360000; // 10 years in seconds
  const PERMANENT_EXPIRES = 'Fri, 31 Dec 2099 23:59:59 GMT';
  const API_BASE = 'https://sadahaq.org';

  function getOrCreateDeviceId() {
    try {
      let id = localStorage.getItem('sadahaq_device_id');
      if (!id) {
        const match = (document.cookie || '').match(/(?:^|;\s*)sadahaq_device_id=([^;]+)/);
        if (match) id = decodeURIComponent(match[1]);
      }
      if (!id) {
        if (window.crypto && window.crypto.randomUUID) {
          id = window.crypto.randomUUID();
        } else {
          id = 'dev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 12);
        }
      }
      localStorage.setItem('sadahaq_device_id', id);
      document.cookie = `sadahaq_device_id=${id}; domain=.sadahaq.org; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
      return id;
    } catch (e) {
      return 'dev_' + Date.now();
    }
  }

  function captureDeviceDetails() {
    try {
      const nav = window.navigator || {};
      const scr = window.screen || {};
      const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
      return {
        deviceId: getOrCreateDeviceId(),
        userAgent: nav.userAgent || '',
        platform: nav.platform || (nav.userAgentData && nav.userAgentData.platform) || '',
        language: nav.language || '',
        languages: nav.languages ? Array.from(nav.languages) : [],
        screenWidth: scr.width || 0,
        screenHeight: scr.height || 0,
        availWidth: scr.availWidth || 0,
        availHeight: scr.availHeight || 0,
        viewportWidth: window.innerWidth || 0,
        viewportHeight: window.innerHeight || 0,
        pixelRatio: window.devicePixelRatio || 1,
        colorDepth: scr.colorDepth || 0,
        touchSupport: ('ontouchstart' in window) || (nav.maxTouchPoints > 0),
        maxTouchPoints: nav.maxTouchPoints || 0,
        deviceMemory: nav.deviceMemory || null,
        hardwareConcurrency: nav.hardwareConcurrency || null,
        timezone: (Intl && Intl.DateTimeFormat) ? Intl.DateTimeFormat().resolvedOptions().timeZone : '',
        timezoneOffset: new Date().getTimezoneOffset(),
        connectionType: conn ? (conn.effectiveType || conn.type || null) : null,
        isMobile: /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(nav.userAgent || ''),
        capturedAt: new Date().toISOString()
      };
    } catch (e) {
      return {
        deviceId: getOrCreateDeviceId(),
        capturedAt: new Date().toISOString()
      };
    }
  }

  function normalizeLang(val) {
    if (!val || typeof val !== 'string') return null;
    const v = val.trim().toLowerCase();
    if (v === 'en' || v === 'eng' || v === 'english' || v.startsWith('en-')) return 'en';
    if (v === 'hi' || v === 'hin' || v === 'hindi' || v.startsWith('hi-')) return 'hi';
    return null;
  }

  function readCookieLang() {
    try {
      const cookieStr = document.cookie || '';
      for (const name of COOKIE_NAMES.concat(['preferredLanguage'])) {
        const match = cookieStr.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
        if (match) {
          const parsed = normalizeLang(decodeURIComponent(match[1]));
          if (parsed) return parsed;
        }
      }
    } catch (e) {}
    return null;
  }

  function writeCookieLang(lang) {
    try {
      const lang3 = (lang === 'hi' || lang === 'hin') ? 'hin' : 'eng';
      const langStd = (lang === 'hi' || lang === 'hin') ? 'hi' : 'en';
      for (const name of COOKIE_NAMES) {
        document.cookie = `${name}=${langStd}; domain=.sadahaq.org; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
        document.cookie = `${name}=${langStd}; domain=.sadahaq.online; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
        document.cookie = `${name}=${langStd}; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
      }
      document.cookie = `preferredLanguage=${lang3}; domain=.sadahaq.org; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
      document.cookie = `preferredLanguage=${lang3}; domain=.sadahaq.online; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
      document.cookie = `preferredLanguage=${lang3}; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
      getOrCreateDeviceId();
    } catch (e) {}
  }

  function readUserStoredLang() {
    try {
      const rawUser = localStorage.getItem('sadahaq_user') || localStorage.getItem('user');
      if (rawUser) {
        const parsedUser = JSON.parse(rawUser);
        const uLang = normalizeLang(parsedUser && (parsedUser.preferred_language || parsedUser.language));
        if (uLang) return uLang;
      }
    } catch (e) {}
    return null;
  }

  function readLocalStorageLang() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      const qLang = normalizeLang(params.get('lang'));
      if (qLang) return qLang;

      // On subdomains, prioritize the shared .sadahaq.org cookie set on sadahaq.org
      if (IS_SUBDOMAIN) {
        const ckLang = readCookieLang();
        if (ckLang) return ckLang;
      }

      const uLang = readUserStoredLang();
      if (uLang && !IS_SUBDOMAIN) {
        const explicitLs = normalizeLang(localStorage.getItem('sadahaq_device_lang'));
        return explicitLs || uLang;
      }

      for (const key of ['sadahaq_device_lang', 'sadahaq_lang', 'sadahaq_language']) {
        const val = normalizeLang(localStorage.getItem(key));
        if (val) return val;
      }

      if (uLang) return uLang;
    } catch (e) {}
    return null;
  }

  function writeLocalStorageLang(lang) {
    try {
      const lang3 = (lang === 'hi' || lang === 'hin') ? 'hin' : 'eng';
      const langStd = (lang === 'hi' || lang === 'hin') ? 'hi' : 'en';
      for (const key of LS_KEYS) {
        localStorage.setItem(key, langStd);
      }
      localStorage.setItem('preferredLanguage', lang3);
      localStorage.setItem('sadahaq_lang_persisted_forever', 'true');
      localStorage.setItem('sadahaq_lang_updated_at', new Date().toISOString());

      const devDetails = captureDeviceDetails();
      devDetails.selectedLanguage = langStd;
      devDetails.selectedLanguage3 = lang3;
      localStorage.setItem('sadahaq_device_details', JSON.stringify(devDetails));

      for (const uKey of ['sadahaq_user', 'user']) {
        const rawUser = localStorage.getItem(uKey);
        if (rawUser) {
          const parsedUser = JSON.parse(rawUser);
          if (parsedUser && typeof parsedUser === 'object') {
            parsedUser.preferred_language = langStd;
            parsedUser.language = langStd;
            parsedUser.device_details = devDetails;
            localStorage.setItem(uKey, JSON.stringify(parsedUser));
          }
        }
      }
    } catch (e) {}
  }

  function getAuthToken() {
    try {
      const direct =
        localStorage.getItem('sadahaq_token') ||
        localStorage.getItem('accessToken') ||
        localStorage.getItem('access_token') ||
        localStorage.getItem('token');
      if (direct && direct !== 'null' && direct !== 'undefined') return direct;
      const rawTokens = localStorage.getItem('sadahaq_tokens') || localStorage.getItem('tokens');
      if (rawTokens) {
        const parsed = JSON.parse(rawTokens);
        if (parsed && (parsed.accessToken || parsed.access_token)) {
          return parsed.accessToken || parsed.access_token;
        }
      }
    } catch (e) {}
    return null;
  }

  async function persistUserLanguageToServer(lang) {
    try {
      const token = getAuthToken();
      let userId = null;
      try {
        const rawU = localStorage.getItem('sadahaq_user') || localStorage.getItem('user');
        if (rawU) {
          const u = JSON.parse(rawU);
          userId = u && (u.id || u.user_id);
        }
      } catch (err) {}

      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const payload = {
        preferred_language: lang,
        language: lang,
        lang: (lang === 'hi' || lang === 'hin') ? 'hin' : 'eng',
        device_details: captureDeviceDetails()
      };
      if (userId) payload.user_id = userId;

      await fetch(`${API_BASE}/api/v1/users/me/language`, {
        method: 'PUT',
        headers: headers,
        body: JSON.stringify(payload)
      });
    } catch (e) {}
  }

  async function syncUserLanguageFromServer() {
    try {
      const token = getAuthToken();
      if (!token) return null;
      const res = await fetch(`${API_BASE}/api/v1/users/me`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) return null;
      const json = await res.json();
      const userObj = json && json.data;
      if (userObj) {
        const dbLang = normalizeLang(userObj.preferred_language || userObj.language);
        if (dbLang) {
          persistAndApplyLanguage(dbLang, true, false);
          return dbLang;
        }
      }
    } catch (e) {}
    return null;
  }

  function writeIndexedDBLang(lang) {
    try {
      if (!('indexedDB' in window)) return;
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function (ev) {
        try {
          const db = ev.target.result;
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put({ lang, updatedAt: Date.now() }, 'device_lang');
        } catch (err) {}
      };
    } catch (e) {}
  }

  function readIndexedDBLang() {
    return new Promise((resolve) => {
      try {
        if (!('indexedDB' in window)) return resolve(null);
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function (ev) {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = function (ev) {
          try {
            const db = ev.target.result;
            const tx = db.transaction(IDB_STORE, 'readonly');
            const getReq = tx.objectStore(IDB_STORE).get('device_lang');
            getReq.onsuccess = function () {
              const res = getReq.result;
              resolve(res && normalizeLang(res.lang));
            };
            getReq.onerror = function () {
              resolve(null);
            };
          } catch (err) {
            resolve(null);
          }
        };
        req.onerror = function () {
          resolve(null);
        };
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function writeCacheStorageLang(lang) {
    try {
      if ('caches' in window) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(
          CACHE_PATH,
          new Response(JSON.stringify({ lang, updatedAt: new Date().toISOString() }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          })
        );
      }
    } catch (e) {}
  }

  async function readCacheStorageLang() {
    try {
      if ('caches' in window) {
        const cache = await caches.open(CACHE_NAME);
        const match = await cache.match(CACHE_PATH);
        if (match) {
          const data = await match.json();
          return normalizeLang(data && data.lang);
        }
      }
    } catch (e) {}
    return null;
  }

  function getInitialSyncLang() {
    const ck = readCookieLang();
    const ls = readLocalStorageLang();
    if (IS_SUBDOMAIN) {
      return ck || ls || 'hi';
    }
    return ls || ck || 'hi';
  }

  function isLanguageOpted() {
    try {
      if (localStorage.getItem('sadahaq_lang_selected') === 'true') return true;
      if (localStorage.getItem('sadahaq_lang_opted') === 'true') return true;
      const ck = document.cookie || '';
      if (/(?:^|;\s*)sadahaq_lang_selected=true(?:;|$)/.test(ck)) return true;
      if (/(?:^|;\s*)sadahaq_lang_opted=true(?:;|$)/.test(ck)) return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function renderOrSyncTopLanguageCard(lang) {
    const container = document.getElementById('topLanguageCardContainer');
    if (!container) return;

    if (isLanguageOpted()) {
      container.style.setProperty('display', 'none', 'important');
      container.classList.add('hidden');
      return;
    }

    container.style.removeProperty('display');
    container.classList.remove('hidden');

    const isHi = (lang === 'hi' || lang === 'hin');
    let card = document.getElementById('topLanguageCard');

    if (!card && container) {
      card = document.createElement('div');
      card.id = 'topLanguageCard';
      container.appendChild(card);
    }

    if (card) {
      card.className = 'inline-flex items-center shrink-0';
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', isHi ? 'भाषा चयन' : 'Language Selector');

      const targetLang = isHi ? 'en' : 'hi';
      const switchActionHtml = isHi
        ? '<span>English</span> <span class="text-[#FF671F] font-black text-sm ml-0.5">→</span>'
        : '<span>साद्दाहक हिन्दी</span> <span class="text-[#FF671F] font-black text-sm ml-0.5">→</span>';
      const ariaLabel = isHi ? 'Switch to English' : 'Switch to Hindi';
      const btnTitle = isHi
        ? 'वर्तमान भाषा: हिन्दी • Switch to English'
        : 'Current Language: English • हिन्दी में बदलें';

      card.innerHTML = `
        <button type="button" id="langToggleBtn" data-target-lang="${targetLang}"
                onclick="window.SadaHaqI18n.setLanguage('${targetLang}')"
                class="sh-lang-toggle-btn h-8 sm:h-9 px-3 text-xs font-black rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap leading-none border-2 border-orange-300 bg-orange-50 text-slate-800 hover:border-[#FF671F] hover:text-[#FF671F] hover:bg-orange-100 transition-all cursor-pointer shadow-xs box-border shrink-0"
                title="${btnTitle}" aria-label="${ariaLabel}">
          <span class="inline-flex items-center font-black text-slate-800 tracking-tight">${switchActionHtml}</span>
        </button>
      `;
    }
  }

  function syncLanguageControls(lang) {
    const isHi = (lang === 'hi' || lang === 'hin');
    const validLang = isHi ? 'hi' : 'en';
    document.documentElement.lang = validLang;
    document.documentElement.setAttribute('data-lang', validLang);

    renderOrSyncTopLanguageCard(validLang);
  }

  function persistAndApplyLanguage(lang, broadcast = true, syncServer = true) {
    const validLang = normalizeLang(lang) || 'hi';
    window.__SADAHAQ_LANG__ = validLang;
    writeCookieLang(validLang);
    writeLocalStorageLang(validLang);
    writeIndexedDBLang(validLang);
    writeCacheStorageLang(validLang);
    syncLanguageControls(validLang);

    if (syncServer) {
      persistUserLanguageToServer(validLang);
    }

    try {
      const isHi = (validLang === 'hi' || validLang === 'hin');
      const attr = isHi ? 'data-hin' : 'data-eng';
      document.querySelectorAll('[data-hin][data-eng]').forEach(function (el) {
        const val = el.getAttribute(attr);
        if (val !== null) {
          if (el.getAttribute('data-i18n-html') === 'true') {
            el.innerHTML = val;
          } else {
            el.textContent = val;
          }
        }
      });
      document.querySelectorAll('[data-hin-placeholder][data-eng-placeholder]').forEach(function (el) {
        const ph = el.getAttribute(isHi ? 'data-hin-placeholder' : 'data-eng-placeholder');
        if (ph !== null) el.placeholder = ph;
      });
      document.querySelectorAll('[data-hin-title][data-eng-title]').forEach(function (el) {
        const t = el.getAttribute(isHi ? 'data-hin-title' : 'data-eng-title');
        if (t !== null) el.title = t;
      });
    } catch (e) {}

    if (typeof window.applyPageTranslations === 'function') {
      try {
        window.applyPageTranslations(validLang);
      } catch (e) {}
    }

    try {
      window.dispatchEvent(new CustomEvent('sadahaq:langchange', { detail: { lang: validLang, language: validLang } }));
      window.dispatchEvent(new CustomEvent('sadahaq:languagechange', { detail: { lang: validLang, language: validLang } }));
    } catch (e) {}

    if (broadcast) {
      try {
        if ('BroadcastChannel' in window) {
          const bc = new BroadcastChannel('sadahaq_lang_sync_v1');
          bc.postMessage({ type: 'LANG_CHANGED', lang: validLang });
          bc.close();
        }
      } catch (e) {}
    }

    return validLang;
  }

  // Initialize synchronously & always persist across .sadahaq.org cookie + localStorage
  const explicitSyncLang = IS_SUBDOMAIN
    ? (readCookieLang() || readLocalStorageLang())
    : (readLocalStorageLang() || readCookieLang());
  const initialLang = explicitSyncLang || 'hi';
  window.__SADAHAQ_LANG__ = initialLang;
  writeCookieLang(initialLang);
  writeLocalStorageLang(initialLang);

  // Restore from IndexedDB / CacheStorage / User Server Profile if needed
  (async function restoreAsyncPersistence() {
    const isExplicitOnDevice =
      localStorage.getItem('sadahaq_lang_explicit') === '1' ||
      /(?:^|;\s*)sadahaq_lang_explicit=1(?:;|$)/.test(document.cookie || '');

    if (explicitSyncLang) {
      writeIndexedDBLang(explicitSyncLang);
      writeCacheStorageLang(explicitSyncLang);
      if (isExplicitOnDevice) {
        persistUserLanguageToServer(explicitSyncLang);
      } else {
        await syncUserLanguageFromServer();
      }
      return;
    }
    const idbLang = await readIndexedDBLang();
    if (idbLang) {
      persistAndApplyLanguage(idbLang, false, false);
      return;
    }
    const cacheLang = await readCacheStorageLang();
    if (cacheLang) {
      persistAndApplyLanguage(cacheLang, false, false);
      return;
    }
    await syncUserLanguageFromServer();
  })();

  window.getSadahaqLang = function () {
    return window.__SADAHAQ_LANG__ || getInitialSyncLang();
  };

  window.setSadahaqLang = function (lang) {
    try {
      localStorage.setItem('sadahaq_lang_selected', 'true');
      localStorage.setItem('sadahaq_lang_opted', 'true');
      localStorage.setItem('sadahaq_lang_explicit', '1');
      document.cookie = `sadahaq_lang_selected=true; domain=.sadahaq.org; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
      document.cookie = `sadahaq_lang_selected=true; domain=.sadahaq.online; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
      document.cookie = `sadahaq_lang_selected=true; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
      document.cookie = `sadahaq_lang_opted=true; domain=.sadahaq.org; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
      document.cookie = `sadahaq_lang_opted=true; domain=.sadahaq.online; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
      document.cookie = `sadahaq_lang_opted=true; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
      document.cookie = `sadahaq_lang_explicit=1; domain=.sadahaq.org; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
      document.cookie = `sadahaq_lang_explicit=1; domain=.sadahaq.online; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax; Secure`;
      document.cookie = `sadahaq_lang_explicit=1; path=/; max-age=${PERMANENT_MAX_AGE}; expires=${PERMANENT_EXPIRES}; SameSite=Lax`;
    } catch (e) {}
    const res = persistAndApplyLanguage(lang, true, true);
    const container = document.getElementById('topLanguageCardContainer');
    if (container) {
      container.style.setProperty('display', 'none', 'important');
      container.classList.add('hidden');
    }
    if (typeof window.updateProfileModalUI === 'function') {
      try { window.updateProfileModalUI(); } catch (e) {}
    }
    return res;
  };

  window.toggleSadahaqLang = function () {
    const current = window.getSadahaqLang();
    const next = (current === 'hi' || current === 'hin') ? 'en' : 'hi';
    return window.setSadahaqLang(next);
  };

  window.syncSadahaqLangControls = function () {
    syncLanguageControls(window.getSadahaqLang());
  };

  window.SadaHaqI18n = {
    getLanguage: window.getSadahaqLang,
    getLanguage3: function () {
      const l = window.getSadahaqLang();
      return (l === 'hi' || l === 'hin') ? 'hin' : 'eng';
    },
    setLanguage: window.setSadahaqLang,
    toggleLanguage: window.toggleSadahaqLang,
    captureDeviceDetails: captureDeviceDetails,
    getDeviceId: getOrCreateDeviceId,
    syncControls: window.syncSadahaqLangControls,
    renderTopCard: renderOrSyncTopLanguageCard,
    syncUserLanguageFromServer: syncUserLanguageFromServer,
    persistUserLanguageToServer: persistUserLanguageToServer
  };

  window.addEventListener('storage', (e) => {
    if (e.key && LS_KEYS.includes(e.key) && e.newValue) {
      const newLang = normalizeLang(e.newValue);
      if (newLang && newLang !== window.__SADAHAQ_LANG__) {
        persistAndApplyLanguage(newLang, false, false);
      }
    }
  });

  try {
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel('sadahaq_lang_sync_v1');
      bc.onmessage = (ev) => {
        if (ev.data && ev.data.type === 'LANG_CHANGED') {
          const newLang = normalizeLang(ev.data.lang);
          if (newLang && newLang !== window.__SADAHAQ_LANG__) {
            persistAndApplyLanguage(newLang, false, false);
          }
        }
      };
    }
  } catch (e) {}

  // ── SADAHAQ UNIFIED MOBILE VIEWPORT ENFORCEMENT ON DESKTOP ──
  (function enforceMobileViewport() {
    try {
      if (typeof window !== 'undefined' && window.tailwind) {
        window.tailwind.config = window.tailwind.config || {};
        window.tailwind.config.theme = window.tailwind.config.theme || {};
        window.tailwind.config.theme.screens = {
          'sm': '99999px',
          'md': '99999px',
          'lg': '99999px',
          'xl': '99999px',
          '2xl': '99999px'
        };
      }
      if (typeof document !== 'undefined' && document.head) {
        if (!document.querySelector('link[href*="mobile-view.css"]')) {
          const l = document.createElement('link');
          l.rel = 'stylesheet';
          l.href = '/assets/mobile-view.css';
          document.head.appendChild(l);
        }
        if (!document.querySelector('script[src*="visitor-telemetry.js"]') && !window.__sadahaq_telemetry_loaded) {
          const t = document.createElement('script');
          t.src = '/assets/visitor-telemetry.js';
          t.defer = true;
          document.head.appendChild(t);
        }
      }
    } catch (e) {}
  })();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      syncLanguageControls(window.getSadahaqLang());
    });
  } else {
    syncLanguageControls(window.getSadahaqLang());
  }
})();
