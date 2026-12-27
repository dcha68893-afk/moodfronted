package com.necpra.agent;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.KeyguardManager;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.provider.Settings;
import android.telecom.PhoneAccount;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.SpinnerAdapter;
import android.widget.TextView;
import android.widget.Toast;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class Main extends Activity {
    static final int BAD = -4971752;
    static final int BG = -788741;
    static final int BRAND = -15906911;
    static final String EXAMPLE = "{\n \"saf-1gb-1h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"1:Sh20=1GB,1hr\",\"1\"],[\"Select payment mode\",\"1\"]]},\n \"saf-250mb-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"2:Sh20=250MB,24hr\",\"2\"],[\"Select payment mode\",\"1\"]]},\n \"saf-750mb-50sms-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"3:Sh50=750MB+50SMS,24hr\",\"3\"],[\"Select payment mode\",\"1\"]]},\n \"saf-400mb-7d\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"4:Sh50=400MB,7days\",\"4\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1-5gb-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"5:Sh99=1.5GB,24hr\",\"5\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1gb-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"6:Sh55=1GB till midnight\",\"6\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1-5gb-3h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"7:Sh50=1.5GB,3hr\",\"7\"],[\"Select payment mode\",\"1\"]]},\n \"saf-20min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"3.Sh20 (20 Mins\",\"3\"],[\"Select payment mode\",\"1\"]]},\n \"saf-50min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"4.Sh50 (50 Mins\",\"4\"],[\"Select payment mode\",\"1\"]]},\n \"saf-100min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"5.Sh100 (100 Mins\",\"5\"],[\"Select payment mode\",\"1\"]]},\n \"saf-150min-5h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"9.Sh50 (150 Minutes\",\"9\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air40-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"6\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air100-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"7.Sh50 (100 Bob\",\"7\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air200-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"8.Sh100 (200 Bob\",\"8\"],[\"Select payment mode\",\"1\"]]}\n}";
    static final int GOOD = -16223165;
    static final int INK = -15261645;
    static final int LINE = -2563861;
    static final int MUTED = -10063739;
    static final int WARN = -6658304;
    Spinner bundle;
    EditText flows;
    TextView headline;
    TextView logView;
    TextView mainButton;
    LinearLayout orders;
    SharedPreferences p;
    TextView pageLabel;
    int pageNo;
    Spinner payPick;
    EditText payee;
    EditText phone;
    EditText pin;
    EditText search;
    Spinner simPick;
    EditText smsSender;
    EditText smsWords;
    TextView subline;
    EditText token;
    boolean unlocked;
    TextView queueView;
    long queueAt;
    boolean queueBusy;
    final List<String> sims = new ArrayList();
    String shown = "";
    TextView[] marks = new TextView[4];
    TextView[] actions = new TextView[4];
    final List<String> ids = new ArrayList();
    final Handler h = new Handler();
    final Runnable refresh = new Runnable() {
        @Override // java.lang.Runnable
        public void run() {
            Main.this.update();
            Main.this.loadQueue();
            Main.this.h.postDelayed(this, 2000L);
        }
    };

    @Override // android.app.Activity
    public void onCreate(Bundle bundle) {
        super.onCreate(bundle);
        this.p = getSharedPreferences("agent", 0);
        getWindow().addFlags(8192);
        getWindow().setStatusBarColor(BRAND);
        getWindow().setSoftInputMode(18);
        ScrollView scrollView = new ScrollView(this);
        scrollView.setBackgroundColor(BG);
        scrollView.setFillViewport(true);
        LinearLayout column = column();
        scrollView.addView(column);
        LinearLayout column2 = column();
        column2.setBackgroundColor(BRAND);
        column2.setPadding(dp(20), dp(22), dp(20), dp(22));
        text(column2, "NECPRA AGENT", 12, -855638017, true).setLetterSpacing(0.14f);
        this.headline = text(column2, "", 26, -1, true);
        space(this.headline, 6);
        this.subline = text(column2, "", 14, -419430401, false);
        space(this.subline, 4);
        column.addView(column2);
        LinearLayout column3 = column();
        column3.setPadding(dp(16), dp(4), dp(16), dp(24));
        column.addView(column3);
        this.mainButton = button(column3, "", true, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.toggle();
            }
        });
        this.queueView = text(card(column3, "Live queue", "Oldest paid order is delivered first."), "Waiting for the server\u2026", 15, INK, true);
        LinearLayout card = card(column3, "Phone setup", null);
        check(card, 0, "Phone calls allowed", new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.requestPermissions(new String[]{"android.permission.CALL_PHONE", "android.permission.READ_PHONE_STATE"}, 1);
            }
        });
        check(card, 1, "Agent turned on in Accessibility", new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.startActivity(new Intent("android.settings.ACCESSIBILITY_SETTINGS"));
            }
        });
        check(card, 2, "Worker token saved", new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.token.requestFocus();
            }
        });
        check(card, 3, "Delivery SMS allowed", new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.requestPermissions(new String[]{"android.permission.RECEIVE_SMS"}, 2);
            }
        });
        LinearLayout card2 = card(column3, "Delivery proof", "Copy these from a real Safaricom SMS received after a bundle was delivered. An order is successful only when that SMS names the customer's number.");
        this.smsSender = field(card2, "SMS sender name", "Exactly as shown on the SMS", 1);
        this.smsWords = field(card2, "Words that mean delivered", "A phrase from that SMS", 1);
        this.smsSender.setText(Agent.smsSender(this.p));
        this.smsWords.setText(Agent.smsWords(this.p));
        button(card2, "Save", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                if (Main.this.save()) {
                    Main.this.toast("Saved");
                }
            }
        });
        LinearLayout card3 = card(column3, "Agent SIM and payment", "Choose the SIM registered for Bingwa. M-Pesa is used only when the PIN and prompt name are saved.");
        label(card3, "Agent SIM");
        this.simPick = new Spinner(this);
        card3.addView(this.simPick, new LinearLayout.LayoutParams(-1, dp(48)));
        label(card3, "Pay bundles with");
        this.payPick = new Spinner(this);
        ArrayAdapter arrayAdapter = new ArrayAdapter(this, android.R.layout.simple_spinner_item, new String[]{"Airtime first, then M-Pesa", "Airtime only", "M-Pesa only"});
        arrayAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        this.payPick.setAdapter((SpinnerAdapter) arrayAdapter);
        this.payPick.setSelection(Arrays.asList("auto", "airtime", "mpesa").indexOf(Agent.payMode(this.p)));
        card3.addView(this.payPick, new LinearLayout.LayoutParams(-1, dp(48)));
        this.payee = field(card3, "Name shown on the M-Pesa PIN prompt", "For M-Pesa: copy it exactly", 1);
        this.payee.setText(this.p.getString("payee", ""));
        button(card3, "Save", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                if (Main.this.save()) {
                    Main.this.toast("Saved");
                }
            }
        });
        LinearLayout card4 = card(column3, "Connection", "Both are encrypted on this phone and never shown again.");
        this.token = field(card4, "Worker token (same as on Render)", "Paste token", 129);
        this.pin = field(card4, "M-Pesa PIN (only for M-Pesa payment)", "Leave empty if not needed", 18);
        button(card4, "Save", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                if (Main.this.save()) {
                    Main.this.toast("Saved");
                }
            }
        });
        LinearLayout card5 = card(column3, "Test a bundle", "Walks through the menu and stops before the last step, so nothing is bought.");
        label(card5, "Bundle");
        this.bundle = new Spinner(this);
        card5.addView(this.bundle, new LinearLayout.LayoutParams(-1, dp(48)));
        this.phone = field(card5, "Recipient number", "07XX XXX XXX", 3);
        button(card5, "Run test", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.runTest();
            }
        });
        LinearLayout card6 = card(column3, "Orders", "Tap an order to check proof or confirm it with the customer.");
        this.search = field(card6, "Search by customer number", "07XX XXX XXX", 3);
        this.search.addTextChangedListener(new TextWatcher() {
            @Override // android.text.TextWatcher
            public void afterTextChanged(Editable editable) {
            }

            @Override // android.text.TextWatcher
            public void beforeTextChanged(CharSequence charSequence, int i, int i2, int i3) {
            }

            @Override // android.text.TextWatcher
            public void onTextChanged(CharSequence charSequence, int i, int i2, int i3) {
                Main.this.pageNo = 0;
                Main.this.showOrders(true);
            }
        });
        this.orders = column();
        card6.addView(this.orders);
        this.pageLabel = text(card6, "", 13, MUTED, false);
        button(card6, "Older →", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.pageNo++;
                Main.this.showOrders(true);
            }
        });
        button(card6, "← Newer", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main main = Main.this;
                main.pageNo--;
                Main.this.showOrders(true);
            }
        });
        button(card(column3, "Keep running in background", "Allow this once so the phone does not close the agent to save battery."), "Allow background running", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.startActivity(new Intent("android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS"));
            }
        });
        this.logView = text(card(column3, "Latest messages", null), "", 13, INK, false);
        this.logView.setTextIsSelectable(true);
        this.logView.setLineSpacing(dp(3), 1.0f);
        LinearLayout card7 = card(column3, "Menu steps", "Change these only when Safaricom changes the menu wording.");
        final LinearLayout column4 = column();
        column4.setVisibility(8);
        final TextView button = button(card7, "Show menu steps", false, null);
        card7.addView(column4);
        this.flows = field(column4, "Steps per bundle (JSON)", "", 655361);
        this.flows.setTypeface(Typeface.MONOSPACE);
        this.flows.setTextSize(12.0f);
        this.flows.setHorizontallyScrolling(false);
        this.flows.setText(this.p.getString("flows4", EXAMPLE));
        button(column4, "Save menu steps", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                if (Main.this.save()) {
                    Main.this.loadBundles();
                    Main.this.toast("Menu steps saved");
                }
            }
        });
        button(column4, "Restore default steps", false, new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                Main.this.flows.setText(Main.EXAMPLE);
                Main.this.toast("Defaults restored. Press Save menu steps to keep them.");
            }
        });
        button.setOnClickListener(new View.OnClickListener() {
            @Override // android.view.View.OnClickListener
            public void onClick(View view) {
                boolean z = column4.getVisibility() != 0;
                column4.setVisibility(z ? 0 : 8);
                button.setText(z ? "Hide menu steps" : "Show menu steps");
            }
        });
        setContentView(scrollView);
        loadBundles();
    }

    @Override // android.app.Activity
    protected void onResume() {
        super.onResume();
        this.h.removeCallbacks(this.refresh);
        this.h.post(this.refresh);
    }

    @Override // android.app.Activity
    protected void onPause() {
        super.onPause();
        this.h.removeCallbacks(this.refresh);
    }

    /** Pending, processing and completed counts from the server, every 5 seconds while this screen is open. */
    void loadQueue() {
        if (this.queueBusy || System.currentTimeMillis() - this.queueAt < 5000) {
            return;
        }
        final String key = Vault.open(this.p.getString("token", ""));
        if (key.length() < 32) {
            this.queueView.setText("Save the worker token to see the queue.");
            return;
        }
        this.queueBusy = true;
        this.queueAt = System.currentTimeMillis();
        new Thread(new Runnable() {
            @Override
            public void run() {
                String shownText = "Cannot reach the server. Retrying\u2026";
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(Agent.API + "queue").openConnection();
                    try {
                        c.setConnectTimeout(20000);
                        c.setReadTimeout(30000);
                        c.setInstanceFollowRedirects(false);
                        c.setRequestProperty("X-Bingwa-Worker-Token", key);
                        if (c.getResponseCode() == 200) {
                            java.util.Scanner s = new java.util.Scanner(c.getInputStream(), "UTF-8").useDelimiter("\\A");
                            JSONObject n = new JSONObject(s.hasNext() ? s.next() : "").getJSONObject("data").getJSONObject("counts");
                            shownText = "Pending: " + n.optInt("pending") + "\nProcessing: " + n.optInt("processing")
                                    + "\nCompleted today: " + n.optInt("completed") + "\nNeeds review: " + n.optInt("needsReview");
                        }
                    } finally {
                        c.disconnect();
                    }
                } catch (Exception e) {
                }
                final String result = shownText;
                Main.this.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        Main.this.queueView.setText(result);
                        Main.this.queueBusy = false;
                    }
                });
            }
        }).start();
    }

    boolean callsAllowed() {
        return Agent.callsAllowed(this);
    }

    void loadSims() {
        if (this.sims.isEmpty() && callsAllowed()) {
            TelecomManager telecomManager = (TelecomManager) getSystemService("telecom");
            ArrayList arrayList = new ArrayList();
            for (PhoneAccountHandle phoneAccountHandle : telecomManager.getCallCapablePhoneAccounts()) {
                String str = "";
                try {
                    PhoneAccount phoneAccount = telecomManager.getPhoneAccount(phoneAccountHandle);
                    str = ((Object) phoneAccount.getLabel()) + (phoneAccount.getAddress() == null ? "" : " " + phoneAccount.getAddress().getSchemeSpecificPart());
                } catch (Exception e) {
                }
                this.sims.add(phoneAccountHandle.getId());
                arrayList.add("SIM " + this.sims.size() + "  " + str);
            }
            if (this.sims.size() > 1) {
                this.sims.add(0, "");
                arrayList.add(0, "Choose the agent SIM");
            }
            ArrayAdapter arrayAdapter = new ArrayAdapter(this, android.R.layout.simple_spinner_item, arrayList);
            arrayAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
            this.simPick.setAdapter((SpinnerAdapter) arrayAdapter);
            this.simPick.setSelection(Math.max(0, this.sims.indexOf(this.p.getString("sim", ""))));
        }
    }

    boolean serviceOn() {
        String string = Settings.Secure.getString(getContentResolver(), "enabled_accessibility_services");
        return string != null && (string.contains(new StringBuilder().append(getPackageName()).append("/.Agent").toString()) || string.contains(new StringBuilder().append(getPackageName()).append("/").append(Agent.class.getName()).toString()));
    }

    boolean tokenSaved() {
        return this.p.getString("token", "").length() > 0;
    }

    void update() {
        int i = MUTED;
        int i2 = BRAND;
        loadSims();
        boolean[] zArr = new boolean[4];
        zArr[0] = callsAllowed();
        zArr[1] = serviceOn();
        zArr[2] = tokenSaved();
        zArr[3] = checkSelfPermission("android.permission.RECEIVE_SMS") == 0;
        String[] strArr = {"Allow", "Turn on", "Add", "Allow"};
        int i3 = 0;
        int i4 = 0;
        while (i3 < 4) {
            this.marks[i3].setText(zArr[i3] ? "✓" : "!");
            this.marks[i3].setBackground(dot(zArr[i3] ? GOOD : WARN));
            this.actions[i3].setText(zArr[i3] ? "Done" : strArr[i3]);
            this.actions[i3].setTextColor(zArr[i3] ? MUTED : BRAND);
            this.actions[i3].setEnabled(!zArr[i3]);
            int i5 = !zArr[i3] ? i4 + 1 : i4;
            i3++;
            i4 = i5;
        }
        boolean z = this.p.getBoolean("auto", false);
        String string = this.p.getString("why", "");
        String string2 = this.p.getString("net", "");
        long currentTimeMillis = System.currentTimeMillis() - this.p.getLong("seen", 0L);
        if (!z) {
            this.headline.setText("Stopped");
            this.subline.setText(i4 > 0 ? "Finish phone setup below (" + i4 + " left)." : "Payments are blocked. Press Start to take paid orders.");
        } else if (i4 > 0) {
            this.headline.setText("Not working");
            this.subline.setText("Finish phone setup below (" + i4 + " left).");
        } else if (this.p.getBoolean("held", false)) {
            this.headline.setText("● Online, waiting");
            this.subline.setText(string + ". New orders wait until the phone is free.");
        } else if (string.length() > 0 && !string.equals("Stopped")) {
            this.headline.setText("Paused");
            this.subline.setText(string + ". Payments are blocked.");
        } else if (string2.length() > 0) {
            this.headline.setText("Not connected");
            this.subline.setText(string2);
        } else if (currentTimeMillis < 150000) {
            this.headline.setText("● Online");
            this.subline.setText("Server checked in " + (currentTimeMillis / 1000) + " s ago. Keep this phone charging on the agent SIM.");
        } else {
            this.headline.setText("Connecting…");
            this.subline.setText("Waiting for the server to answer.");
        }
        if (z) {
            getWindow().addFlags(128);
        } else {
            getWindow().clearFlags(128);
        }
        this.mainButton.setText(z ? "Stop automatic orders" : "Start automatic orders");
        TextView textView = this.mainButton;
        int i6 = z ? BAD : BRAND;
        if (z) {
            i2 = BAD;
        }
        textView.setBackground(ripple(box(i6, i2)));
        String trim = this.p.getString("log", "").trim();
        String[] split = trim.split("\n");
        StringBuilder sb = new StringBuilder();
        for (int i7 = 0; i7 < split.length && i7 < 4; i7++) {
            sb.append(split[i7]).append("\n\n");
        }
        this.logView.setText(trim.length() == 0 ? "Nothing yet." : sb.toString().trim());
        showOrders(false);
        TextView textView2 = this.logView;
        if (trim.length() != 0) {
            i = INK;
        }
        textView2.setTextColor(i);
    }

    void toggle() {
        if (!this.p.getBoolean("auto", false)) {
            if (save()) {
                if (callsAllowed() && serviceOn() && tokenSaved() && checkSelfPermission("android.permission.RECEIVE_SMS") == 0) {
                    try {
                        JSONObject jSONObject = new JSONObject(this.flows.getText().toString());
                        Iterator<String> keys = jSONObject.keys();
                        while (keys.hasNext()) {
                            String next = keys.next();
                            if (jSONObject.getJSONObject(next).optString("success").trim().length() == 0) {
                                toast("Not started: success words missing for " + next);
                                return;
                            }
                        }
                        this.p.edit().putBoolean("auto", true).putString("why", "").putString("net", "").putLong("seen", 0L).apply();
                        toast("Automatic orders on");
                        update();
                        return;
                    } catch (Exception e) {
                        toast("Not started: menu steps are invalid");
                        return;
                    }
                }
                toast("Not started: finish phone setup first");
                update();
                return;
            }
            return;
        }
        this.p.edit().putBoolean("auto", false).remove("test").apply();
        toast("Stopped");
        update();
    }

    void runTest() {
        String replaceAll = this.phone.getText().toString().replaceAll("[\\s-]", "");
        if (replaceAll.matches("0[17]\\d{8}")) {
            if (!this.ids.isEmpty()) {
                if (callsAllowed() && serviceOn()) {
                    if (save()) {
                        this.p.edit().putString("test", this.ids.get(this.bundle.getSelectedItemPosition()) + " " + replaceAll).apply();
                        toast("Test starts within 20 seconds");
                        return;
                    }
                    return;
                }
                toast("Allow calls and turn on the agent first");
                return;
            }
            toast("No bundles in menu steps");
            return;
        }
        this.phone.setError("Enter a number like 0712345678");
        this.phone.requestFocus();
    }

    void loadBundles() {
        this.ids.clear();
        ArrayList arrayList = new ArrayList();
        try {
            Iterator<String> keys = new JSONObject(this.p.getString("flows4", EXAMPLE)).keys();
            while (keys.hasNext()) {
                this.ids.add(keys.next());
            }
        } catch (Exception e) {
            toast("Saved menu steps are invalid");
        }
        Collections.sort(this.ids);
        Iterator<String> it = this.ids.iterator();
        while (it.hasNext()) {
            arrayList.add(it.next().replace("saf-", "").replace("1-5", "1.5").replace("air", "airtime ").replace("-", " "));
        }
        ArrayAdapter arrayAdapter = new ArrayAdapter(this, android.R.layout.simple_spinner_item, arrayList);
        arrayAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        this.bundle.setAdapter((SpinnerAdapter) arrayAdapter);
    }

    boolean save() {
        try {
            new JSONObject(this.flows.getText().toString());
            SharedPreferences.Editor putString = this.p.edit().putString("flows4", this.flows.getText().toString());
            if (this.token.length() > 0) {
                String trim = this.token.getText().toString().trim();
                if (trim.length() < 32) {
                    this.token.setError("The token has at least 32 characters");
                    return false;
                }
                putString.putString("token", Vault.seal(trim));
            }
            if (this.pin.length() > 0) {
                putString.putString("pin", Vault.seal(this.pin.getText().toString().trim()));
            }
            putString.putString("paymode", new String[]{"auto", "airtime", "mpesa"}[this.payPick.getSelectedItemPosition()]).putString("payee", this.payee.getText().toString().trim());
            if (!this.sims.isEmpty()) {
                putString.putString("sim", this.sims.get(Math.max(0, this.simPick.getSelectedItemPosition())));
            }
            putString.putString("sms_sender", this.smsSender.getText().toString().trim()).putString("sms_words", this.smsWords.getText().toString().trim());
            putString.apply();
            this.token.setText("");
            this.pin.setText("");
            update();
            return true;
        } catch (Exception e) {
            toast("Not saved: " + e.getMessage());
            return false;
        }
    }

    void showOrders(boolean z) {
        String string = this.p.getString("orders", "[]");
        String replaceAll = this.search.getText().toString().replaceAll("\\D", "");
        if (z || !string.equals(this.shown)) {
            this.shown = string;
            if (replaceAll.startsWith("254")) {
                replaceAll = "0" + replaceAll.substring(3);
            }
            ArrayList arrayList = new ArrayList();
            JSONArray all = History.all(this.p);
            for (int i = 0; i < all.length(); i++) {
                JSONObject optJSONObject = all.optJSONObject(i);
                if (optJSONObject.optString("phone").contains(replaceAll)) {
                    arrayList.add(optJSONObject);
                }
            }
            int max = Math.max(1, (arrayList.size() + 4) / 5);
            this.pageNo = Math.max(0, Math.min(this.pageNo, max - 1));
            this.orders.removeAllViews();
            int i2 = this.pageNo * 5;
            while (true) {
                int i3 = i2;
                if (i3 >= arrayList.size() || i3 >= (this.pageNo * 5) + 5) {
                    break;
                }
                final JSONObject jSONObject = (JSONObject) arrayList.get(i3);
                button(this.orders, jSONObject.optString("phone") + "  ·  KES " + jSONObject.optString("amount") + "  ·  " + jSONObject.optString("status") + "\n" + new SimpleDateFormat("d MMM HH:mm", Locale.US).format(new Date(jSONObject.optLong("time"))), false, new View.OnClickListener() {
                    @Override // android.view.View.OnClickListener
                    public void onClick(View view) {
                        Main.this.open(jSONObject);
                    }
                });
                i2 = i3 + 1;
            }
            this.pageLabel.setText(arrayList.isEmpty() ? "No orders found." : "Page " + (this.pageNo + 1) + " of " + max);
        }
    }

    void open(final JSONObject jSONObject) {
        new AlertDialog.Builder(this).setTitle(jSONObject.optString("phone")).setMessage(jSONObject.optString("sku") + "\nStatus: " + jSONObject.optString("status") + "\n\n" + jSONObject.optString("proof") + "\n\n" + jSONObject.optString("late")).setPositiveButton("Customer received it", new DialogInterface.OnClickListener() {
            @Override // android.content.DialogInterface.OnClickListener
            public void onClick(DialogInterface dialogInterface, int i) {
                Main.this.confirm(jSONObject.optString("id"), true);
            }
        }).setNegativeButton("Not received", new DialogInterface.OnClickListener() {
            @Override // android.content.DialogInterface.OnClickListener
            public void onClick(DialogInterface dialogInterface, int i) {
                Main.this.confirm(jSONObject.optString("id"), false);
            }
        }).setNeutralButton("Close", (DialogInterface.OnClickListener) null).show();
    }

    void confirm(final String str, final boolean z) {
        new Thread(new Runnable() {
            @Override // java.lang.Runnable
            public void run() {
                String outcome;
                try {
                    HttpURLConnection httpURLConnection = (HttpURLConnection) new URL("https://nexorah-xnv6.onrender.com/api/airtime/worker/confirm").openConnection();
                    httpURLConnection.setConnectTimeout(20000);
                    httpURLConnection.setReadTimeout(30000);
                    httpURLConnection.setInstanceFollowRedirects(false);
                    httpURLConnection.setDoOutput(true);
                    httpURLConnection.setRequestProperty("Content-Type", "application/json");
                    httpURLConnection.setRequestProperty("X-Bingwa-Worker-Token", Vault.open(Main.this.p.getString("token", "")));
                    httpURLConnection.getOutputStream().write(new JSONObject().put("transactionId", str).put("received", z).toString().getBytes("UTF-8"));
                    int responseCode = httpURLConnection.getResponseCode();
                    httpURLConnection.disconnect();
                    if (responseCode == 200) {
                        History.set(Main.this.p, str, z ? "delivered" : "not received", "Confirmed by agent");
                        outcome = "Saved";
                    } else {
                        outcome = "Server refused (HTTP " + responseCode + ")";
                    }
                } catch (Exception e) {
                    outcome = "No connection. Try again.";
                }
                final String str2 = outcome;
                Main.this.runOnUiThread(new Runnable() {
                    @Override // java.lang.Runnable
                    public void run() {
                        Main.this.toast(str2);
                        Main.this.showOrders(true);
                    }
                });
            }
        }).start();
    }

    @Override // android.app.Activity
    protected void onStart() {
        super.onStart();
        KeyguardManager keyguardManager = (KeyguardManager) getSystemService("keyguard");
        if (!this.unlocked && keyguardManager.isDeviceSecure()) {
            getWindow().getDecorView().setVisibility(4);
            Intent createConfirmDeviceCredentialIntent = keyguardManager.createConfirmDeviceCredentialIntent("NECPRA Agent", "Unlock to open the agent");
            if (createConfirmDeviceCredentialIntent != null) {
                startActivityForResult(createConfirmDeviceCredentialIntent, 9);
            }
        }
    }

    @Override // android.app.Activity
    protected void onActivityResult(int i, int i2, Intent intent) {
        if (i != 9) {
            return;
        }
        if (i2 != -1) {
            finish();
        } else {
            this.unlocked = true;
            getWindow().getDecorView().setVisibility(0);
        }
    }

    @Override // android.app.Activity
    protected void onStop() {
        super.onStop();
        if (isChangingConfigurations()) {
            return;
        }
        this.unlocked = false;
    }

    int dp(int i) {
        return Math.round(i * getResources().getDisplayMetrics().density);
    }

    LinearLayout column() {
        LinearLayout linearLayout = new LinearLayout(this);
        linearLayout.setOrientation(1);
        return linearLayout;
    }

    void space(View view, int i) {
        ((LinearLayout.LayoutParams) view.getLayoutParams()).topMargin = dp(i);
    }

    TextView text(LinearLayout linearLayout, String str, int i, int i2, boolean z) {
        TextView textView = new TextView(this);
        textView.setText(str);
        textView.setTextSize(i);
        textView.setTextColor(i2);
        if (z) {
            textView.setTypeface(Typeface.DEFAULT_BOLD);
        }
        linearLayout.addView(textView, new LinearLayout.LayoutParams(-1, -2));
        return textView;
    }

    GradientDrawable box(int i, int i2) {
        GradientDrawable gradientDrawable = new GradientDrawable();
        gradientDrawable.setColor(i);
        gradientDrawable.setCornerRadius(dp(12));
        gradientDrawable.setStroke(dp(1), i2);
        return gradientDrawable;
    }

    GradientDrawable dot(int i) {
        GradientDrawable gradientDrawable = new GradientDrawable();
        gradientDrawable.setShape(1);
        gradientDrawable.setColor(i);
        return gradientDrawable;
    }

    Drawable ripple(Drawable drawable) {
        return new RippleDrawable(ColorStateList.valueOf(855638016), drawable, null);
    }

    LinearLayout card(LinearLayout linearLayout, String str, String str2) {
        LinearLayout column = column();
        column.setBackground(box(-1, -1840913));
        column.setPadding(dp(16), dp(16), dp(16), dp(16));
        text(column, str, 17, INK, true);
        if (str2 != null) {
            space(text(column, str2, 13, MUTED, false), 4);
        }
        LinearLayout.LayoutParams layoutParams = new LinearLayout.LayoutParams(-1, -2);
        layoutParams.topMargin = dp(12);
        linearLayout.addView(column, layoutParams);
        return column;
    }

    void label(LinearLayout linearLayout, String str) {
        LinearLayout.LayoutParams layoutParams = (LinearLayout.LayoutParams) text(linearLayout, str, 13, INK, true).getLayoutParams();
        layoutParams.topMargin = dp(12);
        layoutParams.bottomMargin = dp(6);
    }

    EditText field(LinearLayout linearLayout, String str, String str2, int i) {
        label(linearLayout, str);
        EditText editText = new EditText(this);
        editText.setInputType(i);
        editText.setHint(str2);
        editText.setTextSize(15.0f);
        editText.setTextColor(INK);
        editText.setHintTextColor(-6774093);
        editText.setBackground(box(-1, LINE));
        editText.setPadding(dp(12), dp(12), dp(12), dp(12));
        linearLayout.addView(editText, new LinearLayout.LayoutParams(-1, -2));
        return editText;
    }

    TextView button(LinearLayout linearLayout, String str, boolean z, View.OnClickListener onClickListener) {
        TextView textView = new TextView(this);
        textView.setText(str);
        textView.setTextSize(15.0f);
        textView.setTypeface(Typeface.DEFAULT_BOLD);
        textView.setGravity(17);
        textView.setTextColor(z ? -1 : BRAND);
        textView.setBackground(ripple(z ? box(BRAND, BRAND) : box(-1182723, -1182723)));
        textView.setMinHeight(dp(z ? 54 : 48));
        textView.setPadding(dp(12), dp(8), dp(12), dp(8));
        textView.setClickable(true);
        textView.setFocusable(true);
        textView.setOnClickListener(onClickListener);
        LinearLayout.LayoutParams layoutParams = new LinearLayout.LayoutParams(-1, -2);
        layoutParams.topMargin = dp(12);
        linearLayout.addView(textView, layoutParams);
        return textView;
    }

    void check(LinearLayout linearLayout, int i, String str, View.OnClickListener onClickListener) {
        LinearLayout linearLayout2 = new LinearLayout(this);
        linearLayout2.setGravity(16);
        linearLayout2.setMinimumHeight(dp(52));
        this.marks[i] = new TextView(this);
        this.marks[i].setGravity(17);
        this.marks[i].setTextColor(-1);
        this.marks[i].setTypeface(Typeface.DEFAULT_BOLD);
        linearLayout2.addView(this.marks[i], dp(26), dp(26));
        TextView textView = new TextView(this);
        textView.setText(str);
        textView.setTextSize(14.0f);
        textView.setTextColor(INK);
        textView.setPadding(dp(12), 0, dp(8), 0);
        linearLayout2.addView(textView, new LinearLayout.LayoutParams(0, -2, 1.0f));
        this.actions[i] = new TextView(this);
        this.actions[i].setTextSize(14.0f);
        this.actions[i].setTypeface(Typeface.DEFAULT_BOLD);
        this.actions[i].setGravity(17);
        this.actions[i].setMinWidth(dp(64));
        this.actions[i].setMinHeight(dp(48));
        this.actions[i].setOnClickListener(onClickListener);
        linearLayout2.addView(this.actions[i]);
        linearLayout.addView(linearLayout2, new LinearLayout.LayoutParams(-1, -2));
    }

    void toast(String str) {
        Toast.makeText(this, str, 1).show();
    }
}
