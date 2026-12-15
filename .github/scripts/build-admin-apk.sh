#!/usr/bin/env bash
# Build the signed admin APK/AAB with the same institutional keystore.
# Used by the `admin` job in .github/workflows/release.yml.
# Env: VIP_VERSION_NAME, VIP_VERSION_CODE, VIP_KEYSTORE_BASE64,
#      VIP_KEYSTORE_PASSWORD, VIP_KEY_ALIAS, VIP_KEY_PASSWORD, ANDROID_HOME.
set -euo pipefail
touch /tmp/admin-gradle.log

echo "=== admin build start ==="
echo "VIP_VERSION_NAME=${VIP_VERSION_NAME} VIP_VERSION_CODE=${VIP_VERSION_CODE}"

: "${VIP_VERSION_NAME:?VIP_VERSION_NAME is required}"
: "${VIP_VERSION_CODE:?VIP_VERSION_CODE is required}"

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/apps/admin-app"

echo "Admin version: ${VIP_VERSION_NAME} (${VIP_VERSION_CODE})"
ls -lh app.json

cd android
python3 - <<'PY2'
import os, re
p='app/build.gradle'
s=open(p).read()
print('--- build.gradle before patch ---')
print(s[:1600])
if "VIP_UPLOAD_STORE_FILE" not in s:
    if "keystore.properties" not in s:
        inject = '''
def keystorePropertiesFile = rootProject.file("keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) { keystoreProperties.load(new FileInputStream(keystorePropertiesFile)) }
'''
        s = s.replace("android {", inject + "android {", 1)
    release_block = '''
        release {
            if (keystoreProperties['VIP_UPLOAD_STORE_FILE']) {
                storeFile file(keystoreProperties['VIP_UPLOAD_STORE_FILE'])
                storePassword keystoreProperties['VIP_UPLOAD_STORE_PASSWORD']
                keyAlias keystoreProperties['VIP_UPLOAD_KEY_ALIAS']
                keyPassword keystoreProperties['VIP_UPLOAD_KEY_PASSWORD']
            } else {
                throw new GradleException('Release signing keystore is required; Debug signing is forbidden.')
            }
        }
'''
    # Insert the release signingConfig right after the signingConfigs opening brace.
    m = re.search(r"signingConfigs\s*\{", s)
    if not m:
        raise SystemExit('signingConfigs block not found in build.gradle')
    s = s[:m.end()] + release_block + s[m.end():]
    # Every debug signing reference must become the release one.
    s = s.replace("signingConfig signingConfigs.debug", "signingConfig signingConfigs.release")
    open(p,'w').write(s)
    print('patched signing')
else:
    print('signing already patched')
s=open(p).read()
if 'signingConfigs.release' not in s or 'VIP_UPLOAD_STORE_FILE' not in s:
    raise SystemExit('release signing patch did not apply')
print('--- build.gradle after patch ---')
print(s[:2200])
colors='app/src/main/res/values/colors.xml'
if os.path.exists(colors):
    c=open(colors).read()
    if 'splashscreen_background' not in c:
        c=c.replace('</resources>', '  <color name="splashscreen_background">#0B1B2B</color>\n</resources>')
        open(colors,'w').write(c)
else:
    os.makedirs(os.path.dirname(colors), exist_ok=True)
    open(colors,'w').write('<resources>\n  <color name="splashscreen_background">#0B1B2B</color>\n</resources>\n')
PY2

mkdir -p keystore
if [ -n "${VIP_KEYSTORE_BASE64:-}" ]; then
  CLEANED=$(printf '%s' "$VIP_KEYSTORE_BASE64" | tr -d '\n\r[:space:]')
  printf '%s' "$CLEANED" | base64 -d > keystore/release.p12
  STORE_FILE="keystore/release.p12"
else
  STORE_FILE="../../../native/android/keystore/vipyemen-release.p12"
  test -s "$STORE_FILE" || { echo "::error::Official release keystore is unavailable; refusing Debug signing."; exit 1; }
fi
test -n "${VIP_KEYSTORE_PASSWORD:-}" || { echo "::error::Missing official keystore password."; exit 1; }
test -n "${VIP_KEY_ALIAS:-}" || { echo "::error::Missing official key alias."; exit 1; }
test -n "${VIP_KEY_PASSWORD:-}" || { echo "::error::Missing official key password."; exit 1; }
STORE_FILE="$(realpath "$STORE_FILE")"
echo "keystore configured: $STORE_FILE"
echo "verifying keystore..."
if ! keytool -list -keystore "$STORE_FILE" -storepass "$VIP_KEYSTORE_PASSWORD" -alias "$VIP_KEY_ALIAS"; then
  echo "::error::keytool verification failed for alias=$VIP_KEY_ALIAS"
  exit 1
