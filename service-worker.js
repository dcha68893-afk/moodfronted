// Kynecta service worker — v19.34.0
// Critical runtime/theme/encryption/account-isolation assets are network-first
// so an installed PWA cannot silently execute week-old code after a deploy.
'use strict';

// ROOT-CAUSE FIX (FIXES LAND ON DESKTOP BUT NOT ON MOBILE — sidebar empty
// on reload/relogin, "Unable to decrypt" persisting after a real fix was
// already committed): message.html is the ONE page that actually renders
// the conversation sidebar and chat bubbles (see e2e-session-init.js's own
// comment on this), and js/message-e2e-compat.js is a required link in the
// canonical E2E bootstrap chain (loaded right after message-e2e-core.js) —
// yet neither was ever listed in NETWORK_FIRST_PATTERNS below, and
// message.html isn't in CORE_STATIC_ASSETS either. A desktop browser
// tab with no installed PWA/service worker (or one that's never been
// granted an install) just fetches these fresh every time, so a genuine
// fix appears immediately there. An installed mobile PWA is exactly the
// case this file's own stale-while-revalidate default exists to protect
// against: it serves the OLD cached copy of message.html/message-e2e-
// compat.js on the very load that matters, and only fetches the new one
// in the background for NEXT time — so a real fix to the sidebar or the
// decrypt engine can sit deployed on the server for a session or more
// before a mobile install ever runs it, while desktop testing the same
// commit sees it work right away. Bumping CACHE_NAME alone does not close
// this gap for future edits to these two files (it only forces one clean
// break right now); adding them to NETWORK_FIRST_PATTERNS is what stops it
// from recurring on every future deploy.
const SW_VERSION = '19.110.0';
// FIX: bumped so activate() drops every existing cache immediately on this
// deploy — anyone with a stale pre-rebuild group.html (or the old, now-
// deleted group-core-*/group-os-* files, or the misspelled necpra-* icons
// that a previous "fix" had wrongly swapped in place of the real Necpra icon set
// app log image set) cached under the old name gets a clean break on next
// load, instead of waiting on the 7-day CACHE_MAX_AGE staleness check or a
// lucky reinstall.
// FIX (this deploy): js/config.js (brand rewriter no longer touches inline <script> text), group/E2E files and
// Tool-core.part3.js all changed. Bumping the cache name makes every installed PWA/Android app drop the old copies
// on next launch instead of running them for up to CACHE_MAX_AGE.
// FIX (message restore / account isolation): js/message-client.js, js/message-local-db.js, js/group-message-local-db.js,
// js/authStorage.js, js/core/groups/group-cache-first.js and group.html changed. group-cache-first.js was on neither the
// precache nor NETWORK_FIRST_PATTERNS list, so it is now network-first; the bump forces one clean break on next launch.
// FIX (PWA install consolidation): pwa-manager.js is now the single install/registration controller and
// js/pwa-mobile-install.js + js/install-chooser.js were deleted. Bumping the cache name drops every cached copy
// of those two scripts (and the old pwa-manager.js) on the next activate, so no device keeps running a stale
// installer next to the new one.
// FIX (CACHE NAME WENT BACKWARDS): the previous deploy changed this from v62 back to v61. A phone that had cached the
// ORIGINAL v61 (before v62 existed) then kept that cache untouched — activate() only deletes caches whose name differs —
// and so kept running stale scripts (e.g. an old pwa-manager.js that expected the deleted pwa-mobile-install.js, which is
// exactly "install option missing on phones but present on laptop"). Cache names must only ever move forward.
// v63 also ships the Vibes/Status, group history and chat-list fixes, so every installed app drops its old copies once.
// FIX (category-image / status-vibe media fixes not showing up on installed PWAs): Tool-ui.js,
// marketplace-image-hardening.js, js/core/status/ProfessionalStatus.js and
// js/status-runtime-hardening.js all changed (category artwork, background-media cleanup, Vibe
// icon animation). Bump forces a clean cache break on next launch instead of waiting up to
// CACHE_MAX_AGE (7 days).
// v67: games-v4-gameplay-fix.js (Block Puzzle no longer stacks duplicate drag handlers on
// replay; Trivia no longer gets its answers disabled mid-quiz by a stale base-game timer),
// games-commercial-v5.js (Challenge-button dedup check fixed), games-v4-enhancements.js
//
// v69: ROOT-CAUSE FIX (real crossword game shipped in games-crossword-v4.js never reached
// installed devices — "click Word Connect, still see the old placeholder"): NOT ONE game
// file (game.html, game-v3.html, games-crossword-v4.js, games-v4-enhancements.js,
// games-commercial-v5.js) was ever in NETWORK_FIRST_PATTERNS below, despite this file
// documenting this exact failure mode — "a real fix sits on the server for up to a week
// before an installed app runs it" — and already fixing it for friend/group/status/
// marketplace/tools. The .js files fell through to staticAsset()'s cache-first strategy
// (only re-checks network every CACHE_MAX_AGE = 7 days or on a CACHE_NAME bump), so a
// device that had already cached an old games-crossword-v4.js kept running it — including
// versions from before the real crossword engine existed — no matter how many times the
// game screen was reopened. Adding these below and bumping CACHE_NAME forces the one clean
// break every other module fix here already gets.
// (LEVEL/DIFFICULTY badge now actually appears; duplicate Challenge button removed).
// v70: FIX (Vibes Friends/Following/For You/Public tabs stopped filtering after the first
// switch): js/core/status/ProfessionalStatus.js's renderVibe()/openVibes()/switchVibeTab()
// used bare `.onclick=` chains where one missing element could throw and skip binding the tab
// buttons entirely, leaving them visually "active" but dead to further clicks. Already
// network-first (see NETWORK_FIRST_PATTERNS below) so this alone doesn't strictly need a cache
// bump, but bumping anyway per this project's standing rule of always bumping on any JS/HTML
// change, so any device that grabbed a copy of games-v4-gameplay-fix.js from before it was
// folded into game-v3.html/games-v4-enhancements.js (the exact stale file this project's own
// v67/v69 fixes above were meant to retire) also gets one more forced clean break.
// v71: script/style requests that come back as HTML (free-tier host still waking, SPA/404 fallback)
// are no longer cached or executed as code; navigations fall back to the cached shell after 6s.
// v74: profile-photo fix (js/avatar-fix.js added, message.html + js/config.js changed). Bump forces every installed
// PWA/Android app to drop old copies and show the 'Update ready - Refresh' banner.
// v89: native-init.js (native Profile/Settings routing) is now network-first so an installed APK never runs a stale copy.
// v101 (OFFLINE-OPEN + GAMES-BLANK FIX): see the comments on navigation(), crawlCore() and the CLEAR_CACHE handler below.
// v102 (ICON-FONT + GAMES-LOAD FIX): icon fonts (Font Awesome css + woff2) are now precached and preloaded by the pages so icons
// no longer wait on the network (the font is font-display:block, i.e. invisible until it arrives).
// Cache names must only ever move forward.
// v106: DUKA SMART held bills, barcode scanner and pack receiving. v107: offline stock batches and spoilage records (duka.html changed). v108: DUKA SMART PDF/Excel export and offline group-buy drafts (duka.html changed).
// v109: NECPRA Universal Voice Engine scripts precached (duka.html changed). v110: voice Messenger/shell scripts; chat.html + message.html changed.
// v111: voice sales (DUKA SMART natural-language sales); duka.html changed.
// v112: voice Wallet/Chama/Pay Later; money.html and chat.html changed.
// v113: voice fixes (repeated words, open a person's chat by voice, message-box mic); engine/intents/shell/messenger/bridge changed, composer added.
// v114: voice actions inside Friends (accept/decline/add/remove/search/tabs by voice); friend.html changed, necpra-voice-friends.js added.
// v115: voice actions inside Groups and Status; group.html, status.html, shell and remote changed, groups/status scripts added.
// v116: voice actions inside Settings and Games; settings.html, game.html and shell changed, settings/games scripts added.
// v118: voice guide (how-to answers), 'open voice' + hands-free offer, no Finish tap; knowledge file added, shell/ui/handsfree changed.
// v117: voice fix - frames that booted before the shell's voice host now re-hello, handlers/conversations are awaited; settings no longer prints Offline.
// v119: voice understands more phrasings (alternative guesses, polite/Kiswahili/bare-word commands); money.html chama delete + choose where a chama receives money.
// v120: voice answers questions (Duka counts/customers/sales, friend requests, unread messages, groups, status) and asks the module that owns the topic; duka.html + voice scripts changed.
// v121: voice understands slightly misheard/plural/glued place words ("walet", "statuses", "dukasmart"), "is there a friend request" is answered by the screen instead of the how-to guide, and a command that was not understood retries the other language (English<->Kiswahili) once; engine/intents/knowledge changed.
// v122: voice "understand anything": free in-app NLU (js/voice/necpra-voice-nlu.js: many wordings EN/SW/Sheng, asks when unsure) + optional AI fallback (AI picks a known action for any wording; js/voice/necpra-voice-understand.js, shell hook, settings toggle).
// v127: Groups by voice (info, pinned, media, add member, leave) and Status (my status, who viewed it): voice groups + status + shell + guide.
// v126: Messenger chat actions by voice (archive / mute / favourite / mark unread / delete chat / block): message.html, voice intents + messenger + shell + guide.
// v125: Admin voice commands (necpra-voice-admin.js, admin.html, voice shell + guide) and Voice phrases screen ported into the Admin module (admin-module.js).
// v124: Admin entry moved from the chat header into Settings (chat.html + settings.html).
// v123: voice phase 2 (Messenger, Groups, Status, Settings, Games understood in-app) + admin-taught phrases (Tool > Admin > Voice phrases, synced to every user).
// v129: marketplace admin tools hidden in admin-module.js; chama reminder time limit setting in money.html.
// v132: new landing page (index.html), Pay Later tab removed from money.html, Tools.html is now a redirect to /duka.html.
// v133: mode separation — browser always shows landing page; installed app skips it when signed in; no browser->app / app->browser redirects (index.html, manifest.json, AndroidManifest.xml).
// v135: instant-open (DUKA cache-first, Wallet saved balance, faster module warm-up), browser tab no longer auto-forwarded into the app, group settings redesign, DUKA visual polish; chat.html, money.html, group.html, duka.css/js changed.
// v139: Messenger intelligence on the phone (js/necpra-messenger-ai.js: summarise a chat, suggest reply drafts, scam hints; voice commands in necpra-voice-messenger.js; message.html loads it).
// v140: in-app reminder alerts (js/necpra-reminders.js: polls the caller's due reminders while the app is open; chat.html loads it).
// v141: in-chat scam hint (message.html bubbleHtml uses js/necpra-messenger-ai.js; on-device, a hint is not proof, nothing is blocked).
// v143: chat list/panel keep already-read messages readable after days away or an update (js/message-client.js, js/message-local-db.js,
// message.html: saved-copy-first decrypt, unread badge fix). Bump makes every installed copy fetch them fresh once.
// v144: voice commands answer faster (js/voice engine/understand/shell) and Games is no longer reloaded when you come back (chat.html).
// v145: deleted chats stay deleted (js/message-client.js), Games scripts load with game-v3.html instead of after it.
// v146: Games home no longer waits for the crossword/chess scripts (game-v3.html); deleting a chat removes its history for good (backend).
// v147: forces installed apps and browsers to drop the old cached copies. Chama management (Manage button + workspace), the full-screen Money pages
// (Wallet/Savings goals/Circles/Requests/Airtime & Data/Activity each open their own screen) and the saved-account login fix were all committed
// without a cache bump, so devices kept serving the old money.html / auth scripts. chama-management.js/css are now precached and network-first.
// v148: ROOT-CAUSE FIX for "I upgraded features but the UI still looks the same". Three strategies were serving OLD files first:
//   1) navigation() answered every page (money.html, settings.html, chat.html ...) from the cached copy and only refreshed it for NEXT time,
//      so a deploy always showed the previous version on the first open (and inline page code never changed until a second reload).
//   2) networkFirst() was misnamed: it returned the cached copy immediately and fetched the new one in the background.
//   3) isLiveCodeAsset() was defined but never called, so any .js/.css/.json not hand-listed in NETWORK_FIRST_PATTERNS fell into the 7-day
//      cache-first staticAsset() path.
// Now pages and ALL same-origin html/css/js/json are FRESH-FIRST: the network answer wins when it arrives within a short timeout and the
// cached copy is used only when offline/slow. Images, fonts and icons stay cache-first. No more manual CACHE_NAME bump needed to see a deploy.
// v149: ONE-SCREEN launch (landing hidden in the installed app, no second loading screen), centered modals instead of bottom sheets, chess menu alignment,
// and offline DUKA (credit sales, own-Till M-PESA pending, new customers, product edits, cash debt payments, suppliers) + offline Wallet (saved balance/receipts, payments saved to send later).
// v156: voice fixes - friends vs suggestions counted from separate lists; any-wording send, name+action understanding (accept/remove), in-chat search; js/voice friends/intents/messenger/engine/nlu changed.
// v155: voice understands bare words and short questions (DUKA: sell/products/money/expenses..., Friends: sent/suggestion/number of requests...); features/duka/duka.js + js/voice/necpra-voice-nlu.js + necpra-voice-friends.js changed. duka.js is saved-copy-first, so the bump makes phones drop the old copy on next launch.
// v157: voice could not reach any module screen: js/config.js replaced window.postMessage, losing event.source.
// v158: extra voice phrases (necpra-voice-shell.js, necpra-voice-games.js).
// v159: Airtime & Data works offline; voice offline fix, misheard-word corrections, reply language and voice type.
// v165: voice sales no longer drops unknown products silently, fixes quantity jumping to the next product, never records "I bought" as a sale; Back no longer lands on phantom modules after voice hops.
// v166: voice sale offers to add a missing product (opens Add product, then continues the sale).
// v167: Friends voice: many more wordings, Friends screen gets its own words first, "don't accept" never accepts, Discover Groups loads again.
// v178: logout wipes every trace of the session (settings-core.js, auth.account.limit.js, native-init.js, index.html head), new privacy-consent.js (first-open privacy/cookie choice), report-problem.js keeps reports when the server fails.
// v213: saved screens keep buttons/icons; Duka and Chama screens paint their layout before data.
// v215: assistant opens with the microphone muted; one emoji button in group chat; line icons instead of emoji.
const CACHE_NAME = 'necpra-static-v218';
// v154: Money and DUKA (page + everything they load) open from the saved copy at once and refresh behind; icons/fonts older than 7 days no longer wait on the network. Sales questions by voice are answered, not read as a new sale.
// v153: voice routing found by running a question battery through the real shell: "show my friend requests" opened the Wallet, "accept friend request from X" was answered as a count instead of reaching Friends, "tell me about groups" was read as a message to a contact called "me". necpra-voice-shell.js + necpra-voice-intents.js changed.
// v152: fixes from a live console log: native-init.js regex typo (ReferenceError 'i is not defined' on every browser/PWA load), chat.html '_chatLog is not defined' on launch (restore-last-module), voice speech-output hang watchdog + 'still working' sign of life. native-init.js, chat.html, js/voice/necpra-voice-engine.js, js/voice/necpra-voice-ui.js changed.
// v151: installed + signed-in launch shows only the app icon (CSS splash from first paint) then goes straight into chat.html; app-protect.js has a temporary TEMP_DIAGNOSTICS switch (console/protection off). index.html, app-protect.js changed.
// v150: installed app + signed in never paints the landing page: index.html head script now uses the app's own signed-in test (token alone / legacy keys count),
// one shared installed-vs-browser flag (window.__NECPRA_RUNTIME__, <html data-necpa-mode/platform>), and the late 'staying on current page' branches resume too. index.html changed.
// v138: DUKA/Wallet reopen on the tab and scroll position they were left on (kept in localStorage, not sessionStorage), Wallet finds its saved balance in the installed app,
// and DUKA/Wallet/Games tell the shell when a real screen is drawn so the 'last screen' picture is saved at once. money.html, game.html, chat.html, duka.js changed.
// v137: DUKA no longer waits on the server before painting (layout shell + parallel loads, user-id fallback for the APK), Games has a
// placeholder/saved screen and is warmed last instead of never (chat.html), and /features/duka/* is served saved-copy-first-then-refresh so
// duka.html, duka.js and duka.css can never run out of step with each other. duka.html, features/duka/duka.js + duka.css, chat.html changed.
// v134: landing page (/ and /index.html) is network-first; browser never auto-skips the landing page; android-app:// referrer only counts for com.necpa.
const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const CORE_STATIC_ASSETS = [
  '/index.html','/manifest.json','/icons/necpra-192.png','/icons/necpra-512.png',
  '/','/chat.html','/css/necpra-polish.css','/message.html','/status.html','/group.html','/friend.html','/settings.html','/settings-redesign.css','/js/settings-redesign.js','/Tools.html','/duka.html','/game.html',
  '/js/api.core.js','/js/api.request.js','/js/api.auth.js','/js/api.messages.js',
  '/js/app.core.bootstrap.js','/js/app.core.session.js','/js/app.core.ui.js','/js/app.ui.auth.js',
  '/js/app.cache.js','/js/app.cache.unified.js','/js/authStorage.js','/js/app.offline.queue.js','/js/auth.session.manager.js',
  '/js/app.runtime.authority.js','/js/auth.account.limit.js','/js/google-auth.js','/js/app.offline.bootstrap.js',
  '/app-protect.js','/session-restore.js','/report-problem.js','/privacy-consent.js','/js/runtime-config.js','/js/config.js','/js/offline-gate.js','/guest-buy.html','/marketplace-digital-services.js','/js/header-labels.js','/js/necpra-messenger-ai.js','/js/necpra-reminders.js','/js/voice/necpra-voice-engine.js','/js/voice/necpra-voice-knowledge.js','/js/voice/necpra-voice-ui.js','/js/voice/necpra-voice-bridge.js','/js/voice/necpra-voice-handsfree.js','/js/voice/necpra-voice-init.js','/js/voice/necpra-voice-intents.js','/js/voice/necpra-voice-remote.js','/js/voice/necpra-voice-shell.js','/js/voice/necpra-voice-nlu.js','/js/voice/necpra-voice-understand.js','/js/voice/necpra-voice-messenger.js','/js/voice/necpra-voice-composer.js','/js/voice/necpra-voice-sales-nlu.js','/js/voice/necpra-voice-sales.js','/js/voice/necpra-voice-money-nlu.js','/js/voice/necpra-voice-money.js','/js/voice/necpra-voice-friends.js','/js/voice/necpra-voice-status.js','/js/voice/necpra-voice-settings.js','/js/voice/necpra-voice-games.js','/js/voice/necpra-voice-admin.js','/js/voice/necpra-voice-groups.js','/js/offline-first.js','/js/theme.engine.js','/js/theme-contrast-guard.js','/js/settings-broadcast-listener.js','/js/necpa-session-resilience.js','/js/services.friend.js'
  // v100: games + wallet precached so the first open after a deploy paints from cache instead of waiting on the
  // network for ~330KB of game scripts. URLs include the ?v= query because the cache key does.
  ,'/game-v3.html','/money.html','/games-crossword-v4.js?v=8.3','/games-chess-v1.js?v=2.7','/games-chess-3d.js?v=1','/games-commercial-v5.js?v=5.5','/games-v4-enhancements.js?v=4.5','/js/settings-broadcast-listener.js','/js/chama-management.js','/css/chama-management.css'
  ,'/css/vendor/font-awesome.min.css','/fonts/fa-solid-900.woff2','/fonts/fa-regular-400.woff2','/fonts/fa-brands-400.woff2'
];

