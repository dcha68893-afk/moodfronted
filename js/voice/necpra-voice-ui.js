/*! NECPRA Voice UI: one accessible voice sheet for the whole app. Depends on NecpraVoice (engine). */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, doc = root.document;
  if (!V || !doc) return;

  var CSS = [
    '.nv-ov{--nv-bg:var(--kyn-bg-card,#fff);--nv-fg:var(--kyn-text-primary,#111827);--nv-mut:var(--kyn-text-secondary,#6b7280);--nv-line:var(--kyn-border,#e5e7eb);--nv-surf:var(--kyn-bg-input,#f3f4f6);--nv-acc:#16a34a;position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-sizing:border-box;animation:nvfade .18s ease}',
    '.nv-sheet{width:100%;max-width:560px;background:var(--nv-bg);color:var(--nv-fg);border-radius:24px 24px 0 0;padding:8px 18px calc(16px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(0,0,0,.25);max-height:88vh;overflow:auto;box-sizing:border-box;animation:nvup .22s ease}',
    '@keyframes nvfade{from{opacity:0}}@keyframes nvup{from{transform:translateY(40px);opacity:.6}}',
    '.nv-grab{width:40px;height:4px;border-radius:2px;background:var(--nv-line);margin:4px auto 10px}',
    '.nv-h{display:flex;align-items:center;justify-content:space-between;gap:8px}.nv-title{font-size:1.05rem;font-weight:700;margin:0}',
    '.nv-main{display:flex;flex-direction:column;align-items:center;text-align:center}',
    '.nv-orb{width:72px;height:72px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:30px;background:var(--nv-surf);margin:6px 0 8px;transition:background .2s}',
    '.nv-sheet[data-s=listening] .nv-orb{background:#dc2626;color:#fff;animation:nvpulse 1.4s infinite}.nv-sheet[data-s=processing] .nv-orb{background:#2563eb;color:#fff}.nv-sheet[data-s=error] .nv-orb{background:#b45309;color:#fff}',
    '@keyframes nvpulse{0%{box-shadow:0 0 0 0 rgba(220,38,38,.45)}100%{box-shadow:0 0 0 22px rgba(220,38,38,0)}}',
    '.nv-state{display:inline-block;padding:4px 12px;border-radius:999px;font-weight:700;font-size:.85rem;background:var(--nv-surf);color:var(--nv-fg)}',
    '.nv-state[data-s=listening]{background:rgba(220,38,38,.12);color:#dc2626}.nv-state[data-s=processing],.nv-state[data-s=requesting]{background:rgba(37,99,235,.12);color:#2563eb}.nv-state[data-s=error]{background:rgba(180,83,9,.14);color:#b45309}',
    '.nv-wave{display:flex;align-items:center;justify-content:center;gap:3px;height:40px;margin:8px 0}.nv-wave i{display:block;width:4px;height:6px;border-radius:2px;background:#dc2626;opacity:.85;transition:height .08s}',
    '.nv-prompt{font-size:.95rem;margin:6px 0 0;color:var(--nv-mut)}',
    '.nv-text{width:100%;box-sizing:border-box;min-height:64px;max-height:26vh;overflow:auto;font-size:1.15rem;line-height:1.45;padding:12px 14px;border:0;border-radius:14px;background:var(--nv-surf);color:var(--nv-fg);text-align:left;word-break:break-word;white-space:pre-wrap}',
    '.nv-text:empty:before{content:attr(data-ph);color:var(--nv-mut)}.nv-text .nv-i{color:var(--nv-mut)}.nv-text .nv-u{background:#fde68a;color:#111;border-radius:4px}',
    '.nv-msg{margin-top:8px;font-weight:600;color:#b45309;font-size:.95rem}',
    '.nv-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:12px;width:100%}',
    '.nv-chip{border:1px solid var(--nv-line);background:var(--nv-bg);color:var(--nv-fg);border-radius:999px;padding:8px 14px;min-height:40px;font:inherit;font-size:.88rem;font-weight:600;cursor:pointer}.nv-chip:active{background:var(--nv-surf)}',
    '.nv-row{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}',
    '.nv-btn{flex:1 1 110px;min-height:52px;font:inherit;font-size:1rem;font-weight:700;border-radius:14px;border:1px solid var(--nv-line);background:var(--nv-bg);color:var(--nv-fg);cursor:pointer}.nv-btn.pri{background:var(--nv-fg);color:var(--nv-bg);border-color:var(--nv-fg)}.nv-btn[hidden]{display:none}',
    '.nv-btn:focus-visible,.nv-x:focus-visible,.nv-chip:focus-visible,.nv-set select:focus-visible,.nv-set input:focus-visible{outline:3px solid #2563eb;outline-offset:2px}',
    '.nv-x{min-width:44px;min-height:44px;border:0;background:transparent;color:var(--nv-fg);font-size:1.3rem;cursor:pointer;border-radius:50%}',
    '.nv-set{display:grid;gap:2px;margin-top:6px}.nv-set[hidden],.nv-main[hidden]{display:none}',
    '.nv-gt{margin:14px 0 4px;font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--nv-mut)}',
    '.nv-set label{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--nv-line);font-weight:600;font-size:.95rem}.nv-set label>span{flex:1;min-width:0}.nv-sub{display:block;margin-top:2px;font-size:.76rem;font-weight:400;color:var(--nv-mut);line-height:1.35}',
    '.nv-set select{min-height:40px;max-width:46%;border-radius:10px;border:1px solid var(--nv-line);background:var(--nv-surf);color:var(--nv-fg);font:inherit;font-size:.9rem;padding:0 8px}',
    '.nv-set input[type=checkbox]{-webkit-appearance:none;appearance:none;width:46px;height:26px;border-radius:13px;background:var(--nv-line);position:relative;flex:0 0 auto;cursor:pointer;margin:0;transition:background .2s}.nv-set input[type=checkbox]:checked{background:var(--nv-acc)}',
    '.nv-set input[type=checkbox]:before{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .2s}.nv-set input[type=checkbox]:checked:before{transform:translateX(20px)}',
    '.nv-fab{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147482000;width:64px;height:64px;padding:0;border-radius:50%;border:3px solid #fff;background:linear-gradient(160deg,#34d399,#0f9d6b);color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.4);cursor:pointer;overflow:visible;display:flex;align-items:center;justify-content:center}.nv-fab svg{width:100%;height:100%;border-radius:50%;display:block}',
    '.nv-fab:before{content:"";position:absolute;right:2px;bottom:3px;width:14px;height:14px;border-radius:50%;background:#22c55e;border:2px solid #fff;z-index:1}.nv-fab:active{transform:scale(.95)}',
    '.nv-ava{width:44px;height:44px;border-radius:50%;flex:none;display:block;background:linear-gradient(160deg,#34d399,#0f9d6b)}.nv-hd{display:flex;align-items:center;gap:10px;min-width:0}.nv-hd small{display:block;font-weight:500;font-size:.78rem;color:var(--nv-mut)}',
    '.nv-trow{display:flex;gap:8px;width:100%;margin-top:12px;align-items:center}.nv-trow input{flex:1;min-width:0;padding:12px 14px;font:inherit;border-radius:12px;border:1px solid var(--nv-line);background:var(--nv-surf);color:var(--nv-fg)}.nv-trow button{flex:0 0 auto;min-width:48px;min-height:48px;border-radius:12px;border:1px solid var(--nv-line);background:var(--nv-bg);color:var(--nv-fg);font:inherit;font-weight:700;cursor:pointer}.nv-trow button.pri{background:var(--nv-fg);color:var(--nv-bg);border-color:var(--nv-fg);padding:0 14px}',
    '.nv-bar{position:fixed;left:8px;right:8px;top:calc(8px + env(safe-area-inset-top,0px));z-index:2147482500;background:#111;color:#fff;border-radius:14px;padding:10px 12px;display:flex;gap:10px;align-items:center;font-weight:600}',
    '.nv-bar .dot{width:12px;height:12px;border-radius:50%;background:#ef4444;flex:none}.nv-bar span.t{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nv-bar button{min-height:44px;padding:0 14px;border-radius:10px;border:2px solid #fff;background:transparent;color:#fff;font-weight:700}',
    '@media (prefers-reduced-motion:reduce){.nv-wave i,.nv-ov,.nv-sheet,.nv-orb{transition:none;animation:none!important}}'
  ].join('');
  var style = doc.createElement('style'); style.textContent = CSS; (doc.head || doc.documentElement).appendChild(style);

  function T(en, s) { return V.localize(en, s); }
  function el(tag, attrs, text) { var e = doc.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text != null) e.textContent = text; return e; }

  /* A friendly human assistant face (woman with a headset), drawn inline so it needs no image file. Used on the floating button and in the panel header. */
  function avatarSvg() {
    var d = doc.createElement('span'); d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'display:block;width:100%;height:100%';
    d.innerHTML = '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" focusable="false"><defs><linearGradient id="nvbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#0f9d6b"/></linearGradient><clipPath id="nvcl"><circle cx="32" cy="32" r="32"/></clipPath></defs><g clip-path="url(#nvcl)"><rect width="64" height="64" fill="url(#nvbg)"/><path d="M8 64c1-13 10-19 24-19s23 6 24 19z" fill="#1e3a5f"/><path d="M26 46l6 8 6-8z" fill="#fff"/><rect x="28" y="38" width="8" height="9" rx="3" fill="#c98a5e"/><ellipse cx="32" cy="28" rx="11" ry="13" fill="#e0a373"/><path d="M20 28c-1-12 6-18 13-18 8 0 13 6 11 18-2-6-5-9-10-9-6 0-11 3-14 9z" fill="#2b1b12"/><path d="M20 27c-2 9 0 17 3 20 0-6 1-12 2-16-3-1-4-2-5-4z" fill="#2b1b12"/><circle cx="27.5" cy="29" r="1.4" fill="#2b1b12"/><circle cx="36.5" cy="29" r="1.4" fill="#2b1b12"/><path d="M28 34c1.2 1.6 6.8 1.6 8 0" fill="none" stroke="#9b4a3a" stroke-width="1.6" stroke-linecap="round"/><path d="M20.5 28a11.5 11.5 0 0 1 23 0" fill="none" stroke="#f8fafc" stroke-width="2.4" stroke-linecap="round"/><rect x="17.5" y="26" width="4" height="8" rx="2" fill="#f8fafc"/><rect x="42.5" y="26" width="4" height="8" rx="2" fill="#f8fafc"/><path d="M44 33c0 6-4 8-9 9" fill="none" stroke="#f8fafc" stroke-width="1.8" stroke-linecap="round"/><circle cx="34.5" cy="42" r="2" fill="#f8fafc"/></g></svg>';
    return d;
  }
  function liveRegion() { var r = doc.getElementById('nv-live'); if (!r) { r = el('div', { id: 'nv-live', 'aria-live': 'polite', role: 'status', style: 'position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden' }); doc.body.appendChild(r); } return r; }
  // An answer must never depend on the phone being able to speak: the live region above is invisible (screen readers only), so every announcement is ALSO
  // shown as a short on-screen message. (Not while the capture sheet is open: it already shows its own status text.)
  var toastEl = null, toastT = 0;
  function showToast(t) {
    try {
      t = String(t == null ? '' : t).trim(); if (!t || doc.querySelector('.nv-ov')) return;
      if (!toastEl || !toastEl.isConnected) { toastEl = el('div', { class: 'nv-toast', 'aria-hidden': 'true', style: 'position:fixed;left:12px;right:12px;bottom:calc(24px + env(safe-area-inset-bottom,0px));z-index:2147483000;max-width:560px;margin:0 auto;padding:12px 16px;border-radius:14px;background:rgba(20,24,33,.95);color:#fff;font:500 15px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:none;display:none' }); doc.body.appendChild(toastEl); }
      toastEl.textContent = t; toastEl.style.display = 'block'; root.clearTimeout(toastT);
      toastT = root.setTimeout(function () { if (toastEl) toastEl.style.display = 'none'; }, Math.min(12000, 3500 + t.length * 55));
    } catch (_) {}
  }
  function announce(t) { liveRegion().textContent = ''; setTimeout(function () { liveRegion().textContent = t; }, 30); showToast(t); }

  var STATE_LABEL = function (s) { return ({ idle: T('Ready', 'Tayari'), requesting: T('Getting ready…', 'Inajiandaa…'), listening: T('Listening', 'Inasikiliza'), processing: T('Processing…', 'Inachakata…'), error: T('Problem', 'Tatizo') })[s] || s; };

  /* ───────── generic confirm dialog (used for consent now, action confirmation in later phases) ───────── */
  function dialog(o) {
    return new Promise(function (resolve) {
      var prev = doc.activeElement, ov = el('div', { class: 'nv-ov', role: 'presentation' }), sh = el('div', { class: 'nv-sheet', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-dt', 'aria-describedby': 'nv-db' });
      sh.appendChild(el('h2', { class: 'nv-title', id: 'nv-dt' }, o.title)); var b = el('div', { class: 'nv-prompt', id: 'nv-db', style: 'white-space:pre-wrap;margin-top:10px' }, o.body); sh.appendChild(b);
      var row = el('div', { class: 'nv-row' }), no = el('button', { class: 'nv-btn', type: 'button' }, o.cancel || T('Cancel', 'Ghairi')), yes = el('button', { class: 'nv-btn pri', type: 'button' }, o.ok || T('OK', 'Sawa'));
      row.appendChild(no); row.appendChild(yes); sh.appendChild(row); ov.appendChild(sh); doc.body.appendChild(ov);
      function end(v) { doc.removeEventListener('keydown', key, true); ov.remove(); if (prev && prev.focus) try { prev.focus(); } catch (_) {} resolve(v); }
      function key(e) { if (e.key === 'Escape') { e.preventDefault(); end(false); } if (e.key === 'Tab') { var f = [no, yes], i = f.indexOf(doc.activeElement); e.preventDefault(); (f[(i + (e.shiftKey ? -1 : 1) + 2) % 2]).focus(); } }
      no.onclick = function () { end(false); }; yes.onclick = function () { end(true); }; doc.addEventListener('keydown', key, true);
      if (o.speak) V.speak(o.title + '. ' + o.body, { force: true });
      yes.focus();
    });
  }

  /* ───────── what to suggest on each screen (also used for the "could not match" message, so the hint is always relevant) ───────── */
  var HINTS = {
    money: [['Show my balance', 'Nionyeshe salio'], ['Add money', 'Ongeza pesa'], ['Send money', 'Tuma pesa'], ['New savings goal', 'Lengo jipya la akiba']],
    messages: [['Any new messages?', 'Kuna meseji mpya?'], ['Open friends', 'Fungua marafiki'], ['Open wallet', 'Fungua pochi']],
    friends: [['How many friends do I have?', 'Nina marafiki wangapi?'], ['Any friend requests?', 'Kuna maombi ya urafiki?'], ['Open wallet', 'Fungua pochi']],
    tools: [['How much did we sell today?', 'Tumeuza kiasi gani leo?'], ['Low stock', 'Bidhaa zinazoisha'], ['Open wallet', 'Fungua pochi']],
    group: [['Open groups', 'Fungua vikundi'], ['Open chat', 'Fungua chat'], ['Open wallet', 'Fungua pochi']],
    status: [['Open status', 'Fungua hali'], ['Open chat', 'Fungua chat'], ['Open wallet', 'Fungua pochi']],
    settings: [['Dark mode', 'Hali ya giza'], ['Open privacy settings', 'Fungua mipangilio ya faragha'], ['Open wallet', 'Fungua pochi']],
    games: [['Play chess', 'Cheza chesi'], ['Play trivia', 'Cheza trivia'], ['Open chat', 'Fungua chat']],
    _: [['Open wallet', 'Fungua pochi'], ['Open chat', 'Fungua chat'], ['What can you do?', 'Unaweza kufanya nini?']]
  };
  function pageKey() {
    var p = root.__currentPage; if (p) return String(p).toLowerCase();
    var path = (root.location && root.location.pathname) || '', m = /(money|friend|duka|tool|group|status|setting|game|message|chat)/i.exec(path); if (!m) return '';
    return ({ money: 'money', friend: 'friends', duka: 'tools', tool: 'tools', group: 'group', status: 'status', setting: 'settings', game: 'games', message: 'messages', chat: 'messages' })[m[1].toLowerCase()] || '';
  }
  function contextHints() { var h = HINTS[pageKey()] || HINTS._; return h.map(function (x) { return T(x[0], x[1]); }); }
  function debugOn() { try { return root.localStorage.getItem('necpra_voice_debug') === '1' || /[?&]voicedebug=1/.test((root.location && root.location.search) || ''); } catch (_) { return false; } }

  /* ───────── capture sheet: bottom sheet = mic + live words + a few suggestions. Everything else lives behind the gear. ───────── */
  var sheetOpen = false;
  function capture(o) {
    o = o || {};
    if (sheetOpen || V.isListening()) return Promise.resolve({ ok: false, error: 'busy', message: V.message('busy'), transcript: '' });
    sheetOpen = true;
    return new Promise(function (resolve) {
      var mode = o.mode || 'dictation';
      var prev = doc.activeElement, ov = el('div', { class: 'nv-ov', role: 'presentation' });
      var sh = el('div', { class: 'nv-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-t', 'data-s': 'requesting' });
      sh.appendChild(el('div', { class: 'nv-grab', 'aria-hidden': 'true' }));
      var head = el('div', { class: 'nv-h' });
      if (mode === 'command' && o.assistant) { var hd = el('div', { class: 'nv-hd' }), av = el('span', { class: 'nv-ava' }); av.appendChild(avatarSvg()); hd.appendChild(av); var hb = el('div'); hb.appendChild(el('h2', { class: 'nv-title', id: 'nv-t' }, o.title || T('Voice', 'Sauti'))); hb.appendChild(el('small', {}, T('Your NECPRA assistant', 'Msaidizi wako wa NECPRA'))); hd.appendChild(hb); head.appendChild(hd); }
      else head.appendChild(el('h2', { class: 'nv-title', id: 'nv-t' }, o.title || T('Voice', 'Sauti')));
      var gear = el('button', { class: 'nv-x', type: 'button', 'aria-label': T('Voice settings', 'Mipangilio ya sauti'), 'aria-expanded': 'false' }, '⚙'); head.appendChild(gear); sh.appendChild(head);

      var mainBox = el('div', { class: 'nv-main' }); sh.appendChild(mainBox);
      mainBox.appendChild(el('div', { class: 'nv-orb', 'aria-hidden': 'true' }, '🎤'));
      var st = el('span', { class: 'nv-state', 'data-s': 'requesting', role: 'status' }, STATE_LABEL('requesting')); mainBox.appendChild(st);
      if (o.prompt) mainBox.appendChild(el('p', { class: 'nv-prompt' }, o.prompt));
      var wave = el('div', { class: 'nv-wave', 'aria-hidden': 'true' }), bars = []; for (var i = 0; i < 27; i++) { var b = el('i'); bars.push(b); wave.appendChild(b); } mainBox.appendChild(wave);
      var txt = el('div', { class: 'nv-text', 'data-ph': T('What I hear shows here…', 'Sema unachotaka kufanya…'), 'aria-label': T('What I heard', 'Nilichosikia'), tabindex: '0' }); mainBox.appendChild(txt);
      var chipPick = '', chips = null;
      if (mode === 'command' && o.hints !== false) {
        chips = el('div', { class: 'nv-chips', role: 'group', 'aria-label': T('Suggestions', 'Mapendekezo') });
        (o.hints || contextHints()).slice(0, 4).forEach(function (h) {
          var c = el('button', { class: 'nv-chip', type: 'button' }, h);
          c.onclick = function () { chipPick = h; if (V.isListening()) V.cancel(); else { aborted = true; V.cancelSpeech(); close(typedResult(h)); } };
          chips.appendChild(c);
        });
        mainBox.appendChild(chips);
      }
      var typing = false, tInput = null;
      if (mode === 'command' && o.assistant) {
        var trow = el('div', { class: 'nv-trow' }); tInput = el('input', { type: 'text', 'aria-label': T('Type your request', 'Andika ombi lako'), placeholder: T('Or type here, e.g. open wallet', 'Au andika hapa, mfano fungua wallet'), enterkeyhint: 'send', autocomplete: 'off' });
        var tMic = el('button', { type: 'button', 'aria-label': T('Speak', 'Ongea') }, '\ud83c\udf99'), tGo = el('button', { type: 'button', class: 'pri' }, T('Send', 'Tuma'));
        trow.appendChild(tInput); trow.appendChild(tMic); trow.appendChild(tGo); mainBox.appendChild(trow);
        var goType = function () { var v = tInput.value.trim(); if (!v) return; chipPick = v; if (V.isListening()) V.cancel(); else { aborted = true; V.cancelSpeech(); close(typedResult(v)); } };
        var toTyping = function () { if (typing) return; typing = true; if (V.isListening()) V.cancel(); st.textContent = T('Type your request', 'Andika ombi lako'); };
        tInput.onfocus = toTyping; tInput.oninput = toTyping; tGo.onclick = goType; tInput.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); goType(); } };
        tMic.onclick = function () { tInput.value = ''; typing = false; if (!V.isListening()) runListen(false); };
      }
      var message = el('div', { class: 'nv-msg', role: 'alert' }); mainBox.appendChild(message);
      var setBox = el('div', { class: 'nv-set', hidden: 'hidden' }); sh.appendChild(setBox);
      var row = el('div', { class: 'nv-row' });
      var bCancel = el('button', { class: 'nv-btn', type: 'button' }, T('Cancel', 'Ghairi')), bRepeat = el('button', { class: 'nv-btn', type: 'button', hidden: 'hidden' }, T('Try again', 'Jaribu tena')), bFinish = el('button', { class: 'nv-btn pri', type: 'button' }, T('Done', 'Maliza'));
      row.appendChild(bCancel); row.appendChild(bRepeat); row.appendChild(bFinish); sh.appendChild(row); ov.appendChild(sh); doc.body.appendChild(ov);

      function typedResult(t) { return { ok: true, reason: 'typed', transcript: t, partial: false, message: null, error: null, segments: [{ text: t }], uncertain: [], lang: V.resolveLang() }; }

      /* settings: 3 clear groups (Voice / Reading aloud / Privacy). Developer tools only when the debug flag is on. */
      function buildSettings() {
        var s = V.getSettings(); setBox.textContent = '';
        function grp(t) { setBox.appendChild(el('div', { class: 'nv-gt' }, t)); }
        function lab(text, sub) { var l = el('label'), sp = el('span', {}, text); if (sub) sp.appendChild(el('small', { class: 'nv-sub' }, sub)); l.appendChild(sp); setBox.appendChild(l); return l; }
        function sel(label, val, opts, fn) { var l = lab(label), x = el('select'); opts.forEach(function (p) { var op = el('option', { value: p[0] }, p[1]); if (String(p[0]) === String(val)) op.selected = true; x.appendChild(op); }); x.onchange = function () { fn(x.value); }; l.appendChild(x); }
        function tog(label, sub, on, fn) { var l = lab(label, sub), c = el('input', { type: 'checkbox' }); c.checked = !!on; c.onchange = function () { fn(c.checked, c); }; l.appendChild(c); return c; }
        grp(T('Voice', 'Sauti'));
        sel(T('Language you speak', 'Lugha unayoongea'), s.lang, [['auto', T('Automatic (device)', 'Otomatiki (kifaa)')], ['en', 'English'], ['sw', 'Kiswahili']], function (v) { V.setSettings({ lang: v }); });
        sel(T('Assistant replies in', 'Msaidizi ajibu kwa'), s.replyLang, [['same', T('Same as I speak', 'Lugha ninayoongea')], ['en', 'English'], ['sw', 'Kiswahili'], ['sheng', 'Sheng']], function (v) { V.setSettings({ replyLang: v, voiceURI: '' }); buildSettings(); });
        sel(T('Voice type', 'Aina ya sauti'), s.voiceType, [['auto', T('Default', 'Kawaida')], ['female', T('Woman', 'Mwanamke')], ['male', T('Man', 'Mwanaume')], ['child', T('Child', 'Mtoto')]], function (v) { V.setSettings({ voiceType: v, voiceURI: '' }); buildSettings(); sample(); });
        var installed = V.voicesFor(V.replyLang());
        if (installed.length) sel(T('Exact voice on this phone', 'Sauti mahususi kwenye simu hii'), s.voiceURI, [['', T('Automatic', 'Otomatiki')]].concat(installed.map(function (v) { return [v.voiceURI, v.name]; })), function (v) { V.setSettings({ voiceURI: v }); sample(); });
        else setBox.appendChild(el('div', { class: 'nv-msg' }, /^sw/i.test(V.replyLang()) ? T('No Kiswahili voice was found on this phone. Install one in your phone text-to-speech settings.', 'Hakuna sauti ya Kiswahili kwenye simu hii. Isakinishe kwenye mipangilio ya maandishi-kuwa-sauti ya simu.') : T('No installed voice was found on this device.', 'Hakuna sauti iliyosakinishwa kwenye kifaa hiki.')));
        if (s.replyLang === 'sheng') setBox.appendChild(el('small', { class: 'nv-sub' }, 'Sheng: common replies are in Sheng and the rest in Kiswahili, read by a Kiswahili voice.'));
        if (s.voiceType !== 'auto') setBox.appendChild(el('small', { class: 'nv-sub' }, T('If your phone has no matching voice, the pitch is changed to sound like your choice.', 'Kama simu haina sauti inayolingana, toni hubadilishwa ifanane na chaguo lako.')));
        var test = el('button', { class: 'nv-btn', type: 'button', style: 'width:100%;margin:8px 0' }, T('Play sample', 'Sikiliza mfano')); test.onclick = sample; setBox.appendChild(test);
        sel(T('Wait for pauses', 'Subiri kimya'), s.pauseMs, [[2000, T('Short', 'Fupi')], [3500, T('Normal', 'Kawaida')], [6000, T('Long', 'Ndefu')], [10000, T('Very long', 'Ndefu sana')]], function (v) { V.setSettings({ pauseMs: +v }); });
        sel(T('Speaking speed', 'Kasi ya kusema'), s.rate, [[0.75, T('Slow', 'Polepole')], [1, T('Normal', 'Kawaida')], [1.25, T('Fast', 'Haraka')]], function (v) { V.setSettings({ rate: +v }); });
        tog(T('Speak replies', 'Sema majibu'), '', s.speak, function (v) { V.setSettings({ speak: v }); });
        if (root.NecpraHandsFree) tog(T('Hands-Free Mode', 'Hands-Free'), T('Keep talking without tapping the mic', 'Endelea kuongea bila kubonyeza'), root.NecpraHandsFree.isOn(), function (v, c) { if (v) { V.cancel(); root.NecpraHandsFree.enable().then(function (on) { c.checked = on; }); } else root.NecpraHandsFree.disable(); });
        grp(T('Reading aloud', 'Kusoma kwa sauti'));
        tog(T('Read new messages aloud', 'Soma ujumbe mpya kwa sauti'), '', s.readIncoming, function (v) { V.setSettings({ readIncoming: v }); if (v && !V.getSettings().speakSensitive) { V.setSettings({ speakSensitive: true }); buildSettings(); } });
        tog(T('Only with headphones', 'Tu vipokea sauti vikiwa vimeunganishwa'), T('Messages are read aloud only when headphones are connected', 'Ujumbe husomwa tu vipokea sauti vikiwa vimeunganishwa'), s.readHeadphonesOnly !== false, function (v) { V.setSettings({ readHeadphonesOnly: v }); });
        tog(T('Read private info aloud', 'Soma taarifa za siri kwa sauti'), T('Balances and message text', 'Salio na maandishi ya ujumbe'), s.speakSensitive, function (v) { V.setSettings({ speakSensitive: v }); });
        grp(T('Privacy & understanding', 'Faragha na uelewa'));
        tog(T('Understand any wording', 'Elewa maneno yoyote'), T('What you say is sent to an AI service to work out the command', 'Ulichosema hutumwa kwa huduma ya AI kuelewa amri'), s.smart !== false, function (v) { V.setSettings({ smart: v }); });
        tog(T('Help improve', 'Saidia kuboresha'), T('Remember phrases the assistant did not understand (stays on this phone)', 'Kumbuka maneno ambayo msaidizi hakuelewa (yanabaki kwenye simu hii)'), s.logUnheard, function (v) { V.setSettings({ logUnheard: v }); });
        grp(T('Words I correct', 'Maneno ninayosahihisha'));
        var form = el('div', { class: 'nv-row' }), css = 'flex:1;min-width:0;padding:10px;font:inherit;border-radius:10px;border:1px solid var(--nv-line);background:var(--nv-surf);color:var(--nv-fg)';
        var h = el('input', { type: 'text', style: css, placeholder: T('Voice hears…', 'Sauti husikia…') }), mm = el('input', { type: 'text', style: css, placeholder: T('I mean…', 'Namaanisha…') }), add = el('button', { class: 'nv-btn', type: 'button', style: 'flex:0 0 auto;min-width:70px' }, T('Add', 'Ongeza'));
        add.onclick = function () { if (V.addCorrection(h.value, mm.value)) buildSettings(); };
        form.appendChild(h); form.appendChild(mm); form.appendChild(add); setBox.appendChild(form);
        V.getCorrections().forEach(function (c) { var l = lab(c.heard + ' → ' + c.meant), x = el('button', { class: 'nv-chip', type: 'button' }, T('Remove', 'Ondoa')); x.onclick = function (ev) { ev.preventDefault(); V.removeCorrection(c.heard); buildSettings(); }; l.appendChild(x); });
        if (debugOn()) {
          grp(T('Developer', 'Msanidi'));
          var cp = el('button', { class: 'nv-btn', type: 'button', style: 'width:100%;margin-top:6px' }, T('Copy not-understood phrases', 'Nakili maneno yasiyoeleweka'));
          cp.onclick = function () { try { var N = root.NecpraVoiceNLU, list = N ? N.getUnheard().map(function (x) { return x.t; }).join('\n') : ''; if (root.navigator.clipboard) root.navigator.clipboard.writeText(list || '(none yet)'); cp.textContent = T('Copied', 'Imenakiliwa'); } catch (_) {} };
          setBox.appendChild(cp);
        }
      }
      function sample() { V.speak(T('Hello, I am your NECPRA assistant.', 'Habari, mimi ni msaidizi wako wa NECPRA.'), { force: true }); }
      gear.onclick = function () {
        var open = setBox.hasAttribute('hidden');
        if (open) { buildSettings(); setBox.removeAttribute('hidden'); mainBox.setAttribute('hidden', 'hidden'); gear.textContent = '✕'; gear.setAttribute('aria-label', T('Close settings', 'Funga mipangilio')); }
        else { setBox.setAttribute('hidden', 'hidden'); mainBox.removeAttribute('hidden'); gear.textContent = '⚙'; gear.setAttribute('aria-label', T('Voice settings', 'Mipangilio ya sauti')); }
        gear.setAttribute('aria-expanded', String(open));
      };

      var lastActivity = 0, raf = 0, reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches, slowT = 0;
      function paint() {
        var active = now() - lastActivity < 700 && V.state() === 'listening', listening = V.state() === 'listening';
        for (var i = 0; i < bars.length; i++) { var h = active ? 6 + Math.abs(Math.sin(now() / 120 + i * 0.7)) * 30 * (0.4 + Math.random() * 0.6) : (listening ? 6 + (Math.sin(now() / 500 + i) + 1) * 2 : 4); bars[i].style.height = (reduced ? (active ? 20 : 6) : h) + 'px'; }
        raf = root.requestAnimationFrame(paint);
      }
      function now() { return Date.now(); }
      raf = root.requestAnimationFrame(paint);
      // never sit on "Getting ready…" forever: after 4 s say what is probably wrong
      slowT = root.setTimeout(function () { if (V.state() === 'requesting' && !message.textContent) message.textContent = T('Waiting for the microphone. If nothing happens, allow microphone access for this app in your phone settings.', 'Inasubiri kipaza sauti. Kama hakuna kinachotokea, ruhusu kipaza sauti kwa programu hii kwenye mipangilio ya simu.'); }, 4000);

      var offs = [];
      offs.push(V.on('state', function (e) { st.setAttribute('data-s', e.state); sh.setAttribute('data-s', e.state); st.textContent = STATE_LABEL(e.state); if (e.state !== 'requesting' && !/Restored|Maneno yako ya awali/.test(message.textContent)) message.textContent = ''; if (e.state === 'listening') { announce(T('Listening. Speak now.', 'Inasikiliza. Ongea sasa.')); } }));
      offs.push(V.on('text', function (e) {
        lastActivity = now(); txt.textContent = '';
        e.segments.forEach(function (sg, i) { var s = el('span', sg.uncertain ? { class: 'nv-u', title: T('Unclear', 'Haijaeleweka') } : {}, (i ? ' ' : '') + sg.text); txt.appendChild(s); });
        if (e.interim) txt.appendChild(el('span', { class: 'nv-i' }, (e.segments.length ? ' ' : '') + e.interim)); txt.scrollTop = txt.scrollHeight;
      }));
      var recovered = V.getRecovery(); if (recovered && recovered.text && o.offerRecovery !== false) { txt.textContent = recovered.text; message.textContent = T('Restored your earlier words. Keep speaking to add more.', 'Maneno yako ya awali yamerudishwa. Endelea kusema kuongeza.'); }

      var closed = false;
      function close(result) {
        if (closed) return; closed = true; root.clearTimeout(slowT); root.cancelAnimationFrame(raf); offs.forEach(function (f) { f(); }); doc.removeEventListener('keydown', key, true); ov.remove(); sheetOpen = false;
        if (prev && prev.focus) try { prev.focus(); } catch (_) {} resolve(result);
      }
      function focusables() { return Array.prototype.slice.call(sh.querySelectorAll('button,select,input,textarea')).filter(function (x) { return !x.disabled && !x.hidden && !x.closest('[hidden]'); }); }
      function key(e) { if (e.key === 'Escape') { e.preventDefault(); V.cancel(); } else if (e.key === 'Tab') { var f = focusables(), i = f.indexOf(doc.activeElement); e.preventDefault(); if (f.length) f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); } }
      doc.addEventListener('keydown', key, true);
      bFinish.onclick = function () { V.finish('manual'); }; bRepeat.onclick = function () { V.repeatLast().then(function (ok) { if (!ok) announce(T('Nothing to repeat.', 'Hakuna cha kurudia.')); }); };
      bFinish.focus();

      var aborted = false;
      function abortBeforeStart() { aborted = true; V.cancelSpeech(); close({ ok: false, cancelled: true, reason: 'cancelled', transcript: '', segments: [], uncertain: [] }); }
      bCancel.onclick = function () { if (V.isListening()) V.cancel(); else abortBeforeStart(); };
      // The prompt is spoken BEFORE the microphone opens, so the phone never transcribes its own voice. It must never make the person wait: the
      // assistant panel speaks nothing first (the prompt is on screen), and any other spoken prompt is cut after 2.5 s so the microphone opens.
      var pre = (o.silentPrompt || !(o.spokenPrompt || o.prompt)) ? Promise.resolve(false) : Promise.race([V.speak(o.spokenPrompt || o.prompt), new Promise(function (r) { root.setTimeout(function () { r(false); }, 2500); })]).then(function (x) { V.cancelSpeech(); return x; });
      var listenGen = 0;
      function runListen(first) {
        var gen = ++listenGen, p0 = first ? pre : Promise.resolve(false);
        if (!first) V.cancelSpeech();
        p0.then(function () {
          if (aborted) return { ok: false, cancelled: true, transcript: '', segments: [], uncertain: [] };
          if (typing && first) return { ok: false, cancelled: true, transcript: '', segments: [], uncertain: [] };
          return V.start({ mode: mode, lang: o.lang, pauseMs: o.pauseMs, autoFinish: o.autoFinish });
        }).then(function (r) {
          if (gen !== listenGen) return;
          if (aborted) return;
          if (typing && r.cancelled && !chipPick) { st.setAttribute('data-s', 'idle'); sh.setAttribute('data-s', 'idle'); st.textContent = T('Type your request', 'Andika ombi lako'); return; }
        V.cancelSpeech();
        if (chipPick) return close(typedResult(chipPick));   // the person tapped a suggestion instead of speaking
        if (r.ok) return close(r);
        if (r.cancelled) return close(r);
        // failure: keep the sheet open so nothing is lost, explain, and offer retry or use of the partial text
        closed = false; message.textContent = r.message || T('No speech was heard.', 'Hakuna sauti iliyosikika.'); announce(message.textContent); V.speak(message.textContent);
        st.setAttribute('data-s', 'error'); sh.setAttribute('data-s', 'error'); st.textContent = STATE_LABEL('error'); root.cancelAnimationFrame(raf); bRepeat.hidden = false; bRepeat.removeAttribute('hidden');
        if ((mode === 'command' && !o.assistant) || r.error === 'offline' || r.error === 'offline-nopack' || r.error === 'network' || r.error === 'unsupported') {   // typed fallback: commands still work with no speech service / no internet
          var tRow = el('div', { class: 'nv-row' }), tIn = el('input', { type: 'text', class: 'nv-typed', 'aria-label': T('Type your command', 'Andika amri yako'), placeholder: T('Or type your command, e.g. open wallet', 'Au andika amri, mfano fungua wallet'), style: 'flex:1;min-width:0;padding:12px 14px;font:inherit;border-radius:12px;border:1px solid var(--nv-line);background:var(--nv-surf);color:var(--nv-fg)' }), tGo = el('button', { class: 'nv-btn pri', type: 'button', style: 'flex:0 0 auto;min-width:72px' }, T('Go', 'Nenda'));
          var goTyped = function () { var v = tIn.value.trim(); if (!v) return; closed = false; close(Object.assign({}, r, typedResult(v))); };
          tGo.onclick = goTyped; tIn.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); goTyped(); } };
          tRow.appendChild(tIn); tRow.appendChild(tGo); mainBox.appendChild(tRow);
        }
        bFinish.textContent = r.transcript ? T('Use what I heard', 'Tumia nilichosikia') : T('Close', 'Funga'); bRepeat.textContent = T('Try again', 'Jaribu tena');
        bFinish.onclick = function () { closed = false; close(r.transcript ? Object.assign({}, r, { ok: true, reason: 'partial-accepted', partial: true }) : r); };
        bCancel.onclick = function () { V.clearRecovery(); close(Object.assign({}, r, { cancelled: true })); };
        bRepeat.onclick = function () { V.clearRecovery(); closed = true; root.clearTimeout(slowT); ov.remove(); sheetOpen = false; doc.removeEventListener('keydown', key, true); offs.forEach(function (f) { f(); }); capture(Object.assign({}, o, { offerRecovery: false })).then(function (x) { resolve(r.transcript && x && x.ok ? Object.assign({}, x, { transcript: (r.transcript + ' ' + x.transcript).trim() }) : x); }); };
      });
      }
      runListen(true);
    });
  }


  /* ───────── choose one of several (e.g. two contacts named Mary) ───────── */
  function choose(o) {
    return new Promise(function (resolve) {
      var prev = doc.activeElement, ov = el('div', { class: 'nv-ov', role: 'presentation' }), sh = el('div', { class: 'nv-sheet', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-ct' });
      sh.appendChild(el('h2', { class: 'nv-title', id: 'nv-ct' }, o.title)); var msgEl = el('div', { class: 'nv-msg', role: 'alert' }), btns = [];
      o.options.forEach(function (x, i) { var b = el('button', { class: 'nv-btn', type: 'button', style: 'display:block;width:100%;margin-top:10px;text-align:left;padding:10px 14px' }, (i + 1) + '. ' + x.label + (x.sub ? ' — ' + x.sub : '')); b.onclick = function () { end(i); }; btns.push(b); sh.appendChild(b); });
      sh.appendChild(msgEl); var row = el('div', { class: 'nv-row' }), no = el('button', { class: 'nv-btn', type: 'button' }, T('Cancel', 'Ghairi')); row.appendChild(no);
      var vb = null; if (o.voiceAnswer) { vb = el('button', { class: 'nv-btn pri', type: 'button' }, '🎤 ' + T('Answer by voice', 'Jibu kwa sauti')); row.appendChild(vb); }
      sh.appendChild(row); ov.appendChild(sh); doc.body.appendChild(ov);
      function end(v) { doc.removeEventListener('keydown', key, true); V.cancelSpeech(); ov.remove(); if (prev && prev.focus) try { prev.focus(); } catch (_) {} resolve(v); }
      var all = btns.concat([no]).concat(vb ? [vb] : []);
      function key(e) { if (e.key === 'Escape') { e.preventDefault(); end(-1); } if (e.key === 'Tab') { var i = all.indexOf(doc.activeElement); e.preventDefault(); all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus(); } }
      doc.addEventListener('keydown', key, true); no.onclick = function () { end(-1); };
      var asking = false;
      function ask() { if (asking) return; asking = true; V.cancelSpeech(); o.voiceAnswer().then(function (t) { asking = false; if (!t) return; var idx = root.NecpraVoiceIntents ? root.NecpraVoiceIntents.parseChoice(t, o.options) : -1; if (idx >= 0) end(idx); else { msgEl.textContent = T('I did not catch which one. Say the number or full name, or tap.', 'Sikupata ni yupi. Sema namba au jina kamili, au bonyeza.'); V.speak(msgEl.textContent); } }); }
      if (vb) vb.onclick = ask; btns[0] && btns[0].focus();
      var say = o.title + '. ' + o.options.map(function (x, i) { return (i + 1) + ', ' + x.label + (x.sub ? ', ' + x.sub : ''); }).join('. ');
      V.speak(say).then(function () { if (vb && V.getSettings().handsFree && ov.isConnected) ask(); });
    });
  }

  /* ───────── review a dictated message before sending: edit, re-dictate, add, cancel, send ───────── */
  function confirmMessage(o) {
    return new Promise(function (resolve) {
      var prev = doc.activeElement, ov = el('div', { class: 'nv-ov', role: 'presentation' }), sh = el('div', { class: 'nv-sheet', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-mt' });
      sh.appendChild(el('h2', { class: 'nv-title', id: 'nv-mt' }, T('Send to ', 'Tuma kwa ') + o.to + '?'));
      var ta = el('textarea', { class: 'nv-text', 'aria-label': T('Message text. You can edit it.', 'Maandishi ya ujumbe. Unaweza kuyahariri.'), rows: '4', style: 'width:100%;box-sizing:border-box;font:inherit;font-size:1.3rem' }); ta.value = o.text; sh.appendChild(ta);
      var note = el('div', { class: 'nv-msg', role: 'status' }, o.note || ''); sh.appendChild(note);
      var row = el('div', { class: 'nv-row' }); function B(t, cls, fn) { var b = el('button', { class: 'nv-btn' + (cls ? ' ' + cls : ''), type: 'button' }, t); b.onclick = fn; row.appendChild(b); return b; }
      var bSend = B(T('Send', 'Tuma'), 'pri', function () { end({ action: 'send', text: ta.value.trim() }); });
      B(T('Add more', 'Ongeza'), '', function () { end({ action: 'append', text: ta.value.trim() }); }); B(T('Dictate again', 'Sema upya'), '', function () { end({ action: 'redo', text: '' }); }); var bNo = B(T('Cancel', 'Ghairi'), '', function () { end({ action: 'cancel', text: '' }); });
      var vb = o.voiceAnswer ? B('🎤 ' + T('Answer by voice', 'Jibu kwa sauti'), '', function () { ask(); }) : null;
      sh.appendChild(row); ov.appendChild(sh); doc.body.appendChild(ov);
      function end(v) { doc.removeEventListener('keydown', key, true); V.cancelSpeech(); ov.remove(); if (prev && prev.focus) try { prev.focus(); } catch (_) {} resolve(v); }
      var all = [ta, bSend].concat(Array.prototype.slice.call(row.querySelectorAll('button')).slice(1));
      function key(e) { if (e.key === 'Escape') { e.preventDefault(); end({ action: 'cancel', text: '' }); } if (e.key === 'Tab') { var i = all.indexOf(doc.activeElement); e.preventDefault(); all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus(); } }
      doc.addEventListener('keydown', key, true);
      var asking = false;
      function ask() {
        if (asking) return; asking = true; V.cancelSpeech();
        o.voiceAnswer().then(function (t) {
          asking = false; if (!t) return; var a = root.NecpraVoiceIntents ? root.NecpraVoiceIntents.parseConfirmAnswer(t) : { action: 'unknown' };
          if (a.action === 'send') end({ action: 'send', text: ta.value.trim() });
          else if (a.action === 'cancel') end({ action: 'cancel', text: '' });
          else if (a.action === 'redo') end({ action: 'redo', text: '' });
          else if (a.action === 'append') { ta.value = (ta.value.trim() + ' ' + a.text).trim(); note.textContent = T('Added. Now: ', 'Imeongezwa. Sasa: ') + ta.value; V.speak(ta.value).then(function () { if (V.getSettings().handsFree && ov.isConnected) ask(); }); }
          else if (a.action === 'replace') { ta.value = a.text; note.textContent = T('Changed. Now: ', 'Imebadilishwa. Sasa: ') + ta.value; V.speak(ta.value).then(function () { if (V.getSettings().handsFree && ov.isConnected) ask(); }); }
          else { note.textContent = T('Say: send, add …, change it to …, start again, or cancel.', 'Sema: tuma, ongeza …, badilisha iwe …, anza upya, au ghairi.'); V.speak(note.textContent); }
        });
      }
      bSend.focus();
      // Read it back (respects the "speak replies" setting). Voice answer only starts on its own in Hands-Free mode; otherwise the user taps Answer by voice.
      V.speak(T('Message to ', 'Ujumbe kwa ') + o.to + '. ' + o.text + '. ' + T('Say send, add, change it to, start again, or cancel.', 'Sema tuma, ongeza, badilisha iwe, anza upya, au ghairi.')).then(function () { if (vb && V.getSettings().handsFree && ov.isConnected) ask(); });
    });
  }

  /* ───────── not understood: let the person fix the words, run them, and remember the fix ───────── */
  function askMeant(heard) {
    return new Promise(function (resolve) {
      var ov = el('div', { class: 'nv-ov', role: 'presentation' }), sh = el('div', { class: 'nv-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-fx' });
      var guess = V.suggest(heard);
      sh.appendChild(el('h2', { class: 'nv-title', id: 'nv-fx' }, T('Did I hear you wrong?', 'Je, nilisikia vibaya?')));
      sh.appendChild(el('p', { class: 'nv-prompt' }, T('I heard “', 'Nimesikia “') + heard + '”. ' + (guess ? T('Did you mean this? Edit if needed.', 'Ulimaanisha hivi? Hariri ikihitajika.') : T('Correct the words and run again.', 'Sahihisha maneno kisha uendeshe tena.'))));
      var ta = el('textarea', { class: 'nv-text', rows: '2', 'aria-label': T('What you meant', 'Ulichomaanisha'), style: 'margin-top:10px;font:inherit' }); ta.value = guess || heard; sh.appendChild(ta);
      var l = el('label', { style: 'display:flex;gap:8px;align-items:center;margin-top:10px;font-weight:600' }), c = el('input', { type: 'checkbox' }); c.checked = true; l.appendChild(c); l.appendChild(el('span', {}, T('Remember this correction', 'Kumbuka sahihisho hili'))); sh.appendChild(l);
      var row = el('div', { class: 'nv-row' }), no = el('button', { class: 'nv-btn', type: 'button' }, T('Cancel', 'Ghairi')), yes = el('button', { class: 'nv-btn pri', type: 'button' }, T('Run', 'Endesha'));
      row.appendChild(no); row.appendChild(yes); sh.appendChild(row); ov.appendChild(sh); doc.body.appendChild(ov);
      function end(v) { doc.removeEventListener('keydown', key, true); ov.remove(); resolve(v); }
      function key(e) { if (e.key === 'Escape') { e.preventDefault(); end(null); } }
      doc.addEventListener('keydown', key, true); no.onclick = function () { end(null); };
      yes.onclick = function () { var v = ta.value.trim(); if (!v || v === heard) return end(null); if (c.checked) V.learn(heard, v); end(v); };
      ta.focus();
    });
  }
  V.on('corrected', function (e) { announce(T('I heard “' + e.heard + '”. Using “' + e.used + '”.', 'Nimesikia “' + e.heard + '”. Natumia “' + e.used + '”.')); });

  /* ───────── global entry point: one mic for the whole app ───────── */
  var fab = null;
  // After the first spoken command works, offer Hands-Free ONCE so the user never has to tap the mic again (it shows its own consent dialog).
  function offerHandsFree() {
    try {
      var HF = root.NecpraHandsFree; if (!HF || HF.isOn() || V.getSettings().handsFree) return;
      if (root.localStorage.getItem('necpra_hf_offered')) return; root.localStorage.setItem('necpra_hf_offered', '1');
      setTimeout(function () { HF.enable(); }, 1200);
    } catch (_) {}
  }
  function openGlobal() {
    return capture({ mode: 'command', autoFinish: true, assistant: true, silentPrompt: true, title: T('NECPRA Assistant', 'Msaidizi wa NECPRA'), prompt: T('Hi! Speak now, or type below. How can I help?', 'Habari! Ongea sasa, au andika hapa chini. Nikusaidie vipi?') })
      .then(function (r) {
        if (!r.ok || !r.transcript) return r;
        V.audit('voice.transcript', { module: 'global', outcome: 'captured', lang: r.lang, durationMs: r.durationMs, chars: r.transcript.length });
        // If screens are still booting, a command can fail only because its screen is not ready yet. Wait for the warm-up
        // (max ~5s) and try once more before ever saying "could not match".
        var waitWarm = function () { return new Promise(function (res) { var end = Date.now() + 5000; (function poll() { if (root.__modulesWarmed === true || Date.now() > end) return res(); setTimeout(poll, 300); })(); }); };
        // FIX (NO SIGN OF LIFE): a screen that never answers a forwarded command is waited for a long time (it may be asking the person a
        // question). If nothing is being said or heard and there is still no result after 6s, show that the command was received.
        var slowT = setTimeout(function () { try { if (!V.isListening() && !V.isSpeaking()) announce(T('Still working on it…', 'Bado nafanya kazi…')); } catch (_) {} }, 6000);
        return V.dispatch(r).then(function (d0) {
          if (d0.handled || root.__modulesWarmed === true || root.__modulesWarmed === undefined && !root.__modulesWarmupStarted) return d0;
          return waitWarm().then(function () { return V.dispatch(Object.assign({}, r, { __understood: false })); });
        }).then(function (d) { clearTimeout(slowT); return d; }, function (e) { clearTimeout(slowT); throw e; }).then(function (d) {
          if (!d.handled) {
            var hs = contextHints(), heard = String(r.transcript || '').slice(0, 80);
            var m = T('I heard “' + heard + '”, but I can’t do that yet. Try: ' + hs.join(', ') + '.', 'Nimesikia “' + heard + '”, lakini siwezi kufanya hilo bado. Jaribu: ' + hs.join(', ') + '.');
            V.audit('voice.unmatched', { module: pageKey() || 'global', outcome: 'unmatched', lang: r.lang });
            announce(m); V.speak(T('Sorry, I could not do that. Try: ' + hs.join(', ') + '.', 'Samahani, sijaweza kufanya hilo. Jaribu: ' + hs.join(', ') + '.'));
          }
          if (!d.handled && !V.getSettings().handsFree) {
            return askMeant(String(r.transcript)).then(function (fixed) {
              if (!fixed) return Object.assign({}, r, { handled: false });
              return V.dispatch(Object.assign({}, r, { transcript: fixed, alternatives: [] })).then(function (d2) { if (!d2.handled) announce(T('I still cannot do that.', 'Bado siwezi kufanya hilo.')); return Object.assign({}, r, { transcript: fixed, handled: d2.handled }); });
            });
          }
          offerHandsFree();
          return Object.assign({}, r, { handled: d.handled });
        });
      });
  }
  function mountFab(o) {
    o = o || {}; if (fab) return fab; fab = el('button', { class: 'nv-fab', type: 'button', style: (o.side === 'left' ? 'right:auto;left:16px;' : '') + (o.bottom ? 'bottom:' + o.bottom + ';' : ''), 'aria-label': T('NECPRA assistant. Tap to speak or type.', 'Msaidizi wa NECPRA. Bonyeza kuongea au kuandika.'), title: T('Ask NECPRA', 'Uliza NECPRA') });
    fab.appendChild(avatarSvg());
    fab.onclick = function () { openGlobal(); }; doc.body.appendChild(fab);
    // Keyboard / switch-access activation: Alt+V. (TalkBack and Voice Access can also tap the labelled button by name.)
    doc.addEventListener('keydown', function (e) { if (e.altKey && (e.key === 'v' || e.key === 'V') && !V.isListening()) { e.preventDefault(); openGlobal(); } });
    return fab;
  }
  function unmountFab() { if (fab) { fab.remove(); fab = null; } }

  root.NecpraVoiceUI = { contextHints: contextHints, capture: capture, dialog: dialog, choose: choose, confirmMessage: confirmMessage, openGlobal: openGlobal, mountFab: mountFab, unmountFab: unmountFab, announce: announce, T: T, el: el };
})(typeof window !== 'undefined' ? window : globalThis);