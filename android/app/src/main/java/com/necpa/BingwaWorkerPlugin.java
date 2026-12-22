package com.necpa;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.work.WorkManager;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bingwa Sokoni operator-assisted handoff.
 *
 * Android's public sendUssdRequest API is single-response only. It cannot
 * reliably continue an interactive Bingwa menu, so this plugin never starts
 * background purchases or claims that a bundle was delivered.
 */
@CapacitorPlugin(name="BingwaWorker")
public class BingwaWorkerPlugin extends Plugin {
    private static final String PREF = "necpra_bingwa_worker";
    private static final String NAME = "necpra-bingwa-fulfilment";

    @PluginMethod
    public void configure(PluginCall call) {
        String token = call.getString("workerToken", "");
        String base = call.getString("apiBaseUrl", "https://nexorah-xnv6.onrender.com");
        if (token.length() < 32) {
            call.reject("Provide a worker token (32+ characters).");
            return;
        }
        try {
            String encrypted = BingwaFulfilmentWorker.encrypt(getContext(), token);
            getContext().getSharedPreferences(PREF, Context.MODE_PRIVATE).edit()
                .putString("token", encrypted)
                .putString("baseUrl", base)
                .putBoolean("enabled", false)
                .putBoolean("operatorAssisted", true)
                .apply();
            WorkManager.getInstance(getContext()).cancelUniqueWork(NAME);

            JSObject out = new JSObject();
            out.put("enabled", false);
            out.put("mode", "operator_assisted");
            out.put("ussdCode", "*180*5#");
            out.put("message", "Worker credentials saved securely. Open the Bingwa menu and complete the purchase visibly; NECPRA will not mark it delivered automatically.");
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not securely save worker configuration", e);
        }
    }

    /** Opens the system dialler; the agent reviews and starts the USSD session. */
    @PluginMethod
    public void openBingwaMenu(PluginCall call) {
        try {
            Intent dial = new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", "*180*5#", null));
            dial.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(dial);
            JSObject out = new JSObject();
            out.put("opened", true);
            out.put("code", "*180*5#");
            out.put("mode", "operator_assisted");
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not open the phone dialler for Bingwa Sokoni", e);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().getSharedPreferences(PREF, Context.MODE_PRIVATE).edit()
            .putBoolean("enabled", false)
            .remove("token")
            .apply();
        WorkManager.getInstance(getContext()).cancelUniqueWork(NAME);
        call.resolve();
    }
}
