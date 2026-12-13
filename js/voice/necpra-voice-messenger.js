/*! NECPRA Voice Messenger (message.html). Natural-language messaging on top of the existing MessageModule.
 *  Rules: never guess between duplicate names, never send without an on-screen confirmation, never open locked chats,
 *  never read private text aloud unless the user asked or enabled it, and report failures honestly. */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, UI = root.NecpraVoiceUI, R = root.NecpraVoiceRemote, I = root.NecpraVoiceIntents; if (!V || !UI || !R || !I) return;
  var T = UI.T, cfg = null, busy = false, lastSent = null, spokenIn = {};
  var PLACEHOLDER = /^(decrypting…|decrypting\.\.\.|🔒 encrypted message|🔒 unable to decrypt this message)$/i;
  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function name(c) { return clean(c.otherUser && (c.otherUser.username || c.otherUser.name)); }
  function contacts() {
    return cfg.MM.getConversations().filter(function (c) { return c && c.chatId != null && c.otherUser && name(c) && !cfg.isLocked(c.chatId); })
      .map(function (c) { return { id: c.chatId, name: name(c), conv: c }; });
  }
  function previewOf(c) { var t = cfg.getPreview ? cfg.getPreview(c.lastMessage, c.chatId) : (c.lastMessage && c.lastMessage.displayContent); t = clean(t); return !t || PLACEHOLDER.test(t) ? '' : t; }
  function say(en, sw, force) { var m = T(en, sw); UI.announce(m); return V.speak(m, { force: !!force }); }
  function ask(prompt, spoken) { return function () { return R.capture({ mode: 'command', prompt: prompt, spokenPrompt: spoken || prompt }).then(function (r) { return r && r.ok ? r.transcript : ''; }); }; }

  function C() { return root.NecpraVoiceComposer; }
  // Conversations PLUS friends you have not chatted with yet (so "chat with Denis" works for a new friend too).
  async function allContacts() {
    var convs = contacts(), have = {}, lockedUsers = {};
    cfg.MM.getConversations().forEach(function (c) { if (c && c.otherUser && cfg.isLocked(c.chatId)) lockedUsers[String(c.otherUser.id)] = 1; });
    convs.forEach(function (c) { c.userId = c.conv.otherUser.id; if (c.userId != null) have[String(c.userId)] = 1; var u = clean(c.conv.otherUser.displayName); if (u && u !== c.name) c.alt = [u]; });
    var friends = []; try { if (typeof root.__kynVoiceFriends === 'function') friends = await root.__kynVoiceFriends(); } catch (_) {}
    var me = root._kynCurrentUserId, extra = (friends || []).filter(function (f) { return f && f.id != null && !have[String(f.id)] && !lockedUsers[String(f.id)] && String(f.id) !== String(me); })
      .map(function (f) { var nm = clean(f.displayName || f.username || ((f.firstName || '') + ' ' + (f.lastName || ''))); return { id: 'u' + f.id, userId: f.id, name: nm, alt: [clean(f.username), clean((f.firstName || '') + ' ' + (f.lastName || ''))].filter(function (x) { return x && x !== nm; }), friend: f }; })
      .filter(function (x) { return x.name; });
    return convs.concat(extra);
  }
  function findMatches(variants, all) { for (var i = 0; i < variants.length; i++) { var m = I.matchContacts(variants[i], all); if (m.matches.length) return { matches: m.matches, fuzzy: m.fuzzy, used: variants[i] }; } return null; }
  async function openContact(c) {
    if (c.conv) return cfg.MM.openChat({ conversationId: Number(c.id) });
    return cfg.MM.openChat({ userId: c.userId, userName: c.name, avatar: c.friend && c.friend.avatar || null });
  }
  function activeName() { var a = cfg.MM.getActiveChatId(), c = contacts().filter(function (x) { return String(x.id) === String(a); })[0]; return c ? c.name : ''; }

  async function pickOne(matches, title) {
    if (matches.length === 1) return matches[0];
    var idx = await UI.choose({ title: title, options: matches.map(function (m) { return { label: m.name, sub: m.conv ? previewOf(m.conv).slice(0, 40) : T('Friend', 'Rafiki') }; }), voiceAnswer: ask(T('Say the number or the full name.', 'Sema namba au jina kamili.')) });
    return idx >= 0 ? matches[idx] : null;
  }
  async function resolveRecipient(rc, list) {
    if (rc.pronoun || !rc.name) {
      var active = cfg.MM.getActiveChatId(), c = list.filter(function (x) { return String(x.id) === String(active); })[0];
      if (c) return { contact: c };
      var spoken = await ask(T('Who is it for? Say the name.', 'Ni kwa nani? Sema jina.'))(); if (!spoken) return null;
      rc = I.splitRecipient(clean(spoken).split(' '), list);
    }
    if (!rc.matches.length && rc.name) {
      var bare = clean(rc.name).replace(/^(?:the|my|our|kundi la|group ya)\s+/i, '').replace(/\s+(?:group|chat|conversation|kundi|gc)$/i, '');
      if (bare && bare.toLowerCase() !== clean(rc.name).toLowerCase()) { var alt0 = findMatches(I.nameVariants(bare), list); if (alt0) { rc = Object.assign({}, rc, { name: bare, matches: alt0.matches, fuzzy: alt0.fuzzy }); } }
    }
    if (!rc.matches.length && rc.name) { var alt = findMatches(I.nameVariants(rc.name), list); if (alt) { rc = Object.assign({}, rc, { matches: alt.matches, fuzzy: alt.fuzzy }); } }
    if (!rc.matches.length && /\b(?:group|kundi)\b/i.test(rc.name)) { await say('Group messages are sent from the Groups page. Open Groups and ask me again. Nothing was sent.', 'Ujumbe wa kundi hutumwa kutoka ukurasa wa Makundi. Fungua Makundi uniulize tena. Hakuna kilichotumwa.'); return null; }
    if (!rc.matches.length) { await say('I could not find "' + rc.name + '" in your conversations. Nothing was sent.', 'Sikumpata "' + rc.name + '" kwenye mazungumzo yako. Hakuna kilichotumwa.'); return null; }
    var who = await pickOne(rc.matches, T('Which ' + rc.name + '?', rc.name + ' yupi?')); if (!who) return null;
    return { contact: who, fuzzy: rc.fuzzy ? rc.name : null };
  }

  // FIX (voice send): when the person spoke BOTH the message and a clearly matched recipient in one command ("send message I am on my way to John"),
  // send it straight away instead of making them go through the confirmation sheet again. Fuzzy/ambiguous matches or missing text still confirm.
  function instantOk(it, rr) {
    var st = V.getSettings ? V.getSettings() : {};
    return !!(it && it.direct && it.content && rr && rr.contact && !rr.fuzzy && !it.rewritten && st.instantSend !== false);
  }

  async function doSend(contact, text, replyToId) {
    var key = contact.id + '|' + text + '|' + (replyToId || '');
    if (lastSent && lastSent.key === key && Date.now() - lastSent.t < 8000) { await say('That exact message was just sent.', 'Ujumbe huo huo umetumwa sasa hivi.'); return true; } // duplicate guard
    lastSent = { key: key, t: Date.now() };
    var res;
    try { res = await Promise.race([cfg.MM.sendMessage(replyToId ? { chatId: contact.id, content: text, replyToId: replyToId } : { chatId: contact.id, content: text }), new Promise(function (r) { setTimeout(function () { r({ timeout: true }); }, 20000); })]); }
    catch (e) { res = { success: false, error: e && e.message }; }
    if (res && res.timeout) { V.audit('messenger.send', { module: 'messenger', outcome: 'executed', chars: text.length }); await say('Still sending to ' + contact.name + '. Check the chat for its delivery status.', 'Bado inatuma kwa ' + contact.name + '. Angalia mazungumzo kuona hali.'); return true; }
    if (res && res.success === false) {
      lastSent = null; V.audit('messenger.send', { module: 'messenger', outcome: 'error', chars: text.length });
      var box = root.document && root.document.getElementById('composeInput'); if (box && !box.value) box.value = text; // keep the words so nothing is lost
      await say('The message to ' + contact.name + ' was NOT sent: ' + (res.error || 'unknown error') + '. Your text is kept in the message box.', 'Ujumbe kwa ' + contact.name + ' HAUKUTUMWA: ' + (res.error || 'hitilafu') + '. Maneno yako yamehifadhiwa kwenye kisanduku.');
      return false;
    }
    V.audit('messenger.send', { module: 'messenger', outcome: 'executed', chars: text.length });
    await say('Message sent to ' + contact.name + '.', 'Ujumbe umetumwa kwa ' + contact.name + '.'); return true;
  }

  // capture -> read back -> corrections -> explicit confirmation -> send
  async function compose(contact, text, note, replyToId) {
    try { await cfg.MM.openChat({ conversationId: Number(contact.id) }); } catch (_) {}
    for (var round = 0; round < 8; round++) {
      if (!text) {
        var r = await R.capture({ mode: 'dictation', title: T('Message to ', 'Ujumbe kwa ') + contact.name, prompt: T('What would you like to tell ' + contact.name + '?', 'Unataka kumwambia ' + contact.name + ' nini?') });
        if (!r || r.cancelled || !r.transcript) { V.audit('messenger.send', { module: 'messenger', outcome: 'cancelled' }); if (r && r.message && !r.cancelled) await say(r.message, r.message); return false; }
        text = clean(r.transcript); note = (r.uncertain && r.uncertain.length) ? T('Some words were unclear, please check: “' + r.uncertain.join('”, “') + '”', 'Maneno mengine hayakueleweka, tafadhali angalia: “' + r.uncertain.join('”, “') + '”') : note;
      }
      var a = await UI.confirmMessage({ to: contact.name, text: text, note: note, voiceAnswer: ask(T('Say send, add, change it to, start again, or cancel.', 'Sema tuma, ongeza, badilisha iwe, anza upya, au ghairi.')) });
      note = '';
      if (a.action === 'send') { if (!a.text) { text = ''; continue; } return doSend(contact, a.text, replyToId); }
      if (a.action === 'cancel') { V.audit('messenger.send', { module: 'messenger', outcome: 'cancelled' }); await say('Cancelled. Nothing was sent.', 'Imeghairiwa. Hakuna kilichotumwa.'); return false; }
      if (a.action === 'redo') { text = ''; continue; }
      if (a.action === 'append') {
        var more = await R.capture({ mode: 'dictation', title: T('Add to message', 'Ongeza kwenye ujumbe'), prompt: T('What should I add?', 'Niongeze nini?') });
        text = clean(a.text + ' ' + (more && more.transcript || '')); continue;
      }
    }
    return false;
  }


  // Speak -> text in the SAME message box a person types in. Never sends by itself.
  async function dictateFlow(name) {
    var c = C(); if (!c) { await say('Voice typing is not available here. You can type your message.', 'Kuandika kwa sauti hakupatikani hapa. Unaweza kuandika ujumbe.'); return; }
    var r = await c.dictate({ to: name });
    if (r.ok) { var unclear = r.uncertain && r.uncertain.length ? T(' Some words were unclear, please check the box.', ' Maneno mengine hayakueleweka, tafadhali angalia kisanduku.') : ''; await say('Added to the message box. Say send to send it, or type to edit it.' + unclear, 'Imewekwa kwenye kisanduku. Sema tuma kutuma, au andika kuhariri.'); }
    else if (r.message && !r.cancelled) await say(r.message, r.message);
  }
  // Voice "send" is explicit confirmation of the text that is visible in the box; the normal confirmation sheet still reads it back.
  async function sendComposer() {
    var c = C(); if (!c || !c.isReady()) { await say('Open a chat first. Say: chat with, then a name.', 'Fungua mazungumzo kwanza. Sema: ongea na, kisha jina.'); return; }
    var txt = c.currentText(); if (!txt) { await say('The message box is empty. Say write a message, or type one.', 'Kisanduku ni tupu. Sema andika ujumbe, au andika.'); return; }
    var nm = activeName() || T('this chat', 'mazungumzo haya'), a = await UI.confirmMessage({ to: nm, text: txt, voiceAnswer: ask(T('Say send, add, change it to, start again, or cancel.', 'Sema tuma, ongeza, badilisha iwe, anza upya, au ghairi.')) });
    if (a.action === 'send' && a.text) { c.setText(a.text); if (c.sendNow()) { V.audit('messenger.send', { module: 'messenger', outcome: 'executed', chars: a.text.length }); await say('Message sent.', 'Ujumbe umetumwa.'); } else await say('I could not send it. Your text is still in the box.', 'Sikuweza kutuma. Maneno yako bado yapo kwenye kisanduku.'); }
    else if (a.action === 'cancel') { await say('Cancelled. Nothing was sent. Your text is still in the box.', 'Imeghairiwa. Hakuna kilichotumwa. Maneno yako yapo kwenye kisanduku.'); }
    else if (a.action === 'redo') { c.clear(); await dictateFlow(nm); }
    else if (a.action === 'append') { c.setText(a.text); await dictateFlow(nm); }
  }
  async function composerCommand(cmd) {
    var c = C();
    if (cmd.type === 'send') return sendComposer();
    if (!c || !c.isReady()) { await say('Open a chat first. Say: chat with, then a name.', 'Fungua mazungumzo kwanza. Sema: ongea na, kisha jina.'); return; }
    if (cmd.type === 'clear') { c.clear(); await say('Cleared. Say undo to bring it back.', 'Imefutwa. Sema rudisha kuirejesha.'); return; }
    if (cmd.type === 'undo') { if (c.undo()) await say('Undone.', 'Imerudishwa.'); else await say('There is nothing to undo.', 'Hakuna cha kurudisha.'); return; }
    if (cmd.type === 'delword') { if (c.deleteLast(cmd.unit)) await say(cmd.unit === 'sentence' ? 'Last sentence removed.' : 'Last word removed.', cmd.unit === 'sentence' ? 'Sentensi ya mwisho imeondolewa.' : 'Neno la mwisho limeondolewa.'); else await say('The message box is empty.', 'Kisanduku ni tupu.'); return; }
    if (cmd.type === 'readback') { var rt = c.currentText(); if (!rt) await say('The message box is empty.', 'Kisanduku ni tupu.'); else await V.speak(rt, { force: true }); return; }
    if (cmd.type === 'dictate') { if (cmd.text) { c.insertText(cmd.text, { format: true }); await say('Added. Say send, or keep typing.', 'Imewekwa. Sema tuma, au endelea kuandika.'); } else await dictateFlow(activeName()); }
  }
  async function openByVoice(it, all) {
    var f = findMatches(it.variants || [it.name], all);
    if (!f) { if (it.soft) return false; await say('I could not find \"' + it.name + '\" in your chats or friends.', 'Sikumpata \"' + it.name + '\" kwenye mazungumzo au marafiki zako.'); return true; }
    var who = await pickOne(f.matches, T('Which one?', 'Yupi?')); if (!who) return true;
    try { await openContact(who); } catch (e) { await say('I could not open the chat with ' + who.name + '.', 'Sikuweza kufungua mazungumzo na ' + who.name + '.'); return true; }
    var c = C(); if (c) await c.focusSoon();
    await say((f.fuzzy ? 'I matched \"' + f.used + '\" to ' + who.name + '. ' : '') + 'Chat with ' + who.name + ' is open. Type your message, or say write a message.', (f.fuzzy ? 'Nimelinganisha \"' + f.used + '\" na ' + who.name + '. ' : '') + 'Mazungumzo na ' + who.name + ' yamefunguliwa. Andika ujumbe wako, au sema andika ujumbe.');
    return true;
  }

  async function read(from, list) {
    var conv = cfg.MM.getConversations().filter(function (c) { return c && c.otherUser && !cfg.isLocked(c.chatId); }), items;
    function ts(c) { return new Date(c.lastMessage && c.lastMessage.createdAt || 0).getTime(); }
    if (from) { var m = I.matchContacts(from, conv.map(function (c) { return { id: c.chatId, name: name(c), conv: c }; })); if (!m.matches.length) return say('I could not find "' + from + '".', 'Sikumpata "' + from + '".'); items = m.matches.map(function (x) { return x.conv; }); }
    else items = conv.filter(function (c) { return c.unreadCount > 0; }).sort(function (a, b) { return ts(b) - ts(a); });
    if (!items.length) return say('You have no new messages.', 'Huna ujumbe mpya.');
    if (!(await allowReadAloud(true))) { V.audit('messenger.read', { module: 'messenger', outcome: 'declined' }); return say('Okay, I will not read your messages aloud. You can read them on the screen.', 'Sawa, sitasoma ujumbe wako kwa sauti. Unaweza kuusoma kwenye skrini.'); }
    items = items.slice(0, 5); V.audit('messenger.read', { module: 'messenger', outcome: 'executed' });
    await say('You have ' + items.length + (items.length === 1 ? ' chat' : ' chats') + ' to read.', 'Una mazungumzo ' + items.length + ' ya kusoma.', true);
    for (var i = 0; i < items.length; i++) { var t = previewOf(items[i]); await V.speak(name(items[i]) + ': ' + (t || T('a message I cannot read yet', 'ujumbe ambao siwezi kusoma bado')), { force: true }); } // explicit request = permission to read aloud
    return true;
  }

  /* Chat-list actions by voice (archive, mute, favourite, mark unread, delete chat, block). The real work is done by message.html's own code paths
   * (cfg.chatAction), so the result is exactly what the long-press menu does. Archive, delete and block always ask for a spoken or tapped yes first.
   * Locked chats are never touched (contacts() leaves them out). Failures are reported honestly, never as success. */
  var CA_ASK = { archive: 1, delete: 1, block: 1 };
  async function confirmAction(action, nm) {
    var q = {
      archive: [T('Archive the chat with ' + nm + '? This archives it for both of you.', 'Hifadhi mazungumzo na ' + nm + '? Hii inayahifadhi kwa nyote wawili.'), T('Yes, archive', 'Ndiyo, hifadhi')],
      delete: [T('Delete the chat with ' + nm + ' from your account? This cannot be undone. The other person keeps their copy.', 'Futa mazungumzo na ' + nm + ' kwenye akaunti yako? Haiwezi kurudishwa. Mwenzako anabaki na nakala yake.'), T('Yes, delete', 'Ndiyo, futa')],
      block: [T('Block ' + nm + '? They will not be able to message you.', 'Mzuie ' + nm + '? Hataweza kukutumia ujumbe.'), T('Yes, block', 'Ndiyo, mzuie')]
    }[action];
    var i = await UI.choose({ title: q[0], options: [{ label: q[1] }], voiceAnswer: ask(T('Say yes to confirm, or cancel.', 'Sema ndiyo kuthibitisha, au ghairi.')) });
    return i === 0;
  }
  var CA_DONE = {
    archive: ['Archived the chat with ', 'Nimehifadhi mazungumzo na '], mute: ['Muted ', 'Nimenyamazisha '], unmute: ['Unmuted ', 'Nimerudisha sauti ya '],
    fav: ['Added to favourites: ', 'Nimeweka kwenye vipendwa: '], unfav: ['Removed from favourites: ', 'Nimeondoa kwenye vipendwa: '], unread: ['Marked as unread: ', 'Nimeweka kama haijasomwa: '],
    delete: ['Deleted the chat with ', 'Nimefuta mazungumzo na '], block: ['Blocked ', 'Nimemzuia ']
  };
  var CA_NOOP = { mute: [' is already muted.', ' tayari amenyamazishwa.'], unmute: [' is not muted.', ' hajanyamazishwa.'], fav: [' is already in your favourites.', ' tayari yupo kwenye vipendwa.'], unfav: [' is not in your favourites.', ' hayupo kwenye vipendwa.'] };
  async function chatAction(ca) {
    if (typeof cfg.chatAction !== 'function') { await say('That is not available on this screen yet.', 'Hilo bado halipatikani kwenye skrini hii.'); return; }
    var list = contacts(); if (!list.length) { await waitConvs(8000); list = contacts(); }
    var target = null;
    if (!ca.name) {
      var act = cfg.MM.getActiveChatId(); target = list.filter(function (x) { return String(x.id) === String(act); })[0];
      if (!target) { await say('Which chat? Say it with a name, for example: mute Denis.', 'Mazungumzo gani? Sema pamoja na jina, mfano: nyamazisha Denis.'); return; }
    } else {
      var f = findMatches(ca.variants, list);
      if (!f) { await say('I could not find "' + ca.name + '" in your chats. Nothing was changed.', 'Sikumpata "' + ca.name + '" kwenye mazungumzo yako. Hakuna kilichobadilishwa.'); return; }
      target = await pickOne(f.matches, T('Which ' + ca.name + '?', ca.name + ' yupi?')); if (!target) return;
    }
    if (CA_ASK[ca.action] && !(await confirmAction(ca.action, target.name))) { V.audit('messenger.chat_action', { module: 'messenger', outcome: 'cancelled', action: ca.action }); await say('Cancelled. Nothing was changed.', 'Imeghairiwa. Hakuna kilichobadilishwa.'); return; }
    var res; try { res = await cfg.chatAction(ca.action, target.id); } catch (e) { res = { ok: false, error: e && e.message }; }
    if (res && res.ok) {
      V.audit('messenger.chat_action', { module: 'messenger', outcome: res.noop ? 'noop' : 'executed', action: ca.action });
      if (res.noop && CA_NOOP[ca.action]) { await say(target.name + CA_NOOP[ca.action][0], target.name + CA_NOOP[ca.action][1]); return; }
      var d = CA_DONE[ca.action]; await say(d[0] + target.name + '.', d[1] + target.name + '.'); return;
    }
    V.audit('messenger.chat_action', { module: 'messenger', outcome: 'error', action: ca.action });
    await say('That did not work' + (res && res.error ? ': ' + res.error : '') + '. Nothing was changed.', 'Haikufanikiwa' + (res && res.error ? ': ' + res.error : '') + '. Hakuna kilichobadilishwa.');
  }

  /* ───────── Per-message actions by voice: star / unstar, reply, forward, edit, delete a SINGLE message ─────────
   * Uses the same MessageModule calls as the bubble menu in message.html (starMessage, editMessage, deleteMessage, sendMessage with replyToId).
   * Rules: locked chats are never touched; the message text is shown on screen but never spoken by these flows; reply, forward, edit and
   * delete always ask first; editing and "delete for everyone" are only offered for YOUR OWN messages; errors are reported, never hidden. */
  var MSGWORD = /\b(messages?|msgs?|texts?|ujumbe|meseji)\b/i;
  function parseSelector(t) {
    var n = ' ' + String(t || '').toLowerCase() + ' ', sel = { own: null, from: '', q: '' }, m;
    if (/\b(my|mine|i sent|i wrote|yangu|wangu|nilio(?:tuma|andika)|nilituma)\b/.test(n)) sel.own = true;
    else if (/\b(their|his|her|theirs|they sent|he sent|she sent|wake|yake|aliyotuma|alinitumia)\b/.test(n)) sel.own = false;
    if ((m = /\b(?:from|by)\s+(.+?)(?:\s+(?:saying|about|containing|that says)\b.*)?$/i.exec(t)) && !/^(?:me|myself)$/i.test(clean(m[1]))) { sel.from = clean(m[1].replace(/^(?:the\s+)/i, '')); sel.own = false; }
    else if ((m = /\bkutoka\s+kwa\s+(.+?)(?:\s+(?:kuhusu|inayosema)\b.*)?$/i.exec(t))) { sel.from = clean(m[1]); sel.own = false; }
    if ((m = /\b(?:about|containing|that says|which says|with the words|that mentions|mentioning|kuhusu|inayosema|yenye maneno)\s+(.+)$/i.exec(t))) sel.q = clean(m[1].replace(/^["“']|["”']$/g, '').replace(/^(?:the|a|an)\s+/i, ''));
    return sel;
  }
  function parseMsgAction(input) {
    var s = clean(input).replace(/[.!?,]+$/, '');
    s = s.replace(/^(?:(?:hey|hi|ok|okay|so|now)\s+)?(?:please\s+|tafadhali\s+)?(?:can you\s+|could you\s+|would you\s+)?(?:please\s+)?(?:i\s+(?:want|wanna|need|would like)\s+to\s+|let me\s+|nataka\s+|naomba\s+)?/i, '');
    if (!MSGWORD.test(s)) return null;
    var n = s.toLowerCase(), verb = null, m, rest = '', payload = '', to = '';
    // Natural reply phrasing: "respond back to user X's message hello" or
    // "reply to the message from X saying hello". Resolve BOTH the sender and
    // the quoted message; do not accidentally treat the quote as reply text.
    var lastReply = /^(?:reply|respond)(?: back)?(?: to)?\s+(?:the\s+|my\s+)?(?:last|latest|most recent)\s+message(?:\s+(?:from|by)\s+(.+?))?\s*(?:,|\b(?:saying|that says|with|and say|kwamba|na useme))\s+["“']?(.+?)["”']?$/i.exec(s);
    if (lastReply) return { verb: 'reply', sel: parseSelector('the last message' + (lastReply[1] ? ' from ' + clean(lastReply[1]) : '')), payload: clean(lastReply[2]), to: '' };
    var messageFrom = /^(?:reply|respond)(?: back)?(?: to)?\s+(?:the\s+)?message\s+(?:from|by)\s+(.+?)\s+(?:saying|that says|which says|with text)\s+["“']?(.+?)["”']?$/i.exec(s);
    var targetReply = /^(?:reply|respond)(?: back)?(?: to)?\s+(?:the\s+)?(.+?)\s+(?:'s\s+)?message(?:\s+(?:saying|that says|which says|with text|about|containing))?\s+["“']?(.+?)["”']?$/i.exec(s);
    if (messageFrom || targetReply) {
      var targetName = clean((messageFrom ? messageFrom[1] : targetReply[1]).replace(/^(?:user|contact)\s+/i, '').replace(/['’]s$/i, ''));
      var quotedText = clean((messageFrom ? messageFrom[2] : targetReply[2]).replace(/^["“']|["”']$/g, ''));
      var replyBody = '', bodyMatch = /\s+(?:and say|then say|reply with|na useme)\s+(.+)$/i.exec(quotedText);
      if (bodyMatch) { replyBody = clean(bodyMatch[1]); quotedText = clean(quotedText.slice(0, bodyMatch.index)); }
      if (targetName && quotedText) return { verb: 'reply', sel: { own: false, from: targetName, q: quotedText }, payload: replyBody, to: '' };
    }
    if (/^(?:unstar|remove (?:the |a )?star|take (?:the )?star off|ondoa nyota)\b/.test(n)) { verb = 'unstar'; rest = s.replace(/^(?:unstar|remove (?:the |a )?star(?: from| on| off)?|take (?:the )?star off|ondoa nyota(?: kwenye| kwa)?)\s*/i, ''); }
    else if (/^(?:star|add (?:a )?star|put (?:a )?star|weka nyota)\b/.test(n)) { verb = 'star'; rest = s.replace(/^(?:star|add (?:a )?star(?: to| on)?|put (?:a )?star(?: on| to)?|weka nyota(?: kwenye| kwa)?)\s*/i, ''); }
    else if (/^(?:forward|sambaza|peleka mbele)\b/.test(n)) {
      verb = 'forward'; rest = s.replace(/^(?:forward|sambaza|peleka mbele)\s*/i, '');
      if ((m = /^(.*?)\s+(?:to|kwa)\s+(.+)$/i.exec(rest))) { rest = m[1]; to = clean(m[2]); }
    }
    else if (/^(?:reply to|respond to|answer|jibu)\b/.test(n)) {
      verb = 'reply'; rest = s.replace(/^(?:reply to|respond to|answer|jibu)\s*/i, '');
      if ((m = /^(.*?)\s*(?:,|\b(?:saying|and say|and tell (?:him|her|them)|with|kwamba|na useme))\s+(.+)$/i.exec(rest)) && m[2]) { rest = m[1]; payload = clean(m[2]); }
    }
    else if (/^(?:edit|change|correct|fix|badilisha|hariri|rekebisha)\b/.test(n)) {
      verb = 'edit'; rest = s.replace(/^(?:edit|change|correct|fix|badilisha|hariri|rekebisha)\s*/i, '');
      if ((m = /^(.*?)\s+(?:to say|to read|to|into|saying|kuwa|iwe)\s+(.+)$/i.exec(rest)) && m[2]) { rest = m[1]; payload = clean(m[2].replace(/^["“']|["”']$/g, '')); }
    }
    else if (/^(?:react(?: to| on)?|weka hisia(?: kwenye| kwa)?)\b/.test(n)) {
      verb = 'react'; rest = s.replace(/^(?:react(?: to| on)?|weka hisia(?: kwenye| kwa)?)\s*/i, '');
      if ((m = /^(?:with\s+|na\s+)?(.+?)\s+(?:to|on|kwenye|kwa)\s+(.+)$/i.exec(rest)) && /^(?:with|na)\s/i.test(rest)) { payload = clean(m[1]); rest = m[2]; }
      else if ((m = /^(.*?)\s+(?:with|using|na)\s+(.+)$/i.exec(rest)) && m[2]) { rest = m[1]; payload = clean(m[2]); }
    }
    else if (/^(?:copy|nakili)\b/.test(n)) { verb = 'copy'; rest = s.replace(/^(?:copy|nakili)\s*/i, ''); }
    else if (/^(?:delete|erase|remove|futa|ondoa)\b/.test(n)) { verb = 'delete'; rest = s.replace(/^(?:delete|erase|remove|futa|ondoa)\s*/i, ''); }
    if (!verb) return null;
    // the rest must really talk about one message ("the last message", "my message about the rent"), not a chat or a person
    if (!MSGWORD.test(rest) && verb !== 'reply') return null;
    if (MSGWORD.test(rest) === false && verb === 'reply' && !MSGWORD.test(s)) return null;
    // "delete all messages" / "delete messages with Denis" are NOT single-message commands: leave them to the chat actions and say nothing here.
    if (/\ball\b|\bevery\b|\bmessages\b|\bzote\b|\bjumbe zote\b/i.test(rest) && !/\blast|latest|mwisho\b/i.test(rest)) return null;
    var sel = parseSelector(rest);
    return { verb: verb, sel: sel, payload: payload, to: to };
  }

  function msgText(m) { var t = clean(m && m.displayContent); if (PLACEHOLDER.test(t)) return ''; if (t) return t; var a = m && m.metadata && m.metadata.attachment; return a ? '📎 ' + (a.originalName || a.name || T('Attachment', 'Kiambatisho')) : ''; }
  function chronological(list) {
    var arr = list.slice(); var ok = arr.every(function (m) { return m && m.createdAt; });
    if (ok) arr.sort(function (a, b) { return new Date(a.createdAt) - new Date(b.createdAt); });
    return arr;
  }
  function usable(m) { return m && m.id != null && typeof m.id !== 'undefined' && !m._optimistic && m.status !== 'sending' && m.status !== 'failed' && !m.deleted && !m.isDeleted && msgText(m); }
  async function msgChat(sel) {
    var list = contacts();
    if (sel.from) {
      var f = findMatches(I.nameVariants(sel.from), list);
      if (f) { var who = await pickOne(f.matches, T('Which ' + sel.from + '?', sel.from + ' yupi?')); if (!who) return null; try { await cfg.MM.openChat({ conversationId: Number(who.id) }); } catch (_) {} return who; }
      var a1 = cfg.MM.getActiveChatId(), cur1 = list.filter(function (x) { return String(x.id) === String(a1); })[0];
      if (cur1 && I.matchContacts(sel.from, [cur1]).matches.length) return cur1;
      await say('I could not find a chat with \"' + sel.from + '\". Nothing was changed.', 'Sikumpata mazungumzo na \"' + sel.from + '\". Hakuna kilichobadilishwa.'); return null;
    }
    var act = cfg.MM.getActiveChatId(), cur = list.filter(function (x) { return String(x.id) === String(act); })[0];
    if (cur) return cur;
    if (act != null && cfg.isLocked(act)) { await say('That chat is locked, so I cannot act on its messages. Unlock it in the app first.', 'Mazungumzo hayo yamefungwa kwa kufuli, siwezi kushughulikia ujumbe wake. Yafungue kwenye programu kwanza.'); return null; }
    await say('Open the chat first, or say it with a name, for example: star my last message to Denis.', 'Fungua mazungumzo kwanza, au sema pamoja na jina, mfano: weka nyota ujumbe wangu wa mwisho kwa Denis.'); return null;
  }
  async function pickMessage(sel, chat, verb) {
    var me = root._kynCurrentUserId, all = chronological((cfg.MM.getMessages ? cfg.MM.getMessages(chat.id) : []) || []).filter(usable);
    if (sel.own === true) all = all.filter(function (m) { return String(m.senderId) === String(me); });
    else if (sel.own === false) all = all.filter(function (m) { return String(m.senderId) !== String(me); });
    if ((verb === 'edit') && sel.own === null) all = all.filter(function (m) { return String(m.senderId) === String(me); });   // only your own messages can be edited
    if (sel.q) { var q = sel.q.toLowerCase(); all = all.filter(function (m) { return msgText(m).toLowerCase().indexOf(q) >= 0; }); }
    if (!all.length) { await say(sel.q ? 'I could not find a message about \"' + sel.q + '\" in this chat.' : 'I could not find that message in this chat.', sel.q ? 'Sikupata ujumbe kuhusu \"' + sel.q + '\" kwenye mazungumzo haya.' : 'Sikupata ujumbe huo kwenye mazungumzo haya.'); return null; }
    if (!sel.q || all.length === 1) return all[all.length - 1];
    var cands = all.slice(-4).reverse();
    var idx = await UI.choose({ title: T('Which message?', 'Ujumbe upi?'), options: cands.map(function (m) { return { label: msgText(m).slice(0, 70), sub: String(m.senderId) === String(me) ? T('You', 'Wewe') : chat.name }; }), voiceAnswer: ask(T('Say the number.', 'Sema namba.')) });
    return idx >= 0 ? cands[idx] : null;
  }
  var EMOJI = [[/thumbs?\s*up|like|good|gumba|sawa|👍/i, '👍'], [/heart|love|moyo|❤/i, '❤️'], [/laugh|haha|funny|lol|cheka|😂/i, '😂'], [/sad|cry|huzuni|lia|😢/i, '😢'], [/wow|surpris|shangaa|😮/i, '😮'], [/pray|thank|omba|asante|🙏/i, '🙏'], [/fire|moto|🔥/i, '🔥'], [/clap|makofi|👏/i, '👏']];
  function emojiOf(w) { w = String(w || ''); var lit = /[\u{1F300}-\u{1FAFF}❤]/u.exec(w); if (lit) return lit[0] === '❤' ? '❤️' : lit[0]; for (var i = 0; i < EMOJI.length; i++) if (EMOJI[i][0].test(w)) return EMOJI[i][1]; return ''; }
  function failed(res) { return res && (res.success === false || res.ok === false || res.error); }
  function errText(res) { return clean((res && (res.error && (res.error.message || res.error) || res.message)) || ''); }

  async function messageAction(p) {
    if (typeof cfg.MM.getMessages !== 'function') { await say('That is not available on this screen yet.', 'Hilo bado halipatikani kwenye skrini hii.'); return; }
    var chat = await msgChat(p.sel); if (!chat) return;
    if (cfg.isLocked(chat.id)) { await say('That chat is locked, so I cannot act on its messages.', 'Mazungumzo hayo yamefungwa kwa kufuli, siwezi kushughulikia ujumbe wake.'); return; }
    var m = await pickMessage(p.sel, chat, p.verb); if (!m) return;
    var me = root._kynCurrentUserId, mine = String(m.senderId) === String(me), shown = msgText(m).slice(0, 140), id = m.id, mm = cfg.MM, res, aud = 'messenger.msg_' + p.verb;
    function done(en, sw) { V.audit(aud, { module: 'messenger', outcome: 'executed' }); return say(en, sw); }
    function fail(res2) { V.audit(aud, { module: 'messenger', outcome: 'error' }); return say('That did not work' + (errText(res2) ? ': ' + errText(res2) : '') + '. Nothing was changed.', 'Haikufanikiwa' + (errText(res2) ? ': ' + errText(res2) : '') + '. Hakuna kilichobadilishwa.'); }
    function cancelled() { V.audit(aud, { module: 'messenger', outcome: 'cancelled' }); return say('Cancelled. Nothing was changed.', 'Imeghairiwa. Hakuna kilichobadilishwa.'); }

    if (p.verb === 'star' || p.verb === 'unstar') {
      if (p.verb === 'star' && m.starred) return say('That message is already starred.', 'Ujumbe huo tayari una nyota.');
      if (p.verb === 'unstar' && !m.starred) return say('That message is not starred.', 'Ujumbe huo hauna nyota.');
      try { res = p.verb === 'star' ? await mm.starMessage(chat.id, id) : await mm.unstarMessage(chat.id, id); } catch (e) { res = { ok: false, error: e && e.message }; }
      if (failed(res)) return fail(res);
      return done(p.verb === 'star' ? 'Starred.' : 'Star removed.', p.verb === 'star' ? 'Imewekwa nyota.' : 'Nyota imeondolewa.');
    }
    if (p.verb === 'copy') {   // same as the bubble menu's Copy: to the clipboard only, nothing is sent or read aloud
      var ctext = clean(m.displayContent); if (!ctext) return say('That message has no text to copy.', 'Ujumbe huo hauna maandishi ya kunakili.');
      try { await root.navigator.clipboard.writeText(ctext); } catch (e) { return fail({ error: T('the browser did not allow copying', 'kivinjari hakikuruhusu kunakili') }); }
      return done('Copied.', 'Imenakiliwa.');
    }
    if (p.verb === 'react') {
      var em = emojiOf(p.payload);
      if (!p.payload) { var rr0 = await R.capture({ mode: 'command', title: T('React', 'Hisia'), prompt: T('Which reaction? For example: thumbs up, heart, laugh.', 'Hisia gani? Mfano: kidole gumba, moyo, cheka.') }); if (!rr0 || rr0.cancelled || !rr0.transcript) return cancelled(); em = emojiOf(rr0.transcript); }
      if (!em) return say('I do not know that reaction. Try thumbs up, heart, laugh, sad, wow, pray, fire or clap.', 'Sijui hisia hiyo. Jaribu kidole gumba, moyo, cheka, huzuni, wow, omba, moto au piga makofi.');
      if (typeof mm.reactToMessage !== 'function') return say('That is not available on this screen yet.', 'Hilo bado halipatikani kwenye skrini hii.');
      try { res = await mm.reactToMessage(chat.id, id, em); } catch (e) { res = { ok: false, error: e && e.message }; }
      if (failed(res)) return fail(res);
      return done('Reacted ' + em + '.', 'Nimeweka ' + em + '.');
    }
    if (p.verb === 'delete') {
      var opts = [{ label: T('Delete for me', 'Futa kwangu') }]; if (mine) opts.push({ label: T('Delete for everyone', 'Futa kwa wote') });
      var di = await UI.choose({ title: T('Delete this message? “' + shown + '”', 'Futa ujumbe huu? “' + shown + '”') + (mine ? T(' “Delete for everyone” removes it for them too.', ' “Futa kwa wote” unauondoa kwao pia.') : ''), options: opts, voiceAnswer: ask(T(mine ? 'Say delete for me, delete for everyone, or cancel.' : 'Say yes to delete it for you, or cancel.', mine ? 'Sema futa kwangu, futa kwa wote, au ghairi.' : 'Sema ndiyo kuifuta kwako, au ghairi.')) });
      if (di < 0) return cancelled();
      try { res = await mm.deleteMessage(chat.id, id, { forEveryone: mine && di === 1 }); } catch (e) { res = { ok: false, error: e && e.message }; }
      if (failed(res)) return fail(res);
      return done(mine && di === 1 ? 'Deleted for everyone.' : 'Deleted for you.', mine && di === 1 ? 'Imefutwa kwa wote.' : 'Imefutwa kwako.');
    }
    if (p.verb === 'edit') {
      if (!mine) return say('You can only edit your own messages.', 'Unaweza kuhariri ujumbe wako mwenyewe tu.');
      if (m.metadata && m.metadata.attachment && !clean(m.displayContent)) return say('That message is a file, so there is no text to edit.', 'Ujumbe huo ni faili, hakuna maandishi ya kuhariri.');
      var nt = p.payload;
      for (var r0 = 0; r0 < 4; r0++) {
        if (!nt) { var cr = await R.capture({ mode: 'dictation', title: T('Edit message', 'Hariri ujumbe'), prompt: T('What should the message say now?', 'Ujumbe usomeke nini sasa?') }); if (!cr || cr.cancelled || !cr.transcript) return cancelled(); nt = clean(cr.transcript); }
        var ei = await UI.choose({ title: T('Change “' + shown + '” to “' + nt.slice(0, 140) + '”?', 'Badilisha “' + shown + '” kuwa “' + nt.slice(0, 140) + '”?'), options: [{ label: T('Yes, change it', 'Ndiyo, badilisha') }, { label: T('Say it again', 'Sema tena') }], voiceAnswer: ask(T('Say yes to change it, say it again, or cancel.', 'Sema ndiyo kubadilisha, sema tena, au ghairi.')) });
        if (ei === 1) { nt = ''; continue; } if (ei !== 0) return cancelled();
        try { res = await mm.editMessage(chat.id, id, nt); } catch (e) { res = { ok: false, error: e && e.message }; }
        if (failed(res)) return fail(res); return done('The message was changed.', 'Ujumbe umebadilishwa.');
      }
      return cancelled();
    }
    if (p.verb === 'reply') {
      V.audit(aud, { module: 'messenger', outcome: 'started' });
      await compose(chat, p.payload, T('Replying to: “' + shown.slice(0, 80) + '”', 'Unajibu: “' + shown.slice(0, 80) + '”'), id); return;
    }
    if (p.verb === 'forward') {
      var all = await allContacts(), nm = p.to;
      if (!nm) { var sp = await ask(T('Who should I forward it to? Say the name.', 'Nimpelekee nani? Sema jina.'))(); if (!sp) return cancelled(); nm = clean(sp); }
      var hit = findMatches(I.nameVariants(nm), all); if (!hit) return say('I could not find \"' + nm + '\" in your chats or friends. Nothing was forwarded.', 'Sikumpata \"' + nm + '\" kwenye mazungumzo au marafiki zako. Hakuna kilichopelekwa.');
      var target = await pickOne(hit.matches, T('Which ' + nm + '?', nm + ' yupi?')); if (!target) return cancelled();
      if (String(target.id) === String(chat.id)) return say('That message is already in this chat.', 'Ujumbe huo tayari upo kwenye mazungumzo haya.');
      var fi = await UI.choose({ title: T('Forward “' + shown + '” to ' + target.name + '?', 'Pelekea ' + target.name + ' “' + shown + '”?'), options: [{ label: T('Yes, forward', 'Ndiyo, peleka') }], voiceAnswer: ask(T('Say yes to forward, or cancel.', 'Sema ndiyo kupeleka, au ghairi.')) });
      if (fi !== 0) return cancelled();
      var payload = { receiverId: target.userId, content: clean(m.displayContent) || '', attachment: (m.metadata && m.metadata.attachment) || null };
      try { res = await mm.sendMessage(payload); } catch (e) { res = { ok: false, error: e && e.message }; }
      if (failed(res)) { V.audit(aud, { module: 'messenger', outcome: 'error' }); return say('The message was NOT forwarded' + (errText(res) ? ': ' + errText(res) : '') + '.', 'Ujumbe HAUKUPELEKWA' + (errText(res) ? ': ' + errText(res) : '') + '.'); }
      return done('Forwarded to ' + target.name + '.', 'Umepelekwa kwa ' + target.name + '.');
    }
  }

  /* ───────── Read-aloud privacy gate ─────────
   * Private text is read out loud only when it is safe: never from locked chats, never while the mic is listening, and (unless the person
   * turned it off) only when headphones are detected. If the app cannot tell where the sound goes, it assumes the speaker and stays quiet
   * for automatic reading; for a spoken "read my messages" it asks once first. */
  async function allowReadAloud(explicit) {
    var s = V.getSettings(); if (s.readHeadphonesOnly === false) return true;
    var priv = V.privateAudio ? await V.privateAudio() : null; if (priv === true) return true;
    if (!explicit) return false;
    var i = await UI.choose({ title: T(priv === false ? 'No headphones found. Reading messages aloud on the speaker lets others hear them.' : 'I cannot tell if headphones are connected. Reading messages aloud on the speaker lets others hear them.', priv === false ? 'Hakuna vipokea sauti. Kusoma ujumbe kwa sauti kwenye spika kunaweza kuwasikizisha wengine.' : 'Siwezi kujua kama vipokea sauti vimeunganishwa. Kusoma ujumbe kwa sauti kwenye spika kunaweza kuwasikizisha wengine.'), options: [{ label: T('Read aloud anyway', 'Soma kwa sauti hata hivyo') }], voiceAnswer: ask(T('Say yes to read aloud, or cancel.', 'Sema ndiyo kusoma kwa sauti, au ghairi.')) });
    return i === 0;
  }

  /* ───────── Screen controls by voice: search in chat, select, clear chat, archived, new chat, chat info, older messages, back to list ─────────
   * Each one presses the same button a person taps (or the same MessageModule calls the screen's own handler makes), so the screen's rules apply.
   * Clear chat always asks first and only clears YOUR copy. Locked chats are never touched. Nothing here reads message text aloud. */
  var UIPRE = /^(?:(?:hey|hi|ok|okay|so|now)\s+)?(?:please\s+|tafadhali\s+)?(?:can you\s+|could you\s+)?(?:please\s+)?/i;
  function parseUi(input) {
    var s = clean(input).replace(/[.!?,]+$/, '').replace(UIPRE, ''), m;
    if ((m = /^(?:search|find|look for|tafuta)\s+(?:for\s+)?(.+?)\s+(?:in|within|inside|kwenye|ndani ya)\s+(?:this|the current|hii|haya)\s*(?:chat|conversation|mazungumzo)?$/i.exec(s)) || (m = /^(?:tafuta)\s+(.+?)\s+kwenye mazungumzo haya$/i.exec(s))) return { type: 'search', q: clean(m[1].replace(/^(?:the|a|an|for)\s+/i, '')) };
    if ((m = /^(?:search|find|look for|tafuta)\s+(?:in|within|inside)\s+(?:this|the current)\s+(?:chat|conversation)\s+(?:for\s+)?(.+)$/i.exec(s))) return { type: 'search', q: clean(m[1].replace(/^(?:the|a|an)\s+/i, '')) };   // FIX: "search in this chat for lunch"
    if (/^(?:search|find|tafuta)\s+(?:in|within|kwenye)\s+(?:this|the|haya)?\s*(?:chat|conversation|mazungumzo)(?:\s+haya)?$/i.test(s) || /^(?:open|start)\s+(?:chat\s+)?search$/i.test(s)) return { type: 'search', q: '' };
    if (/^(?:close|hide|clear|funga)\s+(?:the\s+)?(?:chat\s+)?(?:search|utafutaji)$/i.test(s)) return { type: 'search-close' };
    if (/^(?:select|choose|start selecting)\s+(?:some\s+)?messages$/i.test(s) || /^chagua\s+ujumbe$/i.test(s)) return { type: 'select' };
    if (/^(?:cancel|stop|exit|end)\s+(?:message\s+)?selection$/i.test(s) || /^ghairi\s+uchaguzi$/i.test(s)) return { type: 'select-cancel' };
    if (/^(?:clear|empty|wipe)\s+(?:this|the current)\s+(?:chat|conversation)$/i.test(s) || /^(?:safisha|futa\s+ujumbe\s+wote\s+wa)\s+(?:mazungumzo\s+haya|mazungumzo\s+hapa)$/i.test(s)) return { type: 'clear' };
    if (/^(?:open|show|view|go to|fungua|onyesha)\s+(?:my\s+|the\s+)?archived(?:\s+chats?|\s+conversations?)?$/i.test(s) || /^(?:fungua|onyesha)\s+mazungumzo\s+yaliyohifadhiwa$/i.test(s)) return { type: 'archived' };
    if (/^(?:(?:start|create|open|begin)\s+)?(?:a\s+)?new\s+(?:chat|conversation)$/i.test(s) || /^(?:anzisha|fungua)\s+mazungumzo\s+mapya$/i.test(s)) return { type: 'newchat' };
    if (/^(?:open|show|view)\s+(?:this\s+)?(?:chat|contact)\s+info(?:rmation)?$/i.test(s) || /^(?:chat|contact)\s+info$/i.test(s) || /^onyesha\s+taarifa\s+za\s+mazungumzo$/i.test(s)) return { type: 'info' };
    if (/^(?:load|show)\s+(?:older|earlier|previous)\s+messages$/i.test(s) || /^pakia\s+ujumbe\s+wa\s+zamani$/i.test(s)) return { type: 'older' };
    if (/^(?:go\s+|get\s+)?back\s+to\s+(?:my\s+|the\s+)?(?:chats|chat list|conversations|conversation list)$/i.test(s) || /^rudi\s+kwenye\s+(?:orodha\s+ya\s+)?mazungumzo$/i.test(s)) return { type: 'back' };
    return null;
  }
  function pressById(id) { var d = root.document, b = d && d.getElementById(id); if (!b || b.disabled) return false; b.click(); return true; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function activeOpen() { var a = cfg.MM.getActiveChatId(); return a != null && !/^pending:/.test(String(a)) ? a : null; }
  async function uiAction(p) {
    var d = root.document, act = activeOpen(), needChat = { search: 1, 'search-close': 0, select: 1, clear: 1, info: 1, older: 1 }[p.type];
    if (needChat && act == null) { await say('Open a chat first.', 'Fungua mazungumzo kwanza.'); return; }
    if (needChat && cfg.isLocked(act)) { await say('That chat is locked, so I cannot do that. Unlock it in the app first.', 'Mazungumzo hayo yamefungwa kwa kufuli, siwezi kufanya hivyo. Yafungue kwenye programu kwanza.'); return; }
    var aud = 'messenger.ui_' + p.type;
    function ok(en, sw) { V.audit(aud, { module: 'messenger', outcome: 'executed' }); return say(en, sw); }
    function no(en, sw) { V.audit(aud, { module: 'messenger', outcome: 'error' }); return say(en, sw); }
    if (p.type === 'search') {
      var bar = d.getElementById('chatSearchBar'), inp = d.getElementById('chatSearchInput');
      if (!bar || !inp) return no('Chat search is not available here.', 'Utafutaji wa mazungumzo haupatikani hapa.');
      if (bar.classList.contains('hidden')) pressById('searchInChatBtn');
      if (!p.q) return ok('Search is open. Say what to search for, for example: search rent in this chat.', 'Utafutaji umefunguliwa. Sema unachotafuta, mfano: tafuta kodi kwenye mazungumzo haya.');
      inp.value = p.q; inp.dispatchEvent(new Event('input', { bubbles: true })); await sleep(250);
      var cnt = clean((d.getElementById('chatSearchCount') || {}).textContent), n = /^(\d+)/.exec(cnt);
      if (!n) return ok('Searching for ' + p.q + '.', 'Natafuta ' + p.q + '.');
      return ok(n[1] === '0' ? 'No messages found for ' + p.q + ' in this chat.' : n[1] + (n[1] === '1' ? ' message' : ' messages') + ' found for ' + p.q + '. They are highlighted on the screen.', n[1] === '0' ? 'Hakuna ujumbe uliopatikana kwa ' + p.q + ' kwenye mazungumzo haya.' : 'Ujumbe ' + n[1] + ' umepatikana kwa ' + p.q + '. Umewekwa alama kwenye skrini.');
    }
    if (p.type === 'search-close') { return pressById('closeChatSearchBtn') ? ok('Search closed.', 'Utafutaji umefungwa.') : no('Search is not open.', 'Utafutaji haujafunguliwa.'); }
    if (p.type === 'select') {
      if (!pressById('chatMoreBtn')) return no('I could not open the chat menu.', 'Sikuweza kufungua menyu ya mazungumzo.');
      await sleep(80); var sb = d.querySelector('#chatMoreMenu button[data-more-action="select"]');
      if (!sb) return no('I could not find the select option.', 'Sikuona chaguo la kuchagua.');
      sb.click(); return ok('Select mode is on. Tap the messages you want. Say cancel selection to stop.', 'Hali ya kuchagua imewashwa. Gusa ujumbe unaotaka. Sema ghairi uchaguzi kuacha.');
    }
    if (p.type === 'select-cancel') { return pressById('cancelSelectBtn') ? ok('Selection cancelled.', 'Uchaguzi umeghairiwa.') : no('You are not selecting messages.', 'Hujachagua ujumbe.'); }
    if (p.type === 'clear') {
      var cid = act, mm = cfg.MM, mine = (mm.getMessages ? mm.getMessages(cid) : []).filter(function (m) { return typeof m.id === 'number'; });
      if (!mine.length) return say('There is nothing to clear in this chat.', 'Hakuna cha kusafisha kwenye mazungumzo haya.');
      var ci = await UI.choose({ title: T('Clear this whole conversation from your side? This cannot be undone. The other person keeps their copy.', 'Safisha mazungumzo yote upande wako? Haiwezi kurudishwa. Mwenzako anabaki na nakala yake.'), options: [{ label: T('Yes, clear it', 'Ndiyo, safisha') }], voiceAnswer: ask(T('Say yes to clear, or cancel.', 'Sema ndiyo kusafisha, au ghairi.')) });
      if (ci !== 0) { V.audit(aud, { module: 'messenger', outcome: 'cancelled' }); return say('Cancelled. Nothing was changed.', 'Imeghairiwa. Hakuna kilichobadilishwa.'); }
      var bad = 0; for (var i = 0; i < mine.length; i++) { try { var r = await mm.deleteMessage(cid, mine[i].id, { forEveryone: false }); if (failed(r)) bad++; } catch (_) { bad++; } }
      return bad ? no('I cleared ' + (mine.length - bad) + ' messages, but ' + bad + ' failed.', 'Nimesafisha ujumbe ' + (mine.length - bad) + ', lakini ' + bad + ' umeshindwa.') : ok('Conversation cleared for you.', 'Mazungumzo yamesafishwa upande wako.');
    }
    if (p.type === 'archived') { return pressById('archivedLinkBtn') ? ok('Opening archived chats.', 'Nafungua mazungumzo yaliyohifadhiwa.') : no('I could not open archived chats here.', 'Sikuweza kufungua mazungumzo yaliyohifadhiwa hapa.'); }
    if (p.type === 'newchat') { return pressById('newChatBtn') ? ok('Starting a new chat. Say or pick who to message.', 'Naanzisha mazungumzo mapya. Sema au chagua nani wa kumtumia.') : no('I could not start a new chat here.', 'Sikuweza kuanzisha mazungumzo mapya hapa.'); }
    if (p.type === 'info') { var h = d.getElementById('chatHeaderName'); if (!h) return no('I could not open chat info.', 'Sikuweza kufungua taarifa za mazungumzo.'); h.click(); return ok('Opening chat info.', 'Nafungua taarifa za mazungumzo.'); }
    if (p.type === 'older') { return pressById('loadOlderBtn') ? ok('Loading older messages.', 'Napakia ujumbe wa zamani.') : no('There are no older messages to load.', 'Hakuna ujumbe wa zamani wa kupakia.'); }
    if (p.type === 'back') { return pressById('backBtn') ? ok('Back to your chats.', 'Nimerudi kwenye mazungumzo yako.') : no('You are already on the chat list.', 'Tayari upo kwenye orodha ya mazungumzo.'); }
  }

  /* ───── Messenger intelligence (ON-DEVICE: js/necpra-messenger-ai.js). Works on messages the phone has already decrypted; nothing is sent anywhere,
   *  nothing is stored, locked chats are never touched, and a suggested reply is only put in the message box (the person edits and sends it). ───── */
  function AI() { return root.NecpraMessengerAI; }
  function parseAssist(input) {
    var s = clean(input).replace(/[.!?,]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|so|now)\s+)?(?:please\s+|tafadhali\s+)?(?:can you\s+|could you\s+)?/i, ''), m;
    if ((m = /^(?:summari[sz]e|recap|give me (?:a )?(?:summary|recap) of|fupisha|nipe muhtasari wa|muhtasari wa)\s+(?:(?:this|the|my)\s+)?(?:chat|conversation|messages|mazungumzo)(?:\s+(?:with|from|na|kutoka kwa)\s+(.+))?$/i.exec(s))) return { verb: 'summary', from: m[1] ? clean(m[1]) : '' };
    if ((m = /^(?:suggest|give me|show me)\s+(?:a\s+|some\s+)?repl(?:y|ies)(?:\s+(?:to|for)\s+(?:this|the last)\s+message|\s+(?:to|for)\s+(.+))?$/i.exec(s)) || (m = /^(?:pendekeza|nipe)\s+(?:jibu|majibu)(?:\s+(?:kwa|la)\s+(.+))?$/i.exec(s)) || (m = /^what (?:should|can) i (?:reply|say|answer)(?:\s+to\s+(.+))?$/i.exec(s)) || (m = /^(?:suggest|give me|show me)\s+(?:some\s+)?repl(?:y|ies)\s+suggestions?(?:\s+(?:to|for)\s+(.+))?$/i.exec(s))) return { verb: 'reply', from: m[1] && !/^(?:this|the last)\b/i.test(m[1]) ? clean(m[1]) : '' };
    if ((m = /^(?:is|check (?:if|whether))\s+(?:this|that|the last)\s+(?:message\s+)?from\s+(.+?)(?:\s+is)?\s+(?:safe|suspicious|a scam|scam|spam|fake)$/i.exec(s))) return { verb: 'check', from: clean(m[1]) };
    if (/^(?:is|check (?:if|whether))\s+(?:this|that|the last)\s+(?:message\s+)?(?:safe|suspicious|a scam|scam|spam|fake)$/i.test(s) || /^(?:is this|is that)\s+(?:a\s+)?(?:scam|suspicious|fake)$/i.test(s) || /^(?:kagua|angalia)\s+ujumbe\s+(?:huu|wa mwisho)$/i.test(s)) return { verb: 'check', from: '' };
    return null;
  }
  async function assist(p) {
    var ai = AI(); if (!ai) { await say('That is not available on this screen yet.', 'Hilo bado halipatikani kwenye skrini hii.'); return; }
    if (typeof cfg.MM.getMessages !== 'function') { await say('That is not available on this screen yet.', 'Hilo bado halipatikani kwenye skrini hii.'); return; }
    var chat = await msgChat({ from: p.from }); if (!chat) return;
    if (cfg.isLocked(chat.id)) { await say('That chat is locked, so I cannot read its messages.', 'Mazungumzo hayo yamefungwa kwa kufuli, siwezi kusoma ujumbe wake.'); return; }
    var me = root._kynCurrentUserId, all = chronological((cfg.MM.getMessages(chat.id) || [])).filter(usable);
    var msgs = all.slice(-60).map(function (m) { return { from: String(m.senderId) === String(me) ? 'me' : 'them', text: msgText(m), at: m.createdAt }; });
    var aud = 'messenger.ai_' + p.verb;
    if (!msgs.length) { await say('There are no messages in this chat yet.', 'Hakuna ujumbe kwenye mazungumzo haya bado.'); return; }
    if (p.verb === 'summary') {
      var en = ai.summarise(msgs, { lang: 'en' }), sw = ai.summarise(msgs, { lang: 'sw' });
      V.audit(aud, { module: 'messenger', outcome: 'executed', chars: 0 });
      await say(en.say + ' (' + en.notice + ')', sw.say); return;
    }
    var last = null; for (var i = msgs.length - 1; i >= 0; i--) if (msgs[i].from === 'them') { last = msgs[i]; break; }
    if (!last) { await say('There is no message from ' + chat.name + ' to look at yet.', 'Hakuna ujumbe kutoka kwa ' + chat.name + ' wa kuangalia bado.'); return; }
    if (p.verb === 'check') {
      var a = ai.assess(last.text); V.audit(aud, { module: 'messenger', outcome: 'executed', chars: 0 });
      if (!a.reasons.length) { await say('I found no common scam patterns in the last message from ' + chat.name + '. That does not prove it is safe, so stay careful with money, codes and links.', 'Sijaona dalili za kawaida za utapeli kwenye ujumbe wa mwisho wa ' + chat.name + '. Hiyo haithibitishi ni salama, kuwa makini na pesa, misimbo na viungo.'); return; }
      await say('Careful: ' + a.reasons.map(function (r) { return r.en; }).join(' ') + ' ' + a.note, 'Tahadhari: ' + a.reasons.map(function (r) { return r.sw; }).join(' ') + ' Hii ni dalili tu kutoka kwa maneno, si uthibitisho. Hakuna kilichozuiwa. Kama huna uhakika, mpigie mhusika kwanza.'); return;
    }
    // reply drafts
    var drafts = ai.suggestReplies(last.text, { lang: UI.T('en', 'sw') });
    if (!drafts.length) { await say('I have no suggestion for that message.', 'Sina pendekezo kwa ujumbe huo.'); return; }
    var idx = await UI.choose({ title: T('Reply to ' + chat.name + '?', 'Jibu ' + chat.name + '?'), options: drafts.map(function (d) { return { label: d, sub: T('Draft only. Nothing is sent.', 'Rasimu tu. Hakuna kinachotumwa.') }; }), voiceAnswer: ask(T('Say the number, or cancel.', 'Sema namba, au ghairi.')) });
    if (idx < 0) { V.audit(aud, { module: 'messenger', outcome: 'cancelled' }); await say('Cancelled. Nothing was changed.', 'Imeghairiwa. Hakuna kilichobadilishwa.'); return; }
    var cm = C(); if (cm) await cm.focusSoon();
    if (!cm || !cm.isReady() || !cm.setText(drafts[idx])) { V.audit(aud, { module: 'messenger', outcome: 'error' }); await say('I could not put the draft in the message box. Nothing was sent.', 'Sikuweza kuweka rasimu kwenye kisanduku. Hakuna kilichotumwa.'); return; }
    V.audit(aud, { module: 'messenger', outcome: 'executed', chars: drafts[idx].length });
    await say('The draft is in the message box. Edit it if you like, then tap send or say send.', 'Rasimu ipo kwenye kisanduku. Ihariri ukipenda, kisha bonyeza tuma au sema tuma.');
  }

  // Right after the app opens, the chat list may still be loading. Matching a spoken name against an empty list made "open chat with Denis" miss, so wait a few seconds for it.
  function waitConvs(ms) { return new Promise(function (res) { var end = Date.now() + ms; (function poll() { var n = 0; try { n = cfg.MM.getConversations().length; } catch (_) {} if (n || Date.now() > end) return res(); setTimeout(poll, 150); })(); }); }

  // Broad, built-in Messenger question grammar. All answers are derived from
  // conversations/messages already held by MessageModule on this device.
  function parseQuestion(input) {
    var s = clean(input).replace(/[.!?,]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|so|now)\\s+)?(?:please\\s+|tafadhali\\s+)?/i, ''), m;
    if (/^(?:tell me |nambie )?(?:how many|count)\s+(?:of\s+)?(?:my\s+)?(?:chats?|conversations?)(?:\s+(?:do i have|i have|am i in))?$|^(?:how many) (?:mazungumzo|chat) do i have$|^nina mazungumzo mangapi$|^(?:what is |what's )?the (?:number|total) of (?:my )?(?:chats|conversations)$|^(?:idadi|jumla) ya mazungumzo(?: yangu)?$/.test(s.toLowerCase())) return {type:'overview-count'};
    if (/^(?:show|list|display|give me|let me see)\s+(?:me\s+)?(?:all\s+)?(?:of\s+)?(?:my\s+)?(?:chat list|chats|conversations)$|^(?:orodhesha|onyesha) mazungumzo(?: yangu)?(?: yote)?$|^(?:show|list) (?:all )?(?:my )?(?:chats|conversations)|^(?:show|list) (?:my )?(?:recent|latest) chats|^nionyeshe mazungumzo yangu(?: yote| ya hivi karibuni)?$/.test(s.toLowerCase())) return {type:'overview-list',recent:/recent|latest|hivi karibuni/i.test(s)};
    if (/^(?:which|show|list) chats? (?:have )?unread messages|^(?:show|list) unread chats|^mazungumzo gani yana ujumbe ambao haujasomwa$|^nina ujumbe (?:ambao )?haujasomwa$|^do i have (?:anything|any messages|messages) unread$|^am i missing any messages$/.test(s.toLowerCase())) return {type:'unread-chats'};
    if (/^who (?:has )?(?:messaged|texted|written to|wrote to|sent me a message|wrote|sent)(?: to)?(?: me)?(?: last| recently| most recently)?$|^who (?:was|is) the (?:last|latest|most recent) (?:person )?(?:to )?(?:text|message|write to|contact|email) me$|^who sent me (?:something|a message|anything)(?: recently| last| most recently)?$|^nani ameniandikia(?: mwisho| hivi karibuni)?$/.test(s.toLowerCase())) return {type:'latest-sender'};   // FIX: "who messaged me"
    if (/^(?:who|which person) messaged me most recently|^who sent (?:me )?the last message|^nani amenitumia ujumbe hivi karibuni$|^nani ametuma ujumbe wa mwisho$/.test(s.toLowerCase())) return {type:'latest-sender'};
    if (/^(?:how many) messages? (?:have i )?received today|^(?:how many) messages today|^nimepokea ujumbe mingapi leo$/.test(s.toLowerCase())) return {type:'today-count'};
    if (/^(?:show|list) (?:my )?(?:favourite|favorite) chats|^which chats are in my favourites$|^nionyeshe mazungumzo ninayopenda$/.test(s.toLowerCase())) return {type:'favourites'};
    if (/^(?:show|list) (?:my )?archived chats|^which chats have i archived$|^nionyeshe mazungumzo yaliyohifadhiwa$/.test(s.toLowerCase())) return {type:'archived'};
    if (/^(?:read|show) (?:the )?(?:last|latest) (?:five|5|three|3|ten|10) messages$|^(?:read|show) my latest messages$|^nisomee ujumbe wa mwisho$/.test(s.toLowerCase())) return {type:'read-last',count:/five|5/i.test(s)?5:/ten|10/i.test(s)?10:3};
    if ((m=/^(?:what did|what has) (.+?) (?:say|said|send|sent)(?: to me)?$/i.exec(s)) || (m=/^(?:tell me |show me )?what (.+?) (?:wrote|said|sent|texted)(?: to me)?$/i.exec(s)) || (m=/^what (?:message|messages) did (.+?) send(?: me)?$/i.exec(s)) || (m=/^read (?:me )?the (?:newest|latest|last|most recent) message from (.+)$/i.exec(s)) || (m=/^(.+?) alisema nini$/i.exec(s)) || (m=/^(.+?) ameandika nini$/i.exec(s)) || (m=/^read (?:the )?latest message from (.+)$/.exec(s)) || (m=/^(.+?) amesema nini$/i.exec(s))) return {type:'read-from',name:clean(m[1])};
    if (/^(?:was|is) my last message sent$|^is my message still sending$|^is this message still pending$|^show (?:my )?(?:pending|failed) messages$|^why did my message fail$|^ujumbe wangu umetumwa$|^kwa nini ujumbe wangu haujatumwa$|^nionyeshe ujumbe ambao haujatumwa$/.test(s.toLowerCase())) return {type:'delivery-status'};
    if ((m=/^(?:did|has) (.+?) (?:receive|received|get|got) my (?:last )?message\??$/i.exec(s)) || (m=/^je,? (.+?) amepokea ujumbe wangu\??$/i.exec(s))) return {type:'recipient-status',name:clean(m[1])};
    if ((m=/^(?:search|find|tafuta) (?:for )?(?:the word )?(.+?)(?: in my messages| across my chats| kwenye ujumbe wangu| kwenye mazungumzo yangu)?$/i.exec(s)) && !/^(?:in this|within this) chat$/i.test(m[1]) && !/\b(?:in|within|inside) (?:this|the current) (?:chat|conversation)\b/i.test(m[1]) && !/^(?:in|within|inside) (?:this|the current) (?:chat|conversation)\b/i.test(m[1])) return {type:'global-search',query:clean(m[1].replace(/^["“']|["”']$/g,''))};
    if (/^(?:pin|bandika)\b.*\b(?:chat|conversation|mazungumzo)\b/i.test(s)) return {type:'no-pin'};
    if (/^(?:mark|weka)\s+(?:all\s+)?(?:my\s+)?(?:chats?|conversations?|mazungumzo)\b.*\b(?:as\s+)?(?:read|yamesomwa|imesomwa)$/i.test(s) && !/unread/i.test(s)) return {type:'no-markread'};
    if (/^(?:show|list) (?:my )?starred messages|^which messages have i starred$|^nionyeshe ujumbe wenye nyota$/.test(s.toLowerCase())) return {type:'starred'};
    if (/^(?:is|are) (?:my|this|the) (?:chat|chats|conversation|conversations|messages?) (?:secure|safe|private|end.to.end encrypted|encrypted)$|^(?:are|is) my messages? encrypted$|^(?:are|is) my conversations private$|^can someone else read my messages$|^what does end.to.end encryption mean$|^ujumbe wangu umesimbwa$|^mazungumzo yangu ni ya faragha$/.test(s.toLowerCase())) return {type:'privacy'};
    if (/^(?:why can.t i decrypt this message|why is this message showing as encrypted|kwa nini ujumbe huu hausomeki)$/.test(s.toLowerCase())) return {type:'decrypt-help'};
    if (/^(?:can i read messages offline|can i send messages without internet|are my messages saved locally|which messages are waiting to send|will my messages send when internet returns|why are my messages stuck|can i open an old conversation offline|naweza kusoma ujumbe bila intaneti|ujumbe wangu utatumwa intaneti ikirudi|kwa nini ujumbe umekwama)$/.test(s.toLowerCase())) return {type:'offline-help'};
    if (/^(?:are my messages synchronised|are my messages synced|why are messages missing on my other device|why can.t i see messages on my apk|why are my messages different on the browser|sync my conversations|why is my message history not loading|what happens when i log in on another phone|sawazisha mazungumzo yangu|kwa nini ujumbe hauonekani kwenye kifaa kingine|kwa nini ujumbe wa zamani hauonekani)$/.test(s.toLowerCase())) return {type:'sync-help'};
    if (/^(?:how do i send|can i send|how can i share) (?:a )?(?:photo|picture|video|pdf|document|file|audio)(?: in a chat| to someone)?\??$|^(?:open|show) (?:the )?attachment menu$|^(?:nitatumaje picha|nitatumaje video|naweza kutuma pdf|fungua sehemu ya kutuma faili)$/.test(s.toLowerCase())) return {type:'attachment-help'};
    if (/^(?:how do i|can i) (?:record and send|send|record) (?:a )?voice message\??$|^(?:start|stop) recording|record (?:a )?voice message$|^(?:play|listen to) (?:the )?voice recording$|^(?:rekodi ujumbe wa sauti|simamisha kurekodi|sikiliza ujumbe wa sauti|tuma ujumbe wangu wa sauti)$/.test(s.toLowerCase())) return {type:'voice-help'};
    if (/^(?:show|open) (?:information|info) about this chat$|^who am i chatting with$|^fungua wasifu wa huyu mtu$|^nionyeshe taarifa za mazungumzo$/.test(s.toLowerCase())) return {type:'chat-info'};
    if (/^(?:how many|show) (?:messages? with )?reactions? (?:are there|on this message)?$|^show reactions on this message$/.test(s.toLowerCase())) return {type:'reactions-info'};
    if (/^(?:why can.t i send a message|why can.t i open this chat|why is my chat empty|why are my messages not loading|why can.t i receive notifications|why is voice typing not working|why can.t i send an attachment|why is my chat not synchronising|help me fix messaging|kwa nini siwezi kutuma ujumbe|kwa nini mazungumzo hayafunguki|kwa nini ujumbe haupakii|nisaidie kurekebisha ujumbe)$/.test(s.toLowerCase())) return {type:'troubleshoot'};
    if (/^(?:what can you do in messenger|what can you do in messages|can you send messages for me|can you find old messages|can you summari[sz]e my conversations|can you help me reply|summari[sz]e my conversations|help me reply|help me to reply|find old messages|search my messages|can you search my messages|can you explain message encryption|what can you do without internet|unaweza kunisaidia nini kwenye messenger|unaweza kutafuta ujumbe wa zamani|unaweza kunisaidia kujibu marafiki)$/.test(s.toLowerCase())) return {type:'capabilities'};
    return null;
  }

  function questionMessages() {
    var out = [], me = root._kynCurrentUserId;
    (cfg.MM.getConversations() || []).forEach(function (c) {
      if (!c || c.chatId == null || cfg.isLocked(c.chatId)) return;
      var list = cfg.MM.getMessages ? (cfg.MM.getMessages(c.chatId) || []) : [];
      list.forEach(function (m) { if (m && m.id != null && !m._optimistic) out.push({message:m, chat:c, mine:String(m.senderId) === String(me)}); });
    });
    return out;
  }
  function questionDate(m) { var d = new Date(m && (m.createdAt || m.sentAt) || 0); return Number.isFinite(d.getTime()) ? d : null; }
  async function answerQuestion(p) {
    var mm = cfg.MM, convs = (mm.getConversations() || []).filter(function(c){return c && c.otherUser && !cfg.isLocked(c.chatId);});
    var all = questionMessages(), today = new Date(); today.setHours(0,0,0,0);
    function label(c) { return name(c) || T('Unknown contact','Mtu asiyejulikana'); }
    function speakList(items, prefix) { return say(prefix + (items.length ? items.map(label).join(', ') + '.' : T('None found.','Hakuna zilizopatikana.')), prefix + (items.length ? items.map(label).join(', ') + '.' : 'Hakuna zilizopatikana.')); }
    if (p.type === 'overview-count') return say('You have ' + convs.length + ' unlocked conversations in the list on this device.', 'Una mazungumzo ' + convs.length + ' yaliyofunguliwa kwenye orodha ya kifaa hiki.');
    if (p.type === 'overview-list') { var sorted=convs.slice().sort(function(a,b){return new Date(b.lastMessage&&b.lastMessage.createdAt||0)-new Date(a.lastMessage&&a.lastMessage.createdAt||0);}); return speakList(sorted.slice(0,p.recent?8:20),p.recent?'Your recent chats are: ':'Your conversations are: '); }
    if (p.type === 'unread-chats') { var u=convs.filter(function(c){return Number(c.unreadCount||0)>0;}); return speakList(u,'Chats with unread messages: '); }
    if (p.type === 'latest-sender') { var incoming=all.filter(function(x){return !x.mine;}).sort(function(a,b){return new Date(b.message.createdAt||0)-new Date(a.message.createdAt||0);})[0]; return say(incoming?'The latest incoming message I can see is from '+label(incoming.chat)+'.':'I do not have a recent incoming message loaded on this device.','Ujumbe wa mwisho niliouona umetoka kwa '+(incoming?label(incoming.chat):'mtu ambaye ujumbe wake haujapakiwa')+'.'); }
    if (p.type === 'today-count') { var n=all.filter(function(x){var d=questionDate(x.message);return d && d>=today && !x.mine;}).length; return say('I can see '+n+' incoming messages from today in the messages currently loaded on this device.','Naona ujumbe '+n+' uliopokelewa leo kwenye ujumbe uliopakiwa kwenye kifaa hiki.'); }
    if (p.type === 'favourites') { var fav=[]; try { var raw=root.localStorage.getItem('kyn_fav_chats_'+String(root._kynCurrentUserId||'anon')); var ids=new Set(JSON.parse(raw||'[]').map(String)); fav=convs.filter(function(c){return ids.has(String(c.chatId));}); } catch(_){} return speakList(fav,'Your favourite chats are: '); }
    if (p.type === 'archived') { var b=root.document&&root.document.getElementById('archivedLinkBtn'); if(b){b.click();return say('Opening archived chats.','Nafungua mazungumzo yaliyohifadhiwa.');} return say('Archived chats are not available on this screen.','Mazungumzo yaliyohifadhiwa hayapatikani kwenye skrini hii.'); }
    if (p.type === 'read-from') return read(p.name,contacts());
    if (p.type === 'read-last') {
      var active=mm.getActiveChatId(), chat=convs.filter(function(c){return String(c.chatId)===String(active);})[0];
      if(!chat)return say('Open a conversation first so I know which messages you mean.','Fungua mazungumzo kwanza ili nijue ujumbe unaomaanisha.');
      var recent=chronological((mm.getMessages(chat.chatId)||[]).filter(usable)).slice(-p.count);
      if(!recent.length)return say('There are no readable messages loaded in this conversation.','Hakuna ujumbe unaosomeka uliopakiwa kwenye mazungumzo haya.');
      if(!(await allowReadAloud(true)))return say('I will not read these messages aloud.','Sitasoma ujumbe huu kwa sauti.');
      for(var i=0;i<recent.length;i++){var body=msgText(recent[i]);if(body)await V.speak((String(recent[i].senderId)===String(root._kynCurrentUserId)?T('You: ','Wewe: '):label(chat)+': ')+body,{force:true});}
      return true;
    }
    if (p.type === 'delivery-status' || p.type === 'recipient-status') {
      var target=p.name?convs.filter(function(c){return I.matchContacts(p.name,[{id:c.chatId,name:label(c),conv:c}]).matches.length;}):convs.filter(function(c){return String(c.chatId)===String(mm.getActiveChatId());});
      if(!target.length)return say('I could not identify that conversation.','Sikuweza kutambua mazungumzo hayo.');
      var tx=[];target.forEach(function(c){(mm.getMessages(c.chatId)||[]).forEach(function(m){if(String(m.senderId)===String(root._kynCurrentUserId))tx.push({m:m,c:c});});});
      tx.sort(function(a,b){return new Date(b.m.createdAt||0)-new Date(a.m.createdAt||0);});
      var item=tx[0];if(!item)return say('I could not find an outgoing message to check.','Sikupata ujumbe uliotumwa ili kuangalia hali yake.');
      var st=String(item.m.status||'unknown').toLowerCase(), status=({sending:'still sending',sent:'sent, but no delivery confirmation is available',delivered:'delivered',read:'read',failed:'failed'}[st]||'status unavailable');
      return say('The latest outgoing message in '+label(item.c)+' is '+status+'.','Ujumbe wa mwisho uliotuma kwa '+label(item.c)+' una hali: '+({sending:'bado unatuma',sent:'umetumwa lakini hakuna uthibitisho wa kufika',delivered:'umefika',read:'umesomwa',failed:'umeshindwa'}[st]||'hali haipatikani')+'.');
    }
    if (p.type === 'global-search') {
      if(!mm.searchMessages)return say('Message search is not available here.','Utafutaji wa ujumbe haupatikani hapa.');
      var results=mm.searchMessages(null,p.query).filter(function(m){return !cfg.isLocked(m.chatId);});
      var chats={};results.forEach(function(m){var c=convs.filter(function(x){return String(x.chatId)===String(m.chatId);})[0];if(c)chats[label(c)]=(chats[label(c)]||0)+1;});
      var names=Object.keys(chats);return say(results.length+' locally available message matches for '+p.query+(names.length?'. Conversations: '+names.join(', '):'.')+' Search only checks messages already loaded and decrypted on this device.','Nimepata ujumbe '+results.length+' unaolingana na '+p.query+(names.length?'. Mazungumzo: '+names.join(', '):'.')+' Utafutaji huangalia ujumbe uliopakiwa na kufunguliwa kwenye kifaa hiki pekee.');
    }
    if (p.type === 'starred') { var stars=all.filter(function(x){return x.message.starred;});var chats={};stars.forEach(function(x){chats[label(x.chat)]=1;});return say('I found '+stars.length+' starred messages in loaded conversations'+(Object.keys(chats).length?': '+Object.keys(chats).join(', '):'.'),'Nimepata ujumbe '+stars.length+' wenye nyota kwenye mazungumzo yaliyopakiwa'+(Object.keys(chats).length?': '+Object.keys(chats).join(', '):'.')); }
    if (p.type === 'privacy') { var ready=!!(root.KynectaE2E&&typeof root.KynectaE2E.encryptForChat==='function');return say('NECPRA uses its end-to-end encrypted message pipeline when the required encryption keys are ready. I cannot guarantee another device can decrypt a message unless its keys are available. Locked chats remain protected by their lock controls.','NECPRA hutumia mfumo wa usimbaji wa mwanzo hadi mwisho wakati funguo zinazohitajika zinapatikana. Siwezi kuhakikisha kifaa kingine kinaweza kufungua ujumbe bila funguo zake. Mazungumzo yaliyofungwa hulindwa na vidhibiti vyake.'); }
    if (p.type === 'decrypt-help') return say('A message may remain encrypted while the app is waiting for its session or message key, or if that device does not have the required key. Reconnect, let secure messaging initialise, and check the original device before reinstalling or clearing app data.','Ujumbe unaweza kubaki umesimbwa wakati programu inasubiri funguo za kikao au ujumbe, au kifaa hakina ufunguo unaohitajika. Unganisha intaneti, subiri usimbaji uanze, na angalia kifaa cha awali kabla ya kusakinisha upya au kufuta data.');
    if (p.type === 'offline-help') return say((root.navigator&&root.navigator.onLine===false?'Your device is currently offline. ':'')+'Previously cached messages can be read when available. Sending and synchronising require a connection; check the message status before retrying so you do not send duplicates.','Ujumbe uliowekwa kwenye cache unaweza kusomwa bila intaneti unapopatikana. Kutuma na kusawazisha kunahitaji muunganisho; angalia hali ya ujumbe kabla ya kujaribu tena ili usitume mara mbili.');
    if (p.type === 'sync-help') return say('Messenger refreshes conversations when the app returns to the foreground and when the connection comes back. This does not prove every message is already synchronised. Keep the app online and allow secure-message keys to initialise.','Messenger husasisha mazungumzo programu inaporudi mbele na intaneti inaporejea. Hii haithibitishi kuwa kila ujumbe umesawazishwa. Acha programu iwe mtandaoni na ruhusu funguo za usimbaji kuanza.');
    if (p.type === 'attachment-help') { var ab=root.document&&root.document.getElementById('attachBtn');if(ab){ab.click();return say('The attachment picker is open. Choose a photo, video, audio file or document; review it before sending.','Sehemu ya viambatisho imefunguliwa. Chagua picha, video, sauti au hati; kagua kabla ya kutuma.');}return say('Open a conversation first to attach a file.','Fungua mazungumzo kwanza ili kuambatisha faili.'); }
    if (p.type === 'voice-help') return say('You can send an audio recording if it is available through the attachment picker on this device. I will not claim to record or send a voice message unless the recorder and send controls confirm it.','Unaweza kutuma rekodi ya sauti ikiwa inapatikana kupitia sehemu ya viambatisho kwenye kifaa hiki. Sitadai kurekodi au kutuma ujumbe wa sauti bila uthibitisho wa vidhibiti.');
    if (p.type === 'no-pin') return say('Pinning chats is not available in Messenger. By voice I can mute, archive, favourite or mark a chat as unread.', 'Kubandika mazungumzo hakupatikani kwenye Messenger. Kwa sauti naweza kunyamazisha, kuhifadhi, kuweka vipendwa au kuweka haijasomwa.');
    if (p.type === 'no-markread') return say('Opening a chat marks it as read, and I cannot mark chats as read from the list. I can mark a chat as unread.', 'Kufungua mazungumzo kunayaweka yamesomwa, na siwezi kuyaweka yamesomwa kutoka kwenye orodha. Naweza kuyaweka haijasomwa.');
    if (p.type === 'chat-info') { var h=root.document&&root.document.getElementById('chatHeaderName');if(h){h.click();return say('Opening chat information.','Nafungua taarifa za mazungumzo.');}return say('Open a conversation first.','Fungua mazungumzo kwanza.'); }
    if (p.type === 'reactions-info') { var msgs=all.filter(function(x){return x.message.reactions&&Object.keys(x.message.reactions).length;});return say('I can see reactions on '+msgs.length+' loaded messages. Open a message menu to add or change a reaction.','Naona reactions kwenye ujumbe '+msgs.length+' uliopakiwa. Fungua menyu ya ujumbe kuongeza au kubadilisha reaction.'); }
    if (p.type === 'troubleshoot') return say('First check your internet connection, confirm the correct chat is open and not locked, then check whether the message is sending, sent, delivered or failed. If it is encrypted, allow the secure session to initialise. Avoid repeatedly sending the same text.','Kwanza angalia intaneti, hakikisha mazungumzo sahihi yamefunguliwa na hayajafungwa, kisha angalia kama ujumbe unatuma, umetumwa, umefika au umeshindwa. Ikiwa umesimbwa, subiri kikao salama kianze. Epuka kutuma maandishi yale yale mara nyingi.');
    if (p.type === 'capabilities') return say('I can find and open chats, compose and send with confirmation, read messages on request, search locally decrypted messages, check delivery status, star, react, reply, forward, edit or delete permitted messages, manage chats, explain encryption and help with offline and sync issues.','Naweza kutafuta na kufungua mazungumzo, kuandika na kutuma kwa uthibitisho, kusoma ujumbe ukiomba, kutafuta ujumbe uliofunguliwa kwenye kifaa, kuangalia hali ya kutuma, kuweka nyota, reaction, kujibu, kupeleka, kuhariri au kufuta ujumbe unaoruhusiwa, kusimamia mazungumzo na kueleza usimbaji, offline na usawazishaji.');
    return false;
  }

  async function handle(payload) {
    var probe = payload && payload.mode === 'probe', text = payload.transcript;
    // NEGATION: "do not send that", "never clear this chat", "usifute ujumbe" must never start an action.
    if (!probe && /^(?:please\s+|tafadhali\s+)?(?:do not|don(?:'|’)?t|dont|never|no need to|usi[a-z]{3,}|sitaki|siitaji)\b/i.test(clean(text))) { await say('Okay, I will not do that. Nothing was changed.', 'Sawa, sitafanya hivyo. Hakuna kilichobadilishwa.'); return true; }
    // "let Mary know I am coming" = "send message to Mary saying I am coming"
    var lk = /^(?:please\s+)?let\s+(.+?)\s+know\s+(?:that\s+)?(.+)$/i.exec(clean(text)); if (lk) text = 'send message to ' + lk[1] + ' saying ' + lk[2];
    var list = contacts();
    var mq = parseQuestion(text);
    if (mq) {
      if (probe) return true;
      if (busy) { await say('I am still working on your last request.', 'Bado nashughulikia ombi lako la awali.'); return true; }
      busy = true; try { await answerQuestion(mq); } catch (e) { await say('I could not answer that from the available messages: ' + ((e && e.message) || 'unknown error'), 'Sikuweza kujibu kutokana na ujumbe uliopo: ' + ((e && e.message) || 'hitilafu')); } finally { busy = false; }
      return true;
    }
    var as = parseAssist(text);   // on-device summary / reply drafts / scam hint
    if (as) {
      if (probe) return !!AI();
      if (busy) { await say('I am still working on your last request.', 'Bado nashughulikia ombi lako la awali.'); return true; }
      busy = true; try { await assist(as); } catch (e) { await say('That did not work: ' + ((e && e.message) || 'unknown error') + '. Nothing was changed.', 'Haikufanikiwa: ' + ((e && e.message) || 'hitilafu') + '. Hakuna kilichobadilishwa.'); } finally { busy = false; }
      return true;
    }
    var ma = !probe ? parseMsgAction(text) : null;   // one message: star / reply / forward / edit / delete (checked before whole-chat actions)
    if (ma) {
      if (busy) { await say('I am still working on your last request.', 'Bado nashughulikia ombi lako la awali.'); return true; }
      busy = true; try { await messageAction(ma); } catch (e) { await say('That did not work: ' + ((e && e.message) || 'unknown error') + '. Nothing was changed.', 'Haikufanikiwa: ' + ((e && e.message) || 'hitilafu') + '. Hakuna kilichobadilishwa.'); } finally { busy = false; }
      return true;
    }
    var ui = !probe ? parseUi(text) : null;   // screen controls: search in chat, select, clear chat, archived, new chat, info (exact phrases only)
    if (ui) {
      if (busy) { await say('I am still working on your last request.', 'Bado nashughulikia ombi lako la awali.'); return true; }
      busy = true; try { await uiAction(ui); } catch (e) { await say('That did not work: ' + ((e && e.message) || 'unknown error') + '.', 'Haikufanikiwa: ' + ((e && e.message) || 'hitilafu') + '.'); } finally { busy = false; }
      return true;
    }
    var ca = (!probe && I.parseChatAction) ? I.parseChatAction(text) : null;   // archive / mute / favourite / unread / delete chat / block: checked first ("mute chat with Denis" must not be read as "chat with Denis")
    if (ca) {
      if (busy) { await say('I am still working on your last request.', 'Bado nashughulikia ombi lako la awali.'); return true; }
      busy = true; try { await chatAction(ca); } finally { busy = false; }
      return true;
    }
    var it = I.parseMessengerIntent(text, list) || I.parseOpenChat(text), cmd = it ? null : I.parseComposerCommand(text);
    if (!it && !cmd) return false;
    if (!list.length) { await waitConvs(probe ? 3000 : 8000); list = contacts(); it = I.parseMessengerIntent(text, list) || I.parseOpenChat(text); }
    if (probe) { if (!it || it.type !== 'open') return false; return !!findMatches(it.variants || [it.name], await allContacts()); } // lookup only: nothing is opened or spoken
    if (busy) { await say('I am still working on your last request.', 'Bado nashughulikia ombi lako la awali.'); return true; }
    busy = true;
    try {
      if (cmd) { await composerCommand(cmd); return true; }
      if (it.type === 'unread') {
        var cv = cfg.MM.getConversations().filter(function (c) { return c && c.otherUser && !cfg.isLocked(c.chatId) && c.unreadCount > 0; });
        if (!cv.length) await say('You have no unread messages.', 'Huna ujumbe ambao haujasomwa.');
        else { var tot = cv.reduce(function (n, c) { return n + Number(c.unreadCount || 0); }, 0), nm = cv.slice(0, 3).map(function (c) { return name(c); }).join(', ');
          await say('You have ' + tot + ' unread message' + (tot === 1 ? '' : 's') + ' in ' + cv.length + (cv.length === 1 ? ' chat' : ' chats') + ': ' + nm + '. Say read my messages to hear them.', 'Una ujumbe ' + tot + ' ambao haujasomwa kwenye mazungumzo ' + cv.length + ': ' + nm + '. Sema nisomee ujumbe kuvisikia.'); }
      } else if (it.type === 'read') await read(it.from, list);
      else if (it.type === 'open' || it.type === 'search') { var handled = await openByVoice(it, await allContacts()); if (handled === false) return false; }
      else if (it.type === 'reply') {
        var act = cfg.MM.getActiveChatId(), c = list.filter(function (x) { return String(x.id) === String(act); })[0] || list.filter(function (x) { return x.conv.unreadCount > 0; })[0];
        if (!c) await say('Which chat should I reply in? Open one first.', 'Nijibu kwenye mazungumzo gani? Fungua moja kwanza.'); else await compose(c, it.content, '');
      } else if (it.type === 'send') {
        var a0 = cfg.MM.getActiveChatId(), cm = C();
        if (!it.recipient.name && !it.recipient.pronoun && !it.content && a0 != null && !/^pending:/.test(String(a0)) && cm && cm.isReady()) { await dictateFlow(activeName()); return true; } // "write a message" inside an open chat: speak it into the message box
        var all = await allContacts(), rr = await resolveRecipient(it.recipient, all);
        if (rr && !rr.contact.conv) { // create/open the first conversation, then use the SAME read-back + confirmation + send pipeline as existing chats
          try { await openContact(rr.contact); } catch (e) { await say('I could not open the chat with ' + rr.contact.name + '.', 'Sikuweza kufungua mazungumzo na ' + rr.contact.name + '.'); return true; }
          var cc = C(), activeId = null;
          for (var wait = 0; wait < 24; wait++) {
            cc = C(); activeId = cfg.MM.getActiveChatId();
            if (cc && cc.isReady && cc.isReady() && activeId != null && !/^pending:/.test(String(activeId))) break;
            await new Promise(function(resolve){ setTimeout(resolve, 250); });
          }
          if (cc && cc.isReady && cc.isReady() && activeId != null && !/^pending:/.test(String(activeId))) {
            var newContact = { id: activeId, name: rr.contact.name, conv: true };
            if (instantOk(it, rr)) { await doSend(newContact, it.content); return true; }
            await compose(newContact, it.content, (it.rewritten ? T('I changed wording like “she/ask her” to “you/please”. Edit if it is wrong. ', 'Nimebadilisha maneno kama “yeye” kuwa “wewe”. Hariri kama si sahihi. ') : '') + (rr.fuzzy ? T('I matched “' + rr.fuzzy + '” to ' + rr.contact.name + '. Check this is the right person.', 'Nimelinganisha “' + rr.fuzzy + '” na ' + rr.contact.name + '. Hakikisha ni mtu sahihi.') : ''));
          } else {
            if (it.content && cc && cc.insertText) cc.insertText(it.content);
            await say('The chat with ' + rr.contact.name + ' is open, but it is not ready to send yet. Your message has NOT been sent; check the text box and try again.', 'Mazungumzo na ' + rr.contact.name + ' yamefunguka lakini bado hayako tayari kutuma. Ujumbe HAUKUTUMWA; angalia kisanduku.');
          }
        } else if (rr && instantOk(it, rr)) { try { await cfg.MM.openChat({ conversationId: Number(rr.contact.id) }); } catch (_) {} await doSend(rr.contact, it.content);
        } else if (rr) await compose(rr.contact, it.content, (it.rewritten ? T('I changed wording like “she/ask her” to “you/please”. Edit if it is wrong. ', 'Nimebadilisha maneno kama “yeye” kuwa “wewe”. Hariri kama si sahihi. ') : '') + (rr.fuzzy ? T('I matched “' + rr.fuzzy + '” to ' + rr.contact.name + '. Check this is the right person.', 'Nimelinganisha “' + rr.fuzzy + '” na ' + rr.contact.name + '. Hakikisha ni mtu sahihi.') : ''));
      }
    } finally { busy = false; }
    return true;
  }

  function init(c) {
    cfg = Object.assign({ isLocked: function () { return false; } }, c);
    R.onIntent(handle);
    if (cfg.MM.subscribe) cfg.MM.subscribe(function (evt, d) { // optional: read new incoming messages aloud (off by default, needs both toggles)
      try {
        if (evt !== 'message:added' || !d || !d.message) return; var s = V.getSettings(); if (!s.readIncoming || !s.speakSensitive) return;
        var m = d.message, me = root._kynCurrentUserId; if (!me || String(m.senderId) === String(me) || m.status === 'sending' || cfg.isLocked(d.chatId) || V.isListening()) return;
        var id = String(m.id); if (spokenIn[id]) return; spokenIn[id] = 1; var txt = clean(m.displayContent); if (!txt || PLACEHOLDER.test(txt) || txt.length > 400) return;
        var cv = cfg.MM.getConversations().filter(function (x) { return String(x.chatId) === String(d.chatId); })[0];
        allowReadAloud(false).then(function (ok) { if (ok && !V.isListening()) V.speak(T('New message from ', 'Ujumbe mpya kutoka kwa ') + (cv ? name(cv) : T('someone', 'mtu')) + ': ' + txt, { sensitive: true }); });
      } catch (_) {}
    });
    return true;
  }
  root.NecpraVoiceMessenger = { init: init, _handle: handle, _chatAction: chatAction, parseMsgAction: parseMsgAction, parseSelector: parseSelector, parseAssist: parseAssist, _assist: assist, parseUi: parseUi, parseQuestion: parseQuestion };
})(typeof window !== 'undefined' ? window : globalThis);
