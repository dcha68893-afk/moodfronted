# Data safety form – DRAFT derived from privacy policy + manifest
Verify every line against what the app really sends before submitting; Google treats mismatches as policy violations.

| Data type | Collected | Shared | Purpose | Optional? |
|---|---|---|---|---|
| Name, email, username, user IDs | Yes | No (processors only) | App functionality, account management | No |
| Phone number (M-Pesa) | Yes (wallet users) | With payment processor | Payments | Yes |
| Photos/videos, audio (profile, chat, Status, voice messages) | Yes | Cloudinary (service provider) | App functionality | Yes |
| Messages | Yes (E2E encrypted content; metadata not) | No | App functionality | No |
| Approx./precise location | Yes, foreground, discovery feature only | No | App functionality | Yes |
| Financial info: payment/transaction history | Yes | Payment processors | Payments, fraud prevention | Yes |
| Device or other IDs (FCM token), IP, session info | Yes | Firebase | Notifications, security | No |
| App activity (game scores, coins, Status interactions) | Yes | No | App functionality | No |
| Group money records (Chama contributions, loans, votes, meetings) | Yes | Visible to group members/officials per group settings | App functionality | Yes |
| Business records (Duka Smart products, sales, customers, debts) | Yes | No | App functionality | Yes |
| Crash logs/diagnostics | Confirm: none found in code | – | – | – |

- Encrypted in transit: Yes (HTTPS only). 
- Users can request deletion: Yes. In-app Settings → Account → Delete Account; web: `https://necpra.co.ke/legal/account-deletion.html`.
- Data sold: No. Ads: none.
- Open questions: GIPHY gets typed search words via your server; list any other SDK you add.
