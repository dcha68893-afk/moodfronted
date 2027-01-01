package com.necpa;

import android.content.Context;
import android.content.SharedPreferences;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;

/** Daily login reward, achievements, statistics, leaderboards and how-to-play for the native arcade. */
final class NecpraPlayerHub {

    private static final int[] LOGIN_REWARDS = {20, 30, 40, 50, 60, 80, 150};
    private static final String[] IDS = {"water", "block", "trivia", "crossword", "chess"};
    private static final String[] NAMES = {"Water Sort", "Block Puzzle", "Trivia Master", "Word Connect", "Chess"};
    private static final int XP_STEP = 5000;   // the server rejects bigger jumps per save

    private final NecpraGameActivity host;
    private final NecpraGameStore store;
    private final SharedPreferences prefs;
    private TextView loginButton;
    private TextView achievementsButton;
    private long lastSync;

    NecpraPlayerHub(NecpraGameActivity host, NecpraGameStore store) {
        this.host = host;
        this.store = store;
        this.prefs = host.getSharedPreferences("necpra_hub", Context.MODE_PRIVATE);
    }

    // ------------------------------------------------------------------ hub card

    void addCard(LinearLayout list) {
        LinearLayout card = host.column();
        card.setBackground(host.round(host.cCard, 22));
        card.setPadding(host.dp(16), host.dp(14), host.dp(16), host.dp(16));
        card.addView(host.text("Your arcade", 17, host.cText, true));
        card.addView(host.space(10));
        loginButton = host.button("", NecpraGameActivity.GOLD, new Runnable() {
            @Override public void run() { claimLogin(); }
        });
        card.addView(loginButton);
        card.addView(host.space(8));
        card.addView(host.button("Leaderboard", NecpraGameActivity.PRIMARY, new Runnable() {
            @Override public void run() { showLeaderboard(true); }
        }));
        card.addView(host.space(8));
        achievementsButton = host.button("Achievements", NecpraGameActivity.SECONDARY, new Runnable() {
            @Override public void run() { showAchievements(); }
        });
        card.addView(achievementsButton);
        card.addView(host.space(8));
        card.addView(host.button("My statistics", NecpraGameActivity.SECONDARY, new Runnable() {
            @Override public void run() { showStats(); }
        }));
        card.addView(host.space(8));
        card.addView(host.button("How to play", NecpraGameActivity.SECONDARY, new Runnable() {
            @Override public void run() { showHelp(); }
        }));
        card.addView(host.space(8));
        card.addView(host.button("Theme: " + THEMES[theme(host)], NecpraGameActivity.SECONDARY, new Runnable() {
            @Override public void run() { nextTheme(); }
        }));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = host.dp(12);
        list.addView(card, lp);
        refresh();
    }

    /** Call from onResume: updates the buttons, pays new achievements and publishes the score. */
    void refresh() {
        if (loginButton == null) return;
        loginButton.setText(loginClaimed()
                ? "Daily reward collected (day " + loginRun() + ")"
                : (holiday() != null ? holiday() + ": triple reward  +" : weekend() ? "Weekend event: double reward  +" : "Collect daily reward  +") + nextReward() + " 🪙");
        int paid = 0, unlocked = 0;
        String[][] all = achievements();
        for (String[] a : all) {
            if (Integer.parseInt(a[2]) < Integer.parseInt(a[3])) continue;
            unlocked++;
            if (!prefs.getBoolean("ach." + a[0], false)) {
                prefs.edit().putBoolean("ach." + a[0], true).apply();
                paid += Integer.parseInt(a[4]);
            }
        }
        achievementsButton.setText("Achievements  " + unlocked + "/" + all.length);
        if (paid > 0) host.earn(paid, "Achievement unlocked");
        long now = System.currentTimeMillis();
        if (now - lastSync > 30000L) {
            lastSync = now;
            host.io.execute(new Runnable() {
                @Override public void run() {
                    try { sync(); } catch (Exception ignored) { lastSync = 0; }
                }
            });
        }
    }

    // ------------------------------------------------------------------ daily login reward

    private boolean loginClaimed() { return NecpraGameStore.today().equals(prefs.getString("login", "")); }

    private int loginRun() {
        String last = prefs.getString("login", "");
        boolean alive = NecpraGameStore.today().equals(last) || NecpraGameStore.yesterday().equals(last);
        return alive ? prefs.getInt("run", 0) : 0;
    }

