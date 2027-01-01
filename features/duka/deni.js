/* Deni book: per-customer running debt. + = took goods on credit, - = paid. Works offline. */
(function () {
  'use strict';
  var ctx, root, list = [], current = null, adding = false;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ksh = function (n) { return 'KSh ' + Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 }); };
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); });
  }
  function key() { return 'necpra.deni.queue.' + ctx.shopId; }
  function queue() { try { return JSON.parse(localStorage.getItem(key()) || '[]'); } catch (_) { return []; } }
  function saveQueue(q) { localStorage.setItem(key(), JSON.stringify(q)); }
  function offline(e) { return !e.status || e.status >= 500 || e.status === 401; }
  function say(m) { var el = root.querySelector('[data-msg]'); if (el) el.textContent = m || ''; }

  var syncing = false;
  async function sync() {
    if (!ctx || syncing) return;
    syncing = true;
    var rejected = '';
    try {
      var q;
      while ((q = queue()).length) {
        var job = q[0];
        try { await ctx.api('POST', '/shops/' + ctx.shopId + job.path, job.body); }
        catch (e) { if (offline(e)) break; rejected = 'One saved entry was refused: ' + e.message; }
        saveQueue(queue().filter(function (x) { return x.body.id !== job.body.id; }));
      }
    } finally { syncing = false; }
    return rejected;
  }

  function balanceOf(c) {
    return queue().reduce(function (t, j) {
      if (j.body.customerId !== c.id) return t;
      return t + (j.body.kind === 'debt' ? j.body.amount : -j.body.amount);
    }, c.balance);
  }

  async function load() {
    var note = await sync();
    try { list = (await ctx.api('GET', '/shops/' + ctx.shopId + '/deni')).customers || []; }
    catch (e) { note = e.message; }
    queue().forEach(function (j) {
      if (j.path === '/customers' && !list.some(function (c) { return c.id === j.body.id; })) list.push({ id: j.body.id, name: j.body.name, phone: j.body.phone, balance: 0 });
    });
    await draw();
    var n = queue().length;
    say(note || (n ? n + ' waiting to sync' : ''));
  }

  async function draw() {
    var body = root.querySelector('[data-body]');
    if (!current) {
      var total = list.reduce(function (t, c) { return t + balanceOf(c); }, 0);
      body.innerHTML = '<p class="deni-total">Customers owe you <b>' + ksh(total) + '</b></p>' +
        '<form data-new><input name="name" placeholder="Customer name" maxlength="120" required><input name="phone" placeholder="Phone (optional)" inputmode="tel"><button>Add customer</button></form>' +
        (list.length ? list.map(function (c) { return '<button class="deni-row" type="button" data-id="' + esc(c.id) + '"><span>' + esc(c.name) + '</span><b>' + ksh(balanceOf(c)) + '</b></button>'; }).join('') : '<p>No customers yet. Add the first one above.</p>');
      return;
    }
    var c = current, entries = [];
    try { entries = (await ctx.api('GET', '/shops/' + ctx.shopId + '/deni/' + c.id)).entries || []; } catch (_) {}
    var waiting = queue().filter(function (j) { return j.body.customerId === c.id; }).map(function (j) { return { kind: j.body.kind, amount: j.body.amount, note: j.body.note, pending: true }; }).reverse();
    body.innerHTML = '<button type="button" data-back>Back to customers</button><h3>' + esc(c.name) + '</h3><p class="deni-total">Owes <b>' + ksh(balanceOf(c)) + '</b></p>' +
      '<form data-entry><input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="Amount (KSh)" required><input name="note" placeholder="What for? (optional)" maxlength="240">' +
      '<div class="deni-two"><button value="debt" class="plus">+ Deni (took goods)</button><button value="paid" class="minus">− Amelipa (paid)</button></div></form>' +
      waiting.concat(entries).map(function (e) {
        return '<div class="deni-row"><span>' + (e.kind === 'debt' ? '+ Deni' : '− Paid') + (e.note ? ': ' + esc(e.note) : '') + '<small>' + (e.pending ? 'Waiting to sync' : new Date(e.createdAt).toLocaleString('en-KE')) + '</small></span><b>' + ksh(e.amount) + '</b></div>';
      }).join('');
  }

  async function submit(ev) {
    ev.preventDefault();
    var f = ev.target, v = new FormData(f);
    if (adding) return;
    adding = true;
    try {
      var job;
      if (f.hasAttribute('data-new')) {
        job = { path: '/customers', body: { id: uuid(), name: String(v.get('name')).trim(), phone: String(v.get('phone')).trim() || null } };
      } else {
        var kind = ev.submitter && ev.submitter.value, amount = Math.round(Number(v.get('amount')) * 100) / 100;
        if (!kind || !(amount > 0)) return say('Enter an amount, then tap + or −');
        if (kind === 'paid' && amount > Math.round(balanceOf(current) * 100) / 100) return say('That is more than the customer owes');
        job = { path: '/deni', body: { id: uuid(), customerId: current.id, kind: kind, amount: amount, note: String(v.get('note')).trim() || null } };
      }
      var q = queue(); q.push(job); saveQueue(q);
      f.reset();
      await load();
    } finally { adding = false; }
  }

  function build() {
    var st = document.createElement('style');
    st.textContent = '.deni-book.overlay{position:fixed;inset:0;z-index:60;display:none;flex-direction:column;background:#fff;color:#111827;overflow:auto;padding:calc(12px + env(safe-area-inset-top,0px)) 14px calc(24px + env(safe-area-inset-bottom,0px))}' +
      '.deni-book.overlay.open{display:flex}.deni-book>*{width:100%;max-width:560px;margin-inline:auto;flex:none}.deni-book header{display:flex;justify-content:space-between;align-items:center}' +
      '.deni-book input,.deni-book button{font:inherit;min-height:46px;border-radius:10px;border:1px solid #9ca3af;padding:8px 12px;background:transparent;color:inherit;box-sizing:border-box}' +
      '.deni-book form{display:flex;flex-direction:column;gap:8px;margin:0 0 16px}.deni-row{display:flex;width:100%;justify-content:space-between;gap:12px;align-items:center;margin-bottom:8px;padding:10px 12px;border:1px solid #d1d5db;border-radius:10px;text-align:left}' +
      '.deni-row small{display:block;opacity:.7}.deni-total b{display:block;font-size:1.6rem}.deni-two{display:flex;gap:8px}.deni-two button{flex:1;font-weight:700;color:#fff;border:0}.deni-book .plus{background:#b91c1c}.deni-book .minus{background:#15803d}' +
      '[data-theme="dark"] .deni-book.overlay{background:#0b1220;color:#f3f4f6}';
    document.head.appendChild(st);
    root = document.createElement('div');
    root.className = 'deni-book overlay';
    root.innerHTML = '<header><h2></h2><button type="button" data-close>Close</button></header><p data-msg role="status"></p><div data-body></div>';
    root.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-close]')) return root.classList.remove('open');
      if (ev.target.closest('[data-back]')) { current = null; return load(); }
      var row = ev.target.closest('button[data-id]');
      if (row) { current = list.filter(function (c) { return c.id === row.dataset.id; })[0]; say(''); draw(); }
    });
    root.addEventListener('submit', submit);
    document.body.appendChild(root);
    window.addEventListener('online', function () { if (root.classList.contains('open')) load(); });
  }

  window.DukaDeni = {
    open: function (options) {
      ctx = options; current = null; list = [];
      if (!root) build();
      root.querySelector('h2').textContent = 'Deni book' + (ctx.shopName ? ': ' + ctx.shopName : '');
      root.querySelector('[data-body]').innerHTML = '<p>Loading…</p>';
      root.classList.add('open');
      load();
    }
  };
})();
