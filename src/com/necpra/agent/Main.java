package com.necpra.agent;

import android.app.Activity;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.*;
import android.os.*;
import android.provider.Settings;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.*;

public class Main extends Activity {
 static final String EXAMPLE="{\n \"saf-1gb-1h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"1:Sh20=1GB,1hr\",\"1\"],[\"Select payment mode\",\"1\"]]},\n \"saf-250mb-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"2:Sh20=250MB,24hr\",\"2\"],[\"Select payment mode\",\"1\"]]},\n \"saf-750mb-50sms-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"3:Sh50=750MB+50SMS,24hr\",\"3\"],[\"Select payment mode\",\"1\"]]},\n \"saf-400mb-7d\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"4:Sh50=400MB,7days\",\"4\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1-5gb-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"5:Sh99=1.5GB,24hr\",\"5\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1gb-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"6:Sh55=1GB till midnight\",\"6\"],[\"Select payment mode\",\"1\"]]},\n \"saf-1-5gb-3h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Data Bundles\",\"2\"],[\"customer number\",\"{phone}\"],[\"7:Sh50=1.5GB,3hr\",\"7\"],[\"Select payment mode\",\"1\"]]},\n \"saf-20min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"3.Sh20 (20 Mins\",\"3\"],[\"Select payment mode\",\"1\"]]},\n \"saf-50min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"4.Sh50 (50 Mins\",\"4\"],[\"Select payment mode\",\"1\"]]},\n \"saf-100min-midnight\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"5.Sh100 (100 Mins\",\"5\"],[\"Select payment mode\",\"1\"]]},\n \"saf-150min-5h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"9.Sh50 (150 Minutes\",\"9\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air40-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"6\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air100-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"7.Sh50 (100 Bob\",\"7\"],[\"Select payment mode\",\"1\"]]},\n \"saf-air200-24h\": {\"code\":\"*180*5#\",\"success\":\"submitted successfully\",\"steps\":[[\"Sell Calls\",\"1\"],[\"customer number\",\"{phone}\"],[\"6.Sh20 (40\",\"98\"],[\"8.Sh100 (200 Bob\",\"8\"],[\"Select payment mode\",\"1\"]]}\n}";

 static final int BRAND=0xFF0D47A1, INK=0xFF172033, MUTED=0xFF667085, LINE=0xFFD8E0EB, BG=0xFFF3F6FB, GOOD=0xFF087443, BAD=0xFFB42318, WARN=0xFF9A6700;

 SharedPreferences p;
 EditText token,pin,flows,phone,smsSender,smsWords; Spinner bundle,simPick,payPick; EditText payee; final List<String> sims=new ArrayList<String>();
 TextView headline,subline,logView,mainButton;
 TextView[] marks=new TextView[4], actions=new TextView[4];
 final List<String> ids=new ArrayList<String>();
 final Handler h=new Handler();

 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  p=getSharedPreferences("agent",0);
  getWindow().setStatusBarColor(BRAND);
  getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

  ScrollView scroll=new ScrollView(this); scroll.setBackgroundColor(BG); scroll.setFillViewport(true);
  LinearLayout page=column(); scroll.addView(page);

  // Header: what the agent is doing right now
  LinearLayout head=column(); head.setBackgroundColor(BRAND); head.setPadding(dp(20),dp(22),dp(20),dp(22));
  TextView brand=text(head,"NECPRA AGENT",12,0xCCFFFFFF,true); brand.setLetterSpacing(0.14f);
  headline=text(head,"",26,Color.WHITE,true); space(headline,6);
  subline=text(head,"",14,0xE6FFFFFF,false); space(subline,4);
  page.addView(head);

  LinearLayout body=column(); body.setPadding(dp(16),dp(4),dp(16),dp(24)); page.addView(body);

  mainButton=button(body,"",true,new View.OnClickListener(){public void onClick(View v){toggle();}});

  LinearLayout setup=card(body,"Phone setup",null);
  check(setup,0,"Phone calls allowed",new View.OnClickListener(){public void onClick(View v){requestPermissions(new String[]{"android.permission.CALL_PHONE","android.permission.READ_PHONE_STATE"},1);}});
  check(setup,1,"Agent turned on in Accessibility",new View.OnClickListener(){public void onClick(View v){startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));}});
  check(setup,2,"Worker token saved",new View.OnClickListener(){public void onClick(View v){token.requestFocus();}});

  check(setup,3,"Delivery SMS allowed",new View.OnClickListener(){public void onClick(View v){requestPermissions(new String[]{"android.permission.RECEIVE_SMS"},2);}});

  LinearLayout proof=card(body,"Delivery proof","Copy these from a real Safaricom SMS received after a bundle was delivered. An order is successful only when that SMS names the customer's number.");
  smsSender=field(proof,"SMS sender name","Exactly as shown on the SMS",InputType.TYPE_CLASS_TEXT);
  smsWords=field(proof,"Words that mean delivered","A phrase from that SMS",InputType.TYPE_CLASS_TEXT);
  smsSender.setText(Agent.smsSender(p));smsWords.setText(Agent.smsWords(p));
  button(proof,"Save",false,new View.OnClickListener(){public void onClick(View v){if(save())toast("Saved");}});

  LinearLayout line=card(body,"Agent SIM and payment","Choose the SIM registered for Bingwa. M-Pesa is used only when the PIN and prompt name are saved.");
  label(line,"Agent SIM");simPick=new Spinner(this);line.addView(simPick,new LinearLayout.LayoutParams(-1,dp(48)));
  label(line,"Pay bundles with");payPick=new Spinner(this);
  ArrayAdapter<String> pays=new ArrayAdapter<String>(this,android.R.layout.simple_spinner_item,new String[]{"Airtime first, then M-Pesa","Airtime only","M-Pesa only"});
  pays.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);payPick.setAdapter(pays);
  payPick.setSelection(java.util.Arrays.asList("auto","airtime","mpesa").indexOf(Agent.payMode(p)));line.addView(payPick,new LinearLayout.LayoutParams(-1,dp(48)));
  payee=field(line,"Name shown on the M-Pesa PIN prompt","For M-Pesa: copy it exactly",InputType.TYPE_CLASS_TEXT);
  payee.setText(p.getString("payee",""));
  button(line,"Save",false,new View.OnClickListener(){public void onClick(View v){if(save())toast("Saved");}});

  LinearLayout keys=card(body,"Connection","Both are encrypted on this phone and never shown again.");
  token=field(keys,"Worker token (same as on Render)","Paste token",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  pin=field(keys,"M-Pesa PIN (only for M-Pesa payment)","Leave empty if not needed",InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD);
  button(keys,"Save",false,new View.OnClickListener(){public void onClick(View v){if(save())toast("Saved");}});

  LinearLayout test=card(body,"Test a bundle","Walks through the menu and stops before the last step, so nothing is bought.");
  label(test,"Bundle");
  bundle=new Spinner(this);
  test.addView(bundle,new LinearLayout.LayoutParams(-1,dp(48)));
  phone=field(test,"Recipient number","07XX XXX XXX",InputType.TYPE_CLASS_PHONE);
  button(test,"Run test",false,new View.OnClickListener(){public void onClick(View v){runTest();}});

  LinearLayout activity=card(body,"Recent activity",null);
  logView=text(activity,"",13,INK,false); logView.setTextIsSelectable(true); logView.setLineSpacing(dp(3),1f);

  LinearLayout advanced=card(body,"Menu steps","Change these only when Safaricom changes the menu wording.");
  final LinearLayout editor=column(); editor.setVisibility(View.GONE);
  final TextView show=button(advanced,"Show menu steps",false,null);
  advanced.addView(editor);
  flows=field(editor,"Steps per bundle (JSON)","",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_MULTI_LINE|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
  flows.setTypeface(Typeface.MONOSPACE); flows.setTextSize(12); flows.setHorizontallyScrolling(false);
  flows.setText(p.getString("flows4",EXAMPLE));
  button(editor,"Save menu steps",false,new View.OnClickListener(){public void onClick(View v){if(save()){loadBundles();toast("Menu steps saved");}}});
  button(editor,"Restore default steps",false,new View.OnClickListener(){public void onClick(View v){flows.setText(EXAMPLE);toast("Defaults restored. Press Save menu steps to keep them.");}});
  show.setOnClickListener(new View.OnClickListener(){public void onClick(View v){boolean open=editor.getVisibility()!=View.VISIBLE;editor.setVisibility(open?View.VISIBLE:View.GONE);show.setText(open?"Hide menu steps":"Show menu steps");}});

  setContentView(scroll);
  loadBundles();
 }

 @Override protected void onResume(){super.onResume();h.removeCallbacks(refresh);h.post(refresh);}
 @Override protected void onPause(){super.onPause();h.removeCallbacks(refresh);}
 final Runnable refresh=new Runnable(){public void run(){update();h.postDelayed(this,2000);}};

 boolean callsAllowed(){return Agent.callsAllowed(this);}

 void loadSims(){
  if(!sims.isEmpty()||!callsAllowed())return;
  android.telecom.TelecomManager tm=(android.telecom.TelecomManager)getSystemService(TELECOM_SERVICE);
  List<String> names=new ArrayList<String>();
  for(android.telecom.PhoneAccountHandle h:tm.getCallCapablePhoneAccounts()){
   String name="";try{android.telecom.PhoneAccount a=tm.getPhoneAccount(h);name=a.getLabel()+(a.getAddress()==null?"":" "+a.getAddress().getSchemeSpecificPart());}catch(Exception ignored){}
   sims.add(h.getId());names.add("SIM "+sims.size()+"  "+name);
  }
  if(sims.size()>1){sims.add(0,"");names.add(0,"Choose the agent SIM");}
  ArrayAdapter<String> a=new ArrayAdapter<String>(this,android.R.layout.simple_spinner_item,names);
  a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);simPick.setAdapter(a);
  simPick.setSelection(Math.max(0,sims.indexOf(p.getString("sim",""))));}
 boolean serviceOn(){String on=Settings.Secure.getString(getContentResolver(),Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
  return on!=null&&(on.contains(getPackageName()+"/.Agent")||on.contains(getPackageName()+"/"+Agent.class.getName()));}
 boolean tokenSaved(){return p.getString("token","").length()>0;}

 void update(){
  loadSims();
  boolean[] ok={callsAllowed(),serviceOn(),tokenSaved(),checkSelfPermission("android.permission.RECEIVE_SMS")==0};
  String[] todo={"Allow","Turn on","Add","Allow"};
  int missing=0;
  for(int i=0;i<4;i++){
   marks[i].setText(ok[i]?"\u2713":"!"); marks[i].setBackground(dot(ok[i]?GOOD:WARN));
   actions[i].setText(ok[i]?"Done":todo[i]); actions[i].setTextColor(ok[i]?MUTED:BRAND); actions[i].setEnabled(!ok[i]);
   if(!ok[i])missing++;
  }
  boolean auto=p.getBoolean("auto",false);
  String why=p.getString("why",""),net=p.getString("net","");
  long age=System.currentTimeMillis()-p.getLong("seen",0);
  if(!auto){headline.setText("Stopped");subline.setText(missing>0?"Finish phone setup below ("+missing+" left).":"Payments are blocked. Press Start to take paid orders.");}
  else if(missing>0){headline.setText("Not working");subline.setText("Finish phone setup below ("+missing+" left).");}
  else if(why.length()>0&&!why.equals("Stopped")){headline.setText("Paused");subline.setText(why+". Payments are blocked.");}
  else if(net.length()>0){headline.setText("Not connected");subline.setText(net);}
  else if(age<150000){headline.setText("\u25CF Online");subline.setText("Server checked in "+age/1000+" s ago. Keep this phone charging on the agent SIM.");}
  else{headline.setText("Connecting\u2026");subline.setText("Waiting for the server to answer.");}
  if(auto)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  mainButton.setText(auto?"Stop automatic orders":"Start automatic orders");
  mainButton.setBackground(ripple(box(auto?BAD:BRAND,auto?BAD:BRAND)));
  String log=p.getString("log","").trim();
  logView.setText(log.length()==0?"Nothing yet. Orders and test results appear here.":log.replace("\n","\n\n"));
  logView.setTextColor(log.length()==0?MUTED:INK);
 }

 void toggle(){
  if(p.getBoolean("auto",false)){p.edit().putBoolean("auto",false).remove("test").apply();toast("Stopped");update();return;}
  if(!save())return;
  if(!callsAllowed()||!serviceOn()||!tokenSaved()||checkSelfPermission("android.permission.RECEIVE_SMS")!=0){toast("Not started: finish phone setup first");update();return;}
  try{JSONObject all=new JSONObject(flows.getText().toString());Iterator<String> k=all.keys();
   while(k.hasNext()){String id=k.next();if(all.getJSONObject(id).optString("success").trim().length()==0){toast("Not started: success words missing for "+id);return;}}
  }catch(Exception e){toast("Not started: menu steps are invalid");return;}
  p.edit().putBoolean("auto",true).putString("why","").putString("net","").putLong("seen",0).apply();toast("Automatic orders on");update();
 }

 void runTest(){
  String to=phone.getText().toString().replaceAll("[\\s-]","");
  if(!to.matches("0[17]\\d{8}")){phone.setError("Enter a number like 0712345678");phone.requestFocus();return;}
  if(ids.isEmpty()){toast("No bundles in menu steps");return;}
  if(!callsAllowed()||!serviceOn()){toast("Allow calls and turn on the agent first");return;}
  if(!save())return;
  p.edit().putString("test",ids.get(bundle.getSelectedItemPosition())+" "+to).apply();
  toast("Test starts within 20 seconds");
 }

 void loadBundles(){
  ids.clear(); List<String> names=new ArrayList<String>();
  try{JSONObject all=new JSONObject(p.getString("flows4",EXAMPLE));Iterator<String> k=all.keys();while(k.hasNext())ids.add(k.next());}catch(Exception e){toast("Saved menu steps are invalid");}
  Collections.sort(ids);
  for(String id:ids)names.add(id.replace("saf-","").replace("1-5","1.5").replace("air","airtime ").replace("-"," "));
  ArrayAdapter<String> a=new ArrayAdapter<String>(this,android.R.layout.simple_spinner_item,names);
  a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
  bundle.setAdapter(a);
 }

 boolean save(){try{
   new JSONObject(flows.getText().toString());
   SharedPreferences.Editor e=p.edit().putString("flows4",flows.getText().toString());
   if(token.length()>0){String t=token.getText().toString().trim();if(t.length()<32){token.setError("The token has at least 32 characters");return false;}e.putString("token",Vault.seal(t));}
   if(pin.length()>0)e.putString("pin",Vault.seal(pin.getText().toString().trim()));
   e.putString("paymode",new String[]{"auto","airtime","mpesa"}[payPick.getSelectedItemPosition()]).putString("payee",payee.getText().toString().trim());
   if(!sims.isEmpty())e.putString("sim",sims.get(Math.max(0,simPick.getSelectedItemPosition())));
   e.putString("sms_sender",smsSender.getText().toString().trim()).putString("sms_words",smsWords.getText().toString().trim());
   e.apply();token.setText("");pin.setText("");update();return true;
  }catch(Exception x){toast("Not saved: "+x.getMessage());return false;}}

 /* ---- view helpers ---- */
 int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
 LinearLayout column(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
 void space(View v,int top){((LinearLayout.LayoutParams)v.getLayoutParams()).topMargin=dp(top);}
 TextView text(LinearLayout l,String s,int sp,int color,boolean bold){TextView t=new TextView(this);t.setText(s);t.setTextSize(sp);t.setTextColor(color);
  if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);l.addView(t,new LinearLayout.LayoutParams(-1,-2));return t;}
 GradientDrawable box(int fill,int stroke){GradientDrawable g=new GradientDrawable();g.setColor(fill);g.setCornerRadius(dp(12));g.setStroke(dp(1),stroke);return g;}
 GradientDrawable dot(int color){GradientDrawable g=new GradientDrawable();g.setShape(GradientDrawable.OVAL);g.setColor(color);return g;}
 Drawable ripple(Drawable d){return new RippleDrawable(ColorStateList.valueOf(0x33000000),d,null);}
 LinearLayout card(LinearLayout parent,String title,String hint){LinearLayout c=column();c.setBackground(box(Color.WHITE,0xFFE3E8EF));c.setPadding(dp(16),dp(16),dp(16),dp(16));
  text(c,title,17,INK,true);if(hint!=null)space(text(c,hint,13,MUTED,false),4);
  LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(12);parent.addView(c,lp);return c;}
 void label(LinearLayout l,String s){TextView t=text(l,s,13,INK,true);LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)t.getLayoutParams();lp.topMargin=dp(12);lp.bottomMargin=dp(6);}
 EditText field(LinearLayout l,String name,String hint,int type){label(l,name);EditText e=new EditText(this);e.setInputType(type);e.setHint(hint);e.setTextSize(15);e.setTextColor(INK);e.setHintTextColor(0xFF98A2B3);
  e.setBackground(box(Color.WHITE,LINE));e.setPadding(dp(12),dp(12),dp(12),dp(12));l.addView(e,new LinearLayout.LayoutParams(-1,-2));return e;}
 TextView button(LinearLayout l,String s,boolean primary,View.OnClickListener c){TextView b=new TextView(this);b.setText(s);b.setTextSize(15);b.setTypeface(Typeface.DEFAULT_BOLD);b.setGravity(Gravity.CENTER);
  b.setTextColor(primary?Color.WHITE:BRAND);b.setBackground(ripple(primary?box(BRAND,BRAND):box(0xFFEDF3FD,0xFFEDF3FD)));b.setMinHeight(dp(primary?54:48));b.setPadding(dp(12),dp(8),dp(12),dp(8));
  b.setClickable(true);b.setFocusable(true);b.setOnClickListener(c);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(12);l.addView(b,lp);return b;}
 void check(LinearLayout l,int i,String name,View.OnClickListener c){LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setMinimumHeight(dp(52));
  marks[i]=new TextView(this);marks[i].setGravity(Gravity.CENTER);marks[i].setTextColor(Color.WHITE);marks[i].setTypeface(Typeface.DEFAULT_BOLD);row.addView(marks[i],dp(26),dp(26));
  TextView t=new TextView(this);t.setText(name);t.setTextSize(14);t.setTextColor(INK);t.setPadding(dp(12),0,dp(8),0);row.addView(t,new LinearLayout.LayoutParams(0,-2,1));
  actions[i]=new TextView(this);actions[i].setTextSize(14);actions[i].setTypeface(Typeface.DEFAULT_BOLD);actions[i].setGravity(Gravity.CENTER);actions[i].setMinWidth(dp(64));actions[i].setMinHeight(dp(48));
  actions[i].setOnClickListener(c);row.addView(actions[i]);l.addView(row,new LinearLayout.LayoutParams(-1,-2));}
 void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
}
