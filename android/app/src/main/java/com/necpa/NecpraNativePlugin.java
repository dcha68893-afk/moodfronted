package com.necpa;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.fragment.app.FragmentActivity;

import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executor;

@CapacitorPlugin(
        name = "NecpraNative",
        permissions = {
                @Permission(strings = { Manifest.permission.CAMERA }, alias = "camera"),
                @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone")
        }
)
public class NecpraNativePlugin extends Plugin {
    private static final String PREFS = "necpra_secure_storage";
    private static final long UNLOCK_WINDOW_MS = 15 * 60 * 1000L;

    /** Set by MainActivity on a cold-start deep link; the web layer pulls it once it is ready. */
    static volatile String pendingDeepLink = null;

    // ---------------------------------------------------------------------
    // Prefs / crypto helpers (single implementation lives in NativeBackgroundSync)
    // ---------------------------------------------------------------------

    private SharedPreferences securePrefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private SharedPreferences authPrefs() {
        return getContext().getSharedPreferences(NativeBackgroundSync.AUTH_PREFS, Context.MODE_PRIVATE);
    }

    private SharedPreferences backgroundPrefs() {
        return getContext().getSharedPreferences(NativeBackgroundSync.BACKGROUND_PREFS, Context.MODE_PRIVATE);
    }

    private boolean isNativeUnlocked() {
        return System.currentTimeMillis() <= authPrefs().getLong("unlockedUntil", 0L);
    }

    // ---------------------------------------------------------------------
    // Generic secure key/value storage (Keystore AES-GCM)
    // ---------------------------------------------------------------------

