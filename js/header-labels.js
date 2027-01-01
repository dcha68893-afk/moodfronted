/* header-labels.js — (1) one consistent line-icon set in place of emoji used as button/menu icons; (2) captions under header icons. */
(function () {
  'use strict';
  if (window.__necpraIcons) return;
  window.__necpraIcons = true;
  var P = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    pin: '<path d="M9 4h6l-1 6 4 4H6l4-4zM12 14v6"/>',
    clip: '<path d="M20 11l-8 8a5 5 0 0 1-7-7l8.500-8.500a3.500 3.500 0 0 1 5 5L10 17a2 2 0 0 1-3-3l8-8"/>',
    send: '<path d="M4 4l17 8-17 8 3-8zM7 12h14"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="3.500"/><path d="M2 20a7 7 0 0 1 14 0M16 5a3.500 3.500 0 0 1 0 6.500M18 14a6 6 0 0 1 4 6"/>',
    exit: '<path d="M10 4H5v16h5M14 8l4 4-4 4M9 12h9"/>',
    apps: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14a5 5 0 0 0 8 0M9 9v1M15 9v1"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.500-2"/>',
    map: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.500"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    reply: '<path d="M10 7l-6 5 6 5v-3c5 0 8 1 10 5 0-6-4-9-10-9z"/>',
    forward: '<path d="M14 7l6 5-6 5v-3c-5 0-8 1-10 5 0-6 4-9 10-9z"/>',
    archive: '<path d="M4 4h16v4H4zM5 8v12h14V8M10 12h4"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.500" cy="10" r="1.500"/><path d="M21 16l-5-5-8 8"/>',
    file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
    folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
    cart: '<path d="M3 4h2l2 12h11l2-8H6"/><circle cx="9" cy="20" r="1"/><circle cx="17" cy="20" r="1"/>',
    store: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5"/>',
    bag: '<path d="M5 8h14l-1 13H6zM9 10V6a3 3 0 0 1 6 0v4"/>',
    box: '<path d="M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10"/>',
    wallet: '<path d="M4 6h14v3M4 6v13h17V9H4M16 14h2"/>',
    home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
    chart: '<path d="M4 20h16M7 20v-7M12 20V5M17 20v-10"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v1"/>',
    alert: '<path d="M12 4l10 17H2zM12 10v5M12 18v.500"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>',
    link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
    check: '<path d="M5 13l4 4L19 7"/>',
    wait: '<path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/>',
    star: '<path d="M12 3l2.600 5.600 6 .700-4.500 4.100 1.200 6-5.300-3-5.300 3 1.200-6L3.400 9.300l6-.700z"/>',
    bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    muted: '<path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6"/>', sound: '<path d="M4 9h4l5-4v14l-5-4H4zM17 8a6 6 0 0 1 0 8"/>',
    ticket: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10"/>',
    down: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
    phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
    flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
    cloud: '<path d="M7 18a5 5 0 0 1 0-10 6 6 0 0 1 11 2 4 4 0 0 1-1 8z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
    mark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    megaphone: '<path d="M3 10v4h4l10 5V5L7 10zM20 9v6"/>',
    tag: '<path d="M3 3h8l10 10-8 8L3 11zM7.500 7.500v.100"/>',
    pad: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10v5M4.500 12.500h5M16 11v.100M19 14v.100"/>',
    book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3 11v1h6v-1a6 6 0 0 0-3-11z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.500 3 14.500 0 18M12 3c-3 3.500-3 14.500 0 18"/>',
    play: '<path d="M8 5l11 7-11 7z"/>', prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
    heart: '<path d="M12 20s-8-5-8-11a4.500 4.500 0 0 1 8-2.500A4.500 4.500 0 0 1 20 9c0 6-8 11-8 11z"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>'
  };
  var G = {'🔍':'search','🔎':'search','📌':'pin','📎':'clip','➤':'send','←':'back','×':'close','✕':'close','✖':'close','＋':'plus','↻':'refresh','🔄':'refresh','✎':'edit','✏':'edit','📝':'edit','🗑':'trash','⚙':'gear','⏱':'timer','👤':'user','👥':'users','⎋':'exit','🚪':'exit','☷':'apps','☺':'smile','📷':'camera','📸':'camera','🎤':'mic','🎙':'mic','🔔':'bell','🔒':'lock','🔐':'lock','🔓':'unlock','📍':'map','💬':'chat','↩':'reply','↪':'forward','🗄':'archive','🖼':'image','📄':'file','📁':'folder','📂':'folder','🛒':'cart','🏪':'store','🛍':'bag','📦':'box','💰':'wallet','💳':'wallet','👛':'wallet','🏠':'home','📊':'chart','ℹ':'info','⚠':'alert','🚫':'ban','🔗':'link','📋':'copy','✓':'check','✔':'check','✅':'check','☑':'check','❌':'close','➕':'plus','⌕':'search','✍':'edit','🔧':'gear','🧹':'trash','📱':'phone','📲':'phone','⏳':'wait','⏰':'timer','✨':'star','⭐':'star','⚡':'bolt','⏸':'pause','⏹':'stop','👁':'eye','🔇':'muted','🔊':'sound','🎟':'ticket','⬇':'down','⇩':'down','📥':'down','💾':'down','🛡':'shield','🚩':'flag','⚑':'flag','☁':'cloud','🎯':'target','🔖':'mark','📢':'megaphone','🏷':'tag','🎮':'pad','📚':'book','💡':'bulb','🌐':'globe','🎥':'video','▶':'play','‹':'prev','›':'next','♡':'heart','★':'star','♥':'heart','📈':'chart','💸':'wallet','↗':'forward','➦':'forward'};
  // Only controls and icon slots are touched. Emoji pickers, reactions, stickers, messages and game boards are content and stay as they are.
  var TARGET = 'button,[role="button"],[role="menuitem"],[class*="icon"],[class*="-ico"],.ic,[class*="menu-item"],[class*="menu"] > div,[class*="action"] > div';
  var SKIP = '[id*="moji"],[class*="moji"],[data-emoji],[data-sticker],[id*="eact"],[class*="eact"],[id*="ticker"],[class*="ticker"],[class*="bubble"],[class*="msg-text"],[class*="message-content"],[class*="board"],[class*="game"],[contenteditable="true"],textarea';
  // Headings, rows and tiles too, but never text that a person wrote (names, previews, bios, messages).
  var TEXT = 'h1,h2,h3,h4,h5,label,summary,th,legend,p,b,strong,span,div';
  var OWN = '[class*="name"],[class*="preview"],[class*="bio"],[class*="msg"],[class*="message"],[class*="caption"],[class*="comment"],[class*="status-text"],[class*="last"]';
  function upgrade(el) {
    var node = el.firstChild;
    while (node && node.nodeType === 3 && !node.nodeValue.trim()) node = node.nextSibling;
    if (!node || node.nodeType !== 3) return;
    var text = node.nodeValue.replace(/^\s+/, ''), ch = String.fromCodePoint(text.codePointAt(0)), name = G[ch];
    if (!name) return;
    var rest = text.slice(ch.length).replace(/^[\uFE0E\uFE0F]/, '').replace(/^\u2728\uFE0F?/, '');
    if (rest.trim() && !/^\s/.test(rest)) return;   // e.g. "×2" is a value, not an icon
    if (el.closest(SKIP) || (!el.matches(TARGET) && el.closest(OWN))) return;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'nx-ic' + (ch === '♥' ? ' nx-fill' : '')); svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = P[name];
    el.insertBefore(svg, node); node.nodeValue = rest;
    if (!rest.trim() && !el.hasAttribute('aria-label') && el.title) el.setAttribute('aria-label', el.title);
  }
  function run() { try { var list = document.querySelectorAll(TARGET + ',' + TEXT); for (var i = 0; i < list.length; i++) upgrade(list[i]); } catch (_) {} }
  var st = document.createElement('style');
  st.textContent = '.nx-ic{width:1.25em;height:1.25em;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;vertical-align:-.28em;flex:none;pointer-events:none}.nx-ic.nx-fill,[aria-label="Save"].active .nx-ic{fill:currentColor}.nx-fill{color:#ef4444}';
  (document.head || document.documentElement).appendChild(st);
  var t = null;
  function schedule() { if (t) return; t = setTimeout(function () { t = null; run(); }, 60); }
  function start() { run(); try { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* header-labels.js — show a small text label under every icon-only button in a module's top header.
 *
 * The Tools module labels its header actions ("Menu"); Chats, Status, Groups, Friends, Settings and Money showed bare icons,
 * so users had to guess what each one does. This adds the same kind of label to those headers without touching each
 * module's markup: any button inside the module's main header that contains only an icon/emoji gets a caption taken from its
 * own aria-label / title / data-label. Modal headers, dialogs, buttons that already have words, and buttons with no
 * accessible name are left alone. Re-runs when the header re-renders.
 */
(function () {
  'use strict';
  if (window.__headerLabels || (document.currentScript && document.currentScript.hasAttribute('data-icons-only'))) return;
  window.__headerLabels = true;

  var HEADER = 'header, .header, .top, .topbar, .top-bar, .toolbar, .app-header, .page-header, .module-header, .chat-header, .header-actions, [class*="header-icons"], [class*="topbar"], [class*="top-bar"]';
  var SKIP_ANCESTOR = '.modal, .modal-header, [role="dialog"], dialog, .conv-locked-header, .bubble, .message, .sheet, .popup, .menu-panel, nav.bottom, .mobile-nav-bar';

  function hasWords(el) {
    var clone = el.cloneNode(true);
    var junk = clone.querySelectorAll('.badge, [class*="badge"], [class*="count"], .hl-label, svg, i');
    for (var i = 0; i < junk.length; i++) junk[i].remove();
    return /[A-Za-z\u00C0-\u024F\u0400-\u04FF]{2,}/.test(clone.textContent || '');
  }
  function nameOf(el) {
    var n = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-label') || '';
    n = n.trim();
    return n && n.length <= 18 ? n : '';          // long tooltips make poor captions
  }
  function label(btn) {
    if (btn.dataset.hlDone) return;
    btn.dataset.hlDone = '1';
    if (btn.closest(SKIP_ANCESTOR)) return;
    if (btn.getAttribute('aria-hidden') === 'true' || btn.hidden) return;
    if (hasWords(btn)) return;
    var name = nameOf(btn);
    if (!name) return;
    var s = document.createElement('span');
    s.className = 'hl-label';
    s.textContent = name;
    s.setAttribute('aria-hidden', 'true');
    btn.appendChild(s);
    btn.classList.add('hl-has-label');
  }
  function run() {
    try {
      var heads = document.querySelectorAll(HEADER);
      for (var i = 0; i < heads.length; i++) {
        if (heads[i].closest(SKIP_ANCESTOR)) continue;
        var btns = heads[i].querySelectorAll('button, [role="button"], a.icon-btn');
        for (var j = 0; j < btns.length; j++) label(btns[j]);
      }
    } catch (_) {}
  }

  var st = document.createElement('style');
  st.textContent =
    '.hl-has-label{display:inline-flex !important;flex-direction:column;align-items:center;justify-content:center;gap:2px;height:auto !important;min-height:40px;padding-top:4px !important;padding-bottom:3px !important;line-height:1.1}' +
    '.hl-label{font-size:10px;font-weight:600;line-height:1.1;letter-spacing:.1px;white-space:nowrap;color:inherit;opacity:.78;pointer-events:none;max-width:64px;overflow:hidden;text-overflow:ellipsis}';
  (document.head || document.documentElement).appendChild(st);

  var t = null;
  function schedule() { if (t) return; t = setTimeout(function () { t = null; run(); }, 120); }
  function start() {
    run();
    try { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
