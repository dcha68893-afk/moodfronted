package com.necpra.agent;

import android.security.keystore.KeyGenParameterSpec;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class Vault {
    Vault() {
    }

    static SecretKey key() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias("agent")) {
            return (SecretKey) keyStore.getKey("agent", null);
        }
        KeyGenerator keyGenerator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        keyGenerator.init(new KeyGenParameterSpec.Builder("agent", 3).setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
        return keyGenerator.generateKey();
    }

    static String seal(String str) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(1, key());
        return Base64.encodeToString(cipher.getIV(), 2) + "." + Base64.encodeToString(cipher.doFinal(str.getBytes("UTF-8")), 2);
    }

    static String open(String str) {
        try {
            String[] split = str.split("\\.");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(2, key(), new GCMParameterSpec(128, Base64.decode(split[0], 2)));
            return new String(cipher.doFinal(Base64.decode(split[1], 2)), "UTF-8");
        } catch (Exception e) {
            return "";
        }
    }
}