    private int nextReward() { return LOGIN_REWARDS[loginRun() % LOGIN_REWARDS.length] * multiplier(); }

    /** Holiday name for today (Kenyan calendar dates plus Christmas and New Year), or null. */
    private static String holiday() {
        java.util.Calendar c = java.util.Calendar.getInstance();
        int day = (c.get(java.util.Calendar.MONTH) + 1) * 100 + c.get(java.util.Calendar.DAY_OF_MONTH);
        switch (day) {
            case 101: return "New Year";
            case 501: return "Labour Day";
            case 601: return "Madaraka Day";
            case 1020: return "Mashujaa Day";
            case 1212: return "Jamhuri Day";
            case 1225: return "Christmas";
            default: return null;
        }
    }

    private static int multiplier() { return holiday() != null ? 3 : weekend() ? 2 : 1; }

    private static boolean weekend() {
        int d = java.util.Calendar.getInstance().get(java.util.Calendar.DAY_OF_WEEK);
        return d == java.util.Calendar.SATURDAY || d == java.util.Calendar.SUNDAY;
    }

    private void claimLogin() {
        if (loginClaimed()) {
            host.toast("Come back tomorrow for the next reward");
            return;
        }
        int reward = nextReward();
        int run = loginRun() + 1;
        prefs.edit().putString("login", NecpraGameStore.today()).putInt("run", run).apply();
        host.earn(reward, "Day " + run + " reward");
        refresh();
    }

    // ------------------------------------------------------------------ achievements and stats

    private int levelsCleared() {
        int n = 0;
        for (int i = 0; i < 4; i++) n += store.level(IDS[i]) - 1;
        return n;
    }

    private int games() { return store.snapshot().optInt("games"); }

    /** {id, title, progress, goal, coin reward} */
    private String[][] achievements() {
        int g = games(), lv = levelsCleared(), s = store.streak(), pz = store.solvedPuzzles().size();
        return new String[][]{
                a("first", "Play your first game", g, 1, 20),
                a("g25", "Play 25 games", g, 25, 60),
                a("g200", "Play 200 games", g, 200, 250),
                a("lv10", "Clear 10 levels", lv, 10, 50),
                a("lv50", "Clear 50 levels", lv, 50, 150),
                a("lv200", "Clear 200 levels", lv, 200, 500),
                a("water20", "Water Sort: clear 20 levels", store.level("water") - 1, 20, 100),
                a("block10", "Block Puzzle: clear 10 levels", store.level("block") - 1, 10, 100),
                a("trivia10", "Trivia: clear 10 levels", store.level("trivia") - 1, 10, 100),
                a("word25", "Word Connect: clear 25 levels", store.level("crossword") - 1, 25, 100),
                a("mate5", "Chess: solve 5 puzzles", pz, 5, 80),
                a("streak7", "Keep a 7-day daily challenge streak", s, 7, 200)
        };
    }

    private static String[] a(String id, String title, int have, int goal, int coins) {
        return new String[]{id, title, String.valueOf(have), String.valueOf(goal), String.valueOf(coins)};
    }

    private void showAchievements() {
        LinearLayout c = host.column();
        c.addView(host.text("Achievements", 21, host.cText, true));
        for (String[] a : achievements()) {
            boolean done = prefs.getBoolean("ach." + a[0], false);
            int have = Math.min(Integer.parseInt(a[2]), Integer.parseInt(a[3]));
            c.addView(line((done ? "✅ " : "🔒 ") + a[1],
                    done ? "Unlocked, +" + a[4] + " 🪙" : have + " of " + a[3] + ", reward " + a[4] + " 🪙"));
        }
        close(c);
    }

    private void showStats() {
        LinearLayout c = host.column();
        c.addView(host.text("My statistics", 21, host.cText, true));
        c.addView(line("Games played", String.valueOf(games())));
        c.addView(line("Levels cleared", String.valueOf(levelsCleared())));
        c.addView(line("Daily challenge streak", store.streak() + " days"));
        c.addView(line("Chess rating", String.valueOf(prefs.getInt("elo", 1000))));
        c.addView(line("Chess puzzles solved", store.solvedPuzzles().size() + " of " + NecpraChessPuzzles.count()));
        for (int i = 0; i < 4; i++) {
            c.addView(line(NAMES[i], "Level " + store.level(IDS[i]) + ", best score " + number(store.bestScore(IDS[i]))));
        }
        close(c);
    }

