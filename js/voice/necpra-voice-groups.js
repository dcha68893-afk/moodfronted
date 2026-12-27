/*! NECPRA Voice Groups (group.html). Open a group, read recent messages, send a message, search, members, start "create group".
 *  Rules: a message is never sent without an on-screen confirmation, duplicate group names are never guessed, group messages are only
 *  read aloud when the person asked, and failures are reported honestly. Works on top of the page's own functions (E2E, offline queue). */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, UI = root.NecpraVoiceUI, R = root.NecpraVoiceRemote, I = root.NecpraVoiceIntents;
  if (!V || !UI || !R || !I) return;
  var T = UI.T, doc = root.document, busy = false, lastSent = null;
  var PLACEHOLDER = /^(decrypting…|decrypting\.\.\.|🔒 encrypted message|🔒 unable to decrypt this message)$/i;

  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function H() { return root.__kynGroupsVoice || null; }
  function say(en, sw) { var m = T(en, sw); UI.announce(m); return V.speak(m); }
  function ask(prompt) { return function () { return R.capture({ mode: 'command', prompt: prompt, spokenPrompt: prompt }).then(function (r) { return r && r.ok ? r.transcript : ''; }); }; }
  function gname(g) { return clean(g && (g.name || g.groupName)); }
  function groups() { var h = H(); return h ? h.state().groups.map(function (g) { return { id: g.id, name: gname(g), g: g }; }).filter(function (x) { return x.name; }) : []; }
  function strip(n) { return clean(String(n || '').replace(/\b(please|now|tafadhali|sasa|the|group|chat|kikundi|kundi)\b/gi, ' ').replace(/[,.!?]+$/, '')); }
  function sender(m) { var s = m.sender || m.user || {}; return clean(s.displayName || s.username || m.senderDisplayName || m.senderName || [m.firstName, m.lastName].filter(Boolean).join(' ') || m.senderUsername || m.username || ''); }
  function textOf(m) { var t = clean(m.content != null ? m.content : m.displayContent); return !t || PLACEHOLDER.test(t) ? '' : t; }

  function splitNames(t) { return clean(t).split(/\s*(?:,|\band\b|\bna\b|&)\s*/i).map(function (x) { return clean(x.replace(/^(?:and|na)\s+/i, '')); }).filter(Boolean); }
  function pName(p) { var u = p.user || p; return clean(u.displayName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username); }
  // members of the open group (other than you and the owner) that a spoken name can be matched against
  function memberList(h, c) {
    var me = h.me(), owner = h.ownerId(c);
    return (c.participants || []).map(function (p) { var id = h.memberId(p), u = p.user || p; return { id: id, name: pName(p), alt: [clean(u.username)].filter(Boolean), isAdmin: id === owner || /^(admin|owner)$/i.test(String(p.role || '')), isMe: id === me, isOwner: id === owner }; }).filter(function (x) { return x.id && x.name; });
  }
  async function pickMember(h, c, spoken, wantFn) {
    var list = memberList(h, c).filter(wantFn || function () { return true; }), vs = I.nameVariants(spoken), hit = null;
    for (var i = 0; i < vs.length && !hit; i++) { var r = I.matchContacts(vs[i], list); if (r.matches.length) hit = r; }
    if (!hit) return null;
    if (hit.matches.length === 1) return hit.matches[0];
    var idx = await UI.choose({ title: T('Which ' + spoken + '?', spoken + ' yupi?'), options: hit.matches.slice(0, 5).map(function (x) { return { label: x.name }; }), voiceAnswer: ask(T('Say the number or the full name.', 'Sema namba au jina kamili.')) });
    return idx >= 0 ? hit.matches[idx] : false;
  }

  /* ───────── understanding (pure) ───────── */
  function parse(input) {
    var s = clean(input).replace(/[.!?,]+$/, ''), n = I.norm(s), m;
    s = s.replace(/^(?:(?:hey|hi|ok|okay|so|now)\s+)?(?:please\s+|tafadhali\s+)?(?:can you\s+|could you\s+|would you\s+)?(?:please\s+)?(?:i\s+(?:want|wanna|need|would like)\s+to\s+|let me\s+|nataka\s+|naomba\s+)?/i, ''); n = I.norm(s);
    // Group admin by voice: rename, make / dismiss an admin, remove a member, create a group WITH members. Each one asks for a yes first.
    if ((m = /^(?:create|make|start|new|unda|anzisha)\s+(?:a\s+|new\s+)*(?:group|kikundi)(?:\s+(?:called|named|iitwayo))?\s+(.+?)\s+(?:with|and add|including|na wanachama|pamoja na)\s+(.+)$/i.exec(s))) return { type: 'create', name: strip(m[1]), members: splitNames(m[2]) };
    if ((m = /^(?:rename|change the name of|badilisha jina la)\s+(?:this\s+|the\s+)?(?:group|kikundi)(?:\s+(?:name|jina))?\s*(?:to|as|into|kuwa)\s+(.+)$/i.exec(s)) || (m = /^(?:change|set|badilisha)\s+(?:the\s+)?(?:group(?:'s)?\s+name|jina la kikundi)\s*(?:to|as|into|kuwa)\s+(.+)$/i.exec(s))) return { type: 'rename', name: clean(m[1].replace(/^["“']|["”']$/g, '')) };
    if (/^(?:rename|change the name of)\s+(?:this\s+|the\s+)?(?:group|kikundi)$/i.test(s) || /^(?:change|badilisha)\s+(?:the\s+)?(?:group(?:'s)?\s+name|jina la kikundi)$/i.test(s)) return { type: 'rename', name: '' };
    if ((m = /^(?:make|promote|set|appoint)\s+(.+?)\s+(?:to\s+|as\s+|an?\s+|the\s+)?(?:group\s+)?admin(?:istrator)?(?:\s+(?:in|of|for)\s+(?:this\s+|the\s+)?(?:group|kikundi)?)?$/i.exec(s)) || (m = /^(?:mfanye|mpandishe|mteue)\s+(.+?)\s+(?:kuwa\s+)?(?:msimamizi|admin)(?:\s+(?:wa|kwenye)\s+(?:kikundi))?$/i.exec(s))) return { type: 'role', name: strip(m[1]), role: 'admin' };
    if ((m = /^(?:dismiss|demote|remove)\s+(.+?)\s+as\s+(?:an?\s+|the\s+)?(?:group\s+)?admin(?:istrator)?$/i.exec(s)) || (m = /^(?:demote|dismiss)\s+(.+?)$/i.exec(s)) || (m = /^(?:mwondoe|mshushe)\s+(.+?)\s+(?:kama\s+|kwenye\s+)?(?:msimamizi|usimamizi|admin)(?:\s+(?:wa|kwenye)\s+kikundi)?$/i.exec(s))) { if (!/\b(friend|chat|message)\b/i.test(m[1])) return { type: 'role', name: strip(m[1]), role: 'member' }; }
    if ((m = /^(?:remove|kick(?:\s+out)?|take|ondoa|mfukuze)\s+(.+?)\s+(?:from|out of|off|kwenye|katika)\s+(?:this\s+|the\s+)?(?:(.+?)\s+)?(?:group|kikundi)(?:\s+(?:hiki|hicho))?$/i.exec(s)) && !/\b(friend|message|star)\b/i.test(m[1])) return { type: 'remove-member', name: strip(m[1]), group: /^(?:this|the|hiki|hicho)$/i.test(clean(m[2])) ? '' : strip(m[2]) };
    if ((m = /^(?:create|make|start|new|unda|anzisha)\s+(?:a\s+|new\s+)*(?:group|kikundi)(?:\s+(?:called|named|iitwayo))?\s*(.*)$/i.exec(s))) return { type: 'create', name: strip(m[1]) };
    if ((m = /^(?:open|go to|show|switch to|enter|fungua|nenda kwa|take me to|nipeleke)\s+(?:to\s+)?(?:the\s+|my\s+)?(?:group|kikundi)\s+(?:chat\s+)?(.+)$/i.exec(s)) && !/^(?:list|s|settings|purpose|description|about|info|information|details|media|files|pinned|members?)$/i.test(m[1])) return { type: 'open', name: strip(m[1]) };
    if ((m = /^(?:open|go to|switch to|enter|fungua|nenda kwa|take me to)\s+(?:the\s+|my\s+)?(.+?)\s+(?:group|kikundi)(?:\s+chat)?$/i.exec(s))) return { type: 'open', name: strip(m[1]) };
    if ((m = /^(?:read|soma|nisomee)\s+(?:out\s+)?(?:(?:me\s+)?(?:the\s+|my\s+)?(?:last|latest|recent|new|mpya|za mwisho)\s+)?(?:(\d+|one|two|three|five|ten)\s+)?(?:group\s+)?(?:messages?|ujumbe|texts?)(?:\s+(?:here|in this group|kwenye kikundi hiki))?$/i.exec(s))) return { type: 'read', count: ({ one: 1, two: 2, three: 3, five: 5, ten: 10 })[String(m[1] || '').toLowerCase()] || Number(m[1]) || 5 };
    if ((m = /^(?:search|find|look for|tafuta)\s+(?:for\s+)?(.+?)\s+(?:in|within|kwenye|ndani ya)\s+(?:this\s+|the\s+)?(?:group|chat|kikundi)(?:\s+.*)?$/i.exec(s))) return { type: 'search', query: clean(m[1]) };
    if ((m = /^(?:search|find|tafuta)\s+(?:this\s+group\s+)?(?:for\s+)?(?:messages?\s+(?:about|with|containing)\s+)?(.+)$/i.exec(s)) && /\b(this group|in here|messages? (?:about|with|containing))\b/i.test(s)) return { type: 'search', query: clean(m[1].replace(/\b(in here|in this group)\b/i, '')) };
    if (/^(?:show|open|list|who(?:'s| is| are) in|nionyeshe|orodhesha)\s+(?:the\s+)?(?:group\s+)?members?(?:\s+list)?$/.test(n) || /^(?:who is in (?:this )?group|wanachama)$/.test(n)) return { type: 'members' };
    if (/^(?:who all is in (?:here|this group)|who is here|show me (?:the )?members|list everyone|nionyeshe wanachama wa kikundi)$/.test(n)) return { type: 'members' };
    if (/^(?:how many members|wanachama wangapi|idadi ya wanachama)$/.test(n)) return { type: 'member-count' };
    if (/\b(how many|number of|do i have|am i in|idadi ya|nina|ngapi|vingapi|wangapi)\b/.test(n) && /\b(groups?|vikundi|kikundi)\b/.test(n) && !/\b(create|make|open|join|leave|send|tell|message)\b/.test(n)) return { type: 'group-count' };
    if ((m = /^(?:send|post|write|tuma|andika)\s+(?:a\s+)?(?:message\s+|ujumbe\s+)?(?:to\s+|kwa\s+)?(?:the\s+)?(?:group|kikundi)\s+(.+?)\s+(?:saying|that|kwamba|:)\s*(.+)$/i.exec(s))) return { type: 'send', name: strip(m[1]), text: clean(m[2]) };
    if ((m = /^(?:tell|message|send|mwambie|tuma ujumbe kwa)\s+(?:the\s+)?(.+?)\s+(?:group|kikundi)\s+(?:saying\s+|that\s+|kwamba\s+)?(.+)$/i.exec(s))) return { type: 'send', name: strip(m[1]), text: clean(m[2]) };
    if ((m = /^(?:tell|message|send|post|mwambie)\s+(?:to\s+)?(?:the\s+)?(?:group|everyone|everybody|wote|kikundi)\s+(?:saying\s+|that\s+|kwamba\s+)?(.+)$/i.exec(s))) return { type: 'send', name: '', text: clean(m[1]) };
    if (/^(?:send|post|write|tuma|andika)\s+(?:a\s+)?(?:message|ujumbe)(?:\s+to\s+(?:the\s+)?group)?$/.test(n)) return { type: 'send', name: '', text: '' };
    // "leave the group" really leaves (after a spoken yes AND the app's own confirmation). Closing the open group is only "close" / "exit" / "funga".
    if ((m = /^(?:leave|ondoka(?:\s+kwenye)?|toka\s+kwenye)\s+(?:the\s+|this\s+)?(?:(.+?)\s+)?(?:group|kikundi)$/i.exec(s))) return { type: 'leave', name: /^(?:this|the)$/i.test(clean(m[1])) ? '' : strip(m[1]) };
    if ((m = /^(?:ondoka|toka)\s+(?:kwenye|katika)\s+(?:kikundi|kundi)(?:\s+(.+))?$/i.exec(s))) return { type: 'leave', name: /^(?:hiki|hiki hapa|hicho)$/i.test(clean(m[1])) ? '' : strip(m[1]) };   // "ondoka kwenye kikundi hiki" / "toka kwenye kikundi Familia"
    if ((m = /^(?:ongeza)\s+(.+?)\s+(?:kwenye|katika)\s+(?:kikundi|kundi)(?:\s+(.+))?$/i.exec(s))) return { type: 'add-member', name: strip(m[1]), group: /^(?:hiki|hiki hapa|hicho)$/i.test(clean(m[2])) ? '' : strip(m[2]) };
    if ((m = /^(?:i want out of|get me out of|take me out of|let me out of|nataka kutoka kwenye)\s+(?:this\s+|the\s+)?(?:(.+?)\s+)?(?:group|kikundi)$/i.exec(s))) return { type: 'leave', name: /^(?:this|the)$/i.test(clean(m[1])) ? '' : strip(m[1]) };
    if (/^(?:close|exit|funga)\s+(?:this\s+)?(?:group|chat|kikundi)$/.test(n)) return { type: 'close' };
    if ((m = /^(?:add|ongeza)\s+(.+?)\s+(?:to|in|into|kwenye|kwa)\s+(?:this\s+|the\s+)?(?:(.+?)\s+)?(?:group|kikundi)$/i.exec(s)) && !/\bas a friend\b/i.test(s)) return { type: 'add-member', name: strip(m[1]), group: /^(?:this|the)$/i.test(clean(m[2])) ? '' : strip(m[2]) };
    if (/^(?:(?:show|open|fungua|nionyeshe)\s+)?(?:the\s+)?(?:group|kikundi)\s+(?:info|information|details|maelezo)$/.test(n) || /^(?:maelezo ya kikundi|group info)$/.test(n)) return { type: 'panel', panel: 'info' };
    if (/^(?:(?:show|open|fungua|nionyeshe)\s+)?(?:the\s+)?pinned(?:\s+messages?)?(?:\s+(?:in|of)\s+(?:this\s+)?group)?$/.test(n) || /^(?:show|open|fungua|nionyeshe)\s+(?:the\s+)?ujumbe uliobandikwa$/.test(n)) return { type: 'panel', panel: 'pinned' };
    if (/^(?:show|open|fungua|nionyeshe)\s+(?:the\s+)?(?:group\s+)?(?:media|files|files and media|photos and files|faili|picha na faili)(?:\s+(?:in|of)\s+(?:this\s+)?group)?$/.test(n)) return { type: 'panel', panel: 'media' };
    if (/^(?:(?:show|open|fungua|nionyeshe)\s+)?(?:the\s+)?(?:group\s+)?settings(?:\s+(?:of|for)\s+(?:this\s+)?group)?$/.test(n) && /\bgroup\b/.test(n) || /^(?:group settings|mipangilio ya kikundi|fungua mipangilio ya kikundi)$/.test(n)) return { type: 'panel', panel: 'settings' };
    if (/^(?:(?:show|open|fungua|nionyeshe|edit|change|badilisha)\s+)?(?:the\s+)?group\s+(?:purpose|description|about)$/.test(n) || /^(?:madhumuni ya kikundi|fungua madhumuni ya kikundi|badilisha madhumuni ya kikundi)$/.test(n)) return { type: 'panel', panel: 'purpose' };
    if (/^(?:delete|remove|futa)\s+(?:this\s+|the\s+)?(?:whole\s+)?(?:group|kikundi)(?:\s+(?:hiki|hicho))?(?:\s+(?:permanently|forever|kabisa))?$/.test(n)) return { type: 'delete-refuse' };
    if (/^(?:refresh|reload|update|sasisha)(?:\s+(?:groups|the list))?$/.test(n)) return { type: 'refresh' };

    n = n.replace(/\s+(?:of|in|for|on)\s+(?:this|the)\s+group$|\s+here$|\s+kwenye kikundi hiki$/, '');   // "who is the owner of this group" = "who is the owner"
    // Expanded local Group question grammar. Read-only questions use the currently
    // loaded, authorized group state; feature panels reuse the existing Group UI.
    if (/^(?:give me|show me|let me see)\s+(?:the\s+)?(?:list of\s+)?(?:my\s+)?(?:groups|vikundi)$/.test(n) || /^(?:show|list|open|nionyeshe|orodhesha)\s+(?:me\s+)?(?:all\s+)?(?:my\s+)?(?:groups|vikundi)(?:\s+(?:i am in|i manage|i administer|vyangu))?$/.test(n) || /^(?:which groups have i joined|which groups do i manage|vikundi vyangu)$/.test(n)) return { type: 'group-list' };
    if (/^(?:show|list|nionyeshe)\s+(?:my\s+)?(?:managed|administered) groups$/.test(n) || /^(?:(?:the\s+)?groups i (?:manage|administer|admin|run|own)|my managed groups|managed groups)$/.test(n) || /^(?:which groups do i manage|which groups am i an admin of|vikundi ninavyosimamia)$/.test(n)) return { type: 'managed-list' };
    if (/^(?:which is my biggest group|what is my largest group|kikundi changu kikubwa|my (?:biggest|largest) group|(?:biggest|largest) group i have|which group has the most members|kikundi kipi (?:kina wanachama wengi|ni kikubwa))$/.test(n)) return { type: 'group-rank', rank: 'largest' };
    if (/^(?:which is my smallest group|what is my smallest group|kikundi changu kidogo|my smallest group|smallest group i have|which group has the (?:fewest|least) members|kikundi kipi (?:kina wanachama wachache|ni kidogo))$/.test(n)) return { type: 'group-rank', rank: 'smallest' };
    if (/^(?:(?:show|find|discover|browse|tafuta|nionyeshe)\s+(?:me\s+)?)?(?:public groups|groups nearby|nearby groups|groups near me|groups around me|friends groups|groups my friends joined|available groups|new groups|vikundi vya umma|vikundi vilivyo karibu nami|vikundi vya marafiki zangu)$/.test(n) || /^(?:are there any groups around me|which groups are available|discover new groups)$/.test(n)) return { type: 'discover' };
    if (/^(?:who is|who's|who s)\s+(?:the\s+)?(?:group\s+)?owner$/.test(n) || /^(?:who (?:created|made|started|founded) (?:this|the) group|who is the admin owner|nani aliyeunda kikundi(?: hiki)?)$/.test(n) || /^(?:who owns this group|nani ndiye mmiliki wa kikundi)$/.test(n)) return { type: 'owner' };
    if (/^(?:who are|show|list)\s+(?:the\s+)?(?:group\s+)?admins?(?:istrators?)?$/.test(n) || /^(?:which (?:members|people) are admins|nani ni wasimamizi|nani ni admin)$/.test(n) || /^(?:who is (?:an? )?admin(?: here| in this group)?|who are (?:the )?admins here|show group administrators|list group administrators)$/.test(n) || /^(?:nani ni admin wa kikundi|nionyeshe wasimamizi)$/.test(n)) return { type: 'admins' };
    if ((m = /^(?:is|does)\s+(.+?)\s+(?:a member|in this group|a member of this group|belong to this group|in the group|part of this group|a member of the group)\??$/i.exec(s)) || (m = /^je,?\s*(.+?)\s+(?:yuko|upo)\s+(?:kwenye|katika)\s+(?:kikundi hiki|kikundi)\??$/i.exec(s))) return { type: 'member-find', name: strip(m[1]) };
    if (/^(?:who sent the last message|who sent the last group message|nani ametuma ujumbe wa mwisho|who (?:wrote|posted|spoke|messaged|texted|sent) (?:the )?last(?: in (?:this |the )?group)?|nani aliandika mwisho)$/.test(n)) return { type: 'last-sender' };
    if (/^(?:what are the latest messages|show the latest messages|show new group messages|nionyeshe ujumbe mpya)$/.test(n)) return { type: 'read', count: 5 };
    if (/^(?:show|open)\s+(?:pending )?(?:group )?(?:join requests|requests to join|people requesting to join)$/.test(n) || /^(?:do i have any pending join requests|who wants to join my group|nionyeshe maombi ya kujiunga)$/.test(n)) return { type: 'join-requests' };
    if (/^(?:generate|create|make|copy|get|share)\s+(?:an?\s+|the\s+)?(?:group )?(?:invitation|invite) link$/.test(n) || /^(?:tengeneza link ya kuwaalika watu|nakili link ya kikundi)$/.test(n)) return { type: 'invite-link' };
    if (/^(?:any|are there any)\s+(?:active |running )?polls(?: running| active| going on)?$/.test(n) || /^(?:show|open|view)\s+(?:the\s+)?(?:active )?polls?$/.test(n) || /^(?:what polls are active|show me available polls|nionyeshe kura zinazoendelea)$/.test(n)) return { type: 'platform-tab', tab: 'polls' };
    if (/^what events (?:do we have|are there|are coming up|are planned)$/.test(n) || /^(?:(?:show|open|view)\s+)?(?:the\s+)?(?:upcoming |planned )?(?:group )?events?$/.test(n) || /^(?:show|open|view)\s+(?:upcoming )?(?:group )?events?$/.test(n) || /^(?:what events are planned|when is our next meeting|nionyeshe matukio yajayo|mkutano wetu ni lini)$/.test(n)) return { type: 'platform-tab', tab: 'events' };
    if (/^(?:create|start)\s+(?:a )?poll$/.test(n) || /^(?:create|start)\s+(?:a )?vote$/.test(n) || /^(?:unda kura|anzisha upigaji kura)$/.test(n)) return { type: 'platform-tab', tab: 'polls' };
    if (/^(?:create|schedule|add|plan)\s+(?:an? )?(?:group )?event$/.test(n) || /^(?:unda tukio la kikundi)$/.test(n)) return { type: 'platform-tab', tab: 'events' };
    if (/^(?:show|open)\s+(?:group )?(?:settings|privacy settings)$/.test(n) || /^(?:mipangilio ya kikundi)$/.test(n)) return { type: 'panel', panel: 'settings' };
    if (/^(?:are disappearing messages enabled|do messages disappear(?: in this group)?|is disappearing messages on|how long do messages (?:remain|stay|last)(?: in this group)?|what is the disappearing message setting)$/.test(n) || /^(?:ujumbe unakaa kwa muda gani)$/.test(n)) return { type: 'disappear-status' };
    if (/^(?:how do i send|can i send|how can i share)\s+(?:a )?(?:photo|picture|video|audio|document|file|pdf)(?: to the group| in the group)?\??$/.test(n) || /^(?:nawezaje kutuma picha kwenye kikundi|nawezaje kushiriki hati|naweza kutuma sauti kwenye kikundi)$/.test(n)) return { type: 'attachment-help' };
    if (/^(?:how do i react(?: to (?:a )?message)?|can i react(?: to (?:a )?message)?|show messages with reactions|nawezaje kuweka reaction kwenye ujumbe)$/.test(n)) return { type: 'reaction-help' };
    if (/^(?:mute|silence|nyamazisha)\s+(?:this )?(?:chat )?(?:group|kikundi)(?: notifications| arifa)?$/.test(n) || /^(?:mute|silence)\s+notifications(?: for this group)?$/.test(n)) return { type: 'mute-help', muted: true };
    if (/^(?:unmute|enable)\s+(?:this )?(?:group|notifications)$/.test(n) || /^(?:washa tena arifa za kikundi)$/.test(n)) return { type: 'mute-help', muted: false };
    if (/^(?:why can(?:'|\s)?t i send (?:a )?(?:group )?(?:message|messages)|why can(?:'|\s)?t i join this group|why is the group not loading|why can(?:'|\s)?t i see (?:new|group) messages|can i use groups offline|help me troubleshoot this group)$/.test(n) || /^(?:kwa nini kikundi hakifunguki|kwa nini sioni ujumbe mpya|naweza kutumia vikundi bila intaneti)$/.test(n)) return { type: 'troubleshoot' };
    if (/^(?:help with groups|what can i do with groups|how do groups work|what can you do in groups|what can you do in the group module|unaweza kunisaidia nini kwenye vikundi)$/.test(n)) return { type: 'capabilities' };
    // "open the work team": only taken when a group of that name exists (checked in run); otherwise left to the other modules.
    if ((m = /^(?:open|go to|switch to|take me to|fungua|nenda kwa)\s+(?:the\s+|my\s+)?([a-z0-9][a-z0-9 ]{1,40})$/i.exec(s)) && groups().some(function (x) { return x.name.toLowerCase() === clean(m[1]).toLowerCase(); })) return { type: 'open', name: clean(m[1]) };
    return null;
  }

  /* ───────── helpers ───────── */
  async function pick(matches, title) {
    if (matches.length === 1) return matches[0];
    var idx = await UI.choose({ title: title, options: matches.slice(0, 5).map(function (c) { return { label: c.name, sub: (c.g.participantCount || (c.g.participants && c.g.participants.length) || '') + ' ' + T('members', 'wanachama') }; }), voiceAnswer: ask(T('Say the number or the full name.', 'Sema namba au jina kamili.')) });
    return idx >= 0 ? matches[idx] : null;
  }
  async function findGroup(name) {
    var all = groups(), vs = I.nameVariants(name), hit = null;
    for (var i = 0; i < vs.length && !hit; i++) { var r = I.matchContacts(vs[i], all); if (r.matches.length) hit = r; }
    if (!hit) { await say('I could not find a group called "' + name + '".', 'Sikupata kikundi kiitwacho "' + name + '".'); return null; }
    return pick(hit.matches, T('Which group?', 'Kikundi kipi?'));
  }
  async function waitFor(fn, ms) { var end = Date.now() + (ms || 4000); while (Date.now() < end) { var v = fn(); if (v) return v; await new Promise(function (r) { setTimeout(r, 150); }); } return null; }
  function current() { var h = H(); return h && h.state().current; }

  async function platformState(groupId) {
    var base = String((root.__getApiBase && root.__getApiBase()) || root.API_BASE_URL || '').replace(/\/$/, '');
    var token = root.__kynToken || root.__accessToken || (root.AuthSessionManager && root.AuthSessionManager.getToken && root.AuthSessionManager.getToken()) || (root.localStorage && (root.localStorage.getItem('authToken') || root.localStorage.getItem('accessToken') || root.localStorage.getItem('token'))) || '';
    var response = await root.fetch(base + '/group-platform/' + encodeURIComponent(groupId) + '/state', { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(data.message || ('Request failed (' + response.status + ')'));
    return data.data || {};
  }
  function openPlatformTab(tab) {
    var b = doc.getElementById('groupPlatformBtn');
    if (b) b.click();
    var t = doc.querySelector('[data-gp-tab="' + tab + '"]');
    if (t) { t.click(); return true; }
    return false;
  }
  async function openByName(name) {
    var h = H(); var g = await findGroup(name); if (!g) return null;
    h.open(g.id); var ok = await waitFor(function () { var c = current(); return c && String(c.id) === String(g.id); }, 4000);
    if (!ok) { await say('I could not open ' + g.name + '.', 'Sikuweza kufungua ' + g.name + '.'); return null; }
    return g;
  }

  async function sendFlow(groupName, text) {
    var h = H(), g = null;
    if (groupName) { g = await openByName(groupName); if (!g) return true; }
    var c = current(); if (!c) { await say('Open a group first, or say the group name.', 'Fungua kikundi kwanza, au sema jina la kikundi.'); return true; }
    var gn = gname(c) || (g && g.name) || T('this group', 'kikundi hiki');
    for (var round = 0; round < 8; round++) {
      if (!text) {
        var r = await R.capture({ mode: 'dictation', title: T('Message to ', 'Ujumbe kwa ') + gn, prompt: T('What would you like to tell ' + gn + '?', 'Unataka kuwaambia ' + gn + ' nini?') });
        if (!r || r.cancelled || !r.transcript) { if (r && r.message && !r.cancelled) await say(r.message, r.message); return true; }
        text = clean(r.transcript);
      }
      var d = await UI.confirmMessage({ to: gn, text: text, voiceAnswer: ask(T('Say send, add, change it to, start again, or cancel.', 'Sema tuma, ongeza, badilisha iwe, anza upya, au ghairi.')) });
      if (d.action === 'cancel') { V.audit('groups.send', { module: 'groups', outcome: 'cancelled' }); await say('Cancelled. Nothing was sent.', 'Imeghairiwa. Hakuna kilichotumwa.'); return true; }
      if (d.action === 'redo') { text = ''; continue; }
      if (d.action === 'append') { var more = await R.capture({ mode: 'dictation', title: T('Add to the message', 'Ongeza kwenye ujumbe'), prompt: T('What should I add?', 'Niongeze nini?') }); text = clean(d.text + ' ' + (more && more.transcript || '')); continue; }
      var finalText = clean(d.text); if (!finalText) { await say('The message is empty. Nothing was sent.', 'Ujumbe ni mtupu. Hakuna kilichotumwa.'); return true; }
      var key = c.id + '|' + finalText; if (lastSent && lastSent.key === key && Date.now() - lastSent.t < 8000) { await say('That exact message was just sent.', 'Ujumbe huo huo umetumwa sasa hivi.'); return true; }
      lastSent = { key: key, t: Date.now() };
      try { await h.send(finalText, 'text', null); V.audit('groups.send', { module: 'groups', outcome: 'executed', chars: finalText.length }); await say('Message sent to ' + gn + '.', 'Ujumbe umetumwa kwa ' + gn + '.'); }
      catch (e) { lastSent = null; V.audit('groups.send', { module: 'groups', outcome: 'error', chars: finalText.length }); var box = doc.getElementById('input'); if (box && !box.value) box.value = finalText; await say('The message was NOT sent: ' + ((e && e.message) || 'unknown error') + '. Your text is kept in the message box.', 'Ujumbe HAUKUTUMWA: ' + ((e && e.message) || 'hitilafu') + '. Maneno yako yamehifadhiwa kwenye kisanduku.'); }
      return true;
    }
    return true;
  }

  async function confirmYes(title, yes) { var i = await UI.choose({ title: title, options: [{ label: yes }], voiceAnswer: ask(T('Say yes to confirm, or cancel.', 'Sema ndiyo kuthibitisha, au ghairi.')) }); return i === 0; }
  // The group's own menu lives in the app header (chat.html), the same buttons a person taps. Clicking them keeps one source of truth.
  function hga(action) { try { var b = root.parent && root.parent.document.querySelector('#hdrGroupMenu [data-hga="' + action + '"]'); if (b) { b.click(); return true; } } catch (_) {} return false; }

  // "add Denis to this group": opens Add members, ticks the friend, asks for a yes, taps the screen's own "Add selected", then CHECKS the member count.
  async function addMemberFlow(p) {
    var h = H();
    if (p.group) { var g0 = await openByName(p.group); if (!g0) return true; }
    var c = current(); if (!c) { await say('Open a group first, or say its name.', 'Fungua kikundi kwanza, au sema jina lake.'); return true; }
    var gn = gname(c) || T('this group', 'kikundi hiki');
    if (!p.name) { await say('Say who to add, for example: add Denis to this group.', 'Taja unayemwongeza, mfano: ongeza Denis kwenye kikundi hiki.'); return true; }
    if (!hga('info')) { await say('I could not open the group info.', 'Sikuweza kufungua maelezo ya kikundi.'); return true; }
    var addRow = await waitFor(function () { return doc.getElementById('infoAdd'); }, 3500);
    if (!addRow) { await say('You cannot add members to ' + gn + '. Only admins can, unless the group lets everyone invite.', 'Huwezi kuongeza wanachama kwenye ' + gn + '. Ni wasimamizi tu, isipokuwa kikundi kikiruhusu wote.'); return true; }
    var box = doc.getElementById('addMembersBox'); if (!box || box.classList.contains('hidden')) addRow.click();
    var rows = await waitFor(function () { var l = doc.querySelectorAll('#addList .member'); return l.length ? Array.prototype.slice.call(l) : null; }, 7000);
    if (!rows) { var bt = clean(box && box.textContent); await say(/already in this group/i.test(bt) ? 'All your friends are already in ' + gn + '.' : 'I could not load your friends list.', /already in this group/i.test(bt) ? 'Marafiki zako wote tayari wako kwenye ' + gn + '.' : 'Sikuweza kupakia orodha ya marafiki.'); return true; }
    var list = rows.map(function (r, i) { var b = r.querySelector('.who b'); return { id: i, name: clean(b && b.textContent), row: r }; }).filter(function (x) { return x.name; });
    var vs = I.nameVariants(p.name), hit = null; for (var i = 0; i < vs.length && !hit; i++) { var r = I.matchContacts(vs[i], list); if (r.matches.length) hit = r; }
    if (!hit) { await say('I could not find "' + p.name + '" among your friends who are not in ' + gn + '. You can only add friends.', 'Sikumpata "' + p.name + '" kwenye marafiki zako ambao hawako kwenye ' + gn + '. Unaweza kuongeza marafiki tu.'); return true; }
    var who = hit.matches[0];
    if (hit.matches.length > 1) { var idx = await UI.choose({ title: T('Which ' + p.name + '?', p.name + ' yupi?'), options: hit.matches.slice(0, 5).map(function (x) { return { label: x.name }; }), voiceAnswer: ask(T('Say the number or the full name.', 'Sema namba au jina kamili.')) }); if (idx < 0) return true; who = hit.matches[idx]; }
    if (!(await confirmYes(T('Add ' + who.name + ' to ' + gn + '?', 'Mwongeze ' + who.name + ' kwenye ' + gn + '?'), T('Yes, add', 'Ndiyo, ongeza')))) { await say('Cancelled. Nobody was added.', 'Imeghairiwa. Hakuna aliyeongezwa.'); return true; }
    var cb = who.row.querySelector('input[type="checkbox"]'), btn = doc.getElementById('addConfirm'); if (!cb || !btn) { await say('The add button is not available.', 'Kitufe cha kuongeza hakipo.'); return true; }
    var before = ((current() || {}).participants || []).length; cb.checked = true; btn.click();
    var added = await waitFor(function () { var cc = current(); return cc && (cc.participants || []).length > before; }, 6000);
    V.audit('groups.add_member', { module: 'groups', outcome: added ? 'executed' : 'unconfirmed' });
    if (added) await say(who.name + ' was added to ' + gn + '.', who.name + ' ameongezwa kwenye ' + gn + '.');
    else await say('I could not confirm that ' + who.name + ' was added. Please check the member list.', 'Sikuweza kuthibitisha kwamba ' + who.name + ' ameongezwa. Tafadhali angalia orodha ya wanachama.');
    return true;
  }

  // "leave the Family group": a spoken yes first, then the app's own Leave button (which shows its own prompt). Success is only claimed when the group really went.
  async function leaveFlow(p) {
    var h = H();
    if (p.name) { var g0 = await openByName(p.name); if (!g0) return true; }
    var c = current(); if (!c) { await say('Open a group first, or say its name.', 'Fungua kikundi kwanza, au sema jina lake.'); return true; }
    var gn = gname(c) || T('this group', 'kikundi hiki'), id = c.id;
    if (!(await confirmYes(T('Leave ' + gn + '? You will stop getting its messages.', 'Ondoka kwenye ' + gn + '? Hutapokea tena ujumbe wake.'), T('Yes, leave', 'Ndiyo, ondoka')))) { await say('Cancelled. You are still in ' + gn + '.', 'Imeghairiwa. Bado uko kwenye ' + gn + '.'); return true; }
    if (!hga('leave')) { await say('I could not start leaving the group.', 'Sikuweza kuanza kuondoka kwenye kikundi.'); return true; }
    await say('Please confirm on the screen to finish leaving.', 'Tafadhali thibitisha kwenye skrini ili kumaliza kuondoka.');
    var gone = await waitFor(function () { var cur = current(); return !cur || String(cur.id) !== String(id); }, 25000);
    if (gone) { try { await h.loadGroups(); } catch (_) {} }
    var still = groups().some(function (x) { return String(x.id) === String(id); });
    V.audit('groups.leave', { module: 'groups', outcome: gone && !still ? 'executed' : 'unconfirmed' });
    if (gone && !still) await say('You left ' + gn + '.', 'Umeondoka kwenye ' + gn + '.');
    else await say('I did not see the group leave, so nothing changed. If you tapped cancel, that is fine.', 'Sikuona kikundi kikiondoka, kwa hiyo hakuna kilichobadilika.');
    return true;
  }

  async function needGroup(p) { if (p.group) { var g0 = await openByName(p.group); if (!g0) return null; } var c = current(); if (!c) { await say('Open a group first, or say its name.', 'Fungua kikundi kwanza, au sema jina lake.'); return null; } return c; }
  function failMsg(e) { return ((e && e.message) || 'unknown error'); }

  async function renameFlow(p) {
    var h = H(), c = current(); if (!c) { await say('Open a group first, then say rename the group to a new name.', 'Fungua kikundi kwanza, kisha sema badilisha jina la kikundi kuwa jina jipya.'); return true; }
    if (!h.isOwner(c)) { await say('Only the person who created the group can rename it.', 'Ni aliyeunda kikundi tu anayeweza kubadilisha jina lake.'); return true; }
    var nn = p.name; if (!nn) { var r = await R.capture({ mode: 'dictation', title: T('New group name', 'Jina jipya la kikundi'), prompt: T('What should the group be called?', 'Kikundi kiitwe nini?') }); if (!r || r.cancelled || !r.transcript) return true; nn = clean(r.transcript).replace(/[.!?]+$/, ''); }
    if (nn.length > 100) { await say('That name is too long. Please use a shorter one.', 'Jina hilo ni refu mno. Tafadhali tumia fupi zaidi.'); return true; }
    var old = gname(c);
    if (!(await confirmYes(T('Rename “' + old + '” to “' + nn + '”? Everyone in the group will see the new name.', 'Badilisha “' + old + '” kuwa “' + nn + '”? Wote kwenye kikundi wataona jina jipya.'), T('Yes, rename', 'Ndiyo, badilisha')))) { await say('Cancelled. The name was not changed.', 'Imeghairiwa. Jina halikubadilishwa.'); return true; }
    try { await h.rename(nn); try { await h.loadGroups(); } catch (_) {} V.audit('groups.rename', { module: 'groups', outcome: 'executed' }); await say('The group is now called ' + nn + '.', 'Kikundi sasa kinaitwa ' + nn + '.'); }
    catch (e) { V.audit('groups.rename', { module: 'groups', outcome: 'error' }); await say('The name was NOT changed: ' + failMsg(e) + '.', 'Jina HALIKUBADILISHWA: ' + failMsg(e) + '.'); }
    return true;
  }

  async function roleFlow(p) {
    var h = H(), c = await needGroup(p); if (!c) return true;
    try { await h.refreshMembers(); c = current() || c; } catch (_) {}   // roles change during the session (make admin, then demote)
    if (!h.isManager(c)) { await say('Only group admins can change who is an admin.', 'Ni wasimamizi wa kikundi tu wanaoweza kubadilisha wasimamizi.'); return true; }
    var making = p.role === 'admin', gn = gname(c);
    var who = await pickMember(h, c, p.name, function (x) { return !x.isMe && !x.isOwner && (making ? !x.isAdmin : x.isAdmin); });
    if (who === false) return true;
    if (!who) { var any = await pickMember(h, c, p.name); await say(any ? (any.isOwner ? 'The group owner cannot be changed.' : any.isMe ? 'You cannot change your own role.' : any.name + (making ? ' is already an admin.' : ' is not an admin.')) : 'I could not find "' + p.name + '" in ' + gn + '.', any ? (any.isOwner ? 'Mmiliki wa kikundi hawezi kubadilishwa.' : any.isMe ? 'Huwezi kubadilisha cheo chako.' : any.name + (making ? ' tayari ni msimamizi.' : ' si msimamizi.')) : 'Sikumpata "' + p.name + '" kwenye ' + gn + '.'); return true; }
    if (!(await confirmYes(making ? T('Make ' + who.name + ' an admin of ' + gn + '? Admins can add and remove members.', 'Mfanye ' + who.name + ' msimamizi wa ' + gn + '? Wasimamizi wanaweza kuongeza na kuondoa wanachama.') : T('Dismiss ' + who.name + ' as admin of ' + gn + '?', 'Mwondoe ' + who.name + ' usimamizi wa ' + gn + '?'), making ? T('Yes, make admin', 'Ndiyo, mfanye msimamizi') : T('Yes, dismiss', 'Ndiyo, mwondoe')))) { await say('Cancelled. Nothing was changed.', 'Imeghairiwa. Hakuna kilichobadilishwa.'); return true; }
    try { await h.setRole(who.id, making ? 'admin' : 'member'); await h.refreshMembers(); V.audit('groups.role', { module: 'groups', outcome: 'executed', role: p.role }); await say(making ? who.name + ' is now an admin of ' + gn + '.' : who.name + ' is no longer an admin of ' + gn + '.', making ? who.name + ' sasa ni msimamizi wa ' + gn + '.' : who.name + ' si msimamizi tena wa ' + gn + '.'); }
    catch (e) { V.audit('groups.role', { module: 'groups', outcome: 'error' }); await say('That did not work: ' + failMsg(e) + '. Nothing was changed.', 'Haikufanikiwa: ' + failMsg(e) + '. Hakuna kilichobadilishwa.'); }
    return true;
  }

  async function removeMemberFlow(p) {
    var h = H(), c = await needGroup(p); if (!c) return true;
    try { await h.refreshMembers(); c = current() || c; } catch (_) {}
    if (!h.isManager(c)) { await say('Only group admins can remove members. To leave yourself, say leave the group.', 'Ni wasimamizi wa kikundi tu wanaoweza kuondoa wanachama. Kuondoka mwenyewe, sema ondoka kwenye kikundi.'); return true; }
    var gn = gname(c), who = await pickMember(h, c, p.name, function (x) { return !x.isMe && !x.isOwner; });
    if (who === false) return true;
    if (!who) { var any = await pickMember(h, c, p.name); await say(any ? (any.isOwner ? 'The group owner cannot be removed.' : 'To remove yourself, say leave the group.') : 'I could not find "' + p.name + '" in ' + gn + '.', any ? (any.isOwner ? 'Mmiliki wa kikundi hawezi kuondolewa.' : 'Kujiondoa mwenyewe, sema ondoka kwenye kikundi.') : 'Sikumpata "' + p.name + '" kwenye ' + gn + '.'); return true; }
    if (!(await confirmYes(T('Remove ' + who.name + ' from ' + gn + '? They will stop getting its messages.', 'Mwondoe ' + who.name + ' kwenye ' + gn + '? Hatapokea tena ujumbe wake.'), T('Yes, remove', 'Ndiyo, mwondoe')))) { await say('Cancelled. Nobody was removed.', 'Imeghairiwa. Hakuna aliyeondolewa.'); return true; }
    var before = (c.participants || []).length;
    try { await h.removeMember(who.id); await h.refreshMembers(); var cc = current(), now = cc ? (cc.participants || []).length : before; var gone = !cc || !(cc.participants || []).some(function (x) { return h.memberId(x) === who.id; });
      V.audit('groups.remove_member', { module: 'groups', outcome: gone ? 'executed' : 'unconfirmed' });
      if (gone) await say(who.name + ' was removed from ' + gn + '.', who.name + ' ameondolewa kwenye ' + gn + '.'); else await say('I could not confirm that ' + who.name + ' was removed. Please check the member list.', 'Sikuweza kuthibitisha kwamba ' + who.name + ' ameondolewa. Tafadhali angalia orodha ya wanachama.'); }
    catch (e) { V.audit('groups.remove_member', { module: 'groups', outcome: 'error' }); await say('That did not work: ' + failMsg(e) + '. Nobody was removed.', 'Haikufanikiwa: ' + failMsg(e) + '. Hakuna aliyeondolewa.'); }
    return true;
  }

  // "create a group Family with Denis and Mary": opens the Create screen, ticks the friends it can match (never guesses between two), asks a yes, then taps the screen's own Create button.
  async function createWithMembers(p) {
    var b = doc.getElementById('createGroupBtn'); if (!b) return false; b.click();
    var nm = await waitFor(function () { return doc.getElementById('gname'); }, 2500); if (!nm) { await say('I could not open the Create screen.', 'Sikuweza kufungua skrini ya kuunda.'); return true; }
    var rows = await waitFor(function () { var l = doc.querySelectorAll('#friends .fr-row'); return l.length ? Array.prototype.slice.call(l) : null; }, 7000);
    if (!rows) { await say('I could not load your friends list, so I opened the Create screen for you to finish.', 'Sikuweza kupakia marafiki, kwa hiyo nimefungua skrini ya kuunda ili umalize.'); return true; }
    nm.value = p.name; nm.dispatchEvent(new Event('input', { bubbles: true }));
    var list = rows.map(function (r, i) { return { id: i, name: clean(r.dataset.name), row: r }; }), chosen = [], missing = [];
    for (var k = 0; k < p.members.length; k++) {
      var vs = I.nameVariants(p.members[k]), hit = null; for (var i = 0; i < vs.length && !hit; i++) { var r0 = I.matchContacts(vs[i], list); if (r0.matches.length) hit = r0; }
      if (!hit) { missing.push(p.members[k]); continue; }
      var one = hit.matches[0];
      if (hit.matches.length > 1) { var ix = await UI.choose({ title: T('Which ' + p.members[k] + '?', p.members[k] + ' yupi?'), options: hit.matches.slice(0, 5).map(function (x) { return { label: x.name }; }), voiceAnswer: ask(T('Say the number or the full name.', 'Sema namba au jina kamili.')) }); if (ix < 0) { missing.push(p.members[k]); continue; } one = hit.matches[ix]; }
      if (chosen.indexOf(one) < 0) chosen.push(one);
    }
    if (!chosen.length) { await say('I could not match any of those names to your friends, so I opened the Create screen for you to pick the members. You can only add friends.', 'Sikuweza kulinganisha majina hayo na marafiki zako, kwa hiyo nimefungua skrini ya kuunda ili uchague wanachama. Unaweza kuongeza marafiki tu.'); return true; }
    chosen.forEach(function (x) { var cb = x.row.querySelector('input[type="checkbox"]'); if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); } });
    var names = chosen.map(function (x) { return x.name; }).join(', ');
    if (!(await confirmYes(T('Create the group “' + p.name + '” with ' + names + '?' + (missing.length ? ' (Not found: ' + missing.join(', ') + ')' : ''), 'Unda kikundi “' + p.name + '” na ' + names + '?' + (missing.length ? ' (Hawakupatikana: ' + missing.join(', ') + ')' : '')), T('Yes, create', 'Ndiyo, unda')))) { await say('Cancelled. The Create screen is still open if you want to change something.', 'Imeghairiwa. Skrini ya kuunda bado iko wazi ukitaka kubadilisha kitu.'); return true; }
    var h = H(), before = h.state().groups.length, sb = doc.getElementById('createSubmit'); if (!sb) { await say('The Create button is not available.', 'Kitufe cha kuunda hakipo.'); return true; }
    sb.click();
    var made = await waitFor(function () { var cur = current(); return cur && gname(cur) === p.name ? cur : (h.state().groups.length > before ? true : null); }, 9000);
    V.audit('groups.create', { module: 'groups', outcome: made ? 'executed' : 'unconfirmed', members: chosen.length });
    if (made) await say('Created ' + p.name + ' with ' + chosen.length + (chosen.length === 1 ? ' member.' : ' members.') + (missing.length ? ' I could not find ' + missing.join(', ') + '.' : ''), 'Nimeunda ' + p.name + ' na wanachama ' + chosen.length + '.' + (missing.length ? ' Sikuwapata ' + missing.join(', ') + '.' : ''));
    else await say('I could not confirm the group was created. Please check your groups list.', 'Sikuweza kuthibitisha kwamba kikundi kimeundwa. Tafadhali angalia orodha ya vikundi.');
    return true;
  }

  async function run(p, lang) {
    var h = H(); if (!h) return false;
    if (p.type === 'refresh') { await h.loadGroups(); await say('Groups updated.', 'Vikundi vimesasishwa.'); return true; }

    if (p.type === 'group-list' || p.type === 'managed-list') {
      var allGroups = groups();
      if (p.type === 'managed-list') allGroups = allGroups.filter(function (x) { try { return h.isManager(x.g); } catch (_) { return false; } });
      if (!allGroups.length) { await say(p.type === 'managed-list' ? 'You do not currently manage any groups.' : 'I could not find any groups in your loaded group list.', p.type === 'managed-list' ? 'Kwa sasa husimamii kikundi chochote.' : 'Sikupata vikundi kwenye orodha iliyopakiwa.'); return true; }
      await say((p.type === 'managed-list' ? 'You manage ' : 'You are in ') + allGroups.length + (allGroups.length === 1 ? ' group: ' : ' groups: ') + allGroups.map(function (x) { return x.name; }).join(', ') + '.', (p.type === 'managed-list' ? 'Unasimamia vikundi ' : 'Uko kwenye vikundi ') + allGroups.length + ': ' + allGroups.map(function (x) { return x.name; }).join(', ') + '.');
      return true;
    }
    if (p.type === 'group-rank') {
      var ranked = groups().map(function (x) { return { name:x.name, count:Number(x.g.participantCount != null ? x.g.participantCount : (x.g.participants || []).length) }; }).filter(function (x) { return Number.isFinite(x.count); });
      if (!ranked.length) { await say('I do not have member counts for your groups yet.', 'Sina idadi ya wanachama wa vikundi vyako kwa sasa.'); return true; }
      ranked.sort(function (a,b) { return p.rank === 'largest' ? b.count-a.count : a.count-b.count; });
      await say(ranked[0].name + ' is your ' + p.rank + ' group with ' + ranked[0].count + ' members.', ranked[0].name + ' ndicho kikundi chako ' + (p.rank === 'largest' ? 'kikubwa' : 'kidogo') + ' chenye wanachama ' + ranked[0].count + '.'); return true;
    }
    if (p.type === 'discover') {
      if (typeof root.openGroupDiscover === 'function') { root.openGroupDiscover(); await say('Opening group discovery. You can search Nearby, Friends’ groups and Public groups.', 'Nafungua kutafuta vikundi. Unaweza kutafuta vilivyo karibu, vya marafiki na vya umma.'); return true; }
      await say('Group discovery is not available on this screen.', 'Kutafuta vikundi hakupatikani kwenye skrini hii.'); return true;
    }
    if (p.type === 'capabilities') {
      await say('I can list and open your groups, show member and admin information, read and search messages, help create groups, add members, manage admins, open invitations and join requests, and open polls, events, privacy and media controls. Changes and messages require confirmation.', 'Naweza kuonyesha na kufungua vikundi, wanachama na wasimamizi, kusoma na kutafuta ujumbe, kusaidia kuunda vikundi, kuongeza wanachama, kusimamia wasimamizi, kufungua mialiko, maombi, kura, matukio, faragha na faili. Mabadiliko na ujumbe huhitaji uthibitisho.'); return true;
    }
    if (p.type === 'group-count') {
      var gl = groups(), gc = gl.length; if (!gc) { await say('You are not in any groups yet.', 'Bado hujajiunga na kikundi chochote.'); return true; }
      var gn = gl.slice(0, 5).map(function (x) { return x.name; }).join(', ');
      await say('You are in ' + gc + (gc === 1 ? ' group' : ' groups') + ': ' + gn + (gc > 5 ? ', and ' + (gc - 5) + ' more' : '') + '.', 'Uko kwenye vikundi ' + gc + ': ' + gn + (gc > 5 ? ', na vingine ' + (gc - 5) : '') + '.'); return true;
    }
    if (p.type === 'create' && p.members && p.members.length) return createWithMembers(p);
    if (p.type === 'rename') return renameFlow(p);
    if (p.type === 'role') return roleFlow(p);
    if (p.type === 'remove-member') return removeMemberFlow(p);
    if (p.type === 'create') {
      var b = doc.getElementById('createGroupBtn'); if (!b) return false; b.click();
      var nm = await waitFor(function () { return doc.getElementById('gname'); }, 2000); if (nm && p.name) { nm.value = p.name; nm.dispatchEvent(new Event('input', { bubbles: true })); }
      V.audit('groups.create', { module: 'groups', outcome: 'opened', lang: lang });
      await say(p.name ? 'Creating "' + p.name + '". Choose the members, then tap Create.' : 'Name the group and choose the members, then tap Create.', p.name ? 'Kuunda "' + p.name + '". Chagua wanachama, kisha bonyeza Unda.' : 'Taja kikundi na uchague wanachama, kisha bonyeza Unda.'); return true;
    }
    if (p.type === 'open') { if (!p.name) return false; var g = await openByName(p.name); if (g) { V.audit('groups.open', { module: 'groups', outcome: 'executed', lang: lang }); await say('Opened ' + g.name + '.', 'Imefungua ' + g.name + '.'); } return true; }
    if (p.type === 'close') { if (!current()) { await say('No group is open.', 'Hakuna kikundi kilichofunguliwa.'); return true; } h.close(); await say('Closed.', 'Imefungwa.'); return true; }
    if (p.type === 'send') return sendFlow(p.name, p.text);
    if (p.type === 'add-member') return addMemberFlow(p);
    if (p.type === 'leave') return leaveFlow(p);
    var c = current();
    if (!c) { await say('Open a group first. Say "open group" and its name.', 'Fungua kikundi kwanza. Sema "fungua kikundi" na jina lake.'); return true; }

    if (p.type === 'owner') {
      var oid = h.ownerId(c), own = memberList(h,c).find(function (x) { return String(x.id) === String(oid); });
      await say(own ? 'The owner of ' + gname(c) + ' is ' + own.name + '.' : 'I cannot identify the owner from the loaded member information.', own ? 'Mmiliki wa ' + gname(c) + ' ni ' + own.name + '.' : 'Siwezi kutambua mmiliki kutokana na taarifa zilizopakiwa.'); return true;
    }
    if (p.type === 'admins') {
      var admins = memberList(h,c).filter(function (x) { return x.isAdmin; });
      await say(admins.length ? 'Group admins: ' + admins.map(function (x) { return x.name; }).join(', ') + '.' : 'No group admins are visible in the loaded member list.', admins.length ? 'Wasimamizi wa kikundi: ' + admins.map(function (x) { return x.name; }).join(', ') + '.' : 'Hakuna msimamizi anayeonekana kwenye orodha iliyopakiwa.'); return true;
    }
    if (p.type === 'member-find') {
      var foundMember = await pickMember(h,c,p.name);
      if (foundMember === false) return true;
      await say(foundMember ? foundMember.name + ' is a member of ' + gname(c) + '.' : 'I could not find ' + p.name + ' in the currently loaded members.', foundMember ? foundMember.name + ' ni mwanachama wa ' + gname(c) + '.' : 'Sikumpata ' + p.name + ' kwenye wanachama waliopakiwa.'); return true;
    }
    if (p.type === 'last-sender') {
      await h.reload(); var recent = (h.state().messages || []).filter(function (x) { return !x._optimistic && textOf(x); }).slice(-1)[0];
      if (!recent) { await say('There is no readable latest message yet.', 'Hakuna ujumbe wa mwisho unaosomeka kwa sasa.'); return true; }
      await say('The last readable message was sent by ' + (sender(recent) || 'an unknown member') + '.', 'Ujumbe wa mwisho unaosomeka ulitumwa na ' + (sender(recent) || 'mwanachama asiyejulikana') + '.'); return true;
    }
    if (p.type === 'join-requests') {
      var adv = doc.getElementById('groupAdvancedBtn'); if (adv) adv.click();
      var reqBtn = await waitFor(function () { return doc.querySelector('#groupAdvancedPanel [data-ga="requests"]'); }, 1800);
      if (reqBtn) { reqBtn.click(); await say('Opening pending join requests. The group admin controls which requests to approve or reject.', 'Nafungua maombi ya kujiunga. Wasimamizi wa kikundi huamua kuyakubali au kuyakataa.'); return true; }
      await say('Join requests are not available in the current group screen.', 'Maombi ya kujiunga hayapatikani kwenye skrini hii.'); return true;
    }
    if (p.type === 'invite-link') {
      if (!h.isManager(c)) { await say('Only a group admin can create an invitation link.', 'Msimamizi wa kikundi pekee ndiye anayeweza kutengeneza kiungo cha mwaliko.'); return true; }
      if (!(await confirmYes(T('Create an invitation link for ' + gname(c) + '?', 'Tengeneza kiungo cha mwaliko kwa ' + gname(c) + '?'), T('Yes, create link', 'Ndiyo, tengeneza kiungo')))) { await say('Cancelled. No invitation link was created.', 'Imeghairiwa. Hakuna kiungo kilichotengenezwa.'); return true; }
      var ab = doc.getElementById('groupAdvancedBtn'); if (ab) ab.click();
      var ib = await waitFor(function () { return doc.querySelector('#groupAdvancedPanel [data-ga="invite"]'); }, 1800);
      if (ib) { ib.click(); await say('I opened the invitation-link action. Check the group panel for the generated link.', 'Nimefungua kitendo cha kiungo cha mwaliko. Angalia kiungo kwenye paneli ya kikundi.'); return true; }
      await say('The invitation controls are not available.', 'Vidhibiti vya mwaliko havipatikani.'); return true;
    }
    if (p.type === 'platform-tab') {
      if (openPlatformTab(p.tab)) { await say(p.tab === 'polls' ? 'Opening group polls. You can view results, vote, or create a poll there.' : 'Opening group events. You can view upcoming events, RSVP, or create an event there.', p.tab === 'polls' ? 'Nafungua kura za kikundi. Unaweza kuona matokeo, kupiga kura au kuunda kura.' : 'Nafungua matukio ya kikundi. Unaweza kuona matukio yajayo, kujibu kuhudhuria au kuunda tukio.'); return true; }
      await say('The Group OS panel is not available on this screen.', 'Paneli ya Group OS haipatikani kwenye skrini hii.'); return true;
    }
    if (p.type === 'disappear-status') {
      try { var ps = await platformState(c.id); var secs = Number(ps.disappearingSeconds || (ps.settings && ps.settings.disappearingSeconds) || 0); var label = secs === 86400 ? '24 hours' : secs === 604800 ? '7 days' : secs === 2592000 ? '30 days' : secs === 7776000 ? '90 days' : secs ? secs + ' seconds' : 'off'; await say('Disappearing messages are ' + label + ' for this group.', 'Ujumbe unaojifuta umewekwa ' + (secs ? 'baada ya ' + label : 'umezimwa') + ' kwenye kikundi hiki.'); }
      catch (e) { await say('I could not read the group privacy setting: ' + failMsg(e), 'Sikuweza kusoma mpangilio wa faragha: ' + failMsg(e)); } return true;
    }
    if (p.type === 'attachment-help') {
      var up = doc.getElementById('groupUploadToggle'); if (up) up.click();
      await say('The attachment menu is open. Choose Camera for a photo or File for a photo, video, audio recording or document. The group sends it through its encrypted message flow.', 'Menyu ya viambatisho imefunguliwa. Chagua Kamera kwa picha au Faili kwa picha, video, sauti au hati. Kikundi hutuma kupitia mfumo wake wa ujumbe uliosimbwa.'); return true;
    }
    if (p.type === 'reaction-help') {
      await say('Message reactions depend on the group settings and the controls shown on each message. Open the message menu or reaction control on the screen; I will not claim a reaction was added unless the app confirms it.', 'Reaction hutegemea mipangilio ya kikundi na vidhibiti vya ujumbe. Fungua menyu ya ujumbe au reaction kwenye skrini; sitadai kuwa imeongezwa bila uthibitisho wa programu.'); return true;
    }
    if (p.type === 'mute-help') {
      await say('Group notification muting is a device-level setting. Open the group notification settings on this device to ' + (p.muted ? 'mute' : 'unmute') + ' this group.', 'Kuzima arifa ni mpangilio wa kifaa hiki. Fungua mipangilio ya arifa za kikundi kwenye kifaa ili ' + (p.muted ? 'kunyamazisha' : 'kuwasha') + ' arifa.'); return true;
    }
    if (p.type === 'troubleshoot') {
      var offline = root.navigator && root.navigator.onLine === false;
      await say(offline ? 'Your device appears to be offline. Previously cached group content may remain visible, but sending and syncing need a connection. Reconnect and refresh the group.' : 'Check your connection, confirm you are still a member, then refresh the group. Encrypted messages may need the group keys to finish syncing. I will not change membership or encryption settings automatically.', offline ? 'Kifaa chako kinaonekana hakina intaneti. Ujumbe uliowekwa kwenye cache unaweza kuonekana, lakini kutuma na kusawazisha kunahitaji intaneti. Unganisha kisha sasisha kikundi.' : 'Angalia intaneti, hakikisha bado wewe ni mwanachama, kisha sasisha kikundi. Ujumbe uliosimbwa unaweza kuhitaji funguo za kikundi ili kusawazishwa. Sitabadilisha uanachama au usimbaji kiotomatiki.'); return true;
    }
    if (p.type === 'delete-refuse') { V.audit('groups.delete', { module: 'groups', outcome: 'refused' }); await say('For safety, deleting a group is not done by voice. Open the group menu on the screen and choose Delete group. I can leave the group for you if you like.', 'Kwa usalama, kufuta kikundi hakufanywi kwa sauti. Fungua menyu ya kikundi kwenye skrini kisha chagua Futa kikundi. Naweza kukuondoa kwenye kikundi kama unataka.'); return true; }
    if (p.type === 'panel') {
      if (p.panel === 'settings' || p.panel === 'purpose') { if (!hga(p.panel)) { await say('Only a group admin can open that, or the group menu is not available.', 'Msimamizi wa kikundi pekee anaweza kufungua hilo, au menyu ya kikundi haipatikani.'); return true; } await say(p.panel === 'settings' ? 'Opening group settings.' : 'Opening the group purpose.', p.panel === 'settings' ? 'Nafungua mipangilio ya kikundi.' : 'Nafungua madhumuni ya kikundi.'); return true; }
      if (p.panel === 'info') { if (!hga('info')) return false; await say('Showing group info.', 'Inaonyesha maelezo ya kikundi.'); return true; }
      var tg2 = doc.getElementById(p.panel === 'pinned' ? 'pinnedToggle' : 'mediaToggle'); if (!tg2) return false; tg2.click();
      await say(p.panel === 'pinned' ? 'Showing pinned messages.' : 'Showing files and media.', p.panel === 'pinned' ? 'Inaonyesha ujumbe uliobandikwa.' : 'Inaonyesha faili na picha.'); return true;
    }
    if (p.type === 'read') {
      await h.reload(); await new Promise(function (r) { setTimeout(r, 400); });
      var msgs = h.state().messages.filter(function (m) { return !m._optimistic && textOf(m); }).slice(-p.count);
      if (!msgs.length) { await say('There are no readable messages yet. If they are still decrypting, try again in a moment.', 'Hakuna ujumbe unaoweza kusomwa bado. Kama bado unafunguliwa, jaribu tena baadaye.'); return true; }
      if (!(await allowRead())) { await say('Okay, I will not read the messages aloud. You can read them on the screen.', 'Sawa, sitasoma ujumbe kwa sauti. Unaweza kuusoma kwenye skrini.'); return true; }
      var out = msgs.map(function (m) { var who = sender(m); return (who ? who + ': ' : '') + textOf(m); }).join('. '); V.audit('groups.read', { module: 'groups', outcome: 'executed', lang: lang }); UI.announce(out); await V.speak(out, { force: true }); return true;
    }
    if (p.type === 'search') {
      var tg = doc.getElementById('searchToggle'), bar = doc.getElementById('searchBar'), inp = doc.getElementById('searchInput'); if (!tg || !inp) return false;
      if (bar && bar.classList.contains('hidden')) tg.click();
      inp.value = p.query; inp.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(function (r) { setTimeout(r, 1200); });
      var res = doc.getElementById('searchResults'), hits = res ? Array.prototype.filter.call(res.children, function (x) { return !/searching|no results|open a group/i.test(x.textContent || '') && (x.textContent || '').trim(); }).length : 0;
      await say(hits ? 'Found ' + hits + (hits === 1 ? ' message' : ' messages') + ' for ' + p.query + '.' : 'No messages found for ' + p.query + ' in this group.', hits ? 'Nimepata ujumbe ' + hits + ' kwa ' + p.query + '.' : 'Hakuna ujumbe uliopatikana kwa ' + p.query + ' kwenye kikundi hiki.'); return true;
    }
    if (p.type === 'members') { h.members(); await say('Showing members.', 'Inaonyesha wanachama.'); return true; }
    if (p.type === 'member-count') { var k = Number(c.participantCount != null ? c.participantCount : (c.participants && c.participants.length) || 0); await say(gname(c) + ' has ' + k + ' members.', gname(c) + ' ina wanachama ' + k + '.'); return true; }
    return false;
  }

  // Same privacy rule as the messenger: group messages are read aloud only on headphones, or after a spoken yes on the speaker.
  async function allowRead() {
    if (V.getSettings().readHeadphonesOnly === false) return true;
    var priv = V.privateAudio ? await V.privateAudio() : null; if (priv === true) return true;
    return confirmYes(T(priv === false ? 'No headphones found. Reading group messages aloud on the speaker lets others hear them.' : 'I cannot tell if headphones are connected. Reading group messages aloud on the speaker lets others hear them.', priv === false ? 'Hakuna vipokea sauti. Kusoma ujumbe wa kikundi kwa sauti kwenye spika kunaweza kuwasikizisha wengine.' : 'Siwezi kujua kama vipokea sauti vimeunganishwa. Kusoma ujumbe wa kikundi kwa sauti kwenye spika kunaweza kuwasikizisha wengine.'), T('Read aloud anyway', 'Soma kwa sauti hata hivyo'));
  }
  function onIntent(payload) {
    if (!payload || payload.mode === 'probe') return false;
    var raw0 = clean(payload.transcript).replace(/^(?:hey|hi|ok|okay|please|tafadhali)\s+/i, '');
    // NEGATION: "do not leave the group", "don't delete it", "usimwondoe Peter" must never start an action.
    if (/^(?:do not|don(?:'|’)?t|dont|never|no need to|stop|usi[a-z]{3,}|sitaki|siitaji)\b/i.test(raw0) && !/^stop$/i.test(raw0)) return say('Okay, I will not do that. Nothing was changed.', 'Sawa, sitafanya hivyo. Hakuna kilichobadilishwa.').then(function () { return true; });
    var p = parse(payload.transcript); if (!p) return false;
    if (busy) return say('One moment, still working on the last request.', 'Subiri kidogo, bado nashughulikia ombi lililopita.').then(function () { return true; });
    busy = true;
    return run(p, payload.lang).then(function (ok) { busy = false; return ok; }, function (e) { busy = false; return say('That did not work: ' + ((e && e.message) || 'unknown error') + '.', 'Haikufanikiwa: ' + ((e && e.message) || 'hitilafu') + '.').then(function () { return true; }); });
  }

  function init() { R.onIntent(onIntent); return true; }
  root.NecpraVoiceGroups = { init: init, parse: parse, _onIntent: onIntent };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NecpraVoiceGroups;
})(typeof window !== 'undefined' ? window : globalThis);
