(function () {
  'use strict';
  if (!window.Capacitor || !window.Capacitor.isNativePlatform || !window.Capacitor.isNativePlatform()) {
    // Capacitor's bridge can become available after this script executes when Android resumes a WebView.
    // Do not silently abandon native session restoration: retry this same script once the bridge is ready.
    var nativeUa = /NecpraApp\//i.test((window.navigator && window.navigator.userAgent) || '');
    var currentScript = document.currentScript;
    if (nativeUa && currentScript && currentScript.src && !window.__necpraNativeInitDeferred) {
      window.__necpraNativeInitDeferred = true;
      var attempts = 0;
      var retryTimer = window.setInterval(function () {
        attempts++;
        if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
          window.clearInterval(retryTimer);
          window.__necpraNativeInitDeferred = false;
          var retry = document.createElement('script');
          retry.src = currentScript.src;
          retry.async = false;
          (document.head || document.documentElement).appendChild(retry);
        } else if (attempts >= 200) {
          window.clearInterval(retryTimer);
          window.__necpraNativeInitDeferred = false;
          console.warn('[native-auth] Capacitor bridge did not become ready; native session restore was not started.');
        }
      }, 50);
    }
    return;
  }

  var Plugins = window.Capacitor.Plugins || {};

  // ---------------------------------------------------------------------------------------------
  // STAY-IN-APP GUARD (APK only; this body never runs in a browser tab or the PWA).
  // The APK serves the site from its own local origin. A navigation to the public site (https://necpra.co.ke)
  // would be treated as external and opened in a blank Chrome Custom Tab. Rewrite own-site links to the same
  // path on the local origin so the session, cache and current screen are kept. Native-side backup:
  // NecpraNavigationGuard.java. Other hosts (wa.me, Google, ...) are untouched.
  // ---------------------------------------------------------------------------------------------
  var NECPRA_OWN_HOSTS = { 'necpra.co.ke': 1, 'www.necpra.co.ke': 1 };
  function necpraLocalPath(href) {
    try {
      var u = new URL(href, window.location.href);
      if (/^https?:$/.test(u.protocol) && NECPRA_OWN_HOSTS[u.hostname.toLowerCase()]) return (u.pathname || '/') + u.search + u.hash;
    } catch (_) {}
    return '';
  }
  document.addEventListener('click', function (e) {
    try {
      if (e.defaultPrevented) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      var local = necpraLocalPath(a.getAttribute('href'));
      if (!local) return;
      e.preventDefault();
      window.location.assign(local);
    } catch (_) {}
  }, true);
  try {
    var necpraRealOpen = window.open;
    window.open = function (url) {
      var local = url ? necpraLocalPath(String(url)) : '';
      if (local) { window.location.assign(local); return null; }
      return necpraRealOpen.apply(window, arguments);
    };
  } catch (_) {}

  // ---------------------------------------------------------------------------------------------
  // LAST SCREEN MEMORY: remember the last in-app screen so a returning signed-in user is put back where they were
  // instead of always on the first screen. Cleared on logout / expired session. Pages with one-time tokens in the
  // URL are never remembered.
  // ---------------------------------------------------------------------------------------------
  var NECPRA_RESUME_PAGES = /^\/?(chat|friend|group|status|money|settings|duka|Tools|message|game|profile|upload)\.html$/i;
  var NECPRA_ROUTE_KEY = 'necpra_last_route';
  // Privacy choice (privacy-consent.js): remembering the last screen is a preference the user can switch off.
  function necpraRouteMemoryAllowed() {
    try { var c = JSON.parse(localStorage.getItem('necpra_consent_v1') || 'null'); return !(c && c.preferences === false); } catch (_) { return true; }
  }
  function necpraRememberRoute() {
    try {
      if (!necpraRouteMemoryAllowed()) { localStorage.removeItem('necpra_last_route'); return; }
      var path = window.location.pathname;
      if (!NECPRA_RESUME_PAGES.test(path)) return;
      if (/[?&](invite|token|reset|code|logout|reason|force)=/i.test(window.location.search)) return;
      localStorage.setItem(NECPRA_ROUTE_KEY, path.replace(/^\//, '') + window.location.search + window.location.hash);
    } catch (_) {}
  }
  function necpraForgetRoute() { try { localStorage.removeItem(NECPRA_ROUTE_KEY); } catch (_) {} }
  function necpraLastRoute() {
    try {
      var r = localStorage.getItem(NECPRA_ROUTE_KEY);
      if (r && NECPRA_RESUME_PAGES.test('/' + r.split(/[?#]/)[0].replace(/^\//, ''))) return r.replace(/^\//, '');
    } catch (_) {}
    return 'chat.html';
  }
  necpraRememberRoute();
  window.addEventListener('pagehide', necpraRememberRoute);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') necpraRememberRoute(); });

  function nativeApiOrigin() {
    var o = '';
    try { o = window.__getApiOrigin ? window.__getApiOrigin() : (window.BACKEND_URL || ''); } catch (_) {}
    o = String(o || '').replace(/\/api\/?$/, '').replace(/\/+$/, '');
    return /^https:\/\//i.test(o) ? o : '';
  }

  // One stable JS boundary for Android-only capabilities.
  var native = Plugins.NecpraNative;
  if (native) {
    window.NecpraNative = {
      isNative: function () { return true; },
      secureSet: function (key, value) { return native.secureSet({key:key, value:String(value)}); },
      secureGet: async function (key) {
        var result = await native.secureGet({key:key});
        return result && result.value !== null && result.value !== undefined ? result.value : null;
      },
      secureRemove: function (key) { return native.secureRemove({key:key}); },
      secureStatus: function () { return native.secureStatus(); },
      openFilePicker: function (mimeType, multiple) {
        return native.openFilePicker({mimeType:mimeType || '*/*', multiple:!!multiple});
      },
      takePhoto: function () { return native.takePhoto(); },
      shareFile: function (uri, mimeType, title) {
        return native.shareFile({uri:uri, mimeType:mimeType || '*/*', title:title || 'Share with'});
      },
      biometricAuthenticate: function (title, subtitle) {
        return native.biometricAuthenticate({
          title:title || 'Unlock Necpra',
          subtitle:subtitle || 'Verify your identity'
        });
      },
      deviceInfo: function () { return native.deviceInfo(); },
      biometricStatus: function () { return native.biometricStatus(); },
      backgroundStatus: function () { return native.backgroundStatus(); },
      clearBackgroundSyncRequest: function () { return native.clearBackgroundSyncRequest(); },
      authSetSession: function (accessToken, refreshToken, user, expiresAt) {
        return native.authSetSession({
          accessToken: accessToken,
          refreshToken: refreshToken || '',
          userJson: user ? JSON.stringify(user) : '',
          expiresAt: Number(expiresAt || 0),
          // Tell the native layer which backend the web layer really uses, so
          // background sync can't drift to a hard-coded, different host.
          apiOrigin: nativeApiOrigin()
        });
      },
      e2eStatus: function () { return native.e2eStatus(); },
      setDmOwner: function (enabled) { return native.setDmOwner({enabled: !!enabled}); },
      dmOwner: function () { return native.dmOwner(); },
      setGroupOwner: function (enabled) { return native.setGroupOwner({enabled: !!enabled}); },
      groupOwner: function () { return native.groupOwner(); },
      sendStatusInteraction: function (ownerId, interactionJson) {
        return native.sendStatusInteraction({ownerId: Number(ownerId), interaction: String(interactionJson)});
      },
      e2eProvision: function (userId, secret, legacyPassword) {
        return native.e2eProvision({userId:String(userId), secret:String(secret || ''), legacyPassword:String(legacyPassword || '')});
      },
      authGetSession: function () { return native.authGetSession(); },
      authUnlock: function (title, subtitle) {
        return native.authUnlock({title:title || 'Unlock Necpra', subtitle:subtitle || 'Verify your identity'});
      },
      authRefresh: function () { return native.authRefresh(); },
      authClearSession: function () { return native.authClearSession(); },
      backgroundSyncNow: function () { return native.backgroundSyncNow(); },
      getBackgroundSnapshot: function () { return native.getBackgroundSnapshot(); },
      downloadFile: function (url, fileName) { return native.downloadFile({url:url, fileName:fileName || 'download'}); },
      uploadFile: function (endpoint, uri, fieldName, mimeType, fileName) {
        return native.uploadFile({endpoint:endpoint, uri:uri, fieldName:fieldName || 'file', mimeType:mimeType || '*/*', fileName:fileName || 'upload'});
      },
      nativeProfileAvailable: function () { return native.nativeProfileAvailable(); },
      openNativeProfile: function (section) { return native.openNativeProfile({section: section || 'home'}); },
      nativeMessagesAvailable: function () { return native.nativeMessagesAvailable(); },
      openNativeMessages: function (opts) {
        opts = opts || {};
        var args = {};
        if (opts.chatId) args.chatId = Number(opts.chatId);
        if (opts.peerId) args.peerId = Number(opts.peerId);
        if (opts.title) args.title = String(opts.title);
        if (opts.avatar) args.avatar = String(opts.avatar);
        if (opts.filter) args.filter = String(opts.filter);
        return native.openNativeMessages(args);
      },
      nativeToolsAvailable: function () { return native.nativeToolsAvailable(); },
      openNativeTools: function (opts) {
        opts = opts || {};
        var args = {};
        if (opts.tree) args.tree = String(opts.tree);
        if (opts.category) args.category = String(opts.category);
        if (opts.start) args.start = String(opts.start);
        return native.openNativeTools(args);
      },
      nativeStatusAvailable: function () { return native.nativeStatusAvailable(); },
      openNativeStatus: function (opts) {
        opts = opts || {};
        var args = { section: opts.section || 'feed' };
        if (opts.userId) args.userId = Number(opts.userId);
        if (opts.statusId) args.statusId = String(opts.statusId);
        return native.openNativeStatus(args);
      },
      nativeGamesAvailable: function () { return native.nativeGamesAvailable(); },
      openNativeGame: function (opts) {
        opts = opts || {};
        var args = { game: String(opts.game || 'water'), level: Math.max(1, Number(opts.level) || 1) };
        if (opts.room) args.room = String(opts.room);
        if (opts.subject) args.subject = String(opts.subject);
        // Hand over the theme saved in the app so the native game screens follow it (not the phone's dark mode).
        var savedTheme = opts.theme || (function () {
          try { return document.documentElement.getAttribute('data-theme'); } catch (_) { return null; }
        })();
        if (savedTheme === 'dark' || savedTheme === 'light') args.theme = savedTheme;
        if (opts.serverSeen !== undefined && opts.serverSeen !== null) args.serverSeen = String(opts.serverSeen);
        ['coins', 'games', 'best'].forEach(function (k) {
          if (typeof opts[k] === 'number' && isFinite(opts[k])) args[k] = Math.floor(opts[k]);
        });
        return native.openNativeGame(args);
      },
      openNativeArcade: function (opts) {
        // The arcade hub (all native games + daily challenge + Play Together). Same wallet handover as openNativeGame.
        opts = opts || {};
        opts.game = 'arcade';
        return window.NecpraNative.openNativeGame(opts);
      },
      nativeGameState: function () { return native.nativeGameState(); },
      nativeGameAck: function () { return native.nativeGameAck(); },
      nativeFriendsAvailable: function () { return native.nativeFriendsAvailable(); },
      openNativeFriends: function (section) { return native.openNativeFriends({section: section || 'friends'}); },
      nativeAuthAvailable: function () { return native.nativeAuthAvailable(); },
      openNativeAuth: function (opts) {
        opts = opts || {};
        var args = {};
        if (opts.start) args.start = String(opts.start);
        if (opts.reason) args.reason = String(opts.reason);
        return native.openNativeAuth(args);
      }
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Native Profile / Settings routing (Android APK only - this file's body never runs in a browser
  // or the PWA, so those keep using the existing web Profile/Settings untouched).
  //
  //   Step 4 (testing):   use the native screen by default; set localStorage to 0 on a test device to roll back with
  //                       localStorage.setItem('necpra_native_profile', '1')   (DevTools console)
  //   Step 5 (switch):    default is now native; the APK opens the native screen;
  //                       localStorage 'necpra_native_profile' = '0' stays available as a kill switch.
  //
  // An older APK that does not contain the native screen rejects nativeProfileAvailable(), and the
  // web Profile/Settings is used instead, so deploying this file before the new APK is safe.
  // ---------------------------------------------------------------------------------------------
  var NATIVE_PROFILE_DEFAULT = true;
  var nativeProfileReady = null; // null = unknown, true/false after the first probe

  function nativeProfileFlag() {
    try {
      var v = localStorage.getItem('necpra_native_profile');
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (_) {}
    return NATIVE_PROFILE_DEFAULT;
  }

  async function probeNativeProfile() {
    if (nativeProfileReady !== null) return nativeProfileReady;
    try {
      var r = await window.NecpraNative.nativeProfileAvailable();
      nativeProfileReady = !!(r && r.available);
    } catch (_) {
      nativeProfileReady = false; // older APK without the screen
    }
    return nativeProfileReady;
  }

  var nativeProfileOpen = false;

  async function openNativeProfileScreen(section) {
    if (nativeProfileOpen) return true;
    nativeProfileOpen = true;
    try {
      var result = await window.NecpraNative.openNativeProfile(section);
      handleNativeProfileResult(result);
      return true;
    } catch (err) {
      console.warn('[native-profile] could not open native screen:', err && err.message ? err.message : err);
      return false;
    } finally {
      nativeProfileOpen = false;
    }
  }

  function handleNativeProfileResult(r) {
    if (!r) return;

    // Signed out (or the backend rejected the refresh token) inside the native screen. The native
    // side has already wiped the Keystore session; finish the web side with the app's own logout path.
    if (r.loggedOut || r.sessionExpired) {
      necpraForgetRoute();
      try {
        if (typeof _performFullLogoutRedirect === 'function') { _performFullLogoutRedirect('native_logout'); return; }
      } catch (_) {}
      try {
        if (window.AppRuntimeAuthority && typeof window.AppRuntimeAuthority.clearSession === 'function') {
          window.AppRuntimeAuthority.clearSession({ emit: false, reason: 'native_logout' });
        } else if (window.AuthStorage && typeof window.AuthStorage.clearAuth === 'function') {
          window.AuthStorage.clearAuth();
        }
      } catch (_) {}
      window.location.replace('index.html');
      return;
    }

    // "Lock now": the session is withheld from the WebView until the user passes the native unlock.
    if (r.locked && window.NecpraNative && window.NecpraNative.authUnlock) {
      window.NecpraNative.authUnlock('Unlock Necpra', 'Unlock your secure session').catch(function () {});
    }

    // Profile edited natively: refresh the shell header/modal without a reload. Display values only,
    // no credentials.
    if (r.profileChanged) {
      try {
        if (r.avatar) localStorage.setItem('user_avatar', r.avatar);
        if (r.bio != null) localStorage.setItem('user_bio', r.bio);
        if (r.displayName) localStorage.setItem('user_displayName', r.displayName);
      } catch (_) {}
      try {
        if (typeof currentUserProfile !== 'undefined' && currentUserProfile) {
          if (r.avatar) currentUserProfile.avatar = r.avatar;
          if (r.username) currentUserProfile.username = r.username;
          if (r.bio != null) currentUserProfile.bio = r.bio;
          if (typeof updateProfileUI === 'function') updateProfileUI();
        }
      } catch (_) {}
      try { window.dispatchEvent(new CustomEvent('necpra:native-profile-updated', { detail: r })); } catch (_) {}
    }
  }

  // chat.html's profile entry points are plain global functions: the Settings button/tab goes through
  // navigateToPage('settings') and "Edit Profile" calls openProfileEditPanel(). Wrap both so that, when
  // the native screen is enabled and present, they open it; otherwise the original web code runs.
  function installNativeProfileRouting() {
    if (!window.NecpraNative || !window.NecpraNative.openNativeProfile) return;
    if (window.__necpraProfileRoutingInstalled) return;
    if (typeof window.navigateToPage !== 'function' && typeof window.openProfileEditPanel !== 'function') return;
    window.__necpraProfileRoutingInstalled = true;

    var origNavigate = window.navigateToPage;
    if (typeof origNavigate === 'function') {
      window.navigateToPage = function (page) {
        var self = this, args = arguments;
        if (nativeProfileFlag() && /^settings?$/.test(String(page || ''))) {
          probeNativeProfile().then(function (ok) {
            if (!ok) return origNavigate.apply(self, args);
            return openNativeProfileScreen('home').then(function (opened) {
              if (!opened) return origNavigate.apply(self, args);
            });
          });
          return;
        }
        return origNavigate.apply(this, args);
      };
    }

    var origEdit = window.openProfileEditPanel;
    if (typeof origEdit === 'function') {
      window.openProfileEditPanel = function () {
        var self = this, args = arguments;
        if (nativeProfileFlag()) {
          probeNativeProfile().then(function (ok) {
            if (!ok) return origEdit.apply(self, args);
            return openNativeProfileScreen('edit').then(function (opened) {
              if (!opened) return origEdit.apply(self, args);
            });
          });
          return;
        }
        return origEdit.apply(this, args);
      };
    }
  }

  installNativeProfileRouting();
  if (document.readyState !== 'complete') window.addEventListener('load', installNativeProfileRouting, { once: true });

  // ---------------------------------------------------------------------------------------------
  // Native Friends routing (Android APK only - this file's body never runs in a browser or the PWA,
  // so those keep using the existing web Friends module untouched).
  //
  //   Step 4 (testing):   use the native screen by default; set localStorage to 0 on a test device to roll back with
  //                       localStorage.setItem('necpra_native_friends', '1')   (DevTools console)
  //   Step 6 (switch):    set NATIVE_FRIENDS_DEFAULT = true. The APK now opens the native screen;
  //                       localStorage 'necpra_native_friends' = '0' stays available as a kill switch.
  //
  // An older APK without the native screen rejects nativeFriendsAvailable() and the web Friends
  // module is used instead, so deploying this file before the new APK is safe.
  // ---------------------------------------------------------------------------------------------
  var NATIVE_FRIENDS_DEFAULT = true;
  var nativeFriendsReady = null;
  var nativeFriendsOpen = false;

  function nativeFriendsFlag() {
    try {
      var v = localStorage.getItem('necpra_native_friends');
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (_) {}
    return NATIVE_FRIENDS_DEFAULT;
  }

  async function probeNativeFriends() {
    if (nativeFriendsReady !== null) return nativeFriendsReady;
    try {
      var r = await window.NecpraNative.nativeFriendsAvailable();
      nativeFriendsReady = !!(r && r.available);
    } catch (_) {
      nativeFriendsReady = false; // older APK without the screen
    }
    return nativeFriendsReady;
  }

  function handleNativeFriendsResult(r) {
    if (!r) return;
    if (r.sessionExpired) { handleNativeProfileResult({ sessionExpired: true }); return; }

    // Pending-requests badge in the shell header.
    try {
      var badge = document.getElementById('friendsRequestsBadge');
      if (badge && r.requestCount != null) {
        var n = Number(r.requestCount) || 0;
        badge.textContent = String(n);
        badge.style.display = n > 0 ? '' : 'none';
      }
    } catch (_) {}

    // Keep the web shell's copy of the friends list (used by messages/status/groups) in step with
    // what was changed natively. Display fields only, no credentials.
    if (r.friendsChanged && r.friendsJson) {
      try {
        var list = JSON.parse(r.friendsJson);
        if (Array.isArray(list)) {
          try { localStorage.setItem('knecta_friends_cache', JSON.stringify(list)); } catch (_) {}
          try { if (window.KynectaStore && window.KynectaStore.set) window.KynectaStore.set('friends.list', list); } catch (_) {}
          ['sendFriendsToMessagesIframe', 'sendFriendsToStatusIframe', 'sendFriendsToGroupIframe', 'sendFriendsToToolsIframe']
            .forEach(function (fn) { try { if (typeof window[fn] === 'function') window[fn](list); } catch (_) {} });
        }
      } catch (_) {}
    }

    // "Message" tapped on a friend: open the native chat when it is enabled and ready, otherwise hand over
    // to the shell's existing open-chat path (unchanged web behaviour).
    if (r.chatUserId) {
      var openWebChat = function () {
        try {
          window.postMessage({
            type: 'SWITCH_MODULE',
            module: 'messages',
            payload: {
              userId: Number(r.chatUserId),
              userName: r.chatUserName || 'User',
              avatar: r.chatAvatar || null,
              findExisting: true,
              timestamp: Date.now(),
              source: 'native-friends'
            },
            source: 'native-friends'
          }, window.location.origin);
        } catch (_) {}
      };
      if (typeof openNativeMessagesScreen === 'function') {
        openNativeMessagesScreen({ peerId: r.chatUserId, title: r.chatUserName, avatar: r.chatAvatar }).then(function (opened) {
          if (!opened) openWebChat();
        }, openWebChat);
      } else openWebChat();
    }
  }

  async function openNativeFriendsScreen(section) {
    if (nativeFriendsOpen) return true;
    nativeFriendsOpen = true;
    try {
      var result = await window.NecpraNative.openNativeFriends(section);
      handleNativeFriendsResult(result);
      return true;
    } catch (err) {
      console.warn('[native-friends] could not open native screen:', err && err.message ? err.message : err);
      return false;
    } finally {
      nativeFriendsOpen = false;
    }
  }

  // The bottom-nav Friends button, the "+" menu entry and the Add-Friend button all go through the
  // global navigateToPage('friends'). When the native screen is enabled and present it opens instead;
  // otherwise (older APK, flag off, native failure) the original web Friends runs.
  function installNativeFriendsRouting() {
    if (!window.NecpraNative || !window.NecpraNative.openNativeFriends) return;
    if (window.__necpraFriendsRoutingInstalled) return;
    if (typeof window.navigateToPage !== 'function') return;
    window.__necpraFriendsRoutingInstalled = true;

    var origNavigate = window.navigateToPage;
    window.navigateToPage = function (page) {
      var self = this, args = arguments;
      if (nativeFriendsFlag() && /^friends?$/.test(String(page || ''))) {
        probeNativeFriends().then(function (ok) {
          if (!ok) return origNavigate.apply(self, args);
          return openNativeFriendsScreen('friends').then(function (opened) {
            if (!opened) return origNavigate.apply(self, args);
          });
        });
        return;
      }
      return origNavigate.apply(this, args);
    };
  }

  installNativeFriendsRouting();
  if (document.readyState !== 'complete') window.addEventListener('load', installNativeFriendsRouting, { once: true });

  // ---------------------------------------------------------------------------------------------
  // Native Messages routing (Android APK only). ON by default now that native owns direct messages;
  // kill switch for a test device:  localStorage.setItem('necpra_native_messages', '0')   (back on: '1').
  // NOTE: turning it off hands DMs back to the WebView, whose ratchet state is NOT the native one, so do it
  // only on a device you are willing to re-sync (sign out / in). The native screens are only used when the
  // native E2E identity is provisioned for the signed-in account; in every other case (older APK, flag off,
  // no identity backup, native failure) the existing web Messages module runs exactly as before.
  // ---------------------------------------------------------------------------------------------
  var NATIVE_MESSAGES_DEFAULT = true;
  var nativeMessagesOpen = false;

  function nativeMessagesFlag() {
    try {
      var v = localStorage.getItem('necpra_native_messages');
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (_) {}
    return NATIVE_MESSAGES_DEFAULT;
  }

  function nativeUserIdHint() {
    try { var a = JSON.parse(localStorage.getItem('kynecta_auth') || 'null'); var id = a && ((a.user && a.user.id) || a.userId); if (id != null) return String(id); } catch (_) {}
    try { var n = JSON.parse(localStorage.getItem('necpa_user') || 'null'); if (n && n.id != null) return String(n.id); } catch (_) {}
    try { var id2 = localStorage.getItem('currentUserId') || localStorage.getItem('userId'); if (id2) return String(id2); } catch (_) {}
    return null;
  }

  // True only when the native screens exist AND hold this account's identity key.
  async function nativeMessagesUsable() {
    if (!window.NecpraNative || !window.NecpraNative.nativeMessagesAvailable || !window.NecpraNative.e2eStatus) return false;
    try {
      var a = await window.NecpraNative.nativeMessagesAvailable();
      if (!a || !a.available) return false;
      var st = await window.NecpraNative.e2eStatus();
      if (!st || !st.provisioned) return false;
      var uid = nativeUserIdHint();
      return !uid || String(st.userId) === uid;
    } catch (_) { return false; } // older APK without the screens
  }

  // Resolves true when a native screen was shown (and has been closed again), false when the caller should fall back to web.
  async function openNativeMessagesScreen(opts) {
    if (!nativeMessagesFlag() || nativeMessagesOpen) return false;
    if (!(await nativeMessagesUsable())) return false;
    nativeMessagesOpen = true;
    try {
      var result = await window.NecpraNative.openNativeMessages(opts || {});
      if (result && (result.sessionExpired)) handleNativeProfileResult({ sessionExpired: true });
      if (result && result.groupId) {
        try { window.dispatchEvent(new CustomEvent('kyn:openGroup', { detail: { groupId: String(result.groupId) } })); } catch (_) {}
      }
      if (result && result.openWebGroups) {            // "Manage" on the native Groups tab: create / members / settings are web for now
        try { window.__necpraAllowWebGroups = true; if (typeof window.navigateToPage === 'function') window.navigateToPage('group'); } catch (_) {}
        setTimeout(function () { window.__necpraAllowWebGroups = false; }, 1500);
      }
      return true;
    } catch (err) {
      console.warn('[native-messages] could not open native screen:', err && err.message ? err.message : err);
      return false;
    } finally {
      nativeMessagesOpen = false;
    }
  }

  // The bottom-nav "Messages" button goes through navigateToPage('messages'). Only a deliberate switch FROM another
  // page opens the native list (the app's own start-up navigation, history-back and the web home stay untouched).
  function installNativeMessagesRouting() {
    if (!window.NecpraNative || !window.NecpraNative.openNativeMessages) return;
    if (window.__necpraMessagesRoutingInstalled) return;
    if (typeof window.navigateToPage !== 'function') return;
    window.__necpraMessagesRoutingInstalled = true;

    var origNavigate = window.navigateToPage;
    window.navigateToPage = function (page, options) {
      var self = this, args = arguments;
      var deliberate = /^messages?$/.test(String(page || '')) && window.__currentPage && !/^messages?$/.test(String(window.__currentPage))
        && !(options && options.fromHistory) && nativeMessagesFlag();
      if (deliberate) {
        openNativeMessagesScreen({}).then(function (opened) {
          if (!opened) return origNavigate.apply(self, args);
        });
        return;
      }
      return origNavigate.apply(this, args);
    };
  }

  installNativeMessagesRouting();
  if (document.readyState !== 'complete') window.addEventListener('load', installNativeMessagesRouting, { once: true });

  // The bottom-nav Groups button goes through navigateToPage('group'|'groups'). While native owns groups it opens the native
  // Groups list instead; "Manage" there (and any native failure) falls back to the web group module, which stays fully intact.
  function installNativeGroupsRouting() {
    if (!window.NecpraNative || !window.NecpraNative.openNativeMessages) return;
    if (window.__necpraGroupsRoutingInstalled) return;
    if (typeof window.navigateToPage !== 'function') return;
    window.__necpraGroupsRoutingInstalled = true;
    var origNavigate = window.navigateToPage;
    window.navigateToPage = function (page, options) {
      var self = this, args = arguments;
      var deliberate = /^groups?$/.test(String(page || '')) && window.__currentPage && !/^groups?$/.test(String(window.__currentPage))
        && !(options && options.fromHistory) && !window.__necpraAllowWebGroups
        && window.__necpraNativeOwnsGroups && window.__necpraNativeOwnsGroups();
      if (deliberate) {
        openNativeMessagesScreen({ filter: 'group' }).then(function (opened) {
          if (!opened) return origNavigate.apply(self, args);
        });
        return;
      }
      return origNavigate.apply(this, args);
    };
  }

  installNativeGroupsRouting();
  if (document.readyState !== 'complete') window.addEventListener('load', installNativeGroupsRouting, { once: true });

  // ---------------------------------------------------------------------------------------------
  // Native Status routing (Android APK only). Same shape as Messages: ON by default, kill switch for a test device:
  //   localStorage.setItem('necpra_native_status', '0')   (back on: '1')
  // Reactions/replies send an encrypted private copy to the creator, which only the native layer may do once native
  // owns DMs - so the native Status screen is used exactly when the native Messages identity is usable
  // (nativeMessagesUsable). In every other case (older APK, flag off, identity not provisioned, native failure) the
  // existing web Status module runs unchanged. Vibes stays in the web module: the native screen's "Vibes" button
  // closes it and opens the web Status page straight into Vibes.
  // ---------------------------------------------------------------------------------------------
  var NATIVE_STATUS_DEFAULT = true;
  var nativeStatusOpen = false;

  function nativeStatusFlag() {
    try {
      var v = localStorage.getItem('necpra_native_status');
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (_) {}
    return NATIVE_STATUS_DEFAULT;
  }

  async function nativeStatusUsable() {
    if (!window.NecpraNative || !window.NecpraNative.nativeStatusAvailable) return false;
    try {
      var a = await window.NecpraNative.nativeStatusAvailable();
      if (!a || !a.available) return false;
    } catch (_) { return false; }            // older APK without the screen
    return nativeMessagesUsable();
  }

  // Resolves { opened, openVibes }. opened=false means the caller should run the web Status instead.
  async function openNativeStatusScreen(opts) {
    if (!nativeStatusFlag() || nativeStatusOpen) return { opened: false };
    if (!(await nativeStatusUsable())) return { opened: false };
    nativeStatusOpen = true;
    try {
      var result = await window.NecpraNative.openNativeStatus(opts || {});
      if (result && result.sessionExpired) handleNativeProfileResult({ sessionExpired: true });
      if (result && result.statusChanged) {
        try { window.dispatchEvent(new CustomEvent('necpra:native-status-updated', { detail: result })); } catch (_) {}
      }
      return { opened: true, openVibes: !!(result && result.openVibes) };
    } catch (err) {
      console.warn('[native-status] could not open native screen:', err && err.message ? err.message : err);
      return { opened: false };
    } finally {
      nativeStatusOpen = false;
    }
  }

  // Asks the (just opened) web Status iframe to switch to Vibes; status.html ignores it if Vibes is already open.
  function openWebVibesSoon() {
    [500, 1400, 2800, 5000].forEach(function (ms) {
      setTimeout(function () {
        try {
          var f = document.getElementById('statusIframe');
          if (f && f.contentWindow) f.contentWindow.postMessage({ type: 'NECPRA_OPEN_VIBES' }, '*');
        } catch (_) {}
      }, ms);
    });
  }

  function installNativeStatusRouting() {
    if (!window.NecpraNative || !window.NecpraNative.openNativeStatus) return;
    if (window.__necpraStatusRoutingInstalled) return;
    if (typeof window.navigateToPage !== 'function') return;
    window.__necpraStatusRoutingInstalled = true;

    var origNavigate = window.navigateToPage;
    window.navigateToPage = function (page, options) {
      var self = this, args = arguments;
      var deliberate = /^status$/.test(String(page || '')) && !(options && options.fromHistory) && nativeStatusFlag();
      if (deliberate) {
        openNativeStatusScreen({}).then(function (r) {
          if (!r.opened) return origNavigate.apply(self, args);
          if (r.openVibes) { origNavigate.apply(self, args); openWebVibesSoon(); }
        });
        return;
      }
      return origNavigate.apply(this, args);
    };
  }

  // Notification taps: open the native Status screen on one exact status. Resolves true if native handled it,
  // false if the caller must fall back to the web Status module.
  window.__necpraOpenNativeStatus = async function (statusId, userId) {
    try {
      var r = await openNativeStatusScreen({ statusId: statusId, userId: userId });
      if (r && r.opened && r.openVibes) { try { window.navigateToPage('status', { fromHistory: true }); openWebVibesSoon(); } catch (_) {} }
      return !!(r && r.opened);
    } catch (_) { return false; }
  };

  installNativeStatusRouting();
  if (document.readyState !== 'complete') window.addEventListener('load', installNativeStatusRouting, { once: true });

  // ---------------------------------------------------------------------------------------------
  // Native Arcade hub (Android APK only). The Games tab opens the native hub (every native game, the daily
  // challenge, Play Together) the same way Status opens its native screen. The web arcade (game.html ->
  // game-v3.html) stays as the fallback: older APK, hub not in nativeGamesAvailable().games, localStorage
  // 'necpra_native_games' = '0' (kill switch), or a live web room match already on screen.
  // ---------------------------------------------------------------------------------------------
  var nativeArcadeOpen = false;

  function nativeArcadeFlag() {
    try { return localStorage.getItem('necpra_native_games') !== '0'; } catch (_) { return true; }
  }

  // game.html wraps game-v3.html in a nested iframe; both are same-origin, so its globals are reachable.
  function arcadeWebWindow() {
    try {
      var outer = document.getElementById('gamesIframe');
      var inner = outer && outer.contentWindow && outer.contentWindow.document.getElementById('games');
      return inner && inner.contentWindow ? inner.contentWindow : null;
    } catch (_) { return null; }
  }

  // FIX (GAMES SLOW / EMPTY ON EVERY RETURN): every tap on Games awaited a fresh native bridge round trip
  // (nativeGamesAvailable) BEFORE launching the hub, and nothing was on screen meanwhile. Availability cannot change while
  // the app runs, so a positive answer is remembered and the probe is started at startup (see installNativeArcadeRouting).
  var arcadeUsableCache = null;
  async function nativeArcadeUsable() {
    if (arcadeUsableCache === true) return true;
    if (!window.NecpraNative || !window.NecpraNative.openNativeArcade || !window.NecpraNative.nativeGamesAvailable) return false;
    try {
      var a = await window.NecpraNative.nativeGamesAvailable();
      var ok = !!(a && a.available && a.games && a.games.indexOf('arcade') >= 0);
      if (ok) arcadeUsableCache = true;
      return ok;
    } catch (_) { return false; }            // older APK without the arcade
  }

  // Resolves { opened }. opened=false means the caller should run the web arcade instead.
  async function openNativeArcadeScreen() {
    if (!nativeArcadeFlag() || nativeArcadeOpen) return { opened: false };
    var web = arcadeWebWindow();
    if (web && web.__gameRoomMatch) return { opened: false };      // never pull a player out of a live web match
    if (!(await nativeArcadeUsable())) return { opened: false };
    nativeArcadeOpen = true;
    try {
      // One wallet: hand over the web balance if the web arcade has ever saved one (absent = native keeps its own).
      var args = { game: 'arcade' };
      try {
        var w = JSON.parse(localStorage.getItem('moodArcadeV3') || 'null');
        if (w && typeof w.coins === 'number') {
          args.coins = w.coins;
          if (typeof w.games === 'number') args.games = w.games;
          if (typeof w.best === 'number') args.best = w.best;
        }
        var seen = localStorage.getItem('necpra.coins.serverSeen');
        if (seen !== null) args.serverSeen = seen;
      } catch (_) {}
      var result = await window.NecpraNative.openNativeArcade(args);
      // Hand coins/levels earned natively to the web arcade if it is loaded; otherwise game-v3.html collects them
      // itself (nativeGameState) the next time it starts or becomes visible.
      try {
        var w2 = arcadeWebWindow();
        if (w2 && typeof w2.__ngAdopt === 'function') w2.__ngAdopt(result);
      } catch (_) {}
      return { opened: true };
    } catch (err) {
      console.warn('[native-arcade] could not open native hub:', err && err.message ? err.message : err);
      return { opened: false };
    } finally {
      nativeArcadeOpen = false;
    }
  }

  function installNativeArcadeRouting() {
    if (!window.NecpraNative || !window.NecpraNative.openNativeArcade) return;
    if (window.__necpraArcadeRoutingInstalled) return;
    if (typeof window.navigateToPage !== 'function') return;
    window.__necpraArcadeRoutingInstalled = true;
    try { nativeArcadeUsable(); } catch (_) {}   // warm the availability answer so the first tap is instant too

    var origNavigate = window.navigateToPage;
    window.navigateToPage = function (page, options) {
      var self = this, args = arguments;
      var deliberate = /^(games?)$/.test(String(page || '')) && !(options && options.fromHistory) && nativeArcadeFlag();
      if (deliberate) {
        // FIX (GAMES SCREEN EMPTY IN THE INSTALLED APP): the web layer used to navigate ONLY when the native hub failed to open, so
        // while the (async) native probe/launch ran - and again when the user came back from the hub - the shell was left on a
        // blank/previous panel. The Games tab is now ALWAYS shown first (instant, from the warm frame), and the native hub is laid
        // over it. Returning from the hub therefore lands on the arcade home, never on an empty screen.
        var navResult = origNavigate.apply(self, args);
        openNativeArcadeScreen().catch(function () {});
        return navResult;
      }
      return origNavigate.apply(this, args);
    };
  }

  installNativeArcadeRouting();
  if (document.readyState !== 'complete') window.addEventListener('load', installNativeArcadeRouting, { once: true });

  // ---------------------------------------------------------------------------------------------
  // Who owns direct-message crypto: the SAME decision is mirrored natively (NecpraDmOwner) and in
  // localStorage['necpra_native_dm_owner'], which js/message-e2e-core.js reads synchronously to refuse to
  // encrypt/decrypt a DM in the WebView. The WebView and native keep separate ratchet states, and a
  // ratchet key is single-use, so exactly one side may ever advance a chat.
  // ---------------------------------------------------------------------------------------------
  window.__necpraNativeOwnsDMs = function () {
    try { return localStorage.getItem('necpra_native_dm_owner') === '1'; } catch (_) { return false; }
  };

  // Groups follow the same rule with their own switch (kill switch: localStorage 'necpra_native_groups' = '0').
  // Native owns groups only when it owns DMs (same identity key, same usability check). The WebView refuses to SEND in a
  // group while this is on (js/groupMessaging.client.js), because a second sender key would orphan the first one.
  var NATIVE_GROUPS_DEFAULT = true;
  function nativeGroupsFlag() {
    try {
      var v = localStorage.getItem('necpra_native_groups');
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (_) {}
    return NATIVE_GROUPS_DEFAULT;
  }
  window.__necpraNativeOwnsGroups = function () {
    try { return localStorage.getItem('necpra_native_group_owner') === '1'; } catch (_) { return false; }
  };

  async function syncDmOwner() {
    if (!window.NecpraNative || !window.NecpraNative.setDmOwner) return false;
    var on = false;
    try { on = nativeMessagesFlag() && (await nativeMessagesUsable()); } catch (_) { on = false; }
    try { localStorage.setItem('necpra_native_dm_owner', on ? '1' : '0'); } catch (_) {}
    try { await window.NecpraNative.setDmOwner(on); } catch (_) {}
    // older APK without setGroupOwner: leave the WebView in charge of groups
    var g = on && nativeGroupsFlag() && !!window.NecpraNative.setGroupOwner;
    if (g) { try { await window.NecpraNative.setGroupOwner(true); } catch (_) { g = false; } }
    else if (window.NecpraNative.setGroupOwner) { try { await window.NecpraNative.setGroupOwner(false); } catch (_) {} }
    try { localStorage.setItem('necpra_native_group_owner', g ? '1' : '0'); } catch (_) {}
    return on;
  }
  window.__necpraSyncDmOwner = syncDmOwner;

  // ---------------------------------------------------------------------------------------------
  // Native Categories / marketplace browse (Tools module). Kill switch:
  //   localStorage.setItem('necpra_native_tools', '0')
  // Resolves { opened:true, openProductId? } when the native screen was shown and closed, or
  // { opened:false } when the caller should keep using the web Categories page (older APK, flag off).
  // Chat taps inside the screen open the native Messages screen (web chat as fallback).
  // ---------------------------------------------------------------------------------------------
  var nativeToolsOpen = false;
  var nativeToolsReady = null;

  function nativeToolsFlag() {
    try { return localStorage.getItem('necpra_native_tools') !== '0'; } catch (_) { return true; }
  }

  async function probeNativeTools() {
    if (nativeToolsReady !== null) return nativeToolsReady;
    try {
      var r = await window.NecpraNative.nativeToolsAvailable();
      nativeToolsReady = !!(r && r.available);
    } catch (_) { nativeToolsReady = false; }
    return nativeToolsReady;
  }

  window.__necpraOpenNativeTools = async function (treeJson, category, start) {
    if (!window.NecpraNative || !window.NecpraNative.openNativeTools) return { opened: false };
    if (!nativeToolsFlag() || nativeToolsOpen) return { opened: false };
    if (!(await probeNativeTools())) return { opened: false };
    nativeToolsOpen = true;
    try {
      var result = await window.NecpraNative.openNativeTools({ tree: treeJson, category: category, start: start });
      if (result && result.sessionExpired) { handleNativeProfileResult({ sessionExpired: true }); return { opened: true }; }
      if (result && result.chatUserId) {
        var openWebChat = function () {
          try {
            window.postMessage({
              type: 'SWITCH_MODULE', module: 'messages',
              payload: { userId: Number(result.chatUserId), userName: result.chatUserName || 'User', findExisting: true, timestamp: Date.now(), source: 'native-tools' },
              source: 'native-tools'
            }, window.location.origin);
          } catch (_) {}
        };
        var shown = false;
        try { shown = await openNativeMessagesScreen({ peerId: result.chatUserId, title: result.chatUserName }); } catch (_) {}
        if (!shown) openWebChat();
      }
      return {
        opened: true,
        openProductId: result && result.openProductId ? String(result.openProductId) : '',
        cartChanged: !!(result && result.cartChanged),
        checkout: !!(result && result.checkout),
        openWeb: result && result.openWeb ? String(result.openWeb) : ''
      };
    } catch (err) {
      console.warn('[native-tools] could not open native screen:', err && err.message ? err.message : err);
      return { opened: false };
    } finally {
      nativeToolsOpen = false;
    }
  };

  // Opens the native 1:1 chat with a user id (Tools → Chat with Admin / Chat with Seller).
  // Resolves true when the native screen was shown, false when the caller should use the web shell.
  window.__necpraOpenNativeChatWithPeer = function (peerId, title, avatar) {
    var id = Number(peerId);
    if (!id || !isFinite(id)) return Promise.resolve(false);
    return openNativeMessagesScreen({ peerId: id, title: title || 'Chat', avatar: avatar || '' });
  };

  // Opens the native chat for a chat id (notification tap, deep link, push relay). Resolves true when shown.
  window.__necpraOpenNativeChat = function (chatId) {
    var id = Number(chatId);
    if (!id || !isFinite(id)) return Promise.resolve(false);
    return openNativeMessagesScreen({ chatId: id });
  };

  (function dmOwnerLoop() {
    var tries = 0;
    function tick() { syncDmOwner(); }
    setTimeout(tick, 1500);
    var timer = setInterval(function () { if (++tries > 60) return clearInterval(timer); tick(); }, 5000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  })();

  // Android deliberately never writes kynecta_auth to WebView storage (tokens live in the native
  // store), so the offline caches / local message DBs could not tell whose data they hold and cached
  // nothing. Publish a NON-SECRET account-id hint (no tokens) that they all read.
  function writeAccountHint(user) {
    try {
      var id = user && (user.id != null ? user.id : (user.userId != null ? user.userId : (user.uid != null ? user.uid : user._id)));
      if (id == null || id === '') return;
      id = String(id);
      var slim = { id: id };
      ['username', 'displayName', 'name', 'avatar'].forEach(function (k) { if (user[k] != null) slim[k] = user[k]; });
      localStorage.setItem('necpa_user', JSON.stringify(slim));
      localStorage.setItem('userId', id);
      localStorage.setItem('currentUserId', id);
    } catch (_) {}
  }

  async function publishNativeAuthSession() {
    if (!window.NecpraNative?.authGetSession) return null;
    try {
      var session = await window.NecpraNative.authGetSession();
      if (!session?.hasSession) return null;

      if (session.locked) {
        try {
          await window.NecpraNative.authUnlock('Unlock Necpra', 'Unlock your secure session');
          session = await window.NecpraNative.authGetSession();
        } catch (_) {
          window.dispatchEvent(new CustomEvent('necpra:native-auth-locked', {detail:{reason:'biometric-required'}}));
          return null;
        }
      }

      var accessToken = session?.accessToken;
      if (!accessToken) {
        try {
          var refreshed = await window.NecpraNative.authRefresh();
          accessToken = refreshed?.accessToken || null;
          session = await window.NecpraNative.authGetSession();
        } catch (_) {}
      }

      if (!accessToken) return null;

      var user = null;
      try { user = session.userJson ? JSON.parse(session.userJson) : null; } catch (_) {}
      writeAccountHint(user);
      window.__NECPRA_NATIVE_AUTH_SNAPSHOT__ = {
        accessToken: accessToken,
        refreshToken: session?.refreshToken || null,
        user: user,
        expiresAt: Number(session?.expiresAt || 0),
        native: true
      };
      window.dispatchEvent(new CustomEvent('necpra:native-auth-ready', {
        detail: window.__NECPRA_NATIVE_AUTH_SNAPSHOT__
      }));
      return window.__NECPRA_NATIVE_AUTH_SNAPSHOT__;
    } catch (_) {
      return null;
    }
  }

  async function consumeNativeSnapshot() {
    if (!window.NecpraNative?.getBackgroundSnapshot) return;
    try {
      var result = await window.NecpraNative.getBackgroundSnapshot();
      var raw = result?.snapshot;
      if (!raw || !window.NecpraSocialOfflineCache?.put) return;
      var snapshot = JSON.parse(raw);
      var origin = window.__getApiOrigin ? window.__getApiOrigin() : (window.BACKEND_URL || 'https://nexorah-xnv6.onrender.com');
      origin = String(origin).replace(/\/api\/?$/, '').replace(/\/$/, '');
      var mapping = {
        chats: '/api/chats?limit=100',
        friends: '/api/friends?limit=100',
        groups: '/api/groups?limit=100',
        status: '/api/status?limit=100',
        settings: '/api/settings'
      };
      for (var key in mapping) {
        if (snapshot[key] !== undefined) {
          await window.NecpraSocialOfflineCache.put(origin + mapping[key], snapshot[key]);
        }
      }
      Object.keys(snapshot).forEach(function (key) {
        var match = key.match(/^messages_([A-Za-z0-9_-]+)$/);
        if (match) {
          window.NecpraSocialOfflineCache.put(origin + '/api/messages/' + match[1] + '?limit=100', snapshot[key]).catch(function(){});
        }
        var groupMatch = key.match(/^groupMessages_([A-Za-z0-9_-]+)$/);
        if (groupMatch) {
          window.NecpraSocialOfflineCache.put(origin + '/api/group-messages/' + groupMatch[1] + '/messages?limit=100', snapshot[key]).catch(function(){});
        }
      });
      window.dispatchEvent(new CustomEvent('necpra:native-snapshot-imported', {detail:{syncedAt:result?.syncedAt || 0}}));
    } catch (_) {}
  }

  // The snapshot is only readable once the native session is unlocked, and
  // unlocking may show a biometric prompt, so consume AFTER publish settles
  // (the old code raced the prompt and was rejected as "locked").
  publishNativeAuthSession().then(consumeNativeSnapshot, consumeNativeSnapshot);
  setTimeout(consumeNativeSnapshot, 3000);
  window.addEventListener('load', function () { setTimeout(consumeNativeSnapshot, 500); }, { once: true });

  var lastNativeSyncSignal=0;
  async function consumeNativeBackgroundSync(){
    if(!window.NecpraNative?.backgroundStatus)return;
    try{var s=await window.NecpraNative.backgroundStatus();var at=Number(s?.syncRequestedAt||0);if(!s?.syncRequested||at<=lastNativeSyncSignal)return;lastNativeSyncSignal=at;
      if(window.KynectaSync?.syncAll){await window.KynectaSync.syncAll();await window.NecpraNative.clearBackgroundSyncRequest?.();window.dispatchEvent(new CustomEvent('necpra:native-background-sync-complete',{detail:{requestedAt:at}}));}}
    catch(_){}
  }
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(consumeNativeBackgroundSync,500);});
  window.addEventListener('focus',()=>setTimeout(consumeNativeBackgroundSync,500));
  setTimeout(consumeNativeBackgroundSync,1500);

  // One-time hand-over of the E2E identity to the native layer (needed by the native Messages screen).
  // Native restores the SAME identity from the server backup using the session wrap secret the web layer already
  // holds; the secret is not stored natively. Retries quietly until the web layer has the secret + user id.
  (function e2eHandover() {
    var tries = 0, busy = false;
    function currentUserId() {
      try { var a = JSON.parse(localStorage.getItem('kynecta_auth') || 'null'); var id = a && ((a.user && a.user.id) || a.userId); if (id != null) return String(id); } catch (_) {}
      try { var u = JSON.parse(localStorage.getItem('user') || localStorage.getItem('currentUser') || 'null'); var id2 = u && (u.id || u.userId); if (id2 != null) return String(id2); } catch (_) {}
      return null;
    }
    async function attempt() {
      if (busy || !window.NecpraNative || !window.NecpraNative.e2eStatus) return;
      var uid = currentUserId(), secret = null, legacy = null;
      try { secret = sessionStorage.getItem('kyn_e2e_pw_session'); legacy = sessionStorage.getItem('kyn_e2e_pw_legacy_session'); } catch (_) {}
      if (!uid || !secret) return;
      busy = true;
      try {
        var st = await window.NecpraNative.e2eStatus();
        if (st && st.provisioned && String(st.userId) === uid) { tries = 99; return; }
        await window.NecpraNative.e2eProvision(uid, secret, legacy);
        tries = 99;
        if (window.__necpraSyncDmOwner) window.__necpraSyncDmOwner();
      } catch (e) {
        try { console.warn('[NativeE2E] hand-over not completed:', (e && e.message) || e); } catch (_) {}
      } finally { busy = false; }
    }
    var timer = setInterval(function () { if (++tries > 40) return clearInterval(timer); attempt(); }, 4000);
    setTimeout(attempt, 2500);
    // Event-driven triggers so a brand-new or slow-starting account does not depend on the 4s polling window:
    // the web layer announces when it has the identity ready (it creates + backs it up on first load), a login
    // just completed, or the app came back to the foreground. attempt() is a no-op once provisioned.
    function kick() { if (tries >= 99) return; setTimeout(attempt, 300); }
    try { document.addEventListener('kyn:e2eUnlocked', kick); } catch (_) {}
    try { window.addEventListener('auth-login-success', kick); } catch (_) {}
    try { document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') kick(); }); } catch (_) {}
  })();

  // Android forwards verified Necpra links here. Web navigation remains the
  // single owner of the actual screen/UI, so browser and APK stay aligned.
  window.addEventListener('necpra:native-deeplink', function (event) {
    var url = event && event.detail && event.detail.url;
    if (!url) return;

    try {
      var u = new URL(url, window.location.origin);
      var path = u.protocol === 'necpra:' ? '/' + u.host + u.pathname : u.pathname;
      var parts = path.split('/').filter(Boolean);

      if (parts[0] === 'chat' && parts[1]) {
        window.dispatchEvent(new CustomEvent('kyn:openChat', {
          detail:{chatId:parts[1], scrollToMessageId:u.searchParams.get('messageId')}
        }));
      } else if (parts[0] === 'group' && parts[1]) {
        var gid = parts[1], gmid = u.searchParams.get('messageId');
        var openWebGroup = function () {
          window.dispatchEvent(new CustomEvent('kyn:openGroup', { detail:{groupId:gid, scrollToMessageId:gmid} }));
        };
        if (window.__necpraNativeOwnsGroups && window.__necpraNativeOwnsGroups() && window.__necpraOpenNativeChat) {
          window.__necpraOpenNativeChat(gid).then(function (opened) { if (!opened) openWebGroup(); }, openWebGroup);
        } else openWebGroup();
      } else if (parts[0] === 'status' && parts[1]) {
        var sid = parts[1];
        var openWebStatus = function () {
          window.dispatchEvent(new CustomEvent('kyn:openStatus', { detail:{statusId:sid} }));
        };
        // Native Status first (exact status); the web module is only the fallback.
        if (window.__necpraOpenNativeStatus) {
          window.__necpraOpenNativeStatus(sid).then(function (opened) { if (!opened) openWebStatus(); }, openWebStatus);
        } else openWebStatus();
      } else if (parts[0] === 'marketplace' && parts[1]) {
        window.dispatchEvent(new CustomEvent('kyn:openMarketplace', {
          detail:{itemId:parts[1]}
        }));
      }
    } catch (_) {}
  });

  // Cold-start links are parked natively (the WebView isn't loaded yet when the
  // intent arrives). Pull once our listener above is registered.
  (async function pullPendingDeepLink() {
    try {
      if (!window.NecpraNative || !Plugins.NecpraNative || !Plugins.NecpraNative.getPendingDeepLink) return;
      var r = await Plugins.NecpraNative.getPendingDeepLink();
      if (r && r.url) {
        setTimeout(function () {
          window.dispatchEvent(new CustomEvent('necpra:native-deeplink', { detail: { url: r.url } }));
        }, 600);
      }
    } catch (_) {}
  })();

  // ---------------------------------------------------------------------
  // Single refresher. The backend ROTATES refresh tokens and revokes every
  // session when an old one is replayed (outside a 60 s grace). Native
  // background sync rotates the token behind the WebView's back, and several
  // web modules still call /api/auth/refresh themselves with a copy that is now
  // stale. On Android, route every such call through the one native refresher.
  // Callers keep working: they get a normal refresh-shaped JSON response.
  // NOTE: only affects code that looks up window.fetch at call time.
  // ---------------------------------------------------------------------
  if (window.NecpraNative && window.NecpraNative.authRefresh && !window.__NECPRA_REFRESH_SHIM__) {
    window.__NECPRA_REFRESH_SHIM__ = true;
    var realFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        var path = new URL(url, window.location.href).pathname;
        if (method === 'POST' && /\/api\/auth\/refresh\/?$/.test(path)) {
          // After 15 min the native session locks and authRefresh rejects with "locked".
          // Unlock (biometric prompt) and retry once instead of failing with 503.
          var refreshOnce = function () {
            return window.NecpraNative.authRefresh().catch(function (err) {
              var msg = String((err && (err.message || err.errorMessage)) || err || '');
              if (!/locked/i.test(msg)) throw err;
              return window.NecpraNative.authUnlock('Unlock Necpra', 'Unlock your secure session').then(function () {
                return window.NecpraNative.authRefresh();
              });
            });
          };
          return refreshOnce().then(function (r) {
            // refreshToken is deliberately NOT echoed: the real one lives only in
            // the native store, and the web copy must never be used to refresh.
            return new Response(JSON.stringify({
              success: true,
              token: r.accessToken,
              accessToken: r.accessToken,
              expiresIn: r.expiresIn
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
          }, function (err) {
            var expired = err && (err.code === 'SESSION_EXPIRED');
            return new Response(JSON.stringify({
              success: false,
              message: expired ? 'Refresh token not found or expired' : 'Native session unavailable, retry',
              errorCode: expired ? 'NATIVE_SESSION_EXPIRED' : 'NATIVE_SESSION_UNAVAILABLE'
            }), { status: expired ? 401 : 503, headers: { 'Content-Type': 'application/json' } });
          });
        }
      } catch (_) {}
      return realFetch(input, init);
    };
  }

  var SplashScreen = Plugins.SplashScreen;
  var StatusBar = Plugins.StatusBar;

  if (StatusBar) {
    try {
      StatusBar.setBackgroundColor({ color: '#2563eb' }).catch(function () {});
      StatusBar.setStyle({ style: 'DARK' }).catch(function () {});
      StatusBar.setOverlaysWebView({ overlay: false }).catch(function () {});
    } catch (_) {}
  }

  var splashTries = 0;
  function hideSplash() {
    if (!SplashScreen) return;
    // ONE-SCREEN LAUNCH: while index.html is still deciding between "go to chat" and "show landing", keep the native splash up so
    // the user never sees the landing page flash or a second loading screen. Gives up after ~4s so it can never get stuck.
    try {
      if (document.documentElement.classList.contains('necpra-native-auth-pending') && splashTries++ < 80) { setTimeout(hideSplash, 150); return; }
    } catch (_) {}
    try { SplashScreen.hide({ fadeOutDuration: 150 }).catch(function () {}); } catch (_) {}
  }

  // ---------------------------------------------------------------------------------------------
  // Native Landing / Login / Sign up (Android APK only). The native screen only collects credentials and talks to
  // the same /api/auth endpoints; it never saves a session. On success the page finishes the login through the one
  // existing path, finalizeLoginSuccess() (web storage, E2E wrap secret, two-accounts-per-device cap, and
  // AppRuntimeAuthority -> authSetSession for the native store). If the APK has no native login, the flag is off or
  // anything fails, the original web landing/login stays exactly as it was.
  // ---------------------------------------------------------------------------------------------
  var NATIVE_AUTH_DEFAULT = true;
  var nativeAuthOpen = false, nativeAuthReady = null;

  function nativeAuthFlag() {
    try {
      var v = localStorage.getItem('necpra_native_auth');
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (_) {}
    return NATIVE_AUTH_DEFAULT;
  }

  async function probeNativeAuth() {
    if (nativeAuthReady !== null) return nativeAuthReady;
    try {
      var r = await window.NecpraNative.nativeAuthAvailable();
      nativeAuthReady = !!(r && r.available);
    } catch (_) {
      nativeAuthReady = false; // older APK without the screen
    }
    return nativeAuthReady;
  }

  function showWebLandingAgain() {
    try { if (typeof window.__necpraRevealLanding === 'function') window.__necpraRevealLanding(); else document.documentElement.classList.remove('necpra-native-auth-pending'); } catch (_) {}
  }

  function waitFor(test, ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        var ok = false;
        try { ok = !!test(); } catch (_) {}
        if (ok) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(false);
        setTimeout(tick, 100);
      })();
    });
  }

  async function finishNativeLogin(r) {
    var ready = await waitFor(function () { return typeof window.finalizeLoginSuccess === 'function' && window.CoreUtils; }, 5000);
    if (!ready) { showWebLandingAgain(); return; }
    var user = null;
    try { if (r.userJson) user = JSON.parse(r.userJson); } catch (_) {}
    var response = {
      token: r.token,
      refreshToken: r.refreshToken || null,
      user: user,
      expiresAt: r.expiresAt || null
    };
    try {
      window.finalizeLoginSuccess(response, r.password || '');
    } catch (err) {
      console.warn('[native-auth] could not finish login:', err && err.message ? err.message : err);
      showWebLandingAgain();
    }
  }

  function startWebGoogle() {
    showWebLandingAgain();
    try { var b = document.getElementById('landingLoginBtn'); if (b) b.click(); } catch (_) {}   // opens the login form
    var tries = 0;
    (function tick() {
      var g = document.querySelector('#googleSignInLoginContainer button');
      if (g) { g.click(); return; }                 // the existing native Google sign-in (js/google-auth.js)
      if (++tries < 40) setTimeout(tick, 150);
    })();
  }

  async function openNativeAuthScreen(opts) {
    if (!nativeAuthFlag() || nativeAuthOpen) return false;
    if (!(await probeNativeAuth())) return false;
    nativeAuthOpen = true;
    try {
      var r = await window.NecpraNative.openNativeAuth(opts || {});
      if (r && r.action === 'login' && r.token) { await finishNativeLogin(r); }
      else if (r && r.action === 'google') { startWebGoogle(); }
      else { showWebLandingAgain(); }               // closed: fall back to the web landing
      return true;
    } catch (err) {
      console.warn('[native-auth] could not open native screen:', err && err.message ? err.message : err);
      showWebLandingAgain();
      return false;
    } finally {
      nativeAuthOpen = false;
    }
  }

  function hasStoredWebToken() {
    try {
      return ['authToken', 'necpa_token', 'token', 'accessToken', 'USER_TOKEN'].some(function (k) { return !!localStorage.getItem(k); });
    } catch (_) { return false; }
  }

  // RETURNING-USER FAST PATH (installed app opened on the landing page): index.html's head script only skips the landing page when the
  // WebView still holds the 'ever authenticated' marker. If that marker was lost (storage cleared / WebView reset) while the native secure
  // session still exists, the landing page painted. Ask the native layer - it is the authority - and go straight into the app.
  function installNativeAuthLaunch() {
    if (!window.NecpraNative || !window.NecpraNative.authGetSession) return installNativeAuthLaunchMain();
    if (!document.getElementById('landingScreen')) return;
    if (/[?&](reason|logout|force)=/.test(window.location.search)) { necpraForgetRoute(); return installNativeAuthLaunchMain(); }   // explicit logout / expired session: show login
    if (window.__necpraNativeResumeChecked) return;
    window.__necpraNativeResumeChecked = true;
    try { document.documentElement.classList.add('necpra-native-auth-pending'); } catch (_) {}   // no flash of the landing page while we ask
    var fallback = function () { showWebLandingAgain(); installNativeAuthLaunchMain(); };
    // Secure-store restoration can stall briefly while Android/WebView resumes. Bound the wait, but do not
    // reveal the landing page on an arbitrary short timer while a valid session is still being restored.
    var authTimer = null;
    var sessionCheck = Promise.race([
      Promise.resolve().then(function () { return window.NecpraNative.authGetSession(); }),
      new Promise(function (_, reject) { authTimer = setTimeout(function () { reject(new Error('Native session restore timed out')); }, 8000); })
    ]);
    sessionCheck.then(function (s) {
      if (s && s.hasSession) {
        try { localStorage.setItem('kynecta_ever_authenticated', '1'); } catch (_) {}
        window.location.replace(necpraLastRoute());   // session is valid: straight back to the last screen, no landing/login
        return;
      }
      necpraForgetRoute();
      fallback();
    }, fallback).then(function () { if (authTimer) clearTimeout(authTimer); });
  }
  function installNativeAuthLaunchMain() {
    if (!window.NecpraNative || !window.NecpraNative.openNativeAuth) return;
    if (window.__necpraAuthLaunchInstalled) return;
    if (!document.getElementById('landingScreen')) return;            // only the landing/login page (index.html)
    if (!nativeAuthFlag()) return;
    window.__necpraAuthLaunchInstalled = true;

    var reason = null, leaving = false;
    try {
      var qs = new URLSearchParams(window.location.search);
      reason = qs.get('reason');
      leaving = qs.get('logout') === '1' || qs.get('force') === '1';
    } catch (_) {}
    // FIX (logged straight back in after logout): only ?reason= counted as "leaving", so after an explicit logout (?logout=1) any token still
    // in storage made this return and the page's own session check re-entered the app. A logout/force visit never auto-continues.
    if (leaving) {
      ['authToken', 'necpa_token', 'token', 'accessToken', 'USER_TOKEN', 'refreshToken', 'REFRESH_TOKEN', 'isLoggedIn', 'kynecta_ever_authenticated'].forEach(function (k) { try { localStorage.removeItem(k); } catch (_) {} });
    }
    // A stored token means the page's own session check will take the user straight into the app.
    if (!reason && !leaving && hasStoredWebToken()) return;
    try { document.documentElement.classList.add('necpra-native-auth-pending'); } catch (_) {}   // no flash of the web landing
    var opts = reason ? { start: 'login', reason: 'Your session expired. Please log in again.' } : {};
    openNativeAuthScreen(opts).then(function (opened) {
      if (!opened) showWebLandingAgain();
    });
  }

  installNativeAuthLaunch();
  if (document.readyState !== 'complete') window.addEventListener('load', installNativeAuthLaunch, { once: true });

  if (document.readyState === 'complete') {
    requestAnimationFrame(function () { requestAnimationFrame(hideSplash); });
  } else {
    window.addEventListener('load', function () {
      requestAnimationFrame(function () { requestAnimationFrame(hideSplash); });
    }, { once: true });
  }

  setTimeout(hideSplash, 12000);
})();
