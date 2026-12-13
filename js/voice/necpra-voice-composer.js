/*! NECPRA Voice Composer (message.html). A microphone button in the message box plus the hooks Messenger voice uses.
 *  Voice never has its own send path: spoken words become TEXT in the same #composeInput a person types in, and sending
 *  is the same #sendBtn (so Confirm-before-send, typing indicators, E2E and offline queueing all behave identically). */
(function (root) {
  'use strict';
  var doc = root.document; if (!doc) return;
  function V() { return root.NecpraVoice; } function R() { return root.NecpraVoiceRemote; } function UI() { return root.NecpraVoiceUI; }
  function T(en, sw) { return UI() ? UI().T(en, sw) : en; }
  function box() { return doc.getElementById('composeInput'); }
  function sendBtn() { return doc.getElementById('sendBtn'); }
  function ready() { var b = box(); return !!(b && !b.disabled); }

  var lastBefore = null;
  /* Spoken punctuation and a few emoji words -> real characters, so a dictated message reads like a typed one.
   * "hello comma how are you question mark" -> "Hello, how are you?"   (English and Kiswahili: koma, nukta, alama ya kuuliza, mstari mpya...) */
  var PUNCT = [
    [/\s*\b(?:new paragraph|aya mpya)\b\s*/gi, '\n\n'], [/\s*\b(?:new line|next line|line break|mstari mpya)\b\s*/gi, '\n'],
    [/\s*\b(?:question mark|alama ya kuuliza)\b/gi, '?'], [/\s*\b(?:exclamation (?:mark|point)|alama ya mshangao)\b/gi, '!'],
    [/\s*\b(?:nukta mbili|colon)\b/gi, ':'], [/\s*\b(?:semi ?colon|nukta koma)\b/gi, ';'],
    [/\s*\b(?:full stop|period|nukta|kituo)\b/gi, '.'], [/\s*\b(?:comma|koma)\b/gi, ','],
    [/\b(?:smiley(?: face)?|smile emoji)\b/gi, '🙂'], [/\b(?:laughing emoji|laugh emoji|crying with laughter)\b/gi, '😂'], [/\b(?:thumbs up(?: emoji)?)\b/gi, '👍'],
    [/\b(?:heart emoji|red heart)\b/gi, '❤️'], [/\b(?:crying emoji|sad emoji)\b/gi, '😢'], [/\b(?:fire emoji)\b/gi, '🔥'], [/\b(?:clapping emoji|clap emoji)\b/gi, '👏']
  ];
  function formatDictation(text, before) {
    var t = String(text == null ? '' : text).replace(/[ \t]+/g, ' ').trim(); if (!t) return '';
    PUNCT.forEach(function (r) { t = t.replace(r[0], r[1]); });
    t = t.replace(/([,.;:!?])(?=[^\s\d\n,.;:!?)"'])/g, '$1 ').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\b(i)\b(?='|\s|$)/g, 'I').replace(/[ \t]{2,}/g, ' ').trim();
    t = t.replace(/(^|[.!?]\s+|\n)([a-z])/g, function (_, a, c) { return a + c.toUpperCase(); });
    if (before && /[.!?]\s*$/.test(before) && /^[a-z]/.test(t)) t = t.charAt(0).toUpperCase() + t.slice(1);
    return t;
  }
  function insertText(text, o) {
    var b = box(); if (!b || b.disabled) return false; text = (o && o.format) ? formatDictation(text, b.value) : String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); if (!text) return false;
    var cur = b.value, sep = cur && !/\s$/.test(cur) && !/^[,.;:!?\n]/.test(text) ? ' ' : ''; lastBefore = cur;
    if (!cur) text = text.charAt(0).toUpperCase() + text.slice(1);
    b.value = cur + sep + text;
    b.dispatchEvent(new Event('input', { bubbles: true })); // runs the page's own typing/auto-size listeners
    try { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } catch (_) {}
    return true;
  }
  function currentText() { var b = box(); return b ? b.value.trim() : ''; }
  function setText(t) { var b = box(); if (!b || b.disabled) return false; b.value = String(t == null ? '' : t); b.dispatchEvent(new Event('input', { bubbles: true })); return true; }
  function clear() { var b = box(); if (!b) return false; lastBefore = b.value; b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); try { b.focus(); } catch (_) {} return true; }

  function undo() { var b = box(); if (!b || b.disabled || lastBefore == null) return false; b.value = lastBefore; lastBefore = null; b.dispatchEvent(new Event('input', { bubbles: true })); try { b.focus(); } catch (_) {} return true; }
  function deleteLast(unit) {
    var b = box(); if (!b || b.disabled) return false; var cur = b.value; if (!cur.trim()) return false; lastBefore = cur;
    var t = cur.replace(/\s+$/, '');
    if (unit === 'sentence') { var body = t.replace(/[.!?]+$/, ''), i = Math.max(body.lastIndexOf('.'), body.lastIndexOf('!'), body.lastIndexOf('?'), body.lastIndexOf('\n')); t = i >= 0 ? body.slice(0, i + 1) + ' ' : ''; }
    else t = t.replace(/\S+$/, '').replace(/\s+$/, '') + (/\S+\s+\S+$/.test(cur.trim()) ? ' ' : '');
    b.value = t; b.dispatchEvent(new Event('input', { bubbles: true })); try { b.focus(); } catch (_) {} return true;
  }
  // Same pathway as tapping the send arrow.
  function sendNow() { var b = box(), s = sendBtn(); if (!b || !s || s.disabled || !b.value.trim()) return false; s.click(); return true; }
  // The chat panel renders a moment after openChat(); wait for a usable message box, then focus it so typing works immediately.
  function focusSoon(ms) {
    return new Promise(function (res) { var end = Date.now() + (ms || 5000); (function poll() { if (ready()) { try { box().focus(); } catch (_) {} return res(true); } if (Date.now() > end) return res(false); setTimeout(poll, 150); })(); });
  }

  var dictating = false;
  // Speak -> text -> into the message box. Never sends. Resolves {ok, text, cancelled, message}.
  function dictate(o) {
    o = o || {};
    if (dictating) return Promise.resolve({ ok: false, error: 'busy', message: V() ? V().message('busy') : '' });
    if (!R() || !ready()) return Promise.resolve({ ok: false, error: 'no-chat', message: T('Open a chat first.', 'Fungua mazungumzo kwanza.') });
    dictating = true; setMic(true);
    return R().capture({ mode: 'dictation', autoFinish: true, title: o.to ? T('Message to ', 'Ujumbe kwa ') + o.to : T('Message', 'Ujumbe'), prompt: T('Speak your message. It will appear in the message box; you can edit it before sending.', 'Sema ujumbe wako. Utaonekana kwenye kisanduku; unaweza kuuhariri kabla ya kutuma.') })
      .then(function (r) {
        dictating = false; setMic(false);
        if (!r || !r.ok || !r.transcript) return { ok: false, cancelled: !!(r && r.cancelled), message: r && r.message, transcript: r && r.transcript || '' };
        insertText(r.transcript, { format: true }); return { ok: true, text: r.transcript, uncertain: r.uncertain || [] };
      }, function () { dictating = false; setMic(false); return { ok: false, message: T('Voice failed.', 'Sauti imeshindwa.') }; });
  }

  var micEl = null;
  function setMic(on) { if (micEl) { micEl.setAttribute('aria-pressed', String(!!on)); micEl.style.background = on ? '#b91c1c' : ''; micEl.style.color = on ? '#fff' : ''; } }
  function mountMic() {
    var bar = doc.getElementById('composeBar'), send = sendBtn(); if (!bar || !send) return;
    var existing = doc.getElementById('nvMicBtn'); if (existing) { micEl = existing; return; }
    var ref = doc.getElementById('attachBtn') || send, b = doc.createElement('button');
    b.id = 'nvMicBtn'; b.type = 'button'; b.className = ref.className || ''; b.setAttribute('aria-label', T('Speak your message', 'Sema ujumbe wako')); b.title = T('Speak your message', 'Sema ujumbe wako'); b.setAttribute('aria-pressed', 'false');
    b.textContent = '🎤'; b.style.cssText = 'flex:none;border:0;background:transparent;font-size:20px;min-width:40px;min-height:40px;border-radius:50%;cursor:pointer;';
    b.addEventListener('click', function () { if (dictating) { try { V().finish('manual'); } catch (_) {} return; } dictate({}).then(function (r) { if (r.ok && V()) V().speak(T('Added. Tap send, or say send.', 'Imewekwa. Bonyeza tuma, au sema tuma.')); else if (r.message && !r.cancelled && V()) V().speak(r.message); }); });
    send.parentNode.insertBefore(b, send); micEl = b;
  }
  var mo = null, pending = 0;
  function watch() {
    if (mo || !root.MutationObserver) return;
    mo = new MutationObserver(function () { if (pending) return; pending = setTimeout(function () { pending = 0; try { mountMic(); } catch (_) {} }, 60); }); // the chat panel is re-rendered on every chat switch
    mo.observe(doc.body || doc.documentElement, { childList: true, subtree: true }); mountMic();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', watch); else watch();

  root.NecpraVoiceComposer = { formatDictation: formatDictation, undo: undo, deleteLast: deleteLast, insertText: insertText, currentText: currentText, setText: setText, clear: clear, sendNow: sendNow, focusSoon: focusSoon, dictate: dictate, isReady: ready, _mount: mountMic };
})(typeof window !== 'undefined' ? window : globalThis);
