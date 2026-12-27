# Necpra – Google Play readiness (branch `fix/play-store-readiness-20261209`)

Base commit audited: `26a7e1cb10bd68b5e18270d17e01cf116a03542a` (moodfronted), `46e463868d0940e23b4c1bbf882b9475ea632a71` (moodchat).
Nothing here was compiled or run on a device: the audit environment had no Android SDK. Items marked **CODE** were changed in this branch; **YOU** need your action.

## Done in code (this branch)
| Area | Change |
|---|---|
| CODE – signed AAB | CI now builds `bundleRelease` next to the APK, verifies the signature and uploads `necpra-android.aab` as a private workflow artifact (30 days). APK release is unchanged. |
| CODE – versionCode | `build.gradle` reads `-PNECPA_VERSION_CODE`; CI sets `1000 + run number`, so every upload is higher than the last. Local fallback stays `4`. |
| CODE – R8/minify | Opt-in only (`-PNECPA_MINIFY=true`) with keep rules for Capacitor, Room, Socket.IO, FCM, WorkManager. Left OFF by default because it is untested. |
| CODE – UGC reporting | Native 1:1 chat menu had Block but no Report. Added "Report <name>" → `POST /api/privacy/report` (reasons the backend already accepts). Group members and Status already had Report. |
| CODE – first screen copy | `NecpraAuthActivity` landing screen advertised Accommodation and Marketplace; now lists Messaging, Friends, Groups, Duka Smart, Status (copy taken from the public Duka page). |
| CODE – policy consistency | In-app privacy/terms/deletion text (`js/legal-content.js`) still said "marketplace/accommodation"; the hosted pages (`legal/*.html`, the URLs you give Play) say "Duka Smart / wallet". Synced the in-app text to the hosted pages. |

## Verified present (static read, not run)
- In-app delete account: `settings-core.js` → `api.core.js deleteAccount` → backend `routes/settings.js` (needs typed "delete my account"; blocked while wallet has funds).
- Public deletion page: `legal/account-deletion.html` (use this URL in Play Console → Data safety → Account deletion).
- Block: native chat + backend `UserBlock`. Report: backend `UserReport` is persisted.
- Manifest: `allowBackup=false`, `cleartextTrafficPermitted=false`, internal activities `exported=false`, only `necpra://` deep link. Target/compile SDK 36, minSdk 24.
- Permissions requested: INTERNET, ACCESS_NETWORK_STATE, POST_NOTIFICATIONS, VIBRATE, CAMERA, RECORD_AUDIO, COARSE/FINE_LOCATION (foreground only). All are described in the privacy policy.

## Added after the first review
| CODE – cleanup | Deleted `NecpraToolsActivity` (native marketplace) and removed analytics/third-party toggles from the privacy page. |
| Area | Change |
|---|---|
| CODE – age rule | Set to **18+** everywhere: native sign-up checkbox and Google note, web sign-up checkbox (`index.html`), Terms, Privacy, in-app legal text. Terms effective date and Privacy date set to December 2026. |
| CODE – store assets | `/store`: 512 icon, 1024×500 feature graphic, 5 screenshots from your phone (cropped to Play's 2:1 limit). Listing text in `docs/PLAY_LISTING.md`. |
| NEW FEATURES SEEN IN SCREENSHOTS | **Savings**, **Pay for Someone**, **Receive**, **Multi-send**, **Nearby** friends, **Switch account**, **Backup & Restore** were not in the earlier audit. Savings and Pay for Someone move money: check them against the Financial features declaration; Nearby uses location. I have not read their code. |

## Needs YOU (cannot be fixed in code)
1. **Secrets in GitHub**: `NECPA_KEYSTORE_BASE64`, `NECPA_STORE_PASSWORD`, `NECPA_KEY_ALIAS`, `NECPA_KEY_PASSWORD`. Back the keystore up outside GitHub. Choose Play App Signing at first upload; this keystore becomes the *upload* key.
2. **Play Console**: developer account + identity verification, app listing, screenshots (phone, ideally 7"/10" tablet), 512×512 icon, 1024×500 feature graphic, short/full description, support email, privacy-policy URL (`https://necpra.co.ke/legal/privacy.html`).
3. **Forms**: Data safety (see `docs/DATA_SAFETY_DRAFT.md`), content rating questionnaire, target audience (18+ only, matching the terms), ads = none, app access (give reviewers a working test account + a funded/test wallet path), **Financial features declaration** for wallet / M-Pesa / Pay Later. If Pay Later is credit, read Google's personal-loan policy for Kenya before submitting; get legal advice. I am not a lawyer.
4. **Testing track requirements**: check Play Console for the current closed-testing rule for your account type (tester count/duration) and start it early.
5. ~~Analytics toggles~~ removed from the privacy page (no analytics code existed). Marketing-email toggle kept.
6. ~~Terms vs policy age rule~~ resolved: 18+ everywhere.
7. **Network pinning** (`network_security_config.xml`) is optional; needs real pin hashes.
8. `android/app/google-services.json` is committed (normal for Firebase client config, but restrict the API key in Google Cloud console). `.gitignore` lists it with a wrong path.
9. ~~Dead native marketplace screen~~ deleted (`NecpraToolsActivity` + manifest entry). The plugin methods remain as stubs that answer "not available", so older web code falls back to the web page.
10. **WebView wrapper risk**: `capacitor.config.json` loads `https://necpra.co.ke`. You have substantial native screens, which helps, but make sure reviewers see native functionality and the site is reliable at review time.

## Not done / untested
- No Gradle build, unit test, or device test was run. Run the CI and the checklist in `docs/RELEASE_CHECKLIST.md`.
- Offline/reconnect, payment reliability and multi-device tests need real devices.

## Module-by-module audit (static read; nothing was run)
| Module | Finding | Action |
|---|---|---|
| Messaging (native chat, web chat) | Block and report exist; native 1:1 chat lacked Report | **CODE**: added |
| Friends / profile preview | Block only, no Report | **CODE**: added Report button in the profile preview |
| Groups, Status | Report and block present (native + web) | none |
| Games / coins | Coin purchase by M-Pesa is disabled in the Android app (`COIN_PURCHASE_ENABLED=false`) and the server refuses it for `NecpraApp` user agent. Good for Play's billing policy. Coins are earned by playing; no cash-out, prizes or betting found | none. Keep it that way, and do not sell coins in the app without Play Billing |
| Wallet (top-up, withdraw, airtime, send/request money) | Real-world money via M-Pesa; policy says 18+ | **YOU**: Financial features declaration |
| Chama | Records contributions, **member loans with interest rates**, meetings, votes. Privacy policy did not mention it | **CODE**: privacy policy now lists Chama/group-money data (and date set to December 2026). **YOU**: declare it in the Financial features form, and read Google's personal-loan policy to decide how to answer. Terms should say Necpra does not itself lend money and groups run their own rules, if that is true. Have a lawyer review |
| Fundraiser | Not found as a separate module in the files I read | **YOU**: confirm it is covered by the wallet declaration |
| Duka Smart | Shop/POS, offline. Uses camera for barcode scanning and location | Covered by Data safety draft |
| Voice assistant | Uses microphone (permission requested at use) | Declare audio in Data safety; state in the listing that it is optional |
| Admin | Not user-facing for reviewers | none |

Permissions used in code: camera (profile photo, barcode), microphone (voice messages/assistant), location (discovery features, foreground only). None of READ_CONTACTS, READ_SMS, background location or all-files access is requested.
