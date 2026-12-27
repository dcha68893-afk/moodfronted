/* First-time guides: one short card the first time each feature is opened. Shown once per device. */
(function(){
'use strict';
if(window.NecpraGuide)return;
var G={
 chat:['Welcome to NECPRA',['Use the menu buttons to move between Chats, Friends, Groups, Status and more.','Each section explains itself the first time you open it.','Settings lets you change your theme and account details.']],
 message:['Chats',['Tap a chat to open it, or start a new one.','Type your message and tap send. You can also attach a file.','Press and hold or use the menu on a message for more actions.']],
 friend:['Friends',['Search or browse people and send a friend request.','Accept or decline the requests you receive.','Use Nearby to find people close to you, only if you choose to.']],
 group:['Groups',['Create a group and add your friends.','Open a group to chat and share files.','Group admins manage members from the group information screen.']],
 status:['Status',['Share a photo, video or text update.','Tap a friend\u2019s update to view it.','Updates you have seen move to Viewed updates.']],
 money:['Money and Chama',['NECPRA keeps records only. Pay outside the app, then record the receipt.','Create a Chama or open one you belong to.','Inside a Chama you find approvals, funds, meetings, reports and more.']],
 settings:['Settings',['Change your profile, theme and notifications here.','Turn on two-step verification to protect your account.','You can show these guides again from the bottom of this screen.']],
 game:['Games',['Pick a game to start playing.','Use your device back button to return.']],
 duka:['DUKA SMART',['Add your goods under Products.','Use Sell to record each sale.','Check Sales and Dashboard to see how your shop is doing.']],
 tools:['Tools',['Choose a tool or category to open it.','Use your device back button to return.']],
 'chama-overview':['Chama overview',['See your contributions, arrears and fines under My position.','Leaders also see what needs attention.','Use the tabs at the top to open each feature.']],
 'chama-governance':['Approvals',['Submit a proposal or an expense.','Other members approve or reject it.','After approval, the treasurer records the payment made outside the app.']],
 'chama-loans':['Loan records',['Record a loan request with amount and period.','Members agree the interest rate, then vote on the loan.','Officers record the payout and repayments. NECPRA never lends or sends money.']],
 'chama-funds':['Funds and goals',['Leaders create funds and savings goals.','Progress shows how much has been set aside.']],
 'chama-meetings':['Meetings',['Schedule a meeting with its agenda.','Officials record the minutes afterwards.','Cannot attend? Send an absence request under More tools.']],
 'chama-operations':['More tools',['Submit your contribution receipt for an officer to verify.','Send absence or welfare requests, vote in elections or raise a dispute.','Leaders set the contribution policy, fines and documents here.']],
 'chama-insights':['Insights',['Estimates based on your group\u2019s records.','They are a guide only, not a promise or a credit score.']],
 'chama-reports':['Reports',['My statement lists your contributions and fines.','See the group\u2019s income, spending and arrears.']],
 'chama-audit':['Audit trail',['Officials can see who did what, and when.']]
};
var PRE='necpra.guide.';
function get(k){try{return localStorage.getItem(PRE+k)}catch(_){return '1'}}
function set(k){try{localStorage.setItem(PRE+k,'1')}catch(_){}}
// Modules are preloaded in hidden frames, so wait until this one is really on screen.
function visible(){if(document.hidden)return false;try{var f=window.frameElement;if(f){var r=f.getBoundingClientRect(),s=window.parent.getComputedStyle(f);if(!r.width||!r.height||s.visibility==='hidden'||s.opacity==='0'||r.right<=0||r.left>=window.parent.innerWidth||r.bottom<=0||r.top>=window.parent.innerHeight)return false;var hit=window.parent.document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(hit!==f)return false}}catch(_){}return true}
function page(){var p=(location.pathname.split('/').pop()||'').replace(/\.html$/,'').toLowerCase();return p==='game-v3'?'game':p}
function current(){var w=document.getElementById('cmWorkspace');if(w&&w.classList.contains('open')){var t=w.querySelector('.cm-tab.active');return t?'chama-'+t.getAttribute('data-cm-tab'):null}return page()}
function show(key){var g=G[key],box=document.createElement('div');box.id='npGuide';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',g[0]);
 box.style.cssText='position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom,0px))';
 box.innerHTML='<div style="background:#fff;color:#14231d;border-radius:18px;padding:20px;width:100%;max-width:420px;font:14px/1.5 system-ui,sans-serif;max-height:80%;overflow:auto"><h3 style="margin:0 0 10px;font-size:18px;color:#14231d">'+g[0]+'</h3><ol style="margin:0 0 16px;padding-left:20px">'+g[1].map(function(x){return '<li style="margin-bottom:6px;color:#14231d">'+x+'</li>'}).join('')+'</ol><button type="button" data-ok style="width:100%;padding:12px;border:0;border-radius:12px;background:#087f5b;color:#fff;font-weight:700">Got it</button><button type="button" data-off style="width:100%;padding:10px;border:0;background:none;color:#4b5f56">Do not show guides again</button></div>';
 box.addEventListener('click',function(e){e.stopPropagation();if(e.target.hasAttribute('data-off'))set('off');if(e.target.hasAttribute('data-ok')||e.target.hasAttribute('data-off')){set(key);box.remove()}});
 document.body.appendChild(box);box.querySelector('[data-ok]').focus()}
function check(){if(get('off'))return;var key=current(),open=document.getElementById('npGuide');
 if(open){if(open.getAttribute('data-key')!==key)open.remove();return}
 if(!key||!G[key]||get(key)||!visible())return;
 // Only one guide at a time: the shell waits while a module frame is showing its own.
 try{var fr=document.querySelectorAll('iframe');for(var i=0;i<fr.length;i++){var d=fr[i].contentDocument;if(d&&d.getElementById('npGuide'))return}}catch(_){}
 show(key);document.getElementById('npGuide').setAttribute('data-key',key)}
window.NecpraGuide={reset:function(){try{Object.keys(localStorage).forEach(function(k){if(k.indexOf(PRE)===0)localStorage.removeItem(k)})}catch(_){}}};
function start(){
 if(page()==='settings'){var b=document.createElement('button');b.type='button';b.textContent='Show first-time guides again';b.style.cssText='display:block;margin:16px auto 32px;padding:12px 18px;border-radius:12px;border:1px solid #087f5b;background:transparent;color:inherit';b.onclick=function(){window.NecpraGuide.reset();b.textContent='Guides will show again'};document.body.appendChild(b)}
 setTimeout(function(){check();setInterval(check,900)},1200)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
