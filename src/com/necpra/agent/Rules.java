package com.necpra.agent;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Decisions that protect money. Plain Java so they can be tested without a phone. */
final class Rules {
 private static final Pattern BAD=Pattern.compile("(?i)fail|unsuccessful|unable|insufficient|declined|rejected|cannot|could not|not (been )?(successful|sent|delivered|processed|completed|received)");

 /** +2547XXXXXXXX, 2547..., 07... to 07XXXXXXXX; null if it is not a Kenyan mobile number. */
 static String local(String number){
  String d=number==null?"":number.replaceAll("[\\s+-]","");
  if(!d.matches("(254|0)?[17]\\d{8}"))return null;
  return "0"+d.substring(d.length()-9);
 }

 /** True only for the configured sender's success SMS that names this recipient. */
 static boolean deliverySms(String sender,String body,String wantSender,String wantWords,String phone){
  if(sender==null||body==null||phone==null||phone.length()<9)return false;
  if(wantSender.trim().length()==0||wantWords.trim().length()==0)return false;
  if(!sender.trim().equalsIgnoreCase(wantSender.trim()))return false;
  if(sender.replaceAll("[^A-Za-z]","").equalsIgnoreCase("MPESA"))return false; // proves payment, not delivery
  if(!body.toLowerCase().contains(wantWords.trim().toLowerCase())||BAD.matcher(body).find())return false;
  String tight=body.replaceAll("(?<=\\d)[ -](?=\\d)","");
  return Pattern.compile("(?<!\\d)(?:\\+?254|0)?"+phone.substring(phone.length()-9)+"(?!\\d)").matcher(tight).find();
 }

 /** The price on the last menu choice ("Sh20=..." or "Sh20 (..."), or -1 if the steps name none. */
 static long price(String steps){
  Matcher m=Pattern.compile("(?i)Sh\\s?(\\d+)\\s?[=(]").matcher(steps);
  long last=-1;while(m.find())last=Long.parseLong(m.group(1));return last;
 }

 /** The number shown beside "M-Pesa" on the payment screen, or null. */
 static String mpesaOption(String screen){
  Matcher m=Pattern.compile("(?i)(?<![\\d.])(\\d{1,2})\\s*[:.)\\-]\\s*m-?pesa").matcher(screen);
  return m.find()?m.group(1):null;
 }

 /** A PIN is typed only into an M-Pesa prompt naming the expected payee and the exact amount. */
 static boolean mpesaPrompt(String screen,String amount,String payee){
  String s=screen.toLowerCase().replace(",",""),who=payee.trim().toLowerCase().replace(",","");
  if(who.length()<3||!s.contains("pin")||!(s.contains("m-pesa")||s.contains("mpesa"))||!s.contains(who))return false;
  return Pattern.compile("(ksh|kes|sh)s?\\.?\\s?"+amount+"(\\.00)?(?!\\.?\\d)").matcher(s).find();
 }
}
