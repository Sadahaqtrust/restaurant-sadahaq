/**
 * SadaHaq.online — Unified Text-to-Voice (TTS) Engine
 * Same natural voice audio experience as saathi.sadahaq.org
 *
 * Features:
 * - High quality server-backed MP3 stream via /api/tts?lang=...&text=...
 * - Fallback to saathi.sadahaq.org and native browser SpeechSynthesis
 * - Bi-language support ('hi' Hindi and 'en' English) synced with i18n-engine.js
 * - Responsive in-page & floating player with animated soundwave
 * - Standalone inline SVG icons (no external icon font dependencies)
 */
(function () {
  'use strict';

  if (window.SadaHaqTTS && window.SadaHaqTTS.__initialized) {
    return;
  }

  // Pre-configured voice scripts for each page
  const PAGE_SCRIPTS = {
    index: {
      hi: 'साद्दाहक हरियाणा सुपर ऐप में आपका स्वागत है। 3 करोड़ नागरिकों, व्यापारियों और तकनीशियनों के लिए समर्पित एकीकृत मंच। यहाँ आपको 300 से अधिक व्यापारिक श्रेणियां, पारदर्शी आरटीआई पोर्टल, जमाबंदी भूमि रिकॉर्ड, कानूनी सहायक, साथी बाइक टैक्सी और मोबिलिटी सेवाएं, तथा भारत कॉप ईआरपी उपलब्ध हैं। किसी भी सेवा को खोजने के लिए ऊपर खोज बार का उपयोग करें या नीचे दी गई श्रेणियों को देखें।',
      en: 'Welcome to Sada Haq, Haryana Super App. An integrated digital platform for 3 crore citizens, merchants, and professionals. Access over 300 business categories, transparent RTI portal, Jamabandi revenue land records, citizen legal assistant, Saathi bike taxi and mobility services, and Bharat Coop ERP. Use the search bar above or explore categories below.'
    },
    login: {
      hi: 'साद्दाहक एकल लॉगिन पोर्टल। नागरिक, खरीदार, विक्रेता और साथी पार्टनर अपनी पंजीकृत ईमेल या 10 अंकों का मोबाइल नंबर और पासवर्ड दर्ज करके लॉगिन कर सकते हैं। यदि आपके पास खाता नहीं है, तो नया खाता बनाएं पर क्लिक करें।',
      en: 'Sada Haq Single Sign-On Portal. Citizens, buyers, sellers, and Saathi partners can log in using their registered email or 10-digit mobile number and password. If you do not have an account, click create new account.'
    },
    register: {
      hi: 'साद्दाहक पंजीकरण पृष्ठ। अपनी भूमिका चुनें: नागरिक खरीदार, उत्पाद विक्रेता, या सेवा प्रदाता। इसके बाद अपना पूरा नाम, मोबाइल नंबर, ईमेल और सुरक्षित पासवर्ड दर्ज करके तुरंत साद्दाहक मंच से जुड़ें।',
      en: 'Sada Haq Registration. Choose your role: Citizen Buyer, Product Seller, or Service Provider. Enter your full name, mobile number, email, and secure password to join the platform instantly.'
    },
    dashboard: {
      hi: 'साद्दाहक उपयोगकर्ता प्रोफ़ाइल एवं डैशबोर्ड। यहाँ आप अपनी व्यक्तिगत जानकारी, स्थायी डिवाइस भाषा प्राथमिकता, सक्रिय भूमिकाएं, विक्रेता ऑनबोर्डिंग, और विभिन्न साद्दाहक सेवाओं की स्थिति देख और प्रबंधित कर सकते हैं।',
      en: 'Sada Haq User Profile and Dashboard. View and manage your personal details, permanent device language preference, active roles, seller onboarding, and platform services.'
    },
    logo: {
      hi: 'साद्दाहक 5 शेर लोगो विकल्प। साद्दाहक सुपर ऐप के लिए अपना पसंदीदा सिंह प्रतीक चिन्ह चुनें।',
      en: 'Sada Haq 5 Lion Logo Options. Select your preferred lion crest emblem for Sada Haq super app.'
    },
    default: {
      hi: 'साद्दाहक हरियाणा सुपर ऐप में आपका स्वागत है। नागरिक अधिकार, 300 से अधिक सेवाएं, और पारदर्शी एआई हरियाणा मिशन 2047।',
      en: 'Welcome to Sada Haq, Haryana Super App. Citizen rights, over 300 business categories, and transparent AI Haryana Mission 2047.'
    }
  };

  const SVG_SPEAKER = '<svg xmlns="http://www.w3.org/2000/svg" class="sada-tts-svg-icon w-4 h-4 text-saffron-600 shrink-0 inline-block align-middle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;stroke:#ea580c;"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
  const SVG_STOP = '<svg xmlns="http://www.w3.org/2000/svg" class="sada-tts-svg-icon w-4 h-4 text-red-600 shrink-0 inline-block align-middle" viewBox="0 0 24 24" fill="currentColor" stroke="none" style="width:16px;height:16px;fill:#dc2626;"><rect width="14" height="14" x="5" y="5" rx="2"></rect></svg>';

  // State
  let audioEl = null;
  let isPlaying = false;
  let currentText = '';
  let activeBtn = null;
  let floatingWidget = null;

  function detectCurrentPage() {
    const path = (window.location.pathname || '').toLowerCase();
    if (path.includes('login')) return 'login';
    if (path.includes('register') || path.includes('/r')) return 'register';
    if (path.includes('dashboard') || path.includes('profile')) return 'dashboard';
    if (path.includes('logo')) return 'logo';
    return 'index';
  }

  function getCurrentLang() {
    if (window.__SADAHAQ_LANG__ === 'en' || window.__SADAHAQ_LANG__ === 'eng') return 'en';
    if (window.__SADAHAQ_LANG__ === 'hi' || window.__SADAHAQ_LANG__ === 'hin') return 'hi';
    if (typeof window.currentLang === 'string') {
      const cl = window.currentLang.toLowerCase();
      if (cl === 'en' || cl === 'eng') return 'en';
      if (cl === 'hi' || cl === 'hin') return 'hi';
    }
    if (typeof window.getSadahaqLang === 'function') {
      const l = window.getSadahaqLang();
      if (l === 'en' || l === 'eng') return 'en';
      if (l === 'hi' || l === 'hin') return 'hi';
    }
    try {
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
    const docLang = (document.documentElement.lang || '').toLowerCase();
    if (docLang.startsWith('en')) return 'en';
    return 'hi';
  }

  function injectStyles() {
    if (document.getElementById('sadahaq-tts-styles')) return;
    const style = document.createElement('style');
    style.id = 'sadahaq-tts-styles';
    style.textContent = `
      @keyframes sada-soundwave {
        0%, 100% { height: 4px; }
        50% { height: 16px; }
      }
      @keyframes sada-pulse-glow {
        0%, 100% { box-shadow: 0 0 0 0 rgba(255, 103, 31, 0.45); }
        50% { box-shadow: 0 0 0 8px rgba(255, 103, 31, 0); }
      }
      .sada-tts-playing {
        animation: sada-pulse-glow 1.8s infinite !important;
        background-color: #FFF7ED !important;
        border-color: #FF671F !important;
        color: #C2410C !important;
      }
      .sada-soundwave-bars {
        display: inline-flex;
        align-items: center;
        gap: 2.5px;
        height: 16px;
        vertical-align: middle;
      }
      .sada-soundwave-bar {
        width: 3px;
        background-color: #FF671F;
        border-radius: 2px;
        animation: sada-soundwave 1s ease-in-out infinite;
      }
      .sada-soundwave-bar:nth-child(1) { animation-delay: 0.0s; height: 6px; }
      .sada-soundwave-bar:nth-child(2) { animation-delay: 0.2s; height: 14px; }
      .sada-soundwave-bar:nth-child(3) { animation-delay: 0.4s; height: 10px; }
      .sada-soundwave-bar:nth-child(4) { animation-delay: 0.1s; height: 16px; }
      .sada-soundwave-bar:nth-child(5) { animation-delay: 0.3s; height: 8px; }

      /* Floating TTS Widget */
      #sadahaqFloatingTts {
        position: fixed;
        bottom: 24px;
        right: 20px;
        z-index: 9999;
        font-family: inherit;
        filter: drop-shadow(0 10px 18px rgba(0, 0, 0, 0.18));
        transition: transform 0.25s ease, opacity 0.25s ease;
      }
      #sadahaqFloatingTts.sada-tts-hidden {
        transform: translateY(120%);
        opacity: 0;
        pointer-events: none;
      }
      .sada-tts-pill {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        background: #FFFFFF;
        border: 2px solid #FED7AA;
        border-radius: 9999px;
        padding: 9px 18px;
        cursor: pointer;
        font-size: 13px;
        font-weight: 800;
        color: #9A3412;
        box-shadow: 0 4px 14px rgba(255, 103, 31, 0.2);
        transition: all 0.2s ease;
        user-select: none;
      }
      .sada-tts-pill:hover {
        background: #FFF7ED;
        border-color: #FDBA74;
        transform: translateY(-2px);
        box-shadow: 0 6px 20px rgba(255, 103, 31, 0.28);
      }
      .sada-tts-pill:active {
        transform: translateY(0);
      }
      .sada-tts-pill.is-active {
        background: #FFF7ED;
        border-color: #FF671F;
        color: #C2410C;
        animation: sada-pulse-glow 1.8s infinite;
      }
      .sada-tts-badge {
        font-size: 10px;
        padding: 2px 6px;
        border-radius: 6px;
        background: #FFEDD5;
        color: #EA580C;
        font-weight: 700;
      }
    `;
    document.head.appendChild(style);
  }

  function getAudioElement() {
    if (!audioEl) {
      audioEl = document.getElementById('sadahaqTtsAudioElement');
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.id = 'sadahaqTtsAudioElement';
        audioEl.className = 'hidden';
        audioEl.preload = 'auto';
        document.body.appendChild(audioEl);
      }

      audioEl.addEventListener('ended', function () {
        handleAudioStopped();
      });

      audioEl.addEventListener('pause', function () {
        if (audioEl.currentTime === 0 || audioEl.ended) {
          handleAudioStopped();
        }
      });

      audioEl.addEventListener('error', function (err) {
        console.warn('[SadaHaq TTS] Server audio stream failed, falling back to browser speech synthesis...', err);
        fallbackSpeechSynthesis(currentText, getCurrentLang());
      });
    }
    return audioEl;
  }

  function fallbackSpeechSynthesis(text, lang) {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
        utterance.rate = 0.95;
        utterance.pitch = 1.0;
        utterance.onend = function () {
          handleAudioStopped();
        };
        utterance.onerror = function () {
          handleAudioStopped();
        };
        window.speechSynthesis.speak(utterance);
        setPlayingState(true);
        return;
      } catch (e) {
        console.error('[SadaHaq TTS] Speech synthesis error:', e);
      }
    }
    handleAudioStopped();
  }

  function setPlayingState(playing) {
    isPlaying = playing;
    const lang = getCurrentLang();

    // Update all in-page listen buttons
    document.querySelectorAll('[data-tts-action], .sada-tts-btn, #heroListenIntroBtn, #headerListenBtn').forEach(function (btn) {
      const labelEl = btn.querySelector('.tts-btn-label') || btn.querySelector('span:not(.sada-soundwave-bars):not(.sada-tts-badge)') || btn;
      const iconContainer = btn.querySelector('.tts-btn-icon') || btn.querySelector('i');

      if (playing) {
        btn.classList.add('sada-tts-playing');
        if (iconContainer) {
          if (iconContainer.tagName.toLowerCase() === 'i') {
            iconContainer.className = 'fa-solid fa-stop text-red-600 animate-pulse';
          } else {
            iconContainer.innerHTML = SVG_STOP;
          }
        }
        if (labelEl && labelEl !== iconContainer) {
          labelEl.textContent = lang === 'en' ? '⏹️ Stop Voice' : '⏹️ आवाज़ रोकें';
        }
      } else {
        btn.classList.remove('sada-tts-playing');
        if (iconContainer) {
          if (iconContainer.tagName.toLowerCase() === 'i') {
            iconContainer.className = 'fa-solid fa-volume-high text-saffron-600';
          } else {
            iconContainer.innerHTML = SVG_SPEAKER;
          }
        }
        if (labelEl && labelEl !== iconContainer) {
          labelEl.textContent = lang === 'en' ? '🔊 Listen Intro' : '🔊 बोलकर सुनें';
        }
      }
    });

    // Update floating pill widget
    if (floatingWidget) {
      const pill = floatingWidget.querySelector('.sada-tts-pill');
      const textSpan = floatingWidget.querySelector('.sada-tts-text');
      const iconSpan = floatingWidget.querySelector('.sada-tts-icon');

      if (pill && textSpan && iconSpan) {
        if (playing) {
          pill.classList.add('is-active');
          iconSpan.innerHTML = `
            <div class="sada-soundwave-bars">
              <span class="sada-soundwave-bar"></span>
              <span class="sada-soundwave-bar"></span>
              <span class="sada-soundwave-bar"></span>
              <span class="sada-soundwave-bar"></span>
              <span class="sada-soundwave-bar"></span>
            </div>
          `;
          textSpan.textContent = lang === 'en' ? 'Stop Voice' : 'आवाज़ रोकें';
        } else {
          pill.classList.remove('is-active');
          iconSpan.innerHTML = SVG_SPEAKER;
          textSpan.textContent = lang === 'en' ? 'Listen Page' : 'बोलकर सुनें';
        }
      }
    }
  }

  function handleAudioStopped() {
    isPlaying = false;
    currentText = '';
    activeBtn = null;
    setPlayingState(false);
  }

  function stop() {
    const el = getAudioElement();
    if (el) {
      el.pause();
      el.currentTime = 0;
      el.src = '';
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    handleAudioStopped();
  }

  function play(text, targetLang, triggerBtn) {
    if (!text || !text.trim()) return;
    const lang = targetLang || getCurrentLang();
    const cleanText = text.trim();

    // Toggle off if already playing this text
    if (isPlaying && currentText === cleanText) {
      stop();
      return;
    }

    stop();

    currentText = cleanText;
    activeBtn = triggerBtn || null;
    setPlayingState(true);

    const el = getAudioElement();
    const ttsLang = lang === 'en' ? 'en' : 'hi';
    const primaryUrl = `/api/tts?lang=${ttsLang}&text=${encodeURIComponent(cleanText.slice(0, 1800))}`;

    el.src = primaryUrl;
    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise.catch(function (error) {
        console.warn('[SadaHaq TTS] Primary play() error, trying fallback to saathi...', error);
        const secondaryUrl = `https://saathi.sadahaq.org/api/saathi/knowledgebase/tts?lang=${ttsLang}&text=${encodeURIComponent(cleanText.slice(0, 1800))}`;
        el.src = secondaryUrl;
        el.play().catch(function () {
          fallbackSpeechSynthesis(cleanText, lang);
        });
      });
    }
  }

  function toggle(text, targetLang, triggerBtn) {
    if (isPlaying) {
      stop();
    } else {
      play(text, targetLang, triggerBtn);
    }
  }

  function speakCurrentPage(triggerBtn) {
    const pageKey = detectCurrentPage();
    const lang = getCurrentLang();
    const scriptObj = PAGE_SCRIPTS[pageKey] || PAGE_SCRIPTS.default;
    const textToSpeak = scriptObj[lang] || scriptObj.hi;
    toggle(textToSpeak, lang, triggerBtn);
  }

  function handleLanguageChange(newLang) {
    const lang = (newLang === 'en' || newLang === 'eng') ? 'en' : (newLang === 'hi' || newLang === 'hin') ? 'hi' : getCurrentLang();
    if (isPlaying) {
      stop();
    }

    document.querySelectorAll('[data-tts-action], .sada-tts-btn, #heroListenIntroBtn, #headerListenBtn').forEach(function (btn) {
      const labelEl = btn.querySelector('.tts-btn-label') || btn.querySelector('span:not(.sada-soundwave-bars):not(.sada-tts-badge)') || btn;
      if (labelEl) {
        labelEl.textContent = lang === 'en' ? '🔊 Listen' : '🔊 बोलकर सुनें';
      }
      btn.title = lang === 'en' ? 'Listen to page' : 'बोलकर सुनें';
    });

    if (floatingWidget) {
      const textSpan = floatingWidget.querySelector('.sada-tts-text');
      if (textSpan) {
        textSpan.textContent = lang === 'en' ? 'Listen' : 'बोलकर सुनें';
      }
      const pill = floatingWidget.querySelector('.sada-tts-pill');
      if (pill) {
        pill.title = lang === 'en' ? 'Listen to this page' : 'बोलकर सुनें';
      }
    }
  }

  function renderFloatingWidget() {
    if (document.getElementById('sadahaqFloatingTts')) return;
    injectStyles();

    const container = document.createElement('div');
    container.id = 'sadahaqFloatingTts';
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', 'Text to Voice Controller');

    const lang = getCurrentLang();
    const label = lang === 'en' ? 'Listen' : 'बोलकर सुनें';

    container.innerHTML = `
      <button type="button" class="sada-tts-pill" title="${lang === 'en' ? 'Listen to this page' : 'बोलकर सुनें'}">
        <span class="sada-tts-icon flex items-center justify-center">
          ${SVG_SPEAKER}
        </span>
        <span class="sada-tts-text">${label}</span>
      </button>
    `;

    document.body.appendChild(container);
    floatingWidget = container;

    const pill = container.querySelector('.sada-tts-pill');
    if (pill) {
      pill.addEventListener('click', function (e) {
        e.preventDefault();
        speakCurrentPage(pill);
      });
    }
  }

  function bindPageButtons() {
    document.querySelectorAll('[data-tts-action]').forEach(function (btn) {
      if (btn.__tts_bound) return;
      btn.__tts_bound = true;

      btn.addEventListener('click', function (e) {
        e.preventDefault();
        const action = btn.getAttribute('data-tts-action');
        if (action === 'page' || !action) {
          speakCurrentPage(btn);
        } else {
          const lang = getCurrentLang();
          const customText = (lang === 'en' ? btn.getAttribute('data-tts-text-en') : btn.getAttribute('data-tts-text-hi')) || btn.getAttribute('data-tts-text') || '';
          if (customText) {
            toggle(customText, lang, btn);
          } else {
            speakCurrentPage(btn);
          }
        }
      });
    });

    const heroBtn = document.getElementById('heroListenIntroBtn');
    if (heroBtn && !heroBtn.__tts_bound) {
      heroBtn.__tts_bound = true;
      heroBtn.addEventListener('click', function (e) {
        e.preventDefault();
        speakCurrentPage(heroBtn);
      });
    }

    const headerBtn = document.getElementById('headerListenBtn');
    if (headerBtn && !headerBtn.__tts_bound) {
      headerBtn.__tts_bound = true;
      headerBtn.addEventListener('click', function (e) {
        e.preventDefault();
        speakCurrentPage(headerBtn);
      });
    }
  }

  function init() {
    injectStyles();
    getAudioElement();
    renderFloatingWidget();
    bindPageButtons();

    window.addEventListener('sadahaq:langchange', function (ev) {
      const newLang = ev && ev.detail && ev.detail.lang;
      handleLanguageChange(newLang);
    });

    window.addEventListener('storage', function (ev) {
      if (ev.key === 'sadahaq_lang' || ev.key === 'sadahaq_device_lang') {
        handleLanguageChange(ev.newValue);
      }
    });
  }

  window.SadaHaqTTS = {
    __initialized: true,
    play: play,
    stop: stop,
    toggle: toggle,
    speakText: function (text, lang) { play(text, lang); },
    speakCurrentPage: speakCurrentPage,
    isPlaying: function () { return isPlaying; },
    getLang: getCurrentLang,
    updateLanguage: handleLanguageChange,
    init: init
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