fi
echo "keystore OK"
cat > keystore.properties <<EOF
VIP_UPLOAD_STORE_FILE=$STORE_FILE
VIP_UPLOAD_STORE_PASSWORD=$VIP_KEYSTORE_PASSWORD
VIP_UPLOAD_KEY_ALIAS=$VIP_KEY_ALIAS
VIP_UPLOAD_KEY_PASSWORD=$VIP_KEY_PASSWORD
EOF
echo "keystore configured"

chmod +x gradlew
unset JAVA_OPTS
set +e
./gradlew assembleRelease bundleRelease --no-daemon --stacktrace --console=plain > /tmp/admin-gradle.log 2>&1
GRADLE_STATUS=$?
set -e
if [ "$GRADLE_STATUS" -ne 0 ]; then
  echo "::error::gradle exited with $GRADLE_STATUS"
  tail -n 80 /tmp/admin-gradle.log
  exit "$GRADLE_STATUS"
fi
tail -n 10 /tmp/admin-gradle.log

cd "$ROOT"
APK="apps/admin-app/android/app/build/outputs/apk/release/app-release.apk"
AAB="apps/admin-app/android/app/build/outputs/bundle/release/app-release.aab"
test -s "$APK" && test -s "$AAB" || { echo "::error::Admin APK/AAB output missing"; exit 1; }
AAPT=$(find "${ANDROID_HOME:-/usr/local/lib/android/sdk}/build-tools" -name aapt2 -type f | sort -V | tail -1)
APKSIGNER=$(find "${ANDROID_HOME:-/usr/local/lib/android/sdk}/build-tools" -name apksigner -type f | sort -V | tail -1)
[[ -x "$AAPT" ]] || { echo "::error::aapt not found"; exit 1; }
[[ -x "$APKSIGNER" ]] || { echo "::error::apksigner not found"; exit 1; }
BADGING=$("$AAPT" dump badging "$APK")
PACKAGE_LINE=$(printf '%s\n' "$BADGING" | awk '/^package:/ {print; exit}')
[[ "$PACKAGE_LINE" == *"name='com.vipyemen.admin'"* ]] || { echo "::error::Wrong APK package: $PACKAGE_LINE"; exit 1; }
[[ "$PACKAGE_LINE" == *"versionCode='${VIP_VERSION_CODE}'"* ]] || { echo "::error::Wrong APK versionCode: $PACKAGE_LINE"; exit 1; }
[[ "$PACKAGE_LINE" == *"versionName='${VIP_VERSION_NAME}'"* ]] || { echo "::error::Wrong APK versionName: $PACKAGE_LINE"; exit 1; }
CERT=$("$APKSIGNER" verify --print-certs "$APK")
FP256=$(printf '%s\n' "$CERT" | awk -F': ' '/Signer #1 certificate SHA-256 digest:/ {print $2; exit}' | tr -d ':' | tr '[:lower:]' '[:upper:]')
FP1=$(printf '%s\n' "$CERT" | awk -F': ' '/Signer #1 certificate SHA-1 digest:/ {print $2; exit}' | tr -d ':' | tr '[:lower:]' '[:upper:]')
EXPECT256="FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B"
[[ "$FP256" == "$EXPECT256" ]] || { echo "::error::Admin signing certificate mismatch: $FP256"; exit 1; }
jarsigner -verify "$AAB" | grep -q "jar verified" || { echo "::error::AAB signature invalid"; exit 1; }

mkdir -p admin-out
cp "$APK" "admin-out/vip-yemen-admin-v${VIP_VERSION_NAME}.apk"
cp "$AAB" "admin-out/vip-yemen-admin-v${VIP_VERSION_NAME}.aab"
( cd admin-out && sha256sum *.apk *.aab > "vip-yemen-admin-v${VIP_VERSION_NAME}.sha256" )
cat > "admin-out/vip-yemen-admin-v${VIP_VERSION_NAME}-release.md" <<EOF
# ViP Yemen Admin v${VIP_VERSION_NAME}
- Package: com.vipyemen.admin
- versionCode: ${VIP_VERSION_CODE}
- Signing certificate SHA-1: ${FP1}
- Signing certificate SHA-256: ${FP256}
- Commit: https://github.com/${GITHUB_REPOSITORY:-vipyemen1/ViPYemen}/commit/${GITHUB_SHA:-local}
EOF
ls -lh admin-out/
