'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
globalThis.NecpraVoiceIntents = require('../js/voice/necpra-voice-intents.js');
const N = require('../js/voice/necpra-voice-nlu.js');
const ask = (t, extra) => N.understand(Object.assign({ transcript: t }, extra), null);

test('same meaning, different wording, spelling and language', () => {
  for (const q of ['How many friends do I have?', "What's my friend count?", 'Nina marafiki wangapi?', 'Niko na mabeshte wangapi?', 'hw mny frends do i hav', 'how meny freinds I got'])
    assert.equal(ask(q) && ask(q).id, 'friends.count_friends', q);
  assert.equal(ask('niko na ganji ngapi').id, 'money.balance');
  assert.equal(ask('hau mach did i sel leo').id, 'duka.report');
});
test('corrected words never run a change', () => {
  const r = ask('send 500 ganji to John');
  assert.ok(!r || r.kind !== 'action' || r.phrase.includes('500'));
  const x = ask('remove John from my mabeshte');
  assert.equal(x.kind, 'need');
});
test('names and numbers are not rewritten', () => {
  assert.equal(N.loosen('send 500 to Beste'), 'send 500 to Beste');
});
test('unrecorded gender / age counts are not answered with the total', () => {
  assert.equal(ask('how many women are my friends').id, 'friends.filtered_count');
});
test('chama members are not group members', () => {
  const r = ask('how many members in my chama');
  assert.ok(!r || !String(r.id).startsWith('groups.'));
});
test('Duka voice report handles yesterday', () => {
  const src = fs.readFileSync(require.resolve('../features/duka/duka.js'), 'utf8');
  assert.match(src, /c\.ago = 1/);
  assert.match(src, /ymd\(cmd\.ago \|\| 0\)/);
});

test('accuracy on the development question set does not regress', () => {
  const { run, data } = require('../tools/voice-accuracy.js');
  const o = run(data.dev);
  assert.deepEqual(o.rows.filter((r) => r.outcome !== 'correct').map((r) => r.text), []);
});

test('questions that look alike get different answers', () => {
  const pairs = [
    ['what funds remain in my pochi', 'money.balance'], ['what money has come into my account', 'money.received'],
    ['how has the shop performed', 'duka.report'], ['how many people does this group have', 'groups.member_count'],
    ['how many groups am i a member of', 'groups.count'], ['how many have watched my status', 'status.viewers'],
    ['are there fresh updates to watch', 'status.count'], ['who has not cleared their balance at my shop', 'duka.debts'],
    ['which members have not yet contributed to the chama', 'money.chama_outstanding']
  ];
  for (const [q, id] of pairs) { const r = ask(q); assert.equal(r && r.id, id, q); }
  for (const q of ['i want to tell you about my day', 'money cannot buy happiness']) assert.equal(ask(q), null, q);
});

test('every feature in the example bank answers its wordings in many sentence formats', () => {
  const opens = ['', 'please ', 'can you ', 'i want to know ', 'tell me ', 'naomba ', 'nataka kujua ', 'hebu ', 'hey ', 'could you please '];
  const tails = ['', ' please', ' for me', ' now', ' tafadhali', ' asante'];
  const bad = []; let n = 0;
  for (const [id, list] of Object.entries(N.examples)) for (const p of list.split(';')) for (const o of opens) for (const e of tails) {
    n++; const r = ask(o + p + e); if (!r || r.id !== id) bad.push((o + p + e) + ' -> ' + (r ? r.id || r.kind : 'none') + ' (want ' + id + ')');
  }
  if (process.env.SHOW) console.log(n, bad.length, [...new Set(bad.filter((b, i) => i % 1 === 0).map((b) => b))].filter((b) => !/^(please|can|i want|tell|naomba|nataka|hebu|hey|could)/.test(b)).slice(0, 80).join('\n'));
  assert.deepEqual(bad.slice(0, 10), [], bad.length + ' of ' + n);
});

test('every command sentence works and keeps the name and amount', () => {
  const bad = [];
  for (const [id, , , list] of N.commands) for (const w of list.split(';')) {
    const q = w.replace('{n}', 'Denis').replace('{a}', '500'), r = ask(q);
    if (!r || r.id !== id.split('#')[0] || (w.includes('{n}') && !/denis/i.test(r.phrase)) || (w.includes('{a}') && !/500/.test(r.phrase))) bad.push(q + ' -> ' + (r ? r.id + ' "' + r.phrase + '"' : 'none'));
  }
  assert.deepEqual(bad, []);
});
test('no wording is listed under two different features', () => {
  const seen = new Map(), clash = [];
  const add = (w, id) => { if (seen.has(w) && seen.get(w) !== id) clash.push(w + ': ' + seen.get(w) + ' / ' + id); seen.set(w, id); };
  for (const [id, l] of Object.entries(N.examples)) l.split(';').forEach((w) => add(w, id));
  for (const [id, , , l] of N.commands) l.split(';').forEach((w) => add(w, id));
  assert.deepEqual(clash, []);
});

test('command sentences do not capture game or screen words as a person', () => {
  for (const q of ['block puzzle', 'open group info', 'mute notifications']) { const r = ask(q); assert.ok(!(r && r.command), q); }
});
