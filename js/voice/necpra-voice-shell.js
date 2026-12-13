/*! NECPRA Voice Shell (runs in the app shell, chat.html): voice navigation between modules + forwarding of module intents. */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, I = root.NecpraVoiceIntents; if (!V || !I) return;
  var doc = root.document, cfg = null;
  function sw() { return /^sw/i.test((V.replyLang || V.resolveLang)()); }
  function T(en, s) { return V.localize ? V.localize(en, s) : (sw() ? s : en); }
  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function frameFor(page) { return doc.getElementById(page + 'Iframe'); }
  // Words that name one of DUKA's OWN tabs. While DUKA is open these belong to DUKA ("open money" = its Money tab, "open settings" = My shop), not to module navigation.
  var MSG_WORDS = /\b(?:messages?|chats?|conversations?|unread|starred?|favou?rites?|archived?|archive|forward|repl(?:y|ies)|respond|react|reactions?|copy|edit|delete|mazungumzo|ujumbe|meseji|nyota|hisia|nakili|sambaza|jibu|bandika|nyamazisha|hifadhi|piga simu|call|video|voice|mute|unmute|pin|mark|encrypt(?:ed|ion)?|decrypt|simbwa|offline|sync(?:ed)?|synchron\w+|attachment|photos?|pictures?|pdf|summari[sz]e|summary|fupisha|muhtasari|suggest|scam|suspicious|messaged|texted|text|tell|send|tuma|write|amesema|said|say|search|find|tafuta|select|chagua|older|earlier|rudi|info|taarifa|clear|safisha|received|receive|delivered|pending|failed|record|recording|microphone|notifications?|loading|empty|ring|dial|phone|secure|safe|private|number|total|display|let|know|newest|wrote|texted|alisema|ameandika|ameniandikia)\b/i;
  var MSG_MONEY = /\b(?:money|pesa|cash|airtime|ksh|kes|shillings?|usd|dollars?|payment|pay|lipa|wallet|m-?pesa|loan|transfer|savings?|bill|invoice)\b|\d+\s*(?:ksh|kes|bob|shillings?)/i;
  var DUKA_WORDS = /\b(?:expenses?|spent|spend|spending|gharama|matumizi|nimetumia|nimelipa|nilitumia|nililipa|group buy(?:ing)?|group orders?|buy together|ununuzi wa pamoja|oda (?:ya|za) pamoja|kuuza|kuongeza|nawezaje|ninawezaje|ongeza|owe[sd]?|owing|debts?|debtors?|unpaid|madeni|deni|anadaiwa|nadaiwa|ananidai|balance|stock|stoku|restock|sell|sold|sale|sales|uza|nimeuza|mauzo|profit|faida|report|ripoti|basket|cart|kikapu|checkout|held|hold|supplier|wasambazaji|product|products|bidhaa|customers?|wateja|mteja|paid|payment|refund|waste|spoiled|spoilage|receive|pokea|duka|shop|bill|bili|sync|usawazishaji|price|bei)\b/i;
  var DUKA_OWN = /^(?:please\s+|tafadhali\s+)?(?:open|go to|show(?: me)?|take me to|switch to|fungua|nenda kwa|nionyeshe)\s+(?:the\s+|my\s+)?(?:money|settings|shop settings|my shop|sales|products|expenses|reports?|suppliers?|debts|waste|sell|dashboard|buy together|financing)(?:\s+(?:tab|screen|page|section))?$/i;

  async function forward(page, result, mode, timeoutMs) {
    var host = cfg.host(), f = frameFor(page); if (!host || !f) return false;
    // Navigation can create/reload an iframe. A voice hello handshake alone is not enough:
    // wait until the destination document has finished executing its module scripts first.
    try {
      var fd = f.contentDocument;
      if (!fd || fd.readyState !== 'complete') {
        await new Promise(function (resolve) {
          var settled = false, finish = function () { if (settled) return; settled = true; f.removeEventListener('load', finish); resolve(); };
          f.addEventListener('load', finish, { once: true });
          root.setTimeout(finish, 6000);
        });
      }
    } catch (_) {}
    if (!host.hasSession(f)) { if (!(await host.waitForSession(f, 6000))) return false; }
    var r = await host.sendIntent(f, { transcript: result.transcript, lang: result.lang, mode: mode || result.mode }, timeoutMs);
    return !!(r && r.handled);
  }
  // Is this bare "open Denis" really a person? Ask Messenger WITHOUT leaving the current screen (probe = look up only).
  async function isContact(result) {
    var host = cfg.host(), f = frameFor('messages'); if (!host || !f || !host.hasSession(f)) return null; // null = cannot tell yet
    return forward('messages', result, 'probe', 4000);
  }

  /* u = { phrase, module } from the in-app NLU or the optional AI. Go to the screen that owns the action and let ITS handler run the phrase. */
  async function runUnderstood(u, result, page) {
    var r2 = Object.assign({}, result, { transcript: u.phrase, alternatives: [], __understood: true });
    if (u.module && u.module !== 'shell' && cfg.allowedPages.indexOf(u.module) >= 0) {
      if (cfg.getPage() !== u.module) cfg.navigate(u.module);
      if (await forward(u.module, r2)) { V.audit('voice.nav', { module: u.module, outcome: 'executed', lang: result.lang }); return true; }
      if (page && cfg.getPage() !== page) cfg.navigate(page);
      return false;
    }
    return !!(await handle(r2));   // navigation ("open wallet", "go back")
  }

  /* ───────── INSTANT ANSWERS: read-only data questions from ANY screen ─────────
   * Old behaviour: switch to the owning screen -> wait for its frame -> forward -> up to 15 s of silence -> "could not match".
   * Now, questions that only READ the signed-in user's own data are answered by the shell straight from the server, without leaving the screen.
   * Tier 1 (this table): friends, messages, wallet, savings, chama, payment requests, games. Add a row to cover another question:
   *   { id, page (owner screen), sensitive (money: spoken only if the user allowed it), test(normalisedText), path (GET, read-only), say(json) -> [english, kiswahili] }
   * Tier 2 (see handle): any other question that belongs to another screen is first sent to the NECPRA Intelligence Engine with a short timeout (DUKA sales, profit, stock...).
   * Tier 3: the owning screen is opened and handed the words (as before, but with short waits). Nothing here ever changes data. */
  var QUESTION = /\b(how many|how much|what is|what s|whats|number of|count|do i have|have i got|am i in|are there|any|show|idadi|ngapi|kiasi|nina|kuna|je kuna)\b/;
  var cache = {}, lastQuestion = null;
  function apiGet(path, ms) {
    var hit = cache[path]; if (hit && Date.now() - hit.at < 15000) return Promise.resolve(hit.j);   // repeat questions are instant
    var c = (V._cfg && V._cfg()) || {}, base = typeof c.apiBase === 'function' ? c.apiBase() : c.apiBase, tk = ''; try { tk = c.getToken ? c.getToken() : ''; } catch (_) {}
    if (!base || !tk || !root.fetch) return Promise.reject(new Error('no-api'));
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, t = ctl ? root.setTimeout(function () { ctl.abort(); }, ms || 4000) : null;
    return root.fetch(String(base).replace(/\/+$/, '') + path, { headers: { Authorization: 'Bearer ' + tk }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (t) root.clearTimeout(t); if (!r.ok) throw new Error('http ' + r.status); return r.json(); }, function (e) { if (t) root.clearTimeout(t); throw e; })
      .then(function (j) { cache[path] = { at: Date.now(), j: j }; return j; });
  }
  function nm(u) { u = (u && (u.user || u)) || {}; return clean(u.displayName || u.username || ((u.firstName || '') + ' ' + (u.lastName || ''))); }
  function ksh(n) { return 'KSh ' + Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 }); }
  function pl(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  // FIX: accept/decline/reject/approve are actions too. "accept friend request from John" used to be answered as a read-only count ("You have 1 pending friend request") and never reached Friends.
  var NOT_ACTION = /\b(open|fungua|create|new|unda|anza|start|send|tuma|add|ongeza|withdraw|toa|pay|lipa|delete|futa|remove|ondoa|accept|decline|reject|approve|deny|kubali|kataa)\b/;
  var DIRECT = [
    { id: 'friend-requests', page: 'friends', path: '/api/friends/requests/incoming', test: function (n) { return /\b(requests?|maombi)\b/.test(n) && /\b(friends?|urafiki|marafiki)\b/.test(n) && !NOT_ACTION.test(n) && !/\b(sent|outgoing|cancel|niliyotuma|nimetuma)\b/.test(n) && !/\b(payment|pay|money|pesa|malipo|chama|circle)\b/.test(n); },
      say: function (j) { var l = j.requests || j.data || j.items || [], c = l.length, who = l.slice(0, 5).map(nm).filter(Boolean).join(', ');
        return c ? ['You have ' + pl(c, 'pending friend request', 'pending friend requests') + (who ? ': ' + who : '') + '.', 'Una maombi ' + c + ' ya urafiki yanayosubiri' + (who ? ': ' + who : '') + '.'] : ['You have no pending friend requests.', 'Huna maombi ya urafiki yanayosubiri.']; } },
    { id: 'friend-count', page: 'friends', path: '/api/friends?limit=1', test: function (n) { return !/\b(wom[ae]n|man|men|male|female|ladies|girls?|boys?|child(ren)?|kids?|wanawake|wanaume|watoto|madem|machali)\b/.test(n) && /\b(friends?|marafiki|rafiki)\b/.test(n) && /\b(how many|number of|count|idadi|ngapi|nina)\b/.test(n) && !NOT_ACTION.test(n) && !/\b(suggest|suggested|suggestions|people you may know|discover|online|offline|followers|following|requests?|mutual|blocked|verified|nearby|group|pendekezo|mapendekezo|wafuasi|maombi|mtandaoni)\b/.test(n); },
      say: function (j) { var c = j.pagination && j.pagination.total != null ? Number(j.pagination.total) : (j.friends || []).length;
        return [c ? 'You have ' + pl(c, 'friend', 'friends') + '.' : 'You have no friends yet.', c ? 'Una marafiki ' + c + '.' : 'Bado huna marafiki.']; } },
    { id: 'unread', page: 'messages', path: '/api/messages/unread-counts', test: function (n) { return /\b(unread|new messages?|ujumbe mpya|meseji mpya)\b/.test(n) && !NOT_ACTION.test(n); },
      say: function (j) { var l = j.data || j.counts || [], t = l.reduce(function (a, x) { return a + Number(x.count || 0); }, 0);
        return t ? ['You have ' + pl(t, 'unread message', 'unread messages') + ' in ' + pl(l.length, 'chat', 'chats') + '.', 'Una meseji ' + t + ' ambazo hujasoma kwenye chat ' + l.length + '.'] : ['You have no unread messages.', 'Huna meseji ambazo hujasoma.']; } },
    { id: 'wallet-balance', page: 'money', sensitive: true, path: '/api/wallet/dashboard', test: function (n) { return (/\b(balance|salio)\b/.test(n) || /how much (money )?(do i have|is in my (wallet|account))|nina pesa ngapi/.test(n)) && !/\b(due|chama|circle|outstanding|goal|goals|loan|airtime|data)\b/.test(n) && !NOT_ACTION.test(n); },
      say: function (j) { var w = j.data || j, p = Number(w.pendingTotal || 0); return ['Your wallet balance is ' + ksh(w.balance) + '.' + (p > 0 ? ' ' + ksh(p) + ' is pending.' : ''), 'Salio la pochi yako ni ' + ksh(w.balance) + '.' + (p > 0 ? ' ' + ksh(p) + ' inasubiri.' : '')]; } },
    { id: 'wallet-spent', page: 'money', sensitive: true, path: '/api/wallet/dashboard', test: function (n) { return /\b(spent|spend|spending|matumizi|nimetumia)\b/.test(n) && /\b(month|mwezi)\b/.test(n); },
      say: function (j) { var w = j.data || j; return ['You spent ' + ksh(w.spentThisMonth) + ' this month.', 'Umetumia ' + ksh(w.spentThisMonth) + ' mwezi huu.']; } },
    { id: 'wallet-received', page: 'money', sensitive: true, path: '/api/wallet/dashboard', test: function (n) { return /\b(received|nimepokea|came in|nimepata)\b/.test(n) && /\b(how much|kiasi)\b/.test(n) && !/\b(friend|request|message)\b/.test(n); },
      say: function (j) { var w = j.data || j; return ['You received ' + ksh(w.receivedThisMonth) + ' this month.', 'Umepokea ' + ksh(w.receivedThisMonth) + ' mwezi huu.']; } },
    { id: 'goals', page: 'money', sensitive: true, path: '/api/wallet/goals', test: function (n) { return /\b(savings?|goals?|akiba|malengo|lengo)\b/.test(n) && /\b(how much|how many|ngapi|kiasi|progress|status|do i have|nina)\b/.test(n) && !NOT_ACTION.test(n); },
      say: function (j) { var d = j.data || j, l = (d.items || (Array.isArray(d) ? d : [])).filter(function (g) { return !g.status || g.status === 'active'; }), tot = l.reduce(function (a, g) { return a + Number(g.saved || 0); }, 0);
        return l.length ? ['You have ' + pl(l.length, 'savings goal', 'savings goals') + ' with ' + ksh(tot) + ' saved.', 'Una malengo ' + l.length + ' ya akiba yenye ' + ksh(tot) + '.'] : ['You have no savings goals yet.', 'Huna malengo ya akiba bado.']; } },
    { id: 'chama-count', page: 'money', path: '/api/money/overview', test: function (n) { return /\b(chamas?|circles?)\b/.test(n) && /\b(how many|number of|count|idadi|ngapi|do i have|am i in)\b/.test(n) && !NOT_ACTION.test(n); },
      say: function (j) { var d = j.data || j, l = d.circles || [], names = l.slice(0, 5).map(function (c) { return c.name; }).filter(Boolean).join(', ');
        return [l.length ? 'You are in ' + pl(l.length, 'chama', 'chamas') + (names ? ': ' + names : '') + '.' : 'You are not in any chama yet.', l.length ? 'Uko kwenye chama ' + l.length + (names ? ': ' + names : '') + '.' : 'Bado hujajiunga na chama.']; } },
    { id: 'payment-requests', page: 'money', sensitive: true, path: '/api/money/requests/incoming', test: function (n) { return /\b(payment requests?|money requests?|maombi ya malipo)\b/.test(n) && !NOT_ACTION.test(n); },
      say: function (j) { var l = (j.requests || (j.data && j.data.requests) || []).filter(function (r) { return !r.status || r.status === 'requested'; }), c = l.length;
        return [c ? 'You have ' + pl(c, 'pending payment request', 'pending payment requests') + ' to pay.' : 'You have no pending payment requests.', c ? 'Una maombi ' + c + ' ya malipo yanayosubiri.' : 'Huna maombi ya malipo yanayosubiri.']; } },
    { id: 'games-progress', page: 'games', path: '/api/games/progress', test: function (n) { return /\b(coins?|gems?|level|streak|xp|sarafu)\b/.test(n) && /\b(how many|how much|what is|what s|my|ngapi|kiasi|nina)\b/.test(n) && !NOT_ACTION.test(n); },
      say: function (j) { var p = j.progress || j.data || j; return ['You have ' + Number(p.coins || 0) + ' coins and ' + Number(p.gems || 0) + ' gems. You are level ' + Number(p.level || 1) + ' with a ' + Number(p.streak || 0) + ' day streak.', 'Una sarafu ' + Number(p.coins || 0) + ' na vito ' + Number(p.gems || 0) + '. Uko ngazi ya ' + Number(p.level || 1) + ', mfululizo wa siku ' + Number(p.streak || 0) + '.']; } }
  ];
  /* Saved answers for offline use. Private money answers are never written to storage; entries are tied to the signed-in token. */
  function owner() { var c = (V._cfg && V._cfg()) || {}, t = ''; try { t = c.getToken ? c.getToken() : ''; } catch (_) {} if (!t) return ''; var h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return String(h); }
  function saveAnswer(id, a) { try { var o = owner(); if (o) root.localStorage.setItem('necpra_voice_ans_' + id, JSON.stringify({ o: o, a: a, at: Date.now() })); } catch (_) {} }
  function savedAnswer(id) { try { var v = JSON.parse(root.localStorage.getItem('necpra_voice_ans_' + id) || 'null'); return v && v.o === owner() ? v : null; } catch (_) { return null; } }
  /* A reply without the expected data is "unavailable", never "zero". */
  var SHAPE = { 'friend-requests': ['requests', 'data', 'items'], 'friend-count': ['pagination', 'friends'], 'unread': ['data', 'counts'], 'wallet-balance': ['balance'], 'wallet-spent': ['spentThisMonth'], 'wallet-received': ['receivedThisMonth'], 'chama-count': ['circles'], 'payment-requests': ['requests'], 'games-progress': ['coins'] };
  function usable(id, j) {
    if (!j || j.success === false || j.ok === false) return false;
    var keys = SHAPE[id]; if (!keys) return true;
    var inner = j.data || j.progress || {};
    return keys.some(function (k) { return j[k] !== undefined || (k !== 'data' && inner[k] !== undefined) || (k === 'data' && Array.isArray(j.data)); });
  }
  async function directAnswer(text, result) {
    var n = I.norm(text);
    for (var i = 0; i < DIRECT.length; i++) {
      var d = DIRECT[i]; if (cfg.getPage() === d.page || !d.test(n)) continue;   // on its own screen, that screen answers (and shows the list)
      try {
        var j = await apiGet(d.path, 4000);
        if (!usable(d.id, j)) throw new Error('unavailable');
        var a = d.say(j), m = T(a[0], a[1]);
        if (!d.sensitive) saveAnswer(d.id, a);
        try { if (root.NecpraVoiceUI && root.NecpraVoiceUI.announce) root.NecpraVoiceUI.announce(m); } catch (_) {}   // always shown on screen
        var spoken = await V.speak(m, d.sensitive ? { sensitive: true } : { force: true });
        if (d.sensitive && !spoken) V.speak(T('It is shown on your screen. To hear private amounts read aloud, turn on “Read private info aloud” in voice settings.', 'Imeonyeshwa kwenye skrini. Ili kusikia taarifa za siri zikisomwa, washa “Soma taarifa za siri kwa sauti” kwenye mipangilio ya sauti.'));
        V.audit('voice.query', { module: d.page, outcome: 'answered-direct', lang: result.lang }); return true;
      } catch (_) {
        var old = root.navigator && root.navigator.onLine === false && !d.sensitive ? savedAnswer(d.id) : null;
        if (old) {
          var when = new Date(old.at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
          var om = T('You are offline. Saved on ' + when + ': ' + old.a[0], 'Huna mtandao. Iliyohifadhiwa ' + when + ': ' + old.a[1]);
          try { if (root.NecpraVoiceUI) root.NecpraVoiceUI.announce(om); } catch (_e) {}
          V.speak(om, { force: true }); return true;
        }
        /* otherwise fall through to the next tier */
      }
    }
    return false;
  }
  /* EXTRA PHRASES: wordings that were not understood or opened the wrong screen. to = canonical phrase the owning screen already parses;
   * say = what to tell the person (used alone for things voice does not do). Nothing here sends, pays, deletes or signs out. */
  var EXTRA = [
    { re: /^(?:show |open )?(?:my )?sent (?:friend )?requests$/, page: 'friends', to: 'sent requests' },
    { re: /^(?:who is|who s|which friends are|show) (?:my )?(?:friends )?online(?: friends)?$|^nani yuko (?:online|mtandaoni)$/, page: 'friends', to: 'show online friends' },
    { re: /^(?:what are|which are|show me|list) my groups$|^vikundi vyangu(?: ni gani)?$/, page: 'group', to: 'show my groups' },
    { re: /^(?:show|open|see|view) (?:my )?friends? (?:statuses|status|stories)$|^hali za marafiki$/, page: 'status', to: 'show friends statuses' },
    { re: /^(?:hali yangu|status yangu|nionyeshe hali yangu)$/, page: 'status', to: 'show my status' },
    { re: /^(?:record|make|take|post|add) (?:a )?(?:video|audio|voice) status$/, page: 'status', to: 'post a status', say: ['Choose video or audio on the screen to record it.', 'Chagua video au sauti kwenye skrini kurekodi.'] },
    { re: /^(?:request|ask for) (?:money|payment)(?: from .+)?$|^omba pesa(?: kwa .+)?$/, page: 'money', to: 'open payment requests', say: ['Fill in the payment request on the screen.', 'Jaza ombi la malipo kwenye skrini.'] },
    { re: /^(?:change|reset|update) (?:my )?password$|^badilisha (?:nenosiri|password)(?: yangu)?$/, page: 'settings', to: 'open security settings', say: ['Change your password on the screen. I do not take passwords by voice.', 'Badilisha nenosiri kwenye skrini. Sipokei nenosiri kwa sauti.'] },
    { re: /^(?:log ?out|sign ?out)$|^(?:toka kwenye akaunti|ondoka kwenye akaunti)$/, page: 'settings', to: 'open security settings', say: ['I do not sign you out by voice. Use the log out button on the screen.', 'Sikutoi kwenye akaunti kwa sauti. Tumia kitufe cha kutoka kwenye skrini.'] },
    { re: /^(?:change|update|set) (?:my )?(?:profile (?:photo|picture)|cover photo|display name|bio)$|^badilisha picha (?:yangu|ya wasifu)$/, page: 'settings', to: 'open profile settings', say: ['Make the change on your profile screen.', 'Fanya mabadiliko kwenye wasifu wako.'] },
    { re: /^(?:open |show )?(?:my )?backup(?: settings)?$/, page: 'settings', say: ['Settings is open. Choose Backup on the screen.', 'Mipangilio imefunguliwa. Chagua Hifadhi nakala kwenye skrini.'] },
    { re: /^(?:open|show|go to|fungua) (?:the |my )?vibes?$/, page: 'status', to: 'open vibes' },
    { re: /^(?:open|show|go to|fungua) (?:the |my )?(?:pay later|lipa baadaye)$/, say: ['I could not find a Pay Later screen to open.', 'Sikupata ukurasa wa Lipa Baadaye.'] },
    { re: /^(?:open|show|go to|fungua) (?:the |my )?(?:reports?|ripoti)$/, page: 'tools', to: 'open reports' },
    { re: /^(?:change )?(?:the )?(?:app )?language(?: to \w+)?$|^badilisha lugha(?: .+)?$/, say: ['You can speak English or Kiswahili. Change the voice language in voice settings.', 'Unaweza kuongea Kiingereza au Kiswahili. Badilisha lugha kwenye mipangilio ya sauti.'] },
    { re: /^(?:video |voice )?call (?!this |it )\S+(?: \S+)?$|^(?:please )?(?:make|start|place|begin|do) (?:a |an )?(?:video |voice )?call(?: to| with)? \S+(?: \S+)?$|^(?:ring|dial|phone) \S+(?: \S+)?$|^(?:piga simu|pigia simu|mpigie|pigia)(?: kwa)? .+$/, say: ['I cannot place calls by voice.', 'Siwezi kupiga simu kwa sauti.'] },
    { re: /^(?:open |show |play )?(?:the )?daily challenge$/, page: 'games', say: ['The Daily challenge is inside Trivia and Block Puzzle. Say play trivia or play block puzzle.', 'Changamoto ya kila siku iko ndani ya Trivia na Block Puzzle.'] },
    { re: /^(?:play |open )?water ?sort$/, say: ['I do not have a Water Sort game I can open.', 'Sina mchezo wa Water Sort ninaoweza kufungua.'] }
  ];
  async function extraPhrase(result) {
    var n = I.norm(result.transcript), m;
    var vn = /^(?:send|record) (?:a )?voice (?:note|message) to (.+)$/.exec(n);
    var sw1 = /^(?:nitumie|tuma|mtumie) ujumbe kwa (\S+) (.+)$/.exec(n);
    var gs = /^send (?:a )?message to (?:the )?(.+?) group (?:saying|that) (.+)$/i.exec(clean(result.transcript));
    var x = null;
    if (vn) x = { page: 'messages', to: 'open chat with ' + vn[1], say: ['Use the microphone button in the chat to record your voice note.', 'Tumia kitufe cha kipaza sauti kwenye mazungumzo kurekodi.'] };
    else if (sw1) x = { page: 'messages', to: 'send a message to ' + sw1[1] + ' saying ' + sw1[2] };
    else if (gs) x = { page: 'group', to: 'send a message to the group ' + gs[1] + ' saying ' + gs[2] };
    else { for (var i = 0; i < EXTRA.length; i++) if (EXTRA[i].re.test(n)) { x = EXTRA[i]; break; } }
    if (!x) return null;
    if (x.page) {
      if (cfg.allowedPages.indexOf(x.page) < 0) return null;
      if (cfg.getPage() !== x.page) cfg.navigate(x.page);
      if (x.to && !(await forward(x.page, Object.assign({}, result, { transcript: x.to, alternatives: [], __understood: true })))) return false;
    }
    if (x.say) V.speak(T(x.say[0], x.say[1]), { force: true });
    V.audit('voice.nav', { module: x.page || 'shell', outcome: 'executed', lang: result.lang });
    return true;
  }
  async function handle(result) {
    var text = result.transcript, K = root.NecpraVoiceKnowledge;
    // Phrases an ADMIN taught the assistant win over built-in matching (exact phrase only). A reply is spoken; an action runs on its own screen.
    var AD = root.NecpraVoiceNLU;
    if (AD && !result.__understood && !result.usedAlternative && !(K && K.isWake(text))) {
      var hit = AD.matchAdmin(result);
      if (hit && hit.kind === 'reply') { V.speak(T(hit.say.en, hit.say.sw), { force: true }); V.audit('voice.nav', { module: 'shell', outcome: 'admin-reply', lang: result.lang }); return true; }
      if (hit && hit.kind === 'action' && (await runUnderstood(hit, result, null))) return true;
    }
    // "open voice": switch on Hands-Free so the user can keep talking with no taps (needs the one-time consent the first time).
    if (K && K.isWake(text)) {
      var HF = root.NecpraHandsFree;
      if (HF && !HF.isOn()) { HF.enable({ skipConsent: !!V.getSettings().handsFree }); return true; }
      V.speak(T('I am listening. What would you like to do?', 'Nasikiliza. Unataka kufanya nini?'), { force: true }); return true;
    }
    text = clean(text).replace(/^(?:(?:hey|hi|ok|okay)\s+)?(?:(?:can|could|would|will)\s+you\s+)(?:please\s+)?/i, ''); result = Object.assign({}, result, { transcript: text }); // "can you open settings" is the command "open settings"
    // GROUPS FIRST: on the Groups screen its own words (members, admins, polls, invite link, send to group...) must not be taken by Messenger, Wallet or Chama.
    // The Groups module answers false for anything it does not recognise, so nothing else changes.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'group' && cfg.allowedPages.indexOf('group') >= 0) {
      if (await forward('group', result)) { V.audit('voice.nav', { module: 'group', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    // STATUS FIRST: on the Status screen its own commands ("show John status", "show my status", "who viewed my status", react, reply, next,
    // open vibes, search, filter...) used to be answered by the generic "Opening Status." page rule or taken by other modules, so nothing
    // happened on screen. The Status module answers false for anything it does not recognise, so everything else carries on unchanged.
    // Money words are left to Wallet.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'status' && cfg.allowedPages.indexOf('status') >= 0 && !MSG_MONEY.test(text)) {
      if (await forward('status', result)) { V.audit('voice.nav', { module: 'status', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    // HANDS-FREE by voice from any screen. Turning it ON still shows the consent dialog (never silent); OFF is immediate.
    var hfT = clean(text).replace(/[.!?,]+$/, '').toLowerCase();
    if (root.NecpraHandsFree && /hands[- ]?free/.test(hfT)) {
      if (/^(?:please\s+|tafadhali\s+)?(?:(?:turn|switch)\s+off|disable|deactivate|stop|exit|quit|end|zima|acha|ondoa)\s+(?:the\s+)?hands[- ]?free(?:\s+mode)?$|^hands[- ]?free(?:\s+mode)?\s+off$/.test(hfT)) { root.NecpraHandsFree.disable(); V.speak(T('Hands-free is off.', 'Hands-free imezimwa.'), { force: true }); V.audit('voice.nav', { module: 'handsfree', outcome: 'off', lang: result.lang }); return true; }
      if (/^(?:please\s+|tafadhali\s+)?(?:(?:i\s+(?:want|need)\s+|nataka\s+|naomba\s+)?(?:to\s+)?(?:(?:(?:turn|switch)\s+on|switch to|enable|activate|start|open|begin|use|washa|anzisha|wezesha|weka|fungua)\s+)?)?(?:the\s+)?hands[- ]?free(?:\s+mode)?(?:\s+on)?$/.test(hfT)) { root.NecpraHandsFree.enable({}); V.audit('voice.nav', { module: 'handsfree', outcome: 'on-requested', lang: result.lang }); return true; }
    }
    // ADMIN FIRST: on the Admin screen (admins only) its own words reach the Admin module before Money ("seller payments"), Settings ("open settings", "notifications"),
    // Status ("stats") and Friends ("users"). Navigation only; the module answers false for anything it does not recognise.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'admin' && cfg.allowedPages.indexOf('admin') >= 0 && (root.__necpraIsAdmin === true || (root.__necpraIsAdmin == null && !!(doc.body && doc.body.classList.contains('is-admin'))))) {
      if (await forward('admin', result)) { V.audit('voice.nav', { module: 'admin', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    // GAMES FIRST: on the Games screen its own wording (play / quit / level / sound / coins / answers) belongs to the arcade before generic rules
    // ("washa sauti" used to start Hands-Free, "coin balance" read the wallet). The arcade answers false for anything it does not recognise.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'games' && cfg.allowedPages.indexOf('games') >= 0 && (!MSG_MONEY.test(text) || /\bcoins?\b/i.test(text))) {
      if (await forward('games', result)) { V.audit('voice.nav', { module: 'games', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    // SETTINGS FIRST: on the Settings screen, switch / drop-down / section / question wording belongs to Settings before generic rules and other modules.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'settings' && cfg.allowedPages.indexOf('settings') >= 0 && (!MSG_MONEY.test(text) || /\b(?:settings?|mipangilio)\b/i.test(text))) {
      if (await forward('settings', result)) { V.audit('voice.nav', { module: 'settings', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    // MONEY FIRST: on the Money screen its own wallet / goals / chama / request words must reach the Money module before the generic
    // page rules ("Opening Wallet"), server answers and other modules. Money answers false for anything it does not recognise.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'money' && cfg.allowedPages.indexOf('money') >= 0 && root.NecpraVoiceMoneyNLU && root.NecpraVoiceMoneyNLU.parse(text, { here: true })) {
      if (await forward('money', result)) { V.audit('voice.nav', { module: 'money', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    // MESSENGER FIRST: on the Messages screen its own words (chats, unread, starred, forward, pin, mute, summarise, encryption help...) must not be taken by other modules.
    // Money words are excluded so "send 500 to John" still goes to Wallet; the Messenger answers false for anything it does not recognise.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'messages' && cfg.allowedPages.indexOf('messages') >= 0 && MSG_WORDS.test(text) && !MSG_MONEY.test(text)) {
      if (await forward('messages', result)) { V.audit('voice.nav', { module: 'messages', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    // FRIENDS FIRST: on the Friends screen its own words must not be taken by Wallet ("requests", "blocked"), Messenger ("block John"), Groups or Settings.
    // From other screens only words that clearly name a Friends feature are claimed. parse() returns null for everything else, so nothing changes for it.
    var FR = root.NecpraVoiceFriends;
    if (FR && !result.__understood && !result.usedAlternative && cfg.allowedPages.indexOf('friends') >= 0) {
      var fromPage = cfg.getPage(), onFriends = fromPage === 'friends';
      if (FR.parse(text, { here: onFriends })) {
        if (!onFriends) { if (await directAnswer(text, result)) return true; cfg.navigate('friends'); }
        if (await forward('friends', result)) { V.audit('voice.nav', { module: 'friends', outcome: 'executed-in-module', lang: result.lang }); return true; }
        if (!onFriends && fromPage) cfg.navigate(fromPage, { returning: true });
      }
    }
    // DUKA FIRST: on the DUKA screen its own shop words (expenses, spent, owes, balance, stock, sales, reports, bills) must not be taken by Wallet or the server wallet answers.
    if (!result.__understood && !result.usedAlternative && cfg.getPage() === 'tools' && cfg.allowedPages.indexOf('tools') >= 0 && DUKA_WORDS.test(text) && !/\b(?:my|yangu)\s+(?:wallet\s+)?(?:balance|salio)\b|\bwallet\b|\bm-?pesa\b|\bpochi\b/i.test(text)) {
      if (await forward('tools', result)) { V.audit('voice.nav', { module: 'tools', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    if (I.normalizeUtterance) { text = I.normalizeUtterance(text) || text; result = Object.assign({}, result, { transcript: text }); } // "please open the shama screen" / bare "chama" -> "open chama"
    // FOLLOW-UP: "what about yesterday?" repeats the last shop question for another period.
    if (!result.__understood && !result.usedAlternative) {
      var follow = /^(?:and|what about|how about|na|vipi|je)\b.*\b(?:today|yesterday|week|month|leo|jana|wiki|mwezi)\b/i.test(text);
      if (follow && lastQuestion && Date.now() - lastQuestion.at < 300000 && root.NecpraVoiceUnderstand) {
        var fu = await root.NecpraVoiceUnderstand.rewrite(result, cfg.getPage(), { previous: lastQuestion.text });
        if (fu && fu.spoken) return true;
        if (fu && fu.phrase && (await runUnderstood(fu, result, cfg.getPage()))) return true;
      } else if (!follow) lastQuestion = { text: text, at: Date.now() };
    }
    if (!result.__understood) { var ex = await extraPhrase(result); if (ex !== null) return ex; }
    // Let Money's detailed built-in FAQ run before the broad guide. Both are local and work without a backend.
    // Otherwise questions such as "how does an M-PESA deposit work?" are swallowed by the generic Money overview.
    var moneyIntent = root.NecpraVoiceMoneyNLU && root.NecpraVoiceMoneyNLU.parse(text);
    // FIX: Money's NLU reads the word "requests" as its own payment requests, so "show my friend requests" opened the Wallet. Friend talk without any money word belongs to Friends.
    if (moneyIntent && /\b(friends?|marafiki|rafiki|urafiki)\b/i.test(text) && !/\b(payment|pay|money|pesa|malipo|chama|circle|wallet|pochi|m-?pesa)\b/i.test(text)) moneyIntent = null;
    if (moneyIntent && moneyIntent.type === 'help' && cfg.allowedPages.indexOf('money') >= 0) {
      if (cfg.getPage() !== 'money') cfg.navigate('money');
      if (await forward('money', result)) { V.audit('voice.nav', { module: 'money', outcome: 'answered-local-help', lang: result.lang }); return true; }
    }
    if (!result.__understood && (await directAnswer(text, result))) return true;   // TIER 1: instant answer from the server, no screen switch
    if (moneyIntent && cfg.allowedPages.indexOf('money') >= 0) { // wallet / chama / orders / prepared payment
      if (cfg.getPage() !== 'money') cfg.navigate('money');
      if (await forward('money', result)) return true;
    }
    // "open chat with Denis" / "I want to chat with Denis" from ANY screen (wallet, status, games...): go to Messenger AND open that person's chat.
    // This runs before screen navigation, because "open chat with Denis" also contains the word "chat".
    var oc = I.parseOpenChat(text);
    if (oc && !oc.soft && cfg.allowedPages.indexOf('messages') >= 0) {
      if (cfg.getPage() !== 'messages') cfg.navigate('messages');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      return forward('messages', result);
    }
    // Chat-list actions by voice from ANY screen when a person is NAMED ("archive chat with Denis", "mute Denis", "block Denis"): go to Messenger and hand the words
    // over. Messenger asks for confirmation before archive / delete / block. Checked before Settings so "zima arifa za <name>" is never read as a setting.
    var cact = I.parseChatAction ? I.parseChatAction(text) : null;
    if (cact && cact.name && cfg.allowedPages.indexOf('messages') >= 0) {
      if (cfg.getPage() !== 'messages') cfg.navigate('messages');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      return forward('messages', result);
    }
    // Leaving / adding someone to a NAMED group from any screen ("leave the Family group", "add Denis to the Family group"): go to Groups and hand the words over.
    // Groups asks for a spoken yes first (and leaving also shows the app's own prompt).
    if (cfg.allowedPages.indexOf('group') >= 0 && /^(?:please\s+|tafadhali\s+)?(?:(?:leave|ondoka kwenye|toka kwenye)\s+(?:the\s+)?.+?\s+(?:group|kikundi)|(?:add|ongeza)\s+.+?\s+(?:to|in|into|kwenye|kwa)\s+(?:the\s+)?.+?\s+(?:group|kikundi))$/i.test(clean(text)) && !/\bas a friend\b/i.test(text)) {
      if (cfg.getPage() !== 'group') cfg.navigate('group');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      return forward('group', result);
    }
    // Group admin by voice from ANY screen when the group is NAMED or the words carry everything needed: "create a group Family with Denis and Mary",
    // "remove Denis from the Family group", "rename the Family group to Crew". Groups asks for a spoken yes before it changes anything.
    if (cfg.allowedPages.indexOf('group') >= 0 && !/\bas a friend\b/i.test(text) && /^(?:please\s+|tafadhali\s+)?(?:(?:create|make|start|unda|anzisha)\s+(?:a\s+|new\s+)*(?:group|kikundi)\s+(?:(?:called|named|iitwayo)\s+)?.+?\s+(?:with|and add|na wanachama|pamoja na)\s+.+|(?:remove|kick(?:\s+out)?|ondoa|mfukuze)\s+.+?\s+(?:from|out of|kwenye|katika)\s+(?:the\s+)?.+?\s+(?:group|kikundi)|(?:make|promote|mfanye)\s+.+?\s+(?:to\s+|an?\s+)?(?:group\s+)?(?:admin|msimamizi)\s+(?:in|of|wa|kwenye)\s+(?:the\s+)?.+?\s+(?:group|kikundi))$/i.test(clean(text))) {
      if (cfg.getPage() !== 'group') cfg.navigate('group');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      return forward('group', result);
    }
    // Settings by voice from ANY screen: "open privacy settings", "turn off read receipts", "dark mode". Runs before parseNav, which would only open
    // the bare Settings page (or Messenger for "chat settings") and lose the request.
    if (cfg.allowedPages.indexOf('settings') >= 0 && (/^(?:please\s+|tafadhali\s+)?(?:open|go to|show|take me to|fungua|nenda kwa|nipeleke|nionyeshe)\s+(?:the\s+|my\s+)?(?:(?:profile|security|privacy|notifications?|appearance|storage|backup|advanced|danger)(?:\s+settings?)?|(?:help|contact us|terms(?: of service| and conditions)?)|(?:chat|friends?|groups?|status|mood)\s+settings?|mipangilio ya .+)$/i.test(clean(text)) ||
        (/^(?:please\s+)?(?:(?:turn|switch|set)\s+(?:on|off)\s+|(?:enable|disable|activate|deactivate|washa|zima)\s+)/i.test(clean(text)) && /(receipts?|last seen|typing|online status|profile photo|notifications?|sounds?|vibrat|previews?|dark mode|light mode|theme|wallpaper|auto.?download|enter|suggestions?|discovery|read)/i.test(text)) || /^(?:dark mode|light mode|use dark mode|use light mode)$/i.test(clean(text)))) {
      if (cfg.getPage() !== 'settings') cfg.navigate('settings');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      return forward('settings', result);
    }
    // Admin by voice from ANY screen, ADMINS ONLY: "open admin", "open admin orders", "fungua admin". Navigation only; the Admin module and the server re-check the role.
    // For everyone else this branch is skipped, so "open admin" is not special (a contact called Admin still opens normally) and nothing reveals the module.
    var am = /^(?:please\s+|tafadhali\s+)?(?:open|go to|show(?: me)?|take me to|fungua|nenda kwa|nipeleke|nionyeshe)\s+(?:the\s+|my\s+)?(?:admin|msimamizi|usimamizi)(?:\s+(?:panel|module|dashboard|paneli|menu))?(?:\s+(.+))?$/i.exec(clean(text));
    var adminNow = root.__necpraIsAdmin === true || (root.__necpraIsAdmin == null && !!(doc.body && doc.body.classList.contains('is-admin')));
    if (am && adminNow && cfg.allowedPages.indexOf('admin') >= 0) {
      if (cfg.getPage() !== 'admin') cfg.navigate('admin');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      var rest = clean(am[1] || '');
      if (rest && (await forward('admin', Object.assign({}, result, { transcript: 'open ' + rest, alternatives: [] })))) return true;
      V.speak(T('Opening Admin.', 'Inafungua Admin.'));
      return true;
    }
    // Games by voice from ANY screen: "play chess", "start trivia".
    if (cfg.allowedPages.indexOf('games') >= 0 && /^(?:please\s+|tafadhali\s+)?(?:(?:i\s+(?:want|wanna)\s+to\s+)?(?:play|start|launch|open|begin|fungua|cheza|anza))\s+(?:a\s+game\s+of\s+|the\s+game\s+|a\s+game\s+|game\s+|the\s+|some\s+|a\s+)?(?:chess|chesi|trivia|quiz|cross\s*word|block(?:s| puzzle)?|tetris|word ?connect)(?:\s+game)?$/i.test(clean(text))) {
      if (cfg.getPage() !== 'games') cfg.navigate('games');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      return forward('games', result);
    }
    // "open group Family" / "tell the Family group saying ...": go to Groups AND hand the words over. This must run before parseNav, which would only open the Groups list and lose the group name.
    if (cfg.allowedPages.indexOf('group') >= 0 && /^(?:please\s+|tafadhali\s+)?(?:(?:open|go to|show|fungua|nenda kwa|take me to|nipeleke)\s+(?:to\s+)?(?:the\s+|my\s+)?(?:group|kikundi)\s+(?!list\b|settings\b)\S|(?:open|go to|fungua|nenda kwa)\s+(?:the\s+|my\s+)?.+?\s+(?:group|kikundi)$|(?:send|post|write|tuma|andika)\s+(?:a\s+)?(?:message\s+|ujumbe\s+)?(?:to\s+|kwa\s+)?(?:the\s+)?(?:group|kikundi)\s+\S|(?:tell|message|mwambie)\s+(?:the\s+)?.+?\s+(?:group|kikundi)\s+\S|(?:tell|message|mwambie)\s+(?:the\s+)?(?:group|everyone|wote)\s+\S)/i.test(clean(text))) {
      if (cfg.getPage() !== 'group') cfg.navigate('group');
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      return forward('group', result);
    }
    // Inventory questions must always reach DUKA, even when the user is speaking
    // from another module. Treat singular/plural and common shop wording as live data
    // questions, not as generic help text or an unrecognised command.
    var dukaInventoryQuestion = /\b(?:how many|number of|count|total|idadi ya|bidhaa ngapi|ngapi)\b.*\b(?:products?|items?|goods|bidhaa)\b|\b(?:products?|items?|goods|bidhaa)\b.*\b(?:do we have|do i have|have we got|in (?:my |our |the )?(?:shop|store|duka|inventory)|available)\b/i.test(clean(text));
    if (dukaInventoryQuestion && cfg.allowedPages.indexOf('tools') >= 0) {
      var inventoryPreviousPage = cfg.getPage();
      if (inventoryPreviousPage !== 'tools') cfg.navigate('tools');
      if (await forward('tools', result)) { V.audit('voice.nav', { module: 'tools', outcome: 'answered-inventory', lang: result.lang }); return true; }
      if (inventoryPreviousPage && inventoryPreviousPage !== 'tools') cfg.navigate(inventoryPreviousPage, { returning: true });
    }
    // "How many sales have I sold today?" is a QUESTION about the shop's records: DUKA answers it, from any screen.
    if (I.isSalesQuestion && I.isSalesQuestion(text) && cfg.allowedPages.indexOf('tools') >= 0) {
      var salesPreviousPage = cfg.getPage();
      if (salesPreviousPage !== 'tools') cfg.navigate('tools');
      if (await forward('tools', result)) { V.audit('voice.nav', { module: 'tools', outcome: 'answered-sales', lang: result.lang }); return true; }
      if (salesPreviousPage && salesPreviousPage !== 'tools') cfg.navigate(salesPreviousPage, { returning: true });
    }
    // DUKA operations are routed to the shop module with the original words intact. The module opens a form or screen;
    // the universal assistant remains the only microphone and money/stock changes still need on-screen confirmation.
    var dukaOperation = /\b(?:held bills?|parked bills?|hold this bill|resume bill|discard held|barcode|bar code|scan (?:a )?(?:product|item|code)|receive stock|stock receiving|register supplier|add supplier|supplier registration|create group order|start group order|group order|group buying|buy together|stock loss|spoiled stock|record spoilage|sync now|sync status|pending changes|offline changes)\b/i.test(clean(text));
    if (dukaOperation && cfg.allowedPages.indexOf('tools') >= 0) {
      var previousPage = cfg.getPage();
      if (previousPage !== 'tools') cfg.navigate('tools');
      if (await forward('tools', result)) { V.audit('voice.nav', { module: 'tools', outcome: 'executed', lang: result.lang }); return true; }
      if (previousPage && previousPage !== 'tools') cfg.navigate(previousPage, { returning: true });
    }
    // IN-MODULE FIRST: the screen the user is looking at gets the first chance at words naming its own tabs, before module navigation can swallow them.
    if (cfg.getPage() === 'tools' && DUKA_OWN.test(clean(text)) && cfg.allowedPages.indexOf('tools') >= 0) {
      if (await forward('tools', result)) { V.audit('voice.nav', { module: 'tools', outcome: 'executed-in-module', lang: result.lang }); return true; }
    }
    var nav = I.parseNav(text);
    if (nav && nav.type === 'back') { V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang }); (cfg.back || function () { root.history.back(); })(); return true; }
    if (nav && nav.type === 'navigate') {
      if (cfg.allowedPages.indexOf(nav.page) < 0) return false;
      cfg.navigate(nav.page); var label = I.PAGE_LABEL[nav.page][sw() ? 1 : 0];
      V.audit('voice.nav', { module: 'shell', outcome: 'executed', lang: result.lang });
      V.speak(T('Opening ' + label + '.', 'Inafungua ' + label + '.'));
      return true;
    }
    if (oc && oc.soft && cfg.allowedPages.indexOf('messages') >= 0) { // bare "open Denis": only a chat if Denis is a real contact
      var here = cfg.getPage();
      // A bare "open <something>" inside DUKA / Wallet is far more likely one of that screen's own features than a person: let the open screen try first (no Messenger round trip, no screen switching).
      if ((here === 'tools' || here === 'money') && await forward(here, result)) return true;
      var known = here === 'messages' ? true : await isContact(result);
      if (known === true || known === null) {                          // null: Messenger not loaded yet, so try it and come back if it is not a person
        if (here !== 'messages') cfg.navigate('messages');
        if (await forward('messages', result)) return true;
        if (here && here !== 'messages') cfg.navigate(here, { returning: true });
      }
    }
    if (I.parseMessengerIntent(text, [])) { // Messenger claims it: go there, then hand it over so the right conversation opens
      if (cfg.getPage() !== 'messages') cfg.navigate('messages');
      return forward('messages', result);
    }
    var localSaleStatement = I.isSaleStatement(text) || (root.NecpraVoiceSalesNLU && root.NecpraVoiceSalesNLU.looksLikeSaleStatement && root.NecpraVoiceSalesNLU.looksLikeSaleStatement(text));
    if (localSaleStatement && cfg.allowedPages.indexOf('tools') >= 0) { // "I sold…" from any screen goes to DUKA SMART, including locally recognised sale wording
      if (cfg.getPage() !== 'tools') cfg.navigate('tools'); return forward('tools', result);
    }
    var page = cfg.getPage(), done = page ? await forward(page, result) : false; // anything else goes to the screen the user is looking at
    if (done) return true;
    // Route data/action questions to the owning module BEFORE optional network AI. This keeps ordinary
    // cross-module requests working even when the user is offline or the AI helper is disabled/slow.
    var topic = I.topicOf ? I.topicOf(text) : null;
    // TIER 2: a question about ANOTHER screen's data that tier 1 does not know (DUKA sales / profit / stock, etc.): ask the Intelligence Engine first, with a short timeout,
    // instead of switching screens and waiting. If it has no answer we continue to tier 3 (open the owning screen) exactly as before.
    if (!result.__understood && !result.usedAlternative && (topic || /\b(sell|sold|sale|sales|profit|stock|owe|expenses?)\b/.test(I.norm(text))) && topic !== page && QUESTION.test(I.norm(text)) && root.NecpraVoiceUnderstand && !(root.navigator && root.navigator.onLine === false)) {
      result.__engineTried = true;
      var fast = await root.NecpraVoiceUnderstand.rewrite(result, page, { fast: true, timeoutMs: 2500 });
      if (fast && fast.spoken) return true;
      if (fast && fast.phrase && (await runUnderstood(fast, result, page))) return true;
    }
    if (topic && topic !== page && cfg.allowedPages.indexOf(topic) >= 0) {
      var questionPreviousPage = page;
      cfg.navigate(topic);
      if (await forward(topic, result)) { V.audit('voice.nav', { module: topic, outcome: 'answered-natural-question', lang: result.lang }); return true; }
      if (questionPreviousPage && cfg.getPage() !== questionPreviousPage) cfg.navigate(questionPreviousPage, { returning: true });
    }
    // The owning screen gets first chance to answer its detailed built-in FAQ. Only then use the broad offline guide.
    // This prevents general topic summaries from swallowing feature-specific questions in any module.
    if (K && K.isHowTo(text) && K.respond(text)) return true;
    // Nothing on screen understood it. (1) Free in-app understanding: many ways of saying each action, English / Kiswahili / Sheng, no network.
    // It yields a canonical phrase that the screens' own handlers parse, so their confirmations and privacy rules still apply.
    var NLU = root.NecpraVoiceNLU;
    if (!result.__understood && !result.usedAlternative && NLU) {
      var local = NLU.understand(result, page);
      if (local && local.kind === 'action') { if (await runUnderstood(local, result, page)) return true; result.__understood = true; }   // found the action but its screen could not do it: do not also pay for the AI
      else if (local && local.kind === 'ambiguous') {   // two actions fit equally: ask, never guess
        V.speak(T('Did you mean: ' + local.options[0].label + ', or ' + local.options[1].label + '?', 'Unamaanisha: ' + local.options[0].label + ', au ' + local.options[1].label + '?'), { force: true }); return true;
      } else if (local && local.kind === 'need') { V.speak(local.say, { force: true }); return true; }   // the action is clear but the name/amount is missing
    }
    // (2) NECPRA Intelligence Engine on our own backend (free, no third-party AI; only if the backend has it on and the user allows it). Silent no-op when off, offline, slow or unsure.
    if (!result.__understood && !result.__engineTried && !result.usedAlternative && root.NecpraVoiceUnderstand && !(root.navigator && root.navigator.onLine === false)) {   // the Intelligence Engine needs the network: offline, skip it silently
      // FIX (NO SIGN OF LIFE WHILE THE HELPER THINKS): say so after 1.5s instead of staying silent.
      var _wait = setTimeout(function () { try { V.speak(T('One moment…', 'Subiri kidogo…'), { force: true }); } catch (_) {} }, 1500);
      var u; try { u = await root.NecpraVoiceUnderstand.rewrite(result, page); } finally { clearTimeout(_wait); }
      if (u && u.spoken) return true;   // the engine answered or asked a question out loud
      if (u && u.phrase && (await runUnderstood(u, result, page))) return true;
    }
    if (!result.__understood && !result.usedAlternative && NLU && V.getSettings().logUnheard) NLU.logUnheard(result.transcript);   // opt-in, stays on the phone
    return false; // not something any screen could do: the caller says so honestly and points to "what can you do" (never a made-up answer)
  }

  function init(c) {
    cfg = Object.assign({ allowedPages: ['messages', 'money', 'friends', 'tools', 'group', 'status', 'settings', 'games', 'admin'] }, c);
    V.registerHandler('shell', handle);
    try { setTimeout(function () { if (root.NecpraVoiceNLU) root.NecpraVoiceNLU.syncPhrases(true); }, 4000); } catch (_) {}   // fetch phrases the admin taught (cached on the phone afterwards)
    return true;
  }
  root.NecpraVoiceShell = { init: init, _handle: handle };
})(typeof window !== 'undefined' ? window : globalThis);