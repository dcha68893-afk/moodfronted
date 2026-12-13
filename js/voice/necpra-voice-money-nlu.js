/*! NECPRA Voice Money NLU (pure). Matches current Wallet, Savings Goals, Circles, Requests, Airtime & Data and Activity.
 *  Understanding only. Commands open existing screens/forms; transfers are prepared for on-screen review and never executed by voice. */
(function (root) {
  'use strict';
  var S = root.NecpraVoiceSalesNLU || (typeof require === 'function' ? (function () { try { return require('./necpra-voice-sales-nlu.js'); } catch (_) { return null; } })() : null);
  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function norm(t) { return clean(t).replace(/(\d),(\d{3})/g, '$1$2').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/m[\s-]?pesa/g, 'mpesa').replace(/[^a-z0-9@\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
  var DIG = { zero: 0, oh: 0, o: 0, sifuri: 0, one: 1, moja: 1, two: 2, mbili: 2, three: 3, tatu: 3, four: 4, nne: 4, five: 5, tano: 5, six: 6, sita: 6, seven: 7, saba: 7, eight: 8, nane: 8, nine: 9, tisa: 9 };
  var ROLE = /^(supplier|suppliers|customer|client|friend|brother|sister|mother|father|mum|mom|dad|wife|husband|landlord|boss|driver|mtu|muuzaji|mteja|rafiki|mama|baba)$/;

  // "zero seven one two three four five six seven eight" or "0712 345 678" -> "0712345678"
  function spokenPhone(text) {
    var t = norm(text).split(' '), best = '', cur = '';
    t.forEach(function (w) { if (/^\d+$/.test(w)) cur += w; else if (w in DIG && w !== 'o' && w !== 'oh' || (w === 'o' || w === 'oh') && cur) cur += DIG[w]; else { if (cur.length > best.length) best = cur; cur = ''; } });
    if (cur.length > best.length) best = cur; return /^(0|254|\+?254)\d{8,11}$/.test(best) || /^0\d{9}$/.test(best) ? best : '';
  }
  function amountOf(text) { if (!S) return null; var a = S.parseQuantityAnswer(text.replace(/\b(to|kwa)\b.*$/i, '')); return a ? (a.amount != null ? a.amount : a.qty) : null; }

  // Words that turn a request into a command ("I want to send money", "nataka kutuma pesa", "please", "can you").
  var LEAD = /^(?:(?:please|pls|tafadhali|kindly|hey|ok|okay|now)\s+)*(?:(?:can|could|would|will) you\s+|i (?:want|need|would like|d like|wanna|have) to\s+|i (?:want|need)\s+|i d like to\s+|let me\s+|help me\s+|nataka kuweza kuona\s+|nataka kuona\s+|nataka kuweza\s+|nataka\s+|naomba\s+|nitaka\s+|ningependa\s+|niwezeshe\s+|nisaidie\s+)?/;
  var QWORD = /^(?:how|why|what|where|when|which|who|can|could|do|does|did|is|are|will|should|nawezaje|ninawezaje|naweza|je|kwa nini|nini|wapi|lini|nifanyeje|inawezekana|ni nini|nini kinatokea)\b|\b(?:how (?:do|does|can|could|to|would|long|come)|what (?:is|are|does|happens|if)|where (?:do|can|is|are)|can i|can someone|can people|can a|can the|does the|do i|is it|is there|are there|is a|is my|inafanya kazi|inafanyaje|yanafanyaje|vipi|ni nini|nini maana)\b/;
  var NAVV = '(?:open|go to|goto|go|show|show me|view|see|take me to|switch to|bring up|fungua|nenda kwa|nenda|nionyeshe|onyesha|nipeleke|enda|tazama|angalia)';
  var MONEYW = /\b(?:money|pesa|wallet|pochi|mpesa|m pesa|balance|salio|payment|payments|malipo|chama|circle|circles|vikundi|kikundi|goal|goals|akiba|malengo|lengo|savings?|airtime|bundles?|bando|transfers?|withdraw\w*|deposits?|transactions?|miamala|contribut\w*|michango|mchango)\b/;

  function parse(input, opts) {
    opts = opts || {};
    var here = !!opts.here;
    var raw = clean(input).replace(/[.!?]+$/, ''), s0 = norm(raw), m;
    var s = s0.replace(LEAD, '').trim(); if (!s) s = s0;
    var wantCmd = s !== s0;               // "i want to ..." / "nataka ..." / "please ..."
    var isQ = QWORD.test(s0) && !/^(?:please )?(?:open|show|go to|fungua|nionyeshe)\b/.test(s0);
    var hasMoney = MONEYW.test(s);
    // prepared transfer (never executed here): "send 500 to john", "pay john 1000", "tuma john 1000", "lipa 500 kwa mama"
    if (!/\b(message|text|ujumbe|chat)\b/.test(s)) {
      if ((m = /^(?:prepare|make|send|pay|lipa|tuma|do|set up|transfer|send out|nataka kutuma|nataka kulipa|kutuma|kulipa)\s+(?:a\s+)?(?:payment\s+of\s+|malipo ya\s+)?(.+?)\s+(?:to|kwa)\s+(?:my\s+|the\s+)?(.+)$/.exec(s))) {
        var amt = amountOf(m[1]); if (amt && amt > 0) {
          var phone = spokenPhone(m[2]), who = clean(m[2].replace(/\b(please|tafadhali)\b/g, '')), role = !phone && who.split(' ').length <= 2 && ROLE.test(who.split(' ')[0]);
          return { type: 'prepare_transfer', amount: amt, to: phone || (role ? '' : who.replace(/^@/, '').replace(/\s+/g, '').length ? who : ''), toLabel: who, needsRecipient: !phone && role };
        }
      }
      // name first: "pay john 1000", "send john 1,000", "tuma john 1000", "lipa mama 500"
      if ((m = /^(?:send|pay|lipa|tuma|transfer)\s+([a-z@][a-z0-9_@.]*(?:\s[a-z][a-z0-9_]*)?)\s+(?:ksh\s*|kes\s*)?(\d+(?:\.\d+)?)(?:\s*(?:ksh|kes|shillings?|bob))?$/.exec(s)) && !/^(?:money|pesa|cash|some|airtime|data)$/.test(m[1])) {
        var who2 = clean(m[1]), role2 = who2.split(' ').length <= 2 && ROLE.test(who2.split(' ')[0]);
        return { type: 'prepare_transfer', amount: Number(m[2]), to: role2 ? '' : who2, toLabel: who2, needsRecipient: role2 };
      }
    }
    var T = function (re) { return re.test(s); };
    // ---- Built-in Money feature questions. Specific explanations are checked before summary/navigation intents.
    var aboutOffline = T(/\b(offline|no internet|without internet|no network|mtandao|bila internet|bila mtandao|queued|queue|save (?:a |the )?payment for later|for later)\b/);
    if (aboutOffline && (hasMoney || here)) return { type: 'help', topic: 'offline' };
    if (T(/\b(request proof|proof that|owe someone|scam|scams|fraud|fraudster|pin|otp|one time|password|safe|safely|unsafe|security|secure|usalama|salama|nenosiri|steal|stolen|hack|hacked|hackers?|stranger|suspicious|trust)\b/) &&
        (hasMoney || T(/\b(request|requests|ombi|maombi)\b/) || here)) return { type: 'help', topic: 'security' };
    if (T(/\b(freeze|frozen|unfreeze|locked|lock|blocked|imefungwa|wallet security)\b/) && (T(/\b(wallet|account|pochi|akaunti)\b/) || here)) return { type: 'help', topic: 'frozen' };
    if (T(/\b(fee|fees|charge|charges|cost|costs|limit|limits|maximum|minimum|max|min|how much can|daily limit|ada|kikomo|vikomo|gharama)\b/) && (hasMoney || here) && !T(/\b(goal|goals|chama|circle|airtime|bundle)\b/)) return { type: 'help', topic: 'fees' };
    // feature nouns win over the generic money verbs ("how do I add money to a goal" is about Savings Goals)
    var isQuant = /^(?:how much|how many|how are|which|am i in|am i in any|do i have|are there any|is anything|is there any|what did i|what do i (?:still )?(?:owe|have|save)|what is (?:left|outstanding|the progress)|what are my|what is the progress|next contribution|what contribution|which contribution|nina|niko|nimehifadhi|nimechangia|kiasi|idadi|kuna)\b/.test(s0) && !/\bhow (?:do|does|can|could|to|would)\b|\bwork\b/.test(s0) && !/\b(?:charges?|fees?|cost|limit|limits)\b/.test(s0);
    if ((isQ && !isQuant) || wantCmd && /\b(how|work)\b/.test(s)) {
      if (T(/\b(airtime|bundles?|bando|data bundles?|buy data|kununua data|muda wa maongezi|kununua airtime)\b/)) return { type: 'help', topic: 'airtime' };
      if (T(/\b(goal|goals|lengo|malengo|akiba|saving|savings|kuweka akiba)\b/)) return { type: 'help', topic: 'goals' };
      if (T(/\b(chama|chamas|money circles?|circles?|contribution|contributions|mchango|michango|rotation|payouts?|pot|receiving account|vikundi|kikundi|invite members|add members)\b/)) return { type: 'help', topic: 'chama' };
      if (T(/\b(receipt|receipts|reference|pending|failed|reversed|processing|status of a transaction|miamala|risiti|my transactions|a transaction|transaction receipt|activity)\b/)) return { type: 'help', topic: 'activity' };
      if (T(/\b(payment requests?|money requests?|a request|requests?|ask someone to pay|ask someone for money|pay for someone|omba pesa|kuomba pesa|maombi ya malipo)\b/)) return { type: 'help', topic: 'requests' };
      if (T(/\b(withdraw|withdrawal|withdrawals|withdrawing|cash out|to mpesa|toa pesa|kutoa pesa|money out|get my money out|take money out)\b/)) return { type: 'help', topic: 'withdraw' };
      if (T(/\b(add money|adding money|deposit|deposits|top ?up|topup|fund my wallet|fund the wallet|fund wallet|load money|load my wallet|put money|ongeza pesa|kuongeza pesa|weka pesa|kuweka pesa|mpesa deposit)\b/)) return { type: 'help', topic: 'add-money' };
      if (T(/\b(receive money|receiving money|get paid|someone pay me|people pay me|pay me|people send me|send me money|username|pokea pesa|kupokea pesa|receive wallet money|how can someone pay|how can people pay)\b/)) return { type: 'help', topic: 'receive' };
      if (T(/\b(send money|sending money|send wallet money|transfer|transfers|tuma pesa|kutuma pesa|pay someone|pay a friend|recipient|mpokeaji|send money to|send to)\b/)) return { type: 'help', topic: 'send-money' };
      if (T(/\bmpesa\b/)) return { type: 'help', topic: 'add-money' };
    }
    // ---- Read-only questions about the user's own figures (checked before form-opening commands)
    var asksAmount = T(/\b(how much|how many|what is|what are|what s|what did|what do|tell me|read|check|show|list|which|nina|nimepata|nimepokea|nimetumia|nimehifadhi|nimechangia|kiasi|ngapi|vingapi|idadi|number of|count|total|my)\b/);
    if (!isQ || asksAmount || isQuant) {
      if (T(/\b(chamas?|circles?|money circles?|vikundi|kikundi|kikundi changu|michango|mchango)\b/)) {
        if (T(/\b(outstanding|still owe|owe|balance due|remaining|left to reach|left for|bado|deni|nadaiwa|unpaid|due|next contribution|inayodaiwa|kinachodaiwa|yanayodaiwa|target)\b/)) return { type: 'chama_outstanding' };
        if (T(/\b(contribut\w*|michango|mchango|nimechangia)\b/) && T(/\b(month|mwezi)\b/)) return { type: 'chama_month' };
        if (T(/\b(how many|number of|count|idadi|ngapi|vingapi|which|list|am i in|do i have|belong|niko|nina|any chama|any circle)\b/) && !T(/\b(new|create|start|set up|make|add a|unda|anza|mpya)\b/)) return { type: 'chama_count' };
      }
      if (T(/\b(contribut\w*|michango|mchango)\b/) && T(/\b(due|owe|outstanding|unpaid|next|inayodaiwa|kinachodaiwa|yanayodaiwa)\b/) && (here || hasMoney)) return { type: 'chama_outstanding' };
      if (T(/\b(nimechangia|contribut\w*)\b/) && T(/\b(month|mwezi)\b/) && (here || hasMoney)) return { type: 'chama_month' };
      if (T(/\b(pending|waiting|incoming|outgoing|how many|any|kuna|ngapi|yanasubiri|zinazosubiri|yanayosubiri|bado|do i have|are there|my|yangu)\b/) && T(/\b(payment requests?|money requests?|requests?|maombi)\b/) && !T(/\b(new|create|make|send|omba pesa|unda|ask|mpya|friend|friends)\b/) && !(wantCmd && !T(/\b(how many|pending|waiting)\b/)) && !T(new RegExp('^' + NAVV + '\\s'))) return { type: 'requests_pending' };
      if (T(/\b(goals?|funds?|savings?|save|saved|akiba|malengo|lengo|nimehifadhi)\b/) && (T(/\b(how much|how are|progress|doing|nimehifadhi|kiasi|ngapi|my savings|my goals|akiba yangu|malengo yangu|how did|did i save|have i saved|status|saved)\b/) || /^(?:my|yangu)\b/.test(s) || /\b(yangu)$/.test(s)) && !T(/\b(new|create|open|start|unda|anza|fungua|add a|make|set a|jipya|how do|how does)\b/)) return { type: 'goals' };
      if (T(/\b(spent|spend|spending|monthly|matumizi|nimetumia|went out|used)\b/) && (here || hasMoney || T(/\b(today|leo|month|mwezi)\b/))) return { type: 'spent', period: T(/\b(month|monthly|mwezi)\b/) ? 'month' : 'today' };
      if (T(/\b(received|receive|got|get|came in|nimepokea|nimepata|income|earned|kupokea)\b/) && T(/\b(how much|total|kiasi|ngapi|what did|did i|have i|nimepokea|nimepata)\b/) && (here || hasMoney || T(/\b(month|mwezi)\b/)) && !T(/\b(how do|how can|how to|nawezaje)\b/)) return { type: 'received' };
      if (T(/\b(transactions?|miamala|muamala|payments)\b/) && (T(/\b(latest|recent|last|my|yangu|za hivi karibuni|za mwisho|read|list|show|tell me|what are|what were|nionyeshe)\b/)) && !T(/\b(charges?|fees?|how do|where is|what does|mean|receipt|failed|pending|reversed|status)\b/)) return { type: 'transactions' };
      if (T(/\b(balance|salio)\b/) || T(/\bhow much (?:money |cash )?(?:do i have|have i got|is (?:in|on) my (?:wallet|account|pochi))\b|\bwhat s in my (?:wallet|account)\b|\bwhat is in my (?:wallet|account)\b|\bnina pesa ngapi\b|\b(?:pochi|wallet) (?:yangu )?(?:ina|has) (?:pesa )?(?:ngapi|how much)\b|\bdo i have (?:any |enough )?(?:money |cash )?(?:in my (?:wallet|account|pochi))?\b(?=.*\b(?:money|cash|wallet|enough)\b)/)) return { type: 'balance' };
    }
    // ---- Current Money-screen actions. These only open existing forms; they never submit a payment.
    var cmd = s.replace(/^(?:the|my)\s+/, '');
    var short = s.split(' ').length <= 8;
    if (!isQ && short && !/\b(message|messages|text|ujumbe|chat|email|order|friend|friends|marafiki)\b/.test(s)) {
      var ACT = [
        ['withdraw', /\b(?:withdraw|cash out|toa pesa|kutoa pesa|take (?:my )?money out|get my money out|send money to my mpesa|to my mpesa)\b/],
        ['newRequest', /\b(?:request money|request payment|ask (?:someone|a person|him|her|them) (?:to pay|for money)|ask for money|omba pesa|kuomba pesa|pay for someone|payment request|money request|ombi la malipo|ombi jipya)\b/],
        ['newGoal', /\b(?:new|create|add|make|set|start|open new|unda|anza|jipya|kuunda)\b.*\b(?:savings? goals?|goals?|lengo)\b|\bsave for\b|\bstart saving\b|\b(?:savings? goal|lengo la akiba) (?:mpya|jipya)\b|\blengo jipya\b/],
        ['newCircle', /\b(?:new|create|add|make|set up|start|unda|anza|kuunda|mpya)\b.*\b(?:chama|chamas|money circles?|circles?)\b|\bchama mpya\b/],
        ['addMoney', /\b(?:add money|top ?up(?: my)?(?: wallet)?|deposit(?: money)?|fund (?:my|the) wallet|load (?:my|the) wallet|put money (?:in|into) (?:my )?wallet|ongeza pesa|kuongeza pesa|weka pesa|kuweka pesa)\b/],
        ['receive', /\b(?:receive money|receive|get payment details|payment details|receive details|pokea pesa|kupokea pesa|my username|my receive details)\b/],
        ['sendMoney', /\b(?:send money|transfer money|transfer|send cash|send some money|tuma pesa|kutuma pesa|kutuma|start a transfer|open transfer)\b/]
      ];
      if (!/\b(?:airtime|bando|bundles?|data)\b/.test(s)) for (var ai = 0; ai < ACT.length; ai++) if (ACT[ai][1].test(s) && !/^(?:open|go to|show|fungua|nenda kwa)\s+(?:my\s+)?(?:savings?(?: goals?)?|goals?|chama|circles?|payment requests?|requests?|wallet|activity)$/.test(cmd)  && !(ACT[ai][0] === 'sendMoney' && /\b(?:my|the)\s+(?:payments?|transactions?)\b/.test(s))) return { type: 'action', action: ACT[ai][0] };
    }
    // ---- Tab navigation
    var TAB = [['airtime', /\b(airtime|data|bundles?|bando|muda wa maongezi)\b/], ['circles', /\b(chama|chamas|circles?|money circles?|vikundi|kikundi|michango)\b/], ['goals', /\b(savings?( goals?)?|goals?|akiba|malengo)\b/], ['requests', /\b(payment requests?|requests?|maombi)\b/], ['activity', /\b(activity|shughuli)\b/], ['wallet', /\b(wallet|pochi)\b/]];
    if ((m = new RegExp('^(?:' + NAVV + ')\\s+(?:the\\s+)?(?:my\\s+)?(.+?)(?:\\s+(?:page|screen|tab))?$').exec(s)) && m[1].split(' ').length <= 5) for (var i = 0; i < TAB.length; i++) if (TAB[i][1].test(m[1])) return { type: 'tab', tab: TAB[i][0] };
    if (/\b(buy|kununua|nunua|nataka kununua)\b/.test(s) && /\b(airtime|bando|bundles?|data|muda wa maongezi)\b/.test(s) && !isQ) return { type: 'tab', tab: 'airtime' };
    if (here && s.split(' ').length <= 3) for (var k = 0; k < TAB.length; k++) if (TAB[k][1].test(s) && !/^(?:my|yangu)\b/.test(s)) return { type: 'tab', tab: TAB[k][0] };
    return null;
  }
  var api = { parse: parse, spokenPhone: spokenPhone };
  root.NecpraVoiceMoneyNLU = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
