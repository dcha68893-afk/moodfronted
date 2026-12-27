'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function loadParser() {
  const keys = ['NecpraVoice','NecpraVoiceUI','NecpraVoiceRemote','NecpraVoiceIntents','NecpraVoiceGroups','document'];
  const saved = {};
  for (const key of keys) saved[key] = globalThis[key];
  globalThis.document = { getElementById: () => null, querySelector: () => null };
  globalThis.NecpraVoice = { speak: async () => {}, audit: () => {}, getSettings: () => ({readHeadphonesOnly:false}) };
  globalThis.NecpraVoiceUI = { T: (en) => en, announce: () => {}, choose: async () => -1 };
  globalThis.NecpraVoiceRemote = { onIntent: () => {}, capture: async () => ({ok:false}) };
  globalThis.NecpraVoiceIntents = {
    norm: (s) => String(s || '').toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim(),
    nameVariants: (s) => [String(s || '')],
    matchContacts: () => ({matches:[]})
  };
  const path = require.resolve('../js/voice/necpra-voice-groups.js');
  delete require.cache[path];
  const mod = require(path);
  return { mod, restore() {
    delete require.cache[path];
    for (const key of keys) {
      if (saved[key] === undefined) delete globalThis[key];
      else globalThis[key] = saved[key];
    }
  }};
}

test('Group voice parser covers overview, discovery, membership and administration questions', () => {
  const {mod, restore} = loadParser();
  try {
    const cases = [
      ['show all my groups', {type:'group-list'}],
      ['show my managed groups', {type:'managed-list'}],
      ['which is my biggest group', {type:'group-rank',rank:'largest'}],
      ['which is my smallest group', {type:'group-rank',rank:'smallest'}],
      ['show public groups', {type:'discover'}],
      ['find groups near me', {type:'discover'}],
      ['who is the group owner', {type:'owner'}],
      ['who are the group admins', {type:'admins'}],
      ['is Jane a member', {type:'member-find',name:'Jane'}],
      ['who sent the last message', {type:'last-sender'}],
      ['show pending join requests', {type:'join-requests'}],
      ['generate a group invitation link', {type:'invite-link'}],
      ['show active polls', {type:'platform-tab',tab:'polls'}],
      ['show upcoming group events', {type:'platform-tab',tab:'events'}],
      ['are disappearing messages enabled', {type:'disappear-status'}],
      ['how do I send a photo to the group', {type:'attachment-help'}],
      ['how do I react to a message', {type:'reaction-help'}],
      ['mute this group', {type:'mute-help',muted:true}],
      ['unmute this group', {type:'mute-help',muted:false}],
      ['can I use groups offline', {type:'troubleshoot'}],
      ['what can you do in groups', {type:'capabilities'}],
      ['nionyeshe vikundi vyangu', {type:'group-list'}],
      ['nani ni admin wa kikundi', {type:'admins'}],
      ['nionyeshe matukio yajayo', {type:'platform-tab',tab:'events'}],
      ['naweza kutumia vikundi bila intaneti', {type:'troubleshoot'}]
    ];
    for (const [phrase, expected] of cases) assert.deepEqual(mod.parse(phrase), expected, phrase);
  } finally { restore(); }
});

test('Group voice parser does not guess private or unsupported group information', () => {
  const {mod, restore} = loadParser();
  try {
    assert.equal(mod.parse('who blocked me'), null);
    assert.equal(mod.parse('show the password of the group'), null);
  } finally { restore(); }
});
