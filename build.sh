#!/bin/sh
# needs: aapt android-sdk-platform-23 dalvik-exchange apksigner zipalign openjdk-17 (Ubuntu/Debian)
set -e
J=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf out && mkdir -p out/classes
javac -nowarn -source 8 -target 8 -classpath $J -d out/classes src/com/necpra/agent/*.java
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/classes
aapt package -f -M AndroidManifest.xml -S res -I $J -F out/raw.apk
(cd out && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 out/raw.apk out/aligned.apk
[ -f agent.keystore ] || keytool -genkeypair -keystore agent.keystore -storepass agentpass -keypass agentpass -alias a -keyalg RSA -validity 9000 -dname CN=NECPRA
apksigner sign --ks agent.keystore --ks-pass pass:agentpass --out out/necpra-agent.apk out/aligned.apk
apksigner verify out/necpra-agent.apk && echo BUILT
