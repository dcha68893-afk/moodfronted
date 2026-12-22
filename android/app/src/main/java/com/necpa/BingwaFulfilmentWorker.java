package com.necpa;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.telephony.SubscriptionInfo;
import android.telephony.SubscriptionManager;
import android.telephony.TelephonyManager;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Collections;
import java.util.Comparator;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.security.KeyStore;
import android.util.Base64;

/** Bingwa Sokoni device-side handoff. Never stores or requests an M-PESA PIN. */
public final class BingwaFulfilmentWorker extends Worker {
    private static final String PREF="necpra_bingwa_worker";
    private static final String KEY_ALIAS="necpra_bingwa_worker_key";
    public BingwaFulfilmentWorker(@NonNull Context c,@NonNull WorkerParameters p){super(c,p);}

    @Override public Result doWork(){
        SharedPreferences p=getApplicationContext().getSharedPreferences(PREF,Context.MODE_PRIVATE);
        if(!p.getBoolean("enabled",false)) return Result.success();
        String base=p.getString("baseUrl","https://nexorah-xnv6.onrender.com");
        String token=decrypt(p.getString("token",""));
        String template=p.getString("ussdTemplate","");
        String confirmation=p.getString("confirmationText","");
        if(token.isEmpty()||template.isEmpty()||confirmation.isEmpty()) return Result.failure();
        try {
            String workerId=Build.MODEL+"-"+Build.DEVICE;
            JSONObject claim=new JSONObject();claim.put("workerId",workerId);
            JSONObject order=post(base+"/api/airtime/worker/claim",token,claim);
            if(order==null) return Result.success();
            JSONObject data=order.optJSONObject("data");
            JSONObject t=data==null?null:data.optJSONObject("transaction");
            if(t==null)return Result.success();
            String phone=t.optString("recipientPhone","").replace("+","");
            String amount=t.optString("faceValue","");
            String code=template.replace("{phone}",phone).replace("{amount}",amount);
            if(!code.matches("\\*[0-9*]+#")) return report(base,token,workerId,t.optString("id"),"uncertain","Invalid USSD template")?Result.success():Result.retry();
            if(Build.VERSION.SDK_INT<26||ContextCompat.checkSelfPermission(getApplicationContext(),Manifest.permission.CALL_PHONE)!=PackageManager.PERMISSION_GRANTED||ContextCompat.checkSelfPermission(getApplicationContext(),Manifest.permission.READ_PHONE_STATE)!=PackageManager.PERMISSION_GRANTED){
                report(base,token,workerId,t.optString("id"),"uncertain","Required phone permission unavailable");return Result.success();
            }
            SubscriptionManager sm=(SubscriptionManager)getApplicationContext().getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE);
            List<SubscriptionInfo> sims=sm.getActiveSubscriptionInfoList();
            if(sims!=null) Collections.sort(sims,Comparator.comparingInt(SubscriptionInfo::getSimSlotIndex));
            SubscriptionInfo agentSim=null;
            if(sims!=null) for(SubscriptionInfo sim:sims) if(sim.getSimSlotIndex()==0){agentSim=sim;break;}
            if(agentSim==null){report(base,token,workerId,t.optString("id"),"uncertain","Configured agent SIM 1 is not active; no USSD was sent");return Result.success();}
            // Never fall back to SIM 2: the Bingwa agent line is configured for physical slot 1.
            TelephonyManager tm=((TelephonyManager)getApplicationContext().getSystemService(Context.TELEPHONY_SERVICE)).createForSubscriptionId(agentSim.getSubscriptionId());
            CountDownLatch latch=new CountDownLatch(1);final String[] response={null};final Throwable[] error={null};
            tm.sendUssdRequest(code,new TelephonyManager.UssdResponseCallback(){
                @Override public void onReceiveUssdResponse(TelephonyManager m,String request,String text){response[0]=text;latch.countDown();}
                @Override public void onReceiveUssdResponseFailed(TelephonyManager m,String request,int code){error[0]=new IOException("USSD failed: "+code);latch.countDown();}
            },new android.os.Handler(android.os.Looper.getMainLooper()));
            if(!latch.await(75,TimeUnit.SECONDS)){if(!report(base,token,workerId,t.optString("id"),"uncertain","USSD timed out; manual review required"))return Result.retry();return Result.success();}
            String text=response[0]==null?"":response[0];
            if(error[0]!=null||!text.toLowerCase().contains(confirmation.toLowerCase())){
                if(!report(base,token,workerId,t.optString("id"),"uncertain",text.isEmpty()?"No USSD response":text))return Result.retry();return Result.success();
            }
            if(!report(base,token,workerId,t.optString("id"),"delivered",text))return Result.retry();
            return Result.success();
        } catch(Exception e){return Result.retry();}
    }
    private boolean report(String base,String token,String workerId,String id,String outcome,String proof){
        try{JSONObject b=new JSONObject();b.put("transactionId",id);b.put("workerId",workerId);b.put("outcome",outcome);b.put("ussdConfirmation",proof);JSONObject result=post(base+"/api/airtime/worker/result",token,b);return result!=null&&result.optBoolean("success",false);}catch(Exception e){return false;}
    }
    private JSONObject post(String url,String token,JSONObject body)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();c.setRequestMethod("POST");c.setConnectTimeout(15000);c.setReadTimeout(90000);c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("x-bingwa-worker-token",token);
        try(OutputStream o=c.getOutputStream()){o.write(body.toString().getBytes(StandardCharsets.UTF_8));}
        int status=c.getResponseCode();if(status==204)return null;InputStream in=status<400?c.getInputStream():c.getErrorStream();ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[4096];int n;while((n=in.read(buf))>0)out.write(buf,0,n);if(status>=400)throw new IOException("Worker API HTTP "+status);return new JSONObject(out.toString("UTF-8"));
    }
    static String encrypt(Context c,String plain)throws Exception{
        SecretKey key=getKey();Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key);byte[] iv=cipher.getIV();byte[] enc=cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));return Base64.encodeToString(iv,2)+"."+Base64.encodeToString(enc,2);
    }
    private String decrypt(String value){try{String[] p=value.split("\\.");Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,getKey(),new GCMParameterSpec(128,Base64.decode(p[0],2)));return new String(cipher.doFinal(Base64.decode(p[1],2)),StandardCharsets.UTF_8);}catch(Exception e){return "";}}
    private static SecretKey getKey()throws Exception{KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);if(ks.containsAlias(KEY_ALIAS))return (SecretKey)ks.getKey(KEY_ALIAS,null);KeyGenerator kg=KeyGenerator.getInstance("AES","AndroidKeyStore");kg.init(new android.security.keystore.KeyGenParameterSpec.Builder(KEY_ALIAS,android.security.keystore.KeyProperties.PURPOSE_ENCRYPT|android.security.keystore.KeyProperties.PURPOSE_DECRYPT).setBlockModes("GCM").setEncryptionPaddings("NoPadding").setRandomizedEncryptionRequired(true).build());return kg.generateKey();}
}
