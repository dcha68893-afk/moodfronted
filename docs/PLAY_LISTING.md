# Play Console – listing text and form answers (draft; check each line against the app before submitting)

**App name (max 30):** Necpra
**Short description (max 80):** Chat, games, wallet and a shop manager in one app.
**Category:** Communication  ·  **Tags:** messaging, social, finance tools (pick what the console offers)
**Contact:** support@necpra.co.ke (check the mailbox receives mail before submitting) + https://necpra.co.ke/contact/  ·  **Privacy policy:** https://necpra.co.ke/legal/privacy.html

## Full description (max 4000)
Necpra brings your everyday tools into one app for adults (18+).

CHAT AND PEOPLE
• Private messaging with delivered and read receipts. Direct messages are encrypted on your device before they are sent.
• Friends: search for people, send and accept requests, discover people and groups nearby.
• Groups with roles and invites.
• Status: share moments with friends or discover what others post.
• Report and block people at any time.

GAMES
• Block Puzzle, Trivia Master, Word Connect and live two-player Game Master Chess.
• Coins are earned by playing. Nothing can be bought with real money inside the game.

NECPRA WALLET
• Add money with M-Pesa, send money, withdraw, receive, buy airtime and data, and pay for someone.
• Savings and Money Circles for group contributions.
• Wallet features are for users 18 and over. Fees and limits are shown before you confirm.

DUKA SMART – RUN YOUR SHOP
• Products and stock, point of sale, sales history, expenses, suppliers, customer credit and debts.
• Keep working when the network is weak; records sync when you are back online.

VOICE ASSISTANT (optional)
• Control parts of the app by voice. The microphone is used only when you use voice features.

PRIVACY AND CONTROL
• Delete your account in Settings, or at https://necpra.co.ke/legal/account-deletion.html
• Backup & Restore, notification controls and account switching in Settings.

Necpra is not a bank. Mobile-money transactions are provided with our payment partners.
> Only keep a line in this text if the feature works in the release build. Remove "Savings", "nearby" or "pay for someone" if any is not live for all users.

## Graphics (in /store)
- `app-icon-512.png` (512×512)  ·  `feature-graphic-1024x500.png`
- `screenshots/01…05` (1080×1920, 9:16). Taken from your device screenshots with status/navigation bars removed.
- Not used on purpose: Chat, Friends and Groups screenshots show real people's names and photos. Retake those with test accounts if you want them in the listing.
- The visible usernames and customer name in `02` and `03` have been replaced with demo values.
- Add 7-inch and 10-inch tablet screenshots only if you want tablet featuring; not required.

## Form answers (suggested)
- **Target audience:** 18+ only. Not directed to children.
- **Ads:** No ads.
- **App access:** login required → give a test account (email + password) and tell reviewers which tabs to open (Chat, Games, Money, Duka). Use a test wallet balance of 0 and explain top-up needs a real M-Pesa phone, or provide a test path.
- **Content rating questionnaire:** user-to-user communication: yes (with reporting/blocking); user-generated content: yes; location sharing: only in "Nearby"; real-money gambling: no; digital purchases: none in the Android app.
- **Financial features declaration:** declare wallet/mobile-money transfers, bill and airtime payments, and group contribution tracking (Circles/Chama). Answer the loan questions carefully (see PLAY_STORE_READINESS.md) and with legal advice.
- **Data safety:** use `docs/DATA_SAFETY_DRAFT.md`; "data encrypted in transit" = yes; "users can request deletion" = yes (in-app + web URL).
- **Permissions justification:** camera (profile photo, barcode scanning), microphone (voice messages and optional voice assistant), foreground location (Nearby/discovery), notifications.

## Before you submit (checked against Play Console help, December 2026)
- **Account type:** apps offering financial products and services must be published from an **organisation** developer account. Necpra has a wallet and money transfer, so plan for an organisation account (registered business and D-U-N-S number). Help answer 10788890.
- **Testing:** personal accounts created after 13 November 2023 need 12 testers for 14 days before production. This rule is for personal accounts. Help answer 14151465.
- **Child safety standards** (required for Social apps, and safest for a Communication app with chat): URL `https://necpra.co.ke/legal/child-safety.html`. In Play Console, certify in-app reporting and name a person as the child safety contact. Make sure you actually follow what the page says. Help answer 14747720.
- **Financial features declaration:** every app must complete it. Tick mobile payments and digital wallets, and money transfer. Savings groups may also fall under "crowdfunding and chit funds"; confirm with a lawyer. Help answer 13849271.
- **Account deletion URL:** `https://necpra.co.ke/legal/account-deletion.html`. Help answer 13327111.
- **Target API:** 36 (already set).

## App access instructions for reviewers (fill in, then paste into Play Console)
1. Sign in with email `[test account email]` and password `[test password]`. No one-time code is needed.
2. Chat: open Chat and message the friend `[second test account]`.
3. Groups and Status: open the tabs from the home screen.
4. Duka Smart: open Duka; a demo shop with two products is already set up.
5. Money and Chama: confirm "I am 18 or older" when asked. The wallet balance is zero; topping up needs a Kenyan M-Pesa phone.
6. Delete account: Settings → Account → Delete Account (please use a throwaway account, not the one above).

Create these test accounts on the live service before submitting, keep them working, and turn two-step verification off for them.
