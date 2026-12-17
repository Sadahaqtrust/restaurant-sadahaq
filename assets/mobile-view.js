/**
 * SadaHaq.online — Mandatory Mobile Viewport Engine (Mobile Browser on Desktop)
 * Enforces smartphone viewport constraints and disables desktop breakpoint expansion.
 */
(function () {
  'use strict';

  function applyMobileTailwind() {
    if (typeof window.tailwind !== 'undefined') {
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
  }

  applyMobileTailwind();

  // Ensure mobile-view.css is linked
  if (typeof document !== 'undefined' && document.head) {
    if (!document.querySelector('link[href*="mobile-view.css"]')) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/assets/mobile-view.css?v=412';
      document.head.appendChild(link);
    }
  }
})();
