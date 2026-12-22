/* Retire legacy Accommodation / Marketplace entries from the app shell only.
 * Does not touch Duka, Wallet, or content inside feature pages. */
(function () {
  'use strict';
  const LEGACY = /^(accommodation|accommodations|marketplace|market place)$/i;
  const HREF = /(?:accommodation|marketplace)(?:[-./?#]|$)/i;
  function clean(root) {
    if (!root || !root.querySelectorAll) return;
    const scopes = [];
    if (root.matches && root.matches('header, nav, [role="navigation"], #landingScreen, #authPanel, .landing-screen')) scopes.push(root);
    root.querySelectorAll('header, nav, [role="navigation"], #landingScreen, #authPanel, .landing-screen').forEach(el => scopes.push(el));
    scopes.forEach(scope => {
      scope.querySelectorAll('a, button, [role="button"], [data-page], [data-module]').forEach(el => {
        const label = (el.getAttribute('aria-label') || el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
        const href = el.getAttribute('href') || el.getAttribute('data-href') || '';
        const route = (el.getAttribute('data-page') || '') + ' ' + (el.getAttribute('data-module') || '');
        if (LEGACY.test(label) || HREF.test(href) || HREF.test(route)) el.remove();
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => clean(document));
  else clean(document);
  const observer = new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => { if (n.nodeType === 1) clean(n); })));
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
