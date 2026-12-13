/*! NECPRA Voice Money (money.html: Wallet, Savings Goals, Circles, Requests, Airtime & Data and Activity). Answers questions and can PREPARE a transfer.
 *  Hard rule: this file has no code that moves money. It never calls transfer/withdraw/contribute endpoints and never touches the
 *  step-up password. "Prepare a payment" only opens the normal Send-money screen pre-filled; the user reviews the recipient and fee,
 *  confirms, and passes the existing password step-up there. Private figures are spoken only if the user allowed reading them aloud. */
(function (root) {
  'use strict';
  var V = root.NecpraVoice, UI = root.NecpraVoiceUI, R = root.NecpraVoiceRemote, M = root.NecpraVoiceMoneyNLU; if (!V || !UI || !R || !M) return;
  var T = UI.T, A = null, busy = false;
  function ksh(n) { n = Number(n || 0); return 'KSh ' + n.toLocaleString('en-KE', { maximumFractionDigits: 2 }); }
  function nairobiDay(d) { try { return new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }); } catch (_) { return ''; } }
  function nairobiMonth(d) { return nairobiDay(d).slice(0, 7); }
  function label(tab) { return ({ wallet: ['Wallet', 'Pochi'], goals: ['Savings goals', 'Akiba'], circles: ['Chama', 'Chama'], requests: ['Payment requests', 'Maombi ya malipo'], airtime: ['Airtime and data', 'Muda wa maongezi'], activity: ['Activity', 'Shughuli'] })[tab]; }

  // Private figures: always shown on screen; spoken only if the user enabled "Allow reading private info aloud".
  async function tell(en, sw) {
    var m = T(en, sw); UI.announce(m);
    var spoken = await V.speak(m, { sensitive: true });
    if (!spoken) await V.speak(T('It is shown on your screen. To hear private amounts read aloud, turn on “Allow reading private info aloud” in voice settings.', 'Imeonyeshwa kwenye skrini. Ili kusikia kiasi cha siri kikisomwa, washa “Ruhusu kusoma taarifa za siri” kwenye mipangilio ya sauti.'));
  }
  function plain(en, sw) { var m = T(en, sw); UI.announce(m); return V.speak(m); }

  async function ready() { try { await A.refresh(); } catch (_) {} return A.state(); }

  async function handle(payload) {
    var it = M.parse(payload.transcript, { here: true }); if (!it) return false;
    if (busy) { await plain('I am still working on your last request.', 'Bado nashughulikia ombi lako la awali.'); return true; }
    busy = true;
    try {
      if (it.type === 'help') {
        var help = {
          security: ['Keep your NECPRA password, M-PESA PIN and one-time codes private. NECPRA support will never ask you to share them. A payment request is not proof that money is owed; verify the person and purpose before paying. Money actions require the on-screen review and account verification.', 'Linda nenosiri lako la NECPRA, PIN ya M-PESA na misimbo ya mara moja. Msaada wa NECPRA hautakuomba uzishiriki. Ombi la malipo si uthibitisho wa deni; hakikisha mtu na sababu kabla ya kulipa. Malipo yanahitaji uhakiki kwenye skrini.'],
          fees: ['Fees and transaction limits depend on the transaction and current account rules. Enter the amount in Send money or Withdraw to see the live fee, total deduction, available balance and remaining daily limit before you confirm. Voice never bypasses that review.', 'Ada na vikomo hutegemea aina ya muamala na masharti ya akaunti. Weka kiasi kwenye Tuma pesa au Toa pesa kuona ada, jumla itakayokatwa, salio na kikomo kilichobaki kabla ya kuthibitisha. Sauti haiwezi kuruka uhakiki huo.'],
          'add-money': ['Open Wallet and choose Add money. Enter the amount and your M-PESA phone number. NECPRA sends an M-PESA prompt; enter your PIN only on your phone. Your wallet is credited only after Safaricom confirms the payment. A pending deposit is not yet confirmed.', 'Fungua Pochi kisha Ongeza pesa. Weka kiasi na namba yako ya M-PESA. Utapokea ombi la malipo; weka PIN kwenye simu yako pekee. Pochi itaongezewa pesa baada ya Safaricom kuthibitisha. Pesa zinazosubiri bado hazijathibitishwa.'],
          'send-money': ['You can send wallet money to another NECPRA user using their username or phone number. Review the recipient name, fee and total before confirming. You must complete the password verification on screen. Saying a voice command only prepares the form; it does not send money.', 'Unaweza kutuma pesa za pochi kwa mtumiaji mwingine wa NECPRA kwa jina lake la mtumiaji au namba ya simu. Hakiki jina la mpokeaji, ada na jumla kabla ya kuthibitisha. Utaweka nenosiri kwenye skrini. Amri ya sauti huandaa fomu tu; haitumi pesa.'],
          withdraw: ['Withdraw sends money from your NECPRA wallet to an M-PESA number. The screen shows the fee and total before you confirm. If an accepted withdrawal later fails, the amount is returned to your wallet according to the transaction status shown in Activity.', 'Toa pesa hutuma pesa kutoka pochi ya NECPRA kwenda namba ya M-PESA. Skrini huonyesha ada na jumla kabla ya kuthibitisha. Uondoaji uliokubaliwa ukishindwa baadaye, pesa hurudishwa kulingana na hali inayoonekana kwenye Shughuli.'],
          receive: ['To receive wallet money from another NECPRA user, share your NECPRA username or the phone number on your account. To bring money from M-PESA into your wallet, use Add money and complete the M-PESA prompt.', 'Kupokea pesa kutoka kwa mtumiaji wa NECPRA, mshirikishe jina lako la mtumiaji au namba ya simu iliyo kwenye akaunti. Kuweka pesa kutoka M-PESA, tumia Ongeza pesa na ukamilishe ombi la M-PESA.'],
          activity: ['Open Activity to review contributions, payment requests and transaction records. Open a transaction to see its amount, fee when available, reference, M-PESA receipt, date and status. A pending or processing item is not the same as completed.', 'Fungua Shughuli kuona michango, maombi ya malipo na rekodi za miamala. Fungua muamala kuona kiasi, ada ikiwa ipo, rejea, risiti ya M-PESA, tarehe na hali. Muamala unaosubiri si sawa na uliokamilika.'],
          requests: ['Pay for Someone lets you create a request for another person or review a request sent to you. Check the requester, phone number, amount and purpose. Only pay if you recognise the person and agree with the request; you can cancel your own outstanding request.', 'Lipa kwa Mtu hukuwezesha kuomba mtu mwingine akulipie au kuona ombi ulilotumiwa. Hakiki aliyeomba, namba, kiasi na sababu. Lipa tu ikiwa unamtambua mtu na unakubali ombi; unaweza kughairi ombi lako ambalo halijalipwa.'],
          chama: ['Money Circles support chamas, family funds, trips, events and projects. A circle can use open contributions or a fixed amount per member with a due date and reminders. The owner configures where contributions are received; contributions count only after payment confirmation. Some circles can also use a member rotation and recorded payouts.', 'Money Circles husaidia chama, familia, safari, matukio na miradi. Chama kinaweza kutumia michango ya hiari au kiasi maalum kwa kila mwanachama pamoja na tarehe ya mwisho na vikumbusho. Mmiliki huweka akaunti ya kupokea; mchango huhesabiwa baada ya uthibitisho wa malipo. Baadhi ya vikundi hutumia zamu za kupokea na rekodi za malipo.'],
          goals: ['Savings Goals let you set aside money for a target such as rent, school fees or an emergency. Money added to a goal is taken out of your spendable wallet balance. You can move eligible savings back to the wallet or close a goal from its screen.', 'Malengo ya Akiba hukuwezesha kuweka pesa kwa lengo kama kodi, karo au dharura. Pesa unazoweka kwenye lengo hutolewa kwenye salio la matumizi la pochi. Unaweza kurudisha akiba inayoruhusiwa kwenye pochi au kufunga lengo kupitia skrini yake.'],
          airtime: ['Open Airtime and Data to choose a supported airtime or data bundle service. Select the phone number and package carefully, then review the amount and payment prompt on screen. Voice assistance does not purchase a bundle or send an M-PESA payment by itself.', 'Fungua Muda wa Maongezi na Data kuchagua huduma inayopatikana. Chagua namba na kifurushi kwa makini, kisha hakiki kiasi na ombi la malipo kwenye skrini. Sauti hainunui kifurushi wala kutuma malipo ya M-PESA yenyewe.'],
          offline: ['Some wallet screens may show cached information while offline, and an eligible send-money form can be prepared for later. You must reconnect and review the recipient, fee and details, then confirm with your password. Do not treat an offline or queued payment as sent or received.', 'Baadhi ya taarifa za pochi zinaweza kuonekana kutoka kwenye kumbukumbu bila mtandao, na fomu inayoruhusiwa ya kutuma pesa inaweza kuandaliwa baadaye. Unganisha mtandao, hakiki mpokeaji na ada, kisha thibitisha kwa nenosiri. Usichukulie malipo yaliyowekwa kwenye foleni kuwa yametumwa au kupokelewa.'],
          frozen: ['If your wallet is frozen, you cannot use it normally. Contact NECPRA support through the app. Do not create another account or share your password, M-PESA PIN or one-time code with anyone claiming they can unlock it.', 'Ikiwa pochi imefungwa, huwezi kuitumia kawaida. Wasiliana na msaada wa NECPRA kupitia programu. Usifungue akaunti nyingine wala kushiriki nenosiri, PIN ya M-PESA au msimbo wa mara moja na mtu anayesema ataifungua.']
        };
        var answer = help[it.topic]; if (!answer) return false;
        await plain(answer[0], answer[1]); return true;
      }
      if (it.type === 'tab') { A.setTab(it.tab); await plain('Opening ' + label(it.tab)[0] + '.', 'Inafungua ' + label(it.tab)[1] + '.'); return true; }
      if (it.type === 'action') {
        var actionNames = {
          addMoney: ['Add money', 'Ongeza pesa'], sendMoney: ['Send money', 'Tuma pesa'],
          withdraw: ['Withdraw money', 'Toa pesa'], receive: ['Receive money', 'Pokea pesa'],
          newGoal: ['Create a savings goal', 'Unda lengo la akiba'],
          newCircle: ['Create a Money Circle', 'Unda Chama'],
          newRequest: ['Create a payment request', 'Unda ombi la malipo']
        };
        if (!A.openAction || !A.openAction(it.action)) {
          await plain('I could not open that Money form. Please open it from the Money screen.', 'Sikuweza kufungua fomu hiyo. Tafadhali ifungue kwenye skrini ya Pesa.');
          return true;
        }
        V.audit('money.open_form', { module: 'wallet', action: it.action, outcome: 'opened' });
        var nm = actionNames[it.action] || ['Money form', 'Fomu ya pesa'];
        await plain(nm[0] + ' is open. Review the details and complete it on screen. I have not submitted anything.', nm[1] + ' imefunguliwa. Hakiki taarifa na ukamilishe kwenye skrini. Sijawasilisha chochote.');
        return true;
      }
      if (it.type === 'balance') {
        A.setTab('wallet'); A.reveal(); var s = await ready(), w = s.wallet;
        if (!w) { await plain('I could not load your wallet. Check your connection and try again.', 'Sikuweza kupakia pochi yako. Angalia mtandao kisha jaribu tena.'); return true; }
        V.audit('money.read', { module: 'wallet', outcome: 'executed' });
        await tell((s.stale ? T('I could not refresh, so this may be out of date. ', 'Sikuweza kusasisha, kwa hiyo inaweza kuwa ya zamani. ') : '') + 'Your wallet balance is ' + ksh(w.balance) + (w.isFrozen ? '. Your wallet is frozen. Contact support.' : '.') + (w.pendingTotal > 0 ? ' ' + ksh(w.pendingTotal) + ' is pending.' : ''), 'Salio la pochi yako ni ' + ksh(w.balance) + (w.isFrozen ? '. Pochi imefungwa. Wasiliana na msaada.' : '.') + (w.pendingTotal > 0 ? ' ' + ksh(w.pendingTotal) + ' inasubiri.' : ''));
        return true;
      }
      if (it.type === 'transactions' || it.type === 'spent' || it.type === 'received') {
        A.setTab('wallet'); var st = await ready(), wl = st.wallet; if (!wl) { await plain('I could not load your wallet.', 'Sikuweza kupakia pochi yako.'); return true; }
        var rec = (wl.recent || []).filter(function (x) { return !x.status || x.status === 'completed'; });
        if (it.type === 'received') { await tell('You received ' + ksh(wl.receivedThisMonth) + ' this month.', 'Umepokea ' + ksh(wl.receivedThisMonth) + ' mwezi huu.'); return true; }
        if (it.type === 'spent') {
          if (it.period === 'month') { await tell('You spent ' + ksh(wl.spentThisMonth) + ' this month.', 'Umetumia ' + ksh(wl.spentThisMonth) + ' mwezi huu.'); return true; }
          var today = nairobiDay(Date.now()), sum = rec.filter(function (x) { return x.type === 'debit' && nairobiDay(x.createdAt) === today; }).reduce(function (n, x) { return n + Number(x.amount || 0); }, 0);
          await tell('Today you spent ' + ksh(sum) + ', counted from your ' + rec.length + ' most recent completed transactions.', 'Leo umetumia ' + ksh(sum) + ', kutoka kwa miamala yako ' + rec.length + ' ya hivi karibuni iliyokamilika.'); return true;
        }
        if (!rec.length) { await plain('You have no recent transactions.', 'Huna miamala ya hivi karibuni.'); return true; }
        var items = rec.slice(0, 5).map(function (x) { return (x.type === 'credit' ? T('Received ', 'Umepokea ') : T('Paid ', 'Umelipa ')) + ksh(x.amount) + (x.description ? ', ' + x.description : ''); });
        await tell('Your latest transactions: ' + items.join('; ') + '.', 'Miamala yako ya hivi karibuni: ' + items.join('; ') + '.'); return true;
      }
      if (it.type === 'chama_outstanding' || it.type === 'chama_month') {
        A.setTab('circles'); var so = await ready(), cs = so.circles || [];
        if (!cs.length) { await plain('You do not have any chamas yet.', 'Huna chama bado.'); return true; }
        if (it.type === 'chama_month') {
          var mon = nairobiMonth(Date.now()), act = ((so.overview && so.overview.activity) || []).filter(function (x) { return x.kind === 'contribution' && /paid/i.test(x.subtitle || '') && nairobiMonth(x.createdAt) === mon; });
          var tot = act.reduce(function (n, x) { return n + Number(x.amount || 0); }, 0);
          await tell('This month you contributed ' + ksh(tot) + ' in ' + act.length + (act.length === 1 ? ' payment' : ' payments') + ', counted from your recent activity.', 'Mwezi huu umechangia ' + ksh(tot) + ' kwa malipo ' + act.length + ', kutoka shughuli zako za hivi karibuni.'); return true;
        }
        var parts = cs.filter(function (c) { return Number(c.targetAmount) > 0; }).map(function (c) { return c.name + ': ' + ksh(Math.max(0, Number(c.targetAmount) - Number(c.collectedAmount || 0))) + ' ' + T('to reach the target', 'kufikia lengo'); });
        var dues = ((so.overview && so.overview.dues) || []).map(function (d) { return T('You owe ', 'Unadaiwa ') + ksh(d.amount) + T(' for ', ' kwa ') + d.name; });
        if (!parts.length && !dues.length) { await plain('None of your chamas has a target or a contribution due.', 'Hakuna chama yenye lengo au mchango unaodaiwa.'); return true; }
        await tell('Still outstanding: ' + parts.concat(dues).join('; ') + '.', 'Bado kinadaiwa: ' + parts.concat(dues).join('; ') + '.'); return true;
      }
      if (it.type === 'chama_count') {
        A.setTab('circles'); var sc = await ready(), cl = sc.circles || [];
        await plain('You are in ' + cl.length + (cl.length === 1 ? ' chama' : ' chamas') + (cl.length ? ': ' + cl.slice(0, 5).map(function (c) { return c.name; }).join(', ') + '.' : '.'), 'Uko kwenye chama ' + cl.length + (cl.length ? ': ' + cl.slice(0, 5).map(function (c) { return c.name; }).join(', ') + '.' : '.')); return true;
      }
      if (it.type === 'goals') {
        A.setTab('goals'); var sg = await ready(), gl = (sg.goals || []).filter(function (g) { return !g.status || g.status === 'active'; });
        if (!gl.length) { await plain('You have no savings goals yet. Say new savings goal to create one.', 'Huna malengo ya akiba bado. Sema lengo jipya la akiba kuunda.'); return true; }
        var tot = gl.reduce(function (n, g) { return n + Number(g.saved || 0); }, 0);
        var parts2 = gl.slice(0, 3).map(function (g) { return g.name + ': ' + ksh(g.saved) + (Number(g.target) > 0 ? ' ' + T('of ', 'ya ') + ksh(g.target) : ''); });
        await tell('You have ' + gl.length + (gl.length === 1 ? ' savings goal' : ' savings goals') + ' with ' + ksh(tot) + ' saved. ' + parts2.join('; ') + '.', 'Una malengo ' + gl.length + ' ya akiba yenye ' + ksh(tot) + '. ' + parts2.join('; ') + '.'); return true;
      }
      if (it.type === 'requests_pending') {
        A.setTab('requests'); var sr = await ready(), pin = (sr.incoming || []).filter(function (r) { return r.status === 'requested'; }).length, pout = (sr.outgoing || []).filter(function (r) { return r.status === 'requested'; }).length;
        await plain('You have ' + pin + ' incoming and ' + pout + ' outgoing pending payment ' + (pin + pout === 1 ? 'request' : 'requests') + '.', 'Una maombi ' + pin + ' yanayokuja na ' + pout + ' yanayotoka yanayosubiri.'); return true;
      }
      if (it.type === 'prepare_transfer') {
        var to = it.to;
        if (!to) { var said = await R.capture({ mode: 'command', prompt: T('Who should receive ' + ksh(it.amount) + '? Say their username or phone number.', 'Nani apokee ' + ksh(it.amount) + '? Sema jina la mtumiaji au namba ya simu.'), spokenPrompt: T('Who should receive ' + ksh(it.amount) + '? Say their username or phone number.', 'Nani apokee ' + ksh(it.amount) + '? Sema jina la mtumiaji au namba ya simu.') }); if (!said || !said.ok || !said.transcript) { await plain('Cancelled. Nothing was prepared.', 'Imeghairiwa. Hakuna kilichoandaliwa.'); return true; } to = M.spokenPhone(said.transcript) || said.transcript.replace(/^@/, '').trim(); }
        var yes = await UI.dialog({ title: T('Prepare a payment?', 'Kuandaa malipo?'), speak: true, ok: T('Open Send money', 'Fungua Tuma pesa'), cancel: T('Cancel', 'Ghairi'),
          body: T('Amount: ' + ksh(it.amount) + '\nTo: ' + to + '\n\nNothing is sent yet. The Send money screen will open pre-filled. You will see who the recipient really is and the fee, confirm there, and enter your password.', 'Kiasi: ' + ksh(it.amount) + '\nKwa: ' + to + '\n\nHakuna kinachotumwa bado. Skrini ya Tuma pesa itafunguka ikiwa imejazwa. Utaona mpokeaji halisi na ada, uthibitishe hapo, na uweke nenosiri lako.') });
        if (!yes) { V.audit('money.prepare', { module: 'wallet', outcome: 'cancelled' }); await plain('Cancelled. Nothing was sent.', 'Imeghairiwa. Hakuna kilichotumwa.'); return true; }
        A.prepareTransfer({ to: to, amount: it.amount }); V.audit('money.prepare', { module: 'wallet', outcome: 'captured' });
        await plain('The Send money screen is ready with ' + ksh(it.amount) + '. Check the recipient it shows, then review and confirm. Nothing has been sent.', 'Skrini ya Tuma pesa iko tayari na ' + ksh(it.amount) + '. Hakiki mpokeaji, kisha pitia na uthibitishe. Hakuna kilichotumwa.'); return true;
      }
    } finally { busy = false; }
    return false;
  }
  function init(a) { A = a; R.onIntent(handle); return true; }
  root.NecpraVoiceMoney = { init: init, _handle: handle };
})(typeof window !== 'undefined' ? window : globalThis);
