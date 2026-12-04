package com.necpa;

import android.net.Uri;

import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keeps the installed app inside itself.
 *
 * The APK serves the site from its own local origin (https://localhost). Capacitor treats any top-level
 * navigation to a different host as "external" and hands it to Android as ACTION_VIEW, which is what
 * produced the blank Chrome Custom Tab titled necpra.co.ke on launch / return.
 *
 * Our own site (necpra.co.ke / www.necpra.co.ke) is never external for this app. When the web layer, a
 * redirect or a shared link tries to open it, we load the same path inside the app WebView instead, so
 * the existing session, cache and last screen are used and no browser surface appears.
 * Every other host keeps Capacitor's default behaviour (opens in the system browser).
 */
@CapacitorPlugin(name = "NecpraNavigationGuard")
public class NecpraNavigationGuard extends Plugin {

    static boolean isOwnSite(Uri url) {
        if (url == null) return false;
        String scheme = url.getScheme();
        String host = url.getHost();
        if (scheme == null || host == null) return false;
        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return false;
        return "necpra.co.ke".equalsIgnoreCase(host) || "www.necpra.co.ke".equalsIgnoreCase(host);
    }

    /** https://necpra.co.ke/chat.html?x=1#y  ->  https://localhost/chat.html?x=1#y */
    static String toLocal(String appUrl, Uri url) {
        String base = appUrl == null ? "" : appUrl.replaceAll("/+$", "");
        String path = url.getEncodedPath();
        if (path == null || path.isEmpty()) path = "/";
        String query = url.getEncodedQuery();
        String frag = url.getEncodedFragment();
        StringBuilder sb = new StringBuilder(base).append(path);
        if (query != null && !query.isEmpty()) sb.append('?').append(query);
        if (frag != null && !frag.isEmpty()) sb.append('#').append(frag);
        return sb.toString();
    }

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (!isOwnSite(url)) return null;                 // not ours: default Capacitor behaviour
        try {
            final String local = toLocal(getBridge().getAppUrl(), url);
            if (local.startsWith("http") && getBridge().getWebView() != null) {
                getBridge().getWebView().post(() -> {
                    try { getBridge().getWebView().loadUrl(local); } catch (Throwable ignored) { }
                });
                return true;                              // handled: do NOT open a Custom Tab / browser
            }
        } catch (Throwable ignored) { }
        return null;
    }
}
