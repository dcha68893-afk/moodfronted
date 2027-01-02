/* One way to pick a person's name everywhere; the placeholder "User" never counts as a name. */
window.necpraName = function (u) {
  var saved = null;
  try { saved = (JSON.parse(localStorage.getItem('kynecta_auth') || 'null') || {}).user; } catch (_) {}
  var id = function (o) { return o && (o.id || o.userId); };
  var list = [u];
  if (saved && (!id(u) || String(id(u)) === String(id(saved)))) list.push(saved);
  for (var i = 0; i < list.length; i++) {
    var o = list[i]; if (!o) continue;
    var names = [o.displayName, o.name, [o.firstName, o.lastName].filter(Boolean).join(' '), o.username, String(o.email || '').split('@')[0]];
    for (var j = 0; j < names.length; j++) {
      var n = String(names[j] || '').trim();
      if (n && !/^(user|null|undefined)$/i.test(n)) return n;
    }
  }
  return '';
};

/* NECPRA refresh gate. The backend rotates refresh tokens and signs out every device when an old one is replayed.
   Many modules (and each iframe) refresh on their own, so every POST /api/auth/refresh goes through here:
   one at a time, always with the newest stored token, and the new token saved everywhere. */
(function () {
  'use strict';
  if (window.__NECPRA_REFRESH_GATE__ || !window.fetch) return;
  window.__NECPRA_REFRESH_GATE__ = true;
  var realFetch = window.fetch.bind(window), LAST = 'necpra_refresh_last', queue = Promise.resolve();

  function claims(t) { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch (_) { return {}; } }
  function uid(t) { var c = claims(t || ''); return String(c.userId || c.id || ''); }
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } }
  function stored() {
    return [(read('kynecta_auth') || {}).refreshToken, (read('kynecta_session') || {}).refreshToken,
      localStorage.getItem('refreshToken'), localStorage.getItem('REFRESH_TOKEN')].filter(Boolean);
  }
  function newest(sent) {
    var all = stored().concat(sent ? [sent] : []), who = uid(sent || all[0]);
    return all.filter(function (t) { return uid(t) === who; })
      .sort(function (a, b) { return (claims(b).iat || 0) - (claims(a).iat || 0); })[0] || sent;
  }
  function save(access, refresh) {
    if (!stored().length) return;               // signed out while the request was in flight: stay signed out
    ['kynecta_auth', 'kynecta_session'].forEach(function (k) {
      var o = read(k);
      if (!o || (o.token && uid(o.token) !== uid(access))) return;
      o.token = access; o.refreshToken = refresh; localStorage.setItem(k, JSON.stringify(o));
    });
    ['authToken', 'accessToken', 'token', 'necpa_token'].forEach(function (k) { localStorage.setItem(k, access); });
    ['refreshToken', 'REFRESH_TOKEN'].forEach(function (k) { localStorage.setItem(k, refresh); });
  }
  function reply(body, status) { return new Response(body, { status: status, headers: { 'Content-Type': 'application/json' } }); }

  function nativeBridge() {
    var frames = [window];
    try { frames.push(window.parent, window.top); } catch (_) {}
    for (var i = 0; i < frames.length; i++) {
      try { var n = frames[i].NecpraNative; if (n && n.authRefresh && n.authGetSession) return n; } catch (_) {}
    }
    return null;
  }
  // Installed Android app: the phone's secure store owns the refresh token, including inside iframes.
  async function viaNative(n) {
    var s = await n.authGetSession().catch(function () { return null; });
    if (!s || !s.hasSession) return null;
    try {
      var r;
      try { r = await n.authRefresh(); }
      catch (e) {
        if (!/locked/i.test(String((e && e.message) || e))) throw e;
        await n.authUnlock('Unlock Necpra', 'Unlock your secure session');
        r = await n.authRefresh();
      }
      return reply(JSON.stringify({ success: true, token: r.accessToken, accessToken: r.accessToken, expiresIn: r.expiresIn }), 200);
    } catch (e) {
      var dead = e && e.code === 'SESSION_EXPIRED';
      return reply(JSON.stringify({ success: false, message: dead ? 'Refresh token not found or expired' : 'Native session unavailable, retry' }), dead ? 401 : 503);
    }
  }

  async function refresh(input, init) {
    var n = nativeBridge();
    if (n) { var nr = await viaNative(n); if (nr) return nr; }
    var sent = '';
    try { sent = JSON.parse((init && init.body) || (input && input.clone ? await input.clone().text() : '{}')).refreshToken || ''; } catch (_) {}
    var token = newest(sent), last = read(LAST);
    if (!token) return realFetch(input, init);
    if (last && Date.now() - last.at < 20000 && uid(last.refresh) === uid(token) && stored().length) return reply(last.body, 200);
    var res = await realFetch(input, Object.assign({}, init, {
      method: 'POST', headers: (init && init.headers) || { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: token })
    }));
    var text = await res.text();
    try {
      var d = JSON.parse(text), access = d.token || d.accessToken;
      if (res.ok && access && d.refreshToken) {
        save(access, d.refreshToken);
        localStorage.setItem(LAST, JSON.stringify({ at: Date.now(), refresh: d.refreshToken, body: text }));
      }
    } catch (_) {}
    return reply(text, res.status);
  }

  window.fetch = function (input, init) {
    var path = '', method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    try { path = new URL(typeof input === 'string' ? input : (input.url || String(input)), location.href).pathname; } catch (_) {}
    if (method !== 'POST' || !/\/api\/auth\/refresh\/?$/.test(path)) return realFetch(input, init);
    var run = function () { return refresh(input, init); };
    if (navigator.locks && navigator.locks.request) return navigator.locks.request('necpra-refresh', run);
    var p = queue.then(run, run); queue = p.catch(function () {}); return p;
  };
})();