const NETWORK_FIRST_PATTERNS = [
  /\/privacy-consent\.js/i,/\/report-problem\.js/i,/\/settings-core\.js/i,/\/settings-ui\.js/i,/\/js\/auth\.account\.limit\.js/i,
  /\/marketplace-digital-services\.js/i,/\/js\/voice\//i,
  // FIX: config.js (global brand/config layer every page runs) and the group send path were served stale-while-
  // revalidate, so a fix could sit on the server for a full session before an installed app ran it.
  /\/js\/chama-management\.js/i,/\/css\/chama-management\.css/i,
  /\/native-init\.js/i,/\/js\/config\.js/i,/\/js\/avatar-fix\.js/i,/\/js\/groupMessaging\.client\.js/i,/\/group\.html/i,
  /\/js\/theme\.engine\.js/i,/\/theme\.colors\.css/i,/\/js\/e2e-encryption\.js/i,
  /\/js\/e2e-session-init\.js/i,/\/js\/api\.request\.js/i,/\/js\/message-e2e-core\.js/i,
  /\/js\/message-e2e-compat\.js/i,/\/message\.html/i,
  /\/js\/e2e-identity-core\.js/i,/\/js\/e2e-ratchet-v3\.js/i,/\/js\/api\.auth\.js/i,/\/js\/app\.core\.session\.js/i,
  /\/js\/app\.core\.bootstrap\.js/i,/\/js\/auth\.session\.manager\.js/i,/\/js\/authStorage\.js/i,
  /\/js\/auth\.account\.limit\.js/i,/\/js\/google-auth\.js/i,/\/js\/app\.cache\.unified\.js/i,
  /\/js\/app\.cache\.js/i,/\/js\/app\.ui\.auth\.js/i,/\/js\/app\.realtime\.socket\.js/i,
  /\/js\/app\.runtime\.authority\.js/i,/\/js\/api\.core\.js/i,/\/js\/messages-core\.js/i,
  /\/js\/messages-ui\.js/i,/\/js\/message-client\.js/i,/\/js\/e2e-store-v2\.js/i,
  /\/js\/message-local-db\.js/i,/\/js\/message-realtime-bridge\.js/i,/\/MessageLifecycleClient\.js/i,
  /\/messages-core\.bootstrap\.js/i,/\/messages-core\.operations\.js/i,/\/messages-core\.ui-bridge\.js/i,
  /\/messageSync\.engine\.js/i,/\/status-core-runtime\.js/i,/\/status-core\.part[1-3]\.js/i,
  /\/status-core-transport\.js/i,/\/status-core-state\.js/i,/\/status-ui\.js/i,
  // status.html now hosts js/core/status/ProfessionalStatus.js (the whole Status UI); neither was
  // network-first, so a cached copy kept the old mobile layout after deploys.
  /\/status\.html/i,/\/js\/core\/status\/ProfessionalStatus\.js/i,/\/js\/status-runtime-hardening\.js/i,/\/js\/marketplace-category-images\.js/i,/\/js\/marketplace-image-hardening\.js/i,
  // ROOT-CAUSE FIX (Groups panel showing blank on open / after "back to list",
  // group messages from other members never appearing): group.html was
  // rebuilt from scratch on 2026-09-15 as a single self-contained page —
  // group-ui.js, group-core-bootstrap.js, group-core-operations.js,
  // group-core-bridge.js, group-os/group-os.js, group-os/group-os-
  // integration.js, group-core-patch(.legacy).js and js/groupEncryption.
  // client(.legacy).js no longer exist and are not referenced by ANY page
  // anymore — yet this list (last touched 2026-09-13, two days before the
  // rebuild) still prioritized those dead files and never protected the
  // ones the new group.html actually loads. A browser that had already
  // cached the OLD group.html/group module before the rebuild would keep
  // reusing it — same "fix shipped, mobile still runs old code" pattern
  // already hit and fixed for the friend module and marketplace files
  // below. Swapped the dead legacy entries for the real, still-actively-
  // edited files group.html depends on today.
  /\/group\.html/i,/\/js\/groupMessaging\.client\.js/i,/\/js\/groupEncryption\.client\.js/i,/\/js\/group-platform\.js/i,/\/js\/group-message-local-db\.js/i,/\/js\/core\/groups\/group-cache-first\.js/i,/\/js\/offline-first\.js/i,/\/js\/group-discover\.js/i,/\/js\/group-chat-features\.js/i,/\/js\/group-message-cache\.js/i,
  /\/friend-core\.ui-bridge\.js/i,
  // ROOT-CAUSE FIX (fixes to the friend module silently not appearing after
  // deploy — "some changes show, others don't"): friend.html and friend.css
  // were already precached fresh on every SW install (CORE_STATIC_ASSETS
  // above) and friend-core.ui-bridge.js was already network-first, but
  // friend-ui.js, friend-core.bootstrap.js, friend-core.operations.js,
  // friendSync.engine.js, friendQueue.manager.js, and localStore.friends.js
  // — where almost all of the actual friend-module logic lives — were in
  // neither list. They fell through to staticAsset()'s cache-first
  // strategy below, which only re-checks the network once every
  // CACHE_MAX_AGE (7 days) or on a full CACHE_NAME bump. A browser/PWA
  // that had already cached an old copy of friend-ui.js kept running it
  // untouched for up to a week after a real server-side fix shipped,
  // regardless of how many times the page was reloaded.
  /\/friend-ui\.js/i,/\/friend-core\.bootstrap\.js/i,/\/friend-core\.operations\.js/i,
  /\/friendSync\.engine\.js/i,/\/friendQueue\.manager\.js/i,/\/localStore\.friends\.js/i,
  /\/Tool-core\.part3\.js/i,/\/Tool-ui\.js/i,/\/pwa-manager\.js/i,/\/manifest\.json/i,/\/js\/kynecta\.safety\.layer\.js/i,
  /\/settings-ui\.js/i,/\/js\/settings-ui\.local-first\.patch\.js/i,
  /\/chat\.html/i,
  // ROOT-CAUSE FIX (Product Management admin page showing raw JS/template-literal
  // source as visible page text; wrong/mismatched product images on marketplace
  // cards; "Add Images"/checkout fields silently broken after a real fix shipped):
  // Tools.html itself is a navigation and goes through navigation()'s network-first
  // path, and Tool-core.part3.js/Tool-ui.js were already network-first, but every
  // classic marketplace-*.js script — where the admin panel, product cards, seller
  // tools, and checkout actually live — fell through to staticAsset()'s cache-first
  // strategy below. That only re-checks the network once every CACHE_MAX_AGE
  // (7 days) or on a full CACHE_NAME bump, so a browser that had already cached an
  // older, buggy copy of these files kept running it for up to a week after a real
  // fix was deployed, regardless of how many times the page was reloaded — the
  // same failure mode already fixed for the friend module and group-os files above.
  /\/Tools\.html/i,/\/Tool\.css/i,/\/marketplace-ui-fix\.js/i,/\/marketplace-ecommerce\.js/i,
  /\/admin-module\.js/i,/\/admin\.html/i,/\/admin-inbox\.js/i,/\/marketplace-seller\.js/i,/\/marketplace-checkout\.js/i,
  /\/marketplace-advanced\.js/i,
  // v69 — see the dated comment near the top of this file. game.html itself is a
  // navigation request (goes through navigation()'s already-network-first path
  // regardless), but the actual gameplay scripts are plain .js requests and were
  // falling through to the 7-day cache-first default without these.
  /\/features\/duka\//i,/\/duka\.html/i,
  /\/game\.html/i,/\/game-v3\.html/i,/\/games-crossword-v4\.js/i,
  /\/games-v4-enhancements\.js/i,/\/games-commercial-v5\.js/i,/\/games-chess-v1\.js/i,/\/games-chess-3d\.js/i
];

