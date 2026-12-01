'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function load() {
  const keys=['NecpraVoice','NecpraVoiceUI','NecpraVoiceRemote','NecpraVoiceIntents','document'];
  const saved={}; for(const k of keys)saved[k]=globalThis[k];
  globalThis.document={getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]};
  globalThis.NecpraVoice={speak:async()=>{},audit:()=>{}};
  globalThis.NecpraVoiceUI={T:(en)=>en,announce:()=>{},choose:async()=>-1};
  globalThis.NecpraVoiceRemote={onIntent:()=>{},capture:async()=>({ok:false})};
  globalThis.NecpraVoiceIntents={norm:s=>String(s||'').toLowerCase().replace(/[.!?,]+/g,' ').replace(/\s+/g,' ').trim(),nameVariants:s=>[String(s||'')],matchContacts:()=>({matches:[]})};
  const path=require.resolve('../js/voice/necpra-voice-status.js'); delete require.cache[path]; require(path);
  const mod=globalThis.NecpraVoiceStatus;
  return {mod,restore(){delete require.cache[path];for(const k of keys){if(saved[k]===undefined)delete globalThis[k];else globalThis[k]=saved[k];}}};
}

test('Status voice questions cover posting, discovery, privacy, engagement, Vibes and troubleshooting',()=>{
 const {mod,restore}=load();
 try{
  const cases=[
   ['How do I post a text status?', 'text-post'],
   ['Can I post a photo or video?', 'media-post'],
   ['How do I add a caption?', 'caption'],
   ['Can I change the background colour or font?', 'style'],
   ['Can I add stickers, mentions or links?', 'extras'],
   ['Can I create a poll?', 'poll'],
   ['How long does a text status display?', 'duration'],
   ['Who has posted a new status?', 'who-posted'],
   ['How many people have statuses?', 'count'],
   ['How do I view my own status?', 'my-status'],
   ['How do I find statuses about business?', 'search'],
   ['How do I view only photos?', 'filter'],
   ['What is the difference between Friends and Discover?', 'friends-discover'],
   ['How do I move to the next status?', 'navigation'],
   ['Who can see my status?', 'privacy'],
   ['Can I hide my status from selected people?', 'privacy'],
   ['What is Close Friends?', 'close-friends'],
   ['Can I disable replies, reactions or sharing?', 'controls'],
   ['Can I change the audience after posting?', 'audience-after'],
   ['Who viewed my status?', 'views'],
   ['How do I react to someone status?', 'engagement'],
   ['Can I reply privately to a status?', 'engagement'],
   ['Can I delete my status?', 'delete-help'],
   ['Can I view statuses I already watched?', 'watched'],
   ['What is Vibes?', 'vibe-about'],
   ['How do I view Friends, Public or Following?', 'vibe-tabs'],
   ['How do I like a video?', 'vibe-like'],
   ['How do I comment on a Vibe?', 'vibe-comments'],
   ['How do I follow a creator?', 'vibe-follow'],
   ['How do I save a Vibe?', 'vibe-save'],
   ['How do I change my interests?', 'vibe-interests'],
   ['How do I find more videos about a topic?', 'vibe-search'],
   ['How do I share a Vibe?', 'vibe-share'],
   ['Why is my status not uploading?', 'troubleshoot'],
   ['Why can’t I see my friend status?', 'troubleshoot'],
   ['Why did my status disappear?', 'troubleshoot'],
   ['Why is Discover showing unrelated content?', 'troubleshoot'],
   ['Ninawezaje kuchapisha hali ya maandishi?', 'text-post'],
   ['Nani ametazama hali yangu?', 'views'],
   ['Nani amechapisha hali mpya?', 'who-posted'],
   ['Kwa nini status yangu haipakii?', 'troubleshoot'],
   ['Vibes ni nini?', 'vibe-about']
  ];
  for(const [phrase,type] of cases) assert.equal(mod.parseQuestion(phrase)?.type,type,phrase);
 } finally { restore(); }
});

test('Status question parser does not intercept direct commands or unrelated requests',()=>{
 const {mod,restore}=load();
 try{
  assert.equal(mod.parseQuestion('post hello to status'),null);
  assert.equal(mod.parseQuestion('show Denis status'),null);
  assert.equal(mod.parseQuestion('delete this status'),null);
  assert.equal(mod.parseQuestion('send a message to Jane'),null);
  assert.equal(mod.parseQuestion('open my wallet'),null);
 } finally { restore(); }
});
