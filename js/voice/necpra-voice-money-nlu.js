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

  function parse(input) {
    var raw = clean(input).replace(/[.!?]+$/, ''), s = norm(raw), m;
    // prepared transfer (never executed here)
    if ((m = /^(?:please\s+)?(?:prepare|make|send|pay|lipa|tuma|do|set up|i want to send|i want to pay|nataka kutuma|nataka kulipa)\s+(?:a\s+)?(?:payment\s+of\s+|malipo ya\s+)?(.+?)\s+(?:to|kwa)\s+(?:my\s+|the\s+)?(.+)$/.exec(s)) && !/\b(message|text|ujumbe)\b/.test(s)) {
      var amt = amountOf(m[1]); if (amt && amt > 0) {
        var phone = spokenPhone(m[2]), who = clean(m[2].replace(/\b(please|tafadhali)\b/g, '')), role = !phone && who.split(' ').length <= 2 && ROLE.test(who.split(' ')[0]);
        return { type: 'prepare_transfer', amount: amt, to: phone || (role ? '' : who.replace(/^@/, '').replace(/\s+/g, '').length ? (/^@/.test(who) ? who : who) : ''), toLabel: who, needsRecipient: !phone && role };
      }
    }
    // Built-in Money feature questions. Specific explanations are checked before summary/navigation intents.
    if (/(offline|no internet|without internet|mtandao|bila internet)/.test(s) && /(money|wallet|payment|send|transfer|pesa|pochi|malipo|tuma)/.test(s)) return { type: 'help', topic: 'offline' };
    if (/(request proof|proof that|owe someone|is a request|scam|fraud|pin|otp|one time|password|safe|security|usalama|nenosiri)/.test(s) &&
        /(wallet|money|mpesa|request|pesa|pochi|chama|circle|payment|malipo|pin|otp|password|scam|fraud|usalama)/.test(s)) return { type: 'help', topic: 'security' };
    if (/(fee|fees|charge|charges|cost|limit|maximum|minimum|how much can|daily limit|ada|kikomo)/.test(s) && /(send|transfer|withdraw|wallet|money|tuma|toa|pesa|malipo)/.test(s)) return { type: 'help', topic: 'fees' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana)/.test(s) && /(withdraw|cash out|to mpesa|toa pesa)/.test(s)) return { type: 'help', topic: 'withdraw' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana)/.test(s) && /(add money|deposit|top ?up|mpesa|ongeza pesa|weka pesa)/.test(s)) return { type: 'help', topic: 'add-money' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana|in?afanya kazi vipi)/.test(s) && /(send money|transfer|tuma pesa|pay someone|recipient|mpokeaji)/.test(s)) return { type: 'help', topic: 'send-money' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana|in?afanya kazi vipi)/.test(s) && /(receive money|get paid|someone pay me|pay me|username|pokea pesa)/.test(s)) return { type: 'help', topic: 'receive' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana)/.test(s) && /(transaction|receipt|reference|pending|failed|reversed|activity|miamala|risiti)/.test(s)) return { type: 'help', topic: 'activity' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana)/.test(s) && /(request|pay for someone|someone pay|omba pesa|maombi ya malipo)/.test(s)) return { type: 'help', topic: 'requests' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana|in?afanya kazi vipi)/.test(s) && /(chama|money circle|circle|contribution|mchango|michango|rotation|payout|pot|receiving account)/.test(s)) return { type: 'help', topic: 'chama' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana)/.test(s) && /(saving|savings goal|goal|akiba|lengo)/.test(s)) return { type: 'help', topic: 'goals' };
    if (/(how|why|what|can|do|does|where|when|nawezaje|ninawezaje|kwa nini|nini|je|inawezekana)/.test(s) && /(airtime|data|bundle|bundles|buy data|buy airtime|kununua data|muda wa maongezi|bando)/.test(s)) return { type: 'help', topic: 'airtime' };
    if (/(freeze|frozen|locked|imefungwa|wallet security)/.test(s)) return { type: 'help', topic: 'frozen' };
    // Current Money-screen actions. These only open existing forms; they never submit a payment.
    var ACTIONS = [
      ['addMoney', /^(?:(?:please )?(?:open|start|show|go to|fungua|nionyeshe) )?(?:add money|top up(?: my)? wallet|top up|deposit money|ongeza pesa|weka pesa)(?: screen| page)?$/],
      ['sendMoney', /^(?:(?:please )?(?:open|start|show|go to|fungua|nionyeshe) )?(?:send money|transfer money|tuma pesa)(?: screen| page)?$/],
      ['withdraw', /^(?:(?:please )?(?:open|start|show|go to|fungua|nionyeshe) )?(?:withdraw money|withdraw|toa pesa)(?: screen| page)?$/],
      ['receive', /^(?:(?:please )?(?:open|start|show|go to|fungua|nionyeshe) )?(?:receive money|get payment details|show my receive details|pokea pesa)(?: screen| page)?$/],
      ['newGoal', /^(?:(?:please )?(?:open|start|show|create|new|fungua|anza|unda) )?(?:a )?(?:new )?(?:savings goal|saving goal|goal|lengo la akiba)(?: screen| page)?$/],
      ['newCircle', /^(?:(?:please )?(?:open|start|show|create|new|fungua|anza|unda) )?(?:a )?(?:new )?(?:money circle|circle|chama)(?: screen| page)?$/],
      ['newRequest', /^(?:(?:please )?(?:open|start|show|create|new|fungua|anza|unda) )?(?:a )?(?:new )?(?:payment request|money request|request money|pay for someone|ask someone to pay|omba pesa)(?: screen| page)?$/]
    ];
    for (var ai = 0; ai < ACTIONS.length; ai++) if (ACTIONS[ai][1].test(s)) return { type: 'action', action: ACTIONS[ai][0] };
    if (/(outstanding|still owe|balance due|remaining|bado|deni la chama|nadaiwa|unpaid|(?:am i|is any(?:thing)?|what is|what s) due|next contribution|contribution due|michango inayodaiwa)/.test(s) && /(chama|circle|contribution|michango|mchango|kikundi)/.test(s)) return { type: 'chama_outstanding' };
    if (/(how many|number of|count|idadi|ngapi)/.test(s) && /(chamas?|circles?|vikundi)/.test(s)) return { type: 'chama_count' };
    if (/(how much|progress|status|saved|saving|nimeweka|nimehifadhi|kiasi|how are)/.test(s) && /(savings?|goals?|saved|akiba|malengo|lengo)/.test(s) && !/(new|create|open|start|unda|anza|fungua)/.test(s)) return { type: 'goals' };
    if (/(pending|waiting|incoming|outgoing|how many|any|kuna|ngapi|zinazosubiri|bado)/.test(s) && /(payment requests?|money requests?|requests?|maombi)/.test(s) && !/(new|create|make|send|omba|unda)/.test(s)) return { type: 'requests_pending' };
    if (/(contribut|michango|mchango)/.test(s) && /(month|mwezi|this month)/.test(s)) return { type: 'chama_month' };
    if (/(how much|kiasi gani|ni kiasi|nimetumia).*(spen[dt]|used|nimetumia|matumizi)|(spent|spending|matumizi)/.test(s) && /(today|leo|month|mwezi|spen|matumizi|nimetumia)/.test(s)) return { type: 'spent', period: /(month|mwezi)/.test(s) ? 'month' : 'today' };
    if (/(how much|kiasi).*(received|got|came in|nimepokea|nimepata)/.test(s)) return { type: 'received' };
    if (/(latest|recent|last|new|yangu|za hivi karibuni|za mwisho)?.*(transactions?|miamala|muamala)/.test(s) && /(transactions?|miamala|muamala)/.test(s)) return { type: 'transactions' };
    if (/(balance|salio|how much (do i have|money do i have|is in my (wallet|account))|nina pesa ngapi)/.test(s) || /^(?:show|open|go to|fungua|nionyeshe)\s+(?:my\s+)?(?:wallet|pochi)$/.test(s)) return /^(?:open|go to|fungua)\s+(?:my\s+)?(?:wallet|pochi)$/.test(s) ? { type: 'tab', tab: 'wallet' } : { type: 'balance' };
    var TAB = [['circles', /\b(chama|circles?|kikundi|michango)\b/], ['goals', /\b(savings?( goals?)?|goals?|akiba|malengo)\b/], ['requests', /\b(payment requests?|requests?|maombi)\b/], ['airtime', /\b(airtime|data|bundles?|muda wa maongezi)\b/], ['activity', /\b(activity|shughuli)\b/], ['wallet', /\b(wallet|pochi)\b/]];
    if ((m = /^(?:open|go to|show|show me|fungua|nionyeshe|nenda kwa)\s+(?:my\s+)?(.+)$/.exec(s)) && m[1].split(' ').length <= 4) for (var i = 0; i < TAB.length; i++) if (TAB[i][1].test(m[1])) return { type: 'tab', tab: TAB[i][0] };
    return null;
  }
  var api = { parse: parse, spokenPhone: spokenPhone };
  root.NecpraVoiceMoneyNLU = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
