/* Settings > Advanced: makes the switches actually do something, in every screen. */
(function () {
  'use strict';
  if (window.NecpraAdvanced) return;
  var LOG = 'necpra_debug_log';
  function prefs() { try { return (JSON.parse(localStorage.getItem('kyn_app_settings') || '{}').advanced) || {}; } catch (_) { return {}; } }
  function record(text) {
    if (!prefs().debugLogging) return;
    try {
      var list = JSON.parse(localStorage.getItem(LOG) || '[]');
      // Never keep tokens in a log the user can copy and share.
      list.push(new Date().toISOString() + ' ' + location.pathname + ' ' + String(text).replace(/eyJ[\w.-]+/g, '[token]').slice(0, 300));
      localStorage.setItem(LOG, JSON.stringify(list.slice(-50)));
    } catch (_) {}
  }
  window.addEventListener('error', function (e) { record('Error: ' + e.message); });
  window.addEventListener('unhandledrejection', function (e) { record('Unhandled: ' + (e.reason && e.reason.message || e.reason)); });
  function diagnostics() {
    var list = []; try { list = JSON.parse(localStorage.getItem(LOG) || '[]'); } catch (_) {}
    return ['Screen: ' + screen.width + 'x' + screen.height, 'Online: ' + navigator.onLine,
      'Server: ' + ((window.__getApiBase && window.__getApiBase()) || window.API_BASE_URL || 'same site'),
      'Installed app: ' + (matchMedia('(display-mode: standalone)').matches || /Necpra/.test(navigator.userAgent)),
      'Browser: ' + navigator.userAgent, 'Recorded errors (' + list.length + '):'].concat(list.slice(-15)).join('\n');
  }
  function panel(on) {
    var anchor = document.getElementById('developerMode'), box = document.getElementById('npDiagnostics');
    if (!anchor || !on) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('div'); box.id = 'npDiagnostics'; box.style.cssText = 'margin:12px 0;padding:12px;border:1px solid var(--kyn-border,#ccc);border-radius:14px';
      box.innerHTML = '<b>Developer diagnostics</b><pre style="white-space:pre-wrap;word-break:break-all;font-size:11px;max-height:220px;overflow:auto"></pre><button type="button" class="setting-button">Copy</button>';
      box.querySelector('button').onclick = function () { navigator.clipboard && navigator.clipboard.writeText(diagnostics()); this.textContent = 'Copied'; };
      (anchor.closest('.settings-section') || document.body).appendChild(box);
    }
    var pre = box.querySelector('pre'), text = diagnostics(); if (pre.textContent !== text) pre.textContent = text;
  }
  function apply() {
    var p = prefs();
    document.documentElement.setAttribute('data-performance-mode', p.performanceMode ? 'true' : 'false');
    window.__dataSaver = !!p.dataSaver;
    if (!p.debugLogging) { try { localStorage.removeItem(LOG); } catch (_) {} }
    panel(!!p.developerMode);
  }
  var style = document.createElement('style');
  style.textContent = 'html[data-performance-mode="true"] *,html[data-performance-mode="true"] *::before,html[data-performance-mode="true"] *::after{animation-duration:0s!important;animation-iteration-count:1!important;transition:none!important;backdrop-filter:none!important}';
  document.documentElement.appendChild(style);
  window.NecpraAdvanced = { apply: apply, diagnostics: diagnostics };
  apply(); window.addEventListener('storage', apply); setInterval(apply, 1500);
})();