const BYPASS_PATTERNS = [
  /\/api\//i,/\/auth\//i,/\/backend\//i,/\/server\//i,/\/socket\.io\//i,/\/ws\//i,/\/wss\//i,
  /\/graphql/i,/\/webhook/i,/^https?:\/\/api\./i,/noxopa\.onrender\.com/i,/onrender\.com\/health/i,
  /\.onrender\.com\/api/i,/www\.google\.com\/generate_204/i,/cloudflare\.com\/cdn-cgi/i
];
const STATIC_PATTERNS = [/\.(css|js|json|png|jpg|jpeg|svg|ico|woff2|woff|ttf|webp|gif|map)$/i,/\/icons\//i,/\/images\//i,/\/fonts\//i,/\/static\//i,/\/webfonts\//i];
function isApi(url){return BYPASS_PATTERNS.some(p=>p.test(url));}
function isNetworkFirst(url){return NETWORK_FIRST_PATTERNS.some(p=>p.test(url));}
function isStatic(url){return STATIC_PATTERNS.some(p=>p.test(url));}
// LIVE-UPDATE POLICY: executable/document assets must never sit in the
// 7-day cache-first path. An installed PWA can remain open for days, so a
// freshly deployed JS/CSS/HTML file must win immediately when the device is
// online, while the cached copy remains the offline fallback.
function isLiveCodeAsset(url){
  try{
    const u=new URL(url);
    if(u.origin!==self.location.origin)return false;
    return /\.(?:html?|css|js|json|mjs)$/i.test(u.pathname) ||
           u.pathname==='/' || u.pathname==='/manifest.json';
  }catch(_){return false;}
}
function local(url){try{return new URL(url,self.location.origin).origin===self.location.origin;}catch(_){return false;}}
function stale(res){try{const d=res.headers.get('date');return d&&(Date.now()-new Date(d).getTime()>CACHE_MAX_AGE);}catch(_){return false;}}
const SHELL_STYLE='<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;text-align:center}@media(prefers-color-scheme:dark){body{background:#0b1220;color:#e5e7eb}}main{padding:2rem;max-width:22rem}h1{margin:0 0 .5rem;font-size:1.4rem}p{opacity:.8;line-height:1.5}button{margin-top:1rem;padding:.7rem 1.6rem;border:0;border-radius:999px;background:#2563eb;color:#fff;font-size:1rem}</style>';
// Top-level fallback: only reached when NOTHING usable is cached. Reloads itself the moment the device is back online.
const OFFLINE_SHELL='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Necpra</title>'+SHELL_STYLE+'</head><body><main><h1>Necpra</h1><p>This screen has not been saved on your device yet. Connect to the internet once and Necpra will open offline from then on.</p><button onclick="location.reload()">Try again</button></main><script>addEventListener("online",function(){location.reload()})</script></body></html>';
// Iframe fallback (games, status, groups ... are iframes inside chat.html). NEVER the landing page: index.html frame-busts and hides itself, which is what made the Games screen come up empty.
const FRAME_SHELL='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Necpra</title>'+SHELL_STYLE+'</head><body><main><p>This section is not available offline yet. Connect once to download it.</p><button onclick="location.reload()">Try again</button></main><script>addEventListener("online",function(){location.reload()})</script></body></html>';
function offlineResponse(html){return new Response(html,{status:200,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});}

function badAssetResponse(request,res){
  // A script/stylesheet answered with an HTML page is never valid code: it is a wake-up/404/fallback page.
  try{const d=request.destination;if(d!=='script'&&d!=='style'&&d!=='worker')return false;const ct=(res.headers.get('content-type')||'').toLowerCase();return ct.indexOf('text/html')!==-1;}catch(_){return false;}
}
// Documents are cached under origin+pathname (no query/hash) so /chat.html?x=1 and
// /chat.html hit the same shell, and start_url "/" has its own entry.
function navKey(url){try{const u=new URL(url,self.location.origin);return u.origin+u.pathname;}catch(_){return url;}}
const NAV_TIMEOUT_MS=6000;
const NAV_FRESH_TIMEOUT_MS=3500;   // how long a page waits for the NEW copy before falling back to the saved one
const ASSET_FRESH_TIMEOUT_MS=4000; // same, for scripts/styles/json
// Chrome refuses to answer a navigation with a response flagged redirected=true, so any
// stored/served document is rebuilt as a plain 200 response without that flag. Also keeps
// the Tools.html marketplace script injection in ONE place (used by precache + refresh).
async function cleanNav(url,r){
  let body=null;
  const headers=new Headers(r.headers);
  if(new URL(url,self.location.origin).pathname==='/Tools.html'){
    try{
      let h=await r.clone().text();
      const tag='<script src="/js/marketplace-category-images.js"></script>';
      if(h.includes('</body>')&&!h.includes(tag))h=h.replace('</body>',tag+'</body>');
      headers.set('content-type','text/html; charset=utf-8');
      headers.delete('content-length');headers.delete('content-encoding');
      body=h;
    }catch(_){body=null;}
  }
  if(body===null&&!r.redirected)return r;
  if(body===null){headers.delete('content-length');headers.delete('content-encoding');body=await r.clone().blob();}
  return new Response(body,{status:r.status,statusText:r.statusText,headers});
}
async function refreshNav(request,cache){
  const r=await fetch(request.url,{cache:'no-cache',credentials:'same-origin'});
  if(!r.ok)return null;
  const clean=await cleanNav(request.url,r);
  await cache.put(navKey(request.url),clean.clone()).catch(()=>{});
  return clean;
}
function isFrameRequest(request){const d=request.destination;return d==='iframe'||d==='frame'||d==='embed'||d==='object';}
// App-shell fallback for a page that is not cached. ROOT-CAUSE FIX: this used to try '/' first for EVERY uncached
// document, including iframes and /chat.html itself. index.html forwards signed-in users to chat.html (-> uncached ->
// '/' -> chat.html ... a hidden-page redirect loop = blank screen) and frame-busts when loaded inside an iframe
// (the Games panel). The page that was asked for is never answered with a shell that redirects straight back to it.
const SHELL_PAGES=['/chat.html','/index.html','/'];
async function cachedShell(cache,key){
  const toChat=/\/chat\.html$/i.test(key);
  for(const u of SHELL_PAGES){
    const k=navKey(new URL(u,self.location.origin).href);
    if(k===key)continue;
    if(toChat&&(u==='/'||u==='/index.html'))continue;
    let r=await cache.match(k);
    if(r){if(r.redirected)r=await cleanNav(u,r);return r;}
  }
  return null;
}
async function navigation(request,event){
  const cache=await caches.open(CACHE_NAME);
  const key=navKey(request.url);
  const frame=isFrameRequest(request);
  // LANDING PAGE IS NETWORK-FIRST: a cached copy must never decide what a browser visitor sees (an old cached
  // index.html kept running the old 'skip landing' script after a deploy). Falls back to the cache only when offline/slow.
  if(!frame){
    const lp=new URL(request.url).pathname;
    if(lp==='/'||lp==='/index.html'){
      const netFirst=refreshNav(request,cache).catch(()=>null);
      const t=new Promise(res=>setTimeout(()=>res('timeout'),4000));
      const got=await Promise.race([netFirst,t]);
      if(got&&got!=='timeout')return got;
      if(got==='timeout'&&event&&event.waitUntil)event.waitUntil(netFirst);
    }
  }
  // FRESH-FIRST (v148): ask the network first so a deploy shows on the very next open. The saved copy is only used when the device is
  // offline (fails instantly) or the server is slower than NAV_FRESH_TIMEOUT_MS (cold start) - in that case the network request keeps
  // running in the background and refreshes the saved copy for next time.
  let cachedNav=await cache.match(key);
  if(cachedNav&&isInstantPage(request.url)){
    const renew=refreshNav(request,cache).catch(()=>null);if(event&&event.waitUntil)event.waitUntil(renew);
    return cachedNav.redirected?cleanNav(request.url,cachedNav):cachedNav;
  }
  if(cachedNav){
    const netFresh=refreshNav(request,cache).catch(()=>null);
    const slowNav=new Promise(res=>setTimeout(()=>res('timeout'),NAV_FRESH_TIMEOUT_MS));
    const fresh=await Promise.race([netFresh,slowNav]);
    if(fresh&&fresh!=='timeout')return fresh;
    if(event&&event.waitUntil)event.waitUntil(netFresh);
    if(cachedNav.redirected)cachedNav=await cleanNav(request.url,cachedNav);
    return cachedNav;
  }
  // Nothing cached for this exact page: race the network against a timeout.
  const net=refreshNav(request,cache).catch(()=>null);
  const timeout=new Promise(res=>setTimeout(()=>res('timeout'),NAV_TIMEOUT_MS));
  const first=await Promise.race([net,timeout]);
  if(first&&first!=='timeout')return first;
  if(first==='timeout'&&event&&event.waitUntil)event.waitUntil(net);
  // Network failed / too slow and the page is not cached.
  if(frame)return offlineResponse(FRAME_SHELL);
  const shell=await cachedShell(cache,key);
  if(shell)return shell;
  if(first==='timeout'){const late=await net;if(late)return late;}
  return offlineResponse(OFFLINE_SHELL);
}
// SELF-HEALING OFFLINE SHELL. The install step only caches the short CORE_STATIC_ASSETS list, silently skips any file
// that failed to download (cold server, flaky mobile data) and never retries - the worker then installs "fine" with an
// empty cache and the next offline launch lands on the offline page. crawlCore() reads each core page, finds the
// scripts/styles/iframes it needs and caches them too; maybeRepair() re-runs it on later online launches until every
// core page is cached.
const CORE_PAGES=['/','/chat.html','/message.html','/status.html','/group.html','/friend.html','/settings.html','/settings-redesign.css','/js/settings-redesign.js','/Tools.html','/duka.html','/game.html','/game-v3.html','/money.html'];
const REPAIR_KEY='/__necpra_core_ready__';
const REPAIR_INTERVAL_MS=6*60*60*1000;
let repairRunning=false,lastRepairTry=0;
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
function isHtmlPath(p){return p==='/'||/\.html?$/i.test(p);}
async function pool(items,limit,fn){let i=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(i<items.length){const it=items[i++];try{await fn(it);}catch(_){}}}));}
function extractRefs(html,base){
  const out=new Set();
  const add=raw=>{try{if(!raw||/^(data:|blob:|javascript:|mailto:|tel:|#)/i.test(raw))return;const u=new URL(raw.replace(/&amp;/g,'&'),base);if(u.origin!==self.location.origin)return;out.add(u.pathname+u.search);}catch(_){}};
  const tagRe=/<(script|iframe|link)\b[^>]*>/gi;let m;
  while((m=tagRe.exec(html))){
    const tag=m[0],name=m[1].toLowerCase();
    if(name==='script'){const a=/\ssrc\s*=\s*["']([^"']+)["']/i.exec(tag);if(a)add(a[1]);}
    else if(name==='iframe'){const a=/\ssrc\s*=\s*["']([^"']+)["']/i.exec(tag),b=/\sdata-src\s*=\s*["']([^"']+)["']/i.exec(tag);if(a)add(a[1]);if(b)add(b[1]);}
    else if(/\srel\s*=\s*["'][^"']*(stylesheet|modulepreload)/i.test(tag)){const a=/\shref\s*=\s*["']([^"']+)["']/i.exec(tag);if(a)add(a[1]);}
  }
  return Array.from(out);
}
async function cacheAsset(cache,url,seen){
  if(seen.has(url))return true;seen.add(url);
  let r=await cache.match(url);
  if(!r){
    const n=await fetch(url,{cache:'no-cache',credentials:'same-origin'});
    if(!n||!n.ok)return false;
    const ct=(n.headers.get('content-type')||'').toLowerCase();
    if(/\.(js|mjs|css)(\?|$)/i.test(url)&&ct.indexOf('text/html')!==-1)return false;   // wake-up / 404 page, not code
    await cache.put(url,n.clone());r=n;
  }
  if(/\.css(\?|$)/i.test(url)){   // icon/web fonts referenced by the stylesheet
    try{
      const css=await r.clone().text(),re=/url\(\s*["']?([^"')]+)["']?\s*\)/gi,fonts=[];let m;
      while((m=re.exec(css))){if(/\.(woff2?|ttf|otf)(\?|#|$)/i.test(m[1])){try{const u=new URL(m[1],new URL(url,self.location.origin));if(u.origin===self.location.origin)fonts.push(u.pathname+u.search);}catch(_){}}}
      await pool(fonts,4,f=>cacheAsset(cache,f,seen));
    }catch(_){}
  }
  return true;
}
async function cachePage(cache,url,depth,seen){
  const key=navKey(url);
  if(seen.has(key))return;seen.add(key);
  let r;try{r=await fetch(url,{cache:'no-store',credentials:'same-origin'});}catch(_){return;}
  if(!r||!r.ok)return;
  const clean=await cleanNav(url,r);
  await cache.put(key,clean.clone()).catch(()=>{});
  let html='';try{html=await clean.clone().text();}catch(_){return;}
  const refs=extractRefs(html,new URL(url,self.location.origin).href),pages=[],assets=[];
  refs.forEach(u=>{(isHtmlPath(u.split('?')[0])?pages:assets).push(u);});
  await pool(assets,6,a=>cacheAsset(cache,a,seen));
  if(depth>0)await pool(pages,3,p=>cachePage(cache,p,depth-1,seen));
}
async function crawlCore(cache){
  const seen=new Set();
  for(const p of CORE_PAGES)await cachePage(cache,p,1,seen);
  const have=await Promise.all(CORE_PAGES.map(p=>cache.match(navKey(new URL(p,self.location.origin).href))));
  return have.every(Boolean);
}
async function maybeRepair(force){
  if(repairRunning)return;
  if(self.navigator&&self.navigator.onLine===false)return;
  const now=Date.now();
  if(!force&&now-lastRepairTry<60000)return;
  repairRunning=true;lastRepairTry=now;
  try{
    const cache=await caches.open(CACHE_NAME);
    if(!force){const m=await cache.match(REPAIR_KEY);if(m){const t=Number(await m.text());if(t&&now-t<REPAIR_INTERVAL_MS)return;}}
    if(await crawlCore(cache))await cache.put(REPAIR_KEY,new Response(String(Date.now()),{headers:{'Content-Type':'text/plain'}}));
  }catch(_){}finally{repairRunning=false;}
}
// UI CODE IS FRESH-FIRST WITH A SHORT TIMEOUT (v148). History: it was network-first with NO timeout (blank UI on a cold server), then
// became cache-first-with-background-refresh (deploys invisible until a second load). Now:
//  - cached copy exists  -> wait up to ASSET_FRESH_TIMEOUT_MS for the network; fresh file wins, else saved copy (offline-safe)
//  - nothing cached yet  -> go to the network, cache the result
async function networkFirst(request,event){
  const cache=await caches.open(CACHE_NAME);
  // FIX (Games blank for a long time): the lookup used the exact URL, so '/games-crossword-v4.js?v=8.3' or 'game.html?x=..' missed the copy
  // that was cached under another query string and the request then waited on the network with NO time limit. Match ignoring the query too.
  let old=await cache.match(request);
  if(!old)old=await cache.match(request,{ignoreSearch:true});
  const refresh=fetch(request,{cache:'no-cache'}).then(async r=>{
    if(r&&r.ok&&!badAssetResponse(request,r)){await cache.put(request,r.clone()).catch(()=>{});}
    return r;
  });
  if(old){
    // FRESH-FIRST (v148): the new file wins if it arrives in time; otherwise (offline / slow server) the saved copy is used and the
    // download keeps going in the background so the next load is current.
    const slowAsset=new Promise(res=>setTimeout(()=>res('timeout'),ASSET_FRESH_TIMEOUT_MS));
    try{
      const first=await Promise.race([refresh,slowAsset]);
      if(first&&first!=='timeout'&&first.ok&&!badAssetResponse(request,first))return first;
    }catch(_){}
    if(event&&event.waitUntil)event.waitUntil(refresh.catch(()=>null));else refresh.catch(()=>null);
    return old;
  }
  // Nothing cached at all: wait for the network, but never forever.
  const slow=new Promise(res=>setTimeout(()=>res('timeout'),12000));
  try{
    const first=await Promise.race([refresh,slow]);
    if(first==='timeout'){
      if(event&&event.waitUntil)event.waitUntil(refresh.catch(()=>null));else refresh.catch(()=>null);
      return await refresh;   // still the only copy there is: keep waiting, but the background refresh above is guaranteed to finish and cache it
    }
    return first;
  }
  catch(_){const alt=await cache.match(request,{ignoreSearch:true});if(alt)return alt;return new Response('Resource unavailable offline',{status:503});}
}
// Money and DUKA open from the saved copy immediately (offline or weak signal) and refresh in the background for the next open.
const INSTANT_PAGES=/^\/(chat|message|friend|group|status|settings|game|Tools|money|duka)\.html$/i;
function isInstantPage(url){try{return INSTANT_PAGES.test(new URL(url,self.location.origin).pathname);}catch(_){return false;}}
async function savedFirst(request,event){
  const cache=await caches.open(CACHE_NAME);
  const old=(await cache.match(request))||(await cache.match(request,{ignoreSearch:true}));
  if(!old)return networkFirst(request,event);
  event.waitUntil(fetch(request,{cache:'no-cache'}).then(r=>r&&r.ok&&!badAssetResponse(request,r)?cache.put(request,r):null).catch(()=>null));
  return old;
}
async function staticAsset(request){
  const cache=await caches.open(CACHE_NAME);const old=await cache.match(request);if(old&&!stale(old))return old;
  // An old icon font / image is shown at once and renewed behind; waiting here left icons blank on a weak connection.
  if(old){fetch(request).then(r=>r.ok&&!badAssetResponse(request,r)?cache.put(request,r):null).catch(()=>null);return old;}
  try{const r=await fetch(request);const good=r.ok&&!badAssetResponse(request,r);if(good)await cache.put(request,r.clone()).catch(()=>{});return good?r:(old||r);}catch(_){return old||(await cache.match(request,{ignoreSearch:true}))||new Response('Resource unavailable offline',{status:503});}
}
async function api(request){try{return await fetch(request);}catch(_){return new Response(JSON.stringify({error:'Network request failed',offline:true}),{status:503,headers:{'Content-Type':'application/json'}});}}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    await Promise.all(CORE_STATIC_ASSETS.map(a=>fetch(a,{cache:'no-store',credentials:'same-origin'}).then(async r=>{if(!r.ok)return null;const isDoc=a==='/'||/\.html$/i.test(a);return cache.put(isDoc?navKey(a):a,isDoc?await cleanNav(a,r):r);}).catch(()=>null)));
    // Also cache every script/style/iframe the core pages use (capped so install can never hang).
    await Promise.race([crawlCore(cache).then(ok=>ok?cache.put(REPAIR_KEY,new Response(String(Date.now()),{headers:{'Content-Type':'text/plain'}})):null),sleep(20000)]).catch(()=>{});
    console.log('[SW] Installed '+SW_VERSION);
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n!==CACHE_NAME&&n.indexOf('necpra-ui-snapshots')!==0).map(n=>caches.delete(n)))).then(()=>self.clients.claim()).then(()=>self.clients.matchAll({type:'window',includeUncontrolled:true})).then(cs=>cs.forEach(c=>c.postMessage({type:'SW_UPDATED',version:SW_VERSION+'+'+CACHE_NAME}))));
});
self.addEventListener('fetch',event=>{
  const r=event.request,url=r.url;if(r.method!=='GET')return;
  if(r.mode==='navigate'||r.destination==='document'){if(!isFrameRequest(r))event.waitUntil(sleep(8000).then(()=>maybeRepair(false)).catch(()=>{}));event.respondWith(navigation(r,event));return;}
  if(isApi(url)){event.respondWith(api(r));return;}
  if(local(url)&&isLiveCodeAsset(url)&&isInstantPage(r.referrer||'')){event.respondWith(savedFirst(r,event));return;}
  if(local(url)&&(isNetworkFirst(url)||isLiveCodeAsset(url))){event.respondWith(networkFirst(r,event));return;}
  // v148: every same-origin html/css/js/json is fresh-first above (isLiveCodeAsset). Only images, fonts and icons reach the cache-first
  // path below.
  if(local(url)&&isStatic(url)){event.respondWith(staticAsset(r));return;}
  // FIX: cross-origin requests (Google/Cloudinary/ui-avatars profile photos) go straight to the network.
  // Re-fetching them from inside the worker made them subject to the worker's CSP connect-src and to its
  // 503 fallback, so profile photos could fail in the installed app/PWA while working in a normal tab.
  return;
});
self.addEventListener('message',event=>{
  const d=event.data;if(!d||!d.type)return;
  if(d.type==='SKIP_WAITING')self.skipWaiting();
  if(d.type==='KYN_NOTIFICATION_REPLY_ACK'&&self.__kynReplyAcks){const f=self.__kynReplyAcks.get(d.rid);if(f)f(d.ok!==false);}
  // A foreground client can ask the active worker which version is actually
  // controlling it. This lets the UI recover an update notification even when
  // activation happened before the page's normal load handler was attached.
  if(d.type==='GET_SW_VERSION'&&event.ports&&event.ports[0]){
    event.ports[0].postMessage({type:'SW_VERSION',version:SW_VERSION+'+'+CACHE_NAME});
  }
  // index.html asks for this (MessageChannel) to render the "Offline ready / vX" status line; it was never answered.
  if(d.type==='GET_CACHE_INFO'&&event.ports&&event.ports[0]){const port=event.ports[0];event.waitUntil(caches.open(CACHE_NAME).then(c=>c.keys()).then(k=>port.postMessage({version:SW_VERSION,cache:CACHE_NAME,count:k.length})).catch(()=>port.postMessage({version:SW_VERSION,cache:CACHE_NAME,count:0})));}
  // ROOT-CAUSE FIX: 'Clear media cache' (and the Auto-Clear Cache setting) send CLEAR_CACHE. This used to delete the WHOLE cache - every page, script and stylesheet - so the next offline launch had nothing to open. It now removes only media (images/video/audio) and acknowledges with CACHE_CLEARED, which the callers wait for.
  if(d.type==='CLEAR_CACHE')event.waitUntil(clearMediaOnly().then(()=>notifyCleared(event)));
  if(d.type==='INVALIDATE_URLS'&&Array.isArray(d.urls))event.waitUntil(caches.open(CACHE_NAME).then(c=>Promise.all(d.urls.map(u=>c.delete(u)))));
  if(d.type==='FORCE_REFRESH')event.waitUntil(caches.open(CACHE_NAME).then(c=>Promise.all(['/js/theme.engine.js','/theme.colors.css','/js/e2e-encryption.js','/js/authStorage.js','/js/auth.account.limit.js','/js/google-auth.js','/js/app.cache.unified.js','/js/app.cache.js'].map(async u=>{try{const r=await fetch(u,{cache:'no-store'});if(r.ok)await c.put(u,r);}catch(_){}}))));
  if(d.type==='ACTIVE_CHAT_CHANGED'){if(!self.__kynActiveChatByClient)self.__kynActiveChatByClient=new Map();const id=event.source&&event.source.id;if(id){if(d.chatId)self.__kynActiveChatByClient.set(id,String(d.chatId));else self.__kynActiveChatByClient.delete(id);}}
  if(d.type==='REGISTER_BACKGROUND_SYNC'&&self.registration.sync)event.waitUntil(self.registration.sync.register(d.tag||'offline-message-queue').catch(()=>{}));
  if(d.type==='RUN_CLEANUP')event.waitUntil(cleanupOldEntries());
});
const MEDIA_RE=/\.(png|jpe?g|gif|webp|avif|bmp|mp4|webm|mov|m4v|mp3|ogg|oga|m4a|wav|aac)(\?|$)/i;
function keepForShell(pathname){return /^\/(icons|assets|fonts)\//i.test(pathname)||/^\/(favicon|necpa-|necpra-)/i.test(pathname);}
async function clearMediaOnly(){try{const c=await caches.open(CACHE_NAME),keys=await c.keys();await Promise.all(keys.map(k=>{try{const u=new URL(k.url);if(MEDIA_RE.test(u.pathname)&&!keepForShell(u.pathname))return c.delete(k);}catch(_){}return null;}));}catch(_){}}
async function notifyCleared(event){try{if(event.ports&&event.ports[0])event.ports[0].postMessage({type:'CACHE_CLEARED'});}catch(_){}try{const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});cs.forEach(c=>c.postMessage({type:'CACHE_CLEARED'}));}catch(_){}}
async function cleanupOldEntries(){try{const c=await caches.open(CACHE_NAME),keys=await c.keys(),cut=Date.now()-CACHE_MAX_AGE;for(const k of keys){let p='';try{p=new URL(k.url).pathname;}catch(_){}if(!MEDIA_RE.test(p)||keepForShell(p))continue;const r=await c.match(k);const d=r&&r.headers.get('date');if(d&&new Date(d).getTime()<cut)await c.delete(k);}}catch(_) {}}
self.addEventListener('sync',event=>{
  if(event.tag==='offline-message-queue')event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{const c=cs.find(x=>x.focused)||cs[0];if(c)c.postMessage({type:'FLUSH_OFFLINE_QUEUE',source:'background-sync'});}));
  if(event.tag==='offline-status-sync')event.waitUntil(self.clients.matchAll({type:'window'}).then(cs=>cs.forEach(c=>c.postMessage({type:'SYNC_STATUS_UPDATES',source:'background-sync'}))));
});
function encryptedBody(s){if(typeof s!=='string')return false;const t=s.trim();if(!t||t[0]!=='{')return false;try{const o=JSON.parse(t);return !!o&&typeof o==='object'&&(['v','kid','ct','iv','eph','sid','n'].some(k=>Object.prototype.hasOwnProperty.call(o,k)));}catch(_){/* FIX: server truncates previews to 100 chars, so an envelope is often cut-off JSON that never parses -- match its shape instead */return /^\{\s*"(v|kid|ct|iv|eph|sid|n)"\s*:/.test(t);}}
self.addEventListener('push',event=>{
  if(!event.data)return;let data={};try{data=event.data.json();}catch(_){try{data={title:'Necpra',body:event.data.text()};}catch(__){return;}}
  const raw=String(data.body||data.message||'');const safe=encryptedBody(raw)?'You have a new message':(raw||'You have a new notification');const title=data.title||'Necpra';
  const chatId=String(data.chatId||(data.data&&data.data.chatId)||'');const tag=chatId?'chat-'+chatId:(data.tag||'necpa-notification');
  const options={body:data.senderName?data.senderName+': '+safe:safe,icon:data.icon||'/icons/necpra-192.png',badge:data.badge||'/icons/necpra-192.png',tag,renotify:true,data:Object.assign({url:data.url||'/chat.html',chatId},data.data||{}),silent:data.silent===true,requireInteraction:data.requireInteraction||false,vibrate:Array.isArray(data.vibrate)?data.vibrate:(data.vibrate===false?[]:[200,100,200]),actions:chatId?[{action:'reply',title:'Reply',type:'text',placeholder:'Type a message…'},{action:'mark_read',title:'Mark as read'}]:[]};
  event.waitUntil((async()=>{if(data.type==='message'||data.type==='new_message'){try{const chat=chatId,map=self.__kynActiveChatByClient,cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});if(chat&&cs.some(c=>c.focused&&map&&map.get(c.id)===chat))return;}catch(_){} }
    /* Group by conversation like other messaging apps: keep the recent lines and show how many are waiting. */
    let shown=title;try{const old=(await self.registration.getNotifications({tag:options.tag}))[0];const prev=(old&&old.data&&old.data.lines)||[];const lines=prev.concat(options.body).slice(-5);options.data.lines=lines;options.data.count=((old&&old.data&&old.data.count)||0)+1;if(options.data.count>1){options.body=lines.join('\n');shown=title+' ('+options.data.count+' new)';}}catch(_){}
    return self.registration.showNotification(shown,options);})());
});

