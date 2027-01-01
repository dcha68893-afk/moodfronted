/* Deni book: per-customer running debt. + = took goods on credit, - = paid. Works offline. */
(function () {
  'use strict';
  var ctx, root, list = [], current = null, entries = [], sheet = null, saving = false, syncing = false, depth = 0;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ksh = function (n) { return 'KSh ' + Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 }); };
  var cents = function (n) { return Math.round(Number(n) * 100) / 100; };
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); });
  }
  /* saved on the phone */
  function read(k, d) { try { return JSON.parse(localStorage.getItem('necpra.deni.' + k + '.' + ctx.shopId)) || d; } catch (_) { return d; } }
  function write(k, v) { try { localStorage.setItem('necpra.deni.' + k + '.' + ctx.shopId, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function queue() { return read('queue', []); }
  function retry(e) { return !e.status || e.status >= 500 || e.status === 401; }
  function say(m) { var el = root.querySelector('[data-msg]'); el.textContent = m || ''; el.hidden = !m; }

  async function sync() {
    if (syncing) return '';
    syncing = true;
    var rejected = '';
    try {
      var q;
      while ((q = queue()).length) {
        var job = q[0];
        try { await ctx.api('POST', '/shops/' + ctx.shopId + job.path, job.body); }
        catch (e) { if (retry(e)) break; rejected = 'One saved entry was refused: ' + e.message; }
        write('queue', queue().filter(function (x) { return x.body.id !== job.body.id; }));
      }
    } finally { syncing = false; }
    return rejected;
  }

  function customers() {
    var all = list.slice();
    queue().forEach(function (j) {
      if (j.path === '/customers' && !all.some(function (c) { return c.id === j.body.id; })) all.push({ id: j.body.id, name: j.body.name, phone: j.body.phone, balance: 0 });
    });
    return all;
  }
  function balanceOf(c) {
    return cents(queue().reduce(function (t, j) {
      if (j.body.customerId !== c.id) return t;
      return t + (j.body.kind === 'debt' ? j.body.amount : -j.body.amount);
    }, Number(c.balance) || 0));
  }
  function find(id) { return customers().filter(function (c) { return c.id === id; })[0]; }

  /* Show the saved copy at once, then refresh quietly. */
  async function refresh() {
    draw();
    var shop = ctx.shopId, note = await sync();
    try {
      var fresh = (await ctx.api('GET', '/shops/' + shop + '/deni')).customers || [];
      if (ctx.shopId !== shop) return;
      list = fresh; write('list', list);
      if (current) {
        var got = (await ctx.api('GET', '/shops/' + shop + '/deni/' + current)).entries || [];
        entries = got; write('entries.' + current, got);
      }
    } catch (_) { /* the saved copy stays on screen */ }
    draw();
    if (note) say(note);
  }

  var initials = function (n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase(); };
  function round(kind, id) {
    return '<button type="button" class="dn-round ' + (kind === 'debt' ? 'plus' : 'minus') + '" data-do="' + kind + '" data-id="' + esc(id) + '" aria-label="' + (kind === 'debt' ? 'Add debt' : 'Record payment') + '">' + (kind === 'debt' ? '+' : '−') + '</button>';
  }

  function draw() {
    var body = root.querySelector('[data-body]'), c = current && find(current);
    root.querySelector('h2').textContent = c ? c.name : 'Deni book';
    root.querySelector('[data-sub]').textContent = c ? (c.phone || '') : (ctx.shopName || '');
    say('');
    if (!c) {
      current = null;
      var all = customers().sort(function (a, b) { return balanceOf(b) - balanceOf(a); });
      var total = all.reduce(function (t, x) { return t + Math.max(0, balanceOf(x)); }, 0);
      body.innerHTML = '<div class="dn-hero"><span>Customers owe you</span><b>' + ksh(total) + '</b></div>' +
        (all.length ? '<ul class="dn-list">' + all.map(function (x) {
          var bal = balanceOf(x);
          return '<li><button type="button" class="dn-who" data-open="' + esc(x.id) + '"><i>' + esc(initials(x.name)) + '</i><span>' + esc(x.name) + '<small class="' + (bal > 0 ? 'owes' : '') + '">' + (bal > 0 ? 'Owes ' + ksh(bal) : 'Cleared') + '</small></span></button>' +
            round('paid', x.id) + round('debt', x.id) + '</li>';
        }).join('') + '</ul>' : '<p class="dn-empty">No customers yet.<br>Tap “New customer” to start.</p>') +
        '<button type="button" class="dn-fab" data-do="new">+ New customer</button>';
      return;
    }
    var waiting = queue().filter(function (j) { return j.body.customerId === c.id; }).map(function (j) { return { kind: j.body.kind, amount: j.body.amount, note: j.body.note, createdAt: j.at }; }).reverse();
    var history = waiting.concat(entries);
    body.innerHTML = '<div class="dn-hero"><span>Owes</span><b>' + ksh(balanceOf(c)) + '</b><button type="button" data-do="edit" data-id="' + esc(c.id) + '">✎ Edit amount</button></div>' +
      '<div class="dn-two"><button type="button" class="plus" data-do="debt" data-id="' + esc(c.id) + '">+ Add deni</button><button type="button" class="minus" data-do="paid" data-id="' + esc(c.id) + '">− Reduce (paid)</button></div>' +
      '<button type="button" class="dn-link" data-link="' + esc(c.id) + '">Show this deni in their Necpra account</button><h3>History</h3>' + (history.length ? '<ul class="dn-list">' + history.map(function (e) {
        var debt = e.kind === 'debt';
        return '<li class="dn-entry"><span>' + esc(e.note || (debt ? 'Took goods' : 'Paid')) + '<small>' + (e.createdAt ? esc(new Date(e.createdAt).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })) : '') + '</small></span><b class="' + (debt ? 'owes' : 'paid') + '">' + (debt ? '+ ' : '− ') + (e.id ? '<button type="button" data-eedit="' + esc(e.id) + '">✎</button> <button type="button" data-edel="' + esc(e.id) + '">🗑</button> ' : '') + ksh(e.amount) + '</b></li>';
      }).join('') + '</ul>' : '<p class="dn-empty">No entries yet.</p>');
  }

  /* centred entry box */
  function openSheet(kind, id) {
    var c = id && find(id);
    sheet = { kind: kind, id: id };
    var title = { new: 'New customer', debt: 'Add deni', paid: 'Reduce deni', edit: 'Edit amount owed' }[kind];
    var fields = kind === 'new'
      ? '<label>Name<input name="name" maxlength="120" required></label><label>Phone (optional)<input name="phone" inputmode="tel" maxlength="20"></label>'
      : '<label>' + (kind === 'edit' ? 'Correct amount owed (KSh)' : 'Amount (KSh)') + '<input name="amount" type="number" min="' + (kind === 'edit' ? '0' : '0.01') + '" step="0.01" inputmode="decimal" required' + (kind === 'edit' ? ' value="' + Math.max(0, balanceOf(c)) + '"' : '') + '></label>' +
        (kind === 'edit' ? '' : '<label>What did they take? (optional)<input name="note" maxlength="240" placeholder="e.g. 2kg sugar, 1 bread"></label>');
    var m = root.querySelector('[data-modal]');
    m.innerHTML = '<form><h3>' + title + '</h3>' + (c ? '<p>' + esc(c.name) + ' · owes ' + ksh(balanceOf(c)) + '</p>' : '') + fields +
      '<p data-err role="alert"></p><div class="dn-two"><button type="button" data-cancel>Cancel</button><button class="' + (kind === 'paid' ? 'minus' : kind === 'debt' ? 'plus' : 'main') + '">Save</button></div></form>';
    m.hidden = false;
    var first = m.querySelector('input'); first.focus(); if (first.select) first.select();
  }
  function closeSheet() { sheet = null; root.querySelector('[data-modal]').hidden = true; }

  function submit(ev) {
    ev.preventDefault();
    if (saving || !sheet) return;
    var v = new FormData(ev.target), err = function (m) { ev.target.querySelector('[data-err]').textContent = m; };
    var job, kind = sheet.kind, note = String(v.get('note') || '').trim() || null;
    if (kind === 'new') {
      var name = String(v.get('name')).trim();
      if (!name) return err('Enter the customer name');
      job = { path: '/customers', body: { id: uuid(), name: name, phone: String(v.get('phone')).trim() || null } };
    } else {
      var c = find(sheet.id), amount = cents(v.get('amount')), bal = balanceOf(c);
      if (kind === 'edit') {
        var diff = cents(amount - bal);
        if (!(amount >= 0)) return err('Enter the correct amount');
        if (!diff) return closeSheet();
        kind = diff > 0 ? 'debt' : 'paid'; amount = Math.abs(diff); note = 'Correction';
      }
      if (!(amount > 0)) return err('Enter an amount');
      if (kind === 'paid' && amount > bal) return err('That is more than the customer owes');
      job = { path: '/deni', body: { id: uuid(), customerId: c.id, kind: kind, amount: amount, note: note } };
    }
    saving = true;
    job.at = new Date().toISOString();
    var q = queue(); q.push(job);
    var ok = write('queue', q);
    saving = false;
    if (!ok) return err('Could not save on this phone. Free some storage and try again.');
    closeSheet();
    refresh();
  }

  async function manage(ev) {
    var t = ev.target.closest('[data-link],[data-eedit],[data-edel]'); if (!t) return;
    ev.stopPropagation();
    var base = '/shops/' + ctx.shopId + '/deni';
    try {
      if (t.dataset.link) {
        var u = prompt('Their Necpra username (they must first join your duka)'); if (!u) return;
        await ctx.api('POST', base + '/' + t.dataset.link + '/link', { username: u });
        return say('Linked. They can now see this deni under Shops and orders, My deni.');
      }
      var id = t.dataset.eedit || t.dataset.edel, e = entries.filter(function (x) { return x.id === id; })[0]; if (!e) return;
      if (t.dataset.edel) { if (!confirm('Remove this entry?')) return; await ctx.api('DELETE', base + '/entries/' + id); }
      else {
        var note = prompt('Product taken', e.note || ''); if (note === null) return;
        var amt = prompt('Amount (KSh)', e.amount); if (amt === null) return;
        await ctx.api('PATCH', base + '/entries/' + id, { note: note, amount: Number(amt) });
      }
      await refresh();
    } catch (x) { say(x.message || 'Connect to the internet and try again'); }
  }
  function click(ev) {
    if (ev.target.closest('[data-link],[data-eedit],[data-edel]')) return manage(ev);
    var t = ev.target.closest('button');
    if (ev.target.matches('[data-modal]') || (t && t.hasAttribute('data-cancel'))) return closeSheet();
    if (!t) return;
    if (t.hasAttribute('data-back')) return history.back();
    if (t.dataset.open) {
      current = t.dataset.open; entries = read('entries.' + current, []);
      history.pushState({ deni: 2 }, ''); depth = 2;
      root.scrollTop = 0;
      return refresh();
    }
    if (t.dataset.do) openSheet(t.dataset.do, t.dataset.id);
  }

  /* phone back button: entry box, then customer, then the book */
  function back() {
    if (!root || !root.classList.contains('open')) return;
    if (sheet) { closeSheet(); history.pushState({ deni: depth }, ''); return; }
    if (current) { current = null; depth = 1; draw(); return; }
    depth = 0; root.classList.remove('open');
  }

  function build() {
    var st = document.createElement('style'), p = '.deni-book ';
    st.textContent = '.deni-book{--bg:#f4f6fa;--card:#fff;--ink:#111827;--mute:#6b7280;--line:#e5e7eb;position:fixed;inset:0;z-index:2000;display:none;overflow:auto;background:var(--bg);color:var(--ink)}' +
      '[data-theme="dark"] .deni-book{--bg:#0b1220;--card:#162032;--ink:#f3f4f6;--mute:#9ca3af;--line:#263247}' +
      '.deni-book.open{display:block}' + p + '*{box-sizing:border-box}' + p + '[hidden]{display:none!important}' +
      p + 'header{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:var(--card);border-bottom:1px solid var(--line)}' +
      p + 'h2{margin:0;font-size:1.15rem}' + p + 'header small{color:var(--mute)}' +
      p + 'button,' + p + 'input{font:inherit;color:inherit}' + p + 'button{cursor:pointer;border:0;background:none;min-height:46px}' +
      p + '[data-back]{font-size:1.6rem;min-width:46px}' +
      p + 'main{max-width:560px;margin:0 auto;padding:14px 14px calc(96px + env(safe-area-inset-bottom,0px))}' +
      p + '.dn-hero{background:linear-gradient(135deg,#9f1239,#be123c);color:#fff;border-radius:18px;padding:18px;margin-bottom:14px}' +
      p + '.dn-hero span{display:block;opacity:.85}' + p + '.dn-hero b{display:block;font-size:2rem}' +
      p + '.dn-hero button{margin-top:8px;padding:0 16px;border-radius:23px;background:rgba(255,255,255,.18)}' +
      p + '.dn-list{list-style:none;margin:0;padding:0}' +
      p + '.dn-list li{display:flex;align-items:center;gap:8px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:8px 10px;margin-bottom:8px}' +
      p + '.dn-who{flex:1;min-width:0;display:flex;align-items:center;gap:10px;text-align:left;padding:0}' +
      p + '.dn-who i{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--bg);font-style:normal;font-weight:700}' +
      p + '.dn-who span{min-width:0;overflow-wrap:anywhere;font-weight:600}' + p + 'small{display:block;font-weight:400;color:var(--mute)}' +
      p + '.owes{color:#e11d48}' + p + '.paid{color:#16a34a}' +
      p + '.dn-round{flex:none;width:46px;height:46px;border-radius:50%;font-size:1.6rem;font-weight:700;color:#fff}' +
      p + '.plus{background:#be123c;color:#fff}' + p + '.minus{background:#15803d;color:#fff}' + p + '.main{background:#1d4ed8;color:#fff}' +
      p + '.dn-two{display:flex;gap:10px}' + p + '.dn-two button{flex:1;border-radius:12px;font-weight:700;min-height:52px}' +
      p + '.dn-entry{justify-content:space-between;padding:10px 12px}' + p + '.dn-empty{text-align:center;color:var(--mute);padding:28px 0}' +
      p + '.dn-fab{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));padding:0 22px;min-height:54px;border-radius:27px;background:#1d4ed8;color:#fff;font-weight:700;box-shadow:0 8px 22px rgba(0,0,0,.25)}' +
      p + '[data-msg]{margin:10px 14px;color:#e11d48}' +
      p + '[data-modal]{position:fixed;inset:0;z-index:3;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55)}' +
      p + '[data-modal] form{width:min(380px,100%);max-height:100%;overflow:auto;background:var(--card);border-radius:18px;padding:18px}' +
      p + '[data-modal] h3{margin:0}' + p + '[data-modal] p{color:var(--mute);margin:6px 0}' + p + '[data-err]{color:#e11d48!important}' +
      p + 'label{display:block;margin:10px 0;font-size:.9rem}' + p + 'input{display:block;width:100%;min-height:48px;margin-top:4px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg)}' +
      p + '[data-cancel]{border:1px solid var(--line)}';
    document.head.appendChild(st);
    root = document.createElement('div');
    root.className = 'deni-book';
    root.innerHTML = '<header><button type="button" data-back aria-label="Back">←</button><div><h2></h2><small data-sub></small></div></header><p data-msg role="status" hidden></p><main data-body></main><div data-modal hidden></div>';
    root.addEventListener('click', click);
    root.addEventListener('submit', submit);
    document.body.appendChild(root);
    window.addEventListener('popstate', back);
    window.addEventListener('online', function () { if (root.classList.contains('open')) refresh(); });
  }

  window.DukaDeni = {
    open: function (options) {
      ctx = options; current = null; entries = []; list = read('list', []);
      if (!root) build();
      closeSheet();
      root.classList.add('open');
      history.pushState({ deni: 1 }, ''); depth = 1;
      refresh();
    }
  };
})();
