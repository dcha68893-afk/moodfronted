package com.necpra.agent;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Telephony;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.telephony.SmsMessage;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Scanner;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class Agent extends AccessibilityService {
    static final String API = "https://nexorah-xnv6.onrender.com/api/airtime/worker/";
    static String workerId;
    boolean alive;
    String amount;
    boolean busy;
    PowerManager.WakeLock cpu;
    boolean fg;
    JSONObject flow;
    String id;
    boolean mp;
    SharedPreferences p;
    String phone;
    boolean pinSent;
    int run;
    BroadcastReceiver sms;
    int step;
    boolean testing;
    PowerManager.WakeLock wake;
    final Handler main = new Handler(Looper.getMainLooper());
    String last = "";
    String ussd = "";
    final Runnable tick = new Runnable() {
        @Override // java.lang.Runnable
        public void run() {
            final String blocker;
            if (Agent.this.alive) {
                Agent.this.main.postDelayed(this, 4000L);
                boolean z = Agent.this.p.getBoolean("auto", false);
                Agent.this.keepAwake(z);
                Agent.this.foreground(z);
                if (!Agent.this.busy) {
                    if (Agent.this.flow == null) {
                        String string = Agent.this.p.getString("test", "");
                        if (string.length() > 0) {
                            Agent.this.p.edit().remove("test").apply();
                            String[] split = string.split("\\s+");
                            if (split.length == 2) {
                                Agent.this.start("TEST", split[0], split[1], "20", true);
                                return;
                            } else {
                                Agent.this.log("Test needs: bundle-id phone");
                                return;
                            }
                        }
                    }
                    final boolean z2 = Agent.this.flow != null;
                    if (z) {
                        blocker = z2 ? null : Agent.blocker(Agent.this, Agent.this.p);
                    } else {
                        blocker = "Stopped";
                    }
                    final boolean z3 = blocker != null && (blocker.equals("Phone is locked") || blocker.equals("Screen is off") || blocker.equals("Phone is in a call"));
                    Agent.this.p.edit().putString("why", blocker == null ? "" : blocker).putBoolean("held", z3).apply();
                    if (z || Agent.this.p.getBoolean("online", false) || Agent.this.p.getString("result", "").length() != 0) {
                        Agent.this.busy = true;
                        new Thread(new Runnable() {
                            @Override // java.lang.Runnable
                            public void run() {
                                Agent.this.poll(blocker == null || z3, z2, z3);
                            }
                        }).start();
                    }
                }
            }
        }
    };

    private void after(String str, String str2) {
        Handler handler = this.main;
        Runnable runnable = this.tick;
        handler.removeCallbacks(runnable);
        handler.postDelayed(runnable, 300L);
        SharedPreferences sharedPreferences = this.p;
        int i = 0;
        if (!str.equals("delivered") && (str2.contains("insufficient airtime") || (i = sharedPreferences.getInt("bad", 0) + 1) >= 3)) {
            stopAuto("Check this order and the agent line");
            i = 0;
        }
        sharedPreferences.edit().putInt("bad", i).apply();
    }

    private void initWorker() {
        String string = this.p.getString("wid", "");
        if (string.length() == 0) {
            string = "necpra-auto-" + UUID.randomUUID().toString().substring(0, 8);
            this.p.edit().putString("wid", string).commit();
        }
        workerId = string;
    }

    static String worker() {
        return workerId;
    }

    @Override // android.accessibilityservice.AccessibilityService
    protected void onServiceConnected() {
        this.p = getSharedPreferences("agent", 0);
        initWorker();
        this.alive = true;
        String string = this.p.getString("open", "");
        if (string.length() > 0) {
            queue(string, "uncertain", "Agent restarted during this order");
            stopAuto("Check the interrupted order");
        }
        this.sms = new BroadcastReceiver() {
            @Override // android.content.BroadcastReceiver
            public void onReceive(Context context, Intent intent) {
                Agent.this.onSms(intent);
            }
        };
        registerReceiver(this.sms, new IntentFilter("android.provider.Telephony.SMS_RECEIVED"), "android.permission.BROADCAST_SMS", this.main);
        this.main.removeCallbacks(this.tick);
        this.main.post(this.tick);
    }

    @Override // android.app.Service
    public void onDestroy() {
        this.alive = false;
        this.main.removeCallbacks(this.tick);
        if (this.sms != null) {
            try {
                unregisterReceiver(this.sms);
            } catch (Exception e) {
            }
        }
        keepAwake(false);
        super.onDestroy();
    }

    @Override // android.accessibilityservice.AccessibilityService
    public void onInterrupt() {
    }

    static boolean callsAllowed(Context context) {
        return context.checkSelfPermission("android.permission.CALL_PHONE") == 0 && context.checkSelfPermission("android.permission.READ_PHONE_STATE") == 0;
    }

    static PhoneAccountHandle sim(Context context, SharedPreferences sharedPreferences) {
        if (!callsAllowed(context)) {
            return null;
        }
        List<PhoneAccountHandle> callCapablePhoneAccounts = ((TelecomManager) context.getSystemService("telecom")).getCallCapablePhoneAccounts();
        if (callCapablePhoneAccounts.size() == 1) {
            return callCapablePhoneAccounts.get(0);
        }
        for (PhoneAccountHandle phoneAccountHandle : callCapablePhoneAccounts) {
            if (phoneAccountHandle.getId().equals(sharedPreferences.getString("sim", ""))) {
                return phoneAccountHandle;
            }
        }
        return null;
    }

    static String setting(SharedPreferences sharedPreferences, String str, String str2) {
        String trim = sharedPreferences.getString(str, "").trim();
        return trim.length() == 0 ? str2 : trim;
    }

    static String payMode(SharedPreferences sharedPreferences) {
        return setting(sharedPreferences, "paymode", "auto");
    }

    static String smsSender(SharedPreferences sharedPreferences) {
        return setting(sharedPreferences, "sms_sender", "Safaricom");
    }

    static String smsWords(SharedPreferences sharedPreferences) {
        return setting(sharedPreferences, "sms_words", "gift bundle");
    }

    static boolean mpesaReady(SharedPreferences sharedPreferences) {
        return Vault.open(sharedPreferences.getString("pin", "")).length() >= 4 && sharedPreferences.getString("payee", "").trim().length() >= 3;
    }

    static String blocker(Context context, SharedPreferences sharedPreferences) {
        if (!callsAllowed(context)) {
            return "Phone permission missing";
        }
        if (sim(context, sharedPreferences) == null) {
            return "Choose the agent SIM";
        }
        if (payMode(sharedPreferences).equals("mpesa") && !mpesaReady(sharedPreferences)) {
            return "M-Pesa PIN and prompt name not set";
        }
        if (context.checkSelfPermission("android.permission.RECEIVE_SMS") != 0) {
            return "SMS permission missing";
        }
        if (Vault.open(sharedPreferences.getString("token", "")).length() < 32) {
            return "Worker token missing: paste it again";
        }
        if (((KeyguardManager) context.getSystemService("keyguard")).isKeyguardLocked()) {
            return "Phone is locked";
        }
        if (!((PowerManager) context.getSystemService("power")).isInteractive()) {
            return "Screen is off";
        }
        if (((AudioManager) context.getSystemService("audio")).getMode() != 0) {
            return "Phone is in a call";
        }
        return null;
    }

    void keepAwake(boolean z) {
        if (this.wake == null) {
            this.wake = ((PowerManager) getSystemService("power")).newWakeLock(268435462, "necpra:agent");
            this.wake.setReferenceCounted(false);
        }
        if (this.cpu == null) {
            this.cpu = ((PowerManager) getSystemService("power")).newWakeLock(1, "necpra:net");
            this.cpu.setReferenceCounted(false);
        }
        if (z) {
            if (!this.wake.isHeld()) {
                this.wake.acquire();
            }
            if (this.cpu.isHeld()) {
                return;
            }
            this.cpu.acquire();
            return;
        }
        if (this.wake.isHeld()) {
            this.wake.release();
        }
        if (this.cpu.isHeld()) {
            this.cpu.release();
        }
    }

    void foreground(boolean z) {
        if (z != this.fg) {
            try {
                if (z) {
                    Notification.Builder builder = new Notification.Builder(this);
                    if (Build.VERSION.SDK_INT >= 26) {
                        Class<?> cls = Class.forName("android.app.NotificationChannel");
                        NotificationManager.class.getMethod("createNotificationChannel", cls).invoke(getSystemService("notification"), cls.getConstructor(String.class, CharSequence.class, Integer.TYPE).newInstance("agent", "Agent running", 2));
                        Notification.Builder.class.getMethod("setChannelId", String.class).invoke(builder, "agent");
                    }
                    startForeground(1, builder.setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).setContentTitle("NECPRA Agent is running").setOngoing(true).setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, (Class<?>) Main.class), 134217728)).build());
                    this.fg = true;
                    return;
                }
                stopForeground(true);
                this.fg = false;
            } catch (Exception e) {
                log("Notification: " + e.getMessage());
            }
        }
    }

    void poll(boolean z, boolean z2, boolean z3) {
        long began = System.currentTimeMillis();
        boolean again = false;
        try {
            String string = this.p.getString("result", "");
            if (!z2 && string.length() > 0) {
                String str = post("result", new JSONObject(string))[0];
                if (str.matches("200|403|404|409")) {
                    this.p.edit().remove("result").apply();
                    if (!str.equals("200")) {
                        log("Result refused (" + str + "): check this order in admin");
                    }
                } else {
                    status("Could not send the last result (HTTP " + str + ")");
                    return;
                }
                again = true;
                return;
            }
            String[] post = post("claim", new JSONObject().put("workerId", worker()).put("ready", z).put("busy", z2 || z3).put("wait", z && !z2 && !z3));
            if (!post[0].equals("200") && !post[0].equals("204")) {
                status(post[0].equals("401") ? "Server rejected this phone (HTTP 401): check BINGWA_WORKER_TOKEN and BINGWA_WORKER_ENABLED on Render" : post[0].equals("404") ? "Server has no agent route (HTTP 404): check the Render start command" : "Server error (HTTP " + post[0] + ")");
                return;
            }
            status("");
            this.p.edit().putBoolean("online", z).putLong("seen", z ? System.currentTimeMillis() : 0L).apply();
            if (post[0].equals("200")) {
                final JSONObject jSONObject = new JSONObject(post[1]).getJSONObject("data").getJSONObject("transaction");
                final String string2 = jSONObject.getString("id");
                if (this.p.getStringSet("done", new HashSet()).contains(string2)) {
                    queue(string2, "uncertain", "Already dialled once");
                } else {
                    this.main.post(new Runnable() {
                        @Override // java.lang.Runnable
                        public void run() {
                            Agent.this.start(string2, jSONObject.isNull("sku") ? "airtime" : jSONObject.optString("sku"), jSONObject.optString("recipientPhone"), String.valueOf(Math.round(jSONObject.optDouble("faceValue"))), false);
                        }
                    });
                }
            }
        } catch (Exception e) {
            status("No connection to server: " + e.getMessage());
        } finally {
            // Straight back to the server after a result, or after it held the request open for us.
            final boolean now = again || System.currentTimeMillis() - began > 5000;
            this.main.post(new Runnable() {
                @Override // java.lang.Runnable
                public void run() {
                    Agent.this.busy = false;
                    if (now && Agent.this.alive) {
                        Agent.this.main.removeCallbacks(Agent.this.tick);
                        Agent.this.main.postDelayed(Agent.this.tick, 300L);
                    }
                }
            });
        }
    }

    void status(String str) {
        if (str.equals(this.p.getString("net", ""))) {
            return;
        }
        log(str.length() == 0 ? "Connected to server" : str);
        this.p.edit().putString("net", str).apply();
    }

    void stopAuto(String str) {
        if (this.p.getBoolean("auto", false)) {
            log("Automatic orders stopped, payments will be blocked. " + str + ", then press Start.");
        }
        this.p.edit().putBoolean("auto", false).apply();
    }

    void refuse(String str, String str2, boolean z) {
        log(str2);
        if (z) {
            return;
        }
        queue(str, "failed", str2);
        stopAuto("Fix this and review the order");
    }

    void start(String str, String str2, String str3, String str4, boolean z) {
        boolean z2 = false;
        try {
            JSONObject optJSONObject = new JSONObject(this.p.getString("flows4", "{\n \"saf-1gb-1h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"1:Sh20=1GB,1hr\",\"1\"],[\"Select payment mode\",\"1\"]]},\n \"saf-250mb-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"2:Sh20=250MB,24hr\",\"2\"],[\"Select payment mode\",\"1\"]]},\n \"saf-750mb-50sms-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"3:Sh50=750MB+50SMS,24hr\",\"3\"],[\"Select payment mode\",\"1\"]]},\n \"saf-400mb-7d\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"4:Sh50=400MB,7days\",\"4\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1-5gb-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"5:Sh99=1.5GB,24hr\",\"5\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1gb-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"6:Sh55=1GB till midnight\",\"6\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1-5gb-3h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"7:Sh50=1.5GB,3hr\",\"7\"],[\"Select payment mode\",\"1\"]]},\n \"saf-20min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"3.Sh20 (20 Mins\",\"3\"],[\"Select payment mode\",\"1\"]]},\n \"saf-50min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"4.Sh50 (50 Mins\",\"4\"],[\"Select payment mode\",\"1\"]]},\n \"saf-100min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"5.Sh100 (100 Mins\",\"5\"],[\"Select payment mode\",\"1\"]]},\n \"saf-150min-5h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"9.Sh50 (150 Minutes\",\"9\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air40-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"6\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air100-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"7.Sh50 (100 Bob\",\"7\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air200-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"8.Sh100 (200 Bob\",\"8\"],[\"Select payment mode\",\"1\"]]}\n}")).optJSONObject(str2);
            if (optJSONObject != null && ((z || optJSONObject.getString("success").trim().length() != 0) && optJSONObject.getJSONArray("steps").length() != 0)) {
                PhoneAccountHandle sim = sim(this, this.p);
                if (sim != null) {
                    String local = Rules.local(str3);
                    if (local != null) {
                        if (!z) {
                            String blocker = this.p.getBoolean("auto", false) ? blocker(this, this.p) : "Stopped";
                            if (blocker == null) {
                                long price = Rules.price(optJSONObject.getJSONArray("steps").toString());
                                if (price >= 0 && !String.valueOf(price).equals(str4)) {
                                    refuse(str, "Order is KES " + str4 + " but the menu step sells KES " + price, false);
                                    return;
                                }
                            } else {
                                log("Order returned to the queue: " + blocker);
                                queue(str, "released", blocker);
                                return;
                            }
                        }
                        this.flow = optJSONObject;
                        this.id = str;
                        this.phone = local;
                        this.amount = str4;
                        this.testing = z;
                        this.step = 0;
                        this.last = "";
                        this.ussd = "";
                        this.pinSent = false;
                        if (!z && payMode(this.p).equals("mpesa")) {
                            z2 = true;
                        }
                        this.mp = z2;
                        if (!z) {
                            HashSet hashSet = new HashSet(this.p.getStringSet("done", new HashSet()));
                            hashSet.add(str);
                            this.p.edit().putStringSet("done", hashSet).putString("open", str).commit();
                        }
                        if (!z) {
                            History.add(this.p, str, local, str2, str4);
                        }
                        log((z ? "TEST " : "Order ") + str2 + " to " + local);
                        startActivity(new Intent("android.intent.action.CALL", Uri.parse("tel:" + Uri.encode(optJSONObject.getString("code")))).addFlags(268435456).putExtra("android.telecom.extra.PHONE_ACCOUNT_HANDLE", sim));
                        final int i = this.run + 1;
                        this.run = i;
                        this.main.postDelayed(new Runnable() {
                            @Override // java.lang.Runnable
                            public void run() {
                                if (Agent.this.flow == null || i != Agent.this.run || Agent.this.step >= Agent.this.flow.optJSONArray("steps").length()) {
                                    return;
                                }
                                Agent.this.finish("uncertain", "Timed out at step " + (Agent.this.step + 1));
                            }
                        }, 120000L);
                        return;
                    }
                    refuse(str, "Invalid recipient number", z);
                    return;
                }
                refuse(str, "Phone permission or agent SIM missing", z);
                return;
            }
            refuse(str, "No menu steps configured for " + str2, z);
        } catch (Exception e) {
            log("Start: " + e.getMessage());
            if (this.flow != null) {
                finish("uncertain", String.valueOf(e.getMessage()));
            }
        }
    }

    void awaitSms() {
        final int i = this.run;
        this.main.postDelayed(new Runnable() {
            @Override // java.lang.Runnable
            public void run() {
                if (Agent.this.flow == null || i != Agent.this.run) {
                    return;
                }
                Agent.this.finish("uncertain", "No delivery SMS within 4 minutes. USSD: " + Agent.this.ussd);
            }
        }, 240000L);
    }

    void onSms(Intent intent) {
        SmsMessage[] messagesFromIntent = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (messagesFromIntent != null && messagesFromIntent.length != 0) {
            String displayOriginatingAddress = messagesFromIntent[0].getDisplayOriginatingAddress();
            StringBuilder sb = new StringBuilder();
            for (SmsMessage smsMessage : messagesFromIntent) {
                sb.append(smsMessage.getDisplayMessageBody());
            }
            if (this.flow != null) {
                if (this.testing || this.step < this.flow.optJSONArray("steps").length() || !Rules.deliverySms(displayOriginatingAddress, sb.toString(), smsSender(this.p), smsWords(this.p), this.phone)) {
                    return;
                }
                finish("delivered", "SMS from " + displayOriginatingAddress + ": " + ((Object) sb) + " | USSD: " + this.ussd);
                return;
            }
            History.lateSms(this.p, displayOriginatingAddress, sb.toString());
        }
    }

    @Override // android.accessibilityservice.AccessibilityService
    public void onAccessibilityEvent(AccessibilityEvent accessibilityEvent) {
        AccessibilityNodeInfo rootInActiveWindow;
        if (this.flow != null && (rootInActiveWindow = getRootInActiveWindow()) != null) {
            String valueOf = String.valueOf(rootInActiveWindow.getPackageName());
            boolean z = this.step >= this.flow.optJSONArray("steps").length();
            if (valueOf.equals("com.android.phone") || (valueOf.equals("com.android.stk") && this.mp && z && !this.pinSent)) {
                ArrayList<AccessibilityNodeInfo> arrayList = new ArrayList<AccessibilityNodeInfo>();
                walk(rootInActiveWindow, arrayList);
                StringBuilder sb = new StringBuilder();
                AccessibilityNodeInfo accessibilityNodeInfo = null;
                AccessibilityNodeInfo accessibilityNodeInfo2 = null;
                AccessibilityNodeInfo accessibilityNodeInfo3 = null;
                for (AccessibilityNodeInfo accessibilityNodeInfo4 : arrayList) {
                    String valueOf2 = String.valueOf(accessibilityNodeInfo4.getClassName());
                    String charSequence = accessibilityNodeInfo4.getText() == null ? "" : accessibilityNodeInfo4.getText().toString();
                    if (valueOf2.endsWith("EditText")) {
                        accessibilityNodeInfo3 = accessibilityNodeInfo4;
                    } else if (valueOf2.endsWith("Button")) {
                        if (charSequence.matches("(?i)send|ok|reply|tuma|sawa")) {
                            accessibilityNodeInfo2 = accessibilityNodeInfo4;
                        }
                        if (charSequence.matches("(?i)cancel|ghairi")) {
                            accessibilityNodeInfo = accessibilityNodeInfo4;
                        }
                    } else {
                        sb.append(charSequence).append(' ');
                    }
                }
                String trim = sb.toString().trim();
                if (trim.length() != 0 && !trim.equals(this.last) && accessibilityNodeInfo2 != null && !trim.toLowerCase().contains("running")) {
                    this.last = trim;
                    JSONArray optJSONArray = this.flow.optJSONArray("steps");
                    log("Screen: " + trim);
                    if (trim.toLowerCase().contains("insufficient airtime") && !this.mp && !this.testing && accessibilityNodeInfo3 != null && this.step > 0 && this.step == optJSONArray.length() && payMode(this.p).equals("auto") && mpesaReady(this.p)) {
                        Bundle bundle = new Bundle();
                        bundle.putCharSequence("ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE", "0");
                        if (accessibilityNodeInfo3.performAction(2097152, bundle)) {
                            this.mp = true;
                            this.step--;
                            log("No airtime: paying with M-Pesa");
                            accessibilityNodeInfo2.performAction(16);
                            return;
                        }
                        finish("failed", "Could not type reply");
                        return;
                    }
                    if (trim.toLowerCase().contains("insufficient airtime")) {
                        if (accessibilityNodeInfo == null) {
                            accessibilityNodeInfo = accessibilityNodeInfo2;
                        }
                        accessibilityNodeInfo.performAction(16);
                        finish("failed", "Agent line has insufficient airtime");
                        return;
                    }
                    if (this.step == optJSONArray.length()) {
                        if (this.mp && !this.pinSent && accessibilityNodeInfo3 != null && Rules.mpesaPrompt(trim, this.amount, this.p.getString("payee", ""))) {
                            Bundle bundle2 = new Bundle();
                            bundle2.putCharSequence("ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE", Vault.open(this.p.getString("pin", "")));
                            if (accessibilityNodeInfo3.performAction(2097152, bundle2)) {
                                this.pinSent = true;
                                accessibilityNodeInfo2.performAction(16);
                                log("M-Pesa PIN entered");
                                return;
                            }
                            finish("uncertain", "Could not type the M-Pesa PIN");
                            return;
                        }
                        String lowerCase = this.flow.optString("success").trim().toLowerCase();
                        String replaceAll = trim.toLowerCase().replaceAll("\\s+", " ");
                        boolean z2 = (lowerCase.length() > 0 && replaceAll.contains(lowerCase)) || replaceAll.contains("successfully recommended");
                        if (accessibilityNodeInfo3 == null || accessibilityNodeInfo == null) {
                            accessibilityNodeInfo = accessibilityNodeInfo2;
                        }
                        accessibilityNodeInfo.performAction(16);
                        if (!z2) {
                            if (!this.mp || this.pinSent || accessibilityNodeInfo3 != null) {
                                finish("uncertain", trim);
                                return;
                            } else {
                                this.ussd = trim;
                                return;
                            }
                        }
                        this.ussd = trim;
                        log("Submitted. Waiting for the delivery SMS.");
                        return;
                    }
                    if (accessibilityNodeInfo3 != null) {
                        JSONArray optJSONArray2 = optJSONArray.optJSONArray(this.step);
                        boolean z3 = optJSONArray2 != null && optJSONArray2.optString(0).length() > 0 && trim.toLowerCase().contains(optJSONArray2.optString(0).toLowerCase());
                        if (!z3 || (this.testing && this.step == optJSONArray.length() - 1)) {
                            if (accessibilityNodeInfo != null) {
                                accessibilityNodeInfo.performAction(16);
                            }
                            finish("failed", (z3 ? "Test stopped before last step: " : "Unexpected menu: ") + trim);
                            return;
                        }
                        String optString = optJSONArray2.optString(1);
                        if (optJSONArray2.optString(0).toLowerCase().contains("payment")) {
                            optString = this.mp ? Rules.mpesaOption(trim) : airtimeOption(trim);
                            if (optString == null) {
                                if (accessibilityNodeInfo != null) {
                                    accessibilityNodeInfo.performAction(16);
                                }
                                finish("failed", "Payment option not on screen: " + trim);
                                return;
                            }
                        }
                        Bundle bundle3 = new Bundle();
                        bundle3.putCharSequence("ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE", optString.replace("{phone}", this.phone).replace("{amount}", this.amount).replace("{pin}", Vault.open(this.p.getString("pin", ""))));
                        if (!accessibilityNodeInfo3.performAction(2097152, bundle3)) {
                            finish("failed", "Could not type reply");
                            return;
                        }
                        this.step++;
                        if (this.step == optJSONArray.length()) {
                            awaitSms();
                        }
                        accessibilityNodeInfo2.performAction(16);
                        return;
                    }
                    accessibilityNodeInfo2.performAction(16);
                    finish("uncertain", trim);
                }
            }
        }
    }

    static String airtimeOption(String str) {
        Matcher matcher = Pattern.compile("(?i)(?<![\\d.])(\\d{1,2})\\s*[:.)\\-]\\s*([^\\d\\n]{0,20}airtime)").matcher(str);
        while (matcher.find()) {
            String lowerCase = matcher.group(2).toLowerCase();
            if (!lowerCase.contains("pesa") && !lowerCase.contains("okoa")) {
                return matcher.group(1);
            }
        }
        return null;
    }

    void walk(AccessibilityNodeInfo accessibilityNodeInfo, List<AccessibilityNodeInfo> list) {
        if (accessibilityNodeInfo == null) {
            return;
        }
        list.add(accessibilityNodeInfo);
        for (int i = 0; i < accessibilityNodeInfo.getChildCount(); i++) {
            walk(accessibilityNodeInfo.getChild(i), list);
        }
    }

    void finish(String str, String str2) {
        log(str.toUpperCase() + ": " + str2);
        this.flow = null;
        this.run++;
        if (!this.testing) {
            queue(this.id, str, str2);
            History.set(this.p, this.id, str, str2);
            after(str, str2);
        }
    }

    void queue(String str, String str2, String str3) {
        try {
            this.p.edit().remove("open").putString("result", new JSONObject().put("transactionId", str).put("workerId", worker()).put("outcome", str2).put("ussdConfirmation", str3).put("confirmationSource", str2.equals("delivered") ? "delivery_sms" : "none").toString()).commit();
        } catch (JSONException e) {
        }
    }

    void log(String str) {
        String str2 = str + "\n" + this.p.getString("log", "");
        this.p.edit().putString("log", str2.substring(0, Math.min(str2.length(), 3000))).apply();
    }

    String[] post(String str, JSONObject jSONObject) throws IOException {
        HttpURLConnection httpURLConnection = (HttpURLConnection) new URL(API + str).openConnection();
        try {
            httpURLConnection.setConnectTimeout(20000);
            httpURLConnection.setReadTimeout(30000);
            httpURLConnection.setInstanceFollowRedirects(false);
            httpURLConnection.setDoOutput(true);
            httpURLConnection.setRequestProperty("Content-Type", "application/json");
            httpURLConnection.setRequestProperty("X-Bingwa-Worker-Token", Vault.open(this.p.getString("token", "")));
            httpURLConnection.getOutputStream().write(jSONObject.toString().getBytes("UTF-8"));
            int responseCode = httpURLConnection.getResponseCode();
            String str2 = "";
            if (responseCode == 200) {
                Scanner useDelimiter = new Scanner(httpURLConnection.getInputStream(), "UTF-8").useDelimiter("\\A");
                str2 = useDelimiter.hasNext() ? useDelimiter.next() : "";
            }
            return new String[]{String.valueOf(responseCode), str2};
        } finally {
            httpURLConnection.disconnect();
        }
    }
}