    @PluginMethod
    public void secureSet(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || value == null) {
            call.reject("key and value are required");
            return;
        }
        try {
            NativeBackgroundSync.putEncrypted(securePrefs(), key, value);
            call.resolve();
        } catch (Exception e) {
            call.reject("Secure storage failed", e);
        }
    }

    @PluginMethod
    public void secureGet(PluginCall call) {
        String key = call.getString("key");
        if (key == null) {
            call.reject("key is required");
            return;
        }
        try {
            JSObject result = new JSObject();
            String value = NativeBackgroundSync.getDecrypted(securePrefs(), key);
            result.put("value", value == null ? JSObject.NULL : value);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Secure storage read failed", e);
        }
    }

    @PluginMethod
    public void secureRemove(PluginCall call) {
        String key = call.getString("key");
        if (key == null) {
            call.reject("key is required");
            return;
        }
        securePrefs().edit().remove(key).apply();
        call.resolve();
    }

    @PluginMethod
    public void secureStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("native", true);
        result.put("keystore", Build.VERSION.SDK_INT >= Build.VERSION_CODES.M);
        result.put("singleStore", true);
        result.put("e2eIdentityBacked", true);
        call.resolve(result);
    }

    // ---------------------------------------------------------------------
    // Native authentication/session store.
    // Tokens are encrypted with a Keystore key. The refresh token is
    // intentionally readable by WorkManager so background sync works without
    // a WebView.
    // ---------------------------------------------------------------------

    @PluginMethod
    public void authSetSession(PluginCall call) {
        String accessToken = call.getString("accessToken");
        String refreshToken = call.getString("refreshToken");
        String userJson = call.getString("userJson");
        Long expiresAt = call.getLong("expiresAt", 0L);
        String apiOrigin = NativeBackgroundSync.normalizeOrigin(call.getString("apiOrigin"));
        if (accessToken == null || accessToken.trim().isEmpty()) {
            call.reject("accessToken is required");
            return;
        }
        try {
            // A DIFFERENT account is signing in: drop the previous one's sign-in state (its chats stay in its own database file).
            String previous = NecpraE2EStore.provisionedUser(getContext());
            if (previous != null && userJson != null && !userJson.isEmpty()) {
                String next = new org.json.JSONObject(userJson).optString("id", "");
                if (!next.isEmpty() && !next.equals(previous)) NativeBackgroundSync.clearAll(getContext());
            }
            SharedPreferences p = authPrefs();
            NativeBackgroundSync.putEncrypted(p, "accessToken", accessToken);
            // An empty string means "web did not have one": keep the existing
            // (possibly newer) refresh token instead of wiping it.
            // Never replace a newer refresh token with an older copy held by the WebView: the server
            // treats a replayed (rotated) token as theft and signs the account out everywhere.
            if (refreshToken != null && !refreshToken.isEmpty()
                    && !NativeBackgroundSync.isOlderRefreshToken(refreshToken,
                            NativeBackgroundSync.getDecrypted(p, "refreshToken"))) {
                NativeBackgroundSync.putEncrypted(p, "refreshToken", refreshToken);
            }
            if (userJson != null && !userJson.isEmpty()) {
                NativeBackgroundSync.putEncrypted(p, "userJson", userJson);
            }
            SharedPreferences.Editor e = p.edit()
                    .putLong("expiresAt", expiresAt == null ? 0L : expiresAt)
                    .putLong("unlockedUntil", System.currentTimeMillis() + UNLOCK_WINDOW_MS)
                    .remove("refreshRejectedAt");
            if (apiOrigin != null) e.putString("apiOrigin", apiOrigin);
            e.commit();
            // FIX (no push after a fresh login): MainActivity.onStart() ran BEFORE this session existed (native login
            // returns here afterwards), so the native token upload exited early with "no session" and the device stayed
            // unlinked until the next cold start / 15-minute worker. Link it the moment the session is stored; force=true
            // also re-points a token that was last uploaded for a DIFFERENT account on this phone.
            NecpraPushRegistrar.sync(getContext(), true);
            call.resolve();
        } catch (Exception e) {
            call.reject("Native session storage failed", e);
        }
    }

    @PluginMethod
    public void authGetSession(PluginCall call) {
        try {
            SharedPreferences p = authPrefs();
            JSObject out = new JSObject();
            String access = NativeBackgroundSync.getDecrypted(p, "accessToken");
            String refresh = NativeBackgroundSync.getDecrypted(p, "refreshToken");
            String user = NativeBackgroundSync.getDecrypted(p, "userJson");
            long expiresAt = p.getLong("expiresAt", 0L);
            long unlockedUntil = p.getLong("unlockedUntil", 0L);

            boolean locked = System.currentTimeMillis() > unlockedUntil;
            out.put("hasSession", access != null || refresh != null);
            out.put("locked", locked);
            out.put("unlockedUntil", unlockedUntil);
            out.put("expiresAt", expiresAt);
            // Credentials are not released to the WebView while locked.
            out.put("accessToken", locked || access == null ? JSObject.NULL : access);
            out.put("refreshToken", locked || refresh == null ? JSObject.NULL : refresh);
            out.put("userJson", locked || user == null ? JSObject.NULL : user);
            call.resolve(out);
        } catch (Exception e) {
            // The Keystore key is gone/invalidated (restore, OEM bug, lock-screen
            // reset). The stored ciphertext can never be read again, so treat it
            // as "signed out" rather than failing forever.
            NativeBackgroundSync.clearSessionKeepChats(getContext());
            JSObject out = new JSObject();
            out.put("hasSession", false);
            out.put("locked", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void authUnlock(PluginCall call) {
        promptUnlock(call, true);
    }

    @PluginMethod
    public void biometricAuthenticate(PluginCall call) {
        promptUnlock(call, false);
    }

    /**
     * BiometricPrompt must be created and shown on the main thread (Capacitor
     * runs plugin methods on a background thread), and it works from API 23, so
     * the old "Android 9 or newer" restriction wrongly locked API 24-27 users
     * out of their own session forever.
     */
    @SuppressWarnings("deprecation")
    private void promptUnlock(PluginCall call, boolean extendSessionWindow) {
        Activity activity = getActivity();
        if (!(activity instanceof FragmentActivity)) {
            call.reject("No activity available for authentication");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                boolean api30 = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R;
                int allowed = api30
                        ? (BiometricManager.Authenticators.BIOMETRIC_STRONG
                                | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                        : BiometricManager.Authenticators.BIOMETRIC_WEAK;

                boolean canPrompt = BiometricManager.from(getContext()).canAuthenticate(allowed)
                        == BiometricManager.BIOMETRIC_SUCCESS;
                if (!api30 && !canPrompt) {
                    // Pre-Android-11: a PIN/pattern-only device is still promptable
                    // through the (deprecated) device-credential flag.
                    KeyguardManager km = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
                    canPrompt = km != null && km.isDeviceSecure();
                }

                if (!canPrompt) {
                    // No screen lock and nothing enrolled: there is nothing to
                    // verify against, and demanding it would lock the user out
                    // permanently. Unlock without a prompt and say so.
                    if (extendSessionWindow) {
                        long until = System.currentTimeMillis() + UNLOCK_WINDOW_MS;
                        authPrefs().edit().putLong("unlockedUntil", until).commit();
                        JSObject out = new JSObject();
                        out.put("authenticated", true);
                        out.put("unlockedUntil", until);
                        out.put("noDeviceCredential", true);
                        call.resolve(out);
                    } else {
                        call.reject("No biometric or device credential is set up on this device");
                    }
                    return;
                }

                Executor executor = ContextCompat.getMainExecutor(getContext());
                BiometricPrompt prompt = new BiometricPrompt((FragmentActivity) activity, executor,
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                JSObject out = new JSObject();
                                out.put("authenticated", true);
                                if (extendSessionWindow) {
                                    long until = System.currentTimeMillis() + UNLOCK_WINDOW_MS;
                                    authPrefs().edit().putLong("unlockedUntil", until).commit();
                                    out.put("unlockedUntil", until);
                                }
                                call.resolve(out);
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                call.reject(errString != null ? errString.toString() : "Authentication failed");
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // The prompt stays open for another attempt.
                            }
                        });

                BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle(call.getString("title", "Unlock Necpra"))
                        .setSubtitle(call.getString("subtitle", "Verify your identity"))
                        .setConfirmationRequired(false);
                if (api30) {
                    builder.setAllowedAuthenticators(allowed);
                } else {
                    builder.setDeviceCredentialAllowed(true); // no negative button allowed with this
                }
                prompt.authenticate(builder.build());
            } catch (Throwable t) {
                call.reject("Authentication could not be started", new Exception(t));
            }
        });
    }

    @PluginMethod
    public void authClearSession(PluginCall call) {
        // Tokens + user + apiOrigin, plus the encrypted offline snapshot and
        // background status, so nothing about the previous account survives.
        // FIX: unlink this phone's FCM token from the account being signed out (access token is captured BEFORE the wipe),
        // otherwise the server keeps pushing the previous user's messages to this device after logout.
        NecpraPushRegistrar.unlink(getContext());
        if (Boolean.TRUE.equals(call.getBoolean("wipeChats", false))) NativeBackgroundSync.clearAll(getContext());
        else NativeBackgroundSync.clearSessionKeepChats(getContext());
        call.resolve();
    }

    @PluginMethod
    public void authRefresh(PluginCall call) {
        new Thread(() -> {
            try {
                if (!isNativeUnlocked()) {
                    call.reject("Native session is locked");
                    return;
                }
                // Single-flight with the background worker: the backend rotates
                // refresh tokens, so two uncoordinated refreshers can revoke the
                // user's sessions.
                String access = NativeBackgroundSync.refreshSession(getContext());
                SharedPreferences p = authPrefs();
                String refresh = NativeBackgroundSync.getDecrypted(p, "refreshToken");
                long expiresAt = p.getLong("expiresAt", 0L);
                p.edit().putLong("unlockedUntil", System.currentTimeMillis() + UNLOCK_WINDOW_MS).commit();

                JSObject out = new JSObject();
                out.put("success", true);
                out.put("accessToken", access);
                out.put("refreshToken", refresh == null ? JSObject.NULL : refresh);
                out.put("expiresAt", expiresAt);
                out.put("expiresIn", Math.max(0L, (expiresAt - System.currentTimeMillis()) / 1000L));
                call.resolve(out);
            } catch (NativeBackgroundSync.SessionExpiredException e) {
                call.reject("Native session expired", "SESSION_EXPIRED", e);
            } catch (Throwable t) {
                call.reject("Native token refresh failed", t instanceof Exception ? (Exception) t : new Exception(t));
            }
        }).start();
    }

    // ---------------------------------------------------------------------
    // Background sync bridge
    // ---------------------------------------------------------------------

    @PluginMethod
    public void backgroundSyncNow(PluginCall call) {
        if (!isNativeUnlocked()) {
            call.reject("Native session is locked");
            return;
        }
        new Thread(() -> {
            try {
                NativeBackgroundSync.run(getContext());
                JSObject out = new JSObject();
                out.put("success", true);
                out.put("syncedAt", authPrefs().getLong("lastNativeSyncAt", System.currentTimeMillis()));
                out.put("snapshot", orNull(NativeBackgroundSync.readSnapshot(getContext())));
                call.resolve(out);
            } catch (Throwable t) {
                call.reject("Native sync failed", t instanceof Exception ? (Exception) t : new Exception(t));
            }
        }).start();
    }

    @PluginMethod
    public void getBackgroundSnapshot(PluginCall call) {
        if (!isNativeUnlocked()) {
            call.reject("Native session is locked");
            return;
        }
        new Thread(() -> {
            JSObject out = new JSObject();
            out.put("snapshot", orNull(NativeBackgroundSync.readSnapshot(getContext())));
            out.put("syncedAt", authPrefs().getLong("lastNativeSyncAt", 0L));
            call.resolve(out);
        }).start();
    }

    @PluginMethod
    public void backgroundStatus(PluginCall call) {
        SharedPreferences b = backgroundPrefs();
        JSObject out = new JSObject();
        out.put("lastRunAt", b.getLong("lastRunAt", 0L));
        out.put("lastBackendCheckAt", b.getLong("lastBackendCheckAt", 0L));
        out.put("lastBackendStatus", b.getInt("lastBackendStatus", 0));
        out.put("backendReachable", b.getBoolean("backendReachable", false));
        out.put("syncRequested", b.getBoolean("syncRequested", false));
        out.put("syncRequestedAt", b.getLong("syncRequestedAt", 0L));
        out.put("lastNativeSyncAt", authPrefs().getLong("lastNativeSyncAt", 0L));
        call.resolve(out);
    }

    @PluginMethod
    public void clearBackgroundSyncRequest(PluginCall call) {
        backgroundPrefs().edit().putBoolean("syncRequested", false).commit();
        call.resolve();
    }

    @PluginMethod
    public void getPendingDeepLink(PluginCall call) {
        String url = pendingDeepLink;
        pendingDeepLink = null;
        JSObject out = new JSObject();
        out.put("url", orNull(url));
        call.resolve(out);
    }

    private static Object orNull(String s) {
        return s == null ? JSObject.NULL : s;
    }

    // ---------------------------------------------------------------------
    // Files, camera and sharing
    // ---------------------------------------------------------------------

    @PluginMethod
    public void openFilePicker(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("mimeType", "*/*"));
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, call.getBoolean("multiple", false));
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "filePickerResult");
    }

    @ActivityCallback
    private void filePickerResult(PluginCall call, ActivityResult result) {
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("File selection cancelled");
            return;
        }
        Intent data = result.getData();
        JSObject out = new JSObject();
        try {
            if (data.getClipData() != null) {
                JSArray uris = new JSArray();
                for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                    Uri uri = data.getClipData().getItemAt(i).getUri();
                    try {
                        getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    } catch (Exception ignored) {}
                    uris.put(uri.toString());
                }
                out.put("uris", uris);
            } else if (data.getData() != null) {
                Uri uri = data.getData();
                try {
                    getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {}
                out.put("uri", uri.toString());
            }
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not read selected file", e);
        }
    }

    /**
     * The manifest declares CAMERA. When an app declares CAMERA, ACTION_IMAGE_CAPTURE
     * throws SecurityException unless the runtime permission has been granted, and
     * nothing was ever requesting it. Ask first.
     */
    // ---------------------------------------------------------------------
    // Speech recognition for the voice assistant (the Android WebView has no Web Speech API, and no speech plugin was installed,
    // so "Assistant -> Talk" never captured anything in the installed app). Uses the phone's own recogniser (Google/Samsung/etc).
    // JS side: js/voice/necpra-voice-engine.js NativeSpeechProvider. Events: speechState / speechSpeech / speechPartial / speechFinal / speechError.
    // ---------------------------------------------------------------------
    // Spoken replies: the Android WebView has no speechSynthesis, so without this the assistant is silent in the APK.
    private android.speech.tts.TextToSpeech tts;
    private boolean ttsReady = false;
    private PluginCall ttsCall;          // the reply being spoken now
    private Runnable ttsPending;         // first reply, waiting for the engine to start

    @PluginMethod
    public void speak(final PluginCall call) {
        final Activity act = getActivity();
        if (act == null) { call.reject("No activity", "NO_ACTIVITY"); return; }
        act.runOnUiThread(new Runnable() {
            @Override public void run() {
                finishSpeaking(false);
                ttsCall = call;
                Runnable say = new Runnable() {
                    @Override public void run() {
                        if (ttsCall != call) return;
                        java.util.Locale loc = java.util.Locale.forLanguageTag(call.getString("lang", "en-US"));
                        // A phone without that voice (often sw-KE) still answers, in the default voice.
                        if (tts.setLanguage(loc) < 0) tts.setLanguage(java.util.Locale.getDefault());
                        tts.setSpeechRate(call.getFloat("rate", 1f));
                        tts.setPitch(call.getFloat("pitch", 1f));
                        if (tts.speak(call.getString("text", ""), android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, call.getCallbackId()) != android.speech.tts.TextToSpeech.SUCCESS) finishSpeaking(false);
                    }
                };
                if (tts != null && ttsReady) { say.run(); return; }
                ttsPending = say;
                if (tts != null) return;
                tts = new android.speech.tts.TextToSpeech(getContext(), new android.speech.tts.TextToSpeech.OnInitListener() {
                    @Override public void onInit(int status) {
                        if (status != android.speech.tts.TextToSpeech.SUCCESS) { tts = null; finishSpeaking(false); return; }
                        ttsReady = true;
                        tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                            @Override public void onStart(String id) { }
                            @Override public void onDone(String id) { done(id, true); }
                            @Override public void onError(String id) { done(id, false); }
                            private void done(final String id, final boolean ok) {
                                Activity a = getActivity();
                                if (a != null) a.runOnUiThread(new Runnable() {
                                    @Override public void run() { if (ttsCall != null && ttsCall.getCallbackId().equals(id)) finishSpeaking(ok); }
                                });
                            }
                        });
                        if (ttsPending != null) { Runnable r = ttsPending; ttsPending = null; r.run(); }
                    }
                });
            }
        });
    }

    private void finishSpeaking(boolean spoken) {
        PluginCall c = ttsCall;
        ttsCall = null;
        ttsPending = null;
        if (c == null) return;
        JSObject r = new JSObject();
        r.put("spoken", spoken);
        c.resolve(r);
    }

    @PluginMethod
    public void speakStop(final PluginCall call) {
        final Activity act = getActivity();
        if (act == null) { call.resolve(); return; }
        act.runOnUiThread(new Runnable() {
            @Override public void run() {
                if (tts != null) tts.stop();
                finishSpeaking(false);
                call.resolve();
            }
        });
    }

    private SpeechRecognizer speechRec;
    private boolean speechCancelled = false;

    @PluginMethod
    public void speechAvailable(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void speechPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            JSObject r = new JSObject();
            r.put("granted", true);
            call.resolve(r);
            return;
        }
        requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
    }

    @PermissionCallback
    private void microphonePermissionCallback(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(r);
    }

    private static String speechErrorName(int code) {
        switch (code) {
            case 1: case 2: return "network";                 // NETWORK_TIMEOUT, NETWORK
            case 3: return "audio-capture";                   // AUDIO
            case 6: case 7: return "no-speech";               // SPEECH_TIMEOUT, NO_MATCH
            case 9: return "not-allowed";                     // INSUFFICIENT_PERMISSIONS
            case 12: case 13: return "language-not-supported";
            default: return "generic";                        // CLIENT(5), SERVER(4), BUSY(8), ...
        }
    }

    private JSObject speechMatches(Bundle b) {
        JSObject o = new JSObject();
        JSArray arr = new JSArray();
        ArrayList<String> m = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (m != null) for (String t : m) arr.put(t);
        o.put("matches", arr);
        return o;
    }

    private void speechState(String status) {
        JSObject o = new JSObject();
        o.put("status", status);
        notifyListeners("speechState", o);
    }

    @PluginMethod
    public void speechStart(final PluginCall call) {
        final String lang = call.getString("language", "en-US");
        final Activity act = getActivity();
        if (act == null) { call.reject("No activity", "NO_ACTIVITY"); return; }
        act.runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (speechRec != null) { try { speechRec.destroy(); } catch (Exception ignored) {} speechRec = null; }
                    speechCancelled = false;
                    speechRec = SpeechRecognizer.createSpeechRecognizer(getContext());
                    speechRec.setRecognitionListener(new RecognitionListener() {
                        // Some Android speech-service implementations do not reliably deliver
                        // onReadyForSpeech before the first speech callback. Treat the first real
                        // recognizer callback as readiness so the JS startup watchdog cannot expire
                        // while the recognizer is already capturing the user's voice.
                        private boolean readySent = false;
                        private void signalReady() {
                            if (!readySent) {
                                readySent = true;
                                speechState("started");
                            }
                        }
                        @Override public void onReadyForSpeech(Bundle params) { signalReady(); }
                        @Override public void onBeginningOfSpeech() {
                            signalReady();
                            notifyListeners("speechSpeech", new JSObject());
                        }
                        // Some recognition services omit onReadyForSpeech but still deliver
                        // audio-level/buffer callbacks once the microphone is live. Treat either
                        // callback as readiness so the JS startup watchdog does not falsely report
                        // that the assistant cannot hear the user.
                        @Override public void onRmsChanged(float rmsdB) { signalReady(); }
                        @Override public void onBufferReceived(byte[] buffer) { signalReady(); }
                        @Override public void onEndOfSpeech() { }
                        @Override public void onPartialResults(Bundle b) {
                            signalReady();
                            notifyListeners("speechPartial", speechMatches(b));
                        }
                        @Override public void onResults(Bundle b) {
                            signalReady();
                            notifyListeners("speechFinal", speechMatches(b));
                            speechState("stopped");
                        }
                        @Override public void onError(int error) {
                            if (!speechCancelled) {
                                JSObject o = new JSObject();
                                o.put("error", speechErrorName(error));
                                notifyListeners("speechError", o);
                            }
                            speechState("stopped");
                        }
                        @Override public void onEvent(int eventType, Bundle params) { }
                    });
                    Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                    // Prefer the downloaded on-device speech model when NECPRA is offline.
                    i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, call.getBoolean("preferOffline", false));
                    i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                    i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
                    i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
                    speechRec.startListening(i);
                    call.resolve();
                } catch (Exception e) {
                    call.reject("Could not start speech recognition: " + e.getMessage(), "SPEECH_START_FAILED");
                }
            }
        });
    }

    @PluginMethod
    public void speechStop(final PluginCall call) {
        final Activity act = getActivity();
        if (act == null) { call.resolve(); return; }
        act.runOnUiThread(new Runnable() {
            @Override public void run() {
                try { if (speechRec != null) speechRec.stopListening(); } catch (Exception ignored) {}
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void speechCancel(final PluginCall call) {
        final Activity act = getActivity();
        if (act == null) { call.resolve(); return; }
        act.runOnUiThread(new Runnable() {
            @Override public void run() {
                speechCancelled = true;
                try { if (speechRec != null) { speechRec.cancel(); speechRec.destroy(); } } catch (Exception ignored) {}
                speechRec = null;
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void takePhoto(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraPermissionCallback");
            return;
        }
        launchCamera(call);
    }

    @PermissionCallback
    private void cameraPermissionCallback(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            launchCamera(call);
        } else {
            call.reject("Camera permission was denied", "PERMISSION_DENIED");
        }
    }

    private void launchCamera(PluginCall call) {
        try {
            File file = new File(getContext().getCacheDir(), "necpra-photo-" + System.currentTimeMillis() + ".jpg");
            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    file
            );
            Intent intent = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(android.provider.MediaStore.EXTRA_OUTPUT, uri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, intent, "cameraResult");
        } catch (Exception e) {
            call.reject("Camera could not be opened", e);
        }
    }

    @ActivityCallback
    private void cameraResult(PluginCall call, ActivityResult result) {
        if (result == null || result.getResultCode() != Activity.RESULT_OK) {
            call.reject("Camera capture cancelled");
            return;
        }
        File[] files = getContext().getCacheDir().listFiles(
                (dir, name) -> name.startsWith("necpra-photo-") && name.endsWith(".jpg")
        );
        if (files == null || files.length == 0) {
            call.reject("Captured photo was not found");
            return;
        }
        File newest = files[0];
        for (File file : files) if (file.lastModified() > newest.lastModified()) newest = file;
        JSObject out = new JSObject();
        out.put("uri", FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                newest
        ).toString());
        call.resolve(out);
    }

    // ---------------------------------------------------------------------
    // Native Profile / Settings screen (NecpraProfileActivity)
    // ---------------------------------------------------------------------

    /** Lets the web layer detect the screen; an older APK rejects this call, so the web falls back. */
    @PluginMethod
    public void nativeProfileAvailable(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", true);
        call.resolve(out);
    }

    // ---------------------------------------------------------------------
    // Native Friends screen (NecpraFriendsActivity)
    // ---------------------------------------------------------------------

    /** Lets the web layer detect the screen; an older APK rejects this call, so the web falls back. */
    @PluginMethod
    public void nativeFriendsAvailable(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", true);
        call.resolve(out);
    }

    // ---------------------------------------------------------------------
    // Native E2E hand-over (see NecpraE2EStore). The web layer already holds the session's wrap secret;
    // it passes it here once so native can restore the user's EXISTING identity key from the server backup.
    // The secret is used for that single unwrap and is never stored natively.
    // ---------------------------------------------------------------------

    @PluginMethod
    public void e2eStatus(PluginCall call) {
        JSObject out = new JSObject();
        String user = NecpraE2EStore.provisionedUser(getContext());
        out.put("provisioned", user != null);
        if (user != null) out.put("userId", user);
        String why = NecpraE2EStore.lastError(getContext());
        if (user == null && why != null) out.put("lastError", why);   // why the last hand-over failed (shown in the native Messages banner)
        call.resolve(out);
    }

    @PluginMethod
    public void e2eProvision(PluginCall call) {
        final String userId = call.getString("userId");
        final String secret = call.getString("secret");
        final String legacy = call.getString("legacyPassword");
        try {
            NecpraE2EStore.provision(getContext(), userId, secret, legacy); // runs on the plugin thread, not the UI thread
            NecpraE2EStore.setLastError(getContext(), null);
            JSObject out = new JSObject();
            out.put("provisioned", true);
            call.resolve(out);
        } catch (IllegalStateException e) {
            String why = e.getMessage() == null ? "E2E identity could not be provisioned" : e.getMessage();
            NecpraE2EStore.setLastError(getContext(), why);
            call.reject(why);
        } catch (Exception e) {
            NecpraE2EStore.setLastError(getContext(), "Could not reach the server to restore your identity key");
            call.reject("E2E identity could not be provisioned", e);
        }
    }

    // ---------------------------------------------------------------------
    // Native Messages (conversation list + chat). The web layer only routes here when e2eStatus() reports the
    // identity as provisioned for the signed-in account; otherwise the web Messages module keeps working untouched.
    // ---------------------------------------------------------------------

    @PluginMethod
    public void nativeMessagesAvailable(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", true);
        out.put("ready", NecpraE2EStore.provisionedUser(getContext()) != null);
        call.resolve(out);
    }

    /** Account deletion / clear local data: erase the saved native history. Call before authClearSession. */
    @PluginMethod
    public void forgetLocalHistory(PluginCall call) {
        NecpraMessageRepository.forget(getContext());
        call.resolve();
    }

    /** Web chat history ({rows:[{chatId,id,text}]}) handed to the native store before native takes over direct messages. */
    @PluginMethod
    public void importHistory(final PluginCall call) {
        final JSArray rows = call.getArray("rows");
        if (rows == null || NecpraE2EStore.provisionedUser(getContext()) == null) { call.reject("Not ready"); return; }
        final NecpraMessageRepository repo = NecpraMessageRepository.get(getContext());
        repo.async(() -> {
            try {
                JSObject out = new JSObject(); out.put("imported", repo.importHistory(rows));
                call.resolve(out);
            } catch (Exception e) { call.reject("Could not import history", e); }
        });
    }

    /** The web layer decides whether native owns direct messages (flag on AND native identity usable). */
    @PluginMethod
    public void setDmOwner(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        NecpraDmOwner.set(getContext(), on);
        JSObject out = new JSObject();
        out.put("owner", NecpraDmOwner.isOwner(getContext()));
        call.resolve(out);
    }

    /** Same decision for GROUP chats (sender keys are per-device state, so exactly one side may send). See NecpraDmOwner. */
    @PluginMethod
    public void setGroupOwner(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        NecpraDmOwner.setGroups(getContext(), on);
        JSObject out = new JSObject();
        out.put("owner", NecpraDmOwner.isGroupOwner(getContext()));
        call.resolve(out);
    }

    @PluginMethod
    public void groupOwner(PluginCall call) {
        JSObject out = new JSObject();
        out.put("owner", NecpraDmOwner.isGroupOwner(getContext()));
        call.resolve(out);
    }

    @PluginMethod
    public void dmOwner(PluginCall call) {
        JSObject out = new JSObject();
        out.put("owner", NecpraDmOwner.isOwner(getContext()));
        call.resolve(out);
    }

    /** Status reaction/comment for the creator, encrypted and queued natively ({ownerId, interaction: JSON string}). */
    @PluginMethod
    public void sendStatusInteraction(final PluginCall call) {
        final long ownerId = call.getLong("ownerId", 0L);
        final String interaction = call.getString("interaction");
        if (ownerId <= 0 || interaction == null || interaction.isEmpty()) { call.reject("Missing ownerId or interaction"); return; }
        if (!NecpraDmOwner.isOwner(getContext())) { call.reject("Native messaging is not active"); return; }
        final NecpraMessageRepository repo = NecpraMessageRepository.get(getContext());
        repo.async(() -> {
            try {
                boolean ok = repo.sendStatusInteraction(ownerId, interaction);
                JSObject out = new JSObject(); out.put("queued", ok);
                call.resolve(out);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Could not send the interaction" : e.getMessage(), e);
            }
        });
    }

    /** Opens the conversation list, or the chat directly when chatId / peerId is given (e.g. "Message" tapped on a friend). */
    @PluginMethod
    public void openNativeMessages(PluginCall call) {
        try {
            long chatId = call.getLong("chatId", 0L);
            long peerId = call.getLong("peerId", 0L);
            Intent intent;
            if (chatId > 0 || peerId > 0) {
                intent = NecpraChatActivity.intent(getContext(), chatId, peerId, call.getString("title", "Chat"), call.getString("avatar"));
            } else {
                intent = new Intent(getContext(), NecpraConversationsActivity.class);
                String filter = call.getString("filter");
                if (filter != null) intent.putExtra(NecpraConversationsActivity.EXTRA_FILTER, filter);
            }
            startActivityForResult(call, intent, "nativeMessagesResult");
        } catch (Exception e) {
            call.reject("Native messages could not be opened", e);
        }
    }

    @ActivityCallback
    private void nativeMessagesResult(PluginCall call, ActivityResult result) {
        JSObject out = new JSObject();
        out.put("closed", true);
        Intent d = result == null ? null : result.getData();
        if (d != null) {
            out.put("sessionExpired", d.getBooleanExtra(NecpraConversationsActivity.RES_SESSION_EXPIRED, false));
            long groupId = d.getLongExtra(NecpraConversationsActivity.RES_GROUP_ID, 0L);
            if (groupId > 0) out.put("groupId", groupId);   // group manager (members/settings) and, when native doesn't own groups, the chat itself
            if (d.getBooleanExtra(NecpraConversationsActivity.RES_OPEN_WEB_GROUPS, false)) out.put("openWebGroups", true);
        }
        call.resolve(out);
    }

    /**
     * The native Categories / marketplace browse screen was removed (superseded by Duka Smart). These two methods are
     * kept only so older web bundles that still call them get a clean "not available" answer and fall back to the web page.
     */
    @PluginMethod
    public void nativeToolsAvailable(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", false);
        call.resolve(out);
    }

    @PluginMethod
    public void openNativeTools(PluginCall call) {
        call.reject("Native categories are no longer available");
    }

    // ---------------------------------------------------------------------
    // Native Status (NecpraStatusActivity). Same gate as Messages on the web side: only routed here when native
    // owns DMs, because reactions/replies send an encrypted private copy to the creator natively.
    // ---------------------------------------------------------------------

    @PluginMethod
    public void nativeStatusAvailable(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", true);
        call.resolve(out);
    }

    @PluginMethod
    public void openNativeStatus(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), NecpraStatusActivity.class);
            intent.putExtra(NecpraStatusActivity.EXTRA_SECTION, call.getString("section", "feed"));
            long userId = call.getLong("userId", 0L);
            if (userId > 0) intent.putExtra(NecpraStatusActivity.EXTRA_USER_ID, userId);
            String statusId = call.getString("statusId");
            if (statusId != null && !statusId.trim().isEmpty()) intent.putExtra(NecpraStatusActivity.EXTRA_STATUS_ID, statusId.trim());
            startActivityForResult(call, intent, "nativeStatusResult");
        } catch (Exception e) {
            call.reject("Native status could not be opened", e);
        }
    }

    @ActivityCallback
    private void nativeStatusResult(PluginCall call, ActivityResult result) {
        JSObject out = new JSObject();
        out.put("closed", true);
        Intent d = result == null ? null : result.getData();
        if (d != null) {
            out.put("sessionExpired", d.getBooleanExtra(NecpraStatusActivity.RES_SESSION_EXPIRED, false));
            out.put("statusChanged", d.getBooleanExtra(NecpraStatusActivity.RES_CHANGED, false));
            out.put("openVibes", d.getBooleanExtra(NecpraStatusActivity.RES_OPEN_VIBES, false));   // Vibes stays in the web module
        }
        call.resolve(out);
    }

    @PluginMethod
    public void openNativeFriends(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), NecpraFriendsActivity.class);
            intent.putExtra(NecpraFriendsActivity.EXTRA_SECTION, call.getString("section", "friends"));
            startActivityForResult(call, intent, "nativeFriendsResult");
        } catch (Exception e) {
            call.reject("Native friends could not be opened", e);
        }
    }

    @ActivityCallback
    private void nativeFriendsResult(PluginCall call, ActivityResult result) {
        JSObject out = new JSObject();
        out.put("closed", true);
        Intent d = result == null ? null : result.getData();
        if (d != null) {
            out.put("sessionExpired", d.getBooleanExtra(NecpraFriendsActivity.RES_SESSION_EXPIRED, false));
            out.put("unavailable", d.getBooleanExtra(NecpraFriendsActivity.RES_UNAVAILABLE, false));
            out.put("friendsChanged", d.getBooleanExtra(NecpraFriendsActivity.RES_CHANGED, false));
            out.put("requestCount", d.getIntExtra(NecpraFriendsActivity.RES_REQUEST_COUNT, 0));
            String friendsJson = d.getStringExtra(NecpraFriendsActivity.RES_FRIENDS_JSON);
            if (friendsJson != null) out.put("friendsJson", friendsJson);
            long chatUserId = d.getLongExtra(NecpraFriendsActivity.RES_CHAT_USER_ID, 0L);
            if (chatUserId > 0) {
                out.put("chatUserId", chatUserId);
                out.put("chatUserName", d.getStringExtra(NecpraFriendsActivity.RES_CHAT_USER_NAME));
                out.put("chatAvatar", d.getStringExtra(NecpraFriendsActivity.RES_CHAT_AVATAR));
            }
        }
        call.resolve(out);
    }

    /** The web layer owns the language choice; Java screens read this copy. */
    @PluginMethod
    public void setLanguage(PluginCall call) {
        String lang = call.getString("lang", "en");
        getContext().getSharedPreferences("necpra_ui", android.content.Context.MODE_PRIVATE).edit().putString("lang", lang).apply();
        call.resolve();
    }

    @PluginMethod
    public void openNativeProfile(PluginCall call) {
        try {
            String section = call.getString("section", "home");
            if ("settings".equals(section) || section.startsWith("settings:")) {
                Intent intent = new Intent(getContext(), NecpraSettingsActivity.class);
                String requested = section.startsWith("settings:") ? section.substring("settings:".length()) : "home";
                intent.putExtra(NecpraSettingsActivity.EXTRA_SECTION, requested);
                startActivityForResult(call, intent, "nativeSettingsResult");
                return;
            }
            Intent intent = new Intent(getContext(), NecpraProfileActivity.class);
            intent.putExtra(NecpraProfileActivity.EXTRA_SECTION, section);
            startActivityForResult(call, intent, "nativeProfileResult");
        } catch (Exception e) {
            call.reject("Native profile could not be opened", e);
        }
    }

    @ActivityCallback
    private void nativeProfileResult(PluginCall call, ActivityResult result) {
        JSObject out = new JSObject();
        out.put("closed", true);
        Intent d = result == null ? null : result.getData();
        if (d != null) {
            out.put("loggedOut", d.getBooleanExtra(NecpraProfileActivity.RES_LOGGED_OUT, false));
            out.put("sessionExpired", d.getBooleanExtra(NecpraProfileActivity.RES_SESSION_EXPIRED, false));
            out.put("locked", d.getBooleanExtra(NecpraProfileActivity.RES_LOCKED, false));
            boolean changed = d.getBooleanExtra(NecpraProfileActivity.RES_CHANGED, false);
            out.put("profileChanged", changed);
            if (changed) {
                out.put("avatar", d.getStringExtra("avatar"));
                out.put("username", d.getStringExtra("username"));
                out.put("displayName", d.getStringExtra("displayName"));
                out.put("bio", d.getStringExtra("bio"));
            }
        }
        call.resolve(out);
    }

    @ActivityCallback
    private void nativeSettingsResult(PluginCall call, ActivityResult result) {
        JSObject out = new JSObject();
        out.put("closed", true);
        Intent d = result == null ? null : result.getData();
        if (d != null) {
            boolean changed = d.getBooleanExtra(NecpraSettingsActivity.RES_CHANGED, false);
            out.put("settingsChanged", changed);
            out.put("profileChanged", changed);
            out.put("loggedOut", d.getBooleanExtra(NecpraSettingsActivity.RES_LOGGED_OUT, false));
            out.put("accountDeleted", d.getBooleanExtra(NecpraSettingsActivity.RES_ACCOUNT_DELETED, false));
        }
        call.resolve(out);
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String uriString = call.getString("uri");
        if (uriString == null) {
            call.reject("uri is required");
            return;
        }
        Uri uri = Uri.parse(uriString);
        // Only content:// URIs (FileProvider / picker). A file:// URI would crash
        // with FileUriExposedException and could expose app-private paths.
        if (!"content".equalsIgnoreCase(uri.getScheme())) {
            call.reject("Only content:// URIs can be shared");
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(call.getString("mimeType", "*/*"));
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, call.getString("title", "Share with"));
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(chooser);
        call.resolve();
    }

    @PluginMethod
    public void downloadFile(PluginCall call) {
        if (!isNativeUnlocked()) {
            call.reject("Native session is locked");
            return;
        }
        final String url = call.getString("url");
        final String requestedName = call.getString("fileName", "download");
        if (url == null || !url.startsWith("https://")) {
            call.reject("A secure https URL is required");
            return;
        }

        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                // Only our own backend gets the bearer token; a CDN / third-party
                // host must never receive it.
                boolean ours = NativeBackgroundSync.isBackendUrl(getContext(), url);
                String access = ours ? NativeBackgroundSync.getDecrypted(authPrefs(), "accessToken") : null;

                c = open(url, access);
                int status = c.getResponseCode();
                if (status == 401 && ours) {
                    c.disconnect();
                    access = NativeBackgroundSync.refreshSession(getContext());
                    c = open(url, access);
                    status = c.getResponseCode();
                }
                if (status < 200 || status >= 300) throw new Exception("Download failed with HTTP " + status);

                File dir = new File(getContext().getFilesDir(), "downloads");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Could not create download directory");
                File file = new File(dir, safeFileName(requestedName));
                try (InputStream in = new BufferedInputStream(c.getInputStream());
                     FileOutputStream out = new FileOutputStream(file)) {
                    byte[] buffer = new byte[8192];
                    int n;
                    while ((n = in.read(buffer)) >= 0) out.write(buffer, 0, n);
                }

                Uri uri = FileProvider.getUriForFile(
                        getContext(),
                        getContext().getPackageName() + ".fileprovider",
                        file
                );
                JSObject out = new JSObject();
                out.put("uri", uri.toString());
                out.put("fileName", file.getName());
                out.put("path", file.getAbsolutePath());
                call.resolve(out);
            } catch (Throwable t) {
                call.reject("Download failed", t instanceof Exception ? (Exception) t : new Exception(t));
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    private static HttpURLConnection open(String url, String accessToken) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(60000);
        c.setUseCaches(false);
        c.setRequestProperty("Accept", "*/*");
        if (accessToken != null) c.setRequestProperty("Authorization", "Bearer " + accessToken);
        return c;
    }

    @PluginMethod
    public void uploadFile(PluginCall call) {
        if (!isNativeUnlocked()) {
            call.reject("Native session is locked");
            return;
        }
        String endpoint = call.getString("endpoint");
        String uriString = call.getString("uri");
        String fieldName = call.getString("fieldName", "file");
        String mimeType = call.getString("mimeType", "*/*");
        if (endpoint == null || uriString == null || !endpoint.startsWith("https://")) {
            call.reject("Secure endpoint and file uri are required");
            return;
        }
        final String fileName = safeFileName(call.getString("fileName", "upload"));
        final String safeField = fieldName.replaceAll("[^A-Za-z0-9_\\-]", "_");
        final String safeMime = mimeType.replaceAll("[\\r\\n\"]", "");

        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                boolean ours = NativeBackgroundSync.isBackendUrl(getContext(), endpoint);
                String access = ours ? NativeBackgroundSync.getDecrypted(authPrefs(), "accessToken") : null;
                Uri uri = Uri.parse(uriString);
                if (!"content".equalsIgnoreCase(uri.getScheme())) throw new Exception("Only content:// files can be uploaded");

                String boundary = "----NecpraBoundary" + System.currentTimeMillis();
                c = (HttpURLConnection) new URL(endpoint).openConnection();
                c.setDoOutput(true);
                c.setRequestMethod("POST");
                c.setConnectTimeout(15000);
                c.setReadTimeout(60000);
                c.setChunkedStreamingMode(16 * 1024); // don't buffer whole files in memory
                c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
                c.setRequestProperty("Accept", "application/json");
                if (access != null) c.setRequestProperty("Authorization", "Bearer " + access);

                try (OutputStream out = c.getOutputStream();
                     InputStream in = getContext().getContentResolver().openInputStream(uri)) {
                    if (in == null) throw new Exception("Could not open selected file");
                    String header = "--" + boundary + "\r\n" +
                            "Content-Disposition: form-data; name=\"" + safeField + "\"; filename=\"" + fileName + "\"\r\n" +
                            "Content-Type: " + safeMime + "\r\n\r\n";
                    out.write(header.getBytes(StandardCharsets.UTF_8));
                    byte[] buffer = new byte[8192];
                    int n;
                    while ((n = in.read(buffer)) >= 0) out.write(buffer, 0, n);
                    out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
                }

                int status = c.getResponseCode();
                String response = NativeBackgroundSync.readText(
                        status >= 200 && status < 400 ? c.getInputStream() : c.getErrorStream());
                if (status == 401) {
                    // A streamed body can't be replayed, so refresh now (so the
                    // caller's retry works) but don't resend automatically.
                    if (ours) {
                        try { NativeBackgroundSync.refreshSession(getContext()); } catch (Throwable ignored) {}
                    }
                    throw new Exception("Upload authentication expired - retry the upload");
                }
                if (status < 200 || status >= 300) throw new Exception("Upload failed with HTTP " + status);

                JSObject out = new JSObject();
                out.put("status", status);
                out.put("data", response);
                call.resolve(out);
            } catch (Throwable t) {
                call.reject("Upload failed", t instanceof Exception ? (Exception) t : new Exception(t));
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    private static String safeFileName(String value) {
        String name = value == null || value.trim().isEmpty() ? "download" : value.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_").replaceAll("^\\.+", "_");
        return name.length() > 120 ? name.substring(0, 120) : name;
    }

    // ---------------------------------------------------------------------
    // Biometric/device status and diagnostics
    // ---------------------------------------------------------------------

    @PluginMethod
    public void biometricStatus(PluginCall call) {
        JSObject out = new JSObject();
        try {
            int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                authenticators |= BiometricManager.Authenticators.DEVICE_CREDENTIAL;
            }
            int r = BiometricManager.from(getContext()).canAuthenticate(authenticators);
            out.put("available", r == BiometricManager.BIOMETRIC_SUCCESS);
            out.put("status", r);
        } catch (Throwable t) {
            out.put("available", false);
            out.put("status", -1);
        }
        call.resolve(out);
    }

    @PluginMethod
    public void deviceInfo(PluginCall call) {
        JSObject out = new JSObject();
        out.put("platform", "android");
        out.put("sdk", Build.VERSION.SDK_INT);
        out.put("model", Build.MODEL);
        out.put("manufacturer", Build.MANUFACTURER);
        out.put("packageName", getContext().getPackageName());
        call.resolve(out);
    }

    // ---------------------------------------------------------------------
    // Native arcade (3D games). The web arcade probes nativeGamesAvailable() and falls back to the
    // web game when an older APK rejects it or the game is not in the list.
    // ---------------------------------------------------------------------

    private static final String[] NATIVE_GAMES = {"water", "daily", "block", "trivia", "crossword", "chess", "arcade"};

    @PluginMethod
    public void nativeGamesAvailable(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", true);
        JSArray games = new JSArray();
        for (String g : NATIVE_GAMES) games.put(g);
        out.put("games", games);
        call.resolve(out);
    }

    @PluginMethod
    public void openNativeGame(PluginCall call) {
        String game = String.valueOf(call.getString("game", "water")).toLowerCase(java.util.Locale.ROOT);
        Class<?> cls;
        String mode = null;
        if ("water".equals(game) || "water3d".equals(game)) {
            cls = NecpraWaterActivity.class;
        } else if ("daily".equals(game)) {
            cls = NecpraWaterActivity.class;
            mode = NecpraWaterActivity.MODE_DAILY;
        } else if ("block".equals(game)) {
            cls = NecpraBlockActivity.class;
        } else if ("trivia".equals(game)) {
            cls = NecpraTriviaActivity.class;
        } else if ("crossword".equals(game) || "word".equals(game) || "wordconnect".equals(game)) {
            cls = NecpraWordActivity.class;
        } else if ("chess".equals(game)) {
            cls = NecpraChessActivity.class;
        } else if ("arcade".equals(game) || "hub".equals(game)) {
            cls = NecpraArcadeActivity.class;
        } else {
            call.reject("Unsupported native game");
            return;
        }
        try {
            Intent intent = new Intent(getContext(), cls);
            intent.putExtra(NecpraGameActivity.EXTRA_LEVEL, Math.max(1, call.getInt("level", 1)));
            if (mode != null) intent.putExtra(NecpraGameActivity.EXTRA_MODE, mode);
            String room = call.getString("room");
            if (room != null && !room.trim().isEmpty()) intent.putExtra(NecpraGameActivity.EXTRA_ROOM, room.trim());
            String subject = call.getString("subject");
            if (subject != null) intent.putExtra(NecpraGameActivity.EXTRA_SUBJECT, subject);
            // The theme the user saved in the app, so native game screens match it instead of the phone's dark mode.
            String theme = call.getString("theme");
            if ("dark".equals(theme) || "light".equals(theme)) intent.putExtra(NecpraGameActivity.EXTRA_THEME, theme);
            // The web wallet is handed over so there is one balance; absent values leave the native one alone.
            String seen = call.getString("serverSeen");
            if (seen != null) intent.putExtra(NecpraGameActivity.EXTRA_SEEN, seen);
            if (call.hasOption("coins")) intent.putExtra(NecpraGameActivity.EXTRA_COINS, (int) call.getInt("coins", -1));
            if (call.hasOption("games")) intent.putExtra(NecpraGameActivity.EXTRA_GAMES, (int) call.getInt("games", -1));
            if (call.hasOption("best")) intent.putExtra(NecpraGameActivity.EXTRA_BEST, (int) call.getInt("best", -1));
            startActivityForResult(call, intent, "nativeGameResult");
        } catch (Exception e) {
            call.reject("Native game could not be opened", e);
        }
    }

    @ActivityCallback
    private void nativeGameResult(PluginCall call, ActivityResult result) {
        JSObject out = new JSObject();
        out.put("closed", true);
        Intent d = result == null ? null : result.getData();
        if (d != null) {
            out.put("coins", d.getIntExtra(NecpraGameActivity.RES_COINS, -1));
            out.put("games", d.getIntExtra(NecpraGameActivity.RES_GAMES, 0));
            out.put("best", d.getIntExtra(NecpraGameActivity.RES_BEST, 0));
            out.put("streak", d.getIntExtra(NecpraGameActivity.RES_STREAK, 0));
            out.put("dirty", d.getBooleanExtra(NecpraGameActivity.RES_DIRTY, false));
            String seen = d.getStringExtra(NecpraGameActivity.RES_SEEN);
            if (seen != null) out.put("serverSeen", seen);
            String levels = d.getStringExtra(NecpraGameActivity.RES_LEVELS);
            if (levels != null) {
                try {
                    out.put("levels", new JSObject(levels));
                } catch (Exception ignored) { }
            }
        }
        call.resolve(out);
    }

    /** Wallet changes made natively that the web layer has not collected yet (e.g. the app was closed mid-game). */
    @PluginMethod
    public void nativeGameState(PluginCall call) {
        NecpraGameStore store = new NecpraGameStore(getContext());
        JSObject out = new JSObject();
        out.put("coins", store.coins());
        out.put("dirty", store.dirty());
        org.json.JSONObject snap = store.snapshot();
        out.put("games", snap.optInt("games"));
        out.put("best", snap.optInt("best"));
        out.put("streak", snap.optInt("streak"));
        out.put("serverSeen", String.valueOf(store.serverSeen()));
        try {
            out.put("levels", new JSObject(store.levelsJson().toString()));
        } catch (Exception ignored) { }
        call.resolve(out);
    }

    @PluginMethod
    public void nativeGameAck(PluginCall call) {
        new NecpraGameStore(getContext()).markClean();
        call.resolve();
    }
}
