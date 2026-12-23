package com.necpra.agent;
import android.accessibilityservice.AccessibilityService; import android.content.*; import android.net.Uri; import android.os.*;
import android.view.accessibility.*; import android.app.KeyguardManager; import android.media.AudioManager; import android.provider.Telephony; import android.telephony.SmsMessage; import android.telecom.*; import java.io.*; import java.net.*; import java.util.*; import org.json.*;

/** One order at a time. An order that was ever dialled is NEVER dialled again. */
public class Agent extends AccessibilityService {
 static final String API="https://nexorah-xnv6.onrender.com/api/airtime/worker/", WORKER="necpra-auto-1";
 final Handler main=new Handler(Looper.getMainLooper()); SharedPreferences p;
 JSONObject flow; String id,phone,amount,last="",ussd=""; int step,run; boolean testing,busy,alive,mp,pinSent;
 PowerManager.WakeLock wake; BroadcastReceiver sms;

 @Override protected void onServiceConnected(){p=getSharedPreferences("agent",0);alive=true;
  // Restarted in the middle of an order: we cannot know the outcome, so send it for review.
  String open=p.getString("open","");if(open.length()>0){queue(open,"uncertain","Agent restarted during this order");stopAuto("Check the interrupted order");}
  sms=new BroadcastReceiver(){public void onReceive(Context c,Intent i){onSms(i);}};
  // Only the system holds BROADCAST_SMS, so another app cannot fake a delivery message.
  registerReceiver(sms,new IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION),"android.permission.BROADCAST_SMS",main);
  main.removeCallbacks(tick);main.post(tick);}
 @Override public void onDestroy(){alive=false;main.removeCallbacks(tick);if(sms!=null)try{unregisterReceiver(sms);}catch(Exception ignored){}
  keepAwake(false);super.onDestroy();}
 @Override public void onInterrupt(){}

 /** Why this phone cannot safely take a new order right now, or null if it can. */
 static boolean callsAllowed(Context c){return c.checkSelfPermission("android.permission.CALL_PHONE")==0&&c.checkSelfPermission("android.permission.READ_PHONE_STATE")==0;}

 /** The SIM to dial from. Null if there are several and the chosen one is not found. */
 static PhoneAccountHandle sim(Context c,SharedPreferences p){
  if(!callsAllowed(c))return null;
  List<PhoneAccountHandle> all=((TelecomManager)c.getSystemService(Context.TELECOM_SERVICE)).getCallCapablePhoneAccounts();
  if(all.size()==1)return all.get(0);
  for(PhoneAccountHandle h:all)if(h.getId().equals(p.getString("sim","")))return h;
  return null;}

 /** A saved setting, or its default when never set or left empty. */
 static String setting(SharedPreferences p,String key,String fallback){String v=p.getString(key,"").trim();return v.length()==0?fallback:v;}
 /** "auto" = airtime first, then M-Pesa; "airtime"; or "mpesa". */
 static String payMode(SharedPreferences p){return setting(p,"paymode","auto");}
 static String smsSender(SharedPreferences p){return setting(p,"sms_sender","Safaricom");}
 static String smsWords(SharedPreferences p){return setting(p,"sms_words","gift bundle");}
 static boolean mpesaReady(SharedPreferences p){return Vault.open(p.getString("pin","")).length()>=4&&p.getString("payee","").trim().length()>=3;}

 static String blocker(Context c,SharedPreferences p){
  if(!callsAllowed(c))return "Phone permission missing";
  if(sim(c,p)==null)return "Choose the agent SIM";
  if(payMode(p).equals("mpesa")&&!mpesaReady(p))return "M-Pesa PIN and prompt name not set";
  if(c.checkSelfPermission("android.permission.RECEIVE_SMS")!=0)return "SMS permission missing";
  if(Vault.open(p.getString("token","")).length()<32)return "Worker token missing: paste it again";
  if(((KeyguardManager)c.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardLocked())return "Phone is locked";
  if(!((PowerManager)c.getSystemService(Context.POWER_SERVICE)).isInteractive())return "Screen is off";
  if(((AudioManager)c.getSystemService(Context.AUDIO_SERVICE)).getMode()!=AudioManager.MODE_NORMAL)return "Phone is in a call";
  return null;}

 /** While orders are on, the screen stays dimly lit: check-ins stop and USSD fails on a sleeping phone. */
 @SuppressWarnings("deprecation") void keepAwake(boolean on){
  if(wake==null){wake=((PowerManager)getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.SCREEN_DIM_WAKE_LOCK|PowerManager.ACQUIRE_CAUSES_WAKEUP,"necpra:agent");wake.setReferenceCounted(false);}
  if(on){if(!wake.isHeld())wake.acquire();}else if(wake.isHeld())wake.release();}

 final Runnable tick=new Runnable(){public void run(){if(!alive)return;main.postDelayed(this,20000);
  final boolean auto=p.getBoolean("auto",false);
  keepAwake(auto);
  if(busy)return;
  if(flow==null){
   String t=p.getString("test","");
   if(t.length()>0){p.edit().remove("test").apply();String[] a=t.split("\\s+");
    if(a.length==2)start("TEST",a[0],a[1],"20",true);else log("Test needs: bundle-id phone");return;}
  }
  final boolean working=flow!=null;
  final String why=!auto?"Stopped":working?null:blocker(Agent.this,p);
  p.edit().putString("why",why==null?"":why).apply();
  // Nothing to say: stopped, the server already knows, and no result is waiting.
  if(!auto&&!p.getBoolean("online",false)&&p.getString("result","").length()==0)return;
  busy=true;new Thread(new Runnable(){public void run(){poll(why==null,working);}}).start();}};

 /** ready=false tells the server to stop taking payments; busy=true checks in without claiming. */
 void poll(boolean ready,boolean working){try{
   String pending=p.getString("result","");
   if(!working&&pending.length()>0){String code=post("result",new JSONObject(pending))[0];
    // 200 = saved; 403/404/409 can never succeed (order already closed): drop. Anything else: retry later.
    if(code.matches("200|403|404|409")){p.edit().remove("result").apply();if(!code.equals("200"))log("Result refused ("+code+"): check this order in admin");}
    else status("Could not send the last result (HTTP "+code+")");
    return;}
   String[] r=post("claim",new JSONObject().put("workerId",WORKER).put("ready",ready).put("busy",working));
   if(!r[0].equals("200")&&!r[0].equals("204")){
    status(r[0].equals("401")?"Server rejected this phone (HTTP 401): check BINGWA_WORKER_TOKEN and BINGWA_WORKER_ENABLED on Render"
     :r[0].equals("404")?"Server has no agent route (HTTP 404): check the Render start command"
     :"Server error (HTTP "+r[0]+")");return;}
   status("");
   p.edit().putBoolean("online",ready).putLong("seen",ready?System.currentTimeMillis():0).apply();
   if(!r[0].equals("200"))return;
   final JSONObject o=new JSONObject(r[1]).getJSONObject("data").getJSONObject("transaction");
   final String oid=o.getString("id");
   if(p.getStringSet("done",new HashSet<String>()).contains(oid)){queue(oid,"uncertain","Already dialled once");return;}
   main.post(new Runnable(){public void run(){start(oid,o.isNull("sku")?"airtime":o.optString("sku"),
     o.optString("recipientPhone"),String.valueOf(Math.round(o.optDouble("faceValue"))),false);}});
  }catch(Exception e){status("No connection to server: "+e.getMessage());}finally{main.post(new Runnable(){public void run(){busy=false;}});}}

 /** Shown on the main screen; logged only when it changes. */
 void status(String s){if(!s.equals(p.getString("net",""))){log(s.length()==0?"Connected to server":s);p.edit().putString("net",s).apply();}}

 void stopAuto(String reason){if(p.getBoolean("auto",false))log("Automatic orders stopped, payments will be blocked. "+reason+", then press Start.");
  p.edit().putBoolean("auto",false).apply();}

 /** An order that must not be dialled. */
 void refuse(String oid,String reason,boolean test){log(reason);if(!test){queue(oid,"failed",reason);stopAuto("Fix this and review the order");}}

 void start(String oid,String sku,String to,String amt,boolean test){try{
   JSONObject f=new JSONObject(p.getString("flows4",Main.EXAMPLE)).optJSONObject(sku);
   if(f==null||(!test&&f.getString("success").trim().length()==0)||f.getJSONArray("steps").length()==0){refuse(oid,"No menu steps configured for "+sku,test);return;}
   PhoneAccountHandle line=sim(this,p);
   if(line==null){refuse(oid,"Phone permission or agent SIM missing",test);return;}
   String local=Rules.local(to);
   if(local==null){refuse(oid,"Invalid recipient number",test);return;}
   if(!test){
    String why=p.getBoolean("auto",false)?blocker(this,p):"Stopped";
    if(why!=null){refuse(oid,"Agent not ready: "+why,false);return;}
    long price=Rules.price(f.getJSONArray("steps").toString());
    if(price>=0&&!String.valueOf(price).equals(amt)){refuse(oid,"Order is KES "+amt+" but the menu step sells KES "+price,false);return;}
   }
   flow=f;id=oid;phone=local;amount=amt;testing=test;step=0;last="";ussd="";pinSent=false;mp=!test&&payMode(p).equals("mpesa");
   if(!test){Set<String> d=new HashSet<String>(p.getStringSet("done",new HashSet<String>()));d.add(oid);p.edit().putStringSet("done",d).putString("open",oid).commit();}
   log((test?"TEST ":"Order ")+sku+" to "+local);
   startActivity(new Intent(Intent.ACTION_CALL,Uri.parse("tel:"+Uri.encode(f.getString("code")))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE,line));
   final int mine=++run;main.postDelayed(new Runnable(){public void run(){
     if(flow!=null&&mine==run&&step<flow.optJSONArray("steps").length())finish("uncertain","Timed out at step "+(step+1));}},120000);
  }catch(Exception e){log("Start: "+e.getMessage());if(flow!=null)finish("uncertain",String.valueOf(e.getMessage()));}}

 /** Every menu reply is sent. Only the delivery SMS can now mark the order delivered. */
 void awaitSms(){final int mine=run;main.postDelayed(new Runnable(){public void run(){
   if(flow!=null&&mine==run)finish("uncertain","No delivery SMS within 4 minutes. USSD: "+ussd);}},240000);}

 void onSms(Intent i){
  if(flow==null||testing||step<flow.optJSONArray("steps").length())return;
  SmsMessage[] parts=Telephony.Sms.Intents.getMessagesFromIntent(i);
  if(parts==null||parts.length==0)return;
  String from=parts[0].getDisplayOriginatingAddress();StringBuilder body=new StringBuilder();
  for(SmsMessage m:parts)body.append(m.getDisplayMessageBody());
  if(Rules.deliverySms(from,body.toString(),smsSender(p),smsWords(p),phone))
   finish("delivered","SMS from "+from+": "+body+" | USSD: "+ussd);}

 @Override public void onAccessibilityEvent(AccessibilityEvent ev){
  if(flow==null)return;AccessibilityNodeInfo root=getRootInActiveWindow();
  if(root==null)return;
  String pkg=String.valueOf(root.getPackageName());boolean waiting=step>=flow.optJSONArray("steps").length();
  // The SIM toolkit window is only read while an M-Pesa PIN prompt is expected.
  if(!pkg.equals("com.android.phone")&&!(pkg.equals("com.android.stk")&&mp&&waiting&&!pinSent))return;
  List<AccessibilityNodeInfo> all=new ArrayList<AccessibilityNodeInfo>();walk(root,all);
  AccessibilityNodeInfo input=null,send=null,cancel=null;StringBuilder sb=new StringBuilder();
  for(AccessibilityNodeInfo n:all){String c=String.valueOf(n.getClassName()),t=n.getText()==null?"":n.getText().toString();
   if(c.endsWith("EditText"))input=n;
   else if(c.endsWith("Button")){if(t.matches("(?i)send|ok|reply|tuma|sawa"))send=n;if(t.matches("(?i)cancel|ghairi"))cancel=n;}
   else sb.append(t).append(' ');}
  String screen=sb.toString().trim();
  if(screen.length()==0||screen.equals(last)||send==null||screen.toLowerCase().contains("running"))return;
  last=screen;JSONArray steps=flow.optJSONArray("steps");
  log("Screen: "+screen);
  if(screen.toLowerCase().contains("insufficient airtime")&&!mp&&!testing&&input!=null&&step>0&&step==steps.length()&&payMode(p).equals("auto")&&mpesaReady(p)){
   // Nothing was bought. "0" goes back to the payment menu, where M-Pesa is chosen instead.
   Bundle back=new Bundle();back.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,"0");
   if(!input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,back)){finish("failed","Could not type reply");return;}
   mp=true;step--;log("No airtime: paying with M-Pesa");send.performAction(AccessibilityNodeInfo.ACTION_CLICK);return;}
  if(screen.toLowerCase().contains("insufficient airtime")){ // nothing was bought: finish() stops further orders
   (cancel!=null?cancel:send).performAction(AccessibilityNodeInfo.ACTION_CLICK);finish("failed","Agent line has insufficient airtime");return;}
  if(step==steps.length()){ // after the last reply: submission only, never proof of delivery
   if(mp&&!pinSent&&input!=null&&Rules.mpesaPrompt(screen,amount,p.getString("payee",""))){
    Bundle pin=new Bundle();pin.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,Vault.open(p.getString("pin","")));
    if(!input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,pin)){finish("uncertain","Could not type the M-Pesa PIN");return;}
    pinSent=true;send.performAction(AccessibilityNodeInfo.ACTION_CLICK);log("M-Pesa PIN entered");return;}
   String words=flow.optString("success").trim().toLowerCase(),low=screen.toLowerCase().replaceAll("\\s+"," ");
   boolean accepted=(words.length()>0&&low.contains(words))||low.contains("successfully recommended");
   (input!=null&&cancel!=null?cancel:send).performAction(AccessibilityNodeInfo.ACTION_CLICK);
   if(accepted){ussd=screen;log("Submitted. Waiting for the delivery SMS.");}
   else if(mp&&!pinSent&&input==null)ussd=screen; // a notice before the PIN prompt: keep waiting
   else finish("uncertain",screen);
   return;}
  if(input==null){send.performAction(AccessibilityNodeInfo.ACTION_CLICK);finish("uncertain",screen);return;}
  JSONArray s=steps.optJSONArray(step);
  boolean expected=s!=null&&s.optString(0).length()>0&&screen.toLowerCase().contains(s.optString(0).toLowerCase());
  if(!expected||(testing&&step==steps.length()-1)){
   if(cancel!=null)cancel.performAction(AccessibilityNodeInfo.ACTION_CLICK);
   // Nothing was confirmed yet unless every step had already been sent.
   finish("failed",(expected?"Test stopped before last step: ":"Unexpected menu: ")+screen);return;}
  String reply=s.optString(1);
  if(s.optString(0).toLowerCase().contains("payment")){ // pay from the agent line's AIRTIME, never M-PESA
   reply=mp?Rules.mpesaOption(screen):airtimeOption(screen);
   if(reply==null){if(cancel!=null)cancel.performAction(AccessibilityNodeInfo.ACTION_CLICK);finish("failed","Payment option not on screen: "+screen);return;}}
  Bundle a=new Bundle();a.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
    reply.replace("{phone}",phone).replace("{amount}",amount).replace("{pin}",Vault.open(p.getString("pin",""))));
  if(!input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,a)){finish("failed","Could not type reply");return;}
  step++;if(step==steps.length())awaitSms();send.performAction(AccessibilityNodeInfo.ACTION_CLICK);}

 /** The number the menu shows beside "Airtime", or null if there is none. */
 static String airtimeOption(String screen){
  java.util.regex.Matcher m=java.util.regex.Pattern.compile("(?i)(?<![\\d.])(\\d{1,2})\\s*[:.)\\-]\\s*([^\\d\\n]{0,20}airtime)").matcher(screen);
  while(m.find()){String label=m.group(2).toLowerCase();if(!label.contains("pesa")&&!label.contains("okoa"))return m.group(1);}
  return null;}

 void walk(AccessibilityNodeInfo n,List<AccessibilityNodeInfo> out){if(n==null)return;out.add(n);for(int i=0;i<n.getChildCount();i++)walk(n.getChild(i),out);}
 void finish(String outcome,String proof){log(outcome.toUpperCase()+": "+proof);flow=null;run++;
  if(testing)return;
  queue(id,outcome,proof);
  if(!outcome.equals("delivered"))stopAuto("Check this order and the agent line");}
 void queue(String oid,String outcome,String proof){try{p.edit().remove("open").putString("result",new JSONObject()
   .put("transactionId",oid).put("workerId",WORKER).put("outcome",outcome).put("ussdConfirmation",proof).put("confirmationSource",outcome.equals("delivered")?"delivery_sms":"none").toString()).commit();}catch(JSONException ignored){}}
 void log(String s){String old=p.getString("log","");String n=s+"\n"+old;p.edit().putString("log",n.substring(0,Math.min(n.length(),3000))).apply();}

 String[] post(String path,JSONObject body)throws IOException{
  HttpURLConnection c=(HttpURLConnection)new URL(API+path).openConnection();
  try{c.setConnectTimeout(20000);c.setReadTimeout(30000);c.setInstanceFollowRedirects(false);c.setDoOutput(true);
   c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("X-Bingwa-Worker-Token",Vault.open(p.getString("token","")));
   c.getOutputStream().write(body.toString().getBytes("UTF-8"));int code=c.getResponseCode();String text="";
   if(code==200){Scanner s=new Scanner(c.getInputStream(),"UTF-8").useDelimiter("\\A");text=s.hasNext()?s.next():"";}
   return new String[]{String.valueOf(code),text};}finally{c.disconnect();}}
}
