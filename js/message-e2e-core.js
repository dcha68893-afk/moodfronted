/* Canonical 1-to-1 message E2E engine. */
(function (global) {
  'use strict';
  const I = () => global.KynectaE2EIdentity;
  let decryptCache = new Map();
  let pending = new Map();
  let failed = new Set();
  let inflight = new Map();
  let identityReady = null;
  // FEATURE (WHICH-VERSION-DECRYPTED-THIS, requested behavior): the v3->v2
  // fallback below can silently recover a message two different ways (a
  // clean v3 Double Ratchet decrypt, or a v2 legacy-key fallback after v3
  // failed), and until now nothing recorded which path actually succeeded
  // for a given message — the UI and console had no way to tell them apart
  // once the plaintext came back. Keyed by the same message id used
  // everywhere else in this file (messageId(message)/msgIdForLog), so it
  // stays in sync with decryptCache/failed/etc, including the account-
  // switch wipe below.
  let decryptVersionByMsgId = new Map();
  // ROOT-CAUSE FIX (OFFLINE-1:1-MESSAGE-STUCK-ON-"🔒 Encrypted message"):
  // see _scheduleDecryptRetry()/decryptMessageForDisplay() below for the
  // full explanation. retryTimers must be reset on account switch just
  // like every other per-account map here, or a timer scheduled for
  // account A's message id could fire after switching to account B (ids
  // are not namespaced by account) and touch B's state.
  let retryTimers = new Map();

  // ROOT-CAUSE FIX (ACCOUNT-SWITCH-STALE-STATE — "switch account A to B,
  // chat, switch back to A, sending/decrypting for A misbehaves"): every
  // cache above is a bare module-level Map/Set keyed ONLY by message id or
  // peer id — never by which account is currently active. This app
  // supports switching between two logged-in accounts in the SAME window
  // (see auth.account.limit.js), which calls KynectaE2EIdentity.clear() and
  // re-inits for the new account, but nothing ever cleared THIS module's
  // caches. Two concrete failure modes result: (1) decryptCache/pending/
  // failed/inflight are keyed by raw message id with no account
  // namespacing — if account A's message id 123 was cached (decrypted or
  // failed) and account B also has a message id 123 (entirely plausible
  // with per-row autoincrement ids), switching to B can silently return A's
  // stale cached result instead of ever attempting B's actual decrypt; (2)
  // identityReady, once resolved for A, is never reset on switch, so a
  // caller that hits the `if (!identityReady)` fast path can be handed a
  // promise that already resolved against A's identity object before B's
  // init call ever ran. Track the active account id and flush every one of
  // these on change, so switching accounts always starts every cache from a
  // clean slate for the newly active user — exactly like a fresh page load
  // would.
  let _lastKnownUserId = undefined;
  function _resetPerAccountState() {
    decryptCache = new Map();
    pending = new Map();
    failed = new Set();
    inflight = new Map();
    identityReady = null;
    decryptVersionByMsgId = new Map();
    ratchetLocks.clear();
    for (const t of retryTimers.values()) { try { clearTimeout(t); } catch (_) {} }
    retryTimers = new Map();
  }
  function _syncAccountState() {
    const current = me();
    if (current !== _lastKnownUserId) {
      if (_lastKnownUserId !== undefined) _resetPerAccountState();
      _lastKnownUserId = current;
    }
    return current;
  }

  // FIX (V2V3-DECRYPT-DIAGNOSTICS, requested behavior): every decrypt branch
  // below (v3 attempt, v3→v2 fallback decision, v2 attempt, session repair)
  // used to be silent except for a couple of console.warn calls — a failure
  // anywhere in the pipeline collapsed into one opaque "Decryption failed"
  // with no way to tell, from the console, which envelope version was
  // involved, whether a local ratchet session existed for this peer,
  // whether its DH matched the incoming header, or what the underlying
  // exception actually was. _diagLog gives every stage a single structured
  // log line. It NEVER receives ciphertext, plaintext, or private key
  // material: every call site below only ever passes message ids, envelope
  // *version numbers*, user ids, booleans, and error name/message strings —
  // by construction (those are the only things read off the envelope for
  // logging purposes), not by after-the-fact filtering.
  const _onceLogged = new Set();
  function _logOnce(key, fn) {
    if (_onceLogged.has(key)) return;
    if (_onceLogged.size > 500) _onceLogged.clear();
    _onceLogged.add(key);
    try { fn(); } catch (_) {}
  }
  function _diagLog(stage, meta) {
    try {
      // Failures for the same message repeat on every re-render/retry; log each one only once.
      if (stage === 'V3_DECRYPT_REFUSED_OWN_MESSAGE' || stage === 'V2_FALLBACK_ALSO_FAILED') {
        const k = stage + ':' + (meta && meta.msgId);
        if (_onceLogged.has(k)) return;
        _logOnce(k, () => {});
      }
      console.log(`[MessageE2E:${stage}]`, meta || '');
    } catch (_) {}
  }
  function _errInfo(e) { return { name: e?.name || 'Error', reason: e?.message || String(e || 'unknown error') }; }

  function me() { return I()?.userId ? String(I().userId) : null; }
  function pairContext(peerId) { const a = String(me() || ''), b = String(peerId || ''); return `kynecta-dm-v2:${[a, b].sort().join(':')}`; }
  function messageId(message) { return String(message?.id || message?.localId || message?.serverId || ''); }
  function parseEnvelope(content) {
    if (typeof content !== 'string') return null;
    try {
      const o = JSON.parse(content);
      if (o && o.v === 2 && o.iv && o.ct && o.spk) return o;
      // v3 = Double Ratchet envelope (see js/e2e-ratchet-v3.js): header
      // carries the current sending ratchet public key + chain bookkeeping
      // instead of a self-contained static key pair.
      if (o && o.v === 3 && o.hdr && o.iv && o.ct) return o;
      return null;
    } catch (_) { return null; }
  }
  // ROOT-CAUSE FIX (old messages render as raw ciphertext JSON instead of a
  // placeholder): this engine only understands v2 envelopes. Older
  // conversation history encrypted by a previous protocol generation (v1/v3/
  // v4/v5, e.g. the earlier X3DH double-ratchet format — kid/sid/n/iv/ct or
  // mid/senderDeviceId/devices shapes) parsed as null above and used to fall
  // straight through to "return content as-is", which is indistinguishable
  // from genuine plaintext to every caller — the literal ciphertext JSON got
  // stored as displayContent and rendered in the chat bubble. Any object
  // that's still clearly an encrypted envelope (has a version field plus a
  // ciphertext/iv field) must never be treated as plaintext, even if this
  // engine can't decrypt that particular version.
  // ROOT-CAUSE FIX (RAW-CIPHERTEXT-LEAK, v5/multi-device history): the old
  // shape check only looked for ct/iv at the TOP level of the envelope
  // object. The v5 multi-device format nests those fields one level down,
  // inside devices[deviceId] — {"v":5,"mid":...,"devices":{"<id>":{"iv":
  // ...,"ct":...}}} — so it had no top-level ct/iv, isUnsupportedEnvelope()
  // returned false, and it fell through to "treat as plaintext," rendering
  // the raw ciphertext JSON directly in the chat bubble (confirmed live —
  // see screenshot). Now also recognizes the nested per-device shape and
  // other known crypto-envelope markers (mid/sid/kid) so ANY versioned
  // envelope this engine doesn't decrypt gets the safe placeholder instead
  // of ever being shown as if it were real text.
  function isUnsupportedEnvelope(content) {
    if (typeof content !== 'string') return false;
    const s = content.trim();
    if (s.charAt(0) !== '{') return false;
    let o;
    try { o = JSON.parse(s); } catch (_) { return false; }
    if (!o || typeof o !== 'object' || !('v' in o)) return false;
    if ('ct' in o || 'iv' in o) return true;
    if (o.devices && typeof o.devices === 'object') {
      return Object.values(o.devices).some(d => d && typeof d === 'object' && ('ct' in d || 'iv' in d));
    }
    return 'mid' in o || 'sid' in o || 'kid' in o;
  }
  function peerFor(message, currentUserId, activeConversation) {
    const meId = currentUserId != null ? String(currentUserId) : me();
    const sender = message?.senderId != null ? String(message.senderId) : (message?.sender?.id != null ? String(message.sender.id) : null);
    const receiver = message?.receiverId != null ? String(message.receiverId) : (message?.recipientId != null ? String(message.recipientId) : null);
    if (sender && meId && sender === meId) return receiver || String(activeConversation?.otherUserId || activeConversation?.friendId || '');
    return sender;
  }
  function bootstrapSecret() {
    const id = me(); if (!id) throw new Error('User identity is unavailable');
    const key = `kyn_dm_identity_bootstrap_v2_${id}`; let value = null;
    try { value = localStorage.getItem(key); } catch (_) {}
    if (value) return value;
    const bytes = crypto.getRandomValues(new Uint8Array(32)); value = btoa(String.fromCharCode(...bytes));
    try { localStorage.setItem(key, value); } catch (_) {}
    return value;
  }
  // ROOT-CAUSE FIX (WRONG-BOOTSTRAP-PASSWORD / "Unable to decrypt this
  // message" on every message, every reload, every relogin): this used to
  // always call identity.init(bootstrapSecret()) — a throwaway random
  // secret generated locally and stored under its own unrelated
  // localStorage key (kyn_dm_identity_bootstrap_v2_<id>). But the identity
  // blob that's actually sitting in localStorage (kyn_e2e_keypair_v1_<id>)
  // was wrapped with the REAL login-derived password/e2eWrapSecret by
  // js/e2e-encryption.js's own init() call on index.html at login time
  // (see index.html's `sessionStorage.setItem('kyn_e2e_pw_session', ...)`
  // right after a successful login). chat.html/message.html/group.html
  // never call legacy KynectaE2E.init() themselves, so
  // adoptSharedIdentity() (inside identity.init(), tried first) never has
  // a live legacy identity to adopt either. Net effect: this engine could
  // never unlock the real, already-registered identity private key on any
  // page except index.html itself — every decryptEnvelope() call threw,
  // identityReady got reset to null and retried the exact same wrong
  // password again on the very next message, forever. Use the real
  // session-scoped password (same sessionStorage key legacy already
  // writes at login) first; only fall back to the throwaway bootstrap
  // secret when no login-session password is available at all (e.g. this
  // tab never went through the login form).
  function sessionPassword() {
    try { return sessionStorage.getItem('kyn_e2e_pw_session') || null; } catch (_) { return null; }
  }
  function sessionLegacyPassword() {
    try { return sessionStorage.getItem('kyn_e2e_pw_legacy_session') || null; } catch (_) { return null; }
  }
  async function ensureIdentity() {
    _syncAccountState();
    if (I()?.enabled && I()?.privateKey) return I();
    if (!identityReady) {
      identityReady = (async () => {
        const identity = I(); if (!identity) throw new Error('E2E identity layer unavailable');
        const realPw = sessionPassword();
        const pw = realPw || bootstrapSecret();
        // FIX (identity created before a session secret existed): when a device first ran with no
        // login-session secret, the identity was wrapped with the local bootstrap secret. Once a real
        // secret becomes available (Google users now get one restored from the server), that older key
        // could no longer be unlocked and messaging stayed "still unlocking". Offer the existing
        // bootstrap secret as the fallback unlock secret (only if one was ever created on this device).
        let existingBootstrap = null;
        try { const bid = me(); if (bid) existingBootstrap = localStorage.getItem(`kyn_dm_identity_bootstrap_v2_${bid}`); } catch (_) {}
        const legacyPw = sessionLegacyPassword() || existingBootstrap;
        const ok = await identity.init(pw, legacyPw || undefined);
        if (!ok || !identity.enabled || !identity.privateKey || !identity.publicKey) {
          const reason = realPw
            ? 'the stored identity key would not unlock with the current session password'
            : 'no login-session password was available and no existing identity could be adopted';
          throw new Error(`Secure messaging identity could not be initialized (${reason})`);
        }
        return identity;
      })().catch(err => { identityReady = null; console.error('[MessageE2E] identity init failed:', err?.message || err); throw err; });
    }
    return identityReady;
  }
  async function init() { return ensureIdentity(); }

  // NATIVE-OWNS-DMs GUARD. In the Android app, direct-message crypto is owned by the native layer once it
  // has taken over (native-init.js mirrors NecpraDmOwner into localStorage). The WebView and native each
  // hold their OWN Double Ratchet state per chat and a ratchet message key is single-use, so the WebView
  // must never encrypt or decrypt a DM while native owns it — two copies cannot both advance.
  function nativeOwnsDMs() {
    try {
      return !!(global.Capacitor && global.Capacitor.isNativePlatform && global.Capacitor.isNativePlatform())
        && global.localStorage.getItem('necpra_native_dm_owner') === '1';
    } catch (_) { return false; }
  }
  class NativeOwnedError extends Error { constructor() { super('Direct messages are handled by the native app'); this.name = 'NativeOwnedError'; this.nativeOwned = true; } }

  async function encryptForChat(plaintext, chatId, recipientUserId) {
    const content = await encryptForChatLive(plaintext, chatId, recipientUserId);
    // A sender can never re-open their own ratchet message, so keep a sealed copy.
    if (typeof content === 'string') vaultName(content).then(name => vaultPut(name, String(plaintext))).catch(() => {});
    return content;
  }
  async function encryptForChatLive(plaintext, chatId, recipientUserId) {
    if (nativeOwnsDMs()) throw new NativeOwnedError();
    // FORWARD-SECRECY FIX (audit P0 — was: static per-pair key reused
    // forever): try the new Double Ratchet path (js/e2e-ratchet-v3.js)
    // first. Falls back to the original static-key v2 scheme only if the
    // ratchet module isn't loaded or genuinely throws — v2 is still real
    // encryption (just without forward secrecy), so falling back to it is
    // a safe degradation, unlike the group-chat plaintext-fallback bug
    // fixed elsewhere in this audit (failing open to WEAKER encryption is
    // an acceptable safety net; failing open to NO encryption is not).
    if (global.KynectaRatchet) {
      try {
        return await encryptForChatV3(plaintext, chatId, recipientUserId);
      } catch (err) {
        console.warn('[MessageE2E] v3 ratchet encrypt failed, falling back to static v2 for this message:', err?.message || err);
      }
    }
    return encryptForChatV2Legacy(plaintext, chatId, recipientUserId);
  }

  // ── Double Ratchet (v3) integration ─────────────────────────────────────
  // Session state is per (my user id, peer user id), persisted in
  // localStorage — this is genuinely new, stateful crypto session data,
  // unlike the old v2 scheme where every message was independently
  // derivable with no memory of prior messages. See the multi-device
  // caveat in the audit writeup: because this app's DM path doesn't yet do
  // Signal-style per-device session fan-out, running the same identity on
  // two devices simultaneously can make their local ratchet states
  // diverge. That pre-dates this fix (the old v2 scheme also only had one
  // identity per user, not per device) but matters more now because state
  // is involved at all. Flagged for a proper per-device follow-up.
  // FIX (first message after reload/relogin can use a different, empty ratchet slot): me() reads the account id from the identity
  // layer, which can still be null for a moment right after a reload/relogin. The key then became "kyn_ratchet_v3_null_<peer>", so a
  // send/decrypt in that window loaded NO session, built a brand-new one and saved it under the wrong slot - while later calls (id now
  // known) used the real, older session. Never derive a slot from an unknown account: fail (the send/decrypt retry queues try again).
  // ── Encrypted key vault ────────────────────────────────────────────────
  // Signing out wipes this device's storage, and with it the only copies of the ratchet state and of
  // already-read plaintext. Keep a copy on the server, sealed with a key only this user can derive.
  let _vaultKey = null, _vaultOwner = null, _vaultQueue = Promise.resolve();
  const _b64 = bytes => { let t = ''; new Uint8Array(bytes).forEach(c => { t += String.fromCharCode(c); }); return btoa(t); };
  const _unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  async function vaultKey() {
    const identity = await ensureIdentity();
    if (_vaultKey && _vaultOwner === identity.userId) return _vaultKey;
    const jwk = await crypto.subtle.exportKey('jwk', identity.privateKey);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('necpra-vault-v1:' + jwk.d));
    _vaultOwner = identity.userId;
    return (_vaultKey = await crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']));
  }
  async function vaultFetch(query, options) {
    const token = global.authToken || localStorage.getItem('authToken') || localStorage.getItem('token') || localStorage.getItem('kynecta_token');
    const base = String((global.__getApiBase && global.__getApiBase()) || global.API_BASE_URL || global.BACKEND_URL || '').replace(/\/api\/?$/, '');
    return fetch(base + '/api/encryption/vault' + query, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined, ...(options || {}),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  }
  async function vaultName(content) {
    return 'c:' + _b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(content))));
  }
  function vaultPut(name, text) {
    _vaultQueue = _vaultQueue.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) }, await vaultKey(), new TextEncoder().encode(text));
      await vaultFetch('', { method: 'PUT', body: JSON.stringify({ name, iv: _b64(iv), ct: _b64(ct) }) });
    }).catch(err => console.warn('[MessageE2E] vault save failed:', err?.message || err));
    return _vaultQueue;
  }
  async function vaultGet(name) {
    try {
      const res = await vaultFetch('?name=' + encodeURIComponent(name));
      const row = res.ok && (await res.json()).data;
      if (!row) return null;
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: _unb64(row.iv), additionalData: new TextEncoder().encode(name) }, await vaultKey(), _unb64(row.ct));
      return new TextDecoder().decode(plain);
    } catch (_) { return null; }
  }

  function ratchetStorageKey(peerId) {
    const owner = me();
    if (!owner) throw new Error('E2E account not ready');
    return `kyn_ratchet_v3_${owner}_${peerId}`;
  }
  // Persist ratchet state in the existing durable E2E store. Keep the old
  // localStorage value as a migration fallback so existing sessions are not
  // discarded when this version ships.
  async function loadRatchetSession(peerId) {
    const key = ratchetStorageKey(peerId);
    const store = global.KynectaE2EStore;
    // FIX (FIRST MESSAGE FAILS TO DECRYPT AFTER RELOAD/RELOGIN): store.get() swallowed every IndexedDB error and returned
    // null, which this function (and its caller) read as "no session with this peer" -> a brand-new receiver session was
    // built from the incoming header and later saved over the real one, so the message could not be decrypted. A store
    // that cannot be read is now an ERROR (the decrypt retry queue tries again), not an empty result.
    let storeFailed = false;
    try {
      const raw = store ? await (store.getStrict ? store.getStrict(key) : store.get(key)) : null;
      if (raw) return JSON.parse(raw);
    } catch (_) { storeFailed = true; }
    let rawLocal = null;
    try { rawLocal = localStorage.getItem(key); } catch (_) {}
    if (!rawLocal) {
      if (storeFailed) throw new Error('E2E storage not ready');
      const saved = await vaultGet('r:' + String(peerId));
      if (!saved) return null;
      try { return JSON.parse(saved); } catch (_) { return null; }
    }
    let parsed;
    try { parsed = JSON.parse(rawLocal); } catch (_) { return null; }
    // Migrate the localStorage copy into the durable store, and delete the copy ONLY if the write really succeeded.
    // (set() reports failure by returning false, never by throwing - the old code deleted the only copy anyway.)
    try {
      if (store && store.set && (await store.set(key, rawLocal)) === true) { try { localStorage.removeItem(key); } catch (_) {} }
    } catch (_) {}
    return parsed;
  }
  async function saveRatchetSession(peerId, session) {
    const key = ratchetStorageKey(peerId);
    const raw = JSON.stringify(session);
    vaultPut('r:' + String(peerId), raw);
    let stored = false;
    try { stored = !!(global.KynectaE2EStore?.set && (await global.KynectaE2EStore.set(key, raw)) === true); } catch (_) {}
    if (stored) { try { localStorage.removeItem(key); } catch (_) {} return; }
    // Durable store unavailable: keep the state in localStorage so it is not lost (it is migrated on the next load).
    try { localStorage.setItem(key, raw); } catch (_) {}
  }
  async function clearRatchetSession(peerId) {
    const key = ratchetStorageKey(peerId);
    try { await global.KynectaE2EStore?.del?.(key); } catch (_) {}
    try { localStorage.removeItem(key); } catch (_) {}
  }

  // ROOT-CAUSE FIX (RATCHET-STATE-RACE — "Unable to decrypt this message"
  // introduced by the v3 Double Ratchet switchover): unlike the old v2
  // scheme (every message independently derivable, no memory of prior
  // messages, so nothing to race on), a Double Ratchet session is mutable
  // state that must be read, advanced, and written back on EVERY single
  // encrypt/decrypt for a given peer. encryptForChatV3/decryptEnvelopeV3
  // used to do that load->mutate->save with no locking at all. In real
  // usage this races constantly: message-client.js's loadHistory() calls
  // `res.data.forEach(m => applyIncomingMessage(m, ...))` — NOT awaited
  // per item — so every undecrypted message in a chat's history begins
  // decrypting in the same tick; likewise sending two messages back to
  // back starts a second encrypt before the first has finished saving.
  // Two overlapping calls for the same peer both read the SAME session
  // snapshot, each independently advances its own in-memory copy, and
  // whichever save() lands last silently overwrites the other's chain
  // advance. The message that lost the race is not just delayed — it's
  // PERMANENTLY undecryptable (confirmed by reproduction): the chain-key
  // index it needed was already consumed deriving the other message's
  // key, and that index is gone forever (a one-way KDF chain, by design,
  // cannot be run backwards) — so the skipped-key cache never gets it
  // either. Retrying does not help, which matches the reported behavior.
  //
  // Fix: serialize every ratchet operation for a given peer through a
  // per-peer promise chain, so the load->mutate->save cycle is atomic —
  // exactly the same invariant a mutex/critical-section gives you, just
  // expressed as a queue of promises since JS has no real threads. This
  // does NOT serialize different peers against each other (each gets its
  // own queue key), so unrelated conversations are unaffected.
  const ratchetLocks = new Map();
  // ROOT-CAUSE FIX (CROSS-CONTEXT-RATCHET-RACE — intermittent "Unable to
  // decrypt this message" that started with the v3 Double Ratchet
  // switchover and doesn't happen on retry): the per-peer promise-chain
  // queue above only ever serialized calls made from WITHIN this one script
  // context. But e2e-session-init.js's bootstrap runs independently in
  // EVERY window that loads it — and it's loaded by both chat.html (the
  // parent shell, which calls decryptMessageForDisplay for every incoming
  // message to build its own notification preview — see chat.html's
  // MESSAGE_RECEIVED handler) and message.html (its iframe, which decrypts
  // the exact same incoming messages to render the chat bubbles, plus every
  // undecrypted message in history on load). Those are two separate
  // `window` objects with two separate copies of this file's module scope —
  // two separate `ratchetLocks` Maps that know nothing about each other —
  // both reading, advancing, and writing back the SAME shared
  // localStorage-persisted ratchet session for the same peer. A Double
  // Ratchet session is exactly the kind of one-way, non-replayable state
  // this app's own audit comments already flagged as unsafe to
  // load->mutate->save without a lock (see the comment above this
  // function) — the fix there just didn't reach far enough. Concretely,
  // this reproduces whenever chat.html's notification decrypt and
  // message.html's display decrypt/encrypt race for the same peer: both
  // load the same on-disk session, both advance it independently
  // (encryptForChatV3's `if (!session.CKs)` branch is the worst case — it
  // mints a brand-new random ephemeral DH keypair, so two racing sends
  // don't even converge on the same result the way two racing decrypts of
  // the same message key usually do), and whichever save() lands last
  // silently discards the other side's chain advance. The message on the
  // losing side is not delayed, it's PERMANENTLY undecryptable, matching
  // the reported symptom exactly (this is new behavior introduced by v3;
  // the old static-key v2 scheme had no shared mutable state to race on).
  //
  // Fix: back the lock with the platform's actual cross-context primitive.
  // navigator.locks (the Web Locks API) is shared by every same-origin
  // browsing context — top-level window AND same-origin iframes — so a
  // lock named after the same key used for localStorage below is honored
  // across chat.html and message.html automatically, with the browser
  // handling queuing/ordering/release-on-crash for us. Where it's
  // unavailable (older WebView builds without Web Locks support), fall back
  // to a localStorage-backed spin-lock using the exact same
  // claim/TTL/steal-if-stale pattern this codebase already ships in
  // js/phase15.delivery.patch.js's cross-context claim registry, so a
  // crashed/reloaded tab can never leave the lock stuck forever. Either
  // path still runs `fn` through the existing in-window promise queue too,
  // so ordering within a single window is unaffected.
  const XCTX_LOCK_PREFIX = 'kyn_ratchet_xlock_';
  const XCTX_LOCK_TTL_MS = 8000;
  const XCTX_LOCK_POLL_MS = 40;
  function _xctxLockKey(key) { return XCTX_LOCK_PREFIX + key; }
  async function _acquireStorageLock(key) {
    const storageKey = _xctxLockKey(key);
    const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const deadline = Date.now() + XCTX_LOCK_TTL_MS * 2;
    for (;;) {
      let raw = null;
      try { raw = localStorage.getItem(storageKey); } catch (_) { return null; } // storage unavailable — fail open, nothing to synchronize against anyway
      if (raw) {
        let rec = null;
        try { rec = JSON.parse(raw); } catch (_) {}
        const stale = !rec || (Date.now() - rec.ts) > XCTX_LOCK_TTL_MS;
        if (!stale) {
          if (Date.now() > deadline) { try { localStorage.removeItem(storageKey); } catch (_) {} } // held far too long (crashed tab) — steal it
          else { await new Promise(r => setTimeout(r, XCTX_LOCK_POLL_MS)); continue; }
        }
      }
      try { localStorage.setItem(storageKey, JSON.stringify({ ts: Date.now(), token })); } catch (_) { return null; }
      // Re-read to guard the tiny window where two contexts both saw no
      // lock and both wrote — whoever's token is actually stored won.
      let confirm = null;
      try { confirm = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (_) {}
      if (confirm && confirm.token === token) return { storageKey, token };
      await new Promise(r => setTimeout(r, XCTX_LOCK_POLL_MS));
    }
  }
  function _releaseStorageLock(handle) {
    if (!handle) return;
    try {
      const raw = localStorage.getItem(handle.storageKey);
      const rec = raw ? JSON.parse(raw) : null;
      if (rec && rec.token === handle.token) localStorage.removeItem(handle.storageKey);
    } catch (_) {}
  }
  function withCrossContextLock(key, fn) {
    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request(_xctxLockKey(key), fn);
    }
    return (async () => {
      const handle = await _acquireStorageLock(key);
      try { return await fn(); } finally { _releaseStorageLock(handle); }
    })();
  }
  function withRatchetLock(peerId, fn) {
    const key = ratchetStorageKey(peerId);
    const prior = ratchetLocks.get(key) || Promise.resolve();
    const settledPrior = prior.then(() => {}, () => {}); // don't let one failure jam the queue
    const result = settledPrior.then(() => withCrossContextLock(key, fn));
    ratchetLocks.set(key, result.then(() => {}, () => {}));
    return result;
  }

  async function encryptForChatV3(plaintext, chatId, recipientUserId) {
    const identity = await ensureIdentity();
    if (!recipientUserId) throw new Error('Recipient is required for secure messaging');
    return withRatchetLock(recipientUserId, async () => {
      const R = global.KynectaRatchet;
      let session = await loadRatchetSession(recipientUserId);
      // Always resolve the recipient's CURRENT key (cached for a few minutes, see e2e-identity-core.js).
      // If they re-installed / moved device / rotated while this device was away, the old sending
      // session is encrypted to a key they no longer hold: every message until it is rebuilt would
      // arrive but never decrypt. Detect the key change and start a fresh session for the new key.
      let currentPeer;
      try {
        // Refresh the recipient identity periodically so browser/APK
        // conversations do not encrypt to a stale key after reinstall/rotation.
        // Was 60 s: for a minute after the recipient re-installed / rotated, every message was
        // encrypted to their OLD key and could never be decrypted. Check before (almost) every send;
        // the short window only de-duplicates bursts of messages.
        const refreshDue = !session?.peerKeyCheckedAt ||
          (Date.now() - Number(session.peerKeyCheckedAt)) > 2000;
        currentPeer = refreshDue
          ? await identity.publicKeyFor(recipientUserId, true, false)
          : await identity.publicKeyFor(recipientUserId, false, true);
      } catch (freshErr) {
        currentPeer = await identity.publicKeyFor(recipientUserId, false, true);
      } // offline: use what we have
      if (session && session.peerKeyId && currentPeer.keyId && String(session.peerKeyId) !== String(currentPeer.keyId)) {
        _diagLog('V3_PEER_KEY_CHANGED_RESET', { recipientUserId, old: session.peerKeyId, current: currentPeer.keyId });
        await clearRatchetSession(recipientUserId);
        session = null;
      }
      if (!session) {
        const peer = currentPeer;
        const sharedBitsRaw = await crypto.subtle.deriveBits({ name: 'ECDH', public: peer.key }, identity.privateKey, 256);
        const peerRawPub = await crypto.subtle.exportKey('raw', peer.key);
        const peerRawPubB64 = btoa(String.fromCharCode(...new Uint8Array(peerRawPub)));
        session = await R.initSessionAsSender(sharedBitsRaw, peerRawPubB64);
        session.peerKeyId = peer.keyId || null;
      }
      session.peerKeyCheckedAt = Date.now();
      if (currentPeer && currentPeer.keyId) session.peerKeyId = currentPeer.keyId;
      const { session: nextSession, envelope } = await R.ratchetEncrypt(session, String(plaintext));
      await saveRatchetSession(recipientUserId, nextSession);
      // Self-describing envelope (outside the authenticated header, so wire-compatible with old
      // clients): the sender's public key + ids. The receiver can start a session from the key that
      // was really used instead of depending on a registry lookup / stale cache.
      try {
        if (identity.publicKey) envelope.spk = identity.publicKey;
        if (identity.keyId) envelope.kid = identity.keyId;
        if (currentPeer && currentPeer.keyId) envelope.rkid = currentPeer.keyId;
      } catch (_) {}
      return JSON.stringify(envelope);
    });
  }

  // ROOT-CAUSE FIX (OWN-MESSAGE-MISROUTED-INTO-RECEIVE-CHAIN): decryptFromChat
  // used to call this with no isOwnMessage awareness at all, so an attempt
  // to redisplay your OWN sent v3 message (e.g. cache miss on a fresh
  // device, or IndexedDB cleared) got fed into ratchetDecrypt() — which
  // reads the RECEIVING chain (CKr/DHr), not the sending chain that
  // actually produced this envelope. That's not just wrong, it's
  // impossible by design: Double Ratchet's forward secrecy means the
  // sending chain key used for a given message is overwritten/discarded
  // immediately after use, so not even the original sender can re-derive
  // it later. This app already keeps its own plaintext locally at send
  // time (optimistic displayContent + local IndexedDB cache — see
  // message-client.js/message-local-db.js) specifically so it never needs
  // to re-decrypt its own messages; if that cache is genuinely missing,
  // there is no cryptographic way to recover the text, so fail cleanly
  // and immediately instead of running a doomed decrypt against the wrong
  // chain (which — via the `header.dh !== session.DHr` branch — could
  // also needlessly burn a bogus DH computation against the local
  // session).
  async function _initReceiverSessionFromHeader(identity, peerUserId, envelope, forceRefresh = false) {
    // Prefer the sender key embedded in the envelope (what was actually used); a forced refresh
    // (the retry paths) deliberately goes to the registry instead.
    let peerKey = null;
    if (!forceRefresh && envelope && envelope.spk && typeof identity.importPeerKey === 'function') {
      try { peerKey = await identity.importPeerKey(envelope.spk); } catch (_) { peerKey = null; }
    }
    if (!peerKey) {
      const peer = await identity.publicKeyFor(peerUserId, forceRefresh, /* allowStale */ true);
      peerKey = peer.key;
    }
    const sharedBitsRaw = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerKey }, identity.privateKey, 256);
    const myPrivJwk = await crypto.subtle.exportKey('jwk', identity.privateKey);
    return global.KynectaRatchet.initSessionAsReceiver(sharedBitsRaw, myPrivJwk, envelope.hdr.dh);
  }

  // ROOT-CAUSE FIX (V3-SESSION-REPAIR + RETRY-NEVER-RECOVERS): a
  // structurally broken local ratchet session — one that's present in
  // localStorage but missing the receiving-chain key material
  // ratchetDecrypt() needs to process ANY incoming header (`Receiving
  // ratchet is not initialized` / `Receiving chain is unavailable`) — used
  // to fail this exact same way forever. retryDecrypt() (see below) only
  // ever clears this module's message-level cache (decryptCache/pending/
  // failed/inflight); it never touched the underlying persisted ratchet
  // session, so hitting "Retry" replayed the identical broken session and
  // produced the identical failure every time — permanently undecryptable,
  // not just delayed.
  //
  // For a genuine v3 message this is safely recoverable: discard the
  // broken local session and reinitialize as receiver directly from THIS
  // envelope's own header (`envelope.hdr.dh`) — exactly what already
  // happens for a brand-new peer with no session at all (see the `if
  // (!session)` branch below) — then retry the decrypt once. This only
  // fires for the specific structural errors above (the session exists but
  // is unusable for receiving), never for a plain AES-GCM auth failure
  // (OperationError/'Decryption failed'): an auth failure usually means
  // this message simply doesn't belong to the current chain position
  // (wrong key material), not a repairable structural gap, and resetting
  // the session on every auth failure would mask real bugs and throw away
  // forward-secrecy state for no benefit.
  const REPAIRABLE_V3_ERRORS = new Set([
    'Receiving ratchet is not initialized',
    'Receiving chain is unavailable',
  ]);

  // FIX (REPLAY-ROLLS-BACK-SESSION): remember which peer ratchet chains (their DH public keys) this session has already
  // processed. A duplicate delivery of an already-consumed message used to fail on the healthy session and then be
  // "recovered" by the peer-session-reset branch below (a fresh session built from that old header decrypts it fine, since
  // the first chain is always re-derivable) -- and that rolled-back session was SAVED over the healthy one, losing the
  // current sending ratchet key, so every later genuine message from that person failed permanently.
  function _trackChains(prevDHr, prevSeen, headerDh, next) {
    const seen = new Set(Array.isArray(prevSeen) ? prevSeen : []);
    if (prevDHr) seen.add(prevDHr);
    if (headerDh) seen.add(headerDh);
    if (next && next.DHr) seen.add(next.DHr);
    if (next) next.seenDH = Array.from(seen).slice(-32);
    return next;
  }
  function _isReplay(session, envelope) {
    const headerDh = envelope?.hdr?.dh, n = envelope?.hdr?.n;
    if (!session || !headerDh || !Number.isInteger(n)) return false;
    if (session.skipped && session.skipped[`${headerDh}:${n}`]) return false;          // a stored skipped key will open it
    if (headerDh === session.DHr) return n < Number(session.Nr || 0);                   // same chain, position already consumed
    return Array.isArray(session.seenDH) && session.seenDH.includes(headerDh);          // an older chain we already moved past
  }
  async function decryptEnvelopeV3(envelope, peerUserId, isOwnMessage, msgIdForLog) {
    _diagLog('V3_DECRYPT_START', { msgId: msgIdForLog, peerUserId, isOwnMessage });
    if (isOwnMessage) {
      // ROOT-CAUSE FIX (OWN-MESSAGE-MISROUTED-INTO-RECEIVE-CHAIN): see the
      // full rationale above encryptFromChatV3's own-message guard further
      // down this file — redisplaying your own sent v3 message must never
      // be run through the receiving chain (CKr/DHr), because it would
      // either desync the real receiving chain or (best case) fail
      // pointlessly. There is no cryptographic way to recover this
      // message's plaintext without the locally-cached copy made at send
      // time, so fail fast and clearly instead of attempting a doomed
      // ratchet step.
      _diagLog('V3_DECRYPT_REFUSED_OWN_MESSAGE', { msgId: msgIdForLog, peerUserId });
      throw new Error('Cannot re-derive plaintext for your own Double Ratchet message (forward secrecy) — no locally cached copy is available');
    }
    const identity = await ensureIdentity();
    return withRatchetLock(peerUserId, async () => {
      const R = global.KynectaRatchet;
      let session = await loadRatchetSession(peerUserId);
      const hadSession = !!session;
      const headerDh = envelope?.hdr?.dh || null;
      _diagLog('V3_SESSION_STATE', {
        msgId: msgIdForLog, peerUserId,
        hadExistingSession: hadSession,
        sessionHasReceivingChain: hadSession ? !!session.CKr : false,
        headerDhMatchesSessionDHr: hadSession ? (session.DHr === headerDh) : null,
      });
      if (hadSession && _isReplay(session, envelope)) {
        // Never touch the session: this message's one-time key was already used (or its chain is already behind us).
        _diagLog('V3_DECRYPT_REPLAY_BLOCKED', { msgId: msgIdForLog, peerUserId, n: envelope?.hdr?.n, Nr: session.Nr });
        const replay = new Error('Duplicate delivery: this message was already decrypted on this device');
        replay.code = 'E2E_REPLAY';
        throw replay;
      }
      if (!session) {
        session = await _initReceiverSessionFromHeader(identity, peerUserId, envelope);
      }
      const prevDHr = session.DHr, prevSeen = session.seenDH;
      try {
        const { session: nextSession, plaintext } = await R.ratchetDecrypt(session, envelope);
        await saveRatchetSession(peerUserId, _trackChains(prevDHr, prevSeen, headerDh, nextSession));
        _diagLog('V3_DECRYPT_SUCCESS', { msgId: msgIdForLog, peerUserId, repaired: false });
        return plaintext;
      } catch (firstErr) {
        const info = _errInfo(firstErr);
        _diagLog('V3_DECRYPT_FAILED', { msgId: msgIdForLog, peerUserId, hadExistingSession: hadSession, ...info });

        // FIX (FIRST-CONTACT-DECRYPT-NEVER-RECOVERS): the repair path below
        // only ever covered a structurally-broken EXISTING session
        // (REPAIRABLE_V3_ERRORS) — it deliberately never retried on a plain
        // AES-GCM auth failure (OperationError), on the reasoning that an
        // auth failure on an established session usually means genuinely
        // wrong key material and blindly resetting would mask real bugs.
        // That reasoning doesn't hold for the very first message from a
        // brand-new peer (hadSession === false): there is no established
        // session to mask a bug in, and identity.publicKeyFor() serves the
        // peer's key from its local cache/localStorage (PUB_STORE) FIRST,
        // before ever hitting the network (see e2e-identity-core.js). If
        // that cached copy is stale — e.g. the peer rotated their identity
        // key server-side after this device last cached it, or this is a
        // shared/reused browser profile with a leftover cached entry for
        // this peer id — the ECDH shared secret computed above is silently
        // wrong and decryption of the FIRST message from that peer fails
        // this exact way (OperationError on both V3 and the V2 fallback,
        // since both derive from the same bad key), with no way to ever
        // self-heal: every retry keeps re-reading the same stale cache
        // entry. This is the one case where a one-time forced key refresh
        // is safe: it only fires when no session existed yet, so there is
        // no forward-secrecy state to lose and no established session to
        // desync — reinitializing from a freshly-fetched, genuinely-current
        // key is strictly a repair, never a downgrade.
        if (!hadSession && !REPAIRABLE_V3_ERRORS.has(firstErr?.message)) {
          _diagLog('V3_FIRST_CONTACT_KEY_REFRESH_ATTEMPT', { msgId: msgIdForLog, peerUserId, reason: info.reason });
          try {
            const freshSession = await _initReceiverSessionFromHeader(identity, peerUserId, envelope, /* forceRefresh */ true);
            const { session: nextSession, plaintext } = await R.ratchetDecrypt(freshSession, envelope);
            await saveRatchetSession(peerUserId, _trackChains(null, null, headerDh, nextSession));
            _diagLog('V3_FIRST_CONTACT_KEY_REFRESH_SUCCEEDED', { msgId: msgIdForLog, peerUserId });
            return plaintext;
          } catch (refreshErr) {
            _diagLog('V3_FIRST_CONTACT_KEY_REFRESH_FAILED', { msgId: msgIdForLog, peerUserId, ..._errInfo(refreshErr) });
            throw firstErr;
          }
        }

        // FIX (APK-TO-CHROME-ENCRYPTED-MESSAGE): when the sender re-installs the
        // app / logs in on a new device (APK, Play Store build), that device has
        // NO ratchet state, so it opens a brand-new sending session. The
        // receiver (Chrome) still holds the OLD session with advanced root/chain
        // keys, so AES-GCM auth fails (OperationError) and this code used to
        // give up forever -> "Encrypted message". Chrome<->Chrome works because
        // both sides keep the same continuous session. Recover: try to open the
        // envelope with a FRESH receiver session built from its header. The
        // existing session is only replaced if that fresh decrypt succeeds, so
        // a genuinely bad message can never wipe a healthy session.
        if (hadSession && !REPAIRABLE_V3_ERRORS.has(firstErr?.message)) {
          _diagLog('V3_PEER_SESSION_RESET_ATTEMPT', { msgId: msgIdForLog, peerUserId, reason: info.reason });
          for (const forceRefresh of [false, true]) {
            try {
              const freshSession = await _initReceiverSessionFromHeader(identity, peerUserId, envelope, forceRefresh);
              const { session: nextSession, plaintext } = await R.ratchetDecrypt(freshSession, envelope);
              await saveRatchetSession(peerUserId, _trackChains(null, null, headerDh, nextSession));
              _diagLog('V3_PEER_SESSION_RESET_SUCCEEDED', { msgId: msgIdForLog, peerUserId, forceRefresh });
              return plaintext;
            } catch (resetErr) {
              _diagLog('V3_PEER_SESSION_RESET_FAILED', { msgId: msgIdForLog, peerUserId, forceRefresh, ..._errInfo(resetErr) });
            }
          }
          throw firstErr;
        }

        const repairable = hadSession && REPAIRABLE_V3_ERRORS.has(firstErr?.message);
        if (!repairable) throw firstErr;

        _diagLog('V3_SESSION_REPAIR_ATTEMPT', { msgId: msgIdForLog, peerUserId, reason: info.reason });
        try {
          await clearRatchetSession(peerUserId);
          const freshSession = await _initReceiverSessionFromHeader(identity, peerUserId, envelope);
          const { session: nextSession, plaintext } = await R.ratchetDecrypt(freshSession, envelope);
          await saveRatchetSession(peerUserId, _trackChains(null, null, headerDh, nextSession));
          _diagLog('V3_SESSION_REPAIR_SUCCEEDED', { msgId: msgIdForLog, peerUserId });
          return plaintext;
        } catch (repairErr) {
          _diagLog('V3_SESSION_REPAIR_FAILED', { msgId: msgIdForLog, peerUserId, ..._errInfo(repairErr) });
          // Surface the ORIGINAL failure — the repair attempt was a
          // best-effort recovery, and its own error is logged above but
          // isn't more informative to the caller than the first one.
          throw firstErr;
        }
      }
    });
  }
  // ── end Double Ratchet integration ──────────────────────────────────────

  async function encryptForChatV2Legacy(plaintext, chatId, recipientUserId) {
    const identity = await ensureIdentity();
    if (!recipientUserId) throw new Error('Recipient is required for secure messaging');
    const peer = await identity.publicKeyFor(recipientUserId);
    const shared = await identity.deriveShared(peer.key);
    const key = await identity.hkdf(shared, pairContext(recipientUserId));
    const env = await identity.aesEncrypt(String(plaintext), key, pairContext(recipientUserId));
    // FIX (HISTORICAL-KEY-SELF-CONTAINED-ENVELOPE): the envelope already
    // carried `spk` (the SENDER's own public key at encryption time) but
    // nothing recorded which of the RECIPIENT's public keys was used to
    // derive the shared secret. Without that, re-deriving this exact
    // shared secret later (by either party, after either side's key has
    // possibly rotated) had to fall back on "whatever key is active right
    // now" — wrong the moment either party rotates. `rpk`/`rkid` embed the
    // recipient's public key bytes and keyId actually used here, making
    // the envelope fully self-describing: decrypting it later never has to
    // depend on a live "current key" lookup for either side. See
    // decryptEnvelope() below for how these are consumed.
    return JSON.stringify({ v: 2, kid: identity.keyId, spk: identity.publicKey, rkid: peer.keyId, rpk: peer.pub, iv: env.iv, ct: env.ct });
  }

  // ROOT-CAUSE FIX (receiver decrypts using the sender's CURRENT public key
  // instead of the key that actually encrypted the message): this used to
  // ignore envelope.spk/kid entirely and always fetch identity.publicKeyFor
  // (peerUserId) — whatever key is active for that user RIGHT NOW. If the
  // sender's key had rotated since this particular message was sent (new
  // device, reinstall, cleared storage), that's the WRONG key and AES-GCM
  // authentication fails deterministically. The message already carries
  // the exact key it was encrypted against:
  //   - received message (peer is the sender): envelope.spk is the
  //     sender's public key at encryption time — use it directly.
  //   - own sent message viewed later (peer is the recipient): envelope.rpk
  //     is the recipient's public key that was used — use it directly.
  // Neither case needs a network round trip or depends on what's currently
  // registered server-side; the envelope is self-contained. This resolves
  // candidate keys in priority order and tries each in turn:
  //   1. the self-contained key embedded in the envelope (spk/rpk) — no
  //      lookup at all, correct even if the peer has since rotated.
  //   2. a historical lookup by keyId (kid/rkid) against the server's key
  //      history (identity.publicKeyForVersion) — covers messages sent
  //      before rpk existed, where the exact key isn't embedded but its
  //      keyId is.
  //   3. whatever is currently cached/registered for this peer — the
  //      pre-existing behavior, kept as a last resort for the oldest
  //      messages (no rpk, no useful kid) and as defense-in-depth.
  //   4. purge the cache and force one fresh fetch of the current key, in
  //      case it's simply stale locally (self-heals a rotation the live
  //      key-push listener in e2e-identity-core.js hasn't caught up on).
  async function decryptEnvelope(envelope, peerUserId, isOwnMessage, msgIdForLog) {
    const identity = await ensureIdentity();
    if (!peerUserId) throw new Error('Message sender/recipient is missing');

    const selfContainedRaw = isOwnMessage ? envelope.rpk : envelope.spk;
    const historicalKeyId = isOwnMessage ? envelope.rkid : envelope.kid;
    _diagLog('V2_DECRYPT_START', {
      msgId: msgIdForLog, peerUserId, isOwnMessage,
      hasSelfContainedKey: !!selfContainedRaw, hasHistoricalKeyId: !!historicalKeyId,
    });

    const candidates = [];
    if (selfContainedRaw) candidates.push(['self_contained_envelope_key', () => identity.importPeerKey(selfContainedRaw)]);
    if (historicalKeyId) candidates.push(['historical_key_by_id', async () => {
      const historical = await identity.publicKeyForVersion(peerUserId, historicalKeyId);
      if (!historical) throw new Error('Historical key unavailable');
      return historical.key;
    }]);
    candidates.push(['currently_cached_key', async () => (await identity.publicKeyFor(peerUserId, false, true)).key]);
    candidates.push(['fresh_key_after_purge', async () => { identity.purgePublicKey?.(peerUserId); return (await identity.publicKeyFor(peerUserId, true)).key; }]);

    let lastErr = null;
    for (const [label, getKey] of candidates) {
      let peerKey;
      try { peerKey = await getKey(); } catch (_) { continue; }
      if (!peerKey) continue;
      try {
        const shared = await identity.deriveShared(peerKey);
        const key = await identity.hkdf(shared, pairContext(peerUserId));
        const plaintext = await identity.aesDecrypt(envelope, key, pairContext(peerUserId));
        _diagLog('V2_DECRYPT_SUCCESS', { msgId: msgIdForLog, peerUserId, keySource: label });
        return plaintext;
      } catch (err) {
        lastErr = err;
        _diagLog('V2_DECRYPT_CANDIDATE_FAILED', { msgId: msgIdForLog, peerUserId, keySource: label, ..._errInfo(err) });
      }
    }
    _diagLog('V2_DECRYPT_FAILED', { msgId: msgIdForLog, peerUserId, ..._errInfo(lastErr || new Error('Decryption failed')) });
    throw lastErr || new Error('Decryption failed');
  }

  // FIX (V3-DECRYPT-FALLBACK + DIAGNOSTIC, requested behavior): a Double
  // Ratchet (v3) message that fails to decrypt — e.g. a corrupted/out-of-
  // sync local ratchet session, cross-device divergence (see the
  // multi-device caveat above encryptForChatV3), or a proxy/relay bug that
  // mislabeled an older v2 payload's version field — used to have exactly
  // one decrypt attempt and no recovery path; the real cause was also
  // swallowed into a single generic "Decryption failed". Per explicit
  // product decision: on a v3 failure, ALSO attempt the legacy static-key
  // v2 scheme as a last-resort fallback (real encryption, just without
  // forward secrecy — the same "fail open to WEAKER encryption is
  // acceptable, fail open to NO encryption is not" rule already applied to
  // encryptForChat above). If the v2 fallback also fails (the normal case
  // for a genuinely v3-encrypted message — v3 and v2 use different key
  // material by design, so this is not expected to recover real Double
  // Ratchet ciphertext), the resulting error names BOTH failure reasons
  // instead of one opaque message, so the UI (see message.html's bubble
  // tooltip) and console can show exactly what was tried and why each
  // attempt failed, instead of just "🔒 Unable to decrypt this message"
  // with no further information.
  async function decryptFromChat(encContent, chatId, peerUserId, isOwnMessage, msgIdForLog) {
    if (!parseEnvelope(encContent) || nativeOwnsDMs()) return decryptFromChatLive(encContent, chatId, peerUserId, isOwnMessage, msgIdForLog);
    const name = await vaultName(encContent);
    const saved = await vaultGet(name);
    if (saved !== null) return saved;
    const plaintext = await decryptFromChatLive(encContent, chatId, peerUserId, isOwnMessage, msgIdForLog);
    vaultPut(name, String(plaintext));
    return plaintext;
  }
  async function decryptFromChatLive(encContent, chatId, peerUserId, isOwnMessage, msgIdForLog) {
    const env = parseEnvelope(encContent);
    if (!env) return encContent;
    if (nativeOwnsDMs()) throw new NativeOwnedError();   // never consume a ratchet key the native copy owns
    _diagLog('ENVELOPE_PARSED', { msgId: msgIdForLog, chatId, peerUserId, isOwnMessage, envVersion: env.v });
    if (env.v === 3) {
      let v3Err;
      try {
        const plaintext = await decryptEnvelopeV3(env, peerUserId, isOwnMessage, msgIdForLog);
        if (msgIdForLog) decryptVersionByMsgId.set(String(msgIdForLog), 'v3');
        // FEATURE (SHOW-WHICH-VERSION-DECRYPTED, requested behavior,
        // repeated request): one unambiguous, single-line console summary
        // per message — the granular _diagLog('V3_DECRYPT_SUCCESS', ...)
        // above already fires, but it's one line among many stage logs and
        // easy to miss; this is the one line meant to answer "which one
        // decrypted this, and if one failed, why" at a glance.
        console.log(`[MessageE2E] Message ${msgIdForLog ?? '(unknown id)'}: ✅ decrypted with V3 (Double Ratchet)`);
        return plaintext;
      } catch (err) {
        v3Err = err;
        if (err && err.code === 'E2E_REPLAY') {
          console.log(`[MessageE2E] Message ${msgIdForLog ?? '(unknown id)'}: ⏭ duplicate delivery of an already-decrypted message - session left untouched`);
          throw err;
        }
        _diagLog('V3_DECRYPT_UNRECOVERABLE', { msgId: msgIdForLog, chatId, peerUserId, ..._errInfo(err) });
      }
      // FIX (ALWAYS-ATTEMPT-V2-FALLBACK, requested behavior): this used to
      // skip the v2 fallback entirely whenever the envelope had no `spk`
      // field, on the reasoning that a genuine v3 envelope ({v:3, hdr, iv,
      // ct}) never carries `spk` — true, but that reasoning missed that
      // decryptEnvelope() (the v2 path) does NOT require `spk` to attempt
      // decryption: `spk`/`rpk` are only its fastest candidate (a
      // self-contained key with no lookup). When absent, it already falls
      // through to `currently_cached_key` and `fresh_key_after_purge` —
      // looking the peer's key up independently of the envelope — before
      // giving up (see the candidates list in decryptEnvelope() above). So
      // gating on `spk` was blocking the v2 fallback from EVER running for
      // any real v3-shaped message — exactly the messages this fallback
      // exists for — which is why messages that used to decrypt fine via
      // v2 before the v3 switchover stopped falling back at all. Always
      // attempt it now; decryptEnvelope() still fails cleanly (and cheaply
      // — AES-GCM auth fails fast) on ciphertext it genuinely can't open,
      // so this costs nothing extra when v2 truly cannot recover the
      // message, and now actually gets a chance to succeed when it can.
      try {
        const v2Plaintext = await decryptEnvelope(env, peerUserId, isOwnMessage, msgIdForLog);
        if (msgIdForLog) decryptVersionByMsgId.set(String(msgIdForLog), 'v2-fallback');
        _diagLog('V2_FALLBACK_SUCCEEDED_AFTER_V3_FAILURE', { msgId: msgIdForLog, chatId, peerUserId });
        console.warn('[MessageE2E] v3 ratchet decrypt failed, but the v2 legacy fallback succeeded for this message. v3 failure was:', v3Err?.message || v3Err);
        console.log(`[MessageE2E] Message ${msgIdForLog ?? '(unknown id)'}: ⚠️ V3 FAILED (${v3Err?.message || v3Err}) — recovered via V2 legacy fallback`);
        return v2Plaintext;
      } catch (v2Err) {
        const v3Reason = v3Err?.message || String(v3Err || 'unknown error');
        const v2Reason = v2Err?.message || String(v2Err || 'unknown error');
        _diagLog('V2_FALLBACK_ALSO_FAILED', { msgId: msgIdForLog, chatId, peerUserId, v3Reason, v2Reason });
        // The envelope names the recipient key the SENDER encrypted to (rkid). If it is not the key this device holds, the
        // message was sent to a different device/key (re-login elsewhere, cleared storage, a second device) and can never
        // open here - say so explicitly instead of a bare "OperationError".
        let keyNote = 'recipient-key: unknown';
        try {
          const mine = I()?.keyId;
          if (env.rkid && mine) keyNote = String(env.rkid) === String(mine) ? 'recipient-key: matches this device' : `recipient-key: MISMATCH (sender used ${env.rkid}, this device holds ${mine})`;
        } catch (_) {}
        _logOnce('fail3:' + msgIdForLog, () => console.log(`[MessageE2E] Message ${msgIdForLog ?? '(unknown id)'}: ❌ FAILED — V3: ${v3Reason} | V2 fallback: ${v2Reason} | ${keyNote}`));
        const combined = new Error(`Double Ratchet (v3) decrypt failed: ${v3Reason} — legacy (v2) fallback also failed: ${v2Reason}`);
        combined.v3Reason = v3Reason;
        combined.v2Reason = v2Reason;
        throw combined;
      }
    }
    // env.v === 2 here (the only other shape parseEnvelope() accepts) — an
    // old-format message is routed to the v2 decryptor exclusively, never
    // through the v3 ratchet path.
    _diagLog('V2_DECRYPT_ROUTE', { msgId: msgIdForLog, chatId, peerUserId, isOwnMessage });
    let v2Plaintext;
    try {
      v2Plaintext = await decryptEnvelope(env, peerUserId, isOwnMessage, msgIdForLog);
    } catch (v2Err) {
      _logOnce('fail2:' + msgIdForLog, () => console.log(`[MessageE2E] Message ${msgIdForLog ?? '(unknown id)'}: ❌ FAILED — V2 (only; no V3 envelope): ${v2Err?.message || v2Err}`));
      throw v2Err;
    }
    if (msgIdForLog) decryptVersionByMsgId.set(String(msgIdForLog), 'v2');
    console.log(`[MessageE2E] Message ${msgIdForLog ?? '(unknown id)'}: ✅ decrypted with V2 (legacy envelope, no V3 involved)`);

    return v2Plaintext;
  }
  // FEATURE: which decrypt path actually produced this message's plaintext
  // — 'v3' (clean Double Ratchet decrypt), 'v2-fallback' (v3 envelope, v3
  // decrypt failed, recovered via the legacy static-key fallback), 'v2'
  // (message was a v2 envelope to begin with, no v3 involved), or null (not
  // decrypted / not an encrypted envelope). See message.html for how this
  // is surfaced as a small badge on the bubble.
  function getDecryptVersion(messageIdValue) {
    return decryptVersionByMsgId.get(String(messageIdValue || '')) || null;
  }
  async function attempt(message, chatId, currentUserId, opts) {
    const peer = peerFor(message, currentUserId, opts?.activeConversation);
    if (!peer) throw new Error('Message peer is unavailable');
    const meId = currentUserId != null ? String(currentUserId) : me();
    const sender = message?.senderId != null ? String(message.senderId) : (message?.sender?.id != null ? String(message.sender.id) : null);
    const isOwnMessage = !!(sender && meId && sender === meId);
    return decryptFromChat(message.content, chatId, peer, isOwnMessage, messageId(message));
  }
  function notifyResolved(id, plaintext, entry) { decryptCache.set(id, plaintext); pending.delete(id); failed.delete(id); const t = retryTimers.get(id); if (t) { try { clearTimeout(t); } catch (_) {} retryTimers.delete(id); } entry?.subscribers?.forEach(fn => { try { fn(plaintext); } catch (_) {} }); try { document.dispatchEvent(new CustomEvent('kyn:messageDecrypted', { detail: { messageId: id, chatId: entry?.chatId, plaintext, version: getDecryptVersion(id) } })); } catch (_) {} }
  function notifyFailed(id, error, entry) { pending.delete(id); failed.add(id); const t = retryTimers.get(id); if (t) { try { clearTimeout(t); } catch (_) {} retryTimers.delete(id); } entry?.subscribers?.forEach(fn => { try { fn(null, error); } catch (_) {} }); try { document.dispatchEvent(new CustomEvent('kyn:messageDecryptFailed', { detail: { messageId: id, error: error?.message || String(error || 'Decryption failed') } })); } catch (_) {} }

  // ROOT-CAUSE FIX (OFFLINE 1:1 MESSAGE STUCK ON "🔒 Encrypted message",
  // never recovers even after the peer replies): decryptMessageForDisplay()
  // used to make exactly ONE decrypt attempt and call notifyFailed()
  // (PERMANENT — adds to `failed`, fires kyn:messageDecryptFailed) the
  // instant that single attempt threw, for ANY reason at all. That's fine
  // for a message decrypted while the chat is actively open (identity
  // already unlocked, peer already known, keys already cached), but an
  // offline-queued message delivered on reconnect (flushOfflineMessages /
  // sync:missed_messages — see webSocketService.js) typically lands at the
  // exact moment several async things are still settling: ensureIdentity()
  // may still be unlocking, peerFor() can come back empty because the
  // conversation list hasn't finished loading yet, or the peer's public
  // key hasn't been fetched/cached yet. None of that is a cryptographic
  // failure — it's pure timing — but the old code could not tell the
  // difference and treated it exactly like a genuine, unrecoverable
  // decrypt failure. Once marked `failed`, nothing ever retried it
  // automatically (only the manual "Retry" button calls retryDecrypt()),
  // so the placeholder stuck forever — even after the identity/session
  // fully settled a moment later and the peer sent a brand-new message
  // that decrypted just fine.
  //
  // Group chat never hits this: group.html re-fetches full history over
  // REST on open/reconnect rather than depending on a single push-based
  // decrypt attempt, so a bad-timing race there just means the next
  // refetch (or the 2.5s poll) tries again with fresh state. This gives
  // 1:1 messages the same resilience by retrying a failed attempt with
  // bounded backoff — mirroring the retry/backoff design js/e2e-
  // encryption.js's older engine already used for exactly this reason —
  // before ever calling notifyFailed(). isMessageQueued() (pending still
  // holds the id) stays true for the whole retry window, so the UI keeps
  // showing "Decrypting…" instead of a premature permanent fallback.
  const DECRYPT_RETRY_DELAYS_MS = [800, 1500, 3000, 6000, 10000, 15000];
  const MAX_DECRYPT_RETRY_ATTEMPTS = DECRYPT_RETRY_DELAYS_MS.length;
  function _scheduleDecryptRetry(id, message, chatId, currentUserId, opts, entry) {
    if (retryTimers.has(id)) return; // a retry is already scheduled for this message
    if (!pending.has(id)) return; // resolved/failed/forgotten already — nothing to retry
    entry.retryCount = entry.retryCount || 0;
    if (entry.retryCount >= MAX_DECRYPT_RETRY_ATTEMPTS) {
      notifyFailed(id, entry.lastError || new Error('Decryption failed'), entry);
      return;
    }
    const delay = DECRYPT_RETRY_DELAYS_MS[Math.min(entry.retryCount, DECRYPT_RETRY_DELAYS_MS.length - 1)];
    entry.retryCount += 1;
    const timer = setTimeout(async () => {
      retryTimers.delete(id);
      if (decryptCache.has(id) || !pending.has(id)) return; // already resolved/forgotten while waiting
      try {
        const plaintext = await attempt(message, chatId, currentUserId, opts);
        notifyResolved(id, plaintext, entry);
      } catch (error) {
        entry.lastError = error;
        _scheduleDecryptRetry(id, message, chatId, currentUserId, opts, entry);
      }
    }, delay);
    retryTimers.set(id, timer);
  }
  async function decryptMessageForDisplay(message, chatId, currentUserId, opts = {}) {
    _syncAccountState(); // must run before any cache lookup below — see _resetPerAccountState's comment
    const id = messageId(message) || `${chatId}:${message?.content || ''}`;
    if (!parseEnvelope(message?.content)) {
      if (isUnsupportedEnvelope(message?.content)) {
        failed.add(id);
        return opts.fallbackText === undefined ? '' : opts.fallbackText;
      }
      return typeof message?.content === 'string' ? message.content : (message?.content || '');
    }
    if (nativeOwnsDMs()) return opts.fallbackText === undefined ? '' : opts.fallbackText;   // no decrypt, no retry queue
    if (decryptCache.has(id)) return decryptCache.get(id); if (inflight.has(id)) return inflight.get(id);
    const entry = pending.get(id) || { chatId, subscribers: new Set() }; pending.set(id, entry);
    if (typeof opts.onResolved === 'function') entry.subscribers.add(opts.onResolved);
    const promise = (async () => {
      try {
        const plaintext = await attempt(message, chatId, currentUserId, opts);
        notifyResolved(id, plaintext, entry);
        return plaintext;
      } catch (error) {
        // Not necessarily permanent — see _scheduleDecryptRetry's rationale
        // above. Schedule a bounded, backed-off retry and hand this caller
        // the fallback text now; a later automatic retry (or the existing
        // onResolved subscriber/'kyn:messageDecrypted' event) delivers the
        // real plaintext if/when it succeeds, exactly like a message that
        // was still mid-handshake already works elsewhere in this file.
        entry.lastError = error;
        _scheduleDecryptRetry(id, message, chatId, currentUserId, opts, entry);
        return opts.fallbackText === undefined ? '' : opts.fallbackText;
      } finally { inflight.delete(id); }
    })();
    inflight.set(id, promise); try { return await promise; } catch (_) { return opts.fallbackText === undefined ? '' : opts.fallbackText; }
  }
  async function retryDecrypt(chatId, message) {
    const id = messageId(message);
    decryptCache.delete(id); failed.delete(id); pending.delete(id);
    const t = retryTimers.get(id); if (t) { try { clearTimeout(t); } catch (_) {} retryTimers.delete(id); }
    return decryptMessageForDisplay(message, chatId, me(), {});
  }
  async function prefetchRecipientKey(userId) { try { await ensureIdentity(); return await I().publicKeyFor(userId); } catch (_) { return null; } }
  // Login-time batch warmup — see e2e-identity-core.js's publicKeysForBatch
  // for the full rationale. Called once with every known contact id right
  // after the conversation list loads.
  async function prefetchRecipientKeys(userIds) { try { await ensureIdentity(); await I().publicKeysForBatch(userIds); return true; } catch (_) { return false; } }
  // ROOT-CAUSE FIX (silent no-op): this used to write to its own
  // 'kyn_e2e_bootstrap_pub_<id>' localStorage key, which decryptEnvelope()/
  // identity.publicKeyFor() never read from — so a key handed to this
  // function (an inline bootstrap response, a live key-rotation push) was
  // cached somewhere nothing ever looked, and the real decrypt path always
  // fell through to a fresh network fetch anyway. Now writes through
  // identity-core's cachePublicKey(), the same store publicKeyFor() reads.
  async function cacheRecipientKey(userId, keyEntry) {
    if (!userId || !keyEntry?.publicKey) return false;
    try { await ensureIdentity(); return await I().cachePublicKey(userId, keyEntry.publicKey, keyEntry.keyId); }
    catch (_) { return false; }
  }
  function isMessageQueued(message) { return pending.has(messageId(message)); }
  function isMessageFailed(message) { return failed.has(messageId(message)); }
  function peekDecryptedText(message) { return decryptCache.get(messageId(message)) ?? null; }
  // FIX (deleted message can be re-inserted by a late decrypt/retry):
  // deleting a message only ever removed it from message-client.js's own
  // state.messagesByConversation bucket — this engine's own pending/failed/
  // decryptCache/inflight entries for that id were never cleaned up, so a
  // retry already in flight (or scheduled) for a message that FAILED to
  // decrypt could still resolve/fail after the delete and fire
  // kyn:messageDecrypted / kyn:messageDecryptFailed for an id nothing
  // should care about anymore. message-client.js's own listeners guard
  // against re-adding a message that's no longer in the bucket, but letting
  // the queue entry linger is still wasted work and a latent resurrection
  // risk if that guard is ever missed by a future caller. Called from
  // message-client.js's removeMessageFromState() on every delete.
  function forgetMessage(messageIdValue) {
    const id = messageId({ id: messageIdValue });
    if (!id) return;
    pending.delete(id);
    failed.delete(id);
    decryptCache.delete(id);
    inflight.delete(id);
    decryptVersionByMsgId.delete(id);
    const t = retryTimers.get(id);
    if (t) { try { clearTimeout(t); } catch (_) {} retryTimers.delete(id); }
  }
  async function registerPendingDecrypt(messageIdValue, attemptFn, onResolved) { const id = String(messageIdValue || ''); if (!id || typeof attemptFn !== 'function') return { ok: false }; if (decryptCache.has(id)) return { ok: true, plaintext: decryptCache.get(id) }; if (pending.has(id)) { if (onResolved) pending.get(id).subscribers.add(onResolved); return { ok: false, queued: true }; } const entry = { subscribers: new Set(onResolved ? [onResolved] : []) }; pending.set(id, entry); try { const text = await attemptFn(); notifyResolved(id, text, entry); return { ok: true, plaintext: text }; } catch (e) { notifyFailed(id, e, entry); return { ok: false, queued: false }; } }
  async function encryptAttachment(arrayBuffer, chatId, recipientUserId) {
    const identity = await ensureIdentity();
    const peer = await identity.publicKeyFor(recipientUserId);
    const shared = await identity.deriveShared(peer.key);
    const key = await identity.hkdf(shared, pairContext(recipientUserId) + ':attachment');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, arrayBuffer);
    return { v: 2, spk: identity.publicKey, iv: btoa(String.fromCharCode(...iv)), ct: btoa(String.fromCharCode(...new Uint8Array(ct))) };
  }
  async function decryptAttachment(env, chatId, senderUserId) {
    const identity = await ensureIdentity();
    let peerKey;
    if (env && env.spk) {
      peerKey = await crypto.subtle.importKey('spki', Uint8Array.from(atob(env.spk), c => c.charCodeAt(0)), { name: 'ECDH', namedCurve: 'P-256' }, true, []);
    } else {
      peerKey = (await identity.publicKeyFor(senderUserId, false, true)).key;
    }
    const shared = await identity.deriveShared(peerKey);
    const key = await identity.hkdf(shared, pairContext(senderUserId) + ':attachment');
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(atob(env.iv), c => c.charCodeAt(0)), tagLength: 128 }, key, Uint8Array.from(atob(env.ct), c => c.charCodeAt(0)));
  }

  global.KynectaMessageE2E = { init, encryptForChat, decryptFromChat, decryptMessageForDisplay, retryDecrypt, prefetchRecipientKey, prefetchRecipientKeys, cacheRecipientKey, isMessageQueued, isMessageFailed, peekDecryptedText, getDecryptVersion, forgetMessage, registerPendingDecrypt, encryptAttachment, decryptAttachment, getSafetyNumbers: (...args) => I()?.getSafetyNumbers?.(...args), get enabled() { return !!I()?.enabled; }, get publicKey() { return I()?.publicKey || null; }, get keyId() { return I()?.keyId || null; }, getMyUserId: () => I()?.userId || null, clearKeys: () => I()?.clear?.() };
})(window);