    private void showHelp() {
        LinearLayout c = host.column();
        c.addView(host.text("How to play", 21, host.cText, true));
        for (int i = 0; i < IDS.length; i++) c.addView(line(NAMES[i], rules(IDS[i])));
        close(c);
    }

    private static String rules(String game) {
        if ("water".equals(game)) return "Tap a tube, then another, to pour. Only matching colours stack. Finish when every tube holds one colour.";
        if ("block".equals(game)) return "Drag pieces onto the board. Fill a whole row or column to clear it. The game ends when no piece fits.";
        if ("trivia".equals(game)) return "Pick the right answer before time runs out. Answer in a row to build a streak.";
        if ("crossword".equals(game)) return "Swipe across letters to make words and fill the board. Extra words earn bonuses.";
        return "Tap a piece, then a highlighted square. Checkmate the king to win.";
    }

    /** Shows a game's rules the first time it is opened. */
    static void firstRunHelp(NecpraGameActivity host) {
        String game = host instanceof NecpraWaterActivity ? "water"
                : host instanceof NecpraBlockActivity ? "block"
                : host instanceof NecpraTriviaActivity ? "trivia"
                : host instanceof NecpraWordActivity ? "crossword"
                : host instanceof NecpraChessActivity ? "chess" : null;
        if (game == null || host.modalOpen()) return;
        SharedPreferences p = host.getSharedPreferences("necpra_hub", Context.MODE_PRIVATE);
        if (p.getBoolean("help." + game, false)) return;
        p.edit().putBoolean("help." + game, true).apply();
        host.message("How to play", rules(game), "Start playing");
    }

    // ------------------------------------------------------------------ chess rating

    /** Elo against the computer. result: 1 win, 0.5 draw, 0 loss. Returns the new rating. */
    static int rateChess(Context ctx, String difficulty, double result) {
        SharedPreferences p = ctx.getSharedPreferences("necpra_hub", Context.MODE_PRIVATE);
        int mine = p.getInt("elo", 1000);
        int other = "easy".equals(difficulty) ? 800 : "hard".equals(difficulty) ? 1600 : 1200;
        double expected = 1.0 / (1.0 + Math.pow(10, (other - mine) / 400.0));
        int next = Math.max(100, mine + (int) Math.round(32 * (result - expected)));
        p.edit().putInt("elo", next).apply();
        return next;
    }

    // ------------------------------------------------------------------ themes

    private static final String[] THEMES = {"Classic", "Forest", "Sunset"};
    // primary, light background, dark background, dark card
    private static final String[][] PALETTES = {
            null,
            {"#15803D", "#F1F8F2", "#07150D", "#10261A"},
            {"#C2410C", "#FFF6F0", "#1A0E0A", "#2B1912"}
    };

    private static int theme(Context ctx) {
        int t = ctx.getSharedPreferences("necpra_hub", Context.MODE_PRIVATE).getInt("theme", 0);
        return t >= 0 && t < THEMES.length ? t : 0;
    }

    /** Recolours a game screen before it is built. Classic keeps the built-in palette. */
    static void applyTheme(NecpraGameActivity host) {
        String[] p = PALETTES[theme(host)];
        if (p == null) return;
        host.cPrimary = android.graphics.Color.parseColor(p[0]);
        host.cBg = android.graphics.Color.parseColor(p[host.night ? 2 : 1]);
        if (host.night) host.cCard = android.graphics.Color.parseColor(p[3]);
    }

    private void nextTheme() {
        prefs.edit().putInt("theme", (theme(host) + 1) % THEMES.length).apply();
        host.recreate();
    }

    // ------------------------------------------------------------------ leaderboard

    private long localXp() {
        return levelsCleared() * 100L + games() * 10L + store.solvedPuzzles().size() * 25L;
    }

