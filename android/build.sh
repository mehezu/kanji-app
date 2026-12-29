#!/usr/bin/env bash
# android/build.sh <shell version> <web version> : builds and signs release/kigumi-<shell>.apk
# Needs ANDROID_HOME (platform 35, build-tools 35.0.0) and KIGUMI_KEYS (folder with kigumi.keystore and password.txt).
set -euo pipefail
cd "$(dirname "$0")"
V=$1; WV=$2; BT="$ANDROID_HOME/build-tools/35.0.0"; JAR="$ANDROID_HOME/platforms/android-35/android.jar"
rm -rf build && mkdir -p build/{classes,gen,assets/web}
(cd ../web && node build.mjs ../android/build/assets/web && node fonts.mjs ../android/build/assets/fonts)
echo "{\"version\":$WV}" > build/assets/web/version.json
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 35 --version-code "$V" --version-name "1.$V" -A build/assets --java build/gen -0 woff2 -o build/base.apk build/res.zip
javac -nowarn --release 11 -cp "$JAR" -d build/classes $(find src build/gen -name '*.java') 2>&1 | grep -v 'JAVA_OPTIONS\|TOOL_OPTIONS' || true
test -f build/classes/com/morihays/kigumi/MainActivity.class
"$BT/d8" --release --min-api 26 --lib "$JAR" --output build $(find build/classes -name '*.class')
(cd build && zip -q base.apk classes.dex)
"$BT/zipalign" -f -p 4 build/base.apk build/aligned.apk
"$BT/apksigner" sign --ks "$KIGUMI_KEYS/kigumi.keystore" --ks-pass "file:$KIGUMI_KEYS/password.txt" --out "../release/kigumi-$V.apk" build/aligned.apk
rm -f ../release/*.idsig
"$BT/apksigner" verify --min-sdk-version 26 "../release/kigumi-$V.apk"
"$BT/dexdump" build/classes.dex | grep -c 'Lcom/morihays/kigumi/MainActivity;' >/dev/null
ls -la "../release/kigumi-$V.apk"
