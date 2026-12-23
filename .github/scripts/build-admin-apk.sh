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

test -f android/app/build.gradle || { echo "::error::Android project missing; run expo prebuild first."; exit 1; }

mkdir -p android/keystore
STORE_FILE="$ROOT/apps/admin-app/android/keystore/release.p12"
if [ -n "${VIP_KEYSTORE_BASE64:-}" ]; then
  CLEANED=$(printf '%s' "$VIP_KEYSTORE_BASE64" | tr -d '\n\r[:space:]')
  printf '%s' "$CLEANED" | base64 -d > "$STORE_FILE"
elif [ -s "$ROOT/android/keystore/vipyemen-release.p12" ]; then
  cp "$ROOT/android/keystore/vipyemen-release.p12" "$STORE_FILE"
else
  echo "::error::Official release keystore is unavailable; refusing Debug signing."
  exit 1
fi
test -s "$STORE_FILE" || { echo "::error::Official release keystore could not be restored."; exit 1; }
test -n "${VIP_KEYSTORE_PASSWORD:-}" || { echo "::error::Missing official keystore password."; exit 1; }
test -n "${VIP_KEY_ALIAS:-}" || { echo "::error::Missing official key alias."; exit 1; }
test -n "${VIP_KEY_PASSWORD:-}" || { echo "::error::Missing official key password."; exit 1; }

if ! keytool -list -keystore "$STORE_FILE" -storepass "$VIP_KEYSTORE_PASSWORD" -alias "$VIP_KEY_ALIAS" >/dev/null; then
  echo "::error::keytool verification failed for alias=$VIP_KEY_ALIAS"
  exit 1
fi
echo "keystore OK"

export VIP_KEYSTORE_FILE="$STORE_FILE"
export VIP_VERSION_NAME VIP_VERSION_CODE
node scripts/configure-android.mjs

cd android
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
ZIPALIGN=$(find "${ANDROID_HOME:-/usr/local/lib/android/sdk}/build-tools" -name zipalign -type f | sort -V | tail -1)
[[ -x "$AAPT" ]] || { echo "::error::aapt2 not found"; exit 1; }
[[ -x "$APKSIGNER" ]] || { echo "::error::apksigner not found"; exit 1; }
[[ -x "$ZIPALIGN" ]] || { echo "::error::zipalign not found"; exit 1; }

BADGING=$("$AAPT" dump badging "$APK")
PACKAGE_LINE=$(printf '%s\n' "$BADGING" | awk '/^package:/ {print; exit}')
[[ "$PACKAGE_LINE" == *"name='com.vipyemen.admin'"* ]] || { echo "::error::Wrong APK package: $PACKAGE_LINE"; exit 1; }
[[ "$PACKAGE_LINE" == *"versionCode='${VIP_VERSION_CODE}'"* ]] || { echo "::error::Wrong APK versionCode: $PACKAGE_LINE"; exit 1; }
[[ "$PACKAGE_LINE" == *"versionName='${VIP_VERSION_NAME}'"* ]] || { echo "::error::Wrong APK versionName: $PACKAGE_LINE"; exit 1; }

CERT=$("$APKSIGNER" verify --verbose --print-certs "$APK" 2>&1) || { echo "::error::APK signature verification failed: $CERT"; exit 1; }
printf '%s\n' "$CERT" | grep -E "Verified using v[123] scheme|Signer #1 certificate (SHA-256|SHA-1) digest" || true
printf '%s\n' "$CERT" | grep -q "Verified using v2 scheme (APK Signature Scheme v2): true" || { echo "::error::APK is missing APK Signature Scheme v2"; exit 1; }
FP256=$(printf '%s\n' "$CERT" | grep -i "certificate SHA-256 digest" | head -1 | awk '{print $NF}' | tr -d ':' | tr '[:lower:]' '[:upper:]')
FP1=$(printf '%s\n' "$CERT" | grep -i "certificate SHA-1 digest" | head -1 | awk '{print $NF}' | tr -d ':' | tr '[:lower:]' '[:upper:]')
EXPECT256="FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B"
[[ "$FP256" == "$EXPECT256" ]] || { echo "::error::Admin signing certificate mismatch: $FP256"; exit 1; }

jarsigner -verify "$AAB" | grep -q "jar verified" || { echo "::error::AAB signature invalid"; exit 1; }

# 16 KB page-size devices (Android 15+) reject APKs whose 64-bit libraries are
# aligned to 4 KB only, and the installer shows "There was a problem parsing
# the package". Gate every admin build on both ELF and ZIP 16 KB alignment.
python3 - "$APK" <<'PY'
import struct, sys, zipfile
apk = sys.argv[1]
z = zipfile.ZipFile(apk)
bad = []
checked = 0
for info in z.infolist():
    if not info.filename.endswith('.so'):
        continue
    data = z.read(info)
    if len(data) < 64 or data[:4] != b'\x7fELF':
        bad.append((info.filename, 'not an ELF file'))
        continue
    if data[4] != 2:  # 32-bit libraries are not part of the 16 KB rule
        continue
    e_phoff = struct.unpack_from('<Q', data, 32)[0]
    e_phentsize = struct.unpack_from('<H', data, 54)[0]
    e_phnum = struct.unpack_from('<H', data, 56)[0]
    aligns = []
    for i in range(e_phnum):
        off = e_phoff + i * e_phentsize
        if struct.unpack_from('<I', data, off)[0] == 1:  # PT_LOAD
            aligns.append(struct.unpack_from('<Q', data, off + 48)[0])
    checked += 1
    if not aligns or min(aligns) < 16384:
        bad.append((info.filename, min(aligns) if aligns else 0))
if bad:
    print('::error::64-bit native libraries are not 16 KB aligned:', bad[:10])
    sys.exit(1)
print(f'ELF 16 KB alignment OK ({checked} 64-bit libraries checked)')
PY

if ! "$ZIPALIGN" -c -P 16 4 "$APK" >/tmp/admin-zipalign.txt 2>&1; then
  tail -n 20 /tmp/admin-zipalign.txt
  echo "::error::APK is not 16 KB ZIP aligned"
  exit 1
fi
echo "ZIP 16 KB alignment OK"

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
- 16 KB page size compatible: ELF and ZIP alignment verified.
- Commit: https://github.com/${GITHUB_REPOSITORY:-vipyemen1/ViPYemen}/commit/${GITHUB_SHA:-local}
EOF
ls -lh admin-out/
