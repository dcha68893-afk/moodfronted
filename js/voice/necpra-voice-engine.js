/*!
 * NECPRA Universal Voice Engine  (shared by every module; no module owns a microphone of its own)
 *
 * Stages kept separate:  capture -> transcript (this file)  |  understanding/actions (handlers, Phase 2+)
 * Providers are pluggable: Browser Web Speech API, Capacitor native plugin (APK). No secrets live here.
 * Audio is never stored. Only the text transcript is kept (sessionStorage) so a failed session can be recovered.
 */
(function (root) {
  'use strict';

  var SETTINGS_KEY = 'necpra_voice_settings_v1';
  var RECOVERY_KEY = 'necpra_voice_recovery_v1';
  var DEFAULTS = { lang: 'auto', speak: true, speakSensitive: false, readIncoming: false, instantSend: true, readHeadphonesOnly: true, rate: 1, voiceURI: '', pauseMs: 3500, handsFree: false, smart: true, logUnheard: false, replyLang: 'same', voiceType: 'auto' };
  var CORR_KEY = 'necpra_voice_corrections_v1';
  var FINISH_RE = /(?:^|[\s,.!?])(finish recording|stop recording|end recording|nimemaliza kurekodi|maliza kurekodi)[\s.!?]*$/i;
  var MAX_RESTARTS = 400, IDLE_MS_DICTATION = 60000, IDLE_MS_COMMAND = 15000, DUP_WINDOW_MS = 1500;

  var MSG = {
    'not-allowed': ['Microphone permission is blocked. Allow the microphone for NECPRA in your phone or browser settings, then try again.', 'Ruhusa ya kipaza sauti imezuiwa. Ruhusu kipaza sauti kwa NECPRA kwenye mipangilio, kisha jaribu tena.'],
    'service-not-allowed': ['Speech recognition is not allowed on this device or browser.', 'Utambuzi wa sauti hauruhusiwi kwenye kifaa au kivinjari hiki.'],
    'audio-capture': ['No microphone was found or it is being used by another app.', 'Kipaza sauti hakipatikani au kinatumiwa na programu nyingine.'],
    'network': ['The connection dropped. What I heard so far is kept. Check your network and try again.', 'Mtandao umekatika. Nilichosikia kimehifadhiwa. Angalia mtandao kisha jaribu tena.'],
    'offline': ['You are offline and this device needs internet for speech recognition. What I heard so far is kept.', 'Huna mtandao na kifaa hiki kinahitaji intaneti kutambua sauti. Nilichosikia kimehifadhiwa.'],
    'unsupported': ['Voice input is not supported here. You can type instead.', 'Sauti haitumiki hapa. Unaweza kuandika badala yake.'],
    'startup-timeout': ['Speech recognition did not become ready. Check microphone permission and your phone speech-recognition service, then try again. Offline voice input may require an installed on-device language pack.', 'Utambuzi wa sauti haukuanza. Angalia ruhusa ya kipaza sauti na huduma ya utambuzi wa sauti ya simu, kisha ujaribu tena. Sauti bila intaneti inaweza kuhitaji kifurushi cha lugha kilichosakinishwa.'],
    'unstable': ['The microphone keeps stopping. What I heard so far is kept.', 'Kipaza sauti kinaendelea kuzimika. Nilichosikia kimehifadhiwa.'],
    'offline-nopack': ['You are offline and this phone or browser has no offline speech recognition ready. Type your command below. For offline voice, download the offline language in your phone speech settings (Google voice typing), then try again.', 'Huna mtandao na simu au kivinjari hiki hakina utambuzi wa sauti bila intaneti. Andika amri hapa chini. Ili kutumia sauti bila mtandao, pakua lugha ya nje ya mtandao kwenye mipangilio ya sauti ya simu, kisha ujaribu tena.'],
    'busy': ['Voice is already listening.', 'Sauti tayari inasikiliza.'],
    'service': ['The phone speech service is failing, so your words are not reaching the app. Update or enable Google (Speech Recognition and Synthesis) on your phone, then try again, or type below.', 'Huduma ya sauti ya simu inashindwa, kwa hivyo maneno yako hayafiki kwenye programu. Sasisha au washa huduma ya sauti ya Google, kisha jaribu tena, au andika hapa chini.'],
    'no-sound': ['No speech reached the app. Check that the microphone is allowed for NECPRA and that no other app is using it, or type below.', 'Hakuna sauti iliyofika kwenye programu. Hakikisha NECPRA imeruhusiwa kutumia kipaza sauti na hakuna programu nyingine inayokitumia, au andika hapa chini.'],
    'no-words': ['I heard sound but got no words back from the speech service. Check your internet and the voice language, then try again.', 'Nimesikia sauti lakini huduma ya utambuzi haikurudisha maneno. Angalia mtandao na lugha ya sauti, kisha jaribu tena.'],
    'generic': ['Voice recognition failed. What I heard so far is kept.', 'Utambuzi wa sauti umeshindwa. Nilichosikia kimehifadhiwa.']
  };

  function store(kind) { try { return root[kind] || null; } catch (_) { return null; } }
  function readJSON(kind, key) { try { var s = store(kind); var v = s && s.getItem(key); return v ? JSON.parse(v) : null; } catch (_) { return null; } }
  function writeJSON(kind, key, v) { try { var s = store(kind); if (s) s.setItem(key, JSON.stringify(v)); } catch (_) {} }
  function removeKey(kind, key) { try { var s = store(kind); if (s) s.removeItem(key); } catch (_) {} }
  function now() { return Date.now(); }
  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function uid() { return 'v' + now().toString(36) + Math.random().toString(36).slice(2, 8); }


  /* ───────── replay guard ─────────
   * Android Chrome and the Android speech plugin re-deliver text: (a) an interim that starts with the words that were
   * just finalised, (b) cumulative finals ("hello", "hello how", "hello how are you"), (c) the same final twice.
   * Without this guard the transcript reads "hello hello". We only drop text that starts with words we JUST committed
   * (inside REPLAY_WINDOW_MS), so a person genuinely saying "hello" twice, seconds apart, is kept. */
  var REPLAY_WINDOW_MS = 1500;
  function tokens(t) { return clean(t).split(' ').filter(Boolean).map(function (w) { return { raw: w, n: w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '') }; }).filter(function (x) { return x.n; }); }
  // Returns the part of `text` that is genuinely new given the segments already committed (may be '').
  function stripReplay(segments, text, nowMs, windowMs) {
    var tk = tokens(text); if (!tk.length || !segments.length) return clean(text);
    windowMs = windowMs || REPLAY_WINDOW_MS;
    var burst = [], edge = nowMs;
    for (var i = segments.length - 1; i >= 0; i--) { if (edge - segments[i].at > windowMs) break; burst.unshift(segments[i]); edge = segments[i].at; }
    for (var k = burst.length; k >= 1; k--) {   // longest committed run first: handles cumulative finals
      var prev = tokens(burst.slice(burst.length - k).map(function (s) { return s.text; }).join(' '));
      if (!prev.length || tk.length < prev.length) continue;
      var same = true; for (var j = 0; j < prev.length; j++) if (prev[j].n !== tk[j].n) { same = false; break; }
      if (same) return tk.slice(prev.length).map(function (x) { return x.raw; }).join(' ');
    }
    return clean(text);
  }

  /* ───────── settings ───────── */
  var settings = Object.assign({}, DEFAULTS, readJSON('localStorage', SETTINGS_KEY) || {});
  var listeners = {};
  function on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); return function () { off(evt, fn); }; }
  function off(evt, fn) { listeners[evt] = (listeners[evt] || []).filter(function (f) { return f !== fn; }); }
  function emit(evt, data) { (listeners[evt] || []).slice().forEach(function (f) { try { f(data); } catch (e) { if (root.console) console.error('[NecpraVoice]', e); } }); }
  function getSettings() { return Object.assign({}, settings); }
  function setSettings(patch) {
    Object.keys(patch || {}).forEach(function (k) { if (k in DEFAULTS) settings[k] = patch[k]; });
    settings.rate = Math.min(2, Math.max(0.5, Number(settings.rate) || 1));
    settings.pauseMs = Math.min(15000, Math.max(1000, Number(settings.pauseMs) || DEFAULTS.pauseMs));
    writeJSON('localStorage', SETTINGS_KEY, settings); emit('settings', getSettings());
  }

  /* ───────── language ───────── */
  // Web Speech cannot detect language by itself, so 'auto' = the device language; the user can override manually.
  function resolveLang(pref) {
    var p = String(pref || settings.lang || 'auto');
    if (p === 'en') return 'en-KE'; if (p === 'sw') return 'sw-KE';
    if (p !== 'auto') return p;
    var nav = (root.navigator && (root.navigator.language || '')) || '';
    return /^sw/i.test(nav) ? 'sw-KE' : (nav || 'en-KE');
  }
  /* One recogniser = one language. Kenyan speech mixes English and Kiswahili, and a phone set to English hears "fungua pochi" as nonsense (and the reverse).
   * When the language is 'auto' and a spoken COMMAND was not understood by any screen, the NEXT command listen uses the other language once, then goes back. */
  var flipNext = false;
  function otherLang() { return /^sw/i.test(resolveLang('auto')) ? 'en-KE' : 'sw-KE'; }
  // The language the assistant ANSWERS in can differ from the language the person speaks. 'same' = follow the spoken language.
  function replyLang(fallback) { var r = settings.replyLang; if (r === 'en') return 'en-KE'; if (r === 'sw' || r === 'sheng') return 'sw-KE'; return fallback || resolveLang(); }
  // Sheng: common assistant lines only; any line not listed is given in Kiswahili. No phone ships a Sheng voice, so a Kiswahili voice reads it.
  var SHENG = [['Samahani, sijaweza kufanya hilo', 'Sori, sijaweza kumake hiyo'], ['siwezi kufanya hilo bado', 'siwezi kudu hiyo bado'], ['Nasikiliza. Ongea sasa.', 'Niko rada. Bonga sasa.'], ['Nasikiliza. Unataka kufanya nini?', 'Niko rada. Unataka kudu nini?'],
    ['Bado nafanya kazi', 'Bado nashughulika'], ['Subiri kidogo', 'Ngoja kiasi'], ['Imeghairiwa', 'Poa, nimecancel'], ['Inafungua', 'Nafungua'], ['Inasikiliza', 'Niko rada'], ['Inajiandaa', 'Najipanga'], ['Inachakata', 'Nacheki'],
    ['Nimesikia', 'Nimeshika'], ['Jaribu tena', 'Try tena'], ['Sema unachotaka kufanya', 'Bonga unataka kudu nini'], ['Unamaanisha', 'Unamaanisha aje']];
  function localize(en, sw) {
    if (!/^sw/i.test(replyLang())) return en;
    if (settings.replyLang !== 'sheng') return sw;
    return SHENG.reduce(function (t, p) { return String(t).split(p[0]).join(p[1]); }, sw);
  }
  function msg(code, lang) { var m = MSG[code] || MSG.generic; return /^sw/i.test(replyLang(lang)) ? m[1] : m[0]; }

  /* ───────── providers ───────── */
  function BrowserProvider() {
    var Ctor = root.SpeechRecognition || root.webkitSpeechRecognition;
    return {
      name: 'browser-webspeech',
      available: function () { return Promise.resolve(!!Ctor); },
      ensurePermission: function () { return Promise.resolve(true); }, // the browser prompts on start()
      // 'available' = on-device pack ready, 'unavailable' = cannot work offline, 'unknown' = this browser cannot tell us.
      offlineStatus: function (lang) {
        if (!Ctor || typeof Ctor.available !== 'function') return Promise.resolve('unknown');
        return new Promise(function (res) {
          var t = root.setTimeout(function () { res('unknown'); }, 2000);
          function end(v) { root.clearTimeout(t); res(v); }
          try { Promise.resolve(Ctor.available({ langs: [lang], processLocally: true })).then(function (v) { end(v === 'available' ? 'available' : (v ? 'unavailable' : 'unknown')); }, function () { end('unknown'); }); } catch (_) { end('unknown'); }
        });
      },
      createRun: function (cfg, cb) {
        var rec = new Ctor(), seen = {};
        try { if (cfg.local && 'processLocally' in rec) rec.processLocally = true; } catch (_) {}   // only when the browser CONFIRMED an on-device language pack
        rec.lang = cfg.lang; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 5; // the recogniser's runner-up guesses let a command still match when the top guess mishears one word
        rec.onaudiostart = function () { cb.audio(); };
        rec.onspeechstart = function () { cb.activity(); };
        rec.onresult = function (e) {
          var interim = '';
          for (var i = e.resultIndex; i < e.results.length; i++) {
            var r = e.results[i], alt = r[0];
            if (r.isFinal) { if (seen[i]) continue; seen[i] = true; var alts = []; for (var k = 1; k < r.length && k < 5; k++) if (r[k] && r[k].transcript) alts.push(r[k].transcript); cb.final(alt.transcript, typeof alt.confidence === 'number' ? alt.confidence : null, alts); }
            else interim += alt.transcript;
          }
          cb.interim(interim);
        };
        rec.onerror = function (e) { cb.error(e && e.error || 'generic'); };
        rec.onend = function () { cb.end(); };
        return { start: function () { rec.start(); }, stop: function () { try { rec.stop(); } catch (_) {} }, abort: function () { try { rec.abort(); } catch (_) {} } };
      }
    };
  }

  // Capacitor plugin: @capacitor-community/speech-recognition (APK WebView has no Web Speech API). Needs on-device verification.
  function CapacitorProvider() {
    function plugin() { return root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.SpeechRecognition; }
    return {
      name: 'capacitor-speech',
      available: function () { var P = plugin(); return P ? P.available().then(function (r) { return !!(r && r.available); }, function () { return false; }) : Promise.resolve(false); },
      ensurePermission: function () {
        var P = plugin();
        return P.checkPermissions().then(function (s) { return s.speechRecognition === 'granted' ? true : P.requestPermissions().then(function (r) { return r.speechRecognition === 'granted'; }); });
      },
      createRun: function (cfg, cb) {
        var P = plugin(), last = '', lastAlts = [], ended = false, subs = [];
        function finishRun() {
          if (ended) return; ended = true;
          if (last) { var t = last, al = lastAlts; last = ''; lastAlts = []; cb.final(t, null, al); }
          subs.forEach(function (s) { try { s.remove(); } catch (_) {} }); cb.end();
        }
        return {
          start: function () {
            Promise.all([
              P.addListener('partialResults', function (d) { var t = d && d.matches && d.matches[0]; if (t != null) { last = t; lastAlts = (d.matches || []).slice(1, 5); cb.interim(t); } }),
              P.addListener('listeningState', function (d) { if (d && d.status === 'stopped') finishRun(); })
            ]).then(function (s) { subs = s; cb.audio(); return P.start({ language: cfg.lang, partialResults: true, popup: false, maxResults: 5 }); })
              .catch(function (e) { ended = true; cb.error(/permission/i.test(String(e && e.message)) ? 'not-allowed' : 'generic'); cb.end(); });
          },
          stop: function () { P.stop().catch(function () {}); },
          abort: function () { ended = true; last = ''; P.stop().catch(function () {}); subs.forEach(function (s) { try { s.remove(); } catch (_) {} }); }
        };
      }
    };
  }

  // Installed Android app: the app's own plugin (NecpraNativePlugin.speech*) driving the phone's SpeechRecognizer. The WebView has no Web Speech API and
  // the community plugin above was never installed, so without this "Assistant -> Talk" heard nothing.
  function NativeSpeechProvider() {
    function plugin() { return root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.NecpraNative; }
    return {
      name: 'necpra-native-speech',
      available: function () { var P = plugin(); return (P && typeof P.speechAvailable === 'function') ? P.speechAvailable().then(function (r) { return !!(r && r.available); }, function () { return false; }) : Promise.resolve(false); },
      ensurePermission: function () { var P = plugin(); if (!P || typeof P.speechPermission !== 'function') return Promise.resolve(false); return P.speechPermission().then(function (r) { return !!(r && r.granted); }, function () { return false; }); },
      createRun: function (cfg, cb) {
        var P = plugin(), last = '', lastAlts = [], ended = false, subs = [], gotFinal = false;
        function finishRun() {
          if (ended) return; ended = true;
          if (last && !gotFinal) { var t = last, al = lastAlts; last = ''; lastAlts = []; cb.final(t, null, al); }
          subs.forEach(function (s) { try { s.remove(); } catch (_) {} }); cb.end();
        }
        return {
          start: function () {
            Promise.all([
              P.addListener('speechState', function (d) { if (d && d.status === 'started') cb.audio(); else if (d && d.status === 'stopped') finishRun(); }),
              P.addListener('speechSpeech', function () { cb.audio(); cb.activity(); }),
              P.addListener('speechPartial', function (d) { cb.audio(); var t = d && d.matches && d.matches[0]; if (t != null) { last = t; lastAlts = (d.matches || []).slice(1, 5); cb.interim(t); } }),
              P.addListener('speechFinal', function (d) { cb.audio(); var m = (d && d.matches) || []; if (m[0]) { gotFinal = true; last = ''; cb.final(m[0], null, m.slice(1, 5)); } }),
              P.addListener('speechError', function (d) { cb.error(d && d.error || 'generic'); })
            ]).then(function (s) { subs = s; return P.speechStart({ language: cfg.lang, preferOffline: !!cfg.preferOffline }); })
              .catch(function (e) { ended = true; cb.error(/permission/i.test(String(e && e.message)) ? 'not-allowed' : 'generic'); cb.end(); });
          },
          stop: function () { P.speechStop().catch(function () {}); },
          abort: function () { ended = true; last = ''; P.speechCancel().catch(function () {}); subs.forEach(function (s) { try { s.remove(); } catch (_) {} }); }
        };
      }
    };
  }

  var providers = [];
  function registerProvider(p) { providers.unshift(p); } // newest registered wins
  registerProvider(BrowserProvider());
  registerProvider(CapacitorProvider());
  registerProvider(NativeSpeechProvider());   // newest wins: the app's own recogniser is tried first, then the others
  function pickProvider() {
    var i = 0;
    function next() {
      if (i >= providers.length) return Promise.resolve(null);
      var p = providers[i++];
      return Promise.resolve(p.available()).then(function (ok) { return ok ? p : next(); }, next);
    }
    return next();
  }
  function isSupported() { return pickProvider().then(function (p) { return !!p; }); }

  /* ───────── capture session ───────── */
  var S = null; // the single active session: the main application owns it

  function persistRecovery() {
    if (!S) return; var text = joinText(S.segments, '');
    if (text) writeJSON('sessionStorage', RECOVERY_KEY, { text: text, at: now(), lang: S.lang });
  }
  function joinText(segments, interim) {
    var parts = segments.map(function (s) { return s.text; }); if (interim) parts.push(interim);
    return clean(parts.join(' '));
  }
  function setState(st) { if (S) { S.state = st; } emit('state', { state: st, sessionId: S && S.id }); }
  function emitText() { emit('text', { text: stripFinish(joinText(S.segments, S.interim)), interim: S.interim, segments: S.segments.slice(), sessionId: S.id }); }
  function stripFinish(t) { return clean(String(t).replace(FINISH_RE, '')); }

  function start(opts) {
    opts = opts || {};
    if (S) return Promise.resolve(fail('busy', null, true));
    var sess = S = {
      // FIX (COMMAND FELT SLOW): a command used to wait the full dictation pause (3.5s of silence) before it was even processed. A command is short;
      // wait at most 2s (dictation keeps the user's own setting).
      id: uid(), mode: opts.mode === 'command' ? 'command' : 'dictation', lang: (flipNext && opts.mode === 'command' && !opts.lang && settings.lang === 'auto') ? (flipNext = false, otherLang()) : resolveLang(opts.lang),
      pauseMs: opts.pauseMs || (opts.mode === 'command' ? Math.min(settings.pauseMs, 2000) : settings.pauseMs), autoFinish: opts.autoFinish != null ? !!opts.autoFinish : (opts.mode === 'command'),
      segments: [], interim: '', startedAt: now(), lastActivity: now(), heard: false, restarts: 0, quickEnds: 0,
      faults: 0, run: null, finishing: false, closed: false, timers: {}, netRetries: 0, provider: null, reason: null
    };
    sess.promise = new Promise(function (res) { sess.resolve = res; });
    setState('requesting');
    // Provider discovery / Android permission prompts can stall in WebView. Never leave the assistant stuck on “Getting ready…”.
    var offline = !!(root.navigator && root.navigator.onLine === false);
    sess.timers.startup = root.setTimeout(function () { if (!sess.closed && sess.state === 'requesting') close(fail(offline ? 'offline-nopack' : 'startup-timeout', sess, true)); }, offline ? 7000 : 10000);
    pickProvider().then(function (p) {
      if (sess.closed) return;
      if (!p) return close(fail('unsupported', sess, false));
      sess.provider = p;
      return Promise.resolve(p.ensurePermission()).then(function (ok) {
        if (sess.closed) return;
        if (!ok) return close(fail('not-allowed', sess, false));
        function go() { startRun(sess); if (!sess.closed) sess.timers.idle = root.setInterval(function () { idleCheck(sess); }, 1000); }
        if (!offline || !p.offlineStatus) return go();
        return p.offlineStatus(sess.lang).then(function (st) {
          if (sess.closed) return;
          if (st === 'unavailable') return close(fail('offline-nopack', sess, true));   // say so at once instead of hanging on "Getting ready"
          sess.local = st === 'available'; go();
        });
      });
    }).catch(function () { if (!sess.closed) close(fail('generic', sess, false)); });
    return sess.promise;
  }

  function startRun(sess) {
    if (sess.closed || sess.finishing) return;
    var began = now(), run;
    var cb = {
      audio: function () { if (sess.timers.startup) { root.clearTimeout(sess.timers.startup); sess.timers.startup = null; } if (sess.state !== 'listening') { setState('listening'); } },
      activity: function () { sess.lastActivity = now(); sess.heard = true; resetSilence(sess); },
      interim: function (t) {
        if (sess.closed) return; sess.interim = stripReplay(sess.segments, clean(t), now());
        if (sess.interim) { sess.heard = true; sess.lastActivity = now(); resetSilence(sess); if (FINISH_RE.test(joinText(sess.segments, sess.interim))) return finish('voice-finish'); }
        emitText();
      },
      final: function (t, conf, alts) {
        if (sess.closed) return; var rawT = clean(t); t = rawT; sess.interim = ''; if (!t) return;
        var n = now(); t = stripReplay(sess.segments, t, n); // provider replay / cumulative result, not a repeat by the user
        if (!t) { emitText(); return; }
        sess.segments.push({ text: t, confidence: conf, uncertain: conf != null && conf < 0.5, at: n, alts: (t === rawT && alts && alts.length) ? alts.map(clean).filter(Boolean) : null });
        sess.heard = true; sess.lastActivity = n; sess.netRetries = 0; sess.faults = 0; persistRecovery(); emitText(); resetSilence(sess);
        emit('final', { text: t, confidence: conf, sessionId: sess.id });
        if (FINISH_RE.test(joinText(sess.segments, ''))) finish('voice-finish');
      },
      error: function (code) { sess.lastError = code; },
      end: function () {
        if (sess.closed || sess.run !== run) return;
        sess.run = null;
        if (sess.interim) { var pv = stripReplay(sess.segments, sess.interim, now(), 2500); sess.interim = ''; if (pv) { sess.segments.push({ text: pv, confidence: null, uncertain: true, provisional: true, at: now() }); persistRecovery(); } }
        var code = sess.lastError; sess.lastError = null;
        if (sess.finishing) return close(done(sess));
        if (code === 'aborted') return close(done(sess, 'cancelled'));
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') return close(fail(code, sess, false));
        if (code === 'language-not-supported') return close(fail(root.navigator && root.navigator.onLine === false ? 'offline-nopack' : 'unsupported', sess, true));
        if (code === 'network') {
          var offline = root.navigator && root.navigator.onLine === false;
          if (offline || ++sess.netRetries > 2) return close(fail(offline ? 'offline' : 'network', sess, true));
        }
        // A failing recogniser used to be restarted silently until the idle limit, then reported as "no speech".
        if (code === 'generic' && !sess.heard && ++sess.faults >= 3) return close(fail('service', sess, true));
        if (now() - began < 500) { if (++sess.quickEnds >= 5) return close(fail('unstable', sess, true)); } else sess.quickEnds = 0;
        if (++sess.restarts > MAX_RESTARTS) return close(done(sess, 'session-limit'));
        root.setTimeout(function () { startRun(sess); }, code === 'network' ? 800 : 150); // seamless continuation: earlier words stay in sess.segments
      }
    };
    try { run = sess.run = sess.provider.createRun({ lang: sess.lang, local: !!sess.local, preferOffline: root.navigator && root.navigator.onLine === false }, cb); run.start(); }
    catch (e) { sess.run = null; close(fail('generic', sess, true)); }
  }

  function resetSilence(sess) {
    if (sess.timers.silence) root.clearTimeout(sess.timers.silence);
    if (!sess.autoFinish || !sess.heard) return;
    sess.timers.silence = root.setTimeout(function () { finish('silence'); }, sess.pauseMs);
  }
  function idleCheck(sess) { // privacy: never keep an open mic indefinitely when nobody is talking
    if (sess.closed || sess.finishing) return;
    var limit = sess.mode === 'command' ? IDLE_MS_COMMAND : IDLE_MS_DICTATION;
    if (now() - sess.lastActivity > limit) finish(sess.heard ? 'idle' : 'no-speech');
  }

  function finish(reason) {
    var sess = S; if (!sess || sess.finishing || sess.closed) return;
    sess.finishing = true; sess.reason = reason || 'finish'; setState('processing');
    if (sess.timers.silence) root.clearTimeout(sess.timers.silence);
    if (sess.run) { sess.run.stop(); sess.timers.flush = root.setTimeout(function () { if (!sess.closed) close(done(sess)); }, 1500); }
    else close(done(sess));
  }
  function cancel() {
    var sess = S; if (!sess || sess.closed) return;
    sess.finishing = true; if (sess.run) sess.run.abort();
    removeKey('sessionStorage', RECOVERY_KEY);
    close({ ok: false, cancelled: true, reason: 'cancelled', transcript: '', segments: [], uncertain: [], lang: sess.lang, sessionId: sess.id });
  }

  function build(sess, extra) {
    var segs = sess.segments.slice(), transcript = stripFinish(joinText(segs, ''));
    var altList = (segs.length === 1 && segs[0].alts) ? segs[0].alts.filter(function (a) { return a.toLowerCase() !== transcript.toLowerCase(); }) : [];
    return Object.assign({ alternatives: altList, transcript: transcript, segments: segs, uncertain: segs.filter(function (s) { return s.uncertain; }).map(function (s) { return s.text; }), lang: sess.lang, mode: sess.mode, durationMs: now() - sess.startedAt, sessionId: sess.id, provider: sess.provider && sess.provider.name }, extra);
  }
  function done(sess, reason) {
    var r = build(sess, { ok: true, reason: reason || sess.reason || 'finish' });
    if (r.reason === 'cancelled') r.ok = false;
    if (!r.transcript && r.reason !== 'cancelled') { r.ok = false; r.reason = 'no-speech'; r.message = msg(sess.heard ? 'no-words' : 'no-sound', sess.lang); }
    if (r.ok) removeKey('sessionStorage', RECOVERY_KEY);
    return r;
  }
  function fail(code, sess, recoverable) {
    var lang = sess ? sess.lang : resolveLang();
    var r = sess ? build(sess, {}) : { transcript: '', segments: [], uncertain: [], lang: lang };
    return Object.assign(r, { ok: false, error: code, reason: 'error', recoverable: !!recoverable, message: msg(code, lang), partial: !!r.transcript });
  }
  function close(result) {
    var sess = S; if (!sess || sess.closed) return; sess.closed = true;
    Object.keys(sess.timers).forEach(function (k) { root.clearTimeout(sess.timers[k]); root.clearInterval(sess.timers[k]); });
    if (sess.run) { try { sess.run.abort(); } catch (_) {} sess.run = null; }
    S = null; setState('idle'); emit('done', result); sess.resolve(result);
  }

  function state() { return S ? S.state : 'idle'; }
  function isListening() { return !!S; }
  function getRecovery() { return readJSON('sessionStorage', RECOVERY_KEY); }
  function clearRecovery() { removeKey('sessionStorage', RECOVERY_KEY); }

  /* ───────── text-to-speech ───────── */
  var speaking = null, lastSpoken = '';
  function chunk(text) {
    var out = [], parts = clean(text).split(/(?<=[.!?;:])\s+/);
    parts.forEach(function (p) { while (p.length > 200) { var cut = p.lastIndexOf(' ', 200); if (cut < 40) cut = 200; out.push(p.slice(0, cut)); p = p.slice(cut).trim(); } if (p) out.push(p); });
    return out;
  }
  function getVoices() { return (root.speechSynthesis && root.speechSynthesis.getVoices && root.speechSynthesis.getVoices()) || []; }
  // Browsers do not report a voice's gender, so it is recognised from the voice name where possible; otherwise pitch is adjusted.
  var FEMALE_RE = /female|woman|zira|samantha|victoria|karen|moira|susan|hazel|zuri|rehema|aria|jenny|sonia/i, MALE_RE = /\bmale\b|\bman\b|david|\bmark\b|daniel|\balex\b|george|james|rafiki|daudi|\bguy\b|ryan/i;
  function voicesFor(lang) { var base = String(lang || replyLang()).slice(0, 2).toLowerCase(); return getVoices().filter(function (x) { return x.lang && x.lang.slice(0, 2).toLowerCase() === base; }); }
  function pickVoice(lang) {
    var list = voicesFor(lang); if (!list.length) return null;
    if (settings.voiceURI) { var m = list.filter(function (x) { return x.voiceURI === settings.voiceURI; })[0]; if (m) return m; }
    var exact = list.filter(function (x) { return x.lang.toLowerCase().replace('_', '-') === lang.toLowerCase(); });
    var ordered = exact.concat(list.filter(function (x) { return exact.indexOf(x) < 0; }));
    var re = settings.voiceType === 'male' ? MALE_RE : (settings.voiceType === 'female' || settings.voiceType === 'child') ? FEMALE_RE : null;
    return (re && ordered.filter(function (x) { return re.test(x.name || ''); })[0]) || ordered[0];
  }
  function pitchFor(voice) {
    var t = settings.voiceType, name = (voice && voice.name) || '';
    if (t === 'child') return 1.6;
    if (t === 'female') return FEMALE_RE.test(name) ? 1 : 1.2;
    if (t === 'male') return MALE_RE.test(name) ? 1 : 0.7;
    return 1;
  }
  // opts: {force, sensitive, lang}. Sensitive text (balances, private messages) is spoken only if the user allowed it.
  function speak(text, opts) {
    opts = opts || {}; text = clean(text); if (!text) return Promise.resolve(false);
    lastSpoken = text;
    var tts = nativeTts();
    if (!tts && (!root.speechSynthesis || !root.SpeechSynthesisUtterance)) return Promise.resolve(false);
    if (!opts.force && !settings.speak) return Promise.resolve(false);
    if (opts.sensitive && !settings.speakSensitive && !opts.force) return Promise.resolve(false);
    cancelSpeech();
    var lang = opts.lang ? resolveLang(opts.lang) : replyLang(), voice = pickVoice(lang), token = speaking = {};
    emit('speaking', { speaking: true });
    if (tts) return speakNative(tts, text, lang, token);
    return new Promise(function (resolve) {
      var parts = chunk(text), i = 0;
      (function next() {
        if (speaking !== token || i >= parts.length) { if (speaking === token) { speaking = null; emit('speaking', { speaking: false }); } return resolve(true); }
        var piece = parts[i++], u = new root.SpeechSynthesisUtterance(piece); u.lang = lang; u.rate = settings.rate; u.pitch = pitchFor(voice); if (voice) u.voice = voice;
        // FIX (VOICE NEVER RESPONDS - SPEECH OUTPUT HANG): some Android WebViews / PWAs / browsers with no installed voice accept speak() but never fire
        // 'end' or 'error'. This promise then never resolved, and everything awaiting it hung silently: the spoken prompt before the mic opens
        // (capture() waits for it), and the shell's spoken answers. A watchdog now moves on after a generous estimate of how long the chunk takes to say.
        var settled = false, wd = null;
        function advance(ok) {
          if (settled) return; settled = true; if (wd) root.clearTimeout(wd);
          if (ok) return next();
          if (speaking === token) { speaking = null; emit('speaking', { speaking: false }); } resolve(false);
        }
        u.onend = function () { advance(true); }; u.onerror = function () { advance(false); };
        wd = root.setTimeout(function () { try { root.speechSynthesis.cancel(); } catch (_) {} advance(true); }, Math.max(5000, Math.ceil(piece.length * 90 / (settings.rate || 1)) + 4000));
        root.speechSynthesis.speak(u);
      })();
    });
  }
  // Is the sound going somewhere private? true = headphones / earpiece-type output found, false = only speaker-type outputs, null = cannot tell
  // (browsers hide device names until the mic is allowed). Callers FAIL CLOSED on false/null: private text is never read out automatically.
  function privateAudio() {
    var md = root.navigator && root.navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return Promise.resolve(null);
    return md.enumerateDevices().then(function (list) {
      var outs = list.filter(function (d) { return d.kind === 'audiooutput'; });
      if (!outs.length || !outs.some(function (d) { return d.label; })) return null;
      return outs.some(function (d) { return /head(?:phone|set)|ear(?:phone|bud|piece)|buds|airpods|bluetooth|a2dp|wired|usb audio|bt[ -]/i.test(d.label); });
    }, function () { return null; });
  }
  function cancelSpeech() { speaking = null; try { var t = nativeTts(); if (t) t.speakStop().catch(function () {}); } catch (_) {} try { root.speechSynthesis && root.speechSynthesis.cancel(); } catch (_) {} }
  // Installed Android app: the WebView cannot speak, so use the phone's own voice through NecpraNativePlugin.
  function nativeTts() { var P = root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.NecpraNative; return P && typeof P.speak === 'function' && typeof P.speakStop === 'function' ? P : null; }
  function speakNative(tts, text, lang, token) {
    var parts = chunk(text), i = 0;
    function end(ok) { if (speaking === token) { speaking = null; emit('speaking', { speaking: false }); } return ok; }
    function next() {
      if (speaking !== token || i >= parts.length) return Promise.resolve(end(true));
      var piece = parts[i++], timer;
      var limit = new Promise(function (res) { timer = root.setTimeout(function () { res({ spoken: true }); }, Math.max(5000, piece.length * 90 / (settings.rate || 1) + 4000)); });
      return Promise.race([tts.speak({ text: piece, lang: lang, rate: settings.rate || 1, pitch: pitchFor(null) }), limit])
        .then(function (r) { root.clearTimeout(timer); return r && r.spoken ? next() : end(false); }, function () { root.clearTimeout(timer); return end(false); });
    }
    return next();
  }
  function repeatLast() { return lastSpoken ? speak(lastSpoken, { force: true }) : Promise.resolve(false); }
  function isSpeaking() { return !!speaking; }

  /* ───────── misheard words ─────────
   * Applies to spoken COMMANDS only, never to dictated messages, and never to the text after "saying / that / kwamba".
   * (1) corrections the person taught, (2) a short list of known mishearings that only fire in an unambiguous command shape. */
  var BUILTIN = [
    [/^((?:(?:open|show|go to|record|add|log|fungua|onyesha|nionyeshe)\s+)?(?:(?:the|my|a)\s+)?)west(?=$|\s+(?:tab|page|report|records?|list|today)\b)/i, '$1waste'],
    [/\b(today'?s|my|open|show|record|view)\s+(?:sails|cells|sells)\b/i, '$1 sales'],
    [/\blow\s+(?:stalk|stock's|stork)\b/i, 'low stock'],
    [/\b(open|show|go to|fungua)(\s+(?:the|my))?\s+(?:walet|wallit|wall it)\b/i, '$1$2 wallet'],
    [/\b(open|show|go to|fungua)(\s+(?:the|my))?\s+(?:dukka|duker|doker)\b/i, '$1$2 duka'],
    [/\b(open|show|go to|fungua)(\s+(?:the|my))?\s+(?:shama|charmer)\b/i, '$1$2 chama']
  ];
  var VOCAB = ['open', 'show', 'record', 'waste', 'sales', 'sell', 'sold', 'stock', 'wallet', 'money', 'products', 'dashboard', 'expenses', 'debts', 'profit', 'friends', 'groups', 'status', 'settings', 'games', 'chama', 'duka', 'airtime', 'data', 'balance', 'messages', 'savings', 'requests', 'today'];
  function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function getCorrections() { var l = readJSON('localStorage', CORR_KEY); return Array.isArray(l) ? l.filter(function (c) { return c && c.heard && c.meant; }) : []; }
  function addCorrection(heard, meant, whole) {
    heard = clean(heard).toLowerCase().replace(/[.!?,]+$/, ''); meant = clean(meant).replace(/[.!?,]+$/, '');
    if (heard.length < 3 || !meant || heard === meant.toLowerCase() || /\d/.test(heard + meant)) return false;   // never rewrite amounts or numbers
    var l = getCorrections().filter(function (c) { return c.heard !== heard; }); l.unshift({ heard: heard, meant: meant, whole: !!whole || heard.indexOf(' ') >= 0 });
    writeJSON('localStorage', CORR_KEY, l.slice(0, 100)); return true;
  }
  function removeCorrection(heard) { writeJSON('localStorage', CORR_KEY, getCorrections().filter(function (c) { return c.heard !== heard; })); }
  function correct(text) {
    var t = clean(text); if (!t) return t;
    var cut = /\s(?:saying|that|kwamba)\s/i.exec(t), head = cut ? t.slice(0, cut.index) : t, tail = cut ? t.slice(cut.index) : '';
    var bare = head.toLowerCase().replace(/[.!?,]+$/, ''), list = getCorrections();
    var full = list.filter(function (c) { return c.whole && c.heard === bare; })[0];
    if (full) return full.meant + tail;
    list.forEach(function (c) { if (!c.whole) head = head.replace(new RegExp('(^|\\s)' + escRe(c.heard) + '(?=$|[\\s.!?,])', 'gi'), function (m, p) { return p + c.meant; }); });
    BUILTIN.forEach(function (r) { head = head.replace(r[0], r[1]); });
    return head + tail;
  }
  function distance(a, b) {
    var row = [], i, j; for (j = 0; j <= b.length; j++) row[j] = j;
    for (i = 1; i <= a.length; i++) { var prev = row[0]; row[0] = i; for (j = 1; j <= b.length; j++) { var keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = keep; } }
    return row[b.length];
  }
  // A GUESS only: it is shown to the person to confirm, never run by itself.
  function suggest(text) {
    var fixed = correct(text), out = fixed.split(' ').map(function (w) {
      var n = w.toLowerCase().replace(/[^a-z]/g, ''); if (n.length < 4 || VOCAB.indexOf(n) >= 0) return w;
      return VOCAB.filter(function (v) { return v.length >= 4 && distance(n, v) === 1; })[0] || w;
    }).join(' ');
    return out !== clean(text) ? out : '';
  }
  // Remember what the person says they meant: one word replaces the closest-sounding word, a phrase replaces the whole command.
  function learn(heard, meant) {
    var h = clean(heard).toLowerCase().replace(/[.!?,]+$/, ''), m = clean(meant).replace(/[.!?,]+$/, ''); if (!h || !m) return false;
    var hw = h.split(' '), mw = m.split(' ');
    if (hw.length === mw.length) { var diff = hw.map(function (w, i) { return w !== mw[i].toLowerCase() ? i : -1; }).filter(function (i) { return i >= 0; }); if (diff.length === 1 && hw[diff[0]].length >= 3) return addCorrection(hw[diff[0]], mw[diff[0]]); }
    if (mw.length === 1 && hw.length > 1) { var best = null; hw.forEach(function (w) { var d = distance(w, m.toLowerCase()); if (w.length >= 3 && d > 0 && d <= 2 && (!best || d < best.d)) best = { w: w, d: d }; }); return best ? addCorrection(best.w, m) : false; }
    return addCorrection(h, m, true);
  }
  var REPAIR_RE = /^(?:no[,.]?\s+(?:i\s+)?(?:meant|mean|said)|i\s+meant|nilimaanisha|hapana[,.]?\s+nilisema)\s+(.+)$/i, lastCommand = '';
  function prepare(result) {
    if (!result || result.mode !== 'command' || result.usedAlternative || !result.transcript) return result;
    var heard = clean(result.transcript), m = REPAIR_RE.exec(heard), fixed;
    if (m && lastCommand) {
      var said = clean(m[1]).replace(/[.!?]+$/, ''), prev = lastCommand.split(' ');
      learn(lastCommand, said);
      fixed = correct(lastCommand); if (said.indexOf(' ') >= 0 || prev.length === 1 || fixed === lastCommand) fixed = said;
    } else { lastCommand = heard; fixed = correct(heard); }
    if (fixed === heard) return result;
    emit('corrected', { heard: heard, used: fixed });
    return Object.assign({}, result, { transcript: fixed, alternatives: m ? [] : [heard].concat(result.alternatives || []) });
  }

  /* ───────── handler registry (modules consume the engine; Phase 2+ registers real handlers here) ───────── */
  var handlers = [];
  function registerHandler(id, fn) { handlers = handlers.filter(function (h) { return h.id !== id; }); handlers.unshift({ id: id, fn: fn }); return function () { handlers = handlers.filter(function (h) { return h.id !== id; }); }; }
  // Offers a finished transcript to modules, newest first; a handler returns true (or a promise of true) if it handled it.
  function dispatchOne(result) {
    var i = 0;
    return (function next() {
      if (i >= handlers.length) return Promise.resolve({ handled: false });
      var h = handlers[i++];
      return Promise.resolve().then(function () { return h.fn(result); }).then(function (ok) { return ok ? { handled: true, by: h.id } : next(); }, function () { return next(); });
    })();
  }
  // If no screen understood the top guess, try the recogniser's other guesses ("open shama" / "open chama") before giving up.
  function dispatch(result) {
    result = prepare(result);
    return dispatchOne(result).then(function (d) {
      var alts = (d.handled || !result || !result.alternatives) ? [] : result.alternatives.slice(0, 4), k = 0;
      return (function again() {
        if (k >= alts.length) return d;
        var alt = alts[k++];
        return dispatchOne(Object.assign({}, result, { transcript: alt, alternatives: [], usedAlternative: true })).then(function (r) { return r.handled ? r : again(); });
      })();
    }).then(function (final) {
      if (result && result.mode === 'command') flipNext = !final.handled;   // not understood -> try the other language on the next listen (once)
      return final;
    });
  }

  /* ───────── audit (metadata only: never audio, never transcript text) ───────── */
  var cfg = { getToken: null, apiBase: null };
  function configure(c) { Object.assign(cfg, c || {}); }
  function audit(action, meta) {
    try {
      var token = cfg.getToken ? cfg.getToken() : ''; if (!token || !root.fetch) return Promise.resolve(false);
      var base = (typeof cfg.apiBase === 'function' ? cfg.apiBase() : cfg.apiBase) || '';
      meta = meta || {};
      return root.fetch(base + '/api/voice/audit', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ action: String(action).slice(0, 48), module: meta.module || null, outcome: meta.outcome || null, lang: meta.lang || null, durationMs: meta.durationMs | 0, chars: meta.chars | 0, requestId: meta.requestId || null }) })
        .then(function (r) { return r.ok; }, function () { return false; });
    } catch (_) { return Promise.resolve(false); }
  }

  try { root.addEventListener('storage', function (e) { if (e && e.key === SETTINGS_KEY) { settings = Object.assign({}, DEFAULTS, readJSON('localStorage', SETTINGS_KEY) || {}); } }); } catch (_) {}

  var api = {
    replyLang: replyLang, localize: localize, voicesFor: voicesFor, correct: correct, suggest: suggest, learn: learn, getCorrections: getCorrections, addCorrection: addCorrection, removeCorrection: removeCorrection,
    version: '1.0.0', start: start, finish: finish, cancel: cancel, state: state, isListening: isListening, isSupported: isSupported,
    on: on, off: off, getSettings: getSettings, setSettings: setSettings, privateAudio: privateAudio, resolveLang: resolveLang, message: msg,
    getRecovery: getRecovery, clearRecovery: clearRecovery, speak: speak, cancelSpeech: cancelSpeech, repeatLast: repeatLast, isSpeaking: isSpeaking, getVoices: getVoices,
    registerProvider: registerProvider, registerHandler: registerHandler, dispatch: dispatch, configure: configure, audit: audit, _cfg: function () { return cfg; },
    _internals: { stripFinish: stripFinish, chunk: chunk, stripReplay: stripReplay }
  };
  root.NecpraVoice = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
