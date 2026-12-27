package com.necpa;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;

/** First-time guides for the native screens: one short dialog per screen, shown once per device. */
final class NecpraGuide {
    private static final String PREFS = "necpra_guides";

    private NecpraGuide() {}

    static void show(final Activity activity, final String key) {
        final SharedPreferences prefs = activity.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        if (prefs.getBoolean("off", false) || prefs.getBoolean(key, false)) return;
        final String[] guide = text(key);
        if (guide == null) return;
        // Posted so the screen is drawn first, and skipped if the screen closes or redirects at once.
        activity.getWindow().getDecorView().postDelayed(new Runnable() {
            @Override public void run() {
                if (activity.isFinishing() || activity.isDestroyed() || !activity.hasWindowFocus()) return;
                new AlertDialog.Builder(activity)
                        .setTitle(guide[0])
                        .setMessage(guide[1])
                        .setPositiveButton("Got it", null)
                        .setNegativeButton("Do not show guides", (d, w) -> prefs.edit().putBoolean("off", true).apply())
                        .show();
                prefs.edit().putBoolean(key, true).apply();
            }
        }, 700);
    }

    private static String[] text(String key) {
        switch (key) {
            case "chats":    return new String[]{"Chats", "• Tap a chat to open it.\n• You can also start a new chat from here."};
            case "chat":     return new String[]{"Your conversation", "• Type a message and tap send.\n• You can attach files.\n• Press and hold a message to see what you can do with it."};
            case "friends":  return new String[]{"Friends", "• Find people and send friend requests.\n• Accept or decline the requests you receive."};
            case "group":    return new String[]{"Groups", "• Open a group to chat with its members.\n• Group admins manage members."};
            case "status":   return new String[]{"Status", "• Share a photo, video or text update.\n• Tap a friend’s update to view it."};
            case "settings": return new String[]{"Settings", "• Change your profile and app choices here."};
            default:         return null;
        }
    }
}
