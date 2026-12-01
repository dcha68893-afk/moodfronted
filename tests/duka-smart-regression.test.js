'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'duka.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'features/duka/duka.js'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'js/voice/necpra-voice-shell.js'), 'utf8');

test('DUKA loads its separated presentation and application files', () => {
  assert.match(page, /features\/duka\/duka\.css/);
  assert.match(page, /features\/duka\/duka\.js/);
});

test('DUKA has no second microphone entry point and uses the universal voice session', () => {
  assert.doesNotMatch(app, /data-act="vaMic"/);
  assert.doesNotMatch(app, /vaFab\(\)/);
  assert.match(page, /NecpraVoiceInit\.start\(\{fab:!dukaEmbedded\}\)/);
  assert.match(page, /NecpraVoiceRemote\.onIntent/);
  assert.match(app, /window\.NecpraVoiceRemote\.speak/);
});

test('universal voice routes DUKA operations and DUKA keeps the corresponding workflows', () => {
  for (const phrase of ['held bills?', 'receive stock', 'supplier registration', 'group order', 'stock loss', 'sync status']) {
    assert.ok(shell.includes(phrase), 'missing universal voice route: ' + phrase);
  }
  for (const phrase of ['function vExtra', 'function gbNew', 'function openAddSupplier', 'function wsLoss', 'function openSyncStatus', 'function wsBatch', 'function openScan']) {
    assert.ok(app.includes(phrase), 'missing DUKA command workflow: ' + phrase);
  }
});

test('shop and offline metadata keys are scoped to the authenticated user', () => {
  assert.ok(app.includes('function dukaStorageKey(base)'));
  assert.ok(app.includes("necpra_duka_outbox_v1:' + (curUid() || 'unknown')"));
  assert.ok(app.includes("localStorage.getItem(dukaStorageKey('necpra_duka_autoshop'))"));
});

test('external M-PESA receipts remain pending until owner confirmation', () => {
  assert.ok(app.includes('pendingPayments'));
  assert.ok(app.includes('pending_manual'));
  assert.ok(app.includes('confirmManualMpesaSave'));
});

test('universal voice sends product-count questions to DUKA and answers from live shop products', () => {
  assert.match(shell, /dukaInventoryQuestion/);
  assert.match(shell, /answered-inventory/);
  assert.match(app, /Answer inventory totals directly from this signed-in shop/);
  assert.match(app, /await vStock\(\{ query: '' \}\)/);
});

test('DUKA does not render the old Marketplace header tabs in the app shell', () => {
  const chat = fs.readFileSync(path.join(root, 'chat.html'), 'utf8');
  assert.doesNotMatch(chat, /data-tools-page="(?:categories|cart|wishlist|account)"/);
  assert.match(chat, /DUKA has its own shop navigation/);
  assert.match(chat, /headerActionsEl\.classList\.add\('hidden'\)/);
});

test('natural data questions are routed to the module that owns the data', () => {
  const intents = require('../js/voice/necpra-voice-intents.js');
  const cases = [
    ['how many friends do I have', 'friends'],
    ['how many friend requests are waiting', 'friends'],
    ['what is my wallet balance', 'money'],
    ['how much did I spend this month', 'money'],
    ['who has not paid in my chama', 'money'],
    ['how many coins do I have', 'games'],
    ['what is my best game score', 'games'],
    ['how many members are in my group', 'group'],
    ['who viewed my status', 'status'],
    ['what are my latest messages', 'messages'],
    ['how many products do we have', 'tools'],
    ['is my dark mode on', 'settings']
  ];
  for (const [question, expected] of cases) assert.equal(intents.topicOf(question), expected, question);
});

test('natural-question routing preserves the original question and restores the previous screen if unanswered', () => {
  assert.match(shell, /INSTANT ANSWERS: read-only data questions/);
  assert.match(shell, /forward\(topic, result\)/);
  assert.match(shell, /questionPreviousPage/);
  assert.match(shell, /answered-natural-question/);
});

test('DUKA natural-question detector uses real word boundaries and catches ordinary English and Kiswahili questions', () => {
  const prefix = 'var V_QUESTION = ';
  const at = app.indexOf(prefix);
  const stop = app.indexOf(';', at);
  assert.ok(at >= 0 && stop > at, 'question detector exists');
  const literal = app.slice(at + prefix.length, stop).trim();
  assert.ok(literal.startsWith('/') && literal.endsWith('/i'), 'question detector is a regex literal');
  const lastSlash = literal.lastIndexOf('/');
  const re = new RegExp(literal.slice(1, lastSlash), literal.slice(lastSlash + 1));
  assert.ok(re.test('What is my profit this month?'));
  assert.ok(re.test('Bei ya sukari ni ngapi'));
  assert.ok(re.test('Nionyeshe stock'));
  assert.ok(re.test('show stock movement this week'));
  assert.ok(re.test('show my suppliers'));
  assert.ok(re.test('Biashara yangu inaendeleaje'));
  assert.equal(re.test('add tomatoes'), false);
});

test('DUKA voice exposes customer, payment, stock correction and barcode capability routes', () => {
  for (const phrase of ['saved customers', 'record the amount and payment method', 'Add new customer', 'product stock and movement history', 'does not perform general photo or label recognition', 'undo an unknown action by voice', 'Prices are stored on each Duka shop separately']) {
    assert.ok(app.includes(phrase), 'missing DUKA capability route: ' + phrase);
  }
});

test('DUKA voice exposes safe basket, calculator, offline and product-management workflows', () => {
  for (const phrase of ['current customer basket', 'Completed sales and daily records were not changed', 'openCheckout()', 'divide by zero', 'queue supported sales locally', 'openSyncStatus()', 'openProduct(matches[0].id)']) {
    assert.ok(app.includes(phrase), 'missing voice workflow: ' + phrase);
  }
});

test('DUKA natural questions use the shared first-party intelligence engine as a fallback', () => {
  assert.match(app, /async function vAskIntelligence\(raw\)/);
  assert.match(app, /\/api\/intelligence\/ask/);
  assert.match(app, /shopId: S\.shopId/);
  assert.match(app, /Authorization: 'Bearer ' \+ token\(\)/);
  assert.match(app, /if \(understood && understood\.spoken\)/);
  assert.match(app, /await vHandle\(understood\.phrase, true\)/);
  assert.match(app, /navigator\.onLine === false/);
  assert.match(app, /if \(!fromIntelligence && V_QUESTION\.test\(raw\)/);
});


test('DUKA shell routes sale statements through the local sales grammar as a fallback', () => {
  const shell = fs.readFileSync(path.join(root, 'js/voice/necpra-voice-shell.js'), 'utf8');
  assert.ok(shell.includes('localSaleStatement = I.isSaleStatement(text) || (root.NecpraVoiceSalesNLU'));
});
