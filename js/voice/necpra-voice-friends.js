/*! NECPRA Voice Friends (friend.html). Natural-language Friends actions on top of FriendsService.
 *  Rules: never guess between duplicate names, always ask before sending a request / declining / removing,
 *  never act without a match, and report failures honestly. Receives intents forwarded by the app shell (chat.html). */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, UI = root.NecpraVoiceUI, R = root.NecpraVoiceRemote, I = root.NecpraVoiceIntents;
  if (!I) return;   // parse() is also used by the app shell (chat.html) to route words here; run()/init() need the rest
  var T = UI && UI.T, busy = false;

  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function api() { return root.__kynFriendsVoice || null; }
  function svc() { return root.FriendsService || null; }
  function say(en, sw) { var m = T(en, sw); UI.announce(m); return V.speak(m); }
  function ask(prompt) { return function () { return R.capture({ mode: 'command', prompt: prompt, spokenPrompt: prompt }).then(function (r) { return r && r.ok ? r.transcript : ''; }); }; }
  function label(u) { return clean(u.displayName || u.username || ((u.firstName || '') + ' ' + (u.lastName || ''))); }
  function asContacts(list) {
    return (list || []).map(function (u) {
      var nm = label(u), alt = [clean(u.username), clean((u.firstName || '') + ' ' + (u.lastName || ''))].filter(function (x) { return x && x !== nm; });
      return { id: u.id, name: nm, alt: alt, user: u };
    }).filter(function (c) { return c.name; });
  }
  function strip(n) { return clean(String(n || '').replace(/\b(please|now|tafadhali|sasa|for me|for us|as a friend|as my friend|kama rafiki|from friends|from my friends|kutoka kwa marafiki|request|ombi)\b/gi, ' ').replace(/^(?:the\s+)?(?:user|person|friend|contact|rafiki|mtumiaji)\s+/i, '').replace(/(?:'s|’s)$/i, '').replace(/[,.!?]+$/, '')); }

  /* ───────── understanding (pure) ───────── */
  var TABS = [
    ['groups', /\b(discover groups?|find groups?|groups? to join|public groups?|vikundi vya kujiunga)\b/],
    ['sent', /\b(sent requests?|outgoing requests?|requests? i sent|maombi niliyotuma|maombi yaliyotumwa)\b/],
    ['requests', /\b(?:friend |incoming |pending )?requests?\b(?! to| for| from)|\bmaombi(?: ya urafiki)?\b/],
    ['nearby', /\b(nearby|near me|people near|karibu nami|watu karibu)\b/],
    ['discover', /\b(discover|suggestions?|suggested|people you may know|browse (?:all )?(?:users|people)|gundua|pendekezo)\b/],
    ['friends', /\b(my friends|friends list|all friends|marafiki wangu|orodha ya marafiki)\b/]
  ];
  var TAB_LABEL = { friends: ['Friends', 'Marafiki'], discover: ['Discover', 'Gundua'], requests: ['Requests', 'Maombi'], sent: ['Sent requests', 'Maombi yaliyotumwa'], groups: ['Discover Groups', 'Gundua Vikundi'], nearby: ['Nearby', 'Karibu'] };

  /* ───────── natural wordings ─────────
   * parseCore below only matches fairly fixed sentences. natural() recognises the other everyday ways of asking for the same Friends features.
   * Returns an intent, null (these words belong to another module) or undefined (let parseCore decide). It only UNDERSTANDS: confirmations stay in run(). */
  function plain(input) {
    var s = clean(input).replace(/[’‘]/g, "'").replace(/[.!?,]+$/, '');
    s = s.replace(/\b(who|what|there|where)'s\b/gi, '$1 is').replace(/\bcan't\b/gi, 'can not').replace(/\b(do|does|did|has|have|is|are)n't\b/gi, '$1 not').replace(/\bi'm\b/gi, 'I am').replace(/\bi'd\b/gi, 'I would').replace(/'s\b/gi, '').replace(/s'(?=\s|$)/gi, 's');
    s = clean(s.replace(/\b(?:currently|permanently|actually|just|kindly)\b/gi, ' '));
    var LEADS = /^(?:(?:hey|hi|ok|okay|so|now|uh|um|yes)\s+|please\s+|tafadhali\s+|(?:can|could|would|will) you\s+|(?:i\s+(?:want|wanna|need|would like) (?:you )?to)\s+|let me\s+|(?:tell|show) me (?=how many|who|if|whether)|do you know\s+|nataka\s+|naomba\s+)/i, prev;
    do { prev = s; s = s.replace(LEADS, ''); } while (s !== prev);
    return clean(s.replace(/\s+(?:please|tafadhali|for me|right now|now|sasa|anymore|any more)$/i, ''));
  }
  var NOBODY = /^(?:anyone|someone|anybody|somebody|everyone|them|they|him|her|he|she|me|my|i|it|this|that|these|those|there|who|what|which|any|all|a|an|the|nani|mtu|yote|zote|new|online|offline|on|in|friends?|people)\b/i;
  function who(raw) {
    var n = clean(raw).replace(/^(?:(?:the|a)\s+)?(?:(?:user|person|friend|contact|account|rafiki|mtumiaji)\s+(?:(?:called|named)\s+)?)?/i, '').replace(/^(?:la|ya|wa|of|from|kwa)\s+/i, '').replace(/\s+(?:account|akaunti|please|for me)$/i, '');
    n = clean(n);
    return n && n.split(' ').length <= 4 && !NOBODY.test(n) ? n : '';
  }
  var MONEY_W = /\b(payment|pay|money|pesa|malipo|wallet|pochi|m ?pesa|chamas?|balance|salio|sales?|sold|stock|loan|airtime)\b/;
  var OTHER_W = /\b(message|messages|messaging|chat|chats|text|texting|tell(?! me)|ujumbe|meseji|mazungumzo|ongea|talk|call|status|statuses|stories|story|settings?|mipangilio|games?|play|cheza|share|post)\b/;
  function natural(input) {
    var s = plain(input), n = I.norm(s), m, x;
    if (!n) return undefined;
    var COUNT = /\b(how many|number of|count|total|ngapi|wangapi|mangapi|idadi)\b/.test(n);
    function sr(what, name) { return name === undefined ? { type: 'social-read', what: what } : { type: 'social-read', what: what, name: name }; }
    function named(re, make) { var r = re.exec(s); if (!r) return null; var name = who(r[1] || r[2] || r[3] || ''); return name ? make(name) : null; }
    function act(what) { return function (name) { return { type: 'social-action', what: what, name: name }; }; }
    function of(type) { return function (name) { return { type: type, name: name }; }; }
    if (MONEY_W.test(n)) return null;

    // SAFETY: a sentence that says NOT to do something must never do it ("I do not want to accept Grace" used to ACCEPT Grace).
    if (/\b(?:do not|never|not to|should not|must not|sitaki|usi)\b.*\b(?:accept|approve|confirm|kubali)\b|^usikubali\b/.test(n)) {
      var no = /\b(?:accept|approve|confirm|kubali)\s+(?!my\b|all\b|them\b)(.+?)(?:\s+(?:friend\s+)?request)?$/i.exec(s), noName = no && !/\bnot accepted my\b/i.test(s) ? who(no[1]) : '';
      if (!/\bnot (?:yet )?accepted my\b/.test(n)) return noName ? { type: 'decline', name: noName } : { type: 'noop' };
    }
    if (/^(?:(?:i )?(?:do not|never)(?: want(?: you)? to)?|please do not)\s+(?:block|unblock|remove|unfriend|delete|add|cancel|report|decline|reject|send)\b|^usi(?:mzuie|mwondoe|ondoe|futa|mwongeze|tume)\b/.test(n)) return { type: 'noop' };

    // profile, privacy, visitors
    if (/\bwho can see my profile\b|\bis my (?:profile|account) (?:public|private|visible)\b|\bwhat (?:are|is) my (?:profile )?privacy settings\b|\bnani anaweza kuona wasifu\b/.test(n)) return sr('privacy');
    if (/\b(?:viewed|visited|checked|seen|looked at|checking) (?:out )?my profile\b|\bprofile (?:views|visitors)\b|\balitembelea wasifu\b/.test(n)) return sr('profile-views');
    if (/^(?:(?:show|open|view|read|see|check)(?: me)? )?my profile$|\bwhat is (?:on|in) my profile\b|\babout my profile\b|\bwasifu wangu$/.test(n)) return sr('my-profile');

    // blocking, reporting, following (checked before the messaging guard: "stop John from messaging me" is a block)
    if (/\b(?:block|blocked) (?:list|users|people|accounts)\b|\bwho (?:have|did) i block(?:ed)?\b|\b(?:have i|do i have|i have)\b.*\bblocked\b|\bmy blocked\b|\bnimezuia\b|\bniliowazuia\b/.test(n)) return sr('blocked');
    if ((x = named(/^(?:unblock|mfungulie)\s+(.+)$|^remove (?:the )?block (?:on|from|for)\s+(.+)$|^allow (.+) again$/i, act('unblock')))) return x;
    if ((x = named(/^(?:block|ban|zuia|mzuie)\s+(.+)$|^stop (.+?) from (?:contacting|messaging|texting|reaching) me$|^(?:i )?(?:need|want) (.+?) blocked$/i, act('block')))) return x;
    if ((x = named(/^(?:report|flag|ripoti)\s+(.+)$/i, act('report')))) return x;
    if ((x = named(/^(?:unfollow|stop following|acha kumfuata)\s+(.+)$|^(?:i )?do not (?:want to )?follow\s+(.+)$/i, act('unfollow')))) return x;
    if (/\bfollow(?:s|ing)? me\b|\bfollowers?\b|\bwafuasi\b|\bananifuata\b|\bwanaonifuata\b/.test(n)) return sr(COUNT ? 'followers-count' : 'followers');
    if (/\b(?:am i following|do i follow|people i follow|accounts i follow|who i follow|i am following)\b|\bmy following\b|\bninafuata(?:tilia)?\b|\bninaofuata/.test(n)) return sr(COUNT ? 'following-count' : 'following');
    if ((x = named(/^(?:start following|follow|fuata)\s+(?!up\b)(.+)$/i, act('follow')))) return x;

    if ((x = named(/\b(?:mutual|common|shared) (?:friends|connections)\b.*?(?:with|between me and)\s+(.+)$|^who do (.+?) and i both know$|\bfriends (?:do i|do we|we) share with\s+(.+)$/i, function (nm) { return sr('mutual', nm); }))) return x;

    if (OTHER_W.test(n)) return null;

    // "how do I…" is a question about the screen, never an action
    if (/^(?:help|help me|msaada|what can (?:i|you) (?:do|say|ask)(?: here)?)$/.test(n)) return { type: 'help' };
    if ((m = /^how (?:do|can|to)(?: i)? (add|find|remove|unfriend|block|accept|decline|cancel)\b.*\b(?:friends?|requests?|someone|people|person)\b/.exec(n))) return { type: 'help', topic: m[1] };
    if (/^how (?:do|can) i\b/.test(n)) return undefined;

    // relationship with one person
    if ((x = named(/\bfriends do (.+?) and i have in common$/i, function (nm) { return sr('mutual', nm); }))) return x;
    if ((x = named(/\bwa pamoja na\s+(.+)$/i, function (nm) { return sr('mutual', nm); }))) return x;
    if ((x = named(/^am i (?:already )?friends with\s+(.+)$|^do i have (.+?) as (?:a |my )?friend$|^are (.+?) and i friends$/i, function (nm) { return sr('is-friend', nm); }))) return x;
    if ((x = named(/^je (.+?) ni rafiki(?: yangu)?$/i, function (nm) { return sr('is-friend', nm); }))) return x;

    // sending, removing
    if ((x = named(/^(?:i )?do not want to be friends with\s+(.+)$|^stop being friends with\s+(.+)$|^(?:take|cut) (.+?) off(?: from)?(?: my)? friends?(?: list)?$/i, of('remove')))) return x;
    if ((x = named(/^(?:ondoa|futa)\s+(.+?)\s+(?:kwa|kwenye|kutoka kwa)\s+marafiki(?: wangu)?$/i, of('remove')))) return x;
    if ((x = named(/^(?:add|put) (.+?) (?:to|on|in|into) my friends?(?: list)?$|^let (.+?) be my friend$|^send (?:an? )?(?:friend )?(?:invite|invitation|request) to (.+)$/i, of('add')))) return x;
    if ((x = named(/^(?:connect me (?:with|to)|request friendship with|be friends with)\s+(.+)$|^make (.+?) my friend$|^send (?!a\b)(.+?) a (?:friend )?request$/i, of('add')))) return x;

    // requests: accept / decline / cancel. "request to X" = one I sent; "request from X" or "X's request" = one I received.
    if (/^(?:accept|approve|confirm|kubali)\b.*\b(?:all|everyone|yote|zote)\b/.test(n)) return { type: 'accept-all' };
    var REQ = '(?:(?:the|my|that) )?(?:(?:(?:pending )?friend )?(?:request|ombi)|one)';
    if ((x = named(new RegExp('^(?:cancel|withdraw|unsend|take back|delete|remove|ghairi|futa) ' + REQ + '(?: (?:i )?sent)? (?:to|for|kwa) (.+)$', 'i'), of('cancel')))) return x;
    if ((x = named(/^(?:cancel|withdraw|unsend)\s+(?:my\s+)?(.+?)\s+(?:friend\s+)?(?:request|ombi)$/i, of('cancel')))) return x;
    if ((x = named(new RegExp('^(?:decline|reject|deny|ignore|dismiss|delete|remove|kataa) ' + REQ + ' (?:from|of|by|la|ya|kutoka kwa) (.+)$', 'i'), of('decline')))) return x;
    if ((x = named(/^(?:decline|reject|deny|ignore|dismiss|delete|remove|kataa)\s+(.+?)\s+(?:friend\s+)?request$/i, of('decline')))) return x;
    if ((x = named(/^(?:say no to|do not accept)\s+(.+?)(?:\s+(?:friend\s+)?request)?$/i, of('decline')))) return x;
    if ((x = named(new RegExp('^(?:accept|approve|confirm|kubali|kubalia) ' + REQ + ' (?:from|of|by|la|ya|kutoka kwa) (.+)$', 'i'), of('accept')))) return x;
    if ((x = named(/^(?:accept|approve|confirm|kubali|kubalia)\s+(.+?)\s+(?:friend\s+)?request$|^say yes to (.+?)(?: (?:friend )?request)?$/i, of('accept')))) return x;

    // requests: reading
    if (/\b(?:anyone|anybody|someone) (?:has )?sent me\b|\bsent me (?:a |any )?(?:friend )?requests?\b|\brequesting to be my friend\b/.test(n)) return { type: 'count', what: 'requests', names: true };
    if (/^whom? (?:did|have) i invited?\b|\bmy requests\b.*\b(?:with others|on others|by others)\b/.test(n)) return { type: 'count', what: 'sent' };
    if (/\bi (?:have )?(?:sent|requested)\b|\b(?:did|have) i (?:send|sent|requested)\b|\bnot (?:yet )?accepted my\b|\bniliyotuma\b|\bnimetuma\b/.test(n) && /\b(?:request|requests|requested|maombi|ombi)\b/.test(n) && !/^send\b/.test(n)) return { type: 'count', what: 'sent' };
    if (/\bwho (?:has )?(?:added|requested) me\b|\bwants? to be my friend\b|\bwaiting for me to accept\b|\bametuma ombi\b/.test(n)) return { type: 'count', what: 'requests', names: true };
    if ((m = /^(?:go to|open|switch to|take me to|fungua|nenda kwa)(?: the| my)? (requests|sent|friends|friends list|maombi|marafiki)(?: tab| list| page)?$/.exec(n))) return { type: 'tab', tab: /request|maombi/.test(m[1]) ? 'requests' : m[1] === 'sent' ? 'sent' : 'friends' };

    if (/^(?:check|view|see)(?: my| the)? (?:new |pending )?friend requests$/.test(n)) return { type: 'read', what: 'requests' };

    // nearby, groups
    if (/\b(?:near me|nearby|around me|close to me|karibu nami|karibu na mimi)\b/.test(n)) return { type: 'tab', tab: 'nearby' };
    if ((x = named(/^(?:join|jiunge na)\s+(?:the\s+)?(?:group|kikundi)\s+(.+)$|^(?:join|jiunge na)\s+(.+?)\s+(?:group|kikundi)$|^add me to (?:the )?(.+?) group$/i, of('join-group')))) return x;
    if (/\b(?:groups?|vikundi|kikundi)\b/.test(n) || /^(?:how many )?members\b/.test(n)) {
      if (/\b(?:how many|number of)\b.*\bgroups\b|\bvikundi vingapi\b/.test(n)) return sr('group-count');
      if (/\b(?:discover|public|discoverable) groups\b|\bgroups (?:to join|can i join|are available|available)\b/.test(n)) return { type: 'tab', tab: 'groups' };
      if ((x = named(/^(?:how many )?(?:members|people)(?: are)?(?: there)? (?:of|in) (?:the )?(.+?)(?: group)?$|^tell me about (?:the )?(.+?) group$|^what is (?:the )?(.+?) group about$/i, function (nm) { return sr('group-info', nm); }))) return x;
      return undefined;
    }

    // people lists
    if (/\b(?:offline|not online|hawako mtandaoni)\b/.test(n) && !/^is (?!any)/.test(n)) return sr('offline-friends');
    if ((x = named(/^(?:is|check (?:if|whether)) (.+?) (?:is )?(?:online|offline|active|available|around)$|^(?:je )?(.+?) (?:yuko|ako) (?:online|mtandaoni)$|^when was (.+?) last (?:seen|online|active)$/i, function (nm) { return sr('person-status', nm); }))) return x;
    if (/\b(?:who|which|any|anyone|how many|show|list|friends|marafiki|nani)\b.*\b(?:online|active|available|mtandaoni)\b/.test(n)) return sr('online-friends');
    if (/\b(?:suggest(?:ed|ions?)?|recommend(?:ed|ations?)?|mapendekezo|nipendekezee|people you may know)\b|\bwho (?:can|should|could) i add\b/.test(n) && n.split(' ').length > 1 && !/\b(?:and|na|plus|also|pamoja na)\b/.test(n)) return COUNT || /\b(?:are there|do i have|have i got|any|kuna)\b/.test(n) ? sr('suggested-count') : { type: 'chip', chip: 'suggest' };
    if (/\b(?:find|meet|discover|see) new (?:people|friends)\b|\b(?:show|browse|list) (?:me )?all (?:accounts|users|people)\b|\bwatu wote\b/.test(n)) return { type: 'chip', chip: 'browse' };

    // one person's profile
    if ((x = named(/^(?:(?:show|open|view|see|read|can i see)(?: me)? )?(?:the )?profile of (.+)$|^can i see (.+?) profile$/i, function (nm) { return sr('profile', nm); }))) return x;
    if ((x = named(/^(?:tell me about|who is) (.+)$/i, function (nm) { return sr('profile', nm); }))) return x;
    if ((x = named(/^is there (?:anyone|someone|a person|a user) (?:called|named) (.+)$/i, function (nm) { return { type: 'search', query: nm }; }))) return x;

    // my own friends
    if (/\bhow (?:big|long|large) is my friends? list\b/.test(n)) return { type: 'count', what: 'friends' };
    if (/\b(?:which|what) people are my friends\b/.test(n)) return { type: 'read', what: 'friends' };
    if (/\bnames of (?:all )?my friends\b|\bmy friends names\b|\bwho is (?:on|in) my friends? list\b|\bmarafiki wangu ni nani\b|^(?:give|tell) me (?:the names of )?my friends(?: list)?$/.test(n)) return { type: 'read', what: 'friends' };
    if (/\bmarafiki(?: wangu)?(?: ni)? wangapi\b|^(?:my )?total (?:number of )?friends$/.test(n)) return { type: 'count', what: 'friends' };
    if (/^(?:refresh|reload)(?: the| this| my)?(?: page| list| screen)?$|^onyesha upya$/.test(n)) return { type: 'refresh' };
    return undefined;
  }

  /* Outside the Friends screen the shell may only send words here when they clearly name a Friends feature. */
  var FRIEND_W = /\b(friends?|befriend|unfriend|friendship|rafiki|marafiki|urafiki|followers?|follow|following|unfollow|wafuasi|blocked|block list|mutual|people you may know|discover groups)\b/;
  function claimsFromElsewhere(input) {
    var n = I.norm(plain(input));
    if (!FRIEND_W.test(n) || MONEY_W.test(n) || /^how (?:do|can|does|to)\b/.test(n) || /\bfollow up\b/.test(n)) return false;
    if (/^(?:open|go to|show|show me|take me to|fungua|nenda kwa|nipeleke|nionyeshe)(?: my| the)? (?:friends|marafiki)(?: page| screen| module)?$/.test(n)) return false;   // plain navigation stays with the shell
    if (/\b(?:group|kikundi)\b/.test(n) && !/\bdiscover groups\b/.test(n)) return false;
    return !OTHER_W.test(n) || /\b(?:blocked|block list)\b/.test(n);
  }

  /* FIX: a strict pattern may read a list ("friends I have, how many") where the person clearly asked for a NUMBER. An explicit counting word wins. */
  function parse(input, opts) {
    if (opts && opts.here === false && !claimsFromElsewhere(input)) return null;
    var p = natural(input);
    if (p === null) return null;
    if (p) return p;
    p = parseCore(plain(input));
    if (p && p.type === 'read' && (p.what === 'friends' || p.what === 'requests' || p.what === 'sent') && /\b(?:how many|number of|count|total|idadi|ngapi|wangapi|mangapi|zangapi)\b/.test(I.norm(input))) return { type: 'count', what: p.what };
    return p;
  }
  function parseCore(input) {
    var s = clean(input).replace(/[.!?,]+$/, ''), n = I.norm(s), m;
    s = s.replace(/^(?:(?:hey|hi|ok|okay|so|now)\s+)?(?:please\s+|tafadhali\s+)?(?:can you\s+|could you\s+|would you\s+)?(?:please\s+)?(?:i\s+(?:want|wanna|need|would like)\s+to\s+|let me\s+|nataka\s+|naomba\s+)?/i, '');
    n = I.norm(s);

    /* LOOSE / BARE WORDS (fix): people say one or two words ("sent", "suggestion", "number of requests", "rafiki wangapi"), not a full sentence.
     * The sentence grammar below is anchored to whole phrases, so those words used to return nothing and the shell answered "I heard you but...".
     * This block only claims short Friends-only wording; anything with a name/verb/money word falls through to the exact grammar unchanged. */
    /* FIX: ONE question asking for BOTH numbers ("how many friends do I have and how many suggestions do I have") used to be answered
     * with only the first (or the wrong) number. It is now answered with both, each counted from its own list. */
    if (/\b(?:how many|number of|count|idadi|ngapi|wangapi)\b/.test(n) && /\b(?:and|na|plus|also|pamoja na)\b/.test(n) && /\b(?:suggestions?|suggested|sugestions?|mapendekezo|people you may know)\b/.test(n) && /\b(?:friends?|marafiki|rafiki)\b/.test(n.replace(/\b(?:friend )?(?:suggestions?|suggested friends?)\b/g, ' ')) && !/\b(?:request|requests|maombi|online|offline|mutual)\b/.test(n)) return { type: 'count-both' };
    var LW = n.split(' ').filter(Boolean);
    if (LW.length && LW.length <= 6 && !/\b(accept|approve|decline|reject|deny|cancel|withdraw|send|add|remove|unfriend|delete|block|unblock|report|follow|unfollow|kubali|kataa|ghairi|tuma|ongeza|ondoa|futa|zuia|payment|pay|money|pesa|malipo|chama|wallet|message|chat|ujumbe|group|kikundi)\b/.test(n)) {
      var SENTW = /\b(sent|outgoing|niliyotuma|nilizotuma|zilizotumwa|yaliyotumwa|nimetuma|nilizotumia|niliotuma)\b/, REQW = /\b(requests?|maombi|ombi|invites?|invitations?|pending)\b/,
          COUNTW = /\b(how many|number of|count|total|idadi|ngapi|wangapi|mangapi|zangapi|kiasi)\b/, SUGW = /\b(suggestions?|suggested|suggest|sugestions?|mapendekezo|pendekezo|people you may know|watu wanaopendekezwa)\b/, FRW = /\b(friends?|marafiki|rafiki)\b/;
      var LV = /^(?:show|list|read|find|browse|open|view|who|which|nionyeshe|onyesha|orodhesha|nisomee|soma|fungua|tafuta|see|go|take|switch|nenda|nipeleke)\b/.test(n);   // with an explicit command verb the exact grammar below decides (it reads names / picks chips)
      if (SENTW.test(n) && (REQW.test(n) || LW.length <= 3)) { if (COUNTW.test(n)) return { type: 'count', what: 'sent' }; if (!LV) return { type: 'tab', tab: 'sent' }; }
      if (SUGW.test(n) && !/\b(search|find|tafuta)\b/.test(n)) { if (COUNTW.test(n) || /\b(are there|is there|do i have|have i got|kuna|je kuna|nina)\b/.test(n)) return { type: 'social-read', what: 'suggested-count' }; if (!LV) return { type: 'tab', tab: 'discover' }; }
      if (REQW.test(n) && COUNTW.test(n) && !FRW.test(n) || (REQW.test(n) && FRW.test(n) && COUNTW.test(n))) return { type: 'count', what: 'requests' };
      if (/^(?:friends?|marafiki|rafiki)\s+(?:count|number|total|idadi)$/.test(n) || /^(?:friends?|marafiki|rafiki)\s+(?:wangapi|ngapi)$/.test(n)) return { type: 'count', what: 'friends' };
      if (/^(?:friend|my friend|marafiki|rafiki|marafiki wangu|rafiki zangu)$/.test(n)) return { type: 'read', what: 'friends' };
      if (/^(?:online|who is online|who s online|whos online|friends online|nani yuko mtandaoni|walio mtandaoni|waliopo mtandaoni)$/.test(n)) return { type: 'social-read', what: 'online-friends' };
      if (/^(?:followers?|my followers|wafuasi|wafuasi wangu)$/.test(n)) return { type: 'social-read', what: 'followers' };
      if (/^(?:following|who i follow|ninaowafuata|ninaofuatilia)$/.test(n)) return { type: 'social-read', what: 'following' };
      if (/^(?:blocked|blocked users|blocked people|waliozuiwa|niliowazuia)$/.test(n)) return { type: 'social-read', what: 'blocked' };
      if (/^(?:pending|pending requests?|new requests?|maombi mapya)$/.test(n)) return { type: 'count', what: 'requests', names: true };
    }

    /* Expanded built-in Friend/social grammar. These routes use NECPRA's own APIs only. */

    if (/^(?:(?:show|list) (?:my )?(?:friends )?(?:online|active)|(?:show|list) (?:my )?friends who are online|which friends are online|how many (?:of my )?friends?(?: are)? online|number of (?:my )?friends? online|count (?:of )?(?:my )?friends? online|are (?:any )?(?:of my )?friends? online|ni marafiki gani wako mtandaoni|marafiki wangapi wako mtandaoni)/.test(n)) return {type:'social-read',what:'online-friends'};
    if (/^(?:(?:show|list) (?:my )?(?:friends )?(?:offline|inactive)|(?:show|list) (?:my )?friends who are offline|which friends are offline|how many (?:of my )?friends?(?: are)? offline|number of (?:my )?friends? offline|count (?:of )?(?:my )?friends? offline|are (?:any )?(?:of my )?friends? offline|ni marafiki gani hawako mtandaoni|marafiki wangapi hawako mtandaoni)/.test(n)) return {type:'social-read',what:'offline-friends'};
    if (/^(?:show|find|list) (?:all )?(?:verified people|verified users)|^nionyeshe watu waliothibitishwa/.test(n)) return {type:'social-read',what:'verified'};
    if (/^(?:how many|count) (?:discoverable )?groups|^vikundi vingapi/.test(n)) return {type:'social-read',what:'group-count'};
    if ((m = /^(?:how many )?(?:members|people) (?:are )?in (?:the )?(.+)$/i.exec(s)) || (m = /^kikundi cha (.+) kina wanachama wangapi$/i.exec(s))) return {type:'social-read',what:'group-info',name:strip(m[1])};
    if (/^(?:refresh|reload|update|onyesha upya|sasisha)(?: my)? (?:friends|discover|nearby|groups|requests|sent requests|marafiki|vikundi)?$/.test(n)) return {type:'refresh'};
    if (/^(?:show|list|who are) (?:my )?(?:followers|people following me)|^who follows me|^nani ananifuata|^nionyeshe wanaonifuata/.test(n)) return {type:'social-read',what:'followers'};
    if (/^(?:show|list) (?:my )?(?:following|people i follow)|^who am i following|^who do i follow|^nionyeshe watu ninaofuatilia/.test(n)) return {type:'social-read',what:'following'};
    if (/^(?:how many|count) (?:people )?(?:follow me|followers)|^nina wafuasi wangapi/.test(n)) return {type:'social-read',what:'followers-count'};
    if (/^(?:how many|number of|count)\s+(?:of\s+)?(?:people|users|contacts|friends|of my friends)(?:\s+(?:are|do i have|who are))?\s+(online|offline)$/.test(n)) return {type:'social-read',what:/offline/.test(n)?'offline-friends':'online-friends'};   // FIX: "how many people are online"
    if (/^(?:how many|number of|count)\s+(?:people|accounts|users)\s+(?:do i|am i)\s+(?:follow|following)$/.test(n)) return {type:'social-read',what:'following-count'};
    if ((m = /^(?:is|are)\s+(.+?)\s+(?:my friend|already my friend|a friend of mine|in my friends(?: list)?)$/i.exec(s))) return {type:'social-read',what:'is-friend',name:strip(m[1])};
    if (/^(?:how many|count) (?:people )?(?:i follow|following)|^ninafuatilia watu wangapi/.test(n)) return {type:'social-read',what:'following-count'};
    if (/^(?:show|list|who are) (?:my )?blocked users|^who have i blocked|^nionyeshe watu niliowazuia|^nimezuia nani/.test(n)) return {type:'social-read',what:'blocked'};
    if (/^(?:show|open|view) (?:my )?profile$|^what information is on my profile|^fungua wasifu wangu|^nionyeshe wasifu wangu/.test(n)) return {type:'social-read',what:'my-profile'};
    if (/^(?:who can see my profile|is my profile public|what are my profile privacy settings|^nani anaweza kuona wasifu wangu)/.test(n)) return {type:'social-read',what:'privacy'};
    if (/^(?:who viewed my profile|who visited my profile|how many profile views|profile views|nani alitembelea wasifu wangu)/.test(n)) return {type:'social-read',what:'profile-views'};
    if (/^(?:(?:how many|what is the number of|number of|count(?: of)?) (?:my )?(?:friend )?(?:suggestions?|suggested friends|people you may know|suggested people)(?: do i have| are there| have i got| do we have)?|are there (?:any )?(?:friend )?suggestions?(?: available)?|do i have (?:any )?(?:friend )?suggestions?)|^(?:how many|idadi ya|ngapi) (?:friend )?(?:suggestions?|suggested friends|watu wanaopendekezwa)|^nina mapendekezo mangapi/.test(n)) return {type:'social-read',what:'suggested-count'};
    if (/^(?:show|find) (?:my )?(?:suggested friends|friend suggestions|people you may know)|^nionyeshe watu wanaopendekezwa/.test(n)) return {type:'chip',chip:'suggest'};
    if (/^(?:browse|show) (?:all )?(?:users|people)|^onyesha watu wote/.test(n)) return {type:'chip',chip:'browse'};
    if (/^(?:show|find) (?:people )?(?:near me|nearby)|^nionyeshe watu walio karibu|^tafuta watu walio karibu/.test(n)) return {type:'tab',tab:'nearby'};
    if (/^(?:show|list) (?:my )?discoverable groups|^(?:find|show) groups? (?:i can join|to join)|^nionyeshe vikundi ninavyoweza kujiunga navyo/.test(n)) return {type:'tab',tab:'groups'};
    if (/^(?:who (?:are|is) )?(?:my )?friends|^(?:show|list|read)(?: me)? (?:my )?friends|^nionyeshe marafiki wangu|^orodhesha marafiki wangu/.test(n)) return {type:'read',what:'friends'};
    if (/^(?:who (?:sent|has sent) me|show|list)(?: my)? (?:incoming )?friend requests|^nani amenitumia ombi|^nionyeshe maombi ya urafiki/.test(n)) return {type:'read',what:'requests'};
    if (/^(?:show|list) (?:my )?(?:sent|outgoing) requests|^who have i requested|^nionyeshe maombi niliyotuma/.test(n)) return {type:'read',what:'sent'};
    if (/^(?:how many|count) (?:my )?friends?(?: do i have| have i got)?$|^number of (?:my )?friends?$|^nina marafiki wangapi/.test(n) && !/\b(suggest|suggested|suggestions|online|offline|followers|following|requests?|mutual|blocked|verified|nearby|discover|group|wafuasi|fuatilia|maombi|mapendekezo|mtandaoni)\b/.test(n)) return {type:'count',what:'friends'};
    if (/^(?:how many|count) (?:my )?(?:friend )?requests|^nina maombi mangapi/.test(n)) return {type:'count',what:'requests'};
    if ((m = /^(?:show|open|view|find|get) (?:the )?(?:profile of )?(.+?)(?:'s)? profile$|^fungua wasifu wa (.+)$/i.exec(s))) return {type:'social-read',what:'profile',name:strip(m[1]||m[2])};
    if ((m = /^(?:how many )?(?:mutual friends|mutual connections)(?: do i have)? (?:with|between me and) (.+)$/i.exec(s)) || (m = /^nina marafiki wangapi wa pamoja na (.+)$/i.exec(s))) return {type:'social-read',what:'mutual',name:strip(m[1])};
    if ((m = /^(?:show|list) (?:the )?(?:mutual friends|mutual connections) (?:with|between me and) (.+)$/i.exec(s))) return {type:'social-read',what:'mutual',name:strip(m[1])};
    if ((m = /^(?:is|am) (.+) (?:online|offline)|^when was (.+) last seen|^je (.+) yuko mtandaoni$/i.exec(s))) return {type:'social-read',what:'person-status',name:strip(m[1]||m[2]||m[3])};
    if ((m = /^(?:how far away is|distance to) (.+)$/i.exec(s))) return {type:'social-read',what:'distance',name:strip(m[1])};
    if ((m = /^(?:follow|start following|fuata) (.+)$/i.exec(s))) return {type:'social-action',what:'follow',name:strip(m[1])};
    if ((m = /^(?:unfollow|stop following|acha kumfuata) (.+)$/i.exec(s))) return {type:'social-action',what:'unfollow',name:strip(m[1])};
    if ((m = /^(?:block|mzuie|zuia) (.+)$/i.exec(s))) return {type:'social-action',what:'block',name:strip(m[1])};
    if ((m = /^(?:unblock|mfungulie|ondoa zuio kwa) (.+)$/i.exec(s))) return {type:'social-action',what:'unblock',name:strip(m[1])};
    if ((m = /^(?:report|ripoti) (.+)$/i.exec(s))) return {type:'social-action',what:'report',name:strip(m[1])};
    if (/^(?:accept|approve|kubali|kubalia)\s+(?:all|everyone|yote|zote)(?:\s+(?:friend\s+)?(?:requests?|maombi(?:\s+ya\s+urafiki)?))?$/i.test(s)) return { type: 'accept-all' };
    if ((m = /^(?:join|jiunge\s+na)\s+(?:the\s+)?(?:(?:group|kikundi)\s+(.+?)|(.+?)\s+(?:group|kikundi))$/i.exec(s))) return { type: 'join-group', name: strip(m[1] || m[2]) };
    if (/^(?:show|open|fungua|onyesha)\s+(?:the\s+)?(?:suggested|suggestions|pendekezo)(?:\s+(?:people|friends|chip))?$/i.test(s)) return { type: 'chip', chip: 'suggest' };
    if (/^(?:browse|show|open|fungua)\s+(?:all\s+)?(?:users|people|watu\s+wote)$/i.test(s)) return { type: 'chip', chip: 'browse' };
    if ((m = /^(?:accept|approve|kubali|kubalia)\s+(?:(?:the\s+)?(?:friend\s+)?(?:request|ombi)\s+(?:from|ya|kutoka kwa)\s+)?(.+)$/i.exec(s)) && !/^(?:all|yote|zote)$/i.test(m[1])) return { type: 'accept', name: strip(m[1]) };
    if ((m = /^(?:decline|reject|deny|ignore|dismiss|kataa|kataa ombi la)\s+(?:(?:the\s+)?(?:friend\s+)?(?:request|ombi)\s+(?:from|ya|kutoka kwa)\s+)?(.+)$/i.exec(s))) return { type: 'decline', name: strip(m[1]) };
    if ((m = /^(?:cancel|withdraw|ghairi|futa)\s+(?:my\s+|the\s+)?(?:friend\s+)?(?:request|ombi)\s+(?:to|for|kwa|la)\s+(.+)$/i.exec(s))) return { type: 'cancel', name: strip(m[1]) };
    if ((m = /^(?:remove|unfriend|delete|ondoa|futa)\s+(.+?)(?:\s+(?:from\s+(?:my\s+)?friends?|kutoka kwa marafiki|kwenye marafiki))?$/i.exec(s)) && !/\b(request|ombi|message|ujumbe|chat|group|kikundi)\b/i.test(m[1])) return { type: 'remove', name: strip(m[1]) };
    if ((m = /^(?:send\s+(?:a\s+)?friend\s+request\s+to|send\s+(?:a\s+)?request\s+to|add|befriend|ongeza|mtumie\s+ombi\s+la\s+urafiki|tuma\s+ombi\s+la\s+urafiki\s+kwa)\s+(.+?)(?:\s+as\s+(?:a\s+|my\s+)?friend)?$/i.exec(s)) && !/\b(group|kikundi|contact list|number)\b/i.test(m[1])) return { type: 'add', name: strip(m[1]) };
    if ((m = /^(?:search(?:\s+for)?|find|look\s*up|look for|tafuta|nitafutie)\s+(?:a\s+|the\s+)?(?:person\s+|user\s+|friend\s+|people\s+)?(?:named\s+|called\s+)?(.+)$/i.exec(s)) && !/\b(chat|conversation|mazungumzo|group|vikundi|message)\b/i.test(m[1])) return { type: 'search', query: strip(m[1]) };
    if (/\b(requests?|maombi)\b/.test(n) && /\b(any|is there|are there|do i have|have i|got|new|pending|waiting|incoming|who|nina|kuna|je|nani|ngapi|available|sent me|received|zipo|exist)\b/.test(n) && !/\b(accept|approve|decline|reject|cancel|send|add|kubali|kataa|ghairi|payment|pay|money|malipo)\b/.test(n)) return { type: 'count', what: 'requests', names: true };
    if (/^(?:how many|nina|idadi ya)\b.*\b(friends?|marafiki|requests?|maombi)\b/.test(n)) return { type: 'count', what: /request|maombi/.test(n) ? 'requests' : 'friends' };
    if ((m = /^(?:read|list|who are|who is in|soma|orodhesha|nisomee)\s+(?:out\s+)?(?:my\s+|all\s+|the\s+)?(?:(?:new|pending|incoming)\s+)?(friends?|requests?|marafiki|maombi)(?:\s+list)?$/.exec(n))) return { type: 'read', what: /request|maombi/.test(m[1]) ? 'requests' : 'friends' };
    if (/^(?:refresh|reload|update|onyesha upya|sasisha)(?:\s+(?:friends|the list|list|marafiki))?$/.test(n)) return { type: 'refresh' };
    var nav = /^(?:open|go to|show|show me|switch to|take me to|see|view|fungua|nionyeshe|nenda kwa|nipeleke)\s+(?:my\s+|the\s+|all\s+)?(.+)$/.exec(n);
    if (nav && nav[1].split(' ').length <= 5) for (var i = 0; i < TABS.length; i++) if (TABS[i][1].test(nav[1])) return { type: 'tab', tab: TABS[i][0] };
    if (n.split(' ').length <= 3) for (var j = 0; j < TABS.length; j++) if (TABS[j][1].test(n) && !/\b(chat|message|ujumbe)\b/.test(n)) return { type: 'tab', tab: TABS[j][0] };
    return null;
  }

  /* ───────── helpers over the Friends screen state ───────── */
  async function load(tab, query) { var a = api(); if (a) await a.go(tab, query); }
  function pool(tab) { var a = api(), st = a && a.state(); if (!st) return []; return tab === 'requests' ? st.incoming : tab === 'sent' ? st.outgoing : tab === 'discover' ? st.discover : tab === 'nearby' ? (st.nearby || []) : st.friends; }
  /* FIX: counts must never mix lists. FRIENDS = accepted friendships only (server total when the list is paginated).
   * SUGGESTIONS = people from the suggestions endpoint who are NOT already friends and have no pending request either way.
   * Before, the suggestion count read state.discover, which holds EVERY user (including people who are already friends). */
  function relOf(u) { var r = u && u.relationship; return (r && r.status) ? String(r.status).toLowerCase() : 'none'; }
  async function friendsTotal() {
    await load('friends'); var st = api().state() || {}, loaded = (st.friends || []).length;
    return Math.max(loaded, Number(st.total) || 0);
  }
  async function suggestionsTotal() {
    var S = svc(), list = null;
    try { var r = S && S.suggestions ? await S.suggestions(40) : null; var d = r && (r.data || r); list = d && d.users; } catch (e) { list = null; }
    if (!Array.isArray(list)) return null;
    await load('friends'); var friendIds = {}; ((api().state() || {}).friends || []).forEach(function (f) { friendIds[String(f.id)] = 1; });
    return list.filter(function (u) { var st = relOf(u); return !friendIds[String(u.id)] && st !== 'accepted' && st !== 'friends' && st !== 'pending'; }).length;
  }
  async function pick(matches, title) {
    if (matches.length === 1) return matches[0];
    var idx = await UI.choose({ title: title, options: matches.slice(0, 5).map(function (c) { return { label: c.name, sub: c.user && c.user.username ? '@' + c.user.username : '' }; }), voiceAnswer: ask(T('Say the number or the full name.', 'Sema namba au jina kamili.')) });
    return idx >= 0 ? matches[idx] : null;
  }
  async function confirmYes(title, yes) {
    var idx = await UI.choose({ title: title, options: [{ label: yes }], voiceAnswer: ask(T('Say yes to confirm, or cancel.', 'Sema ndiyo kuthibitisha, au ghairi.')) });
    return idx === 0;
  }
  async function find(name, tab, notFoundEn, notFoundSw) {
    var all = asContacts(pool(tab)), variants = I.nameVariants(name), hit = null;
    for (var i = 0; i < variants.length && !hit; i++) { var r = I.matchContacts(variants[i], all); if (r.matches.length) hit = r; }
    if (!hit) { await say(notFoundEn.replace('{n}', name), notFoundSw.replace('{n}', name)); return null; }
    return pick(hit.matches, T('Which ' + name + '?', name + ' yupi?'));
  }
  function fail(e) { return say('That did not work: ' + ((e && e.message) || 'unknown error') + '.', 'Haikufanikiwa: ' + ((e && e.message) || 'hitilafu') + '.'); }

  /* ───────── actions ───────── */
  async function run(p, lang) {
    var S = svc(); if (!api() || !S) return false;
    var meta = { module: 'friends', lang: lang };

    if (p.type === 'noop') { await say('OK, I have not changed anything.', 'Sawa, sijabadilisha chochote.'); return true; }
    if (p.type === 'help') {
      var HOW = { add: 'say “add” and the person’s name, or open Discover and tap Add friend', find: 'say “search for” and the name, or use the search box', remove: 'say “unfriend” and the name', unfriend: 'say “unfriend” and the name', block: 'say “block” and the name', accept: 'say “accept” and the name, or open Requests and tap Accept', decline: 'say “decline” and the name, or open Requests and tap Decline', cancel: 'say “cancel my request to” and the name' };
      if (p.topic) { await say('To ' + p.topic + ', ' + HOW[p.topic] + '.', 'Sema kitendo kisha jina la mtu, kwa mfano “ongeza John” au “kubali John”.'); return true; }
      await say('Here you can say: how many friends do I have, any friend requests, accept John, add Mary, who is online, mutual friends with John, or show people near me.', 'Hapa unaweza kusema: nina marafiki wangapi, nani amenitumia ombi, kubali John, ongeza Mary, au nani yuko mtandaoni.'); return true;
    }

    if (p.type === 'social-read') {
      var dataOf = function(x){return x && (x.data || x) || {};}, response, payload, profile, uid, person;

      if(p.what==='is-friend'){
        await load('friends');var all=asContacts(pool('friends')),vars=I.nameVariants(p.name),hit=null;
        for(var vi=0;vi<vars.length&&!hit;vi++){var rm=I.matchContacts(vars[vi],all);if(rm.matches.length)hit=rm;}
        if(!hit){await say('No, '+p.name+' is not in your friends list.','Hapana, '+p.name+' hayuko kwenye orodha ya marafiki zako.');return true;}
        if(hit.matches.length>1){await say('More than one friend matches '+p.name+': '+hit.matches.slice(0,4).map(function(x){return x.name;}).join(', ')+'.','Marafiki zaidi ya mmoja wanalingana na '+p.name+'.');return true;}
        await say('Yes, '+hit.matches[0].name+' is your friend.','Ndiyo, '+hit.matches[0].name+' ni rafiki yako.');return true;
      }
      if(p.what==='suggested-count'){
        var sc=await suggestionsTotal();
        if(sc==null){await say('I could not load your friend suggestions right now. Open Discover and tap Suggested for you to check.','Sikuweza kupakia mapendekezo sasa hivi. Fungua Discover kisha Suggested for you.');return true;}
        await say('You have '+sc+' friend suggestion'+(sc===1?'':'s')+(sc?'. These are people who are not your friends yet.':'.'),'Una mapendekezo '+sc+' ya marafiki'+(sc?' ambao bado si marafiki wako.':'.'));return true;
      }
      if(p.what==='online-friends'||p.what==='offline-friends'||p.what==='verified'){
        await load(p.what==='verified'?'discover':'friends');
        var source=p.what==='verified'?asContacts(pool('discover')):asContacts(pool('friends'));
        var filtered=source.filter(function(x){return p.what==='verified'?!!x.user.isVerified:p.what==='online-friends'?String(x.user.status||'').toLowerCase()==='online':String(x.user.status||'').toLowerCase()==='offline';});
        var desc=p.what==='verified'?'verified users':p.what==='online-friends'?'friends online':'friends offline';
        await say(filtered.length?'There are '+filtered.length+' '+desc+': '+filtered.slice(0,10).map(function(x){return x.name;}).join(', ')+'.':'I could not find any '+desc+'.',filtered.length?'Nimepata '+filtered.length+' '+desc+'.':'Sijapata '+desc+'.');return true;
      }
      if(p.what==='group-count'||p.what==='group-info'){
        await load('groups');var groups=(api().state().groups||[]);
        if(p.what==='group-count'){await say('There are '+groups.length+' discoverable groups shown.','Kuna vikundi '+groups.length+' vinavyoonekana.');return true;}
        var gm=groups.filter(function(g){return clean(g.name).toLowerCase().indexOf(String(p.name||'').toLowerCase())>=0;});
        if(gm.length!==1){await say(gm.length?'I found more than one matching group. Open Discover Groups and choose the correct one.':'I could not find that group in Discover Groups.','Sikupata kikundi hicho au kuna zaidi ya kimoja. Fungua Discover Groups.');return true;}
        var g=gm[0];await say(g.name+'. '+(g.description||'No description available.')+' '+Number(g.participantCount||g.memberCount||0)+' members. '+(g.requiresApproval?'Joining requires admin approval.':'Joining does not show an approval requirement.'),g.name+'. '+Number(g.participantCount||g.memberCount||0)+' wanachama.');return true;
      }
      if (p.what === 'friends' || p.what === 'requests' || p.what === 'sent') {
        var tabName=p.what==='friends'?'friends':p.what==='requests'?'requests':'sent'; await load(tabName);
        var contacts=asContacts(pool(tabName)), heading=tabName==='friends'?'friends':tabName==='requests'?'incoming friend requests':'sent friend requests';
        if(!contacts.length){await say('You have no '+heading+'.','Huna '+heading+'.');return true;}
        await say('You have '+contacts.length+' '+heading+': '+contacts.slice(0,10).map(function(x){return x.name;}).join(', ')+(contacts.length>10?', and '+(contacts.length-10)+' more.':'.'),'Una '+heading+' '+contacts.length+': '+contacts.slice(0,10).map(function(x){return x.name;}).join(', ')+'.');return true;
      }
      if (p.what==='my-profile'||p.what==='privacy'||p.what==='followers'||p.what==='following'||p.what==='followers-count'||p.what==='following-count') {
        response=await S.request('/profile');profile=dataOf(response).profile||dataOf(response);uid=profile.id||profile.userId;
        if(p.what==='my-profile'){await say((profile.displayName||profile.username||'Your profile')+(profile.bio?'. Bio: '+profile.bio:'')+(profile.isVerified?'. Verified account.':'.'),(profile.displayName||profile.username||'Wasifu wako')+(profile.bio?'. Wasifu: '+profile.bio:''));return true;}
        if(p.what==='privacy'){var privacy=profile.privacySettings||profile.privacy||{};if(!Object.keys(privacy).length){await say('I could not read your current privacy settings. Open Settings, then Privacy, to review them.','Sikuweza kusoma mipangilio yako ya faragha. Fungua Settings kisha Privacy.');return true;}await say('Your profile privacy settings: '+Object.keys(privacy).map(function(k){return k+': '+String(privacy[k]);}).join(', ')+'.','Mipangilio yako ya faragha: '+Object.keys(privacy).map(function(k){return k+': '+String(privacy[k]);}).join(', '));return true;}
        if(!uid){await say('I could not identify your profile to load this list.','Sikuweza kutambua wasifu wako kupakia orodha hii.');return true;}
        var following=p.what.indexOf('following')===0, path='/profile/'+encodeURIComponent(uid)+(following?'/following':'/followers');
        response=await S.request(path+'?limit=100');payload=dataOf(response);var people=following?(payload.following||[]):(payload.followers||[]),total=Number(payload.total!=null?payload.total:people.length);
        if(p.what.endsWith('-count')){await say('You have '+total+(following?' people you follow.':' followers.'),'Una '+total+(following?' unaowafuata.':' wanaokufuata.'));return true;}
        await say(total?(following?'You follow ':'Your followers are ')+people.slice(0,10).map(function(x){return x.displayName||x.username||'User';}).join(', ')+(total>10?', and '+(total-10)+' more.':'.'):'There are no '+(following?'people you follow.':'followers yet.'),total?'Orodha ina watu '+total+'.':'Hakuna watu kwenye orodha hii bado.');return true;
      }
      if(p.what==='blocked'){response=await S.request('/profile/blocked/list?limit=100');var blocked=dataOf(response).blockedUsers||[];await say(blocked.length?'You have blocked '+blocked.length+' people: '+blocked.slice(0,10).map(function(x){return x.displayName||x.username||'User';}).join(', ')+'.':'You have not blocked anyone.','Umezuia watu '+blocked.length+'.');return true;}
      if(p.what==='profile-views'){await say('Profile visitor history is not reliable yet. The current server endpoint returns placeholder data, so I will not invent visitors or view counts.','Historia ya waliotembelea wasifu haipatikani kwa uhakika kwa sasa.');return true;}
      if(p.what==='profile'){await load('discover',p.name);person=await find(p.name,'discover','I could not find "{n}".','Sikumpata "{n}".');if(!person)return true;response=await S.request('/profile/'+encodeURIComponent(person.id));profile=dataOf(response).profile||dataOf(response);await say((profile.displayName||profile.username||person.name)+(profile.bio?'. Bio: '+profile.bio:'')+(profile.isVerified?'. Verified account.':'.'),(profile.displayName||profile.username||person.name)+(profile.bio?'. Wasifu: '+profile.bio:''));return true;}
      if(p.what==='mutual'||p.what==='person-status'||p.what==='distance'){
        await load(p.what==='distance'?'nearby':'discover',p.what==='distance'?undefined:p.name);var targetTab=p.what==='distance'?'nearby':'discover';
        if(p.what==='distance'&&!api().state().nearbyReady){await say('Enable Nearby and allow location access first. I have not accessed your location.','Washa Nearby na uruhusu eneo kwanza. Sijatumia eneo lako.');return true;}
        person=await find(p.name,targetTab,'I could not find "{n}".','Sikumpata "{n}".');if(!person)return true;
        if(p.what==='mutual'){response=await S.request('/profile/'+encodeURIComponent(person.id)+'/mutual?limit=100');payload=dataOf(response);var mutual=payload.connections||[];await say('You have '+Number(payload.total||mutual.length)+' mutual friends with '+person.name+(mutual.length?': '+mutual.slice(0,8).map(function(x){return x.displayName||x.username||'User';}).join(', '):'.'),'Una marafiki wa pamoja '+Number(payload.total||mutual.length)+' na '+person.name+'.');return true;}
        if(p.what==='distance'){var km=api().state().nearbyDistances&&api().state().nearbyDistances.get(Number(person.id));await say(km!=null?person.name+' is about '+km+' kilometres away.':'I could not find a distance for '+person.name+'. Enable Nearby and allow location access first.','Sikuweza kupata umbali wa '+person.name+'. Washa Nearby na ruhusu eneo kwanza.');return true;}
        var status=person.user.status||'unknown';await say(person.name+' is '+status+'. I will not read last-seen details because this endpoint does not expose a verified per-user last-seen privacy permission.',person.name+' yuko '+(status==='online'?'mtandaoni':status==='offline'?'nje ya mtandao':'hali isiyojulikana')+'.');return true;
      }
      return false;
    }
    if(p.type==='social-action'){
      if(!p.name)return false;await load('discover',p.name);var target=await find(p.name,'discover','I could not find "{n}". Nothing was changed.','Sikumpata "{n}". Hakuna kilichobadilishwa.');if(!target)return true;
      var action=p.what,verb=action==='follow'?'Follow':action==='unfollow'?'Unfollow':action==='block'?'Block':action==='unblock'?'Unblock':'Report';
      if(!(await confirmYes(verb+' '+target.name+'?', 'Yes, '+action))){await say('Cancelled. Nothing was changed.','Imeghairiwa. Hakuna kilichobadilishwa.');return true;}
      try{
        if(action==='follow')await S.request('/profile/'+encodeURIComponent(target.id)+'/follow',{method:'POST'});
        else if(action==='unfollow')await S.request('/profile/'+encodeURIComponent(target.id)+'/follow',{method:'DELETE'});
        else if(action==='block')await S.request('/profile/'+encodeURIComponent(target.id)+'/block',{method:'POST',body:{}});
        else if(action==='unblock')await S.request('/profile/'+encodeURIComponent(target.id)+'/block',{method:'DELETE'});
        else{var rr=await R.capture({mode:'dictation',title:T('Report reason','Sababu ya kuripoti'),prompt:T('Why are you reporting this account?','Kwa nini unaripoti akaunti hii?')});if(!rr||rr.cancelled||!clean(rr.transcript)){await say('Report cancelled. No report was sent.','Ripoti imeghairiwa.');return true;}await S.request('/profile/'+encodeURIComponent(target.id)+'/report',{method:'POST',body:{reason:clean(rr.transcript).slice(0,80),description:clean(rr.transcript).slice(0,500)}});}
        await say(action==='report'?'Your report was submitted.':target.name+' was '+(action==='follow'?'followed':action==='unfollow'?'unfollowed':action==='block'?'blocked':'unblocked')+'.',action==='report'?'Ripoti yako imetumwa.':target.name+' ameshughulikiwa.');
      }catch(e){await fail(e);}return true;
    }
    if (p.type === 'tab') { await load(p.tab); V.audit('friends.tab', Object.assign({ outcome: 'executed' }, meta)); var l = TAB_LABEL[p.tab];
      if (p.tab === 'nearby') return say('Opening Nearby. Tap Enable Nearby to allow location.', 'Inafungua Karibu. Bonyeza Washa Karibu kuruhusu eneo.'), true;
      return say('Showing ' + l[0] + '.', 'Inaonyesha ' + l[1] + '.'), true; }
    if (p.type === 'refresh') { await load(api().state().tab); await say('Updated.', 'Imesasishwa.'); return true; }
    if (p.type === 'search') {
      if (!p.query) return false; var box = root.document.getElementById('search'); if (box) box.value = p.query;
      await load('discover', p.query); var n = pool('discover').length; V.audit('friends.search', Object.assign({ outcome: 'executed' }, meta));
      await say(n ? 'Found ' + n + (n === 1 ? ' person' : ' people') + ' for ' + p.query + '.' : 'No one found for ' + p.query + '.', n ? 'Nimepata watu ' + n + ' kwa ' + p.query + '.' : 'Hakuna aliyepatikana kwa ' + p.query + '.'); return true;
    }
    if ((p.type === 'count' || p.type === 'read') && p.what === 'sent') {   // FIX ("show sent requests" read out the friends list)  // FIX: "how many sent requests" used to be counted as incoming requests
      await load('sent'); var sentList = asContacts(pool('sent')), sentN = sentList.length;
      if (!sentN) { await say('You have no sent friend requests waiting.', 'Huna maombi ya urafiki uliyotuma yanayosubiri.'); return true; }
      var sentWho = sentList.slice(0, 5).map(function (x) { return x.name; }).join(', ');
      await say('You have ' + sentN + ' sent friend request' + (sentN === 1 ? '' : 's') + ' waiting: ' + sentWho + (sentN > 5 ? ', and ' + (sentN - 5) + ' more' : '') + '.', 'Una maombi ' + sentN + ' ya urafiki uliyotuma yanayosubiri: ' + sentWho + '.'); return true;
    }
    if (p.type === 'count-both') {
      var fc = await friendsTotal(), sc2 = await suggestionsTotal();
      var enF = 'You have ' + fc + ' friend' + (fc === 1 ? '' : 's'), swF = 'Una marafiki ' + fc;
      if (sc2 == null) { await say(enF + '. I could not load your suggestions right now.', swF + '. Sikuweza kupakia mapendekezo sasa hivi.'); return true; }
      await say(enF + ' and ' + sc2 + ' friend suggestion' + (sc2 === 1 ? '' : 's') + '. Suggestions are people who are not your friends yet.', swF + ' na mapendekezo ' + sc2 + ' ya marafiki ambao bado si marafiki wako.'); return true;
    }
    if (p.type === 'count' && p.what === 'friends' && !p.names) {
      var only = await friendsTotal(); await say('You have ' + only + ' friend' + (only === 1 ? '' : 's') + '.', 'Una marafiki ' + only + '.'); return true;
    }
    if (p.type === 'count' || p.type === 'read') {
      await load(p.what === 'requests' ? 'requests' : 'friends'); var list = asContacts(pool(p.what === 'requests' ? 'requests' : 'friends')), c = list.length;
      if (p.type === 'count' && p.names && p.what === 'requests') {
        if (!c) { await say('You have no pending friend requests.', 'Huna maombi ya urafiki yanayosubiri.'); return true; }
        var who = list.slice(0, 5).map(function (x) { return x.name; }).join(', ');
        await say('Yes, you have ' + c + ' pending friend request' + (c === 1 ? '' : 's') + ': ' + who + (c > 5 ? ', and ' + (c - 5) + ' more' : '') + '. Say accept followed by a name to accept.', 'Ndiyo, una maombi ' + c + ' ya urafiki yanayosubiri: ' + who + (c > 5 ? ', na wengine ' + (c - 5) : '') + '. Sema kubali ikifuatiwa na jina kukubali.'); return true;
      }
      if (p.type === 'count') { await say('You have ' + c + (p.what === 'requests' ? ' pending friend request' : ' friend') + (c === 1 ? '.' : 's.'), 'Una ' + (p.what === 'requests' ? 'maombi ' : 'marafiki ') + c + '.'); return true; }
      if (!c) { await say(p.what === 'requests' ? 'You have no pending requests.' : 'You have no friends yet.', p.what === 'requests' ? 'Huna maombi yanayosubiri.' : 'Bado huna marafiki.'); return true; }
      var names = list.slice(0, 10).map(function (x) { return x.name; }).join(', '); await say(names + (c > 10 ? ', and ' + (c - 10) + ' more.' : '.'), names + (c > 10 ? ', na wengine ' + (c - 10) + '.' : '.')); return true;
    }
    if (p.type === 'add') {
      if (!p.name) return false; await load('discover', p.name);
      var u = await find(p.name, 'discover', 'I could not find "{n}" to add. Nothing was sent.', 'Sikumpata "{n}" kumwongeza. Hakuna kilichotumwa.'); if (!u) return true;
      var rel = u.user.relationship || {};
      if (rel.status === 'accepted') { await say(u.name + ' is already your friend.', u.name + ' tayari ni rafiki yako.'); return true; }
      if (rel.status === 'pending') { await say(rel.direction === 'incoming' ? u.name + ' has already sent you a request. Say accept ' + u.name + '.' : 'There is already a pending request with ' + u.name + '.', 'Tayari kuna ombi linalosubiri na ' + u.name + '.'); return true; }
      if (!(await confirmYes(T('Send a friend request to ', 'Tuma ombi la urafiki kwa ') + u.name + '?', T('Yes, send', 'Ndiyo, tuma')))) { await say('Cancelled. Nothing was sent.', 'Imeghairiwa. Hakuna kilichotumwa.'); return true; }
      try { await S.send(u.id); V.audit('friends.add', Object.assign({ outcome: 'executed' }, meta)); await say('Friend request sent to ' + u.name + '.', 'Ombi la urafiki limetumwa kwa ' + u.name + '.'); } catch (e) { V.audit('friends.add', Object.assign({ outcome: 'error' }, meta)); await fail(e); }
      return true;
    }
    if (p.type === 'accept-all') {
      await load('requests'); var rl = pool('requests').filter(function (u) { return u && u.relationship && u.relationship.requestId; });
      if (!rl.length) { await say('You have no pending friend requests.', 'Huna maombi ya urafiki yanayosubiri.'); return true; }
      if (!(await confirmYes(T('Accept all ' + rl.length + ' friend request' + (rl.length === 1 ? '' : 's') + '?', 'Kubali maombi yote ' + rl.length + ' ya urafiki?'), T('Yes, accept all', 'Ndiyo, kubali yote')))) { await say('Cancelled. Nothing was accepted.', 'Imeghairiwa. Hakuna kilichokubaliwa.'); return true; }
      var okN = 0, badN = 0; for (var ai = 0; ai < rl.length; ai++) { try { await S.accept(rl[ai].relationship.requestId); okN++; } catch (_) { badN++; } }
      V.audit('friends.accept-all', Object.assign({ outcome: badN ? 'partial' : 'executed', count: okN }, meta)); await load('requests');
      await say(badN ? 'Accepted ' + okN + ', but ' + badN + ' failed.' : 'Accepted ' + okN + ' friend request' + (okN === 1 ? '.' : 's.'), badN ? 'Nimekubali ' + okN + ', lakini ' + badN + ' vimeshindwa.' : 'Nimekubali maombi ' + okN + '.'); return true;
    }
    if (p.type === 'chip') { await load('discover'); var chip = root.document.getElementById(p.chip); if (!chip) return false; chip.click(); await say(p.chip === 'suggest' ? 'Showing suggested people.' : 'Showing all people.', p.chip === 'suggest' ? 'Inaonyesha watu wanaopendekezwa.' : 'Inaonyesha watu wote.'); return true; }
    if (p.type === 'join-group') {
      if (!p.name) return false; await load('groups'); var gs = ((api().state().groups) || []).filter(function (g) { return g && clean(g.name).toLowerCase().indexOf(p.name.toLowerCase()) >= 0; });
      if (!gs.length) { await say('I could not find a group called "' + p.name + '" to join.', 'Sikupata kikundi kinachoitwa "' + p.name + '" cha kujiunga.'); return true; }
      if (gs.length > 1) { var gi = await UI.choose({ title: T('Which group?', 'Kikundi kipi?'), options: gs.slice(0, 4).map(function (g) { return { label: g.name, sub: (g.participantCount || 0) + ' members' }; }), voiceAnswer: ask(T('Say the number.', 'Sema namba.')) }); if (gi < 0) { await say('Cancelled.', 'Imeghairiwa.'); return true; } gs = [gs[gi]]; }
      var g0 = gs[0]; if (!(await confirmYes(T('Join the group ' + g0.name + '?' + (g0.requiresApproval ? ' An admin must approve you.' : ''), 'Jiunge na kikundi ' + g0.name + '?' + (g0.requiresApproval ? ' Msimamizi lazima akukubali.' : '')), T('Yes, join', 'Ndiyo, jiunge')))) { await say('Cancelled. You did not join.', 'Imeghairiwa. Hukujiunga.'); return true; }
      var jb = root.document.querySelector('[data-group-join="' + String(g0.id).replace(/"/g, '') + '"]'); if (!jb) { await say('I could not find the Join button.', 'Sikuona kitufe cha Jiunge.'); return true; }
      jb.click(); await new Promise(function (r) { setTimeout(r, 900); }); V.audit('friends.join-group', Object.assign({ outcome: 'executed' }, meta));
      await say('Join requested for ' + g0.name + '. Check the screen for the result.', 'Ombi la kujiunga na ' + g0.name + ' limetumwa. Angalia skrini kwa matokeo.'); return true;
    }
    if (p.type === 'accept' || p.type === 'decline') {
      if (!p.name) return false; await load('requests');
      var r = await find(p.name, 'requests', 'I could not find a request from "{n}".', 'Sikupata ombi kutoka kwa "{n}".'); if (!r) return true; var id = r.user.relationship && r.user.relationship.requestId;
      if (!id) { await say('That request cannot be changed right now.', 'Ombi hilo haliwezi kubadilishwa sasa.'); return true; }
      if (p.type === 'decline' && !(await confirmYes(T('Decline the request from ', 'Kataa ombi kutoka kwa ') + r.name + '?', T('Yes, decline', 'Ndiyo, kataa')))) { await say('Cancelled.', 'Imeghairiwa.'); return true; }
      try { if (p.type === 'accept') await S.accept(id); else await S.reject(id); V.audit('friends.' + p.type, Object.assign({ outcome: 'executed' }, meta)); await say(p.type === 'accept' ? r.name + ' is now your friend.' : 'Declined the request from ' + r.name + '.', p.type === 'accept' ? r.name + ' sasa ni rafiki yako.' : 'Umekataa ombi la ' + r.name + '.'); } catch (e) { V.audit('friends.' + p.type, Object.assign({ outcome: 'error' }, meta)); await fail(e); }
      return true;
    }
    if (p.type === 'cancel') {
      if (!p.name) return false; await load('sent');
      var o = await find(p.name, 'sent', 'I could not find a sent request to "{n}".', 'Sikupata ombi lililotumwa kwa "{n}".'); if (!o) return true; var oid = o.user.relationship && o.user.relationship.requestId; if (!oid) return true;
      try { await S.cancel(oid); V.audit('friends.cancel', Object.assign({ outcome: 'executed' }, meta)); await say('Request to ' + o.name + ' cancelled.', 'Ombi kwa ' + o.name + ' limeghairiwa.'); } catch (e) { await fail(e); }
      return true;
    }
    if (p.type === 'remove') {
      if (!p.name) return false; await load('friends');
      var f = await find(p.name, 'friends', 'I could not find "{n}" in your friends. Nobody was removed.', 'Sikumpata "{n}" kwenye marafiki zako. Hakuna aliyeondolewa.'); if (!f) return true;
      if (!(await confirmYes(T('Remove ', 'Ondoa ') + f.name + T(' from your friends?', ' kwenye marafiki zako?'), T('Yes, remove', 'Ndiyo, ondoa')))) { await say('Cancelled. ' + f.name + ' is still your friend.', 'Imeghairiwa. ' + f.name + ' bado ni rafiki yako.'); return true; }
      try { await S.remove(f.id); V.audit('friends.remove', Object.assign({ outcome: 'executed' }, meta)); await say(f.name + ' was removed from your friends.', f.name + ' ameondolewa kwenye marafiki zako.'); } catch (e) { V.audit('friends.remove', Object.assign({ outcome: 'error' }, meta)); await fail(e); }
      return true;
    }
    return false;
  }

  // Intent from the shell (or the local engine when friend.html is opened on its own). Returns true only if it handled the words.
  function onIntent(payload) {
    if (!payload || payload.mode === 'probe') return false;                 // the shell's contact look-up belongs to Messenger
    var p = parse(payload.transcript); if (!p) return false;
    if (busy) return say('One moment, still working on the last request.', 'Subiri kidogo, bado nashughulikia ombi lililopita.').then(function () { return true; });
    busy = true;
    return run(p, payload.lang).then(function (ok) { busy = false; return ok; }, function (e) { busy = false; return fail(e).then(function () { return true; }); });
  }

  function init() { if (!V || !UI || !R) return false; R.onIntent(onIntent); return true; }
  root.NecpraVoiceFriends = { init: init, parse: parse, _onIntent: onIntent };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NecpraVoiceFriends;
})(typeof window !== 'undefined' ? window : globalThis);
