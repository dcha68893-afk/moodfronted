package com.necpra.agent;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class Rules {
    private static final Pattern BAD = Pattern.compile("(?i)fail|unsuccessful|unable|insufficient|declined|rejected|cannot|could not|not (been )?(successful|sent|delivered|processed|completed|received)");

    Rules() {
    }

    static String local(String str) {
        String replaceAll = str == null ? "" : str.replaceAll("[\\s+-]", "");
        if (replaceAll.matches("(254|0)?[17]\\d{8}")) {
            return "0" + replaceAll.substring(replaceAll.length() - 9);
        }
        return null;
    }

    static boolean deliverySms(String str, String str2, String str3, String str4, String str5) {
        if (str == null || str2 == null || str5 == null || str5.length() < 9 || str3.trim().length() == 0 || str4.trim().length() == 0 || !str.trim().equalsIgnoreCase(str3.trim()) || str.replaceAll("[^A-Za-z]", "").equalsIgnoreCase("MPESA") || !str2.toLowerCase().contains(str4.trim().toLowerCase()) || BAD.matcher(str2).find()) {
            return false;
        }
        return Pattern.compile("(?<!\\d)(?:\\+?254|0)?" + str5.substring(str5.length() - 9) + "(?!\\d)").matcher(str2.replaceAll("(?<=\\d)[ -](?=\\d)", "")).find();
    }

    static long price(String str) {
        Matcher matcher = Pattern.compile("(?i)Sh\\s?(\\d+)\\s?[=(]").matcher(str);
        long j = -1;
        while (matcher.find()) {
            j = Long.parseLong(matcher.group(1));
        }
        return j;
    }

    static String mpesaOption(String str) {
        Matcher matcher = Pattern.compile("(?i)(?<![\\d.])(\\d{1,2})\\s*[:.)\\-]\\s*m-?pesa").matcher(str);
        if (matcher.find()) {
            return matcher.group(1);
        }
        return null;
    }

    static boolean mpesaPrompt(String str, String str2, String str3) {
        String replace = str.toLowerCase().replace(",", "");
        String replace2 = str3.trim().toLowerCase().replace(",", "");
        if (replace2.length() >= 3 && replace.contains("pin") && ((replace.contains("m-pesa") || replace.contains("mpesa")) && replace.contains(replace2))) {
            return Pattern.compile("(ksh|kes|sh)s?\\.?\\s?" + str2 + "(\\.00)?(?!\\.?\\d)").matcher(replace).find();
        }
        return false;
    }
}
