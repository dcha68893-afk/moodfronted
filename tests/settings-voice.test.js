'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = {
  NecpraVoice: {},
  NecpraVoiceUI: { T: (en) => en, announce() {} },
  NecpraVoiceRemote: {},
  NecpraVoiceIntents: { norm: (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim() },
  document: {}
};
vm.runInNewContext(fs.readFileSync(require.resolve('../js/voice/necpra-voice-settings.js'), 'utf8'), context);
const parse = context.NecpraVoiceSettings.parse;

const cases = [
  ['How do I open Settings?', { type: 'home' }],
  ['What can I change in Settings?', { type: 'list' }],
  ['Show me all my settings', { type: 'list' }],
  ['Where can I find privacy settings?', { type: 'help', topic: 'privacy' }],
  ['Who can see my online status?', { type: 'help', topic: 'privacy' }],
  ['How do I hide my last seen?', { type: 'help', topic: 'privacy' }],
  ['How do I control read receipts?', { type: 'help', topic: 'chat' }],
  ['How do I control who can send me friend requests?', { type: 'help', topic: 'friends' }],
  ['How do I control group invitations?', { type: 'help', topic: 'groups' }],
  ['Who can view my status?', { type: 'help', topic: 'status' }],
  ['How do I turn notifications on or off?', { type: 'help', topic: 'notifications' }],
  ['How do I switch to dark mode?', { type: 'help', topic: 'appearance' }],
  ['Will clearing cache delete my messages?', { type: 'help', topic: 'storage' }],
  ['What are Mood settings?', { type: 'help', topic: 'mood' }],
  ['What advanced settings are available?', { type: 'help', topic: 'advanced' }],
  ['How do I back up my data?', { type: 'help', topic: 'backup' }],
  ['How do I enable two-factor authentication?', { type: 'help', topic: 'security' }],
  ['How do I delete my NECPRA account?', { type: 'help', topic: 'danger' }],
  ['How do I add my M-PESA Till?', { type: 'help', topic: 'payment' }],
  ['How do I update my profile picture?', { type: 'help', topic: 'profile' }],
  ['Why are my settings not saving?', { type: 'help', topic: 'troubleshooting' }],
  ['Fungua mipangilio ya arifa', { type: 'section', id: 'notifications' }],
  ['Fungua mipangilio ya marafiki', { type: 'section', id: 'friends' }],
  ['Badilisha NECPRA iwe katika hali ya giza', { type: 'choose', name: 'theme', value: 'dark' }],
  ['Nawezaje kuhifadhi nakala ya data yangu?', { type: 'help', topic: 'backup' }]
];
for (const [phrase, expected] of cases) {
  test('Settings voice: ' + phrase, () => assert.equal(JSON.stringify(parse(phrase)), JSON.stringify(expected)));
}
test('Sensitive settings remain informational, not direct voice actions', () => {
  assert.equal(JSON.stringify(parse('How do I change my password?')), JSON.stringify({ type: 'help', topic: 'security' }));
  assert.equal(JSON.stringify(parse('How do I terminate other sessions?')), JSON.stringify({ type: 'help', topic: 'security' }));
  assert.equal(JSON.stringify(parse('Make my app use dark mode')), JSON.stringify({ type: 'choose', name: 'theme', value: 'dark' }));
  assert.equal(JSON.stringify(parse('How do I restore my backup?')), JSON.stringify({ type: 'help', topic: 'backup' }));
});
