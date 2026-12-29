package com.necpa;

import ke.co.necpra.BuildConfig;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;

import androidx.core.app.RemoteInput;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;

import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;

public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {
    private static final String BACKGROUND_WORK_NAME = "necpra-native-maintenance";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        try {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        } catch (Exception ignored) {}

        registerPlugin(NecpraNativePlugin.class);
        registerPlugin(BingwaWorkerPlugin.class);
        registerPlugin(NecpraNotifyPlugin.class);
        registerPlugin(NecpraNavigationGuard.class);   // own-site links stay inside the app (no Custom Tab)
        super.onCreate(savedInstanceState);

        // Hardware / gesture back. Capacitor core has no back handling of its own (that lives in @capacitor/app, which
        // this project does not include), so back closed the app from any web screen. Step back through WebView history
        // (which fires popstate in the page); at the first screen, send the app to the background.
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                android.webkit.WebView web = getBridge() == null ? null : getBridge().getWebView();
                if (web != null && web.canGoBack()) web.goBack();
                else moveTaskToBack(true);
            }
        });

        // Channels must exist before the first push can be shown while the UI never ran.
        try { NecpraNotifier.ensureChannels(getApplicationContext()); } catch (Throwable ignored) {}

        scheduleNativeBackgroundMaintenance();
        // Only on a real cold start: on a config-change recreate the same
        // intent is re-delivered and would replay the link.
        if (savedInstanceState == null) {
            if (!handleNotificationAction(getIntent(), true)) dispatchDeepLink(getIntent(), true);
        }

        try {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        } catch (Exception ignored) {}
        try {
            getBridge().getWebView().getSettings().setTextZoom(100);
            if (!BuildConfig.DIRECT_BUILD) {
                // Tells the web pages this is the Play build (game-v3.html hides M-Pesa coin sales).
                android.webkit.WebSettings ws = getBridge().getWebView().getSettings();
                ws.setUserAgentString(ws.getUserAgentString() + " NecpraPlay");
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (!handleNotificationAction(intent, false)) dispatchDeepLink(intent, false);
    }

    @Override
    public void onStart() {
        super.onStart();
        NecpraNotifier.appForeground = true;
        NecpraNotifier.requestPostNotificationsIfNeeded(this);
        // Make sure the server knows this device's FCM token even if the web layer has not registered it.
        NecpraPushRegistrar.sync(getApplicationContext(), false);
    }

    /**
     * One-time prompt: many Android phones (Tecno, Infinix, itel, Xiaomi, Samsung, Oppo) freeze a swiped-away app and
     * block its pushes. Opens the system battery settings so the user can set Necpra to "Unrestricted".
     * Shown once ever, and only after notifications are allowed.
     */
    private void maybeShowBatteryDialog() {
        try {
            if (isFinishing()) return;
            if (!androidx.core.app.NotificationManagerCompat.from(this).areNotificationsEnabled()) return;
            final android.content.SharedPreferences sp = getSharedPreferences("necpra_battery_prompt", Context.MODE_PRIVATE);
            if (sp.getBoolean("shown", false)) return;
            try {
                android.os.PowerManager pm = (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null && android.os.Build.VERSION.SDK_INT >= 23 && pm.isIgnoringBatteryOptimizations(getPackageName())) {
                    sp.edit().putBoolean("shown", true).apply();
                    return;
                }
            } catch (Throwable ignored) {}
            sp.edit().putBoolean("shown", true).apply();   // mark first so a re-created activity never shows it twice
            new androidx.appcompat.app.AlertDialog.Builder(this)
                    .setTitle("Get messages when the app is closed")
                    .setMessage("Your phone may pause Necpra in the background and block notifications. "
                            + "Open battery settings and set Necpra to \"Unrestricted\" so you never miss a message.")
                    .setPositiveButton("Open settings", (d, w) -> openBatterySettings())
                    .setNegativeButton("Not now", null)
                    .show();
        } catch (Throwable t) {
            Log.w("NecpraBattery", "Could not show battery dialog", t);
        }
    }

    private void openBatterySettings() {
        try {
            startActivity(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            return;
        } catch (Throwable ignored) {}
        try {
            Intent i = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Throwable t) {
            Log.w("NecpraBattery", "Could not open battery settings", t);
        }
    }

    @Override
    public void onStop() {
        NecpraNotifier.appForeground = false;
        super.onStop();
    }

    private void scheduleNativeBackgroundMaintenance() {
        try {
            Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
            PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
                    NecpraBackgroundWorker.class, 15, TimeUnit.MINUTES).setConstraints(constraints).build();

            WorkManager.getInstance(getApplicationContext()).enqueueUniquePeriodicWork(
                    BACKGROUND_WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    request
            );
        } catch (Throwable t) {
            Log.w("NecpraBackground", "Could not schedule native maintenance", t);
        }
    }

    /**
     * Reply typed into a message notification (legacy path, only used when native does not own DMs).
     * The text is queued for the web layer, which sends it through its own encrypted pipeline, and the
     * chat is opened so the user sees it go out. When native owns DMs the reply is sent natively instead. Returns true if this intent was a notification reply.
     */
    private boolean handleNotificationAction(Intent intent, boolean coldStart) {
        if (intent == null || !NecpraNotifier.ACTION_REPLY.equals(intent.getAction())) return false;

        String kind = intent.getStringExtra(NecpraNotifier.EXTRA_KIND);
        String id = intent.getStringExtra(NecpraNotifier.EXTRA_ID);
        Bundle results = RemoteInput.getResultsFromIntent(intent);
        CharSequence text = results == null ? null : results.getCharSequence(NecpraNotifier.KEY_REPLY_TEXT);

        // Consume so a re-delivered intent can never send the same reply twice.
        intent.setAction(null);
        intent.removeExtra(NecpraNotifier.EXTRA_KIND);
        intent.removeExtra(NecpraNotifier.EXTRA_ID);

        if (kind == null || id == null) return true;
        String clean = text == null ? "" : text.toString().trim();

        // Native owns direct messages: send natively and open the native chat. Never queue for the WebView.
        if ("c".equals(kind) && NecpraDmOwner.isOwner(getApplicationContext())) {
            final Context appCtx = getApplicationContext();
            final String fid = id, ftext = clean;
            new Thread(() -> {
                try {
                    NecpraMessageRepository repo = NecpraMessageRepository.get(appCtx);
                    long chatId = repo.chatIdForNotification(fid);
                    if (chatId > 0) {
                        if (!ftext.isEmpty()) repo.sendNow(chatId, ftext);
                        runOnUiThread(() -> startActivity(NecpraChatActivity.intent(MainActivity.this, chatId, 0, "Chat", null)));
                    }
                } catch (Throwable t) { Log.w("NecpraNotifAction", "native reply failed", t); }
            }, "necpra-main-reply").start();
            NecpraNotifier.cancelConversation(appCtx, NecpraNotifier.key(kind, id));
            return true;
        }

        if (!clean.isEmpty()) NecpraNotifyPlugin.queueReply(kind, id, clean);

        // Clear the notification (it also stops the "sending" spinner on the inline reply box).
        NecpraNotifier.cancelConversation(getApplicationContext(), NecpraNotifier.key(kind, id));

        String link = "necpra://" + ("g".equals(kind) ? "group/" : "chat/") + Uri.encode(id);
        forwardLink(link, coldStart);

        if (!clean.isEmpty() && !coldStart && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('necpra:native-notification-reply'));", null));
        }
        return true;
    }

    private void dispatchDeepLink(Intent intent, boolean coldStart) {
        if (intent == null) return;
        Uri uri = intent.getData();
        if (uri == null) return;

        String raw = uri.toString();
        // https only (plain http was accepted here but is not declared in the manifest).
        boolean allowed = "necpra".equalsIgnoreCase(uri.getScheme()) ||
                ("https".equalsIgnoreCase(uri.getScheme()) &&
                        ("necpra.co.ke".equalsIgnoreCase(uri.getHost()) || "www.necpra.co.ke".equalsIgnoreCase(uri.getHost())));
        if (!allowed) return;

        // Consume it so re-delivery of this intent can't replay the link.
        intent.setData(null);

        forwardLink(raw, coldStart);
    }

    private void forwardLink(String raw, boolean coldStart) {
        if (coldStart) {
            // The WebView hasn't loaded yet, so there is nobody to receive an
            // event (the old fixed 800 ms delay raced the page load and often
            // lost the link). Park it; native-init.js pulls it once its
            // listener is registered.
            NecpraNativePlugin.pendingDeepLink = raw;
            return;
        }

        if (getBridge() == null || getBridge().getWebView() == null) {
            NecpraNativePlugin.pendingDeepLink = raw;
            return;
        }

        try {
            String payload = JSONObject.quote(raw);
            String javascript =
                    "window.dispatchEvent(new CustomEvent('necpra:native-deeplink'," +
                    "{detail:{url:" + payload + "}}));";
            getBridge().getWebView().post(() ->
                    getBridge().getWebView().evaluateJavascript(javascript, null));
        } catch (Throwable t) {
            Log.w("NecpraDeepLink", "Could not forward deep link", t);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        try {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        } catch (Exception ignored) {}
        try {
            if (android.os.Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
        } catch (Throwable ignored) {}
        // onResume (not onStart) so it runs again right after the notification-permission dialog closes.
        maybeShowBatteryDialog();
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN &&
                requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) {
            PluginHandle pluginHandle = getBridge().getPlugin("SocialLogin");

            if (pluginHandle == null) {
                Log.i("Google Activity Result", "SocialLogin login handle is null");
                return;
            }

            Plugin plugin = pluginHandle.getInstance();

            if (!(plugin instanceof SocialLoginPlugin)) {
                Log.i("Google Activity Result", "SocialLogin plugin instance is not SocialLoginPlugin");
                return;
            }

            ((SocialLoginPlugin) plugin).handleGoogleLoginIntent(requestCode, data);
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}
}
