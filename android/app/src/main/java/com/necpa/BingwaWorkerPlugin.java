package com.necpa;
import android.content.Context;import android.content.Intent;import android.net.Uri;import androidx.work.WorkManager;
import com.getcapacitor.*;import com.getcapacitor.annotation.CapacitorPlugin;import org.json.JSONObject;
import java.io.*;import java.net.*;import java.nio.charset.StandardCharsets;import java.security.KeyStore;import java.util.concurrent.ExecutorService;import java.util.concurrent.Executors;
import javax.crypto.Cipher;import javax.crypto.KeyGenerator;import javax.crypto.SecretKey;import javax.crypto.spec.GCMParameterSpec;import android.util.Base64;

/** Visible operator-assisted Bingwa handoff. No PIN capture or hidden USSD automation. */
@CapacitorPlugin(name="BingwaWorker")
public class BingwaWorkerPlugin extends Plugin {
 private static final String PREF="necpra_bingwa_worker", NAME="necpra-bingwa-fulfilment";
 private static final ExecutorService IO=Executors.newSingleThreadExecutor();
 @PluginMethod public void configure(PluginCall call){
  String token=call.getString("workerToken","").trim(),base=call.getString("apiBaseUrl","https://nexorah-xnv6.onrender.com").trim();
  if(token.length()<32){call.reject("Worker token must be at least 32 characters.");return;}
  if(!"https://nexorah-xnv6.onrender.com".equals(base.replaceAll("/+$",""))){call.reject("Only the official NECPRA backend is allowed.");return;}
  try{String enc=encrypt(token);getContext().getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().putString("token",enc).putString("baseUrl",base.replaceAll("/+$","")).putBoolean("enabled",true).putBoolean("operatorAssisted",true).apply();WorkManager.getInstance(getContext()).cancelUniqueWork(NAME);
   JSObject out=new JSObject();out.put("enabled",true);out.put("mode","operator_assisted");out.put("message","Agent connection saved securely. The phone can now claim paid orders when the backend worker is enabled.");call.resolve(out);
  }catch(Exception e){call.reject("Could not securely save worker configuration",e);}
 }
 @PluginMethod public void claimNextOrder(PluginCall call){
  String worker=call.getString("workerId","").trim();if(worker.isEmpty()){call.reject("workerId is required.");return;}
  IO.execute(()->{try{JSONObject b=new JSONObject();b.put("workerId",worker);String s=request("/api/airtime/worker/claim",b);if(s.isEmpty()){JSObject o=new JSObject();o.put("success",true);o.put("empty",true);call.resolve(o);}else call.resolve(new JSObject(s));}catch(Exception e){call.reject("Could not claim paid order: "+safe(e),e);}});
 }
 @PluginMethod public void reportResult(PluginCall call){
  String id=call.getString("transactionId","").trim(),worker=call.getString("workerId","").trim(),outcome=call.getString("outcome","").trim(),proof=call.getString("ussdConfirmation","").trim();
  if(id.isEmpty()||worker.isEmpty()||!("delivered".equals(outcome)||"uncertain".equals(outcome)||"failed".equals(outcome))){call.reject("Transaction, worker and valid outcome are required.");return;}
  if("delivered".equals(outcome)&&proof.length()<8){call.reject("Enter the Safaricom delivery confirmation first.");return;}
  IO.execute(()->{try{JSONObject b=new JSONObject();b.put("transactionId",id);b.put("workerId",worker);b.put("outcome",outcome);b.put("ussdConfirmation",proof);call.resolve(new JSObject(request("/api/airtime/worker/result",b)));}catch(Exception e){call.reject("Could not report result: "+safe(e),e);}});
 }
 @PluginMethod public void openBingwaMenu(PluginCall call){try{Intent i=new Intent(Intent.ACTION_DIAL,Uri.fromParts("tel","*180*5#",null));i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);getContext().startActivity(i);JSObject o=new JSObject();o.put("opened",true);o.put("code","*180*5#");o.put("mode","operator_assisted");call.resolve(o);}catch(Exception e){call.reject("Could not open Bingwa dialler",e);}}
 @PluginMethod public void stop(PluginCall call){getContext().getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().putBoolean("enabled",false).remove("token").apply();WorkManager.getInstance(getContext()).cancelUniqueWork(NAME);call.resolve();}
 private String request(String path,JSONObject body)throws Exception{
  android.content.SharedPreferences p=getContext().getSharedPreferences(PREF,Context.MODE_PRIVATE);if(!p.getBoolean("enabled",false))throw new IOException("Connect this agent phone first.");
  String enc=p.getString("token","");if(enc.isEmpty())throw new IOException("Worker token is missing.");String token=decrypt(enc),base=p.getString("baseUrl","https://nexorah-xnv6.onrender.com");
  HttpURLConnection c=(HttpURLConnection)new URL(base+path).openConnection();try{c.setInstanceFollowRedirects(false);c.setRequestMethod("POST");c.setConnectTimeout(15000);c.setReadTimeout(20000);c.setRequestProperty("Accept","application/json");c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("X-Bingwa-Worker-Token",token);c.setDoOutput(true);
   try(OutputStream os=c.getOutputStream()){os.write(body.toString().getBytes(StandardCharsets.UTF_8));}int status=c.getResponseCode();if(status==204)return "";
   InputStream in=status>=200&&status<300?c.getInputStream():c.getErrorStream();StringBuilder sb=new StringBuilder();if(in!=null)try(BufferedReader br=new BufferedReader(new InputStreamReader(in,StandardCharsets.UTF_8))){String line;while((line=br.readLine())!=null)sb.append(line);}
   if(status<200||status>=300){String m="Backend returned HTTP "+status;try{m=new JSONObject(sb.toString()).optString("message",m);}catch(Exception ignored){}throw new IOException(m);}return sb.toString();
  }finally{c.disconnect();}
 }
 private static String safe(Exception e){String m=e.getMessage();return m==null?"network error":m.replaceAll("[\\r\\n]"," ");}
 private String encrypt(String plain)throws Exception{Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());return Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+"."+Base64.encodeToString(c.doFinal(plain.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);}
 private String decrypt(String packed)throws Exception{String[] a=packed.split("\\.",2);if(a.length!=2)throw new IOException("Stored token is invalid.");Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(a[0],Base64.NO_WRAP)));return new String(c.doFinal(Base64.decode(a[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);}
 private SecretKey key()throws Exception{KeyStore s=KeyStore.getInstance("AndroidKeyStore");s.load(null);String alias="necpra_bingwa_worker_key";if(s.containsAlias(alias))return(SecretKey)s.getKey(alias,null);KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(new android.security.keystore.KeyGenParameterSpec.Builder(alias,android.security.keystore.KeyProperties.PURPOSE_ENCRYPT|android.security.keystore.KeyProperties.PURPOSE_DECRYPT).setBlockModes("GCM").setEncryptionPaddings("NoPadding").setRandomizedEncryptionRequired(true).build());return g.generateKey();}
}