/* privacy-consent.js - first-open "Your privacy" notice + a place to change the choice later.
   Load on the landing/login page, the app shell and Settings. It is honest about what Necpra stores on the device:
     - Essential (always on): the login session, saved accounts, encryption keys, security + offline data. The app cannot work without them.
     - Preferences (optional): theme/language and "remember the last screen I was on".
   The choice is kept in localStorage under "necpra_consent_v1" = { v:1, preferences:boolean, essential:true, ts:number }.
   Things that honour it: native-init.js (last-screen memory). Anything new that is optional must check window.NecpraConsent.allows('preferences').
   Public API: window.NecpraConsent = { get(), hasChoice(), allows(cat), open(), clearThisDevice() } */
(function () {
  'use strict';
  if (window.NecpraConsent) return;
  var KEY = 'necpra_consent_v1';
  var isFrame = false;
  try { isFrame = window.top !== window.self; } catch (_) { isFrame = true; }

  function read() { try { var c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.v === 1 ? c : null; } catch (_) { return null; } }
  function save(prefs) {
    var c = { v: 1, essential: true, preferences: !!prefs, ts: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (_) {}
    if (!prefs) { try { localStorage.removeItem('necpra_last_route'); } catch (_) {} }
    try { window.dispatchEvent(new CustomEvent('necpra:consent-changed', { detail: c })); } catch (_) {}
    return c;
  }
  function allows(cat) {
    if (cat === 'essential') return true;
    var c = read();
    return c ? c[cat] !== false : true;   // no choice yet: the convenience features keep working until the user decides
  }
  // Everything this device holds about the signed-in person, removed. Same list as the logout wipe (settings-core.js).
  function clearThisDevice() {
    var keys = ['kynecta_auth', 'kynecta_ever_authenticated', 'isLoggedIn', 'authToken', 'accessToken', 'token', 'necpa_token', 'USER_TOKEN',
      'kynecta_token', 'auth_token', 'kyn_token', 'kyn_access_token', 'refreshToken', 'REFRESH_TOKEN', 'TOKEN_EXPIRY', 'currentUser', 'user',
      'necpa_user', 'necpra_last_route'];
    try { if (window.AuthStorage && window.AuthStorage.clearAuth) window.AuthStorage.clearAuth(); } catch (_) {}
    keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (_) {} });
    try { sessionStorage.clear(); } catch (_) {}
    // The user asked to clear this device, so the saved chats go too (an ordinary logout keeps them).
    var done = false;
    function go() {
      if (done) return; done = true;
      try { (window.top || window).location.replace('/index.html?logout=1'); } catch (_) { window.location.replace('/index.html?logout=1'); }
    }
    try {
      var n = window.NecpraNative || (window.top && window.top.NecpraNative);
      if (n) {
        Promise.resolve(n.forgetLocalHistory ? n.forgetLocalHistory() : null).catch(function () {})
          .then(function () { return n.authClearSession ? n.authClearSession({ wipeChats: true }) : null; }).catch(function () {}).then(go);
      }
    } catch (_) {}
    try { indexedDB.deleteDatabase('necpa_message_lifecycle_v1'); } catch (_) {}
    setTimeout(go, window.NecpraNative ? 1500 : 100);
  }

  var CSS = '#__nc_wrap{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.45);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:0}' +
    '#__nc_card{background:#fff;color:#111;width:100%;max-width:520px;max-height:92vh;overflow:auto;border-radius:18px 18px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -8px 30px rgba(0,0,0,.25);box-sizing:border-box}' +
    '@media(min-width:600px){#__nc_wrap{align-items:center}#__nc_card{border-radius:18px}}' +
    '#__nc_card h2{margin:0 0 6px;font-size:19px}#__nc_card p{margin:0 0 10px;font-size:14px;line-height:1.45;color:#444}' +
    '#__nc_card a{color:#c2410c}.__nc_row{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;padding:12px 0;border-top:1px solid #eee}' +
    '.__nc_row b{font-size:14px}.__nc_row span{display:block;font-size:13px;color:#555;margin-top:2px;line-height:1.4}' +
    '.__nc_btns{display:flex;flex-direction:column;gap:8px;margin-top:14px}' +
    '.__nc_btn{border:0;border-radius:12px;padding:13px 14px;font-size:15px;font-weight:700;cursor:pointer}' +
    '.__nc_pri{background:#f97316;color:#fff}.__nc_sec{background:#f3f4f6;color:#111}.__nc_dng{background:#fff;color:#b91c1c;border:1px solid #fecaca}' +
    '.__nc_sw{position:relative;flex:0 0 auto;width:46px;height:26px}.__nc_sw input{opacity:0;width:100%;height:100%;margin:0;position:absolute;inset:0;cursor:pointer;z-index:1}' +
    '.__nc_sw i{position:absolute;inset:0;background:#d1d5db;border-radius:99px;transition:.15s}.__nc_sw i:before{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:.15s}' +
    '.__nc_sw input:checked+i{background:#f97316}.__nc_sw input:checked+i:before{transform:translateX(20px)}.__nc_sw input:disabled+i{opacity:.55}';

  function close() { var w = document.getElementById('__nc_wrap'); if (w) w.remove(); }

  function render(mode) {
    close();
    if (!document.body) { document.addEventListener('DOMContentLoaded', function () { render(mode); }, { once: true }); return; }
    if (!document.getElementById('__nc_css')) { var st = document.createElement('style'); st.id = '__nc_css'; st.textContent = CSS; document.head.appendChild(st); }
    var cur = read(), prefsOn = cur ? cur.preferences !== false : true;
    var wrap = document.createElement('div'); wrap.id = '__nc_wrap'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Privacy and cookies');
    var card = document.createElement('div'); card.id = '__nc_card';
    var detailed = mode === 'settings';
    card.innerHTML =
      '<h2>Your privacy on Necpra</h2>' +
      '<p>Necpra stores a small amount of data on this device so the app works: your login session, your saved accounts and your encryption keys. ' +
      'You decide what optional things are remembered. Read the <a href="/legal/privacy.html" target="_blank" rel="noopener">Privacy Policy</a> to see how your data is used.</p>' +
      (detailed ? '' : '<p style="margin-bottom:0">You can change this any time from <b>Settings &rarr; Privacy &amp; cookies</b>.</p>') +
      '<div id="__nc_more" style="display:' + (detailed ? 'block' : 'none') + '">' +
      '<div class="__nc_row"><div><b>Essential &mdash; always on</b><span>Keeps you signed in on this device, remembers your saved accounts, secures messages and lets the app work offline. Without these Necpra cannot run.</span></div>' +
      '<label class="__nc_sw"><input type="checkbox" checked disabled aria-label="Essential storage, always on"><i></i></label></div>' +
      '<div class="__nc_row"><div><b>Preferences</b><span>Remembers your theme and language and puts you back on the screen you were last using when you reopen the app.</span></div>' +
      '<label class="__nc_sw"><input type="checkbox" id="__nc_pref" ' + (prefsOn ? 'checked' : '') + ' aria-label="Preferences"><i></i></label></div>' +
      '</div>' +
      '<div class="__nc_btns" id="__nc_btns"></div>';
    wrap.appendChild(card); document.body.appendChild(wrap);
    var btns = card.querySelector('#__nc_btns');
    function add(label, cls, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = '__nc_btn ' + cls; b.textContent = label; b.onclick = fn; btns.appendChild(b); return b; }
    if (detailed) {
      add('Save my choice', '__nc_pri', function () { save(card.querySelector('#__nc_pref').checked); close(); });
      add('Sign out and clear this device', '__nc_dng', function () {
        if (window.confirm('This signs you out and removes your login, remembered screen, unlock data and saved chats from this device. Older encrypted messages may not be readable again afterwards. Continue?')) clearThisDevice();
      });
      add('Cancel', '__nc_sec', close);
    } else {
      add('Accept all', '__nc_pri', function () { save(true); close(); });
      add('Essential only', '__nc_sec', function () { save(false); close(); });
      add('Choose what to allow', '__nc_sec', function () { render('settings'); });
    }
  }

  window.NecpraConsent = {
    get: read,
    hasChoice: function () { return !!read(); },
    allows: allows,
    open: function () { render('settings'); },
    clearThisDevice: clearThisDevice
  };

  // First open on this device: ask once. Never inside an iframe (the shell asks), and never on top of one-time-token pages.
  function maybeAsk() {
    if (isFrame || read()) return;
    if (/[?&](token|reset|code|invite)=/i.test(location.search)) return;
    render('first');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', maybeAsk, { once: true }); else maybeAsk();
})();
