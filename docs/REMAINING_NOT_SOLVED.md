# Remaining – not solved by code changes
## You must do
1. GitHub secrets: `NECPA_KEYSTORE_BASE64`, `NECPA_STORE_PASSWORD`, `NECPA_KEY_ALIAS`, `NECPA_KEY_PASSWORD`; back up the keystore outside GitHub; choose Play App Signing at first upload.
2. Run CI once and fix any compile error. NOTHING in this package was compiled (no Android SDK was available). Files touched in Java: `NecpraChatActivity`, `NecpraFriendsActivity`, `NecpraAuthActivity`, `NecpraNativePlugin`; `NecpraToolsActivity` deleted.
3. Real-device tests (see `RELEASE_CHECKLIST.md`): sign-up/login, push, messaging offline/reconnect, wallet top-up/withdraw, delete account, Report/Block everywhere.
4. Play Console: developer account verification, listing, screenshots (retake Chat/Friends with a test account; demo customer in Duka), Data safety, content rating, 18+ target audience, app access with a reviewer account, Financial features declaration, closed-testing requirement for your account type.
5. Chama/Circles loans with interest: decide how to answer Google's lending questions with legal advice; state in Terms that Necpra does not lend money (only if true).
6. Confirm Fundraiser is covered by the wallet declaration (not found as a separate module).
7. Restrict the Firebase API key (`google-services.json` is committed).

## Not audited / not done
- **Savings, Pay for Someone, Receive, Multi-send, Nearby** (seen in screenshots): code not read.
- **moodchat backend** only read where the app calls it: account deletion really removing data, report review process, retention vs policy, rate limits on payments not verified.
- R8 minification stays OFF (`-PNECPA_MINIFY=true` to try); needs a tested build.
- Marketing-email and notification preference toggles were left as they are; confirm the app really sends marketing mail, or remove that toggle.
- Leftover web files `marketplace-*.js` and `/marketplace/wallet/*` URLs are still in the repo (wallet top-up uses that backend path, so it must stay). Unused web marketplace scripts can be removed after testing.
- Native 3D/game and voice features were not tested for crashes.
