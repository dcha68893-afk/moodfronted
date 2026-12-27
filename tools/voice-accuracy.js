'use strict';
/* Offline (phone) intent accuracy. Usage: node tools/voice-accuracy.js [--fails]
 * Measures ONLY text -> intent in necpra-voice-nlu.js. Not speech transcription, data retrieval or execution.
 * "dev" questions may be used to improve wording; "heldout" must not be tuned against. */
globalThis.NecpraVoiceIntents = require('../js/voice/necpra-voice-intents.js');
const N = require('../js/voice/necpra-voice-nlu.js');
const data = require('../tests/voice-data/questions.json');
function run(list) {
  const rows = list.map((c) => {
    const r = N.understand({ transcript: c.text }, null);
    const got = !r ? 'none' : r.kind === 'action' ? r.id : r.kind;
    const outcome = got === c.expect ? 'correct' : got === 'none' ? 'missed' : r.kind === 'action' ? 'wrong' : 'clarified';
    return Object.assign({ got, outcome }, c);
  });
  const sum = (f) => { const g = {}; rows.forEach((r) => { const k = f(r); g[k] = g[k] || { n: 0, correct: 0, wrong: 0, missed: 0, clarified: 0 }; g[k].n++; g[k][r.outcome]++; }); return g; };
  return { rows, total: sum(() => 'all'), byLang: sum((r) => r.lang), byModule: sum((r) => r.expect.split('.')[0]) };
}
/* With a backend checkout (NECPRA_BACKEND=../moodchat): offline = phone only; online = phone, then the server when the phone found nothing. */
function combined(list, backend) {
  const { recognise } = require(require('path').resolve(backend, 'src/services/intelligence/intents.js'));
  const phone = run(list).rows;
  const online = phone.map((r) => { if (r.got !== 'none') return r.outcome; const s = recognise(r.text); const got = !s.matched ? 'none' : s.ambiguous ? 'clarify' : s.intent; return got === r.expect ? 'correct' : got === 'none' ? 'missed' : got === 'clarify' ? 'clarified' : 'wrong'; });
  const tally = (a) => a.reduce((t, o) => { t[o] = (t[o] || 0) + 1; return t; }, { n: a.length, correct: 0, wrong: 0, missed: 0, clarified: 0 });
  return { offline: tally(phone.map((r) => r.outcome)), online: tally(online) };
}
module.exports = { run, combined, data };
if (require.main === module) {
  for (const set of ['dev', 'heldout']) {
    const o = run(data[set]); console.log('\n== ' + set); console.table(Object.assign({}, o.total, o.byLang, o.byModule));
    if (process.argv.includes('--fails') && set === 'dev') o.rows.filter((r) => r.outcome !== 'correct').forEach((r) => console.log(r.outcome.padEnd(9), r.expect.padEnd(26), r.got.padEnd(26), r.text));
    if (process.env.NECPRA_BACKEND) console.table(combined(data[set], process.env.NECPRA_BACKEND));
  }
}
