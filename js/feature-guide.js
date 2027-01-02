/* First-time guides: step-by-step pointers the first time each feature is used. Shown once, to new accounts only. */
(function(){
'use strict';
if(window.NecpraGuide)return;
/* One pointer at a time. Each step: [target, title, text, wait].
   target: CSS selector ('~text' matches a button by its label; '' = no pointer).
   wait: stay hidden until the target appears (e.g. the message box, once a chat is opened). */
var G={
 chat:[['.mobile-nav-icon','Move around','Tap these to switch between Chat, Games, Money and DUKA.'],['#centerActionBtn','Do something new','Tap + to start something new.']],
 message:[['.conv-item|~Start a chat|#newChatBtn','1. Choose a friend','Tap a friend here, or start a new chat.'],['#composeInput','2. Type your message','Tap here and write.',1],['#sendBtn','3. Send it','Tap this button to send.',1],['#attachBtn','Attach a file','Send photos and documents from here.',1],['.bubble-menu-btn','Message actions','Reply, react, forward or delete from here.',1]],
 friend:[['#search','1. Search','Type a username or name.'],['#searchBtn','2. Find them','Tap Search, then send a friend request.'],['[data-tab=requests]','3. Requests','Accept or decline requests you receive here.'],['[data-tab=sent]','Sent requests','See who has not answered yet.'],['[data-tab=nearby]','Nearby','Find people close to you, only if you choose to.']],
 group:[['#createGroupBtn','1. Create a group','Tap + and add your friends.'],['#discoverBtn','2. Discover','Find groups you can join.'],['#search','3. Find a group','Search your groups here.']],
 status:[['.ns-add','1. Share a moment','Add a photo, video or text update.'],['.ns-tab[data-tab=friends]|.ns-tab','2. Friends','Updates from your friends show here. Tap one to view it.'],['.ns-browse','3. Browse all','See every moment.']],
 money:[['[data-act=joinCode]','Join a chama','Have a join code from the owner? Tap here to send a request.'],['#chamaPick','1. Choose your chama','Pick the chama you want to work with.'],['#pane .hubt','2. Open a tool','These icons all work on the chama you chose.'],['[data-act="goto:circles"]','Create or join','Manage your chamas here.'],['[data-act="goto:airtime"]','Airtime and data','Buy with M-PESA here.']],
 settings:[['#settingsSearch','Find a setting','Type what you want to change.'],['~Profile|a.menu-item','Profile','Change your name and photo.'],['~Security','Security','Change your password and turn on two-step verification.',0],['~Appearance','Appearance','Change theme and colours.']],
 game:[['#arcadeGames .card|#arcadeGames','Pick a game','Tap a card to start playing.'],['#gameRoomButton','Play together','Tap here to invite a friend, or join with their code.',1],['.screen.active [aria-label=Cancel]','Leave a game','Tap ✕ to go back to all games.',1]],
 duka:[['[data-tab=products]','1. Add your goods','Start by adding what you sell.'],['[data-tab=pos]','2. Sell','Record each sale here.'],['[data-tab=sales]','3. Check sales','See what you have sold.'],['[data-tab=dash]','4. Dashboard','See how your shop is doing.']],
 tools:[['','Tools','Choose a tool to open it. Use your device back button to return.']],
 'chama-overview':[['#cmNav','Chama sections','Tap a tab to open each section.'],['#cmContent','My position','Your contributions, arrears and fines show here.']],
 'chama-governance':[['#cmContent input|#cmContent select|#cmContent','1. Make a proposal','Fill in the proposal or expense, then submit.'],['#cmContent button','2. Submit','Members then approve or reject it.']],
 'chama-loans':[['#cmContent input|#cmContent','1. Request','Enter the amount and period.'],['#cmContent button','2. Submit','Members vote. NECPRA never lends or sends money.']],
 'chama-funds':[['#cmContent','Funds and goals','Leaders create funds and goals. Progress shows here.']],
 'chama-meetings':[['#cmContent input|#cmContent','1. Schedule','Set the meeting and its agenda.'],['#cmContent button','2. Save','Officials record minutes afterwards.']],
 'chama-operations':[['#cmContent input|#cmContent select|#cmContent','1. Your receipt','Submit a contribution receipt or a request here.'],['#cmContent button','2. Send','An officer then checks it.']],
 'chama-insights':[['#cmContent','Insights','Estimates from your records, not a promise or credit score.']],
 'chama-reports':[['#cmContent','Reports','Your statement and the group totals show here.']],
 'chama-audit':[['#cmContent','Audit trail','Officials can see who did what, and when.']]
};
// Guides are for NEW accounts only. Progress is kept per account in a cookie, so logging out (localStorage.clear) does not bring them back.
var NEW_DAYS=7;
function user(){try{var u=JSON.parse(localStorage.getItem('currentUser')||localStorage.getItem('user')||'null');return u&&(u.user||u)}catch(_){return null}}
function read(u){try{var m=document.cookie.match(new RegExp('(?:^|; )necpra_g_'+u.id+'=([^;]*)'));return m?JSON.parse(decodeURIComponent(m[1])):{}}catch(_){return {}}}
function write(u,d){document.cookie='necpra_g_'+u.id+'='+encodeURIComponent(JSON.stringify(d))+'; max-age=34560000; path=/; SameSite=Lax'}
function get(k){var u=user();if(!u||!u.id)return k==='off'?'1':null;var d=read(u);
 if(k==='off'){if(d.off)return '1';if(d.force)return null;var age=Date.now()-Date.parse(u.createdAt);return !(age>=NEW_DAYS*864e5)?null:'1'} // unknown sign-up date counts as new
 return d[k]||null}
function set(k,v){var u=user();if(!u||!u.id)return;var d=read(u);d[k]=v||'1';write(u,d)}
// Modules are preloaded in hidden frames, so wait until this one is really on screen.
function visible(){if(document.hidden)return false;try{var f=window.frameElement;if(f){var r=f.getBoundingClientRect(),s=window.parent.getComputedStyle(f);if(!r.width||!r.height||s.visibility==='hidden'||s.opacity==='0'||r.right<=0||r.left>=window.parent.innerWidth||r.bottom<=0||r.top>=window.parent.innerHeight)return false;var hit=window.parent.document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(hit!==f)return false}}catch(_){}return true}
function page(){var p=(location.pathname.split('/').pop()||'').replace(/\.html$/,'').toLowerCase();return p==='game-v3'?'game':p}
function back(key){set(key+'.step',String(Math.max(step(key)-1,0)));close();setTimeout(check,50)}
function current(){var w=document.getElementById('cmWorkspace');if(w&&w.classList.contains('open')){var t=w.querySelector('.cm-tab.active');return t?'chama-'+t.getAttribute('data-cm-tab'):null}return page()}
function onScreen(el){var r=el.getBoundingClientRect(),cs=getComputedStyle(el);return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight}
function find(spec){var alts=spec.split('|');for(var i=0;i<alts.length;i++){var a=alts[i],list;
 if(a.charAt(0)==='~'){var want=a.slice(1).toLowerCase();list=[].filter.call(document.querySelectorAll('button,a'),function(e){return e.textContent.trim().toLowerCase().indexOf(want)===0})}
 else list=document.querySelectorAll(a);
 for(var j=0;j<list.length;j++)if(onScreen(list[j]))return list[j]}return null}
var live=null,missed=0;
function close(){if(!live)return;document.removeEventListener('click',live.tap,true);live.box.remove();live=null}
// The user moved elsewhere: end that module's guide for good.
function leave(){if(live){set(live.key);close()}}
function step(key){return Math.min(Number(get(key+'.step'))||0,G[key].length)}
function next(key){var n=step(key)+1;missed=0;set(key+'.step',String(n));if(n>=G[key].length)set(key);close();setTimeout(check,350)}
function place(){var el=live.el,ring=live.ring,card=live.card,tip=live.tip;
 if(!el){ring.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);pointer-events:none';card.style.bottom='calc(16px + env(safe-area-inset-bottom,0px))';card.style.top='';tip.style.display='none';return}
 var r=el.getBoundingClientRect(),top=Math.max(r.top-6,2),h=Math.min(r.height+12,innerHeight-top-2),left=Math.max(r.left-6,2),w=Math.min(r.width+12,innerWidth-left-2);
 ring.style.cssText='position:fixed;pointer-events:none;animation:npPulse 1.4s ease-in-out infinite;border:3px solid #22c55e;border-radius:14px;box-shadow:0 0 0 9999px rgba(0,0,0,.55);left:'+left+'px;top:'+top+'px;width:'+w+'px;height:'+h+'px';
 var below=innerHeight-(top+h)>=top,x=Math.min(Math.max(left+w/2,30),innerWidth-30);
 tip.style.cssText='position:fixed;width:0;height:0;border-left:10px solid transparent;border-right:10px solid transparent;pointer-events:none;left:'+(x-10)+'px;'+(below?'top:'+(top+h+4)+'px;border-bottom:12px solid #fff':'bottom:'+(innerHeight-top+4)+'px;border-top:12px solid #fff');
 var room=below?innerHeight-(top+h)-20:top-20;
 if(room<card.offsetHeight){card.style.top=below?'':'12px';card.style.bottom=below?'12px':'';tip.style.display='none';return}
 card.style.top=below?(top+h+15)+'px':'';card.style.bottom=below?'':(innerHeight-top+15)+'px'}
function show(key,i,el){var s=G[key][i],box=document.createElement('div');box.id='npGuide';box.setAttribute('data-key',key);
 box.style.cssText='position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000';
 var n=G[key].length,dots='';for(var k=0;k<n;k++)dots+='<i style="width:'+(k===i?18:7)+'px;height:7px;border-radius:4px;background:'+(k===i?'#087f5b':'#cfe3da')+'"></i>';
 var btn='min-height:42px;border:0;border-radius:21px;font:700 14px system-ui,sans-serif;cursor:pointer;';
 box.innerHTML='<style>@keyframes npPulse{50%{border-color:#a7f3d0}}</style><div></div><div></div><div role="dialog" aria-label="'+s[1]+'" style="position:fixed;left:12px;right:12px;margin:0 auto;max-width:360px;background:#fff;color:#14231d;border-radius:20px;padding:16px 18px;font:15px/1.5 system-ui,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.35)"><div style="display:flex;align-items:center;gap:5px">'+dots+'<span style="flex:1"></span><button type="button" data-skip style="border:0;background:none;color:#5b6f66;font:600 13px system-ui;padding:6px">Skip</button></div><b style="display:block;font-size:18px;margin:8px 0 2px">'+s[1]+'</b><div style="margin-bottom:12px">'+s[2]+'</div><div style="display:flex;gap:8px;align-items:center"><button type="button" data-off style="border:0;background:none;color:#5b6f66;font:13px system-ui;padding:6px 0">Don\u2019t show again</button><span style="flex:1"></span>'+(i?'<button type="button" data-back style="'+btn+'padding:0 16px;background:#eef5f1;color:#14231d">Back</button>':'')+'<button type="button" data-ok style="'+btn+'padding:0 22px;background:#087f5b;color:#fff">'+(i+1<n?'Next':'Got it')+'</button></div></div>';
 box.addEventListener('click',function(e){e.stopPropagation();var t=e.target;if(t.hasAttribute('data-off')){set('off');close()}else if(t.hasAttribute('data-skip')){set(key);close()}else if(t.hasAttribute('data-back'))back(key);else if(t.hasAttribute('data-ok'))next(key)});
 document.body.appendChild(box);
 // Using the highlighted control also moves the guide on; the tap itself goes through to the app.
 var tap=function(e){if(el&&el.contains(e.target))setTimeout(function(){if(live&&live.el===el)next(key)},0)};
 document.addEventListener('click',tap,true);
 live={key:key,i:i,el:el,box:box,ring:box.children[1],tip:box.children[2],card:box.children[3],tap:tap};place()}
function gated(){if(document.getElementById('adultGate'))return true;var fr=document.querySelectorAll('iframe');for(var i=0;i<fr.length;i++){try{if(fr[i].offsetParent&&fr[i].contentDocument.getElementById('adultGate'))return true}catch(_){}}return false}
function check(){if(gated()){close();return}if(get('off')){close();return}var key=current();
 if(live){if(live.key!==key||(!document.hidden&&!visible())){leave();return}
  if((live.el&&(!live.el.isConnected||!onScreen(live.el))))close();else{place();return}}
 if(!key||!G[key]||get(key)||!visible())return;
 var i=step(key),s=G[key][i];if(!s){set(key);return}
 // Only one pointer at a time: the shell waits while a module frame is showing its own.
 try{var fr=document.querySelectorAll('iframe');for(var n=0;n<fr.length;n++){var d=fr[n].contentDocument;if(d&&d.getElementById('npGuide'))return}}catch(_){}
 var el=s[0]?find(s[0]):null;
 if(s[0]&&!el){if(!s[3]&&++missed>=4)next(key);return}
 missed=0;show(key,i,el)}
window.NecpraGuide={leave:leave,reset:function(){var u=user();if(u&&u.id)write(u,{force:1})}};
// In the shell: tapping the navigation ends whatever guide a module frame is showing, at once.
document.addEventListener('click',function(e){if(!e.target.closest||!e.target.closest('.nav-icon,.mobile-nav-icon,#centerActionBtn'))return;
 [].forEach.call(document.querySelectorAll('iframe'),function(f){try{var g=f.contentWindow.NecpraGuide;if(g&&g.leave)g.leave()}catch(_){}})},true);
function start(){
 if(page()==='settings'){var b=document.createElement('button');b.type='button';b.textContent='Show first-time guides again';b.style.cssText='display:block;margin:16px auto 32px;padding:12px 18px;border-radius:12px;border:1px solid #087f5b;background:transparent;color:inherit';b.onclick=function(){window.NecpraGuide.reset();b.textContent='Guides will show again'};document.body.appendChild(b)}
 setTimeout(function(){check();setInterval(check,700);addEventListener('resize',check)},1200)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
