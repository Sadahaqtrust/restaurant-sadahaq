/**
 * SadaHaq.online — Progressive Web App (PWA) Installation & Device Persistence Engine (v2)
 * Bilingual (Hindi default / English) with zero cross-language character leakage.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'sadahaq_pwa_v2_installed';
  const COOKIE_NAME = 'sadahaq_pwa_v2_installed';
  const BANNER_DISMISSED_KEY = 'sadahaq_pwa_banner_dismissed';
  const STATE_CACHE_NAME = 'sadahaq-pwa-state-v2';
  const INSTALLED_STATE_PATH = '/__sadahaq_pwa_v2_installed__';
  const IDB_NAME = 'sadahaq_pwa_v2_db';
  const IDB_STORE = 'pwa_state';

  function getLang() {
    try {
      if (window.__SADAHAQ_LANG__ === 'en' || window.__SADAHAQ_LANG__ === 'eng') return 'en';
      if (window.__SADAHAQ_LANG__ === 'hi' || window.__SADAHAQ_LANG__ === 'hin') return 'hi';
      if (typeof window.currentLang === 'string') {
        const cl = window.currentLang.toLowerCase();
        if (cl === 'en' || cl === 'eng') return 'en';
        if (cl === 'hi' || cl === 'hin') return 'hi';
      }
      if (document.documentElement && document.documentElement.lang) {
        const dl = document.documentElement.lang.toLowerCase();
        if (dl === 'en' || dl === 'eng') return 'en';
        if (dl === 'hi' || dl === 'hin') return 'hi';
      }
      const ls = localStorage.getItem('preferredLanguage') || localStorage.getItem('sadahaq_device_lang') || localStorage.getItem('sadahaq_lang');
      if (ls) {
        const l = ls.toLowerCase();
        if (l === 'en' || l === 'eng') return 'en';
        if (l === 'hi' || l === 'hin') return 'hi';
      }
      const m = (document.cookie || '').match(/(?:^|;\s*)(?:preferredLanguage|sadahaq_device_lang|sadahaq_lang)=(en|eng|hi|hin)(?:;|$)/i);
      if (m) {
        const c = m[1].toLowerCase();
        if (c === 'en' || c === 'eng') return 'en';
        if (c === 'hi' || c === 'hin') return 'hi';
      }
    } catch (e) {}
    return 'hi';
  }

  const PWA_I18N = {
    hi: {
      headerBtn: 'ऐप इंस्टॉल करें',
      headerBtnTitle: 'अपने डिवाइस पर साद्दाहक सुपर ऐप इंस्टॉल करें',
      heroBtn: 'ऐप इंस्टॉल करें',
      logoBadge: 'हक',
      bannerTitle: 'Sadahaq ऐप इंस्टॉल करें',
      bannerBadge: 'ऐप',
      bannerDesc: 'एक-टैप एक्सेस और ऑफ़लाइन सहायता के लिए साद्दाहक सुपर ऐप इंस्टॉल करें',
      bannerBtn: '📲 ऐप इंस्टॉल करें',
      bannerDismiss: 'अभी बंद करें',
      modalTitle: 'Sadahaq सुपर ऐप इंस्टॉल करें',
      modalSub: 'साद्दाहक.ऑनलाइन आधिकारिक वेब अनुप्रयोग',
      iosTitle: '🍏 आईफोन / आईपैड पर इंस्टॉल करने के चरण:',
      iosStep1: 'नीचे टूलबार में साझा करें (⬆️) बटन पर टैप करें।',
      iosStep2: 'नीचे स्क्रॉल करें और "होम स्क्रीन में जोड़ें" विकल्प चुनें।',
      iosStep3: 'ऊपर दाईं ओर "जोड़ें" पर टैप करें।',
      androidTitle: '🤖 एंड्रॉइड फोन पर इंस्टॉल करने के चरण:',
      androidStep1: 'ब्राउज़र के ऊपरी दाएं कोने में ⋮ (तीन बिंदु मेनू) पर टैप करें।',
      androidStep2: '"ऐप इंस्टॉल करें" या "होम स्क्रीन में जोड़ें" पर टैप करें।',
      androidStep3: 'पॉपअप में "इंस्टॉल करें" की पुष्टि करें।',
      desktopTitle: '💻 कंप्यूटर / मोबाइल ब्राउज़र पर इंस्टॉल कैसे करें:',
      desktopStep1: 'ब्राउज़र की पता पट्टी के दाईं ओर 📲 इंस्टॉल आइकन या ⋮ मेनू में "साद्दाहक इंस्टॉल करें" पर क्लिक करें।',
      desktopStep2: 'यदि आपने पहले ही ऐप इंस्टॉल कर लिया है, तो नीचे हरा बटन दबाएं।',
      feat1Title: '⚡ तेज़ लोडिंग',
      feat1Sub: 'तुरंत प्रारंभ',
      feat2Title: '📶 ऑफ़लाइन मोड',
      feat2Sub: 'बिना इंटरनेट',
      feat3Title: '🔒 100% सुरक्षित',
      feat3Sub: 'सीधा इंस्टॉल',
      tryNativeBtn: '📲 अभी ऐप इंस्टॉल करें',
      confirmInstalledBtn: '✅ इस डिवाइस पर इंस्टॉल हो चुका है (दोबारा न दिखाएं)',
      retryStatus: '💡 कृपया अपने ब्राउज़र की पता पट्टी (ऊपर दाईं ओर 📲 आइकन) या ⋮ मेनू में "ऐप इंस्टॉल करें" पर क्लिक करें। यदि पहले से इंस्टॉल है, तो नीचे हरा बटन दबाएं।',
      readyStatus: '✅ ब्राउज़र इंस्टॉल तैयार है! नीचे "अभी ऐप इंस्टॉल करें" बटन पर क्लिक करें।',
      toastTitle: 'साद्दाहक सुपर ऐप इंस्टॉल हो गया!',
      toastDesc: 'इस डिवाइस पर साद्दाहक ऐप सक्रिय है। इंस्टॉल विकल्प अब इस डिवाइस पर दोबारा नहीं दिखाया जाएगा।'
    },
    en: {
      headerBtn: 'Install App',
      headerBtnTitle: 'Install Sada Haq Super App on your device',
      heroBtn: 'Install App',
      logoBadge: 'SH',
      bannerTitle: 'Install Sadahaq App',
      bannerBadge: 'PWA',
      bannerDesc: 'Install Sada Haq Super App for 1-tap access and offline support',
      bannerBtn: '📲 Install App',
      bannerDismiss: 'Dismiss for now',
      modalTitle: 'Install Sadahaq Super App',
      modalSub: 'SadaHaq.online Official Progressive Web App',
      iosTitle: '🍏 Steps to install on iPhone / iPad (Safari):',
      iosStep1: 'Tap the Share (⬆️) button in the bottom toolbar.',
      iosStep2: 'Scroll down and select "Add to Home Screen".',
      iosStep3: 'Tap "Add" in the top right corner.',
      androidTitle: '🤖 Steps to install on Android (Chrome / Samsung):',
      androidStep1: 'Tap the ⋮ (three-dot menu) in the top right corner of your browser.',
      androidStep2: 'Tap "Install app" or "Add to Home screen".',
      androidStep3: 'Confirm by tapping "Install" in the popup.',
      desktopTitle: '💻 How to install on Desktop / Mobile Browser:',
      desktopStep1: 'Click the 📲 Install icon on the right side of the browser address bar or open the ⋮ menu and select "Install Sada Haq".',
      desktopStep2: 'If you have already installed the app on this device, click the green confirmation button below.',
      feat1Title: '⚡ Fast Loading',
      feat1Sub: 'Instant Launch',
      feat2Title: '📶 Offline Mode',
      feat2Sub: 'Offline Ready',
      feat3Title: '🔒 100% Secure',
      feat3Sub: 'Direct Install',
      tryNativeBtn: '📲 Trigger Browser Install Now',
      confirmInstalledBtn: '✅ Already Installed on This Device (Do Not Show Again)',
      retryStatus: '💡 Please click the 📲 Install icon in your browser address bar or open the ⋮ menu and select "Install app / Add to Home Screen". If already installed, click the green button below.',
      readyStatus: '✅ Browser install is ready! Click the "Trigger Browser Install Now" button below.',
      toastTitle: 'Sada Haq Super App Installed!',
      toastDesc: 'Sada Haq PWA is active on this device. The install prompt will no longer be shown on this device.'
    }
  };

  // Clean up v1 false-positive flags from earlier unprompted click if not in standalone mode
  try {
    const reason = localStorage.getItem('sadahaq_pwa_install_reason');
    if (reason === 'direct_install_button' || reason === 'sync_restore') {
      localStorage.removeItem('sadahaq_pwa_installed');
      localStorage.removeItem('pwa_installed');
      localStorage.removeItem('sadahaq_app_installed');
      localStorage.removeItem('isPwaInstalled');
      localStorage.removeItem('sadahaq_pwa_install_reason');
      document.cookie = 'sadahaq_pwa_installed=; domain=.sadahaq.org; path=/; max-age=0';
      document.cookie = 'sadahaq_pwa_installed=; path=/; max-age=0';
      document.cookie = 'pwa_installed=; domain=.sadahaq.org; path=/; max-age=0';
      document.cookie = 'pwa_installed=; path=/; max-age=0';
    }
  } catch (e) {}

  function hasInstalledCookie() {
    try {
      return /(?:^|;\s*)sadahaq_pwa_v2_installed=(true|1)(?:;|$)/i.test(document.cookie || '');
    } catch (e) {
      return false;
    }
  }

  function setInstalledCookie() {
    try {
      const maxAge = 315360000; // 10 years
      document.cookie = `${COOKIE_NAME}=true; domain=.sadahaq.org; path=/; max-age=${maxAge}; SameSite=Lax; Secure`;
      document.cookie = `${COOKIE_NAME}=true; path=/; max-age=${maxAge}; SameSite=Lax`;
    } catch (e) {}
  }

  function hasInstalledLocalStorage() {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      return val === 'true' || val === '1';
    } catch (e) {
      return false;
    }
  }

  function setInstalledLocalStorage(reason) {
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
      localStorage.setItem('sadahaq_app_installed', 'true');
      localStorage.setItem('sadahaq_pwa_installed', 'true');
      localStorage.setItem('sadahaq_pwa_banner_dismissed', 'true');
      localStorage.setItem('sadahaq_pwa_installed_at', new Date().toISOString());
      if (reason) {
        localStorage.setItem('sadahaq_pwa_v2_reason', reason);
      }
    } catch (e) {}
  }

  function isStandaloneDisplayMode() {
    try {
      if (window.navigator && window.navigator.standalone === true) return true;
      if (document.referrer && document.referrer.startsWith('android-app://')) return true;
      if (window.matchMedia) {
        const modes = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];
        for (const mode of modes) {
          if (window.matchMedia(`(display-mode: ${mode})`).matches) {
            return true;
          }
        }
      }
      const params = new URLSearchParams(window.location.search || '');
      const source = (params.get('source') || '').toLowerCase();
      const pwa = (params.get('pwa') || '').toLowerCase();
      const modeParam = (params.get('mode') || '').toLowerCase();
      if (source === 'pwa' || pwa === 'install' || pwa === '1' || pwa === 'true' || modeParam === 'standalone') {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function writeInstalledIndexedDB(reason) {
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
          tx.objectStore(IDB_STORE).put(
            { installed: true, reason: reason || 'installed', updatedAt: Date.now() },
            'status'
          );
        } catch (err) {}
      };
    } catch (e) {}
  }

  function readInstalledIndexedDB() {
    return new Promise((resolve) => {
      try {
        if (!('indexedDB' in window)) return resolve(false);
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
            const getReq = tx.objectStore(IDB_STORE).get('status');
            getReq.onsuccess = function () {
              resolve(Boolean(getReq.result && getReq.result.installed === true));
            };
            getReq.onerror = function () {
              resolve(false);
            };
          } catch (err) {
            resolve(false);
          }
        };
        req.onerror = function () {
          resolve(false);
        };
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function writeInstalledCacheStorage(reason) {
    try {
      if ('caches' in window) {
        const cache = await caches.open(STATE_CACHE_NAME);
        await cache.put(
          INSTALLED_STATE_PATH,
          new Response(
            JSON.stringify({ installed: true, reason: reason || 'installed', updatedAt: new Date().toISOString() }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
    } catch (e) {}
  }

  async function readInstalledCacheStorage() {
    try {
      if ('caches' in window) {
        const cache = await caches.open(STATE_CACHE_NAME);
        const match = await cache.match(INSTALLED_STATE_PATH);
        if (match) {
          const data = await match.json();
          if (data && data.installed === true) return true;
        }
      }
    } catch (e) {}
    return false;
  }

  function checkSyncInstalled() {
    const standalone = isStandaloneDisplayMode();
    const lsInstalled = hasInstalledLocalStorage();
    const cookieInstalled = hasInstalledCookie();

    if (standalone || lsInstalled || cookieInstalled) {
      window.__SADAHAQ_PWA_INSTALLED__ = true;
      setInstalledLocalStorage(standalone ? 'standalone_mode' : 'persisted');
      setInstalledCookie();
      document.documentElement.classList.add('pwa-installed');
      document.documentElement.classList.remove('pwa-not-installed');
      return true;
    }

    window.__SADAHAQ_PWA_INSTALLED__ = false;
    document.documentElement.classList.remove('pwa-installed');
    return false;
  }

  function hideAllPwaInstallUI() {
    document.documentElement.classList.add('pwa-installed');
    document.documentElement.classList.remove('pwa-not-installed');

    const selectors = [
      '[data-pwa-install-ui]',
      '#pwaHeaderInstallBtn',
      '#pwaHeroInstallBtn',
      '#pwaInstallBanner',
      '#pwaInstallModal'
    ];
    document.querySelectorAll(selectors.join(',')).forEach((el) => {
      el.classList.add('hidden');
      el.style.setProperty('display', 'none', 'important');
      el.setAttribute('aria-hidden', 'true');
    });
  }

  function updatePwaInstallTexts() {
    const t = PWA_I18N[getLang()] || PWA_I18N.hi;
    const headerBtn = document.getElementById('pwaHeaderInstallBtn');
    if (headerBtn) {
      headerBtn.title = t.headerBtnTitle;
      const span = headerBtn.querySelector('span');
      if (span) span.textContent = t.headerBtn;
    }
    const heroBtn = document.getElementById('pwaHeroInstallBtn');
    if (heroBtn) {
      const span = heroBtn.querySelector('span');
      if (span) span.textContent = t.heroBtn;
      else heroBtn.innerHTML = `<i class="fa-solid fa-mobile-screen-button text-saffron-400"></i> <span>${t.heroBtn}</span>`;
    }
    const banner = document.getElementById('pwaInstallBanner');
    if (banner) {
      banner.innerHTML = buildBannerInnerHtml(t);
    }
    const modal = document.getElementById('pwaInstallModal');
    if (modal) {
      openPwaInstallModal();
    }
  }

  function buildBannerInnerHtml(t) {
    return `
      <div class="h-1.5 w-full flex">
        <div class="bg-[#FF671F]" style="width: 80%;"></div>
        <div class="bg-[#046A38]" style="width: 20%;"></div>
      </div>
      <div class="p-3 sm:p-4 flex items-center justify-between gap-3 box-border">
        <div class="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          <img src="/icons/sadahaqlogo.jpg" alt="Sadahaq" class="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-contain bg-white border border-slate-200/80 p-0.5 shadow-xs shrink-0" />
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">Sadahaq</span>
              <span class="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-[#046A38] border border-emerald-200">App</span>
            </div>
            <p class="text-[10.5px] sm:text-xs text-slate-600 leading-tight mt-0.5 truncate sm:whitespace-normal">
              ${t.bannerDesc}
            </p>
          </div>
        </div>
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button type="button" id="pwaBannerInstallBtn" onclick="window.triggerPwaInstall()"
                  class="h-8 sm:h-9 px-3 sm:px-4 rounded-xl bg-[#FF671F] hover:bg-orange-600 text-white font-extrabold text-xs shadow-xs transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap leading-none border border-orange-600">
            ${t.bannerBtn}
          </button>
          <button type="button" id="pwaBannerDismissBtn" onclick="window.dismissPwaBanner()"
                  class="w-7 h-7 sm:w-8 sm:h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors inline-flex items-center justify-center text-xs"
                  title="${t.bannerDismiss}" aria-label="${t.bannerDismiss}">
            ✕
          </button>
        </div>
      </div>
    `;
  }

  function showPwaInstallUI() {
    if (checkSyncInstalled()) {
      hideAllPwaInstallUI();
      return;
    }
    document.documentElement.classList.remove('pwa-installed');
    document.documentElement.classList.add('pwa-not-installed');

    ensureHeaderInstallButton();
    ensureFloatingInstallBanner();
    updatePwaInstallTexts();

    document.querySelectorAll('#pwaHeroInstallBtn, [data-pwa-install-btn]:not(#pwaHeaderInstallBtn)').forEach((el) => {
      el.classList.remove('hidden');
      el.style.removeProperty('display');
      el.removeAttribute('aria-hidden');
    });

    const banner = document.getElementById('pwaInstallBanner');
    if (banner && sessionStorage.getItem(BANNER_DISMISSED_KEY) !== 'true') {
      banner.classList.remove('hidden');
      banner.style.removeProperty('display');
      banner.removeAttribute('aria-hidden');
    }
  }

  function persistPwaInstalled(reason = 'user_installed', showToastNotification = true) {
    window.__SADAHAQ_PWA_INSTALLED__ = true;
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
      localStorage.setItem('sadahaq_app_installed', 'true');
      localStorage.setItem('sadahaq_pwa_installed', 'true');
      localStorage.setItem('sadahaq_pwa_banner_dismissed', 'true');
    } catch (e) {}
    setInstalledLocalStorage(reason);
    setInstalledCookie();
    writeInstalledIndexedDB(reason);
    writeInstalledCacheStorage(reason);
    hideAllPwaInstallUI();
    closePwaInstallModal();

    try {
      if (typeof window.updateProfileModalUI === 'function') {
        window.updateProfileModalUI();
      }
    } catch (e) {}

    try {
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel('sadahaq_pwa_sync_v2');
        bc.postMessage({ type: 'PWA_INSTALLED', installed: true, reason });
        bc.close();
      }
    } catch (e) {}

    if (showToastNotification) {
      showPwaInstalledToast();
    }
  }

  async function verifyAsyncInstallState() {
    if (checkSyncInstalled()) {
      hideAllPwaInstallUI();
      writeInstalledIndexedDB('sync_verified');
      writeInstalledCacheStorage('sync_verified');
      return true;
    }

    try {
      if ('getInstalledRelatedApps' in navigator && typeof navigator.getInstalledRelatedApps === 'function') {
        const relatedApps = await navigator.getInstalledRelatedApps();
        if (Array.isArray(relatedApps) && relatedApps.length > 0) {
          persistPwaInstalled('getInstalledRelatedApps', false);
          return true;
        }
      }
    } catch (e) {}

    const idbInstalled = await readInstalledIndexedDB();
    if (idbInstalled) {
      persistPwaInstalled('indexeddb_restore', false);
      return true;
    }

    const cacheInstalled = await readInstalledCacheStorage();
    if (cacheInstalled) {
      persistPwaInstalled('cachestorage_restore', false);
      return true;
    }

    showPwaInstallUI();
    return false;
  }

  function ensureHeaderInstallButton() {
    // Header static install icon permanently removed per user requirement
    const existing = document.getElementById('pwaHeaderInstallBtn');
    if (existing) {
      existing.remove();
    }
  }

  function ensureFloatingInstallBanner() {
    if (checkSyncInstalled()) return;
    if (document.getElementById('pwaInstallBanner')) return;
    try {
      if (localStorage.getItem(STORAGE_KEY) === 'true' || localStorage.getItem('sadahaq_app_installed') === 'true') return;
      if (localStorage.getItem(BANNER_DISMISSED_KEY) === 'true' || sessionStorage.getItem(BANNER_DISMISSED_KEY) === 'true') return;
    } catch (e) {}

    const t = PWA_I18N[getLang()] || PWA_I18N.hi;
    const banner = document.createElement('div');
    banner.id = 'pwaInstallBanner';
    banner.setAttribute('data-pwa-install-ui', 'true');
    banner.className =
      'fixed top-14 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md z-[9999] bg-white rounded-2xl shadow-2xl border-2 border-[#FF671F] overflow-hidden transition-all duration-300 animate-in slide-in-from-top-4';
    banner.innerHTML = buildBannerInnerHtml(t);
    document.body.appendChild(banner);
  }

  function openPwaInstallModal() {
    let modal = document.getElementById('pwaInstallModal');
    if (modal) modal.remove();

    const t = PWA_I18N[getLang()] || PWA_I18N.hi;
    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    const isAndroid = /Android/i.test(ua);

    let stepGuideHtml = '';
    if (isIOS) {
      stepGuideHtml = `
        <div class="p-3.5 rounded-2xl bg-orange-50 border border-orange-200 space-y-2 text-xs text-slate-800">
          <div class="font-extrabold text-[#FF671F]">${t.iosTitle}</div>
          <ol class="list-decimal list-inside space-y-1.5 font-medium">
            <li>${t.iosStep1}</li>
            <li>${t.iosStep2}</li>
            <li>${t.iosStep3}</li>
          </ol>
        </div>
      `;
    } else if (isAndroid) {
      stepGuideHtml = `
        <div class="p-3.5 rounded-2xl bg-orange-50 border border-orange-200 space-y-2 text-xs text-slate-800">
          <div class="font-extrabold text-[#FF671F]">${t.androidTitle}</div>
          <ol class="list-decimal list-inside space-y-1.5 font-medium">
            <li>${t.androidStep1}</li>
            <li>${t.androidStep2}</li>
            <li>${t.androidStep3}</li>
          </ol>
        </div>
      `;
    } else {
      stepGuideHtml = `
        <div class="p-3.5 rounded-2xl bg-orange-50 border border-orange-200 space-y-2 text-xs text-slate-800">
          <div class="font-extrabold text-[#FF671F]">${t.desktopTitle}</div>
          <ol class="list-decimal list-inside space-y-1.5 font-medium">
            <li>${t.desktopStep1}</li>
            <li>${t.desktopStep2}</li>
          </ol>
        </div>
      `;
    }

    modal = document.createElement('div');
    modal.id = 'pwaInstallModal';
    modal.className = 'fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4';
    modal.onclick = function (e) {
      if (e.target === modal) closePwaInstallModal();
    };

    modal.innerHTML = `
      <div class="bg-white rounded-3xl max-w-md w-full shadow-2xl border-2 border-[#FF671F] overflow-hidden" onclick="event.stopPropagation()">
        <div class="h-1.5 w-full flex">
          <div class="bg-[#FF671F]" style="width: 80%;"></div>
          <div class="bg-[#046A38]" style="width: 20%;"></div>
        </div>
        <div class="bg-gradient-to-r from-[#FF671F] to-amber-500 p-5 text-white flex items-center justify-between">
          <div class="flex items-center gap-3">
            <img src="/icons/sadahaqlogo.jpg" alt="${t.logoBadge}" class="w-11 h-11 rounded-xl bg-white p-0.5 shadow-md" />
            <div>
              <h3 class="text-base font-extrabold">${t.modalTitle}</h3>
              <p class="text-[11px] text-orange-100">${t.modalSub}</p>
            </div>
          </div>
          <button type="button" onclick="window.closePwaInstallModal()" class="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center font-bold">✕</button>
        </div>
        <div class="p-6 space-y-4">
          <div id="pwaModalDynamicStatus" class="hidden"></div>
          ${stepGuideHtml}
          <div class="grid grid-cols-3 gap-2 text-center text-[11px] font-bold text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>${t.feat1Title}<br><span class="text-[10px] text-slate-500">${t.feat1Sub}</span></div>
            <div>${t.feat2Title}<br><span class="text-[10px] text-slate-500">${t.feat2Sub}</span></div>
            <div>${t.feat3Title}<br><span class="text-[10px] text-slate-500">${t.feat3Sub}</span></div>
          </div>
          <div class="space-y-2.5 pt-1">
            <button type="button" id="pwaModalNativeTryBtn" onclick="window.retryNativePwaPrompt()"
                    class="w-full py-3 px-4 rounded-xl bg-[#FF671F] hover:bg-orange-600 text-white font-extrabold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer">
              <span>${t.tryNativeBtn}</span>
            </button>
            <button type="button" onclick="window.confirmDevicePwaInstalled()"
                    class="w-full py-2.5 px-4 rounded-xl bg-[#046A38] hover:bg-emerald-800 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer">
              <span>${t.confirmInstalledBtn}</span>
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
  }

  function closePwaInstallModal() {
    const modal = document.getElementById('pwaInstallModal');
    if (modal) modal.remove();
  }
  window.closePwaInstallModal = closePwaInstallModal;

  window.confirmDevicePwaInstalled = function () {
    persistPwaInstalled('user_confirmed_installed', true);
  };

  window.retryNativePwaPrompt = async function () {
    if (window.deferredPwaPrompt) {
      closePwaInstallModal();
      return window.triggerPwaInstall();
    }
    const t = PWA_I18N[getLang()] || PWA_I18N.hi;
    const statusBox = document.getElementById('pwaModalDynamicStatus');
    if (statusBox) {
      statusBox.className = 'p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold';
      statusBox.innerHTML = t.retryStatus;
    }
  };

  function showPwaInstalledToast() {
    const existing = document.getElementById('pwaInstalledToast');
    if (existing) existing.remove();

    const t = PWA_I18N[getLang()] || PWA_I18N.hi;
    const toast = document.createElement('div');
    toast.id = 'pwaInstalledToast';
    toast.className =
      'fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white px-4 py-3.5 rounded-2xl shadow-2xl border border-emerald-500/40 flex items-start gap-3 text-xs';
    toast.innerHTML = `
      <span class="w-7 h-7 rounded-full bg-[#046A38] text-white flex items-center justify-center font-bold shrink-0">✓</span>
      <div class="space-y-1">
        <div class="font-extrabold text-emerald-400">${t.toastTitle}</div>
        <p class="text-slate-300 text-[11px] leading-relaxed">
          ${t.toastDesc}
        </p>
      </div>
    `;
    document.body.appendChild(toast);
    setTimeout(() => {
      if (toast && toast.parentNode) toast.remove();
    }, 4500);
  }

  function waitForDeferredPrompt(timeoutMs) {
    return new Promise((resolve) => {
      if (window.deferredPwaPrompt) return resolve(window.deferredPwaPrompt);
      let done = false;
      const onPrompt = (e) => {
        e.preventDefault();
        window.deferredPwaPrompt = e;
        if (!done) {
          done = true;
          window.removeEventListener('beforeinstallprompt', onPrompt);
          resolve(e);
        }
      };
      window.addEventListener('beforeinstallprompt', onPrompt);
      setTimeout(() => {
        if (!done) {
          done = true;
          window.removeEventListener('beforeinstallprompt', onPrompt);
          resolve(window.deferredPwaPrompt || null);
        }
      }, timeoutMs);
    });
  }

  window.triggerPwaInstall = async function () {
    if (checkSyncInstalled()) {
      hideAllPwaInstallUI();
      return { installed: true, alreadyInstalled: true };
    }

    let promptEvent = window.deferredPwaPrompt;
    if (!promptEvent) {
      promptEvent = await waitForDeferredPrompt(450);
    }

    if (promptEvent) {
      window.deferredPwaPrompt = null;
      try {
        await promptEvent.prompt();
        const choiceResult = promptEvent.userChoice
          ? await promptEvent.userChoice
          : { outcome: 'accepted' };

        if (!choiceResult || choiceResult.outcome === 'accepted') {
          persistPwaInstalled('beforeinstallprompt_accepted', true);
          return { installed: true, outcome: 'accepted' };
        } else {
          return { installed: false, outcome: choiceResult.outcome };
        }
      } catch (err) {
        openPwaInstallModal();
        return { installed: false, outcome: 'modal_opened' };
      }
    }

    openPwaInstallModal();
    return { installed: false, outcome: 'modal_opened' };
  };

  window.dismissPwaBanner = function () {
    try {
      sessionStorage.setItem(BANNER_DISMISSED_KEY, 'true');
    } catch (e) {}
    const banner = document.getElementById('pwaInstallBanner');
    if (banner) {
      banner.classList.add('hidden');
      banner.style.setProperty('display', 'none', 'important');
    }
  };

  window.isSadahaqPwaInstalled = checkSyncInstalled;
  window.markSadahaqPwaInstalled = persistPwaInstalled;
  window.updatePwaInstallLanguage = updatePwaInstallTexts;

  if (checkSyncInstalled()) {
    hideAllPwaInstallUI();
  }

  window.addEventListener('sadahaq:langchange', () => {
    updatePwaInstallTexts();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (checkSyncInstalled()) {
      hideAllPwaInstallUI();
      return;
    }
    window.deferredPwaPrompt = e;
    showPwaInstallUI();
    const t = PWA_I18N[getLang()] || PWA_I18N.hi;
    const statusBox = document.getElementById('pwaModalDynamicStatus');
    if (statusBox) {
      statusBox.className = 'p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold';
      statusBox.innerHTML = t.readyStatus;
    }
  });

  window.addEventListener('appinstalled', () => {
    window.deferredPwaPrompt = null;
    persistPwaInstalled('appinstalled_event', true);
  });

  if (window.matchMedia) {
    try {
      const standaloneMq = window.matchMedia('(display-mode: standalone)');
      const onModeChange = (ev) => {
        if (ev.matches) {
          persistPwaInstalled('display_mode_standalone', false);
        }
      };
      if (standaloneMq.addEventListener) {
        standaloneMq.addEventListener('change', onModeChange);
      } else if (standaloneMq.addListener) {
        standaloneMq.addListener(onModeChange);
      }
    } catch (e) {}
  }

  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && (e.newValue === 'true' || e.newValue === '1')) {
      window.__SADAHAQ_PWA_INSTALLED__ = true;
      setInstalledCookie();
      hideAllPwaInstallUI();
    }
    if (e.key === 'sadahaq_lang' || e.key === 'sadahaq_device_lang') {
      updatePwaInstallTexts();
    }
  });

  try {
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel('sadahaq_pwa_sync_v2');
      bc.onmessage = (ev) => {
        if (ev.data && ev.data.type === 'PWA_INSTALLED') {
          window.__SADAHAQ_PWA_INSTALLED__ = true;
          setInstalledLocalStorage('broadcast_sync');
          setInstalledCookie();
          hideAllPwaInstallUI();
        }
      };
    }
  } catch (e) {}

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (checkSyncInstalled() && reg.active) {
          reg.active.postMessage({ type: 'PWA_INSTALLED', reason: 'sw_register_sync' });
        }
      })
      .catch(() => {});
  }

  function initDomPwa() {
    if (checkSyncInstalled()) {
      hideAllPwaInstallUI();
      writeInstalledIndexedDB('dom_init_sync');
      writeInstalledCacheStorage('dom_init_sync');
    } else {
      showPwaInstallUI();
      verifyAsyncInstallState();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDomPwa);
  } else {
    initDomPwa();
  }
})();
