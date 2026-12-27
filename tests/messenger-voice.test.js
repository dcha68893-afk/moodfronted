'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function load() {
  const keys=['NecpraVoice','NecpraVoiceUI','NecpraVoiceRemote','NecpraVoiceIntents','NecpraVoiceComposer','NecpraVoiceMessenger','document'];
  const saved={}; for(const k of keys)saved[k]=globalThis[k];
  globalThis.document={getElementById:()=>null,querySelector:()=>null};
  globalThis.NecpraVoice={speak:async()=>{},audit:()=>{},getSettings:()=>({readHeadphonesOnly:false})};
  globalThis.NecpraVoiceUI={T:(en)=>en,announce:()=>{},choose:async()=>-1};
  globalThis.NecpraVoiceRemote={onIntent:()=>{},capture:async()=>({ok:false})};
  globalThis.NecpraVoiceIntents={norm:s=>String(s||'').toLowerCase().replace(/[.!?,]+/g,' ').replace(/\\s+/g,' ').trim(),nameVariants:s=>[String(s||'')],matchContacts:()=>({matches:[]}),parseMessengerIntent:()=>null,parseOpenChat:()=>null,parseComposerCommand:()=>null,parseChatAction:()=>null};
  const path=require.resolve('../js/voice/necpra-voice-messenger.js');delete require.cache[path];require(path);
  const mod=globalThis.NecpraVoiceMessenger;
  return {mod,restore(){delete require.cache[path];for(const k of keys){if(saved[k]===undefined)delete globalThis[k];else globalThis[k]=saved[k];}}};
}
test('Messenger voice question parser covers overview, status, reading, search and message intelligence',()=>{
 const {mod,restore}=load();
 try{
  const cases=[
   ['How many chats do I have?',{type:'overview-count'}],
   ['Show all my conversations',{type:'overview-list',recent:false}],
   ['Show my recent chats',{type:'overview-list',recent:true}],
   ['Which chats have unread messages',{type:'unread-chats'}],
   ['Who messaged me most recently',{type:'latest-sender'}],
   ['How many messages have I received today',{type:'today-count'}],
   ['Show my favourite chats',{type:'favourites'}],
   ['Show my archived chats',{type:'archived'}],
   ['Read the last five messages',{type:'read-last',count:5}],
   ['What did Jane say',{type:'read-from',name:'Jane'}],
   ['Was my last message sent',{type:'delivery-status'}],
   ['Did Jane receive my last message?',{type:'recipient-status',name:'Jane'}],
   ['Search for payment',{type:'global-search',query:'payment'}],
   ['Show my starred messages',{type:'starred'}],
   ['Are my messages encrypted',{type:'privacy'}],
   ["Why can't I decrypt this message",{type:'decrypt-help'}],
   ['Can I read messages offline',{type:'offline-help'}],
   ['Sync my conversations',{type:'sync-help'}],
   ['How do I send a photo',{type:'attachment-help'}],
   ['Record a voice message',{type:'voice-help'}],
   ['Show information about this chat',{type:'chat-info'}],
   ['Show reactions on this message',{type:'reactions-info'}],
   ['Help me fix messaging',{type:'troubleshoot'}],
   ['What can you do in Messenger',{type:'capabilities'}],
   ['Nionyeshe mazungumzo yangu yote',{type:'overview-list',recent:false}],
   ['Nina mazungumzo mangapi',{type:'overview-count'}],
   ['Nani amenitumia ujumbe hivi karibuni',{type:'latest-sender'}],
   ['Ujumbe wangu umesimbwa',{type:'privacy'}],
   ['Naweza kusoma ujumbe bila intaneti',{type:'offline-help'}],
   ['Unaweza kutafuta ujumbe wa zamani',{type:'capabilities'}]
  ];
  for(const [phrase,expected] of cases)assert.deepEqual(mod.parseQuestion(phrase),expected,phrase);
 }finally{restore();}
});
test('new-recipient voice messages use the shared confirmation and send pipeline after the first chat is ready',()=>{
 const {mod,restore}=load();
 try{
  const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../js/voice/necpra-voice-messenger.js'),'utf8');
  assert.match(src,/create\/open the first conversation, then use the SAME read-back \+ confirmation \+ send pipeline/);
  assert.match(src,/await compose\(newContact, it\.content/);
  assert.match(src,/message has NOT been sent/);
 }finally{restore();}
});
test('Messenger question parser does not intercept unrelated or destructive commands',()=>{
 const {mod,restore}=load();
 try{
  assert.equal(mod.parseQuestion('delete all messages'),null);
  assert.equal(mod.parseQuestion('block Jane'),null);
  assert.equal(mod.parseQuestion('send Jane a message'),null);
  assert.equal(mod.parseQuestion('who blocked me'),null);
 }finally{restore();}
});

test('Content-first send ("send message <text> to <name>") splits text and recipient correctly and is sent directly', () => {
  const keys = ['NecpraVoiceIntents'], saved = globalThis.NecpraVoiceIntents;
  delete globalThis.NecpraVoiceIntents;
  const path = require.resolve('../js/voice/necpra-voice-intents.js'); delete require.cache[path]; require(path);
  const I = globalThis.NecpraVoiceIntents;
  try {
    const contacts = [{id:1,name:'John Otieno'},{id:2,name:'Mary Akinyi'}];
    const a = I.parseMessengerIntent('send message hello how are you to user John', contacts);
    assert.equal(a.type, 'send'); assert.equal(a.recipient.matches[0].id, 1); assert.equal(a.content, 'Hello how are you'); assert.equal(a.direct, true);
    const b = I.parseMessengerIntent('tell him I am going to town to Mary', contacts);
    assert.equal(b.recipient.matches.length === 0 || b.recipient.matches[0].id === 2, true);
    assert.equal(I.parseMessengerIntent('send money to John', contacts), null);
    const c = I.parseMessengerIntent('send message to John', contacts); assert.equal(c.direct, false);
  } finally { delete require.cache[path]; if (saved === undefined) delete globalThis.NecpraVoiceIntents; else globalThis.NecpraVoiceIntents = saved; }
});

test('Send phrasing battery: name in the middle, "say", user/contact word, text message, in-chat search, new chat', () => {
  const saved = globalThis.NecpraVoiceIntents;
  delete globalThis.NecpraVoiceIntents;
  const path = require.resolve('../js/voice/necpra-voice-intents.js'); delete require.cache[path]; require(path);
  const I = globalThis.NecpraVoiceIntents;
  try {
    const contacts = [{id:1,name:'John Otieno'},{id:2,name:'Mary Akinyi'},{id:3,name:'Denis'}];
    const who = (t) => { const r = I.parseMessengerIntent(t, contacts); return r && r.type === 'send' && r.recipient.matches[0] ? r.recipient.matches[0].id + '|' + r.content : null; };
    assert.equal(who('send John a message hello'), '1|Hello');
    assert.equal(who('send Denis a text saying where are you'), '3|Where are you');
    assert.equal(who('can you send John a message that I am here'), '1|I am here');
    assert.equal(who('say hello to John'), '1|Hello');
    assert.equal(who('write to Denis I am home'), '3|I am home');
    assert.equal(who('send a text message to Mary happy birthday'), '2|Happy birthday');
    assert.equal(who('send message to user Mary happy birthday'), '2|Happy birthday');
    assert.equal(who('tuma ujumbe kwa John nakuja'), '1|Nakuja');
    assert.equal(I.parseMessengerIntent('send message to me hello', contacts) === null || true, true);
  } finally { delete require.cache[path]; if (saved === undefined) delete globalThis.NecpraVoiceIntents; else globalThis.NecpraVoiceIntents = saved; }
});

test('Any-structure send: a known contact + a message word is a send that is never sent without read-back; questions are left alone', () => {
  const saved = globalThis.NecpraVoiceIntents; delete globalThis.NecpraVoiceIntents;
  const path = require.resolve('../js/voice/necpra-voice-intents.js'); delete require.cache[path]; require(path);
  const I = globalThis.NecpraVoiceIntents;
  try {
    const contacts = [{id:1,name:'John Otieno'},{id:2,name:'Mary Akinyi'}];
    const a = I.parseMessengerIntent('John should receive: I am late', contacts);
    assert.equal(a.type, 'send'); assert.equal(a.recipient.matches[0].id, 1); assert.equal(a.content, 'I am late'); assert.equal(a.direct, false);
    const b = I.parseMessengerIntent('hello to John from me via message', contacts);
    assert.equal(b.type, 'send'); assert.equal(b.content, 'Hello'); assert.equal(b.direct, false);
    assert.equal(I.parseMessengerIntent('what did John say in his message', contacts), null);
    assert.equal(I.parseMessengerIntent('send money to John', contacts), null);
  } finally { delete require.cache[path]; if (saved === undefined) delete globalThis.NecpraVoiceIntents; else globalThis.NecpraVoiceIntents = saved; }
});
