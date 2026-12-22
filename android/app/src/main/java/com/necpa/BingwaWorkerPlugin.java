package com.necpa;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.work.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import org.json.JSONException;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name="BingwaWorker", permissions={@Permission(strings={Manifest.permission.CALL_PHONE},alias="phone"),@Permission(strings={Manifest.permission.READ_PHONE_STATE},alias="sim")})
public class BingwaWorkerPlugin extends Plugin {
 private static final String PREF="necpra_bingwa_worker",NAME="necpra-bingwa-fulfilment";
 @PluginMethod public void configure(PluginCall call){
  if(getPermissionState("phone")!=PermissionState.GRANTED||getPermissionState("sim")!=PermissionState.GRANTED){requestPermissionForAliases(new String[]{"phone","sim"},call,"permissionsReady");return;}
  configureGranted(call);
 }
 @PermissionCallback private void permissionsReady(PluginCall call){if(getPermissionState("phone")!=PermissionState.GRANTED||getPermissionState("sim")!=PermissionState.GRANTED){call.reject("Phone and SIM permissions are required for USSD fulfilment.");return;}configureGranted(call);}
 private void configureGranted(PluginCall call){
  String token=call.getString("workerToken","");
  String base=call.getString("apiBaseUrl","https://nexorah-xnv6.onrender.com");
  if(token.length()<32){call.reject("Provide a worker token (32+ characters).");return;}
  try{
   String encrypted=BingwaFulfilmentWorker.encrypt(getContext(),token);
   // The captured Bingwa flow is interactive. Do not run the old one-shot background USSD
   // worker: it cannot answer the menu prompts and could report a false delivery.
   getContext().getSharedPreferences(PREF,Context.MODE_PRIVATE).edit()
    .putString("token",encrypted).putString("baseUrl",base)
    .putBoolean("enabled",false).putBoolean("operatorAssisted",true).apply();
   WorkManager.getInstance(getContext()).cancelUniqueWork(NAME);
   JSObject out=new JSObject();out.put("enabled",false);
   out.put("mode","operator_assisted");out.put("ussdCode","*180*5#");
   out.put("message","Background USSD automation is disabled until the remaining menu and delivery confirmation steps are verified.");
   call.resolve(out);
  }catch(Exception e){call.reject("Could not securely save worker configuration",e);}
 }
 @PluginMethod public void openBingwaMenu(PluginCall call){
  try{
   Intent dial=new Intent(Intent.ACTION_DIAL,Uri.parse("tel:"+Uri.encode("*180*5#")));
   dial.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
   getContext().startActivity(dial);
   JSObject out=new JSObject();out.put("opened",true);
   out.put("code","*180*5#");out.put("mode","operator_assisted");
   call.resolve(out);
  }catch(Exception e){call.reject("Could not open the phone dialler for Bingwa Sokoni",e);}
 }
 @PluginMethod public void stop(PluginCall call){
  getContext().getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().putBoolean("enabled",false).remove("token").apply();
  WorkManager.getInstance(getContext()).cancelUniqueWork(NAME);call.resolve();
 }
}
