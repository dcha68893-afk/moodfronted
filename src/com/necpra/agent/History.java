package com.necpra.agent;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class History {
    History() {
    }

    static synchronized JSONArray all(SharedPreferences sharedPreferences) {
        JSONArray jSONArray;
        synchronized (History.class) {
            try {
                jSONArray = new JSONArray(sharedPreferences.getString("orders", "[]"));
            } catch (JSONException e) {
                jSONArray = new JSONArray();
            }
        }
        return jSONArray;
    }

    static void save(SharedPreferences sharedPreferences, JSONArray jSONArray) {
        sharedPreferences.edit().putString("orders", jSONArray.toString()).apply();
    }

    static synchronized void add(SharedPreferences sharedPreferences, String str, String str2, String str3, String str4) {
        synchronized (History.class) {
            try {
                JSONArray all = all(sharedPreferences);
                JSONArray put = new JSONArray().put(new JSONObject().put("id", str).put("phone", str2).put("sku", str3).put("amount", str4).put("time", System.currentTimeMillis()).put("status", "in progress"));
                for (int i = 0; i < all.length() && i < 499; i++) {
                    put.put(all.get(i));
                }
                save(sharedPreferences, put);
            } catch (JSONException e) {
            }
        }
    }

    static synchronized void set(SharedPreferences p, String id, String status, String proof) {
        try {
            JSONArray all = all(p);
            for (int i = 0; i < all.length(); i++) {
                JSONObject o = all.getJSONObject(i);
                if (o.getString("id").equals(id)) {
                    o.put("status", status).put("proof", proof);
                    save(p, all);
                    return;
                }
            }
        } catch (JSONException e) {
        }
    }

    /** A delivery SMS that arrived after the order was closed is noted on that order. */
    static synchronized void lateSms(SharedPreferences p, String from, String body) {
        try {
            JSONArray all = all(p);
            for (int i = 0; i < all.length(); i++) {
                JSONObject o = all.getJSONObject(i);
                if (!o.getString("status").equals("delivered")
                        && System.currentTimeMillis() - o.getLong("time") < 86400000L
                        && Rules.deliverySms(from, body, Agent.smsSender(p), Agent.smsWords(p), o.getString("phone"))) {
                    o.put("late", "SMS from " + from + ": " + body);
                    save(p, all);
                    return;
                }
            }
        } catch (JSONException e) {
        }
    }
}
