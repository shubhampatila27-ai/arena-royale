#!/usr/bin/env bash
set -euo pipefail

SDK="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$SDK/build-tools/35.0.0"
PLATFORM_JAR="$SDK/platforms/android-35/android.jar"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$ROOT_DIR/android/app/src/main"
OUT_DIR="$ROOT_DIR/android/app/build/sdk-apk"
RELEASE_APK="$ROOT_DIR/releases/v1.0.0/arena-royale-v1.0.0.apk"

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/res_compiled" "$OUT_DIR/gen" "$OUT_DIR/classes" "$OUT_DIR/dex" "$(dirname "$RELEASE_APK")"

echo "[1/6] Compiling Android resources..."
"$BUILD_TOOLS/aapt2" compile --dir "$APP_DIR/res" -o "$OUT_DIR/res_compiled/res.zip"

echo "[2/6] Linking manifest, resources, and bundled web assets..."
"$BUILD_TOOLS/aapt2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$APP_DIR/AndroidManifest.xml" \
  -A "$APP_DIR/assets" \
  --java "$OUT_DIR/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --version-code 1 \
  --version-name "1.0.0" \
  -o "$OUT_DIR/unaligned.apk" \
  "$OUT_DIR/res_compiled/res.zip"

echo "[3/6] Compiling Java sources..."
javac --release 11 \
  -cp "$PLATFORM_JAR" \
  -d "$OUT_DIR/classes" \
  "$APP_DIR/java/com/arenaroyale/app/MainActivity.java" \
  "$OUT_DIR/gen/com/arenaroyale/app/R.java"

echo "[4/6] Dexing bytecode with d8..."
"$BUILD_TOOLS/d8" \
  --lib "$PLATFORM_JAR" \
  --min-api 24 \
  --output "$OUT_DIR/dex" \
  $(find "$OUT_DIR/classes" -name "*.class")

echo "[5/6] Packaging classes.dex into APK & zipaligning..."
(cd "$OUT_DIR/dex" && zip -q -u "$OUT_DIR/unaligned.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -p -f 4 "$OUT_DIR/unaligned.apk" "$OUT_DIR/aligned.apk"

echo "[6/6] Signing APK with release keystore..."
KEYSTORE="$ROOT_DIR/android/arena-royale-release.keystore"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias arena-royale \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass arenaroyale123 -keypass arenaroyale123 \
    -dname "CN=Arena Royale, OU=Games, O=ArenaRoyale, L=Bengaluru, S=KA, C=IN" >/dev/null 2>&1
fi

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias arena-royale \
  --ks-pass pass:arenaroyale123 \
  --key-pass pass:arenaroyale123 \
  --out "$RELEASE_APK" \
  "$OUT_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --verbose "$RELEASE_APK"
ls -lh "$RELEASE_APK"