/* Deliver a notification quick-reply to an open app window (which owns the E2E keys). Resolves true once a window confirms it sent it. */
self.__kynReplyAcks=self.__kynReplyAcks||new Map();
async function kynDeliverNotificationReply(nd,text){
  const origin=self.location.origin;
  const findApp=async()=>{const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});return cs.find(c=>c.url.indexOf(origin)===0&&/chat\.html|\/$/.test(c.url.split('?')[0]))||cs.find(c=>c.url.indexOf(origin)===0)||null;};
  const rid='r'+Date.now()+Math.random().toString(36).slice(2,8);
  if(!(await findApp())&&self.clients.openWindow){try{await self.clients.openWindow(nd.url||'/chat.html');}catch(_){}}
  for(let i=0;i<30;i++){
    const app=await findApp();
    if(app){
      const acked=new Promise(res=>{self.__kynReplyAcks.set(rid,res);setTimeout(()=>res(null),1000);});
      try{app.postMessage({type:'KYN_NOTIFICATION_REPLY',rid,chatId:nd.chatId||'',groupId:nd.groupId||'',text});}catch(_){}
      const ok=await acked;
      if(ok===true){self.__kynReplyAcks.delete(rid);return true;}
      if(ok===false){self.__kynReplyAcks.delete(rid);return false;}
    }
    await new Promise(r=>setTimeout(r,1000));
  }
  self.__kynReplyAcks.delete(rid);return false;
}
self.addEventListener('notificationclick',event=>{event.notification.close();const nd=event.notification.data||{};const url=nd.url||'/chat.html';
  event.waitUntil((async()=>{if(event.action==='reply'){const text=String(event.reply||'').trim();if(text){/* FIX (E2E-BYPASS-QUICK-REPLY): this used to POST the typed reply to /api/messages as PLAINTEXT. A service worker has no access to the E2E identity/ratchet keys, so it can never encrypt. Hand the text to an open app window instead, which sends it through the one canonical encrypted path (MessageModule.sendMessage). If the app is closed, open it and deliver once it is up. If it cannot be delivered, say so - never fall back to plaintext. */const sent=await kynDeliverNotificationReply(nd,text);if(sent)return;try{await self.registration.showNotification('Reply not sent',{body:'Open the app to send your reply securely.',tag:'kyn-reply-failed',icon:'/icons/necpra-192.png',data:{url:nd.url||'/chat.html',chatId:nd.chatId||''}});}catch(_){}return;}}
    if(event.action==='mark_read'&&nd.chatId){await fetch('/api/messages/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chatId:nd.chatId})}).catch(()=>{});return;}
    const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});const origin=self.location.origin;const app=cs.find(c=>c.url.indexOf(origin)===0&&/chat\.html|\/$/.test(c.url.split('?')[0]))||cs.find(c=>c.url.indexOf(origin)===0);if(app){try{await app.focus()}catch(_){}try{app.postMessage({type:'KYN_NOTIFICATION_CLICK',data:nd,url})}catch(_){}return;}return self.clients.openWindow?self.clients.openWindow(url):null;})());});