    /** Publishes this player's XP and best scores. Never lowers what the server already has. Runs off the UI thread. */
    private void sync() throws Exception {
        JSONObject got = NecpraGameApi.call(host, "GET", "/progress", null).optJSONObject("progress");
        String me = String.valueOf(NecpraGameApi.currentUserId(host));
        String owner = prefs.getString("owner", "");
        if (!owner.isEmpty() && !owner.equals(me)) return;   // never copy one account's progress into another
        if (owner.isEmpty()) prefs.edit().putString("owner", me).apply();

        // Progress saved from another phone: levels and rating only ever move forward here.
        JSONObject cloud = got == null ? null : got.optJSONObject("achievements");
        if (cloud == null) cloud = new JSONObject();
        JSONObject levels = cloud.optJSONObject("levels");
        if (levels != null) {
            for (String id : IDS) store.adoptLevel(id, levels.optInt(id, 1));
        }
        if (!prefs.contains("elo") && cloud.has("elo")) prefs.edit().putInt("elo", cloud.optInt("elo", 1000)).apply();
        cloud.put("levels", store.levelsJson());
        cloud.put("elo", prefs.getInt("elo", 1000));

        long srv = got == null ? 0 : got.optLong("xp", 0);
        long xp = Math.max(srv, Math.min(localXp(), srv + XP_STEP));
        JSONObject best = got == null ? null : got.optJSONObject("bestScores");
        if (best == null) best = new JSONObject();
        for (String id : IDS) best.put(id, Math.max(best.optInt(id), store.bestScore(id)));
        JSONObject body = new JSONObject();
        body.put("xp", xp);
        body.put("level", 1 + xp / 500);
        body.put("streak", store.streak());
        body.put("totalGames", Math.max(games(), got == null ? 0 : got.optInt("totalGames")));
        body.put("totalLevels", Math.max(levelsCleared(), got == null ? 0 : got.optInt("totalLevels")));
        body.put("bestScores", best);
        body.put("achievements", cloud);
        NecpraGameApi.call(host, "POST", "/progress", body);
    }

    private void showLeaderboard(final boolean friends) {
        LinearLayout c = host.column();
        c.addView(host.text(friends ? "Friends leaderboard" : "Top players", 21, host.cText, true));
        final LinearLayout rows = host.column();
        final TextView status = host.text("Loading…", 13.5f, host.cSub, false);
        rows.addView(status);
        c.addView(rows);
        c.addView(host.space(14));
        final NecpraGameActivity.Modal m = host.modal(c, true);
        c.addView(host.button(friends ? "Show everyone" : "Show friends", NecpraGameActivity.PRIMARY, new Runnable() {
            @Override public void run() {
                m.dismiss();
                showLeaderboard(!friends);
            }
        }));
        c.addView(host.space(8));
        c.addView(host.button("Close", NecpraGameActivity.SECONDARY, new Runnable() {
            @Override public void run() { m.dismiss(); }
        }));
        host.io.execute(new Runnable() {
            @Override public void run() {
                JSONArray found = null;
                String error = null;
                try {
                    try { sync(); } catch (Exception ignored) { }   // a failed upload must not hide the table
                    found = NecpraGameApi.call(host, "GET",
                            friends ? "/leaderboard/friends" : "/leaderboard?limit=25", null).optJSONArray("entries");
                } catch (Exception e) {
                    error = host.errorText(e);
                }
                final JSONArray entries = found;
                final String failed = error;
                host.ui(new Runnable() {
                    @Override public void run() {
                        if (failed != null) {
                            status.setText("Couldn't load the leaderboard. " + failed);
                            return;
                        }
                        if (entries == null || entries.length() == 0) {
                            status.setText("No scores yet. Finish a level to get on the board.");
                            return;
                        }
                        rows.removeView(status);
                        for (int i = 0; i < entries.length(); i++) {
                            JSONObject e = entries.optJSONObject(i);
                            if (e == null) continue;
                            String name = e.optString("name", "Player") + (e.optBoolean("isMe") ? " (you)" : "");
                            rows.addView(line("#" + e.optInt("rank") + "  " + name,
                                    number(e.optLong("xp")) + " XP, level " + e.optInt("level", 1)));
                        }
                    }
                });
            }
        });
    }

    // ------------------------------------------------------------------ small views

    private static String number(long n) { return String.format(Locale.US, "%,d", n); }

    private LinearLayout line(String title, String detail) {
        LinearLayout l = host.column();
        l.setPadding(0, host.dp(12), 0, 0);
        l.addView(host.text(title, 15, host.cText, true));
        l.addView(host.text(detail, 13, host.cSub, false));
        return l;
    }

    private void close(LinearLayout c) {
        c.addView(host.space(16));
        final NecpraGameActivity.Modal m = host.modal(c, true);
        c.addView(host.button("Close", NecpraGameActivity.PRIMARY, new Runnable() {
            @Override public void run() { m.dismiss(); }
        }));
    }
}
