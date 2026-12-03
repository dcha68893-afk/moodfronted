'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function loadParser() {
  const keys = ['NecpraVoice','NecpraVoiceUI','NecpraVoiceRemote','NecpraVoiceIntents','NecpraVoiceFriends'];
  const saved = {};
  for (const key of keys) saved[key] = globalThis[key];
  globalThis.NecpraVoice = { speak: async () => {}, audit: () => {} };
  globalThis.NecpraVoiceUI = { T: (en) => en, announce: () => {}, choose: async () => -1 };
  globalThis.NecpraVoiceRemote = { onIntent: () => {}, capture: async () => ({ok:false}) };
  globalThis.NecpraVoiceIntents = {
    norm: (s) => String(s || '').toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim(),
    nameVariants: (s) => [String(s || '')],
    matchContacts: () => ({matches:[]})
  };
  const path = require.resolve('../js/voice/necpra-voice-friends.js');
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

test('Friend voice parser covers the social question catalogue', () => {
  const {mod, restore} = loadParser();
  try {
    const cases = [
      ['show my friends', {type:'read',what:'friends'}],
      ['show incoming friend requests', {type:'read',what:'requests'}],
      ['show my sent requests', {type:'read',what:'sent'}],
      ['how many friends', {type:'count',what:'friends'}],
      ['how many friend suggestions do I have', {type:'social-read',what:'suggested-count'}],
      ['how many suggestions do I have', {type:'social-read',what:'suggested-count'}],
      ['how many suggested friends do I have', {type:'social-read',what:'suggested-count'}],
      ['number of friend suggestions', {type:'social-read',what:'suggested-count'}],
      ['count of suggested people', {type:'social-read',what:'suggested-count'}],
      ['are there any friend suggestions', {type:'social-read',what:'suggested-count'}],
      ['how many friends are online', {type:'social-read',what:'online-friends'}],
      ['number of my friends online', {type:'social-read',what:'online-friends'}],
      ['how many friends are offline', {type:'social-read',what:'offline-friends'}],
      ['how many friends do I have', {type:'count',what:'friends'}],
      ['number of suggested friends', {type:'social-read',what:'suggested-count'}],
      ['how many people you may know', {type:'social-read',what:'suggested-count'}],
      ['show friends online', {type:'social-read',what:'online-friends'}],
      ['show friends offline', {type:'social-read',what:'offline-friends'}],
      ['show verified users', {type:'social-read',what:'verified'}],
      ['find people nearby', {type:'tab',tab:'nearby'}],
      ['show suggested friends', {type:'chip',chip:'suggest'}],
      ['browse all people', {type:'chip',chip:'browse'}],
      ['show discoverable groups', {type:'tab',tab:'groups'}],
      ['how many groups', {type:'social-read',what:'group-count'}],
      ['how many members in Family', {type:'social-read',what:'group-info',name:'Family'}],
      ['show my profile', {type:'social-read',what:'my-profile'}],
      ['show Jane profile', {type:'social-read',what:'profile',name:'Jane'}],
      ['how many mutual friends do I have with Jane', {type:'social-read',what:'mutual',name:'Jane'}],
      ['is Jane online', {type:'social-read',what:'person-status',name:'Jane'}],
      ['how far away is Jane', {type:'social-read',what:'distance',name:'Jane'}],
      ['who follows me', {type:'social-read',what:'followers'}],
      ['who am I following', {type:'social-read',what:'following'}],
      ['how many followers', {type:'social-read',what:'followers-count'}],
      ['show my blocked users', {type:'social-read',what:'blocked'}],
      ['who can see my profile', {type:'social-read',what:'privacy'}],
      ['who viewed my profile', {type:'social-read',what:'profile-views'}],
      ['follow Jane', {type:'social-action',what:'follow',name:'Jane'}],
      ['unfollow Jane', {type:'social-action',what:'unfollow',name:'Jane'}],
      ['block Jane', {type:'social-action',what:'block',name:'Jane'}],
      ['unblock Jane', {type:'social-action',what:'unblock',name:'Jane'}],
      ['report Jane', {type:'social-action',what:'report',name:'Jane'}],
      ['accept request from Mary', {type:'accept',name:'Mary'}],
      ['cancel request to Mary', {type:'cancel',name:'Mary'}],
      ['send friend request to Mary', {type:'add',name:'Mary'}]
    ];
    for (const [phrase, expected] of cases) assert.deepEqual(mod.parse(phrase), expected, phrase);
  } finally { restore(); }
});

test('Friend voice parser does not claim support for revealing who blocked the user', () => {
  const {mod, restore} = loadParser();
  try { assert.equal(mod.parse('who blocked me'), null); }
  finally { restore(); }
});

test('One question asking for friends AND suggestions is answered with both counts, not mixed up', () => {
  const {mod, restore} = loadParser();
  try {
    assert.deepEqual(mod.parse('how many friends do I have and how many suggestions do I have'), {type:'count-both'});
    assert.deepEqual(mod.parse('how many friend do i have and how many friend suggestion do i have'), {type:'count-both'});
    assert.deepEqual(mod.parse('how many friends do I have'), {type:'count', what:'friends'});
    assert.deepEqual(mod.parse('how many friend suggestions do I have'), {type:'social-read', what:'suggested-count'});
  } finally { restore(); }
});

test('Friend voice: more natural phrasings (people online, who I follow, ignore, "for me", is X my friend)', () => {
  const {mod, restore} = loadParser();
  try {
    assert.deepEqual(mod.parse('how many people are online'), {type:'social-read', what:'online-friends'});
    assert.deepEqual(mod.parse('how many people do I follow'), {type:'social-read', what:'following-count'});
    assert.equal(mod.parse('ignore John').type, 'decline');
    assert.equal(mod.parse('can you accept John for me').name, 'John');
    assert.deepEqual(mod.parse('is John my friend'), {type:'social-read', what:'is-friend', name:'John'});
  } finally { restore(); }
});

test('Odd wording: an explicit "how many" beats a list reading; the free-wording layer finds the name and the action', () => {
  const {mod, restore} = loadParser();
  try { assert.deepEqual(mod.parse('friends I have, how many'), {type:'count', what:'friends'}); } finally { restore(); }
  const saved = globalThis.NecpraVoiceNLU; delete globalThis.NecpraVoiceNLU;
  const path = require.resolve('../js/voice/necpra-voice-nlu.js'); delete require.cache[path]; require(path);
  const N = globalThis.NecpraVoiceNLU;
  try {
    const say = (t) => { const r = N.understand({transcript: t, lang: 'en'}, 'friends'); return r && r.phrase; };
    assert.equal(say('John wants to be my friend, let him in'), 'accept John');
    assert.equal(say('let John in as my friend'), 'accept John');
    assert.equal(say('I no longer want John in my friends'), 'remove John from my friends');
    assert.equal(say('tell me the number of people I am friends with'), 'how many friends do i have');
    assert.equal(say('how much money do I have', 'money'), 'what is my balance');
  } finally { delete require.cache[path]; if (saved === undefined) delete globalThis.NecpraVoiceNLU; else globalThis.NecpraVoiceNLU = saved; }
});
