package com.necpa;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import android.util.Base64;

/**
 * Deliberately inert safety gate.
 *
 * The Android public USSD API does not provide a supported multi-screen
 * session/reply mechanism. This worker must not claim orders or infer
 * successful fulfilment from a single menu response. Use the visible,
 * operator-assisted Bingwa flow until an authorised interactive integration
 * and its delivery proof have been validated.
 */
public final class BingwaFulfilmentWorker extends Worker {
    private static final String KEY_ALIAS = "necpra_bingwa_worker_key";

    public BingwaFulfilmentWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        getApplicationContext().getSharedPreferences("necpra_bingwa_worker", Context.MODE_PRIVATE)
            .edit().putBoolean("enabled", false).putBoolean("operatorAssisted", true).apply();
        return Result.success();
    }

    static String encrypt(Context context, String plain) throws Exception {
        SecretKey key = getKey();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(iv, Base64.NO_WRAP) + "."
            + Base64.encodeToString(encrypted, Base64.NO_WRAP);
    }

    private static SecretKey getKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) {
            return (SecretKey) store.getKey(KEY_ALIAS, null);
        }
        KeyGenerator generator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        generator.init(new android.security.keystore.KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            android.security.keystore.KeyProperties.PURPOSE_ENCRYPT
                | android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes("GCM")
            .setEncryptionPaddings("NoPadding")
            .setRandomizedEncryptionRequired(true)
            .build());
        return generator.generateKey();
    }
}
