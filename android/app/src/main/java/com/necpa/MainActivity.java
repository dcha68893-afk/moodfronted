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

    @Override
    protected void attachBaseContext(android.content.Context base) {
        super.attachBaseContext(NecpraConversationsActivity.fit(base));
    }

    private static final String BACKGROUND_WORK_NAME = "necpra-native-maintenance";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        try {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        } catch (Exception ignored) {}

        registerPlugin(NecpraNativePlugin.class);
        registerPlugin(BingwaWorkerPlugin.class);
        registerPlugin(NecpraNotifyPlugin.class);
        registerPlugin(NecpraReceiptPlugin.class);
        registerPlugin(NecpraNavigationGuard.class);   // own-site links stay inside the app (no Custom Tab)
        androidx.core.splashscreen.SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        showLaunchCover();
        // Web pages follow the same font cap as the Java screens.
        getBridge().getWebView().getSettings().setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100));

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
            android.webkit.WebSettings vs = getBridge().getWebView().getSettings();
            vs.setUserAgentString(vs.getUserAgentString() + " NecpraVC/" + BuildConfig.VERSION_CODE);
            if (!BuildConfig.DIRECT_BUILD) {
                // Tells the web pages this is the Play build (game-v3.html hides M-Pesa coin sales).
                android.webkit.WebSettings ws = getBridge().getWebView().getSettings();
                ws.setUserAgentString(ws.getUserAgentString() + " NecpraPlay");
            }
        } catch (Exception ignored) {}
    }

    /**
     * Keeps the large app icon on screen (same picture as the system splash) until the first real screen has
     * painted, so the user never sees an empty white WebView. Removed after 10 s at the latest.
     */
    private void showLaunchCover() {
        try {
            final android.webkit.WebView web = getBridge() == null ? null : getBridge().getWebView();
            if (web == null) return;
            boolean night = (getResources().getConfiguration().uiMode
                    & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
            // Colour shown between page loads, matching the phone's light / dark setting.
            web.setBackgroundColor(android.graphics.Color.parseColor(night ? "#0B1220" : "#FFFFFF"));

            final android.widget.FrameLayout cover = new android.widget.FrameLayout(this);
            cover.setBackgroundColor(androidx.core.content.ContextCompat.getColor(this, ke.co.necpra.R.color.ic_launcher_background));
            cover.setClickable(true);
            android.widget.ImageView icon = new android.widget.ImageView(this);
            icon.setImageResource(ke.co.necpra.R.drawable.necpra_splash_icon);
            int size = Math.round(288 * getResources().getDisplayMetrics().density);
            cover.addView(icon, new android.widget.FrameLayout.LayoutParams(size, size, android.view.Gravity.CENTER));
            addContentView(cover, new android.view.ViewGroup.LayoutParams(
                    android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT));

            final long started = android.os.SystemClock.uptimeMillis();
            final String ready = "(function(){var d=document.documentElement,b=document.body;"
                    + "if(!b||location.protocol.indexOf('http')!==0||document.readyState==='loading')return false;"
                    + "if(d.classList.contains('necpra-native-auth-pending')||d.getAttribute('data-necpa-session')==='active')return false;"
                    // In the app shell, also wait until every module screen has been loaded.
                    + "var f=document.querySelectorAll('iframe[data-src]:not(#adminIframe)');"
                    + "if(%WAIT%)for(var i=0;i<f.length;i++){var x=f[i].contentDocument;"
                    + "if(!f[i].getAttribute('src')||!x||x.readyState!=='complete'||x.URL==='about:blank')return false;}"
                    + "return b.offsetHeight>0;})()";
            final Runnable[] poll = new Runnable[1];
            final int[] hits = {0};
            poll[0] = () -> {
                if (cover.getParent() == null || isFinishing() || isDestroyed()) return;
                if (android.os.SystemClock.uptimeMillis() - started > 10000L) { removeCover(cover); return; }
                // Wait for all modules for up to 7 s; after that the first screen alone is enough.
                String waitAll = android.os.SystemClock.uptimeMillis() - started < 7000L ? "true" : "false";
                web.evaluateJavascript(ready.replace("%WAIT%", waitAll), value -> {
                    hits[0] = "true".equals(value) ? hits[0] + 1 : 0;
                    if (hits[0] >= 2) removeCover(cover);   // twice in a row, so the frame has been drawn
                });
                cover.postDelayed(poll[0], 150);
            };
            cover.postDelayed(poll[0], 150);
        } catch (Throwable t) {
            Log.w("NecpraLaunch", "Could not show launch cover", t);
        }
    }

    private void removeCover(final android.view.View cover) {
        cover.animate().alpha(0f).setDuration(180).withEndAction(() -> {
            android.view.ViewParent p = cover.getParent();
            if (p instanceof android.view.ViewGroup) ((android.view.ViewGroup) p).removeView(cover);
        }).start();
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

    @Override
    public void onStop() {
        NecpraNotifier.appForeground = false;
        super.onStop();
    }

    private void scheduleNativeBackgroundMaintenance() {
        try {
            Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
            PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
                    NecpraBackgroundWorker.class, 6, TimeUnit.HOURS).setConstraints(constraints).build();

            WorkManager.getInstance(getApplicationContext()).enqueueUniquePeriodicWork(
                    BACKGROUND_WORK_NAME,
                    ExistingPeriodicWorkPolicy.UPDATE,   // also replaces the old 15-minute job on updated phones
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