// Necpra runtime configuration gateway
// Keep this file dependency-free and syntax-safe: it is loaded before the API layer.
(function () {
    'use strict';

    // NATIVE SHELL: the Play Store app (Capacitor) bundles every asset locally, so a
    // service worker adds nothing there and its cache can serve files from an older
    // app version next to newer ones. Retire any existing worker/caches once and make
    // every later register() call a harmless no-op. Web PWA behaviour is unchanged.
    var IS_NATIVE_SHELL = false;
    try {
        IS_NATIVE_SHELL = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
    } catch (_) {}
    window.__NECPA_NATIVE__ = IS_NATIVE_SHELL;
    if (IS_NATIVE_SHELL && 'serviceWorker' in navigator) {
        try {
            navigator.serviceWorker.register = function () {
                return Promise.reject(new Error('Service worker disabled in native shell'));
            };
            if (!localStorage.getItem('necpa_native_sw_retired')) {
                navigator.serviceWorker.getRegistrations().then(function (regs) {
                    return Promise.all(regs.map(function (r) { return r.unregister(); }));
                }).then(function () {
                    return window.caches ? caches.keys().then(function (k) { return Promise.all(k.map(function (n) { return caches.delete(n); })); }) : null;
                }).then(function () {
                    try { localStorage.setItem('necpa_native_sw_retired', '1'); } catch (_) {}
                }).catch(function () {});
            }
        } catch (_) {}
    }

    // NO BOOT GUARD: the page body is never hidden while loading. Every page paints
    // immediately (the theme boot below already sets the background before first paint).

    var runtime = window.__NEXIPA_RUNTIME_CONFIG__ || window.__NECPRA_RUNTIME_CONFIG__ || {};
    var configuredOrigin = String(runtime.BACKEND_URL || window.BACKEND_URL || '').trim().replace(/\/+$/, '');
    var warned = false;

    // THEME BOOT AUTHORITY: resolve and paint the user's saved theme before
    // DOMContentLoaded or any module/bootstrap code runs. This is the only
    // first-paint theme source; ThemeEngine consumes this value instead of
    // independently racing settings/module initialization.
    (function bootstrapThemeBeforePaint() {
        try {
            var raw = localStorage.getItem('app_theme');
            var theme = raw === 'dark' || raw === 'light' ? raw : null;
            if (!theme) {
                var cached = localStorage.getItem('knecta_settings_cache') || localStorage.getItem('app_settings_global') || localStorage.getItem('necpa_settings_default');
                if (cached) {
                    try {
                        var parsed = JSON.parse(cached), settings = parsed && (parsed.data || parsed), appearance = settings && settings.appearance;
                        var cachedTheme = appearance && appearance.theme || settings && settings.theme;
                        if (cachedTheme === 'dark' || cachedTheme === 'light') theme = cachedTheme;
                    } catch (_) {}
                }
            }
            if (!theme) theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
            window.__NECPRA_INITIAL_THEME__ = theme;
            var root = document.documentElement;
            root.setAttribute('data-theme', theme);
            root.style.colorScheme = theme;
            root.classList.add('kyn-theme-boot');
            if (document.head) {
                var boot = document.createElement('style');
                boot.id = 'kyn-config-theme-boot';
                boot.textContent = 'html.kyn-theme-boot,html.kyn-theme-boot *{transition:none!important;animation:none!important}html.kyn-theme-boot{color-scheme:' + theme + '!important}';
                document.head.appendChild(boot);
            }
        } catch (_) {}
    })();

    function backendOrigin() {
        if (configuredOrigin) return configuredOrigin;
        if (!warned) {
            warned = true;
            console.error('[Config] BACKEND_URL is not configured. API origin/base are temporarily empty.');
        }
        return '';
    }

    window.BACKEND_URL = configuredOrigin;
    window.FRONTEND_URL = String(runtime.FRONTEND_URL || '').trim().replace(/\/+$/, '');
    window.GOOGLE_CLIENT_ID = String(runtime.GOOGLE_CLIENT_ID || '').trim();
    window.NECPRA_APP_NAME = 'Necpra';
    window.NECPRA_APP_SHORT_NAME = 'Necpra';
    window.__NECPRA_ALLOWED_ORIGINS__ = ['https://necpra.co.ke', 'https://www.necpra.co.ke', window.location.origin].filter(Boolean);
    window.__API_ALLOWED_ORIGINS__ = window.__NECPRA_ALLOWED_ORIGINS__.slice();
    window.__getApiOrigin = function () { return backendOrigin(); };
    window.__getApiBase = function () {
        var origin = backendOrigin();
        return origin ? origin + '/api' : '';
    };

    function normalizeBrandText(value) {
        if (typeof value !== 'string' || !value) return value;
        return value
            .replace(/Kynecta/gi, 'Necpra')
            .replace(/Knecta/gi, 'Necpra')
            .replace(/MoodChat/gi, 'Necpra')
            .replace(/Mood Chat/gi, 'Necpra')
            .replace(/Necpra/gi, 'Necpra')
            .replace(/Advanced Mood-Based Chat/gi, 'Advanced Chat')
            .replace(/Mood-Based/gi, '')
            .replace(/Mood Arcade/gi, 'Necpra Arcade');
    }

    // ROOT-CAUSE FIX (GROUP "Secure messaging is still unlocking" FOREVER):
    // this rewriter used to walk EVERY text node in the document -- including
    // the text of inline <script> and <style> elements. Because the
    // MutationObserver below runs as soon as the parser inserts an inline
    // <script> (before the browser executes it), executable source was being
    // rewritten first: `window.KynectaGroupE2E` became `window.NecpaGroupE2E`,
    // `window.KynectaE2EIdentity` became `window.NecpaE2EIdentity`, and
    // `__NECPRA_ENSURE_E2E` became `__Necpa_ENSURE_E2E`. None of those globals
    // exist, so group.html could never see the group crypto module or the
    // unlocked identity and always reported the E2E layer as "still
    // unlocking" -- even though the keys were ready. External .js files are
    // unaffected (they have no text nodes), which is why 1:1 chat kept working.
    // Branding is only meant for VISIBLE text, so code/style/data containers
    // are now skipped entirely.
    var BRAND_SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, TEMPLATE: 1, CODE: 1, PRE: 1 };
    function isBrandSafeTextNode(textNode) {
        var el = textNode && textNode.parentNode;
        while (el && el.nodeType === 1) {
            if (BRAND_SKIP_TAGS[el.nodeName]) return false;
            el = el.parentNode;
        }
        return true;
    }

    function applyBrand(root) {
        try {
            if (!root) return;
            if (root.nodeType === Node.TEXT_NODE) {
                if (isBrandSafeTextNode(root)) root.nodeValue = normalizeBrandText(root.nodeValue);
                return;
            }
            if (root.nodeType === 1 && BRAND_SKIP_TAGS[root.nodeName]) return;
            if (root === document && document.title) document.title = normalizeBrandText(document.title);
            var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
                acceptNode: function (n) { return isBrandSafeTextNode(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; }
            });
            var node;
            while ((node = walker.nextNode())) node.nodeValue = normalizeBrandText(node.nodeValue);
        } catch (_) {}
    }

    function normalizeIcons() {
        try { document.querySelectorAll('link[rel="icon"],link[rel="shortcut icon"]').forEach(function (node) { node.href = '/icons/necpra-192.png'; }); } catch (_) {}
    }

    // ROOT-CAUSE FIX (real photos/videos replaced by the app icon):
    // the first time ANY <img> failed to load -- even a passing failure such as the backend waking from a cold start --
    // it was permanently swapped for /icons/necpra-192.png. That also hit chat/group/status pictures, so the receiver saw
    // the app image instead of what the sender sent. User media must never be replaced by the app icon: transient failures
    // are retried, and a file that is really gone gets a neutral "unavailable - tap to retry" placeholder instead.
    var APP_ICON = '/icons/necpra-192.png';
    var MEDIA_UNAVAILABLE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160"><rect width="240" height="160" rx="12" fill="#e5e7eb"/>' +
        '<path d="M84 104l22-28 16 20 12-14 22 22z" fill="#9ca3af"/><circle cx="96" cy="60" r="9" fill="#9ca3af"/>' +
        '<text x="120" y="132" font-family="Arial,sans-serif" font-size="12" text-anchor="middle" fill="#6b7280">Image unavailable - tap to retry</text></svg>');
    // Neutral silhouette for a profile picture that cannot be loaded (never the app logo).
    var AVATAR_UNAVAILABLE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#d1d5db"/>' +
        '<circle cx="50" cy="38" r="18" fill="#f3f4f6"/><path d="M14 92c4-22 20-32 36-32s32 10 36 32z" fill="#f3f4f6"/></svg>');
    function isAvatarImg(img) {
        try { return /(?:^|[\s_-])(avatar|profile-?pic|profile-?photo|user-?photo)(?:$|[\s_-])/i.test(String(img.className || '')) || img.hasAttribute('data-avatar'); }
        catch (_) { return false; }
    }
    function isUserMediaSrc(src) {
        src = String(src || '');
        if (!src || src.indexOf(APP_ICON) !== -1) return false;
        // Google account photos (lh3.googleusercontent.com) are profile pictures too: retry them
        // instead of swapping in the app logo the first time the CDN hiccups.
        if (/googleusercontent\.com|ui-avatars\.com|gravatar\.com/i.test(src)) return true;
        return /\/uploads\//i.test(src) || /res\.cloudinary\.com|cloudinary\.com/i.test(src) || /\/api\/(?:files|media)\//i.test(src) || /^blob:/i.test(src) || /^data:image\//i.test(src);
    }
    // Uploaded files live on the BACKEND. A relative "/uploads/..." link would otherwise resolve against the frontend site (404).
    function toBackendUploadUrl(u) {
        try {
            if (typeof u === 'string' && /^\/uploads\//i.test(u)) { var o = backendOrigin(); if (o) return o + u; }
        } catch (_) {}
        return u;
    }
    window.__resolveMediaUrl = toBackendUploadUrl;
    var UPLOAD_LINK_SELECTOR = 'img[src^="/uploads/"],video[src^="/uploads/"],audio[src^="/uploads/"],source[src^="/uploads/"],a[href^="/uploads/"]';
    // querySelectorAll() only finds DESCENDANTS. When the node the observer hands us IS the <img>/<a> itself (the normal
    // case for a chat bubble that appends a bare <img>), it was silently skipped -- so include the node itself.
    function selfAndDescendants(root, selector) {
        var base = root && root.querySelectorAll ? root : document, list = [];
        try { if (base !== document && base.matches && base.matches(selector)) list.push(base); } catch (_) {}
        return list.concat(Array.prototype.slice.call(base.querySelectorAll(selector)));
    }
    function fixUploadLinks(root) {
        try {
            selfAndDescendants(root, UPLOAD_LINK_SELECTOR).forEach(function (el) {
                var attr = el.hasAttribute('src') ? 'src' : 'href';
                var fixed = toBackendUploadUrl(el.getAttribute(attr));
                if (fixed !== el.getAttribute(attr)) el.setAttribute(attr, fixed);
            });
        } catch (_) {}
    }
    function retryUserImage(img, src) {
        var tries = Number(img.dataset.mediaRetry || 0);
        if (!img.dataset.mediaOrigSrc) img.dataset.mediaOrigSrc = src;
        if (tries < 3) {
            img.dataset.mediaRetry = String(tries + 1);
            setTimeout(function () {
                var base = String(img.dataset.mediaOrigSrc).replace(/([?&])_r=\d+/, '$1').replace(/[?&]$/, '');
                img.src = base + (base.indexOf('?') === -1 ? '?' : '&') + '_r=' + Date.now();
            }, 1500 * (tries + 1));
            return;
        }
        img.dataset.mediaFailed = '1';
        img.style.cursor = 'pointer';
        img.src = isAvatarImg(img) ? AVATAR_UNAVAILABLE : MEDIA_UNAVAILABLE;
        img.addEventListener('click', function reload(ev) {
            if (img.dataset.mediaFailed !== '1') return;
            ev.stopPropagation(); ev.preventDefault();
            img.dataset.mediaFailed = ''; img.dataset.mediaRetry = '0'; img.removeEventListener('click', reload);
            img.src = String(img.dataset.mediaOrigSrc).replace(/([?&])_r=\d+/, '$1').replace(/[?&]$/, '') + '?_r=' + Date.now();
        }, true);
    }
    function fixBrokenImages(root) {
        try {
            fixUploadLinks(root);
            selfAndDescendants(root, 'img').forEach(function (img) {
                if (img.classList.contains('jm-subcat-img')) return;
                if (!img.getAttribute('src') || /\/undefined(?:$|[?#])/i.test(img.getAttribute('src'))) img.src = isAvatarImg(img) ? AVATAR_UNAVAILABLE : APP_ICON;
                if (!img.dataset.necpraImageGuard) {
                    img.dataset.necpraImageGuard = '1';
                    // Google/CDN avatar hosts reject requests carrying our page as Referer.
                    if (isAvatarImg(img) || /googleusercontent\.com/i.test(img.getAttribute('src') || '')) img.referrerPolicy = 'no-referrer';
                    var onFail = function () {
                        var current = img.getAttribute('src') || '';
                        if (img.dataset.mediaFailed === '1' || current.indexOf('data:image/svg+xml') === 0) return;
                        if (isUserMediaSrc(current)) { retryUserImage(img, current); return; }
                        if (!img.dataset.necpraImageFallback) { img.dataset.necpraImageFallback = '1'; img.src = APP_ICON; }
                    };
                    img.addEventListener('error', onFail);
                    // it may already have failed before this guard was attached
                    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) setTimeout(onFail, 0);
                }
            });
        } catch (_) {}
    }

    function loadOnce(src, key) {
        var safe = String(key || 'loader').replace(/[^a-zA-Z0-9_-]/g, '_');
        if (document.querySelector('script[data-necpra-loader="' + safe + '"]')) return;
        var script = document.createElement('script'); script.src = src; script.async = false; script.setAttribute('data-necpra-loader', safe);
        (document.head || document.documentElement).appendChild(script);
    }

    window.__rewriteApiUrl = function (input) {
        var origin = backendOrigin();
        if (!origin) return input;
        function normalize(url) {
            if (!url || typeof url !== 'string') return url;
            if (/^\/api(?:\/|$)/i.test(url) || /^\/socket\.io(?:\/|$)/i.test(url) || /^\/ws(?:\/|$)/i.test(url) || /^\/uploads\//i.test(url)) return origin + url;
            try {
                var parsed = new URL(url, window.location.origin);
                if (/^\/api(?:\/|$)/i.test(parsed.pathname) || /^\/socket\.io(?:\/|$)/i.test(parsed.pathname) || /^\/ws(?:\/|$)/i.test(parsed.pathname)) return origin + parsed.pathname + parsed.search + parsed.hash;
            } catch (_) {}
            return url;
        }
        if (typeof Request !== 'undefined' && input instanceof Request) {
            var rewritten = normalize(input.url);
            return rewritten === input.url ? input : new Request(rewritten, input);
        }
        return normalize(input);
    };

    function withAuth(input, init) {
        var opts = Object.assign({}, init || {}), headers = new Headers((input && input.headers) || (init && init.headers) || {});
        var token = localStorage.getItem('authToken') || localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
        if (token && !headers.has('Authorization')) headers.set('Authorization', 'Bearer ' + token);
        if (opts.body && typeof opts.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
        opts.headers = headers;
        return opts;
    }

    // Friends iframe transport recovery.
    // The Friends core historically depended on its internal parent/session relay
    // before it would allow any API request. On a cold iframe load the parent can
    // already have emitted its session burst before the Friends listener exists,
    // leaving the module in WAITING_AUTH with parentReady=false and producing
    // client-side /friends timeouts without any request reaching Render.
    // Send the two parent handshake messages directly, without the Friends core's
    // own state gate. The existing Friends listener will receive the parent's
    // SESSION_DATA/AUTH_READY/PARENT_READY response normally.
    function installFriendsHandshakeRecovery() {
        if (!/\/friend(?:\.html)?$/i.test(window.location.pathname)) return;
        if (window.__NECPRA_FRIEND_HANDSHAKE_RECOVERY__) return;
        window.__NECPRA_FRIEND_HANDSHAKE_RECOVERY__ = true;

        var parent = window.parent;
        if (!parent || parent === window) return;

        var attempts = 0;
        var maxAttempts = 40;
        var timer = null;

        function requestSession(reason) {
            if (attempts >= maxAttempts) {
                if (timer) clearInterval(timer);
                return;
            }
            attempts += 1;
            var payload = { module: 'friends', source: 'friends', target: 'parent', reason: reason, timestamp: Date.now() };
            try {
                parent.postMessage({
                    type: 'CHILD_READY',
                    source: 'friends',
                    module: 'friends',
                    payload: payload,
                    timestamp: Date.now()
                }, window.location.origin);
            } catch (_) {}
            try {
                parent.postMessage({
                    type: 'REQUEST_SESSION',
                    source: 'friends',
                    module: 'friends',
                    target: 'parent',
                    payload: payload,
                    timestamp: Date.now()
                }, window.location.origin);
            } catch (_) {}
        }

        requestSession('config_bootstrap');
        timer = setInterval(function () { requestSession('config_recovery'); }, 750);

        window.addEventListener('message', function (event) {
            try {
                if (event.source !== parent) return;
                var type = event.data && event.data.type;
                if (type === 'SESSION_DATA' || type === 'AUTH_READY' || type === 'PARENT_READY') {
                    if (timer) clearInterval(timer);
                    console.log('[Friends] Parent session handshake recovered via direct transport:', type);
                }
            } catch (_) {}
        });
    }

    // Bootstrap the API-core contract before any security/feature layer asks for it.
    window.__API_CORE = window.__API_CORE || {};
    window.__API_CORE.allowedOrigins = window.__NECPRA_ALLOWED_ORIGINS__;
    window.__API_CORE.getUserToken = window.__API_CORE.getUserToken || function () { return localStorage.getItem('authToken') || localStorage.getItem('accessToken') || localStorage.getItem('token') || ''; };
    window.__API_CORE._apiCache = window.__API_CORE._apiCache || new Map();
    window.__API_CORE._apiRequestQueue = window.__API_CORE._apiRequestQueue || [];
    window.__API_CORE.secureApiFetch = window.__API_CORE.secureApiFetch || function (input, init) { return fetch(input, withAuth(input, init)); };
    window.__API_CORE.ready = window.__API_CORE.ready || Promise.resolve(window.__API_CORE);


    /* NET-HEALTH (QUIET-WHEN-BACKEND-UNREACHABLE): the offline gate only reacts to navigator.onLine === false, but a phone
     * on Wi-Fi / mobile data with no working internet (or a dead DNS) still reports "online". Every poll, retry and
     * socket.io handshake then hit the network, failed with net::ERR_NAME_NOT_RESOLVED and printed a red console line each time.
     * This remembers which backend origin just failed and, for GET/HEAD only, fails further calls locally (no network
     * request, so no console noise) with exponential back-off 10s -> 20s -> 40s -> 60s. After the back-off ONE request is
     * let through as a probe; any real response clears the state. 'online' / tab-visible re-opens the gate right away.
     * Shared across iframes through localStorage so each frame does not probe on its own. Writes (POST/PUT/DELETE) are
     * never blocked here, so the existing offline queues keep working. */
    if (!window.__NetHealth) {
        (function () {
            var KEY = 'necpra:netdown', MIN = 10000, MAX = 60000, memo = null, memoAt = 0, probing = {};
            function rewrite(u) { try { return typeof window.__rewriteApiUrl === 'function' ? window.__rewriteApiUrl(u) : u; } catch (_) { return u; } }
            function urlOf(i) { if (typeof i === 'string') return i; if (i && typeof i.url === 'string') return i.url; return String(i); }
            function parse(u) { try { var x = new URL(rewrite(String(u)), location.href); return (x.protocol === 'http:' || x.protocol === 'https:') ? x : null; } catch (_) { return null; } }
            function isRemote(u) { var x = parse(u); return !!x && (x.origin !== location.origin || /^\/(api|socket\.io)(\/|$)/.test(x.pathname)); }
            function read() { var n = Date.now(); if (memo && n - memoAt < 1000) return memo; try { memo = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { memo = {}; } memoAt = n; return memo; }
            function write(s) { memo = s; memoAt = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} }
            function shouldBlock(u, method) {
                method = String(method || 'GET').toUpperCase();
                if (method !== 'GET' && method !== 'HEAD') return false;
                var x = parse(u); if (!x || !isRemote(u)) return false;
                var s = read()[x.origin]; if (!s) return false;
                var n = Date.now();
                if (n < s.until) return true;
                if (probing[x.origin] && n - probing[x.origin] < 10000) return true;   // one probe at a time
                probing[x.origin] = n; return false;
            }
            function fail(u) {
                var x = parse(u); if (!x || !isRemote(u)) return;
                var all = read(), cur = all[x.origin], back = cur ? Math.min((cur.backoff || MIN) * 2, MAX) : MIN;
                all[x.origin] = { until: Date.now() + back, backoff: back }; write(all); probing[x.origin] = 0;
            }
            function ok(u) {
                var x = parse(u); if (!x) return;
                var all = read(); if (all[x.origin]) { delete all[x.origin]; write(all); } probing[x.origin] = 0;
            }
            function reset() { write({}); probing = {}; }
            // Settle an XHR locally as a network error, the way a real failure would (engine.io listens to readystatechange).
            function failXhr(xhr) {
                setTimeout(function () {
                    try { Object.defineProperty(xhr, 'readyState', { configurable: true, value: 4 }); } catch (_) {}
                    try { Object.defineProperty(xhr, 'status', { configurable: true, value: 0 }); } catch (_) {}
                    try { if (typeof xhr.onreadystatechange === 'function') xhr.onreadystatechange(new Event('readystatechange')); } catch (_) {}
                    try { xhr.dispatchEvent(new Event('error')); } catch (_) {}
                    try { xhr.dispatchEvent(new Event('loadend')); } catch (_) {}
                }, 0);
            }
            window.addEventListener('online', reset);
            document.addEventListener('visibilitychange', function () {
                if (document.visibilityState !== 'visible') return;
                var all = read(), changed = false;
                Object.keys(all).forEach(function (k) { if (all[k].until > Date.now()) { all[k].until = Date.now(); changed = true; } });
                if (changed) write(all);
            });
            window.addEventListener('storage', function (e) { if (e.key === KEY) memo = null; });
            window.__NetHealth = { shouldBlock: shouldBlock, fail: fail, ok: ok, reset: reset, failXhr: failXhr, urlOf: urlOf, isRemote: isRemote };
            try {
                var X = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
                if (X && !X.__netHealthPatched) {
                    var _open = X.open, _send = X.send;
                    X.open = function (m, u) { try { this.__nhUrl = String(u); this.__nhMethod = String(m || 'GET'); } catch (_) {} return _open.apply(this, arguments); };
                    X.send = function () {
                        var url = this.__nhUrl, self = this;
                        if (url && isRemote(url)) {
                            if (shouldBlock(url, this.__nhMethod)) { failXhr(this); return; }
                            var aborted = false;
                            this.addEventListener('abort', function () { aborted = true; });
                            this.addEventListener('loadend', function () { if (aborted) return; if (self.status === 0) fail(url); else ok(url); });
                        }
                        return _send.apply(this, arguments);
                    };
                    X.__netHealthPatched = true;
                }
            } catch (_) {}
        })();
    }

    /* CACHED-ELSEWHERE-404: older builds wrote the literal string "__CACHED_ELSEWHERE__" into cached settings in place of big
     * photo data: URLs; it was then read back as an image address and requested from the server (404, once per image).
     * Clean any stored copy once per session and never let an <img> request that placeholder. */
    try {
        if (!sessionStorage.getItem('necpra:ce-clean')) {
            sessionStorage.setItem('necpra:ce-clean', '1');
            for (var _i = 0; _i < localStorage.length; _i++) {
                var _k = localStorage.key(_i), _v = localStorage.getItem(_k);
                if (_v && _v.indexOf('__CACHED_ELSEWHERE__') !== -1) localStorage.setItem(_k, _v.split('__CACHED_ELSEWHERE__').join(''));
            }
        }
        var _d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
        if (_d && _d.set && !HTMLImageElement.prototype.__ceGuard) {
            Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, enumerable: _d.enumerable, get: _d.get,
                set: function (v) { _d.set.call(this, (typeof v === 'string' && v.indexOf('__CACHED_ELSEWHERE__') !== -1) ? '' : v); } });
            HTMLImageElement.prototype.__ceGuard = true;
        }
    } catch (_) {}

    if (!window.__NECPRA_FETCH_PATCHED__ && window.fetch) {
        window.__NECPRA_FETCH_PATCHED__ = true;
        var nativeFetch = window.fetch.bind(window);
        window.fetch = function (input, init) {
            try {
                var rawUrl = typeof input === 'string' ? input : (input && input.url) || '';
                var pathname = new URL(rawUrl, window.location.origin).pathname;
            } catch (_) {}
            // QUIET-OFFLINE: when the browser itself says it is offline, a GET can only fail, and every failed
            // request is printed in red in the console by the browser. Fail it here without touching the network
            // (callers already handle a rejected fetch). Writes (POST/PUT/DELETE) still go through so the existing
            // offline queues keep their normal behaviour.
            try {
                var m = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
                if (navigator.onLine === false && (m === 'GET' || m === 'HEAD')) {
                    return Promise.reject(new TypeError('Failed to fetch (offline)'));
                }
            } catch (_) {}
            // QUIET-UNREACHABLE: browser says online but the backend cannot be reached -> fail GETs locally (see __NetHealth above).
            var _target = window.__rewriteApiUrl(input), _nh = window.__NetHealth, _tu = _nh ? _nh.urlOf(_target) : '';
            try {
                var _m = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
                if (_nh && _nh.shouldBlock(_tu, _m)) return Promise.reject(new TypeError('Failed to fetch (offline)'));
            } catch (_) {}
            return nativeFetch(_target, withAuth(input, init)).then(function (r) { try { if (_nh) _nh.ok(_tu); } catch (_) {} return r; },
                function (e) { try { if (_nh && !(e && e.name === 'AbortError')) _nh.fail(_tu); } catch (_) {} throw e; });
        };
    }

    if (!window.__NECPRA_XHR_PATCHED__ && window.XMLHttpRequest) {
        window.__NECPRA_XHR_PATCHED__ = true;
        var xhrOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method, url) { var args = Array.prototype.slice.call(arguments, 2); return xhrOpen.apply(this, [method, window.__rewriteApiUrl(url)].concat(args)); };
    }

    if (!window.__NECPRA_WS_PATCHED__ && window.WebSocket) {
        window.__NECPRA_WS_PATCHED__ = true;
        var NativeWebSocket = window.WebSocket;
        var WrappedWebSocket = function (url, protocols) {
            var target = url;
            try {
                var parsed = new URL(url, window.location.origin);
                if (/^\/socket\.io(?:\/|$)/i.test(parsed.pathname) || /^\/ws(?:\/|$)/i.test(parsed.pathname)) {
                    var api = new URL(backendOrigin()); parsed.protocol = api.protocol === 'https:' ? 'wss:' : 'ws:'; parsed.host = api.host; target = parsed.toString();
                }
            } catch (_) {}
            return protocols === undefined ? new NativeWebSocket(target) : new NativeWebSocket(target, protocols);
        };
        WrappedWebSocket.prototype = NativeWebSocket.prototype; window.WebSocket = WrappedWebSocket;
    }

    window.apiCall = async function (endpoint, options) {
        var base = window.__getApiBase(), url = base + String(endpoint || '').replace(/^\/?/, '/'), opts = withAuth(url, options);
        try { var response = await fetch(url, opts); return await response.json().catch(function () { return { success: false, status: response.status }; }); }
        catch (error) { console.error('[API] Request failed:', error); return { success: false, message: error.message }; }
    };

    // Repeat-message throttle, applied on the RECEIVING side. Never replace window.postMessage: a replacement runs in THIS window,
    // so every message from a child frame arrived with event.source === this window and the voice bridge ignored all module screens.
    function installMessageStabilization() {
        if (window.__NECPRA_POSTMESSAGE_STABILIZED__ || !window.addEventListener) return;
        window.__NECPRA_POSTMESSAGE_STABILIZED__ = true;
        var last = new Map();
        var benign = new Set(['UI_DEBUG','kyn:friendRequestCount','ECOM_CART_UPDATE','TOOLS_CART_COUNT','UNREAD_COUNT_UPDATE','FRIENDS_LIST_UPDATE','STORAGE_SET']);
        window.addEventListener('message', function (event) {
            try {
                var message = event.data, type = message && (message.type || message.event || message.action);
                if (!benign.has(String(type))) return;
                var now = Date.now(), prev = last.get(String(type)) || 0;
                if (now - prev < 450) { event.stopImmediatePropagation(); return; }
                last.set(String(type), now);
            } catch (_) {}
        }, true);
    }

    function installAccessibilityGuards() {
        try {
            var form = document.getElementById('necpraPasswordAssistForm');
            if (!form) { form = document.createElement('form'); form.id = 'necpraPasswordAssistForm'; form.hidden = true; form.addEventListener('submit', function (e) { e.preventDefault(); }); document.body.appendChild(form); }
            // Chrome's accessibility audit wants a (optionally hidden) username field next to any password field in a form.
            if (!form.querySelector('input[autocomplete="username"]')) {
                var hiddenUser = document.createElement('input');
                hiddenUser.type = 'text'; hiddenUser.name = 'username'; hiddenUser.autocomplete = 'username';
                hiddenUser.hidden = true; hiddenUser.tabIndex = -1; hiddenUser.setAttribute('aria-hidden', 'true');
                form.insertBefore(hiddenUser, form.firstChild);
            }
            function scan(root) {
                (root || document).querySelectorAll('input[type="password"]').forEach(function (input) { if (!input.closest('form') && !input.getAttribute('form')) input.setAttribute('form', 'necpraPasswordAssistForm'); });
                (root || document).querySelectorAll('[aria-hidden="true"]').forEach(function (el) { if (el.contains(document.activeElement)) { try { document.activeElement.blur(); } catch (_) {} } });
            }
            scan(document);
            new MutationObserver(function () { scan(document); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-hidden', 'style'] });
        } catch (_) {}
    }

    try {
        Object.defineProperty(window, 'authToken', { configurable: true, enumerable: true, get: function () { return localStorage.getItem('authToken') || localStorage.getItem('accessToken') || localStorage.getItem('token') || ''; }, set: function (value) { if (value) localStorage.setItem('authToken', value); } });
    } catch (_) {}

    function init() {
        try { var saved = localStorage.getItem('app_theme') || localStorage.getItem('theme'), prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches, theme = saved === 'dark' || saved === 'light' ? saved : (prefersDark ? 'dark' : 'light'); document.documentElement.setAttribute('data-theme', theme); document.documentElement.style.colorScheme = theme; } catch (_) {}
        installFriendsHandshakeRecovery();
        applyBrand(document); normalizeIcons(); fixBrokenImages(document); installMessageStabilization(); installAccessibilityGuards();
        loadOnce('/js/admin-support-bridge.js?v=20260916-5', 'admin_support_bridge');
        // PWA install: /pwa-manager.js is the single controller (beforeinstallprompt, install UI, service-worker
        // registration) and is linked directly from each page's <head>. The old js/pwa-mobile-install.js loader that
        // used to live here was a second, competing owner of the same one-time event and has been removed.
        if (/\/index\.html$/i.test(location.pathname) || location.pathname === '/') loadOnce('/js/pwa-identity.js?v=20260916-5', 'pwa_identity');
        if (/\/group\.html$/i.test(location.pathname)) { loadOnce('/js/group-panel-cleanup.js?v=20260916-5', 'group_panel_cleanup'); }
        if (/\/chat\.html$/i.test(location.pathname)) loadOnce('/js/friend-request-center-action.js?v=20260916-5', 'friend_request_center_action');
        if (/\/Tools\.html$/i.test(location.pathname) || /\/tools\.html$/i.test(location.pathname)) { loadOnce('/js/marketplace-accommodation-service.js?v=20260916-6', 'marketplace_accommodation_service'); loadOnce('/js/accommodation-marketplace-surface.js?v=20260916-6', 'accommodation_marketplace_surface'); loadOnce('/js/invoice-ui.js?v=20260916-5', 'invoice_ui'); loadOnce('/js/marketplace-image-hardening.js?v=20260916-5', 'marketplace_image_hardening'); }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
    if (window.MutationObserver) new MutationObserver(function (mutations) { mutations.forEach(function (mutation) { mutation.addedNodes && mutation.addedNodes.forEach(function (node) { if (node.nodeType === 1) { applyBrand(node); fixBrokenImages(node); } }); }); }).observe(document.documentElement, { childList: true, subtree: true });
    // Shared profile-photo resolver (Google / manual / relative paths / initials fallback) for EVERY page.
    loadOnce('/js/avatar-fix.js?v=20260924-1', 'avatar_fix');
    console.log('[Config] Necpra runtime configuration loaded. Backend:', configuredOrigin || '(missing)');
})();
// Update banner: shows only when the server reports a newer Android version than the installed one.
(function () {
  var m = /NecpraVC\/(\d+)/.exec(navigator.userAgent);
  if (!m || window.top !== window.self) return;
  window.addEventListener('load', function () {
    var base = String((window.__getApiOrigin && window.__getApiOrigin()) || '').replace(/\/+$/, '');
    fetch(base + '/api/app-version', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (!(d.versionCode > Number(m[1]))) return;
      var a = document.createElement('a');
      a.href = 'https://play.google.com/store/apps/details?id=ke.co.necpra';
      a.textContent = 'A new version of Necpra is ready. Tap to update.';
      a.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;padding:14px;border-radius:10px;background:#4f46e5;color:#fff;text-align:center';
      document.body.appendChild(a);
    }).catch(function () {});
  });
})();

/* Language: asked once on first launch. English is what the screens are written in; other languages are a word list
   in i18n/<code>.json that replaces whole labels. What people type or send is never translated. */
(function () {
  var KEY = 'necpra_lang', LANGS = { en: 'English', sw: 'Kiswahili' };
  if (typeof document === 'undefined') return;
  var get = function () { try { return localStorage.getItem(KEY); } catch (e) { return 'en'; } };
  var base = (document.currentScript && document.currentScript.src || '').replace(/js\/config\.js.*$/, '');
  var SKIP = 'script,style,textarea,[contenteditable="true"],[data-no-translate],.message-bubble,.msg-bubble,.message-text,.msg-text,.chat-messages,#chatMessages,#messages,.messages-container,.ns-viewer-content,.ns-card-caption,.ns-card-text,.name,.username';

  function tellApp(lang) {
    var tries = 0;
    (function go() {
      var n = window.NecpraNative;
      if (n && n.setLanguage) { n.setLanguage(lang); return; }
      if (++tries < 20) setTimeout(go, 500);
    })();
  }

  // "📷  Choose photo" or "Loading…" -> translate the words, keep the symbols around them.
  function say(words, text) {
    var t = text.trim();
    if (!t || t.length > 120) return null;
    if (words[t]) return text.replace(t, words[t]);
    var m = /^([^A-Za-z]*)([\s\S]*?)(\s*(?:…|\.\.\.|:)?)$/.exec(t);
    return m && words[m[2]] ? text.replace(t, m[1] + words[m[2]] + m[3]) : null;
  }

  function apply(words, node) {
    if (node.nodeType === 3) {
      if (node.parentElement && node.parentElement.closest(SKIP)) return;
      var to = say(words, node.nodeValue);
      if (to !== null && to !== node.nodeValue) node.nodeValue = to;
      return;
    }
    if (node.nodeType !== 1) return;
    ['placeholder', 'title', 'aria-label'].forEach(function (a) {
      var v = node.getAttribute(a), to = v && say(words, v);
      if (to && to !== v) node.setAttribute(a, to);
    });
    if (node.matches(SKIP)) return;
    for (var c = node.firstChild; c; c = c.nextSibling) apply(words, c);
  }

  function translate(lang) {
    if (lang === 'en' || !LANGS[lang]) return;
    document.documentElement.lang = lang;
    fetch(base + 'i18n/' + lang + '.json').then(function (r) { return r.json(); }).then(function (words) {
      apply(words, document.body);
      new MutationObserver(function (list) {
        list.forEach(function (m) {
          if (m.type === 'childList') m.addedNodes.forEach(function (n) { apply(words, n); });
          else apply(words, m.target);
        });
      }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label'] });
    }).catch(function () {});
  }

  function choose(lang) {
    try { localStorage.setItem(KEY, lang); } catch (e) {}
    tellApp(lang);
    location.reload();
  }

  function picker() {
    var box = document.createElement('div');
    box.id = 'necpraLang';
    box.setAttribute('data-no-translate', '');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0b1220;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;font-family:system-ui;text-align:center';
    box.innerHTML = '<div style="font-size:22px;font-weight:800">Choose your language</div><div style="opacity:.75">Chagua lugha yako</div>';
    Object.keys(LANGS).forEach(function (code) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-lang', code);
      b.textContent = LANGS[code];
      b.style.cssText = 'width:100%;max-width:320px;padding:16px;border:0;border-radius:16px;background:#2563eb;color:#fff;font-size:18px;font-weight:700';
      b.onclick = function () { choose(code); };
      box.appendChild(b);
    });
    document.body.appendChild(box);
  }

  function start() {
    var lang = get(), top = window.top === window.self;
    if (!lang) { if (top) picker(); return; }
    if (top) tellApp(lang);
    translate(lang);
    // A way to change the language later, at the top of Settings.
    var host = /settings\.html$/.test(location.pathname) && document.body;
    if (host) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'necpraLangChange';
      b.setAttribute('data-no-translate', '');
      b.textContent = '🌐 Language / Lugha: ' + (LANGS[lang] || 'English');
      b.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:2147483000;padding:10px 14px;border:0;border-radius:999px;background:#2563eb;color:#fff;font:700 13px system-ui';
      b.onclick = picker;
      host.appendChild(b);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
