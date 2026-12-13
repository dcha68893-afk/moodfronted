/*! NECPRA Voice Settings (settings.html). Open a settings section, read a setting, flip an on/off switch, change a drop-down.
 *  It only ever clicks the screen's own controls, so validation, saving and syncing behave exactly as when touched.
 *  Safety: security, backup, sessions, PIN, password and account deletion are NEVER changed by voice, and privacy switches ask first. */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, UI = root.NecpraVoiceUI, R = root.NecpraVoiceRemote, I = root.NecpraVoiceIntents;
  if (!V || !UI || !R || !I) return;
  var T = UI.T, doc = root.document, busy = false;
  var SECTIONS = { profile: /profile|wasifu/, security: /security|usalama/, privacy: /privacy|faragha/, chat: /chats?|mazungumzo/, friends: /friends?|marafiki/, groups: /groups?|vikundi/, status: /status|hali/, notifications: /notifications?|arifa/, appearance: /appearance|theme|mwonekano/, storage: /storage|data usage|hifadhi/, mood: /mood/, advanced: /advanced|ya juu/, backup: /backup|chelezo/, help: /^(?:help|help center|msaada)$/, 'contact-us': /^(?:contact|contact us|wasiliana nasi)$/, terms: /^(?:terms|terms of service|terms and conditions|masharti)$/, danger: /danger|delete account|futa akaunti/ };
  var LABEL = { profile: 'Profile', security: 'Security', privacy: 'Privacy', chat: 'Chats', friends: 'Friends', groups: 'Groups', status: 'Status', notifications: 'Notifications', appearance: 'Appearance', storage: 'Storage', mood: 'Mood', advanced: 'Advanced', backup: 'Backup', help: 'Help', 'contact-us': 'Contact us', terms: 'Terms', danger: 'Danger zone' };
  var BLOCKED = /(two.?factor|2fa|password|passcode|\bpin\b|passkey|biometric|fingerprint|encrypt|backup|restore|session|linked device|logout|log out|sign out|delete|account deactivat\w*|deactivate (?:my )?account|block|recovery|encryption key|private key|recovery key)/i;
  var SEARCH_ORDER = ['profile', 'chat', 'privacy', 'notifications', 'appearance', 'friends', 'groups', 'status', 'storage', 'mood', 'advanced'];
  var SEARCH_SAFE = { profile: 1, chat: 1, privacy: 1, notifications: 1, appearance: 1, friends: 1, groups: 1, status: 1, storage: 1, mood: 1, advanced: 1 };

  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function q(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function say(en, sw) { var m = T(en, sw); UI.announce(m); return V.speak(m); }
  function ask(prompt) { return function () { return R.capture({ mode: 'command', prompt: prompt, spokenPrompt: prompt }).then(function (r) { return r && r.ok ? r.transcript : ''; }); }; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function norm(s) { return I.norm(s); }
  function activeSection() { var a = q('.menu-item.active'); return a ? a.getAttribute('data-section') : ''; }
  async function openSection(id) {
    var m = doc.getElementById('menu-' + id) || q('.menu-item[data-section="' + id + '"]'); if (!m) return false;
    if (activeSection() !== id) { m.click(); await sleep(450); }
    return true;
  }
  function items() {
    return qa('.setting-item').map(function (el) {
      var l = q('.setting-label', el), cb = q('input[type="checkbox"]', el), sel = q('select', el);
      return { el: el, label: clean(l && l.textContent), desc: clean((q('.setting-description', el) || {}).textContent), cb: cb, sel: sel };
    }).filter(function (x) { return x.label && (x.cb || x.sel); });
  }
  var SYN = { 'blue ticks': 'read receipts', 'blue tick': 'read receipts', 'seen ticks': 'read receipts', 'typing status': 'typing indicators', 'typing indicator': 'typing indicators', 'typing': 'typing indicators', 'message times': 'timestamps', 'message time': 'timestamps', 'time stamps': 'timestamps', 'autocorrect': 'auto correct', 'auto correction': 'auto correct', 'dnd': 'do not disturb', 'silent mode': 'do not disturb', 'quiet mode': 'do not disturb', 'vibrate': 'notification vibration', 'vibration': 'notification vibration', 'sound': 'notification sound', 'sounds': 'notification sound', 'notification sounds': 'notification sound', 'ringtone': 'notification sound', 'alerts': 'enable notifications', 'notifications': 'enable notifications', 'mood sharing': 'share mood status', 'share mood': 'share mood status', 'mood detection': 'auto mood detection', 'online status': 'show online status', 'online': 'show online status', 'invite links': 'group invite links', 'status replies': 'allow replies', 'replies': 'allow replies', 'enter key to send': 'enter to send', 'enter key': 'enter to send', 'previews': 'message previews', 'preview': 'message previews', 'animation': 'animations', 'compact': 'compact mode', 'developer': 'developer mode', 'debug': 'debug logging', 'logging': 'debug logging', 'performance': 'performance mode', 'data saving': 'data saver', 'save data': 'data saver', 'auto clear': 'auto clear cache', 'auto accept': 'auto accept friends', 'suggestions': 'friend suggestions', 'who can message': 'who can message me', 'chat font size': 'message font size', 'ukubwa wa herufi': 'font size', 'ukubwa wa maandishi': 'font size', 'mandhari': 'theme', 'arifa za ujumbe': 'message notifications', 'sauti ya arifa': 'notification sound', 'sauti arifa': 'notification sound', 'arifa za vikundi': 'group notifications', 'arifa za kikundi': 'group notifications', 'alama za kusoma': 'read receipts', 'hali ya mtandaoni': 'online status', 'dark mode': 'theme mode', 'light mode': 'theme mode', 'who can dm me': 'who can message me', 'wallpaper': 'chat wallpaper' };
  function stem(w) { return w.replace(/(?:ies)$/, 'y').replace(/s$/, ''); }
  function score(label, want) {
    var a = norm(label), b = norm(want).replace(/\b(setting|settings|option|toggle|switch|the|my|ya|wa|mode on|please)\b/g, ' ').replace(/\s+/g, ' ').trim(); if (!b) return 0;
    if (SYN[b]) b = SYN[b];
    var ac = a.replace(/ /g, ''), bc = b.replace(/ /g, '');
    if (a === b || ac === bc) return 4; if (a === 'enable ' + b || a === 'show ' + b) return 3.5; if (a.indexOf(b) >= 0 || ac.indexOf(bc) >= 0) return 2;
    var as = a.split(' ').map(stem), w = b.split(' ').map(stem).filter(function (x) { return x.length > 2; });
    return w.length && w.every(function (x) { return as.indexOf(x) >= 0 || a.indexOf(x) >= 0; }) ? 1 : 0;
  }
  // Look in the open section first, then the safe sections, until a setting with that name is found.
  async function locate(name) {
    function best() { var b = null; items().forEach(function (it) { var sc = score(it.label, name); if (sc && (!b || sc > b.sc)) b = { it: it, sc: sc }; }); return b; }
    var cur = activeSection(), order = [cur].concat(SEARCH_ORDER.filter(function (x) { return x !== cur; })), top = null;
    for (var i = 0; i < order.length; i++) {
      if (!order[i]) continue;
      if (order[i] !== activeSection() && !(await openSection(order[i]))) continue;
      var h = best();
      if (h && h.sc >= 3.5) return { item: h.it, section: order[i] };
      if (h && (!top || h.sc > top.sc)) top = { sc: h.sc, label: h.it.label, section: order[i] };
    }
    if (!top) return null;
    await openSection(top.section);
    var again = items().filter(function (x) { return x.label === top.label; })[0];
    return again ? { item: again, section: top.section } : null;
  }

  var HELP_PATTERNS = [
    ['backup', /back\s?up|restore|chelezo|rejesh|nakala/],
    ['security', /security|usalama|nenosiri|password|passcode|passkey|two.?factor|2fa|biometric|fingerprint|active sessions?|other sessions?|terminate.*sessions?|logged.?in devices?|log out.*devices?|login notifications?|session timeout|phone stolen|account hacked/],
    ['danger', /danger zone|delete.*account|deactivate|reset.*settings|clear local app data|futa akaunti|rejesha mipangilio|factory reset/],
    ['payment', /receiving account|receive money|m.?pesa till|paybill|bank account|payment details|default receiving|akaunti ya kupokea|kupokea pesa/],
    ['storage', /storage|cache|cached|downloaded media|temporary files|free up space|hifadhi|picha na video zilizohifadhiwa/],
    ['appearance', /appearance|theme|mandhari|dark mode|light mode|mwonekano|hali ya giza|hali ya mwanga/],
    ['notifications', /notification|notifications|arifa|mute alert|notification sound/],
    ['status', /status audience|view my status|hide.*status|status replies|status reactions|status privacy|status settings|hali yangu|status yangu/],
    ['groups', /group invitation|group notifications|group privacy|add me to groups|group settings|vikundi|mipangilio ya vikundi/],
    ['friends', /friend request|friend privacy|blocked friend|unblock.*friend|who can follow me|who can see my friends|friend settings|marafiki|ombi la urafiki/],
    ['chat', /chat settings|message appearance|chat wallpaper|message preview|read receipts|media downloads|chat preferences|message settings|mazungumzo|ujumbe/],
    ['mood', /mood/],
    ['advanced', /advanced settings|advanced options|app configuration|device preferences|mipangilio ya juu/],
    ['profile', /profile information|edit my bio|my bio|jina langu|kubadilisha jina|badilisha jina|display name|biography|\bbio\b|profile picture|cover photo|profile settings|account details|account information|wasifu|picha ya wasifu/],
    ['privacy', /privacy|private|faragha|online status|last seen|who can contact me|who can see my profile|profile visibility|blocked users|block someone|unblock someone|who can see my activity/],
    ['troubleshooting', /not saving|cannot save|can't save|not receiving|still receiving|too many notifications|theme did not change|backup failing|settings different|restore default|report a settings problem|why can't i|why can.t i|doesn.t work|not working|haifanyi kazi/],
    ['general', /settings|mipangilio|what can i change|what settings|return to the previous|go back/]
  ];
  var TOPIC_SECTION = { profile: 'profile', security: 'security', privacy: 'privacy', chat: 'chat', friends: 'friends', groups: 'groups', status: 'status', notifications: 'notifications', appearance: 'appearance', storage: 'storage', mood: 'mood', advanced: 'advanced', backup: 'backup', danger: 'danger' };

  var KNOWN = /(read|receipt|ticks?|typing|seen|notif|sound|vibrat|preview|timestamp|enter|font|theme|dark|light|compact|animation|data saver|developer|debug|performance|mood|mention|invite|discover|online|suggest|repl|auto|wallpaper|visib|who can|disturb|dnd|session|timeout|limit|accent|icon|sort|attempts|frequency|friend|group|status)/i;
  var ONV = 'turn on|switch on|put on|enable|activate|start|washa|kuwasha|uwashe|anzisha|kuanzisha|wezesha|kuwezesha';
  var OFFV = 'turn off|switch off|put off|disable|deactivate|stop|zima|kuzima|uzime|komesha|kukomesha|acha|ondoa|kuondoa|lemaza';
  function tidyName(x) { return clean(String(x || '').replace(/\b(?:please|tafadhali|now|for me|sasa|kwa ajili yangu)\b/gi, ' ').replace(/^(?:the|my|your|ya|wa)\s+/i, '').replace(/\s+(?:setting|settings|option|mipangilio)$/i, '')); }
  // "turn on X", "X off", "enable X", "set X to on", "make sure X is off", "let X be on", "I want X on", "nataka kuzima X", "naomba uwashe X"
  function parseToggle(s, allowBare) {
    var m, x = clean(s).replace(/^(?:i\s+(?:want|need|would like|wanna)\s+(?:to\s+)?|nataka\s+|naomba\s+|ningependa\s+|tafadhali\s+)/i, '');
    if ((m = new RegExp('^(' + ONV + ')\\s+(?:the\\s+|my\\s+)?(.+)$', 'i').exec(x))) return { type: 'toggle', on: true, name: tidyName(m[2].replace(/\s+on$/i, '')) };
    if ((m = new RegExp('^(' + OFFV + ')\\s+(?:the\\s+|my\\s+)?(.+)$', 'i').exec(x))) return { type: 'toggle', on: false, name: tidyName(m[2].replace(/\s+off$/i, '')) };
    if ((m = /^(?:make sure|ensure|let|have|keep|see to it that)\s+(?:the\s+|my\s+)?(.+?)\s+(?:is|are|be|stays?|remains?)\s+(on|off|enabled|disabled)$/i.exec(x))) return { type: 'toggle', on: /^(on|enabled)$/i.test(m[2]), name: tidyName(m[1]) };
    if ((m = /^(?:turn|switch|set|put|make|keep)\s+(on|off)\s+(?:the\s+|my\s+)?(.+)$/i.exec(x))) return { type: 'toggle', on: /^on$/i.test(m[1]), name: tidyName(m[2]) };
    if ((m = /^(?:turn|switch|set|put|make|keep)\s+(?:the\s+|my\s+)?(.+?)\s+(?:to\s+)?(on|off)$/i.exec(x))) return { type: 'toggle', on: /^on$/i.test(m[2]), name: tidyName(m[1]) };
    if ((allowBare || x !== clean(s)) && (m = /^(?:the\s+|my\s+)?(.+?)\s+(on|off)$/i.exec(x)) && !/^(?:what|how|why|is|are|who|where)\b/i.test(x)) return { type: 'toggle', on: /^on$/i.test(m[2]), name: tidyName(m[1]) };
    return null;
  }

  function parse(input) {
    var s = clean(input).replace(/[.!?,]+$/, ''), n = norm(s), m, s00 = s;
    s = s.replace(/^(?:(?:hey|hi|ok|okay|so|now)\s+)?(?:(?:please|kindly|tafadhali)\s+)?(?:can you\s+|could you\s+|would you\s+)?(?:please\s+)?(?:i\s+(?:want|wanna|need|would like)\s+to\s+|let me\s+|nataka\s+|naomba\s+)?/i, ''); n = norm(s);
    if (/^(?:delete|remove|futa)\s+(?:my\s+|the\s+|all\s+)?(?:account|akaunti|data|my data|everything)|^(?:log|sign)\s*(?:me\s+)?out$|^(?:logout|toka|nitoe)\b|^(?:reset|rejesha)\s+(?:all\s+|my\s+)?(?:settings|mipangilio|app)|^(?:clear|futa)\s+(?:all\s+)?(?:my\s+)?(?:app\s+)?(?:data|local data)/i.test(n)) return { type: 'screenonly' };
    if (/^(?:open|show|go to|take me to|fungua|nionyeshe)\s+(?:the )?settings?$/.test(n) || /^how do i open settings$/.test(n)) return { type: 'home' };
    if (/^(?:what can i change in settings|show me all my settings|show all settings|what settings can i control using voice|which settings can i control|list settings|nionyeshe mipangilio yangu)$/.test(n)) return { type: 'list' };
    if ((m = /^(?:open|go to|show|take me to|fungua|nenda kwa|nipeleke|nionyeshe)\s+(?:the\s+|my\s+)?(.+?)(?:\s+settings?|\s+mipangilio)?$/i.exec(s))) {
      var w = I.norm(m[1]);
      var hasSet = /\b(?:settings?|mipangilio)\b/i.test(s); for (var k in SECTIONS) if (SECTIONS[k].test(w) && w.split(' ').length <= 4) { if (!hasSet && /^(?:chat|friends|groups|status|mood|profile)$/.test(k)) continue; return { type: 'section', id: k }; }
    }
    if (/^(?:make my app use|switch to|change to|use)\s+(?:the\s+)?(dark|light) mode$/.test(n) || /^badilisha necpra iwe katika hali ya (giza|mwanga)$/.test(n)) return { type: 'choose', name: 'theme', value: /dark|giza/.test(n) ? 'dark' : 'light' };
    if ((m = /^(?:is|are|what(?:'s| is)|check|angalia|je)\s+(?:the\s+|my\s+)?(.+?)(?:\s+(?:on|off|enabled|disabled|turned on|turned off|set to|imewashwa|imezimwa))?(?:\s+(?:setting|settings))?$/i.exec(s)) && /^(?:is|are|what(?:'s| is)|check|angalia|je)\b/i.test(s)) { var rn = clean(m[1]).replace(/^(?:the|my)\s+/i, ''); if (KNOWN.test(rn) && !/\b(how|why|where|who can i|can i)\b/i.test(rn)) return { type: 'read', name: rn }; }
    if ((m = /^(?:what|which)\s+(.+?)\s+am i\s+(?:using|on)$/i.exec(s)) && KNOWN.test(m[1])) return { type: 'read', name: clean(m[1]) };
    if (/\b(?:settings?|mipangilio)\b/i.test(n) && /\b(?:not|didn t|did not|won t|isn t|aren t|doesn t|haikuhifadhi|haihifadhiwi)\b.*\b(?:sav\w*|appl\w*|work\w*|chang\w*|stick\w*|hifadhi\w*)\b/i.test(n)) return { type: 'help', topic: 'troubleshooting' };
    if (/\btoo many notifications\b|\bnotifications? (?:are )?(?:annoying|too much|too many)\b/i.test(n)) return { type: 'help', topic: 'notifications' };
    // Natural-language questions from the Settings question bank are answered locally and routed to the real section.
    if (/^(?:how|what|where|why|who|which|when|can|will|is|are|help|je|nini|nawezaje|ninawezaje|fungua|onyesha|nionyeshe|badilisha|naomba)\b/i.test(s) && !/\b(?:iwe|kuwa)\s+(?:giza|mwanga|dark|light)$/i.test(n)) {
      for (var h = 0; h < HELP_PATTERNS.length; h++) if (HELP_PATTERNS[h][1].test(n)) return { type: 'help', topic: HELP_PATTERNS[h][0] };
    }
    if ((m = /^(?:turn|switch|set)\s+(on|off)\s+(?:the\s+|my\s+)?(?:dark mode|dark theme)$/i.exec(s))) return { type: 'choose', name: 'theme', value: /^on$/i.test(m[1]) ? 'dark' : 'light' };
    // Theme / font words in several wordings
    if ((m = /^(?:make|set|change|switch|weka|badilisha|washa)\s+(?:my\s+|the\s+)?(?:app|necpra|screen|theme|mandhari|mwonekano)?\s*(?:theme\s+|mandhari\s+)?(?:to\s+|iwe\s+|kuwa\s+|be\s+)?(dark|light|giza|mwanga)(?:\s+(?:mode|theme|mandhari))?$/i.exec(s)) || (m = /^(?:turn on|enable|washa)\s+(dark|light)\s+(?:mode|theme)$/i.exec(s)) || (m = /^(?:badilisha|weka)\s+(?:mandhari|theme)\s+(?:iwe|kuwa|to)?\s*(giza|mwanga|dark|light)$/i.exec(s))) return { type: 'choose', name: 'theme', value: /dark|giza/i.test(m[1]) ? 'dark' : 'light' };
    if ((m = /^(?:set|change|make|badilisha|weka)\s+(?:my\s+|the\s+)?((?:chat|message)\s+)?(?:font size|text size|ukubwa wa herufi|ukubwa wa maandishi)\s+(?:to\s+|iwe\s+|kuwa\s+)?(.+)$/i.exec(s))) return { type: 'choose', name: m[1] ? 'message font size' : 'font size', value: clean(m[2]) };
    if ((m = /^(?:who can|nani anaweza)\s+(message|contact|call|see|view|add|invite|follow|text|ona|nitumie)\s*(.*?)\s+(?:me\s+|my\s+)?(everyone|nobody|friends only|friends|contacts|only me|no one)$/i.exec(s))) return { type: 'choose', name: 'who can ' + clean(m[1] + ' ' + m[2]).replace(/\s+me$/, ''), value: /no one|nobody/i.test(m[3]) ? 'nobody' : /only me/i.test(m[3]) ? 'only me' : m[3] };
    if ((m = /^(?:set|change)\s+(?:my\s+)?(profile visibility|who can message me|who can see my profile|sort friends(?: by)?)\s+(?:to\s+)?(.+)$/i.exec(s))) return { type: 'choose', name: m[1], value: clean(m[2]) };
    if ((m = /^(?:make|set|change|weka|badilisha)\s+(?:the\s+|my\s+)?(?:app\s+)?(?:text|font)\s+(?:size\s+)?(?:to\s+|iwe\s+|kuwa\s+)?(.+)$/i.exec(s))) return { type: 'choose', name: 'font size', value: clean(m[1]) };
    if ((m = /^(?:let|allow|make sure|only let|ruhusu)\s+(?:only\s+)?(everyone|nobody|no one|friends|my friends|contacts)\s+(?:to\s+|can\s+)?(message|contact|add|see|text|dm|invite|follow)\s+(?:me|my\s+\w+)(?:\s+(?:only|pekee))?$/i.exec(s))) return { type: 'choose', name: 'who can ' + (/dm|text/i.test(m[2]) ? 'message' : m[2].toLowerCase()) + ' me', value: /no/i.test(m[1]) ? 'nobody' : /friends|contacts/i.test(m[1]) ? 'friends only' : 'everyone' };
    if ((m = /^(?:make|set)\s+(?:my\s+)?(who can \w+(?: me)?|profile)\s+(?:visible\s+)?(?:to\s+)?(everyone|nobody|no one|friends only|friends|only me)$/i.exec(s))) return { type: 'choose', name: /^profile$/i.test(m[1]) ? 'profile visibility' : m[1], value: /no one/i.test(m[2]) ? 'nobody' : m[2] };
    if ((m = /^(?:profile visibility|visibility ya wasifu|sort friends by|sort friends)\s+(?:to\s+)?(.+)$/i.exec(s))) return { type: 'choose', name: /visib/i.test(s) ? 'profile visibility' : 'sort friends by', value: clean(m[1]) };
    if ((m = /^(?:what|which)\s+(.+?)\s+am i\s+(?:using|on)$/i.exec(s)) && KNOWN.test(m[1])) return { type: 'read', name: clean(m[1]) };
    if ((m = /^(?:the\s+)?(.+?)\s+(?:settings?|mipangilio)$/i.exec(s))) { var w2 = I.norm(m[1]); if (w2.split(' ').length <= 3) for (var k2 in SECTIONS) if (SECTIONS[k2].test(w2) && !/^(?:help)$/.test(k2)) return { type: 'section', id: k2 }; }
    if ((m = /^(message font size|chat font size|font size|theme mode|theme|sort friends by|profile visibility|who can message me|who can add me|who can add me to groups|who can see my stories)\s+(?:to\s+)?(small|medium|large|extra large|light|dark|name|status|recent|everyone|nobody|friends only|my contacts|only me)$/i.exec(s))) return { type: 'choose', name: m[1], value: m[2] };
    if ((m = /^(?:tell me if|nijulishe kama|niambie kama|je)\s+(?:my\s+)?(.+?)(?:\s+(?:is|are))?(?:\s+(?:on|off|enabled|disabled|imewashwa|imezimwa|imewezeshwa))?$/i.exec(s)) && KNOWN.test(m[1])) return { type: 'read', name: clean(m[1]).replace(/\s+(?:imewashwa|imezimwa|is|are)$/i, '') };
    var tg = parseToggle(s, s !== s00); if (tg) return tg;
    if ((m = /^(?:set|change|make|badilisha|weka)\s+(?:the\s+|my\s+)?(.+?)\s+(?:to|kuwa|iwe)\s+(.+)$/i.exec(s))) return { type: 'choose', name: clean(m[1]), value: clean(m[2]) };
    if (/^(?:dark mode|use dark mode|go dark|make my app use dark mode)$/.test(n)) return { type: 'choose', name: 'theme', value: 'dark' };
    if (/^(?:light mode|use light mode|go light)$/.test(n)) return { type: 'choose', name: 'theme', value: 'light' };
    return null;
  }

  function state(it) { return it.cb ? (it.cb.checked ? T('on', 'imewashwa') : T('off', 'imezimwa')) : it.sel ? clean(it.sel.options[it.sel.selectedIndex] && it.sel.options[it.sel.selectedIndex].text) : ''; }
  async function confirmYes(title, yes) { var i = await UI.choose({ title: title, options: [{ label: yes }], voiceAnswer: ask(T('Say yes to confirm, or cancel.', 'Sema ndiyo kuthibitisha, au ghairi.')) }); return i === 0; }

  async function run(p, lang) {
    var meta = { module: 'settings', lang: lang };
    if (p.type === 'screenonly') { await say('For your safety, that must be done on the screen, not by voice.', 'Kwa usalama wako, hilo lifanyike kwenye skrini, si kwa sauti.'); V.audit('settings.refused', Object.assign({ outcome: 'blocked' }, meta)); return true; }
    if (p.type === 'home') { await say('You are already in Settings. Choose a section from the Settings menu.', 'Tayari uko kwenye Mipangilio. Chagua sehemu kwenye menyu ya Mipangilio.'); return true; }
    if (p.type === 'help') {
      var section = TOPIC_SECTION[p.topic], heading = section ? LABEL[section] : '';
      var guidance = {
        general: ['Settings lets you review and change the options available in each section. Say open privacy, notifications, appearance, storage, security or another section.', 'Mipangilio hukuwezesha kuona na kubadilisha chaguo zinazopatikana katika kila sehemu. Sema fungua faragha, arifa, mwonekano, hifadhi, usalama au sehemu nyingine.'],
        privacy: ['Privacy controls depend on the options shown in your Privacy section. Open it to review who can see your information and activity. Sensitive privacy changes ask for confirmation.', 'Udhibiti wa faragha hutegemea chaguo zinazoonekana kwenye sehemu ya Faragha. Ifungue kuona anayeweza kuona taarifa na shughuli zako. Mabadiliko nyeti huomba uthibitisho.'],
        chat: ['Open Chats to review the message and conversation preferences currently available on your account. I will only change a control that is actually present on the screen.', 'Fungua Mazungumzo kuona mapendeleo ya ujumbe yanayopatikana kwenye akaunti yako. Nitabadilisha tu kidhibiti kilicho kwenye skrini.'],
        friends: ['Open Friends to review the friend and follow privacy controls available in this version of NECPRA.', 'Fungua Marafiki kuona vidhibiti vya faragha ya marafiki na wanaokufuata vinavyopatikana.'],
        groups: ['Open Groups to review group invitation and notification controls that are available in your Settings screen.', 'Fungua Vikundi kuona vidhibiti vya mialiko na arifa za vikundi vinavyopatikana.'],
        status: ['Open Status to review the audience and interaction controls available for your status updates.', 'Fungua Status kuona vidhibiti vinavyopatikana vya hadhira na mwingiliano wa masasisho yako.'],
        notifications: ['Open Notifications to review the notification controls available here. If alerts are missing, also check your phone or browser notification permission and battery restrictions.', 'Fungua Arifa kuona vidhibiti vinavyopatikana. Ikiwa arifa haziji, angalia pia ruhusa za arifa kwenye simu au kivinjari na vizuizi vya betri.'],
        appearance: ['Open Appearance to review the available themes and display options. The app confirms a change only after the selected option is applied.', 'Fungua Mwonekano kuona mandhari na chaguo za mwonekano zinazopatikana. Programu huthibitisha mabadiliko baada ya chaguo kutumika.'],
        storage: ['Open Storage to review cached files and downloaded media. Clearing a cache is different from deleting local app data; read the on-screen warning before clearing anything because local message or media copies may be affected.', 'Fungua Hifadhi kuona faili za muda na midia zilizopakuliwa. Kufuta cache ni tofauti na kufuta data ya programu; soma onyo kabla ya kufuta kwa sababu nakala za ujumbe au midia zinaweza kuathirika.'],
        mood: ['Open Mood to review the Mood preferences actually provided in your Settings screen. I will not assume a control exists if it is not displayed.', 'Fungua Mood kuona mapendeleo yanayoonyeshwa kwenye Mipangilio. Sitadhania kuwa kidhibiti kipo ikiwa hakionekani.'],
        advanced: ['Open Advanced to review the advanced options available on this device. Check each option description before changing it.', 'Fungua Ya Juu kuona chaguo za ziada zinazopatikana kwenye kifaa hiki. Soma maelezo kabla ya kubadilisha.'],
        backup: ['Open Backup to review the available backup and restore controls. Check the displayed backup time and result; I will not claim a backup exists or succeeded unless the app confirms it. Restore operations must be completed and confirmed on screen.', 'Fungua Chelezo kuona vidhibiti vya kuhifadhi na kurejesha. Angalia muda na matokeo yanayoonyeshwa; sitasema chelezo ipo au imefanikiwa bila uthibitisho wa programu. Kurejesha lazima kukamilishwe na kuthibitishwa kwenye skrini.'],
        security: ['Open Security to review account protection options. Passwords, authentication codes, biometric enrollment, two-factor changes and ending other sessions must use the protected on-screen flow; never share a password or one-time code with me.', 'Fungua Usalama kuona chaguo za kulinda akaunti. Nenosiri, misimbo ya uthibitishaji, alama za vidole, uthibitishaji wa hatua mbili na kufunga vipindi vingine lazima vifanywe kwenye skrini salama; usinishirikishe nenosiri au msimbo.'],
        danger: ['Open Danger Zone to read the available account and reset options. Account deletion, deactivation and destructive resets require the app’s full authentication and separate on-screen confirmation; a voice question never performs them.', 'Fungua Eneo la Hatari kusoma chaguo za akaunti na kuweka upya. Kufuta akaunti, kuizima au kuweka upya kunakofuta data kunahitaji uthibitishaji na uthibitisho tofauti kwenye skrini; swali la sauti halifanyi hivyo.'],
        payment: ['Payment destinations are managed through the relevant Wallet or Chama payment flow when that feature is available, not by inventing a second receiving-account setting here. Review the receiver name and account details in the payment screen before saving or paying.', 'Mahali pa kupokea malipo hudhibitiwa kupitia Wallet au mchakato wa malipo wa Chama ikiwa kipengele hicho kinapatikana, si kwa kuunda mpangilio mwingine hapa. Hakiki jina na maelezo ya mpokeaji kwenye skrini ya malipo.'],
        profile: ['Open Profile to review the profile fields and editing controls currently available. Only use the fields shown in the app; changes should be checked before saving.', 'Fungua Wasifu kuona taarifa na vidhibiti vya kuhariri vinavyopatikana. Tumia sehemu zinazoonyeshwa na hakiki mabadiliko kabla ya kuhifadhi.'],
        troubleshooting: ['If a setting does not save, check your connection, whether the control is disabled, and whether the app shows a validation message. Reopen the section and check the saved value. For device notifications or permissions, also check your phone or browser settings.', 'Ikiwa mpangilio hauhifadhiwi, angalia mtandao, kama kidhibiti kimezimwa na kama programu inaonyesha ujumbe wa hitilafu. Fungua sehemu tena na uhakiki thamani iliyohifadhiwa. Kwa arifa au ruhusa za kifaa, angalia pia mipangilio ya simu au kivinjari.']
      };
      if (section) await openSection(section);
      var answer = guidance[p.topic] || guidance.general;
      await say((heading ? heading + '. ' : '') + answer[0], (heading ? heading + '. ' : '') + answer[1]);
      V.audit('settings.help', Object.assign({ topic: p.topic, outcome: 'answered' }, meta)); return true;
    }
    if (p.type === 'section') { if (!(await openSection(p.id))) return false; V.audit('settings.section', Object.assign({ outcome: 'executed' }, meta)); await say('Opened ' + LABEL[p.id] + ' settings.', 'Imefungua mipangilio ya ' + LABEL[p.id] + '.'); return true; }
    if (p.type === 'list') { var its = items(); if (!its.length) { await say('Settings has these sections: Profile, Privacy, Chats, Friends, Groups, Status, Mood, Notifications, Appearance, Storage and Advanced. Say open and a section name to hear its settings.', 'Mipangilio ina sehemu hizi: Wasifu, Faragha, Mazungumzo, Marafiki, Vikundi, Status, Mood, Arifa, Mwonekano, Hifadhi na Ya Juu. Sema fungua na jina la sehemu.'); return true; } var txt = its.slice(0, 8).map(function (x) { return x.label + ' ' + state(x); }).join('. '); UI.announce(txt); await V.speak(txt, { force: true }); return true; }
    if (BLOCKED.test(p.name || '') ) { await say('For your safety, that setting must be changed on the screen, not by voice.', 'Kwa usalama wako, mpangilio huo ubadilishwe kwenye skrini, si kwa sauti.'); return true; }
    if (p.type === 'read' && !KNOWN.test(p.name || '')) return false;
    var f = await locate(p.name);
    if (!f) { await say('I could not find a setting called "' + p.name + '".', 'Sikupata mpangilio uitwao "' + p.name + '".'); return true; }
    var it = f.item;
    if (BLOCKED.test(it.label) || !SEARCH_SAFE[f.section]) { await say('For your safety, that setting must be changed on the screen, not by voice.', 'Kwa usalama wako, mpangilio huo ubadilishwe kwenye skrini, si kwa sauti.'); return true; }
    if (p.type === 'read') { await say(it.label + ' is ' + state(it) + '.', it.label + ' ' + state(it) + '.'); return true; }
    if (p.type === 'toggle') {
      if (!it.cb) { await say(it.label + ' is a choice, not a switch. Say "set ' + it.label + ' to" and the option.', it.label + ' ni chaguo, si swichi.'); return true; }
      if (it.cb.checked === p.on) { await say(it.label + ' is already ' + state(it) + '.', it.label + ' tayari ' + state(it) + '.'); return true; }
      if ((f.section === 'privacy' || f.section === 'profile') && !(await confirmYes(T('Turn ' + (p.on ? 'on ' : 'off ') + it.label + '?', (p.on ? 'Washa ' : 'Zima ') + it.label + '?'), T('Yes, turn ' + (p.on ? 'on' : 'off'), p.on ? 'Ndiyo, washa' : 'Ndiyo, zima')))) { await say('Cancelled. Nothing changed.', 'Imeghairiwa. Hakuna kilichobadilika.'); return true; }
      it.cb.click(); await sleep(500);
      var now = doc.contains(it.cb) ? it.cb.checked : null, after = items().filter(function (x) { return x.label === it.label; })[0]; if (after) now = after.cb ? after.cb.checked : now;
      V.audit('settings.toggle', Object.assign({ outcome: now === p.on ? 'executed' : 'error' }, meta));
      if (now === p.on) await say(it.label + ' is now ' + (p.on ? T('on', 'imewashwa') : T('off', 'imezimwa')) + '.', it.label + ' sasa ' + (p.on ? 'imewashwa' : 'imezimwa') + '.');
      else await say('The setting did not change. It may need a connection or be locked.', 'Mpangilio haukubadilika. Huenda unahitaji mtandao au umefungwa.');
      return true;
    }
    if (p.type === 'choose') {
      if (!it.sel) { await say(it.label + ' is a switch. Say "turn on ' + it.label + '" or "turn off".', it.label + ' ni swichi. Sema "washa" au "zima".'); return true; }
      var want = norm(p.value), opt = Array.prototype.filter.call(it.sel.options, function (o) { var t = norm(o.text), v = norm(o.value); return t === want || v === want || t.indexOf(want) >= 0; })[0];
      if (!opt) { await say('"' + p.value + '" is not an option for ' + it.label + '.', '"' + p.value + '" si chaguo la ' + it.label + '.'); return true; }
      it.sel.value = opt.value; it.sel.dispatchEvent(new Event('change', { bubbles: true })); await sleep(400);
      V.audit('settings.choose', Object.assign({ outcome: 'executed' }, meta)); await say(it.label + ' is now ' + clean(opt.text) + '.', it.label + ' sasa ni ' + clean(opt.text) + '.'); return true;
    }
    return false;
  }

  function onIntent(payload) {
    if (!payload || payload.mode === 'probe') return false;
    var p = parse(payload.transcript); if (!p) return false;
    if (busy) return say('One moment, still working on the last request.', 'Subiri kidogo, bado nashughulikia ombi lililopita.').then(function () { return true; });
    busy = true;
    return run(p, payload.lang).then(function (ok) { busy = false; return ok; }, function (e) { busy = false; return say('That did not work: ' + ((e && e.message) || 'unknown error') + '.', 'Haikufanikiwa: ' + ((e && e.message) || 'hitilafu') + '.').then(function () { return true; }); });
  }
  function init() { R.onIntent(onIntent); return true; }
  root.NecpraVoiceSettings = { init: init, parse: parse, _onIntent: onIntent };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NecpraVoiceSettings;
})(typeof window !== 'undefined' ? window : globalThis);
