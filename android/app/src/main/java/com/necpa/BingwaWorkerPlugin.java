package com.necpa;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import androidx.work.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import org.json.JSONException;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name="BingwaWorker", permissions={@Permission(strings={Manifest.permission.CALL_PHONE},alias="phone"),@Permission(strings={Manifest.permission.READ_PHONE_STATE},alias="sim")})
public class BingwaWorkerPlugin extends Plugin {
 private static final String PREF="necpra_bingwa_worker",NAME="necpra-bingwa-fulfilment";
 @PluginMethod public void configure(PluginCall call){\n  if(getPermissionState("phone")!=PermissionState.GRANTED||getPermissionState("sim")!=PermissionState.GRANTED){requestPermissionForAliases(new String[]{"phone","sim"},call,"permissionsReady");return;}\n  configureGranted(call);\n }\n @PermissionCallback private void permissionsReady(PluginCall call){if(getPermissionState("phone")!=PermissionState.GRANTED||getPermissionState("sim")!=PermissionState.GRANTED){call.reject("Phone and SIM permissions are required for USSD fulfilment.");return;}configureGranted(call);}\n private void configureGranted(PluginCall call){
  String token=call.getString("workerToken",""),template=call.getString("ussdTemplate",""),confirm=call.getString("confirmationText","");
  String base=call.getString("apiBaseUrl","https://nexorah-xnv6.onrender.com");
  if(token.length()<32||!template.matches("\\*[0-9*{}a-zA-Z]+#")||confirm.trim().isEmpty()){call.reject("Provide a worker token (32+ chars), tested USSD template and exact success text.");return;}
  try{
   String encrypted=BingwaFulfilmentWorker.encrypt(getContext(),token);
   getContext().getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().putString("token",encrypted).putString("ussdTemplate",template).putString("confirmationText",confirm).putString("baseUrl",base).putBoolean("enabled",true).apply();
   PeriodicWorkRequest req=new PeriodicWorkRequest.Builder(BingwaFulfilmentWorker.class,15,TimeUnit.MINUTES).setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build();
   WorkManager.getInstance(getContext()).enqueueUniquePeriodicWork(NAME,ExistingPeriodicWorkPolicy.UPDATE,req);
   JSObject out=new JSObject();out.put("enabled",true);out.put("schedule","Android WorkManager periodic check (minimum 15 minutes)");call.resolve(out);
  }catch(Exception e){call.reject("Could not securely save worker configuration",e);}
 }
 @PluginMethod public void stop(PluginCall call){
  getContext().getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().putBoolean("enabled",false).remove("token").apply();
  WorkManager.getInstance(getContext()).cancelUniqueWork(NAME);call.resolve();
 }
}
