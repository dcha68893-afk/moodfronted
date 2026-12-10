# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# ---------------------------------------------------------------------------
# Necpra release rules (only applied when building with -PNECPA_MINIFY=true).
# Not yet device-tested: validate every item in docs/RELEASE_CHECKLIST.md on a
# minified build before shipping one to production.
# ---------------------------------------------------------------------------
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Capacitor bridge + plugins (JS <-> native via reflection / @CapacitorPlugin / @PluginMethod)
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { @com.getcapacitor.annotation.PermissionCallback <methods>; @com.getcapacitor.PluginMethod public <methods>; }
-keep class com.capacitorjs.plugins.** { *; }
-keep class org.apache.cordova.** { *; }
-dontwarn com.getcapacitor.**

# App code reachable from the WebView bridge, manifest, services and receivers
-keep class com.necpa.** { *; }
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }

# Room (annotation-processed, reflection on entities/DAOs)
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class *
-dontwarn androidx.room.paging.**

# Socket.IO / Engine.IO / OkHttp / Okio
-keep class io.socket.** { *; }
-dontwarn io.socket.**
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.json.**

# Firebase Messaging
-keep class com.google.firebase.messaging.** { *; }
-dontwarn com.google.firebase.**

# WorkManager workers are instantiated by class name
-keep class * extends androidx.work.ListenableWorker { public <init>(...); }
