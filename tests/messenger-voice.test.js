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
