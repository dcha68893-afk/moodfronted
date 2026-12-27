/*! NECPRA Voice Status (status.html). Drives the Status screen through its own buttons, so every rule the screen already has
 *  (audience, 24h expiry, E2E replies, reporting) still applies. Posting, replying and deleting always ask for confirmation. */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, UI = root.NecpraVoiceUI, R = root.NecpraVoiceRemote, I = root.NecpraVoiceIntents;
  if (!V || !UI || !R || !I) return;
  var T = UI.T, doc = root.document, busy = false;

  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function q(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function say(en, sw) { var m = T(en, sw); UI.announce(m); return V.speak(m); }
  function ask(prompt) { return function () { return R.capture({ mode: 'command', prompt: prompt, spokenPrompt: prompt }).then(function (r) { return r && r.ok ? r.transcript : ''; }); }; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitFor(fn, ms) { var end = Date.now() + (ms || 3000); while (Date.now() < end) { var v = fn(); if (v) return v; await sleep(120); } return null; }
  function click(el) { if (!el) return false; el.click(); return true; }
  function setVal(el, v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
  // ROOT-CAUSE FIX: the viewer, Vibes, composer, comments and interests panels are NOT emptied when they are closed - ProfessionalStatus.js only
  // removes their "open" class and leaves the old buttons in the DOM. These checks used to look for the buttons alone, so after ANY panel had been
  // closed the voice module still believed it was open: "show my status" said "Opening your status." while nothing opened, "close" clicked an
  // invisible button, and "post a status" typed into (and could publish from) a closed, stale composer. Only buttons inside an open panel count.
  function openEl(sel) { return qa(sel).filter(function (e) { var c = e.closest('[data-viewer],[data-vibes],[data-composer],[data-interests]'); return c && c.classList.contains('open'); })[0] || null; }
  // An own-status viewer has no reaction buttons (you cannot react to yourself), so the close button is what marks any open viewer.
  function viewerOpen() { return !!openEl('[data-viewer] [data-vclose]'); }
  function vibesOpen() { return !!openEl('[data-vibes] [data-rclose]'); }
  function people() { return qa('.ns-person[data-user]').map(function (el) { var n = q('.ns-person-name', el); return { id: el.getAttribute('data-user'), name: clean(n && n.textContent), el: el }; }).filter(function (x) { return x.name; }); }
  async function confirmYes(title, yes) { var i = await UI.choose({ title: title, options: [{ label: yes }], voiceAnswer: ask(T('Say yes to confirm, or cancel.', 'Sema ndiyo kuthibitisha, au ghairi.')) }); return i === 0; }
  function toastText() { var t = q('.ns-toast'); return clean(t && t.textContent); }

  var EMOJI = { love: '❤️', heart: '❤️', like: '❤️', moyo: '❤️', laugh: '😂', funny: '😂', haha: '😂', cheka: '😂', fire: '🔥', moto: '🔥', 'heart eyes': '😍', wow: '😍', clap: '👏', applause: '👏', makofi: '👏', hundred: '💯' };

  function parse(input) {
    var s = clean(input).replace(/[.!?,]+$/, '').replace(/\s+(?:please|pls|tafadhali|sasa|now)$/i, '').replace(/\b([a-z]+)\s+s\s+(status|statuses|moment|moments|story|stories)\b/i, "$1's $2"), n = I.norm(s), m;
    s = s.replace(/^(?:(?:hey|hi|ok|okay|so|now)\s+)?(?:please\s+|tafadhali\s+)?(?:can you\s+|could you\s+|would you\s+)?(?:please\s+)?(?:i\s+(?:want|wanna|need|would like)\s+to\s+|let me\s+|nataka\s+|naomba\s+)?/i, ''); n = I.norm(s);
    if ((m = /^(?:post|share|add|put|weka|chapisha|kuweka|kuchapisha|kuandika)\s+(?:a\s+|new\s+|another\s+)*(?:status|moment|story|hali)\s*(?:saying|that says|that|says|:|kwamba|inayosema)?\s*(.*)$/i.exec(s)) || (m = /^(?:update|change|set|badilisha)\s+my\s+status\s+(?:to|kuwa)\s+(.+)$/i.exec(s))) return { type: 'post', text: clean(m[1]) };
    if ((m = /^(?:post|share|put|add|weka|chapisha)\s+(.+?)\s+(?:to|on|in|as|into|kwenye|kama)\s+(?:my\s+|a\s+|new\s+)*(?:status|moment|story|hali)$/i.exec(s))) {   // "post hello to status", "post this word on my status"
      var body = clean(m[1]).replace(/^(?:the\s+)?(?:following\s+)?(?:words?|text|message|this)\s*(?:saying|that|:)?\s*/i, '');
      if (/^(?:this|the|that)?\s*(?:word|words|text|message|thing)?$/i.test(body)) body = '';   // "post this word to status": the words come next, ask for them
      return { type: 'post', text: clean(body) };
    }
    if (/^(?:new|create|add|start|write|make|andika|unda|tengeneza)\s+(?:a\s+|new\s+|another\s+)*(?:status|moment|story|hali)(?:\s+mpya)?$|^(?:hali|status)\s+mpya$/.test(n)) return { type: 'post', text: '' };
    // Your OWN status: "show my status" (used to find nothing because "my" is not a person) and "who viewed my status" (viewer names only the owner may see).
    if (/^(?:who|nani)\b.*\b(?:viewed|seen|saw|watched|looked at|views?|ameona|wameona|wametazama|walioona|walitazama)\b.*\b(?:my|yangu)\b.*\b(?:status|statuses|moment|story|hali)\b/.test(n) || /^(?:who|nani)\s+(?:viewed|seen|saw|watched|has seen|has viewed|ameona|ametazama|wameona|wametazama)\s+(?:this|it|hii)$/.test(n) || /^(?:how many (?:views|people (?:viewed|saw|watched))|my status views|views on my status|idadi ya waliotazama hali yangu)\b/.test(n)) return { type: 'viewers' };
    if (/^(?:(?:show|open|view|watch|play|see|fungua|nionyeshe|angalia|kuangalia|kuona)\s+)?(?:me\s+)?(?:my|yangu)\s+(?:own\s+)?(?:status|statuses|moment|moments|story|stories|hali)$/.test(n) || /^(?:fungua|angalia|nionyeshe|kuona|kutazama|tazama|kuangalia|kufungua)\s+hali\s+yangu$/.test(n)) return { type: 'mine' };
    var NOT_PERSON = /^(?:discover|gundua|friends?|marafiki|my|all|photos?|pictures?|picha|videos?|text|maandishi|polls?|kura|public|following|for you|new|recent|latest|mpya|vibes?|moments?|statuses|status|hali|everyone|everybody)$/i;
    if ((m = /^(?:show|open|view|watch|play|see|fungua|nionyeshe|angalia|tazama|kuona|kutazama)\s+(?:me\s+)?(.+?)(?:'s|s'|’s)?\s+(?:status|statuses|moment|moments|story|stories|hali)$/i.exec(s)) && !NOT_PERSON.test(clean(m[1]).replace(/^(?:the|my)\s+/i, ''))) return { type: 'view', name: clean(m[1].replace(/^(?:the|my)\s+/i, '')) };
    if ((m = /^(?:show|open|view|watch|play|see|fungua|nionyeshe|angalia|tazama|kuona|kutazama)\s+(?:me\s+)?(?:the\s+)?(?:status|moment|story|hali)\s+(?:of|from|ya|za|kutoka kwa)\s+(.+)$/i.exec(s))) return { type: 'view', name: clean(m[1]) };
    if ((m = /^(.+?)(?:'s|s'|’s)?\s+(?:status|moment|story|hali)$/i.exec(s)) && !NOT_PERSON.test(clean(m[1])) && !/^(?:my|yangu|the|is|are|any|anyone|anybody|who|whose|nani|kuna|je|like|love|heart|penda|react|delete|remove|futa|close|reply|next|previous|save|follow|funga|close|exit|stop|toka)\b/i.test(clean(m[1])) && clean(m[1]).split(' ').length <= 3) return { type: 'view', name: clean(m[1]) };   // bare "mary status"
    if (/^(?:who|nani)\b.*\b(?:ameona|wameona|ametazama|wametazama|walioona|walitazama)\b.*\bhali yangu\b/.test(n)) return { type: 'viewers' };
    if (/^(?:follow|follow (?:this )?(?:creator|account)|mfuate|mfuatilie)$/.test(n)) return { type: 'vibe-follow', on: true };
    if (/^(?:unfollow|unfollow (?:this )?(?:creator|account)|acha kumfuata)$/.test(n)) return { type: 'vibe-follow', on: false };
    if (/^(?:save|save (?:this )?(?:vibe|video)|hifadhi|hifadhi vibe)$/.test(n)) return { type: 'vibe-save' };
    if (/^(?:open |show |read )?(?:the )?comments?$/.test(n) || /^(?:fungua|onyesha) maoni$/.test(n)) return { type: 'vibe-comments' };
    if (/^(?:(?:open|show|change|choose|edit|fungua|badilisha)\s+)?(?:my\s+)?(?:interests?|topics|mapendeleo)$/.test(n) || /^(?:change|edit|choose) (?:my )?interests?$/.test(n)) return { type: 'interests' };
    if (/^(?:next|next status|skip|inayofuata|mbele)$/.test(n)) return { type: 'next' };
    if (/^(?:previous|previous status|go back one|last status|iliyopita|nyuma kidogo)$/.test(n)) return { type: 'prev' };
    if (/^(?:close|exit|stop|funga|toka)(?:\s+(?:the\s+)?(?:status|viewer|vibes?|story|moment|hali|this|it|hii))?$/.test(n)) return { type: 'close' };
    if ((m = /^(?:react|respond|send)\s+(?:with\s+)?(?:a\s+)?(.+?)(?:\s+(?:reaction|emoji))?$/i.exec(s)) && EMOJI[I.norm(m[1])]) return { type: 'react', emoji: EMOJI[I.norm(m[1])] };
    if (/^(?:love|like|heart|penda|penda hii)(?:\s+(?:this|it|hii))?(?:\s+(?:status|vibe|moment))?$/.test(n)) return { type: 'react', emoji: '❤️' };
    if ((m = /^(?:reply|respond|jibu)(?:\s+(?:with|saying|kwamba))?\s+(.+)$/i.exec(s))) return { type: 'reply', text: clean(m[1]) };
    if (/^(?:delete|remove|futa)\s+(?:(?:this|my|hii)\s*(?:status|moment|story|hali)?|(?:status|moment|story|hali)\s+(?:yangu|hii))$/.test(n)) return { type: 'delete' };
    if (/^(?:open |go to |show |fungua )?(?:the )?(?:vibes?|vibu)$/.test(n)) return { type: 'vibes' };
    if ((m = /^(?:show|open|go to|switch to|fungua|nenda kwa)\s+(?:the\s+)?(for you|friends|public|following)\s+(?:vibes?|feed|tab)$/i.exec(s))) return { type: 'vibe-tab', tab: ({ 'for you': 'forYou' })[m[1].toLowerCase()] || m[1].toLowerCase() };
    if (/^(?:(?:show|open|go to|switch to|take me to|fungua|nenda kwa|nenda|nipeleke)\s+(?:to\s+)?(?:the\s+)?)?(?:discover|gundua)(?:\s+(?:tab|statuses|moments))?$/.test(n)) return { type: 'tab', tab: 'discover' };
    if (/^(?:show|open|go to|switch to|fungua)\s+(?:my\s+|the\s+)?(?:friends?|marafiki)(?:\s+(?:tab|statuses|moments))?$/.test(n) && /status|moment|tab|hali/.test(n)) return { type: 'tab', tab: 'friends' };
    if (/^(?:browse|show|open)\s+(?:all\s+)?(?:moments|statuses)$/.test(n)) return { type: 'browse' };
    if ((m = /^(?:search|find|look for|tafuta)\s+(?:for\s+)?(?:statuses?\s+|moments?\s+)?(?:about\s+|with\s+|by\s+)?(.+)$/i.exec(s)) && !/\b(chat|group|friend|message|ujumbe)\b/i.test(m[1])) return { type: 'search', query: clean(m[1]) };
    if ((m = /^(?:show|filter(?: by)?|only|onyesha)\s+(?:only\s+)?(all|photos?|pictures?|picha|videos?|text|maandishi|polls?|kura)(?:\s+(?:moments|statuses|hali))?(?:\s+(?:only|tu))?$/i.exec(s))) return { type: 'filter', kind: /photo|picture|picha/i.test(m[1]) ? 'image' : /video/i.test(m[1]) ? 'video' : /poll|kura/i.test(m[1]) ? 'poll' : /text|maandishi/i.test(m[1]) ? 'text' : 'all' };
    if (/^(?:how many|nina)\b.*\b(statuses|moments|hali)\b/.test(n) || (/\b(any|is there|are there|anyone|kuna|je kuna)\b/.test(n) && /\b(new\s+)?(status|statuses|moments?|hali)\b/.test(n) && !/\b(post|add|create|upload|weka|ongeza|search|find|tafuta)\b/.test(n))) return { type: 'count' };
    if (/^(?:who(?:'s| has| posted)|nani).*\b(status|posted|moments?)\b/.test(n)) return { type: 'who' };
    return null;
  }

  async function run(p, lang) {
    var meta = { module: 'status', lang: lang };
    if (p.type === 'tab') { var tb = q('[data-tab="' + p.tab + '"]'); if (!tb) return false; tb.click(); await sleep(300); await say(p.tab === 'discover' ? 'Showing Discover.' : 'Showing friends statuses.', p.tab === 'discover' ? 'Inaonyesha Gundua.' : 'Inaonyesha hali za marafiki.'); return true; }
    if (p.type === 'browse') { if (!click(q('[data-browse]'))) return false; await say('Showing all moments.', 'Inaonyesha hali zote.'); return true; }
    if (p.type === 'vibes') { if (!click(q('[data-open-vibes]'))) return false; await say('Opening Vibes.', 'Inafungua Vibes.'); return true; }
    if (p.type === 'vibe-tab') { if (!vibesOpen()) click(q('[data-open-vibes]')); var vt = await waitFor(function () { return q('[data-vibe-tab="' + p.tab + '"]'); }, 3000); if (!vt) { await say('Vibes are not ready yet.', 'Vibes bado hazijawa tayari.'); return true; } vt.click(); await say('Showing ' + p.tab.replace('forYou', 'For You') + ' vibes.', 'Inaonyesha vibes.'); return true; }
    if (p.type === 'close') { var c = openEl('[data-vclose]') || openEl('[data-rclose]') || openEl('[data-cclose]') || openEl('[data-iclose]'); if (!click(c)) { await say('Nothing to close.', 'Hakuna cha kufunga.'); return true; } return true; }
    if (p.type === 'next' || p.type === 'prev') { if (vibesOpen()) { if (!q('[data-rlike]')) { await say('There are no vibes playing right now.', 'Hakuna vibes zinazochezwa sasa.'); return true; } doc.dispatchEvent(new KeyboardEvent('keydown', { key: p.type === 'next' ? 'ArrowDown' : 'ArrowUp', bubbles: true })); await sleep(400); return true; } }
    if (p.type === 'vibe-follow' || p.type === 'vibe-save' || p.type === 'vibe-comments') {
      if (!vibesOpen()) { await say('Open Vibes first. Say open vibes.', 'Fungua Vibes kwanza. Sema fungua vibes.'); return true; }
      if (p.type === 'vibe-comments') { if (!click(q('[data-rcomment]'))) { await say('There is no vibe playing to show comments for.', 'Hakuna vibe inayochezwa ya kuonyesha maoni.'); return true; } await say('Opening comments.', 'Nafungua maoni.'); return true; }
      if (p.type === 'vibe-save') { if (!click(q('[data-rsave]'))) { await say('There is no vibe playing to save.', 'Hakuna vibe inayochezwa ya kuhifadhi.'); return true; } await sleep(200); await say(toastText() || 'Done.', toastText() || 'Imekamilika.'); return true; }
      var fb = q('[data-rfollow]'); if (!fb) { await say('There is no creator to follow here.', 'Hakuna mtayarishaji wa kumfuata hapa.'); return true; }
      var isF = fb.classList.contains('following'); if (isF === p.on) { await say(p.on ? 'You already follow this creator.' : 'You do not follow this creator.', p.on ? 'Tayari unamfuata mtayarishaji huyu.' : 'Humfuati mtayarishaji huyu.'); return true; }
      fb.click(); await sleep(300); await say(p.on ? 'Following.' : 'Unfollowed.', p.on ? 'Unamfuata.' : 'Umeacha kumfuata.'); return true;
    }
    if (p.type === 'interests') { if (!click(q('[data-open-interests]'))) return false; await say('Opening your interests.', 'Nafungua mapendeleo yako.'); return true; }
    if (p.type === 'react' && vibesOpen() && p.emoji === '❤️') { if (!click(q('[data-rlike]'))) return false; await sleep(200); await say('Done.', 'Imekamilika.'); return true; }
    if (p.type === 'next' || p.type === 'prev') { var nb = q(p.type === 'next' ? '[data-next]' : '[data-prev]'); if (!viewerOpen() || !nb) { await say('Open a status first.', 'Fungua hali kwanza.'); return true; } nb.click(); return true; }
    if (p.type === 'search') { var si = q('.ns-search'); if (!si) return false; setVal(si, p.query); await sleep(600); var cards = qa('[data-feed] > *').length; await say(cards ? 'Showing results for ' + p.query + '.' : 'No moments found for ' + p.query + '.', cards ? 'Matokeo ya ' + p.query + '.' : 'Hakuna hali zilizopatikana kwa ' + p.query + '.'); return true; }
    if (p.type === 'filter') { var f = q('.ns-filter'); if (!f) return false; setVal(f, p.kind); await say('Filter applied.', 'Kichujio kimewekwa.'); return true; }
    if (p.type === 'count' || p.type === 'who') {
      var ps = people(); if (!ps.length) { await say('No statuses are showing right now.', 'Hakuna hali zinazoonekana sasa.'); return true; }
      if (p.type === 'count') { await say(ps.length + (ps.length === 1 ? ' person has' : ' people have') + ' a status.', 'Watu ' + ps.length + ' wana hali.'); return true; }
      var names = ps.slice(0, 8).map(function (x) { return x.name; }).join(', '); await say(names + (ps.length > 8 ? ', and ' + (ps.length - 8) + ' more.' : '.'), names + (ps.length > 8 ? ', na wengine ' + (ps.length - 8) + '.' : '.')); return true;
    }
    if (p.type === 'mine' || p.type === 'viewers') {
      // A viewer already open on SOMEONE ELSE's status (it has a reply box; your own has none) is closed first, so we never read another person's viewers.
      if (viewerOpen() && q('[data-viewer] [data-reply]')) { click(openEl('[data-vclose]')); await sleep(350); }
      if (!viewerOpen()) {
        var mine = q('[data-my-status]'); if (!mine) return false; mine.click();
        var opened = await waitFor(viewerOpen, 3500);
        if (!opened) { click(openEl('[data-cancel]')); await say('You have no active status to open. Post one first, for example say "post a status".', 'Huna hali inayoonekana. Chapisha moja kwanza, mfano sema "chapisha hali".'); return true; }
      }
      if (p.type === 'mine') { V.audit('status.mine', Object.assign({ outcome: 'executed' }, meta)); await say('Opening your status.', 'Inafungua hali yako.'); return true; }
      var vb = q('[data-viewers]'); if (!vb) { await say('I could not open the viewers list.', 'Sikuweza kufungua orodha ya waliotazama.'); return true; }
      vb.click(); var head = await waitFor(function () { return q('.ns-viewer-list-head'); }, 4500);
      if (!head) { await say(toastText() || 'I could not load who viewed your status.', toastText() || 'Sikuweza kupakia waliotazama hali yako.'); return true; }
      var names = qa('.ns-viewer-row b').map(function (b) { return clean(b.textContent); }).filter(Boolean);
      V.audit('status.viewers', Object.assign({ outcome: 'executed' }, meta));
      if (!names.length) { await say('No one has viewed your status yet.', 'Hakuna aliyetazama hali yako bado.'); return true; }
      var more = names.length > 8 ? names.length - 8 : 0, list = names.slice(0, 8).join(', ');
      await say(names.length + (names.length === 1 ? ' person has' : ' people have') + ' viewed your status: ' + list + (more ? ', and ' + more + ' more' : '') + '.', 'Watu ' + names.length + ' wametazama hali yako: ' + list + (more ? ', na wengine ' + more : '') + '.'); return true;
    }
    if (p.type === 'view') {
      if (!p.name) return false; var ps2 = people(), cs = ps2.map(function (x) { return { id: x.id, name: x.name, x: x }; }), vs = I.nameVariants(p.name), hit = null;
      for (var i = 0; i < vs.length && !hit; i++) { var r = I.matchContacts(vs[i], cs); if (r.matches.length) hit = r; }
      if (!hit) { await say('I could not find a status from ' + p.name + '.', 'Sikupata hali ya ' + p.name + '.'); return true; }
      var one = hit.matches[0];
      if (hit.matches.length > 1) { var idx = await UI.choose({ title: T('Which ' + p.name + '?', p.name + ' yupi?'), options: hit.matches.slice(0, 5).map(function (c) { return { label: c.name }; }), voiceAnswer: ask(T('Say the number or the full name.', 'Sema namba au jina kamili.')) }); if (idx < 0) return true; one = hit.matches[idx]; }
      one.x.el.click(); V.audit('status.view', Object.assign({ outcome: 'executed' }, meta)); return true;
    }
    if (p.type === 'post') {
      var open = openEl('[data-composer] [data-content]'); if (!open) { if (!click(q('[data-compose]'))) return false; open = await waitFor(function () { return openEl('[data-composer] [data-content]'); }, 3000); }
      if (!open) { await say('I could not open the status composer.', 'Sikuweza kufungua kisanduku cha hali.'); return true; }
      var text = p.text;
      if (!text) { var rc = await R.capture({ mode: 'dictation', title: T('New status', 'Hali mpya'), prompt: T('What do you want to post?', 'Unataka kuchapisha nini?') }); if (!rc || rc.cancelled || !rc.transcript) { click(openEl('[data-cancel]')); return true; } text = clean(rc.transcript); }
      setVal(open, text);
      if (!(await confirmYes(T('Post this status? “', 'Chapisha hali hii? “') + text.slice(0, 120) + '”', T('Yes, post', 'Ndiyo, chapisha')))) { click(openEl('[data-cancel]')); await say('Cancelled. Nothing was posted.', 'Imeghairiwa. Hakuna kilichochapishwa.'); return true; }
      var pub = q('[data-publish]'); if (!pub) { await say('The post button is not available.', 'Kitufe cha kuchapisha hakipo.'); return true; }
      pub.click(); V.audit('status.post', Object.assign({ outcome: 'executed', chars: text.length }, meta)); await sleep(1800); var tt = toastText(); await say(tt ? tt : 'Status posted.', tt ? tt : 'Hali imechapishwa.'); return true;
    }
    if (!viewerOpen()) { var ex = (people()[0] || {}).name || 'John'; await say('Open a status first, for example say "show ' + ex + ' status".', 'Fungua hali kwanza, kwa mfano sema "nionyeshe hali ya ' + ex + '".'); return true; }
    if (p.type === 'react') { var rb = qa('[data-react]').filter(function (b) { return b.getAttribute('data-react') === p.emoji; })[0]; if (!rb) { await say('That reaction is not available here.', 'Majibu hayo hayapatikani hapa.'); return true; } rb.click(); V.audit('status.react', Object.assign({ outcome: 'executed' }, meta)); await sleep(500); await say(toastText() || 'Reaction sent.', toastText() || 'Jibu limetumwa.'); return true; }
    if (p.type === 'reply') {
      var ri = q('[data-reply]'), sb = q('[data-send]'); if (!ri || !sb) { await say('Replies are turned off for this status.', 'Majibu yamezimwa kwa hali hii.'); return true; }
      setVal(ri, p.text); if (!(await confirmYes(T('Send this reply? “', 'Tuma jibu hili? “') + p.text.slice(0, 120) + '”', T('Yes, send', 'Ndiyo, tuma')))) { setVal(ri, ''); await say('Cancelled. Nothing was sent.', 'Imeghairiwa. Hakuna kilichotumwa.'); return true; }
      sb.click(); V.audit('status.reply', Object.assign({ outcome: 'executed', chars: p.text.length }, meta)); await sleep(900); await say(toastText() || 'Reply sent.', toastText() || 'Jibu limetumwa.'); return true;
    }
    if (p.type === 'delete') {
      var more = q('[data-more]'); if (more) more.click(); var del = await waitFor(function () { return q('[data-delete]'); }, 1200); if (!del) { await say('You can only delete your own status.', 'Unaweza kufuta hali yako mwenyewe tu.'); if (more) more.click(); return true; }
      if (!(await confirmYes(T('Delete this status? This cannot be undone.', 'Futa hali hii? Haiwezi kurudishwa.'), T('Yes, delete', 'Ndiyo, futa')))) { more && more.click(); await say('Cancelled. Your status is kept.', 'Imeghairiwa. Hali yako imebaki.'); return true; }
      del.click(); V.audit('status.delete', Object.assign({ outcome: 'executed' }, meta)); return true;
    }
    return false;
  }


  // Local Status/Vibes help: answer feature questions from the controls that actually exist
  // in ProfessionalStatus.js. This intentionally does not promise unavailable controls.
  function parseQuestion(input) {
    var s = clean(input).toLowerCase().replace(/[’']/g, "'").replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || s.length > 240) return null;
    var q = /^(how|what|why|where|who|when|which|can|could|do|does|is|are|will|should|nawezaje|ninawezaje|nini|ni|kwa nini|nani|wapi|je|inawezekana|naweza)\b/.test(s) || /^(?:muda|marafiki|mapendeleo|nilizotazama|nilizoona|haipakii|hali yangu|my status|my video|my statuses|status duration|hali hukaa|friends tab|status stuck|status not|hali (?:inakaa|huisha|hudumu|zinakaa|zinaisha))\b/.test(s) || /\b(?:vs|versus)\b/.test(s) || /^vibes? ni nini\b/.test(s);
    if (!q) return null;
    var has = function (re) { return re.test(s); };
    if (has(/\b(not uploading|failed|stuck|stopping|buffer|disappear|disappeared|unrelated|wrong content|unavailable|not available|not showing|not appearing|not loading|not working|missing|trouble|problem|error|haipakii|imepotea|haionekani)\b/) || /\bcan'?t\b.*\bsee\b|\bcannot\b.*\bsee\b/.test(s)) return {type:'troubleshoot'};
    if (has(/\b(friend|friends|marafiki)\b/) && has(/\b(discover|difference|tofauti|friends tab)\b/)) return {type:'friends-discover'};
    if (has(/\b(for you|friends|public|following)\b/) && has(/\b(feed|vibes?|tab|onyesha|show|view|switch|difference|tofauti)\b/)) return {type:'vibe-tabs'};
    if (has(/\b(vibes?|vibu)\b/) && has(/\b(what is|what are|meaning|ni nini|about|explain)\b/)) return {type:'vibe-about'};
    if (has(/\b(interest|interests|topics|mapendeleo)\b/)) return {type:'vibe-interests'};
    if (has(/\b(download|save|hifadhi)\b/) && has(/\b(vibes?|videos?|clips?)\b/)) return {type:'vibe-save'};
    if (has(/\b(share|send)\b/) && has(/\b(vibes?|videos?|clips?)\b/)) return {type:'vibe-share'};
    if (has(/\b(comment|comments|maoni)\b/) && has(/\b(vibe|video|creator|comment|maoni)\b/)) return {type:'vibe-comments'};
    if (has(/\b(follow|unfollow|creator|mtayarishaji)\b/)) return {type:'vibe-follow'};
    if (has(/\b(like|heart|love|penda)\b/) && has(/\b(vibes?|videos?|clips?)\b/)) return {type:'vibe-like'};
    if (has(/\b(vibes?|videos?|clips?)\b/) && has(/\b(topic|about|find|search|tafuta)\b/)) return {type:'vibe-search'};
    if (has(/\b(photo|picture|image|video|media|picha)\b/) && has(/\b(post|upload|share|add|create|weka|kuweka|chapisha|kuchapisha|kupakia|pakia|can i|how)\b/)) return {type:'media-post'};
    if (has(/\b(vibes?|videos?|clips?)\b/)) return {type:'vibe-about'};
    if (has(/\bwho can (?:view|watch|see|open)\b/) && has(/\b(my|mine|yangu|status|hali)\b/)) return {type:'privacy'};
    if (has(/\b(already watched|watched before|seen before|viewed before|nilizotazama|nilizoona)\b/) || has(/\b(?:i have|i've|i already|i)\s+(?:viewed|watched|seen)\b/) || has(/\bstatuses? i\b.*\b(?:viewed|watched|seen)\b/)) return {type:'watched'};
    if (has(/\b(viewed|views|watch|watched|seen|waliotazama|ametazama|wameona|wametazama)\b/) && has(/\b(my|mine|yangu|status|hali)\b/)) return {type:'views'};
    if (has(/\b(reply|replies|reaction|reactions|sharing|share)\b/) && has(/\b(disable|turn off|allow|stop|off|zim|zima)\b/)) return {type:'controls'};
    if (has(/\b(react|reaction|emoji|reply|replies|respond|jibu|kujibu|kuitikia|maoni)\b/)) return {type:'engagement'};
    if (has(/\b(delete|remove|futa)\b/) && has(/\b(status|moment|hali)\b/)) return {type:'delete-help'};
    if (has(/\b(change|edit|after posting|already posted|baada ya kuchapisha|kubadilisha)\b/) && has(/\b(audience|privacy|who can see|hadhira)\b/)) return {type:'audience-after'};
    if (has(/\b(close friends|marafiki wa karibu)\b/)) return {type:'close-friends'};
    if (has(/\b(audience|privacy|private|close friends|hide|selected people|only me|only to me|to me only|just me|only myself|who sees|can see|sees my|anaona|who can see|nani anaweza kuona|faragha|all my contacts|all contacts|contacts)\b/)) return {type:'privacy'};
    if (has(/\b(how long|how many seconds|duration|expire|expiry|expires|remain|last|stay|muda|masaa|sekunde)\b/) && has(/\b(status|statuses|moment|moments|text|image|photo|video|hali)\b/)) return {type:'duration'};
    if (has(/\b(poll|polls|kura|uchaguzi)\b/)) return {type:'poll'};
    if (has(/\b(stickers?|mentions?|tags?|links?|stika|kiungo)\b/)) return {type:'extras'};
    if (has(/\b(background|colour|color|font|text style|style|rangi|fonti)\b/)) return {type:'style'};
    if (has(/\b(caption|maelezo)\b/)) return {type:'caption'};
    if (has(/\b(text status|post a status|create a status|write a status|chapisha hali|kuchapisha hali|andika hali|kuandika hali)\b/)) return {type:'text-post'};
    if (has(/\b(who posted|who has posted|new status|new statuses|nani amechapisha|nani ameweka)\b/)) return {type:'who-posted'};
    if (has(/\b(how many|count|wangapi|ngapi)\b/) && has(/\b(status|statuses|moments|hali)\b/)) return {type:'count'};
    if (has(/\b(search|find|topic|tafuta)\b/) && has(/\b(status|statuses|moment|moments|hali)\b/)) return {type:'search'};
    if (has(/\b(filter|only|photos|pictures|videos|text|polls|chujio)\b/) && (has(/\b(status|statuses|moment|moments|hali)\b/) || has(/\b(only photos|only pictures|only videos|only text|only polls)\b/))) return {type:'filter'};
    if (has(/\b(next|previous|move|navigate|inayofuata|iliyopita)\b/) && has(/\b(status|moment|story|hali)\b/)) return {type:'navigation'};
    if (has(/\b(my status|own status|status yangu|hali yangu)\b/) && has(/\b(view|open|show|see|angalia|fungua)\b/)) return {type:'my-status'};
    if (has(/\b(friend|friends|rafiki|marafiki)\b/) && has(/\b(status|moment|story|hali)\b/) && has(/\b(view|open|show|see|watch|angalia|fungua|kuona|kutazama|tazama)\b/)) return {type:'friend-status'};
    if (has(/\b(status|moment|story|hali)\b/) && has(/\b(post|create|write|publish|chapisha|weka)\b/)) return {type:'text-post'};
    return null;
  }

  async function answerQuestion(p) {
    var answers = {
      'text-post':['To post a text status, open Create, choose Text, type your update, select your audience and display duration, then publish. The app asks you to confirm before publishing by voice.','Kuchapisha hali ya maandishi, fungua Create, chagua Text, andika ujumbe, chagua hadhira na muda wa kuonyesha, kisha chapisha. Uthibitisho utaombwa kabla ya kuchapisha kwa sauti.'],
      'media-post':['Open Create, choose Media, select a photo or video, add any caption, set the audience and publish. Media selection is handled by the existing composer.','Fungua Create, chagua Media, chagua picha au video, ongeza maelezo ukitaka, weka hadhira kisha chapisha.'],
      'caption':['Yes. The Media composer has a caption field. For a link status, there is also a separate description field.','Ndiyo. Sehemu ya Media ina sehemu ya maelezo ya picha au video. Hali ya kiungo pia ina sehemu yake ya maelezo.'],
      'style':['Text statuses support a background palette and a font button that cycles through the available fonts. The editor also offers sticker choices.','Hali za maandishi zina rangi za mandhari na kitufe cha kubadilisha fonti. Pia kuna vibandiko vinavyopatikana kwenye editor.'],
      'extras':['The text editor provides sticker choices, and the composer has a Link type. I do not see a general mention/tag control in the current Status composer, so I will not claim that mentions are supported.','Editor ya maandishi ina vibandiko na composer ina aina ya Link. Sioni kitufe cha jumla cha kutaja au kuweka tag kwenye composer ya sasa, kwa hiyo sitadai kuwa mentions zinapatikana.'],
      'poll':['Yes. Choose Create, then Poll. Add at least two different options; the composer supports between 2 and 8 options before publishing.','Ndiyo. Chagua Create kisha Poll. Weka angalau machaguo mawili tofauti; poll inaruhusu machaguo 2 hadi 8 kabla ya kuchapisha.'],
      'duration':['The composer offers 7, 10, 15 or 20 seconds for the text/image/poll/link viewing window. Video and audio statuses use a fixed 20-second viewing window. Statuses themselves expire after 24 hours; Vibes have their own expiry choices.','Composer inatoa sekunde 7, 10, 15 au 20 kwa maandishi, picha, poll au kiungo. Video na sauti huonyeshwa kwa sekunde 20. Status yenyewe huisha baada ya saa 24; Vibes zina chaguo tofauti za muda.'],
      'who-posted':['I can list the people whose statuses are currently loaded in your Status people list. I cannot claim this is every person on the platform.','Naweza kutaja watu ambao status zao zimepakuliwa kwenye orodha yako ya Status. Siwezi kudai kuwa ni kila mtu kwenye mfumo.'],
      'count':['The count is based on the people currently shown in your Status list, not a platform-wide total.','Idadi inategemea watu wanaoonekana sasa kwenye orodha yako ya Status, si jumla ya watumiaji wote.'],
      'friends-discover':['Friends shows statuses from your connections. Discover loads public/discoverable statuses and can apply your saved interests. They are separate tabs.','Friends huonyesha hali za watu unaowajua. Discover hupakia hali za kugundulika na inaweza kutumia mapendeleo uliyohifadhi. Ni vichupo tofauti.'],
      'search':['Use the search field above the feed to search loaded statuses, topics or people. Results depend on what has been loaded into the current feed.','Tumia sehemu ya kutafuta juu ya feed kutafuta hali, mada au watu waliopakiwa. Matokeo hutegemea yaliyopakiwa kwenye feed ya sasa.'],
      'filter':['The feed filter can show All moments, Photos, Videos, Text or Polls. Choose the filter beside the search field.','Kichujio cha feed kina All moments, Photos, Videos, Text au Polls. Chagua kichujio kilicho karibu na sehemu ya kutafuta.'],
      'navigation':['While viewing a status, use the next and previous arrows, or the matching voice commands. In Vibes, next and previous move through the video feed.','Unapotazama status, tumia mishale ya mbele na nyuma au amri za sauti. Kwenye Vibes, amri hizo husogeza video.'],
      'friend-status':['Open the Status list and select your friend’s name or status card. You can also say “show [name] status” to open a loaded friend’s status.','Fungua orodha ya Status kisha chagua jina au kadi ya status ya rafiki. Unaweza pia kusema “onyesha status ya [jina]” ikiwa status yake imepakiwa.'],
      'my-status':['Say “show my status” to open your own active status. If you have not posted one, create a status first.','Sema “onyesha hali yangu” kufungua status yako inayoonekana. Kama hujachapisha, tengeneza status kwanza.'],
      'privacy':['When creating a status, the Audience selector offers My friends, Close friends, Friends except selected, Only selected people, Public and Only me. The audience picker is used for the custom friend lists.','Unapotengeneza status, sehemu ya Audience ina My friends, Close friends, Friends except selected, Only selected people, Public na Only me. Orodha ya kuchagua marafiki hutumika kwa hadhira maalum.'],
      'close-friends':['Close friends is an audience option in the status composer. Choose it under Audience when creating a status.','Close friends ni chaguo la hadhira kwenye status composer. Ichague kwenye Audience unapounda status.'],
      'controls':['The composer includes Allow replies, Allow reactions and Allow sharing switches. Set them before publishing.','Composer ina swichi za Allow replies, Allow reactions na Allow sharing. Ziweke kabla ya kuchapisha.'],
      'audience-after':['The current composer lets you choose the audience before publishing. I cannot confirm an audience-edit control for an already published status, so check the status menu rather than assuming it can be changed.','Composer ya sasa inaruhusu kuchagua hadhira kabla ya kuchapisha. Siwezi kuthibitisha kuwa hadhira inaweza kubadilishwa baada ya kuchapisha; angalia menyu ya status husika.'],
      'views':['You can ask “who viewed my status?” while viewing your own status. Viewer details are only available for your own status, not someone else’s.','Unaweza kuuliza “nani ametazama status yangu?” ukiwa kwenye status yako mwenyewe. Taarifa za watazamaji ni za status yako tu, si ya mtu mwingine.'],
      'engagement':['Open a status first. The viewer offers reactions and a reply field when the owner allows replies. Reactions and replies are not available when the owner has disabled them.','Fungua status kwanza. Viewer ina reactions na sehemu ya kujibu ikiwa mwenye status ameruhusu majibu. Huwezi kujibu au kureact ikiwa amezima.'],
      'delete-help':['You can delete your own status from its More menu. The voice delete command asks for confirmation. You cannot delete another person’s status.','Unaweza kufuta status yako kupitia menyu ya More. Amri ya sauti ya kufuta huomba uthibitisho. Huwezi kufuta status ya mtu mwingine.'],
      'watched':['The current Status screen does not expose a dedicated history list of every status you have already watched. The feed marks viewed and unviewed items when that information is available.','Status screen ya sasa haina orodha maalum ya historia ya kila status uliyotazama. Feed hutofautisha zilizotazamwa na ambazo bado hazijatazamwa pale taarifa hizo zinapopatikana.'],
      'vibe-about':['Vibes is the short-form video experience inside Status. It has For You, Friends, Public and Following feeds.','Vibes ni sehemu ya video fupi ndani ya Status. Ina feed za For You, Friends, Public na Following.'],
      'vibe-tabs':['Open Vibes and choose For You, Friends, Public or Following at the top. For You is the recommendation feed; Friends shows friends’ content; Public shows public content; Following shows creators you follow.','Fungua Vibes kisha chagua For You, Friends, Public au Following juu. For You ni mapendekezo; Friends huonyesha maudhui ya marafiki; Public huonyesha ya umma; Following huonyesha watayarishaji unaowafuata.'],
      'vibe-like':['Open a Vibe and tap the heart button. You can also say “like this video” while Vibes is open.','Fungua Vibe kisha bonyeza kitufe cha moyo. Unaweza pia kusema “penda video hii” Vibes ikiwa wazi.'],
      'vibe-comments':['Open a Vibe and tap the comments icon. Comments are shown inside Vibes and do not create a private Messenger chat.','Fungua Vibe kisha bonyeza alama ya maoni. Maoni hubaki ndani ya Vibes na hayafungui mazungumzo ya faragha ya Messenger.'],
      'vibe-follow':['Open a Vibe and use the creator Follow control. Voice follow and unfollow commands act on the creator currently displayed.','Fungua Vibe na utumie kitufe cha Follow cha mtayarishaji. Amri za sauti hufanya kazi kwa mtayarishaji anayeonyeshwa sasa.'],
      'vibe-save':['Use the bookmark/save control on the Vibe. The current Vibes controls provide Save; I do not see a separate direct-download control there.','Tumia kitufe cha bookmark/save kwenye Vibe. Vibes ina Save; sioni kitufe tofauti cha kupakua moja kwa moja hapo.'],
      'vibe-share':['Use the Share control beside the Vibe. What happens next depends on the share options available on your device.','Tumia kitufe cha Share kilicho karibu na Vibe. Hatua inayofuata hutegemea chaguo za kushiriki kwenye kifaa chako.'],
      'vibe-interests':['Open Discover and choose Interests to select topics. Those saved interests help shape the Discover feed.','Fungua Discover kisha chagua Interests ili kuchagua mada. Mapendeleo hayo husaidia kupanga Discover feed.'],
      'vibe-search':['Use the search icon in Vibes to look for content. Recommendations also depend on your selected interests and the feed you are viewing.','Tumia alama ya kutafuta ndani ya Vibes. Mapendekezo pia hutegemea mada ulizochagua na feed unayotazama.'],
      'troubleshoot':['First check your connection and whether the upload is still processing. Status media uploads use the existing upload service; if it continues failing, retry later and check whether the item appears in your feed before posting again. For missing statuses, check Friends or Discover and the selected filter.','Kwanza hakikisha intaneti ipo na upload haijaendelea kuchakata. Ikiendelea kushindwa, jaribu tena baadaye na hakikisha status haijaonekana kwenye feed kabla ya kuchapisha tena. Kwa status zisizoonekana, angalia Friends au Discover na kichujio ulichochagua.']
    };
    var key=p.type, answer=answers[key];
    if (!answer) return false;
    if (key==='count'||key==='who-posted') {
      var ps=people();
      if (key==='count') answer=[ps.length+' '+(ps.length===1?'person has':'people have')+' a status in the currently loaded list.','Watu '+ps.length+' wana status kwenye orodha iliyopakiwa sasa.'];
      else if (ps.length) { var names=ps.slice(0,8).map(function(x){return x.name;}).join(', '); answer=[names+(ps.length>8?', and '+(ps.length-8)+' more.':'.'),names+(ps.length>8?', na wengine '+(ps.length-8)+'.':'.')]; }
      else answer=['No statuses are showing in your loaded list right now.','Hakuna status zinazoonekana kwenye orodha iliyopakiwa sasa.'];
    }
    await say(answer[0],answer[1]); return true;
  }

  function onIntent(payload) {
    if (!payload || payload.mode === 'probe') return false;
    var question = parseQuestion(payload.transcript); if (question) { if (question.type === 'views') return run({ type: 'viewers' }, payload.lang); return answerQuestion(question).catch(function(e){ return say('I could not answer that right now.', 'Sikuweza kujibu swali hilo sasa.').then(function(){return true;}); }); }
    var p = parse(payload.transcript); if (!p) return false;
    if (busy) return say('One moment, still working on the last request.', 'Subiri kidogo, bado nashughulikia ombi lililopita.').then(function () { return true; });
    busy = true;
    return run(p, payload.lang).then(function (ok) { busy = false; return ok; }, function (e) { busy = false; return say('That did not work: ' + ((e && e.message) || 'unknown error') + '.', 'Haikufanikiwa: ' + ((e && e.message) || 'hitilafu') + '.').then(function () { return true; }); });
  }
  function init() { R.onIntent(onIntent); return true; }
  root.NecpraVoiceStatus = { init: init, parse: parse, parseQuestion: parseQuestion, answerQuestion: answerQuestion, _onIntent: onIntent };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NecpraVoiceStatus;
})(typeof window !== 'undefined' ? window : globalThis);
