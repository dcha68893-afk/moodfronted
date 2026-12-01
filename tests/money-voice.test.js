'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const nlu = require('../js/voice/necpra-voice-money-nlu.js');

const cases = [
  ['How do I add money to my wallet?', 'add-money'],
  ['How does an M-PESA deposit work?', 'add-money'],
  ['How do I send money to another user?', 'send-money'],
  ['Can I withdraw to M-PESA?', 'withdraw'],
  ['How can someone pay me?', 'receive'],
  ['How do I check a transaction receipt?', 'activity'],
  ['Why is my payment still pending?', 'activity'],
  ['How do payment requests work?', 'requests'],
  ['Is a money request proof that I owe someone?', 'security'],
  ['How do Money Circles and chama contributions work?', 'chama'],
  ['How does the chama rotation work?', 'chama'],
  ['How do savings goals work?', 'goals'],
  ['How do I buy airtime or data?', 'airtime'],
  ['Can I send money without internet?', 'offline'],
  ['What are the fees and daily limits for transfers?', 'fees'],
  ['How do I keep my wallet safe from scams?', 'security'],
  ['Why is my wallet frozen?', 'frozen'],
  ['Nawezaje kuongeza pesa kwa M-PESA?', 'add-money'],
  ['Nawezaje kutoa pesa kwenda M-PESA?', 'withdraw'],
  ['Chama inafanya kazi vipi?', 'chama'],
  ['Malengo ya akiba yanafanyaje kazi?', 'goals'],
  ['Ninawezaje kununua data?', 'airtime'],
  ['Je, kutuma pesa bila mtandao kunawezekana?', 'offline']
];
for (const [phrase, topic] of cases) {
  test('Money voice question: ' + phrase, () => {
    assert.deepEqual(nlu.parse(phrase), { type: 'help', topic });
  });
}
test('Money voice keeps payment preparation separate from submission', () => {
  assert.equal(nlu.parse('send 500 to 0712345678').type, 'prepare_transfer');
  assert.equal(nlu.parse('open send money').action, 'sendMoney');
});
test('Money voice keeps navigation to current feature tabs', () => {
  assert.equal(nlu.parse('open airtime and data').tab, 'airtime');
  assert.equal(nlu.parse('open activity').tab, 'activity');
});
