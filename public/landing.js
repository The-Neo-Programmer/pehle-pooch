'use strict';
// The landing page needs almost no script. Two jobs:
// 1. Someone who installed the app before v2 (start page "/") still lands in the app, not on this page.
// 2. Register the service worker, so the app opens offline after this first visit.
(function () {
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
  if (standalone) { location.replace('/app/'); return; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();
