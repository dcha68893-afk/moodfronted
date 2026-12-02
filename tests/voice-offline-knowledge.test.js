'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('module how-to answers come from the built-in guide without network access', () => {
  const spoken = [];
  const context = {
    NecpraVoice: { resolveLang: () => 'en-KE', speak: (message) => spoken.push(message) },
    NecpraVoiceUI: { announce() {} },
    fetch() { throw new Error('offline guide must not fetch'); }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/voice/necpra-voice-knowledge.js'), 'utf8'), context);
  const guide = context.NecpraVoiceKnowledge;
  for (const topic of ['chats', 'friends', 'groups', 'status', 'games', 'money', 'duka', 'settings']) {
    assert.equal(guide.respond('tell me about ' + topic), true, topic + ' should have an offline answer');
  }
  assert.equal(spoken.length, 8);
  assert.ok(spoken.every((answer) => typeof answer === 'string' && answer.length > 40));
});

test('specific Money FAQs reach the detailed local Money handler before the generic guide', async () => {
  let registered;
  let page = 'messages';
  let knowledgeCalled = false;
  let forwarded = null;
  const frame = { contentDocument: { readyState: 'complete' } };
  const context = {
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    document: { getElementById: (id) => id === 'moneyIframe' ? frame : null },
    NecpraVoice: {
      resolveLang: () => 'en-KE',
      registerHandler: (_id, fn) => { registered = fn; },
      audit() {},
      speak() {}
    },
    NecpraVoiceIntents: {
      norm: (s) => String(s || '').toLowerCase(),
      normalizeUtterance: (s) => s,
      topicOf: () => null,
      parseOpenChat: () => null,
      parseChatAction: () => null,
      parseNav: () => null,
      parseMessengerIntent: () => null
    },
    NecpraVoiceKnowledge: {
      isWake: () => false,
      isHowTo: () => true,
      respond: () => { knowledgeCalled = true; return true; }
    },
    NecpraVoiceNLU: { matchAdmin: () => null },
    NecpraVoiceMoneyNLU: { parse: (s) => /m-pesa deposit/i.test(s) ? { type: 'help', topic: 'add-money' } : null }
  };
  const host = {
    hasSession: () => true,
    waitForSession: async () => true,
    sendIntent: async (_frame, intent) => { forwarded = intent; return { handled: true }; }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/voice/necpra-voice-shell.js'), 'utf8'), context);
  context.NecpraVoiceShell.init({
    host: () => host,
    getPage: () => page,
    navigate: (next) => { page = next; },
    allowedPages: ['messages', 'money']
  });
  assert.equal(typeof registered, 'function');
  assert.equal(await registered({ transcript: 'How does an M-PESA deposit work?', lang: 'en-KE', mode: 'command' }), true);
  assert.equal(knowledgeCalled, false, 'generic guide must not swallow a detailed Money FAQ');
  assert.equal(page, 'money');
  assert.equal(forwarded.transcript, 'How does an M-PESA deposit work?');
});

test('unknown how-to questions are answered honestly rather than invented', () => {
  const spoken = [];
  const context = {
    NecpraVoice: { resolveLang: () => 'en-KE', speak: (message) => spoken.push(message) },
    NecpraVoiceUI: { announce() {} }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/voice/necpra-voice-knowledge.js'), 'utf8'), context);
  assert.equal(context.NecpraVoiceKnowledge.respond('How do I use an unsupported feature?'), true);
  assert.match(spoken[0], /do not have a confirmed answer/i);
});

test('module-specific how-to routing runs before the generic guide fallback', () => {
  const shell = fs.readFileSync(require.resolve('../js/voice/necpra-voice-shell.js'), 'utf8');
  const currentScreenForward = shell.indexOf("var page = cfg.getPage(), done = page ? await forward(page, result) : false");
  const genericGuide = shell.indexOf("if (K && K.isHowTo(text) && K.respond(text)) return true");
  assert.ok(currentScreenForward >= 0, 'current module must be offered the question');
  assert.ok(genericGuide > currentScreenForward, 'generic guide must wait until the module has had its chance');
});


test("feature-specific questions are not swallowed by a generic module overview", () => {
  const context = { NecpraVoice: { resolveLang: () => "en-KE", speak() {} }, NecpraVoiceUI: { announce() {} } };
  vm.runInNewContext(fs.readFileSync(require.resolve("../js/voice/necpra-voice-knowledge.js"), "utf8"), context);
  const guide = context.NecpraVoiceKnowledge;
  for (const question of ["How do I view my friend suggestions?", "How many friends are online?", "How do I see my followers?", "How do I find nearby people?"]) assert.equal(guide.respond(question), false, question);
  assert.equal(guide.respond("Tell me about Friends"), true);
});
