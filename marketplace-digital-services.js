(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const readToken=()=>{
  try{const a=window.getAuthSession&&window.getAuthSession();if(a&&a.token)return a.token;}catch(_){}
  try{const raw=localStorage.getItem('kynecta_auth');if(raw){const a=JSON.parse(raw);if(a&&typeof a.token==='string'&&a.token)return a.token;}}catch(_){}
  return window.__kynToken||window.__accessToken||window.__PARENT_SESSION__?.token||localStorage.getItem('authToken')||localStorage.getItem('token')||localStorage.getItem('necpa_token')||localStorage.getItem('accessToken')||'';
};
const directApi=async(method,path,body)=>{
  const token=readToken();
  const base=(window.API_BASE_URL||window.__kynAPI?.baseUrl||window.__getApiBase?.()||'').replace(/\/api\/?$/,'').replace(/\/$/,'');
  const r=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  let d={};try{d=await r.json();}catch(_){}
  if(!r.ok)throw new Error(d.message||d.error||'Request failed ('+r.status+')');
  return d;
};
// FIX: _ecomApiCall can resolve null or a {error:true,...} object instead of throwing. Callers then read
// r.data.* and crashed (or showed nothing). Any such result is now treated as a failure and retried once
// through a direct authenticated fetch, so the tabs either show data or a clear error - never a blank panel.
const api=async(method,path,body)=>{
  if(typeof window._ecomApiCall==='function'){
    try{
      const r=await window._ecomApiCall(method,path,body);
      const bad=r==null||r.error===true||r.ok===false||r.success===false;
      if(!bad)return r;
    }catch(_){}
  }
  return directApi(method,path,body);
};
const css=()=>{if(document.getElementById('digitalServicesCss'))return;const s=document.createElement('style');s.id='digitalServicesCss';s.textContent='.dsvc{padding:12px;max-width:760px;margin:0 auto;box-sizing:border-box}.dsvc *{box-sizing:border-box}.dsvc-hero{position:relative;overflow:hidden;border-radius:22px;padding:20px;margin-bottom:14px;background:linear-gradient(135deg,#0d47a1,#1565c0 48%,#00a8e8);color:#fff}.dsvc-kicker{font-size:11px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;opacity:.85}.dsvc-title{font-size:24px;font-weight:900;margin:4px 0}.dsvc-sub{font-size:12px;line-height:1.5;opacity:.92}.dsvc-nav{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin-bottom:14px}.dsvc-nav button{border:1px solid #e5e7eb;background:#fff;border-radius:13px;padding:10px 5px;font-weight:900;font-size:11px;color:#344054}.dsvc-nav button.active{background:#0d47a1;color:#fff;border-color:#0d47a1}.dsvc-card{background:#fff;border:1px solid #e8eaee;border-radius:18px;padding:14px;margin-bottom:11px;box-shadow:0 3px 14px rgba(16,24,40,.05)}.dsvc-section-title{font-size:18px;font-weight:900;margin:0 0 4px}.dsvc-section-sub{font-size:11px;color:#667085;line-height:1.45}.dsvc-label{display:block;font-size:12px;font-weight:800;color:#344054;margin:12px 0 5px}.dsvc-input{width:100%;padding:13px;border:1px solid #d9dee7;border-radius:12px;background:#fff;font:inherit}.dsvc-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}.dsvc-product{position:relative;border:1px solid #dfe3e8;border-radius:14px;background:#fff;padding:12px;text-align:left;min-height:78px}.dsvc-product strong{display:block;font-size:16px}.dsvc-product small{display:block;color:#667085;margin-top:3px}.dsvc-product b{display:block;margin-top:7px;font-size:13px}.dsvc-product.sel{border:2px solid #0d47a1;background:#eef6ff;padding:11px}.dsvc-badge{position:absolute;right:7px;top:7px;font-size:8px;font-weight:900;text-transform:uppercase;background:#e8f1ff;color:#0d47a1;border-radius:8px;padding:3px 5px}.dsvc-btn{width:100%;border:0;border-radius:13px;background:#0d47a1;color:#fff;padding:14px;font-weight:900;font-size:14px;margin-top:12px}.dsvc-btn:disabled{opacity:.5}.dsvc-note{font-size:11px;color:#667085;line-height:1.45;margin-top:8px}.dsvc-alert{border-radius:13px;padding:11px;background:#fff7e6;color:#8a4b00;font-size:11px;line-height:1.45;margin-top:10px}.dsvc-soon{opacity:.62}.dsvc-status{text-align:center;padding:26px 10px}.dsvc-spin{font-size:28px;margin-bottom:8px}.dsvc-success{color:#087443;font-weight:900}.dsvc-fail{color:#b42318;font-weight:900}.dsvc-pending{color:#a15c00;font-weight:900}.dsvc-hrow{display:flex;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #edf0f3;font-size:12px}.dsvc-hrow:last-child{border-bottom:0}.dsvc-source{font-size:10px;color:#98a2b3;text-align:center;margin:12px 0}@media(max-width:480px){.dsvc-grid{grid-template-columns:repeat(2,1fr)}.dsvc-nav{grid-template-columns:repeat(2,1fr)}}';document.head.appendChild(s)};
let cfg=null,cfgAt=0,tab='home';
let DATA_CATALOG=[],query='',sort='popular';
const TABS={home:['✨','All',()=>true],data:['📶','Data',p=>p.category==='Data'],airtime:['📱','Airtime',p=>p.category==='Airtime offers'],minutes:['☎️','Minutes',p=>p.category==='Minutes'],sms:['💬','SMS',p=>/sms/i.test(p.id)]};

const AIRTIME_AMOUNTS=[10,20,50,100,200,500,1000,2000,5000];
let selectedAirtime=null,selectedData=null;
// FIX: loadConfig() was called by renderBody() but never defined anywhere, so every tab (Overview, Airtime,
// Data, History) threw a ReferenceError and rendered nothing. Failures are NOT cached so "Try again" works.
// OFFLINE: the catalogue must stay visible without a connection. The last server settings are saved on the phone; with none saved yet the
// built-in catalogue is shown. Payment is never possible offline (M-Pesa needs the server), so orders are only SAVED and paid by a tap later.
const CFG_KEY='necpra_dsvc_cfg_v1';
const uid=()=>{try{const p=JSON.parse(atob(readToken().split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));return String(p.userId||p.id||p.sub||'me')}catch(_){return 'me'}};
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(_){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(_){return false}}};
const noNet=e=>navigator.onLine===false||!!(e&&(e.offlineBlocked||e.name==='AbortError'||e.name==='TypeError'||/failed to fetch|offline|network|\((502|503|504)\)/i.test(e.message||'')));
const ordersKey=()=>'necpra_dsvc_orders_v1_'+uid(),histKey=()=>'necpra_dsvc_history_v1_'+uid();
const orders=()=>{const l=store.get(ordersKey(),[]);return Array.isArray(l)?l:[]};
// Same bundles and prices as the server, so the list is on screen before the server answers.
const BASE_CATALOG=[{"sku":"saf-1gb-1h","category":"Data","label":"1 GB · 1 hour","quantity":1.0,"unit":"GB","validity":"1 hour","costPrice":20,"sellPrice":22},{"sku":"saf-250mb-24h","category":"Data","label":"250 MB · 24 hours","quantity":250.0,"unit":"MB","validity":"24 hours","costPrice":20,"sellPrice":22},{"sku":"saf-750mb-50sms-24h","category":"Data","label":"750 MB + 50 SMS · 24 hours","quantity":750.0,"unit":"MB","validity":"24 hours","costPrice":50,"sellPrice":52},{"sku":"saf-400mb-7d","category":"Data","label":"400 MB · 7 days","quantity":400.0,"unit":"MB","validity":"7 days","costPrice":50,"sellPrice":52},{"sku":"saf-1-5gb-24h","category":"Data","label":"1.5 GB · 24 hours","quantity":1.5,"unit":"GB","validity":"24 hours","costPrice":99,"sellPrice":101},{"sku":"saf-1gb-midnight","category":"Data","label":"1 GB · till midnight","quantity":1.0,"unit":"GB","validity":"till midnight","costPrice":55,"sellPrice":57},{"sku":"saf-1-5gb-3h","category":"Data","label":"1.5 GB · 3 hours","quantity":1.5,"unit":"GB","validity":"3 hours","costPrice":50,"sellPrice":52},{"sku":"saf-20min-midnight","category":"Minutes","label":"20 Minutes · till midnight","quantity":20.0,"unit":"MIN","validity":"till midnight","costPrice":20,"sellPrice":22},{"sku":"saf-50min-midnight","category":"Minutes","label":"50 Minutes · till midnight","quantity":50.0,"unit":"MIN","validity":"till midnight","costPrice":50,"sellPrice":52},{"sku":"saf-100min-midnight","category":"Minutes","label":"100 Minutes · till midnight","quantity":100.0,"unit":"MIN","validity":"till midnight","costPrice":100,"sellPrice":102},{"sku":"saf-150min-5h","category":"Minutes","label":"150 Minutes · 5 hours","quantity":150.0,"unit":"MIN","validity":"5 hours","costPrice":50,"sellPrice":52},{"sku":"saf-air40-24h","category":"Airtime offers","label":"KES 40 airtime · 24 hours","quantity":40.0,"unit":"KES","validity":"24 hours","costPrice":20,"sellPrice":22},{"sku":"saf-air100-24h","category":"Airtime offers","label":"KES 100 airtime · 24 hours","quantity":100.0,"unit":"KES","validity":"24 hours","costPrice":50,"sellPrice":52},{"sku":"saf-air200-24h","category":"Airtime offers","label":"KES 200 airtime · 24 hours","quantity":200.0,"unit":"KES","validity":"24 hours","costPrice":100,"sellPrice":102}].map(p=>({category:p.category,id:p.sku,label:p.label,validity:p.validity,unit:p.unit,quantity:p.quantity,cost:p.costPrice,sellPrice:p.sellPrice,badge:'Available'}));
const savedCatalog=s=>Array.isArray(s?.dataCatalog)&&s.dataCatalog.length?s.dataCatalog:BASE_CATALOG;
// Re-draws only if the fresh answer differs, keeping what the customer already typed or picked.
function refreshBehind(container){
  const before=JSON.stringify([DATA_CATALOG,!!cfg.data?.enabled]),wasPending=!!cfg.pending;
  loadConfig(true).then(()=>{
    if(!container.isConnected||tab==='history'||!wasPending&&JSON.stringify([DATA_CATALOG,!!cfg.data?.enabled])===before&&!cfg.offline)return;
    const phone=container.querySelector('#dsvcPhone')?.value,payer=container.querySelector('#dsvcPayer')?.value,diff=container.querySelector('#dsvcPayDiff')?.checked,pick=selectedData?.id;
    renderBody(container).then(()=>{
      const set=(id,v)=>{const e=container.querySelector(id);if(e&&v)e.value=v};set('#dsvcPhone',phone);set('#dsvcPayer',payer);
      if(diff&&container.querySelector('#dsvcPayDiff'))container.querySelector('#dsvcPayDiff').click();
      if(pick)container.querySelector('[data-data-id="'+pick+'"]')?.click();
    });
  }).catch(e=>{const m=container.querySelector('#dsvcMsg');if(m)m.textContent=e.message||'Could not check delivery. Try again.'});
}
async function loadConfig(force){
  // The agent goes on and off line, so a server answer is only trusted for a few seconds.
  if(cfg&&!cfg.offline&&!force&&(cfg.pending||Date.now()-cfgAt<10000))return cfg;
  try{
    if(navigator.onLine===false)throw Object.assign(new Error('Offline'),{offlineBlocked:true});
    const r=await api('GET','/airtime/config?t='+Date.now());
    cfg=(r&&r.data)||r||{};
    const catalogResponse=await api('GET','/airtime/catalog');
    const products=catalogResponse?.data?.products||[];
    DATA_CATALOG=products.filter(p=>p.network==='safaricom').map(p=>({category:p.category||'Data',id:p.sku,label:p.name,validity:p.validity,unit:p.unit,quantity:p.quantity,cost:Number(p.costPrice),sellPrice:Number(p.sellPrice),badge:'Available'}));
    cfgAt=Date.now();
    store.set(CFG_KEY,{...cfg,dataCatalog:DATA_CATALOG});
  }catch(e){
    if(!noNet(e))throw e;
    const s=store.get(CFG_KEY,null);
    cfg=s?{...s,offline:true,saved:true}:{airtime:{enabled:false,profitKes:2},data:{enabled:false},offline:true,saved:false};
    DATA_CATALOG=savedCatalog(s);
  }
  return cfg;
}
const ussd=kind=>'<div class="dsvc-alert"><b>Need it right now without internet?</b><br>Use Safaricom\'s own menu (not processed by Necpra): <a href="tel:'+(kind==='data'?'*544%23':'*334%23')+'"><b>Dial '+(kind==='data'?'*544# for data bundles':'*334# for M-PESA airtime')+'</b></a></div>';
const offlineBanner=c=>'<div class="dsvc-alert"><b>You are offline.</b><br>'+(c.saved?'Showing the packages and settings saved on this phone.':'Showing the built-in catalogue. Final price is confirmed when you reconnect.')+' You can save an order now and pay when you are back online. Nothing is charged until you tap Pay.</div>';
function saveOrder(container,p){
  const body=container.querySelector('#dsvcBody'),msg=body.querySelector('#dsvcMsg');
  const ph=String(p.phone||'').replace(/[\s-]/g,''),ok=v=>/^(?:\+?254|0)[17]\d{8}$/.test(v);
  const say=t=>{if(msg)msg.textContent=t};
  if(!ok(ph))return say('Enter a valid Kenyan mobile number.');
  if(p.payerPhone&&!ok(String(p.payerPhone).replace(/[\s-]/g,'')))return say('Enter a valid M-Pesa number to pay from.');
  if(p.serviceType==='airtime'&&!(p.amount>=10&&p.amount<=10000))return say('Airtime amount must be between KES 10 and KES 10,000.');
  const list=orders();list.unshift({...p,idempotencyKey:crypto.randomUUID(),savedAt:Date.now()});
  if(!store.set(ordersKey(),list.slice(0,20)))return say('Could not save on this phone.');
  renderBody(container);
}
function savedOrdersCard(container){
  const body=container.querySelector('#dsvcBody'),list=orders();if(!body||!list.length)return;
  const off=navigator.onLine===false||!!cfg?.offline,card=document.createElement('div');card.className='dsvc-card';
  card.innerHTML='<div class="dsvc-section-title">Saved orders (not paid)</div>'+list.map(o=>'<div class="dsvc-hrow"><div><b>'+esc(o.serviceType==='airtime'?'Airtime KES '+o.amount:o.bundleName)+'</b><br><span>'+esc(o.phone)+'</span></div><div><button data-pay="'+esc(o.idempotencyKey)+'" '+(off?'disabled':'')+'>'+(off?'Pay when online':'Pay now')+'</button> <button data-drop="'+esc(o.idempotencyKey)+'">Remove</button></div></div>').join('')+'<div class="dsvc-note" data-omsg></div>';
  body.appendChild(card);
  const drop=k=>store.set(ordersKey(),orders().filter(o=>o.idempotencyKey!==k));
  card.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>{drop(b.dataset.drop);renderBody(container)});
  card.querySelectorAll('[data-pay]').forEach(b=>b.onclick=async()=>{
    const o=orders().find(x=>x.idempotencyKey===b.dataset.pay),m=card.querySelector('[data-omsg]');if(!o)return;
    b.disabled=true;m.textContent='Starting M-Pesa…';
    try{const {savedAt,...p}=o,r=await api('POST','/airtime/purchase',p);drop(o.idempotencyKey);prompted(container,r);}
    catch(e){b.disabled=false;m.textContent=e.message||'Unable to start payment.';
      // a network failure keeps the same key (safe to retry, never charged twice); a definite refusal gets a fresh one
      if(!noNet(e))store.set(ordersKey(),orders().map(x=>x.idempotencyKey===o.idempotencyKey?{...x,idempotencyKey:crypto.randomUUID()}:x)),setTimeout(()=>renderBody(container),2500);}
  });
}
function prompted(container,r){
  const body=container.querySelector('#dsvcBody'),tx=r.data.transaction;
  body.innerHTML='<div class="dsvc-card dsvc-status"><div class="dsvc-spin">📲</div><b>M-Pesa prompt sent</b><p class="dsvc-note">'+esc(r.data.customerMessage||'Enter your M-Pesa PIN on your phone.')+'</p><p class="dsvc-note">Transaction: '+esc(tx.id)+'</p><div id="dsvcPoll">Waiting for payment…</div></div>';
  poll(container,tx.id);
}
const profitKes=()=>Math.max(0,Number(cfg?.airtime?.profitKes??2));
const customerPrice=n=>Math.round((Number(n)+profitKes())*100)/100;
const priceLabel=n=>customerPrice(n)===Number(n)?'KES '+Number(n).toFixed(2):'Pay KES '+customerPrice(n).toFixed(2);
function shell(container,opts){
  opts=opts||{};tab=(TABS[opts.tab]||opts.tab==='history')?opts.tab:'home';css();
  container.innerHTML='<div class="dsvc"><div class="dsvc-hero"><div class="dsvc-kicker">NECPRA Wallet</div><div class="dsvc-title">Airtime &amp; Data</div><div class="dsvc-sub">Choose a product, enter the recipient and pay securely with M-Pesa.</div></div><div class="dsvc-nav"><button data-tab="home">Shop</button><button data-tab="history">History</button></div><div id="dsvcBody"></div></div>';
  container.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;renderBody(container)});renderBody(container);
  const net=()=>{if(!container.isConnected){window.removeEventListener('online',net);window.removeEventListener('offline',net);return}cfg=null;if(!container.querySelector('#dsvcPoll'))renderBody(container)};
  window.addEventListener('online',net);window.addEventListener('offline',net);
  // While checkout is closed, keep asking so it opens by itself when the agent comes online.
  clearInterval(container.__dsvcTimer);
  const timer=container.__dsvcTimer=setInterval(()=>{
    if(!container.isConnected)return clearInterval(timer);
    const a=document.activeElement,typing=a&&a.tagName==='INPUT'&&container.contains(a);
    if(container.querySelector('.ds-sheet')||document.hidden||navigator.onLine===false||!cfg||cfg.pending||cfg.data?.enabled||typing||tab==='history'||container.querySelector('#dsvcPoll'))return;
    refreshBehind(container);
  },15000);
}
let _renderSeq=0;
function markActive(container){container.querySelectorAll('.dsvc-nav [data-tab]').forEach(b=>b.classList.toggle('active',(b.dataset.tab==='history')===(tab==='history')));}
async function renderBody(container){
  const seq=++_renderSeq;markActive(container);
  const body=container.querySelector('#dsvcBody');if(!body)return;
  if(tab==='history')return historyView(container);
  if(!cfg&&navigator.onLine!==false){
    // Show the list now; checkout stays closed until the server confirms the agent is online.
    const s=store.get(CFG_KEY,null);DATA_CATALOG=savedCatalog(s);
    cfg={airtime:{enabled:false,profitKes:s?.airtime?.profitKes??2},data:{enabled:false},pending:true};
    refreshBehind(container);
  }
  if(!cfg||cfg.offline)body.innerHTML='<div class="dsvc-card dsvc-status"><div class="dsvc-spin">⏳</div>Loading…</div>';
  let c;
  try{c=await loadConfig();}
  catch(e){
    if(seq!==_renderSeq)return;
    body.innerHTML='<div class="dsvc-card dsvc-status"><b>Could not load Digital Services.</b><div class="dsvc-note">'+esc(e&&e.message||'Check your connection and try again.')+'</div><button class="dsvc-btn" id="dsvcRetry">Try again</button></div>';
    const r=body.querySelector('#dsvcRetry');if(r)r.onclick=()=>renderBody(container);
    return;
  }
  if(seq!==_renderSeq)return;
  try{
  if(TABS[tab]){await dataView(container,c);return savedOrdersCard(container);}
  }catch(e){
    console.error('[DigitalServices] render failed',e);
    body.innerHTML='<div class="dsvc-card dsvc-status"><b>Something went wrong.</b><div class="dsvc-note">'+esc(e&&e.message||'')+'</div><button class="dsvc-btn" id="dsvcRetry">Try again</button></div>';
    const r=body.querySelector('#dsvcRetry');if(r)r.onclick=()=>{cfg=null;renderBody(container);};
  }
}
function phoneField(){return '<label class="dsvc-label">Recipient phone number</label><input id="dsvcPhone" class="dsvc-input" inputmode="tel" autocomplete="tel" placeholder="07XX XXX XXX"><label class="dsvc-note" style="display:flex;gap:8px;align-items:center;margin:10px 0 4px"><input type="checkbox" id="dsvcPayDiff"> Pay from a different M-Pesa number</label><input id="dsvcPayer" class="dsvc-input" inputmode="tel" autocomplete="off" placeholder="M-Pesa number to pay from (07XX XXX XXX)" style="display:none"><div class="dsvc-note">The M-Pesa prompt goes to the number you pay from (the recipient\'s number unless you change it).</div>';}
document.addEventListener('change',function(e){if(e.target&&e.target.id==='dsvcPayDiff'){var f=document.getElementById('dsvcPayer');if(f){f.style.display=e.target.checked?'block':'none';if(e.target.checked)f.focus()}}});
async function airtimeView(container,c){
  const body=container.querySelector('#dsvcBody');if(!c.airtime?.enabled&&!c.offline){body.innerHTML='<div class="dsvc-card dsvc-status"><b>Airtime is unavailable.</b><div class="dsvc-note">Airtime offers are listed under Data.</div></div>';return}
  selectedAirtime=null;
  body.innerHTML=(c.offline?offlineBanner(c):'')+'<div class="dsvc-card"><div class="dsvc-section-title">📱 Airtime</div><div class="dsvc-section-sub">Send airtime directly to a Kenyan mobile number.</div>'+phoneField()+'<label class="dsvc-label">Choose airtime</label><div class="dsvc-grid">'+AIRTIME_AMOUNTS.map(x=>'<button class="dsvc-product" data-amount="'+x+'"><strong>KES '+x+'</strong><small>Receive airtime</small><b>'+priceLabel(x)+'</b></button>').join('')+'</div><label class="dsvc-label">Custom amount</label><input id="dsvcAmount" class="dsvc-input" inputmode="decimal" placeholder="KES 10 – KES 10,000"><div class="dsvc-note">Kenya Airtime API limit: KES 10 minimum, KES 10,000 maximum.'+' Includes KES '+profitKes().toFixed(2)+' NECPRA profit.'+'</div><button id="dsvcBuy" class="dsvc-btn">'+(c.offline?'Save order for later':'Continue with M-Pesa')+'</button><div id="dsvcMsg" class="dsvc-note"></div></div>'+(c.offline?ussd('airtime'):'');
  body.querySelectorAll('[data-amount]').forEach(b=>b.onclick=()=>{selectedAirtime=Number(b.dataset.amount);body.querySelector('#dsvcAmount').value=selectedAirtime;body.querySelectorAll('[data-amount]').forEach(x=>x.classList.toggle('sel',x===b))});
  body.querySelector('#dsvcAmount').oninput=e=>{selectedAirtime=Number(e.target.value);body.querySelectorAll('[data-amount]').forEach(x=>x.classList.remove('sel'))};
  body.querySelector('#dsvcBuy').onclick=()=>purchase(container,{serviceType:'airtime',amount:selectedAirtime,phone:body.querySelector('#dsvcPhone').value});
}
async function dataView(container,c){
  const body=container.querySelector('#dsvcBody'),on=!!c.data?.enabled,can=on||c.offline;selectedData=null;
  const price=p=>Number(p.sellPrice??customerPrice(p.cost));
  if(!document.getElementById('dsvcShopCss')){const st=document.createElement('style');st.id='dsvcShopCss';st.textContent='.ds-search{width:100%;padding:12px 16px;border-radius:999px;border:1px solid #8884;background:transparent;color:inherit;font-size:15px}.ds-row{display:flex;gap:8px;overflow-x:auto;padding:10px 0}.ds-chip{white-space:nowrap;padding:8px 14px;border-radius:999px;border:1px solid #8884;background:transparent;color:inherit;font-weight:700}.ds-chip.on{background:#1565c0;border-color:#1565c0;color:#fff}.ds-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:10px}.ds-card{display:flex;flex-direction:column;border:1px solid #8883;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px #0001}.ds-top{background:linear-gradient(135deg,#0d47a1,#00a8e8);color:#fff;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;font-size:11px}.ds-top b{font-size:19px}.ds-mid{padding:10px 12px;flex:1}.ds-mid strong{display:block;margin-bottom:4px}.ds-mid small{opacity:.7}.ds-buy{margin:0 12px 12px;padding:10px;border:0;border-radius:12px;background:#f57c00;color:#fff;font-weight:800}.ds-buy:disabled{opacity:.4}.ds-sheet{position:fixed;inset:0;z-index:9999;background:#0008;display:flex;align-items:flex-end;justify-content:center}.ds-panel{width:100%;max-width:560px;max-height:90vh;overflow:auto;border-radius:22px 22px 0 0;background:#fff;color:#111;padding:18px}';document.head.appendChild(st)}
  body.innerHTML=(c.offline?offlineBanner(c):'')+(can?'':c.pending?'<div class="dsvc-note">Checking delivery…</div>':'<div class="dsvc-alert"><b>'+(c.data?.reason==='not_enabled'?'Delivery is not enabled on the server yet.':'The delivery agent is offline right now.')+'</b><br>No payment can be started yet. This page checks again automatically.</div>')
    +'<input class="ds-search" id="dsSearch" type="search" placeholder="Search data, minutes, price…" value="'+esc(query)+'"><div class="ds-row">'+Object.entries(TABS).map(([k,t])=>'<button class="ds-chip'+(k===tab?' on':'')+'" data-chip="'+k+'">'+t[0]+' '+t[1]+'</button>').join('')+'<select class="ds-chip" id="dsSort"><option value="popular">Sort</option><option value="low">Price: low</option><option value="high">Price: high</option></select></div><div class="ds-grid" id="dsGrid"></div><div id="dsSheet"></div>'+(c.offline?ussd('data'):'');
  const grid=body.querySelector('#dsGrid'),sheet=body.querySelector('#dsSheet');
  const open=p=>{selectedData=p;
    sheet.innerHTML='<div class="ds-sheet"><div class="ds-panel"><button class="ds-chip" id="dsClose">✕ Close</button><h3>'+esc(p.label)+'</h3><div>Valid: '+esc(p.validity)+' · Safaricom · <b>KES '+price(p).toFixed(2)+'</b></div>'+phoneField()+'<button id="dsvcBuy" class="dsvc-btn">'+(c.offline?'Save order for later':'Pay with M-Pesa')+'</button><div id="dsvcMsg" class="dsvc-note"></div></div></div>';
    sheet.querySelector('#dsClose').onclick=()=>{sheet.innerHTML='';selectedData=null};
    sheet.querySelector('#dsvcBuy').onclick=()=>purchase(container,{serviceType:'data',sku:p.id,bundleName:p.label,amount:p.cost,phone:sheet.querySelector('#dsvcPhone').value});};
  const draw=()=>{const q=query.trim().toLowerCase(),list=DATA_CATALOG.filter(p=>TABS[tab][2](p)&&(p.label+' '+p.validity+' '+p.category+' '+price(p)).toLowerCase().includes(q));
    if(sort!=='popular')list.sort((a,b)=>sort==='low'?price(a)-price(b):price(b)-price(a));
    grid.innerHTML=list.map(p=>'<div class="ds-card"><div class="ds-top"><span>Safaricom</span><b>KES '+price(p)+'</b></div><div class="ds-mid"><strong>'+esc(p.label)+'</strong><small>'+esc(p.validity)+'</small></div><button class="ds-buy" data-data-id="'+esc(p.id)+'"'+(can?'':' disabled')+'>Buy</button></div>').join('')||'<div class="dsvc-note">No offers match.</div>';
    grid.querySelectorAll('[data-data-id]').forEach(b=>b.onclick=()=>open(DATA_CATALOG.find(x=>x.id===b.dataset.dataId)));};
  body.querySelector('#dsSearch').oninput=e=>{query=e.target.value;draw()};
  const so=body.querySelector('#dsSort');so.value=sort;so.onchange=()=>{sort=so.value;draw()};
  body.querySelectorAll('[data-chip]').forEach(b=>b.onclick=()=>{tab=b.dataset.chip;renderBody(container)});
  draw();
}
async function purchase(container,p){
  const body=container.querySelector('#dsvcBody'),btn=body.querySelector('#dsvcBuy'),msg=body.querySelector('#dsvcMsg');
  if(!p.amount||p.amount<=0||!p.phone){if(msg)msg.textContent='Enter the recipient number and amount.';return}
  const pc=body.querySelector('#dsvcPayDiff'),pf=body.querySelector('#dsvcPayer');
  if(pc&&pc.checked){if(!pf||!String(pf.value).trim()){if(msg)msg.textContent='Enter the M-Pesa number to pay from.';return}p={...p,payerPhone:pf.value}}
  if(cfg?.offline||navigator.onLine===false)return saveOrder(container,p);
  const label=btn.textContent;btn.disabled=true;btn.textContent='Starting M-Pesa…';
  const key=crypto.randomUUID();
  try{prompted(container,await api('POST','/airtime/purchase',{...p,idempotencyKey:key}));}
  catch(e){btn.disabled=false;btn.textContent=label;if(msg)msg.textContent=noNet(e)?'Connection lost. Check your M-Pesa messages and History before trying again.':(e.message||'Unable to start payment.')}
}
async function poll(container,id){let tries=0;let stopped=false;const maxTries=360;const tick=async()=>{if(stopped||!container.isConnected)return;tries++;try{const r=await api('GET','/airtime/transactions/'+encodeURIComponent(id));const t=r.data.transaction;const el=container.querySelector('#dsvcPoll');if(!el)return;if(t.status==='success'){el.innerHTML='<span class="dsvc-success">✓ '+(t.serviceType==='airtime'?'Airtime delivered':esc(t.bundleName||'Bundle')+' delivered')+'</span>';stopped=true;setTimeout(()=>{if(el.isConnected){if(tab==='home'||tab==='history')tab='data';renderBody(container)}},4000);return}if(['failed','refund_required','refunded','reversed'].includes(t.status)){const why=esc(t.failureReason||r.data.failureReason||t.status);el.innerHTML='<span class="dsvc-fail">'+(t.providerStatus==='worker_uncertain'?'Payment received. Still confirming delivery, please check your phone before buying again. ':t.status==='failed'?'M-Pesa payment failed: ':t.status==='refunded'||t.status==='reversed'?'Delivery failed — payment refunded: ':'Payment received — delivery needs attention. Refund review required: ')+why+'</span>';stopped=true;return}if(t.status==='fulfilling'){el.innerHTML='<span class="dsvc-pending">✓ Payment received. Your bundle is being purchased by the Bingwa agent…</span>'; }else if(t.status==='paid'){el.innerHTML='<span class="dsvc-pending">✓ Payment received. Waiting for the Bingwa agent to claim your order. Your payment is recorded; do not pay again.</span>';}else if(t.status==='prompt_sent'||t.status==='created'){el.textContent='Waiting for M-PESA payment confirmation…';}else{el.textContent='Checking payment and delivery status…';}}catch(e){const el=container.querySelector('#dsvcPoll');if(el)el.textContent='Connection interrupted. NECPRA will keep checking this order when the connection returns.';}if(tries<maxTries&&!stopped)setTimeout(tick,5000);else if(!stopped){const el=container.querySelector('#dsvcPoll');if(el)el.innerHTML='<span class="dsvc-pending">Your order is still being processed. Do not pay again. Open History to check its latest status or contact NECPRA support with transaction ID '+esc(id)+'.</span>';}};tick()}
async function historyView(container){const body=container.querySelector('#dsvcBody');body.innerHTML='<div class="dsvc-card dsvc-status">Loading history…</div>';try{let rows,old=false;try{const r=await api('GET','/airtime/history');rows=r.data?.transactions||[];store.set(histKey(),rows)}catch(e){if(!noNet(e))throw e;rows=store.get(histKey(),[]);old=true}body.innerHTML=(old?'<div class="dsvc-alert">Offline: showing history saved on this phone.</div>':'')+'<div class="dsvc-card dsvc-history"><h3>Digital service history</h3>'+(rows.length?rows.map(t=>'<div class="dsvc-hrow"><div><b>'+esc(t.serviceType==='airtime'?'Airtime':'Mobile Data')+'</b><br><span>'+esc(t.recipientPhone)+'</span></div><div style="text-align:right"><b>KES '+esc(t.sellPrice)+'</b><br><span class="'+(t.status==='success'?'dsvc-success':['failed','refund_required'].includes(t.status)?'dsvc-fail':'dsvc-pending')+'">'+esc(t.status)+'</span></div></div>').join(''):'No digital-service purchases yet.')+'</div>';savedOrdersCard(container);}catch(e){body.innerHTML='<div class="dsvc-card">Unable to load history.</div>'}}
window.__renderDigitalServices=shell;
})();