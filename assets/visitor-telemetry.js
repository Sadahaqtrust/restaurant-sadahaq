/**
 * Sadahaq Unified Visitor & Device Telemetry Engine
 * Collects low-level client hardware, browser, display, GPU, and network metrics.
 * Persists a unique device ID across sessions and links authenticated user profiles.
 */
(function() {
  'use strict';

  if (window.__sadahaq_telemetry_loaded) return;
  window.__sadahaq_telemetry_loaded = true;

  function getCookie(name) {
    var v = '; ' + document.cookie;
    var parts = v.split('; ' + name + '=');
    if (parts.length === 2) return parts.pop().split(';').shift();
    return null;
  }

  function setCookie(name, value, days) {
    var d = new Date();
    d.setTime(d.getTime() + (days * 24 * 60 * 60 * 1000));
    var expires = 'expires=' + d.toUTCString();
    document.cookie = name + '=' + value + ';' + expires + ';path=/;domain=.sadahaq.org;SameSite=Lax';
    document.cookie = name + '=' + value + ';' + expires + ';path=/;SameSite=Lax';
  }

  function generateUUID() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      try {
        return crypto.randomUUID();
      } catch (e) {}
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : ((r & 0x3) | 0x8);
      return v.toString(16);
    });
  }

  // 1. Resolve Persistent Device ID
  var deviceId = null;
  try {
    deviceId = localStorage.getItem('sadahaq_device_id') || getCookie('sadahaq_device_id');
  } catch (e) {
    deviceId = getCookie('sadahaq_device_id');
  }

  if (!deviceId || deviceId.length < 16) {
    deviceId = generateUUID();
  }

  try {
    localStorage.setItem('sadahaq_device_id', deviceId);
  } catch (e) {}
  setCookie('sadahaq_device_id', deviceId, 3650);

  // 2. Resolve Session ID
  var sessionId = null;
  try {
    sessionId = sessionStorage.getItem('sadahaq_session_id');
    if (!sessionId) {
      sessionId = generateUUID();
      sessionStorage.setItem('sadahaq_session_id', sessionId);
    }
  } catch (e) {
    sessionId = generateUUID();
  }

  // 3. Resolve Authenticated User ID if present
  function resolveUserId() {
    try {
      var userKeys = ['user', 'dr_user', 'currentUser', 'sadahaq_user'];
      for (var i = 0; i < userKeys.length; i++) {
        var str = localStorage.getItem(userKeys[i]);
        if (str) {
          try {
            var u = JSON.parse(str);
            if (u && (u.id || u.user_id || u.userId)) {
              return u.id || u.user_id || u.userId;
            }
          } catch (e) {}
        }
      }
      var uid = localStorage.getItem('user_id') || localStorage.getItem('userId');
      if (uid) return uid;
    } catch (e) {}
    return null;
  }

  // 4. Low-Level Browser, Hardware, and Environment Inspector
  function collectTelemetry() {
    var nav = window.navigator || {};
    var scr = window.screen || {};
    var win = window || {};

    // WebGL GPU Renderer & Vendor Detection
    var webglVendor = '';
    var webglRenderer = '';
    var webglExtensionsCount = 0;
    try {
      var canvas = document.createElement('canvas');
      var gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl) {
        var debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
          webglVendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || '';
          webglRenderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '';
        } else {
          webglVendor = gl.getParameter(gl.VENDOR) || '';
          webglRenderer = gl.getParameter(gl.RENDERER) || '';
        }
        var exts = gl.getSupportedExtensions();
        if (exts) webglExtensionsCount = exts.length;
      }
    } catch (e) {}

    // Network Information
    var conn = nav.connection || nav.mozConnection || nav.webkitConnection || {};

    // Localization & Time Details
    var timeZone = '';
    var locale = '';
    var calendar = '';
    var numberingSystem = '';
    try {
      if (window.Intl && typeof Intl.DateTimeFormat === 'function') {
        var dtf = Intl.DateTimeFormat().resolvedOptions();
        timeZone = dtf.timeZone || '';
        locale = dtf.locale || '';
        calendar = dtf.calendar || '';
        numberingSystem = dtf.numberingSystem || '';
      }
    } catch (e) {}

    // Audio Capabilities
    var audioSampleRate = null;
    var audioMaxChannels = null;
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        var actx = new AudioCtx();
        audioSampleRate = actx.sampleRate;
        audioMaxChannels = actx.destination ? actx.destination.maxChannelCount : null;
        if (actx.state !== 'closed' && typeof actx.close === 'function') {
          actx.close();
        }
      }
    } catch (e) {}

    // Memory Metrics (Chromium performance.memory)
    var memoryMetrics = {};
    if (win.performance && win.performance.memory) {
      memoryMetrics = {
        jsHeapSizeLimit: win.performance.memory.jsHeapSizeLimit,
        totalJSHeapSize: win.performance.memory.totalJSHeapSize,
        usedJSHeapSize: win.performance.memory.usedJSHeapSize
      };
    }

    // High Level OS & Browser Identification
    var ua = nav.userAgent || '';
    var osName = 'Unknown OS';
    if (/Windows/i.test(ua)) osName = 'Windows';
    else if (/Android/i.test(ua)) osName = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS';
    else if (/Mac OS X|Macintosh/i.test(ua)) osName = 'macOS';
    else if (/Linux/i.test(ua)) osName = 'Linux';
    else if (/CrOS/i.test(ua)) osName = 'ChromeOS';

    var browserName = 'Unknown Browser';
    var browserVersion = '';
    if (/Edg\/([0-9.]+)/.test(ua)) {
      browserName = 'Edge';
      browserVersion = RegExp.$1;
    } else if (/Chrome\/([0-9.]+)/.test(ua)) {
      browserName = 'Chrome';
      browserVersion = RegExp.$1;
    } else if (/Firefox\/([0-9.]+)/.test(ua)) {
      browserName = 'Firefox';
      browserVersion = RegExp.$1;
    } else if (/Safari\/([0-9.]+)/.test(ua) && !/Chrome/.test(ua)) {
      browserName = 'Safari';
      browserVersion = RegExp.$1;
    } else if (/OPR\/([0-9.]+)/.test(ua)) {
      browserName = 'Opera';
      browserVersion = RegExp.$1;
    }

    var isMobile = Boolean(
      (nav.userAgentData && nav.userAgentData.mobile) ||
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) ||
      (scr.width <= 768 && (nav.maxTouchPoints > 0))
    );

    var payload = {
      device_id: deviceId,
      session_id: sessionId,
      user_id: resolveUserId(),
      event_type: 'pageview',
      page_url: win.location.href,
      page_path: win.location.pathname,
      page_title: document.title || '',
      referrer: document.referrer || '',
      platform: nav.platform || (nav.userAgentData ? nav.userAgentData.platform : ''),
      browser_name: browserName,
      browser_version: browserVersion,
      os_name: osName,
      is_mobile: isMobile,
      screen_width: scr.width || 0,
      screen_height: scr.height || 0,
      screen_avail_width: scr.availWidth || 0,
      screen_avail_height: scr.availHeight || 0,
      screen_color_depth: scr.colorDepth || 0,
      screen_pixel_depth: scr.pixelDepth || 0,
      pixel_ratio: win.devicePixelRatio || 1,
      viewport_width: win.innerWidth || (document.documentElement ? document.documentElement.clientWidth : 0),
      viewport_height: win.innerHeight || (document.documentElement ? document.documentElement.clientHeight : 0),
      screen_orientation: (scr.orientation && scr.orientation.type) || '',
      hardware_concurrency: nav.hardwareConcurrency || null,
      device_memory: nav.deviceMemory || null,
      max_touch_points: nav.maxTouchPoints || 0,
      touch_support: 'ontouchstart' in win || (nav.maxTouchPoints > 0),
      timezone: timeZone,
      timezone_offset: new Date().getTimezoneOffset(),
      locale: locale,
      calendar: calendar,
      numbering_system: numberingSystem,
      preferred_language: nav.language || '',
      languages: nav.languages ? Array.from(nav.languages) : [nav.language],
      webgl_vendor: webglVendor,
      webgl_renderer: webglRenderer,
      webgl_extensions_count: webglExtensionsCount,
      connection_type: conn.type || '',
      effective_type: conn.effectiveType || '',
      downlink: conn.downlink || null,
      rtt: conn.rtt || null,
      save_data: Boolean(conn.saveData),
      cookie_enabled: nav.cookieEnabled || false,
      do_not_track: nav.doNotTrack || null,
      pdf_viewer_enabled: nav.pdfViewerEnabled || false,
      webdriver: nav.webdriver || false,
      audio_sample_rate: audioSampleRate,
      audio_max_channels: audioMaxChannels,
      memory_metrics: memoryMetrics,
      collected_at: new Date().toISOString()
    };

    return payload;
  }

  function sendTelemetry(payload) {
    var url = '/api/v1/telemetry/visitor';
    var jsonStr = JSON.stringify(payload);

    if (navigator.sendBeacon) {
      try {
        var blob = new Blob([jsonStr], { type: 'application/json' });
        if (navigator.sendBeacon(url, blob)) return;
      } catch (e) {}
    }

    if (typeof fetch === 'function') {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: jsonStr,
        keepalive: true
      }).catch(function() {});
    } else if (typeof XMLHttpRequest !== 'undefined') {
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', url, true);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send(jsonStr);
      } catch (e) {}
    }
  }

  function runTelemetry() {
    var payload = collectTelemetry();
    if (navigator.getBattery) {
      navigator.getBattery().then(function(battery) {
        payload.battery_level = Math.round(battery.level * 100);
        payload.battery_charging = battery.charging;
        sendTelemetry(payload);
      }).catch(function() {
        sendTelemetry(payload);
      });
    } else {
      sendTelemetry(payload);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runTelemetry);
  } else {
    runTelemetry();
  }

  // Duration & Page Exit Tracking
  var pageStartTime = Date.now();
  var exitRecorded = false;
  function recordExit() {
    if (exitRecorded) return;
    exitRecorded = true;
    var duration = Math.max(0, Math.round((Date.now() - pageStartTime) / 1000));
    var exitPayload = {
      device_id: deviceId,
      session_id: sessionId,
      user_id: resolveUserId(),
      event_type: 'page_exit',
      page_url: window.location.href,
      page_path: window.location.pathname,
      page_title: document.title || '',
      duration_seconds: duration,
      collected_at: new Date().toISOString()
    };
    sendTelemetry(exitPayload);
  }

  window.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'hidden') {
      recordExit();
    } else if (document.visibilityState === 'visible') {
      exitRecorded = false;
      pageStartTime = Date.now();
    }
  });
  window.addEventListener('pagehide', recordExit);

  // Global Telemetry Handle
  window.SadahaqTelemetry = {
    getDeviceId: function() { return deviceId; },
    getSessionId: function() { return sessionId; },
    track: function(eventName, extra) {
      var p = collectTelemetry();
      p.event_type = eventName || 'custom';
      p.extra = extra || {};
      sendTelemetry(p);
    }
  };
})();
