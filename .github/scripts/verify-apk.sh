#!/usr/bin/env bash
# Pre-publish APK gate. Fails the build if any APK is missing, empty, unreadable
# by aapt2, or not signed with the official release certificate (v2 scheme).
#
# Usage: verify-apk.sh <expected-package> <apk> [<apk> ...]
# Env (optional): VIP_VERSION_CODE, VIP_VERSION_NAME
set -euo pipefail

PKG="${1:?expected package name required}"
shift
[ "$#" -gt 0 ] || { echo "::error::verify-apk.sh: no APK file given"; exit 1; }

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
AAPT="$(find "$SDK/build-tools" -name aapt2 -type f 2>/dev/null | sort -V | tail -1 || true)"
APKSIGNER="$(find "$SDK/build-tools" -name apksigner -type f 2>/dev/null | sort -V | tail -1 || true)"
ZIPALIGN="$(find "$SDK/build-tools" -name zipalign -type f 2>/dev/null | sort -V | tail -1 || true)"
# Official ViP Yemen release certificate SHA-256 fingerprint. Pinned: the key is
# never rotated (same package, same signature for APKPure compatibility).
EXPECT256="FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B"

[[ -x "$AAPT" ]] || { echo "::error::aapt2 not found under $SDK/build-tools"; exit 1; }
[[ -x "$APKSIGNER" ]] || { echo "::error::apksigner not found under $SDK/build-tools"; exit 1; }

for APK in "$@"; do
  echo "=== verify APK: $APK ==="
  [[ -s "$APK" ]] || { echo "::error::$APK is missing or empty"; exit 1; }

  # 1) aapt2 must read the package completely.
  if ! BADGING="$("$AAPT" dump badging "$APK" 2>&1)"; then
    echo "::error::aapt2 cannot read $APK (not a valid APK): $(printf '%s' "$BADGING" | head -c 400)"
    exit 1
  fi
  PKG_LINE="$(printf '%s\n' "$BADGING" | awk '/^package:/ {print; exit}')"
  [[ "$PKG_LINE" == *"name='${PKG}'"* ]] || { echo "::error::$APK wrong package (expected $PKG): $PKG_LINE"; exit 1; }
  if [[ -n "${VIP_VERSION_CODE:-}" && "$PKG_LINE" != *"versionCode='${VIP_VERSION_CODE}'"* ]]; then
    echo "::error::$APK wrong versionCode (expected $VIP_VERSION_CODE): $PKG_LINE"; exit 1
  fi
  if [[ -n "${VIP_VERSION_NAME:-}" && "$PKG_LINE" != *"versionName='${VIP_VERSION_NAME}'"* ]]; then
    echo "::error::$APK wrong versionName (expected $VIP_VERSION_NAME): $PKG_LINE"; exit 1
  fi
  printf '%s\n' "$BADGING" | grep -E "^(package|sdkVersion|minSdkVersion|targetSdkVersion|native-code):" || true

  # 2) apksigner must verify and match the official certificate.
  if ! CERT="$("$APKSIGNER" verify --verbose --print-certs "$APK" 2>&1)"; then
    echo "::error::$APK signature verification failed: $(printf '%s' "$CERT" | head -c 400)"
    exit 1
  fi
  printf '%s\n' "$CERT" | grep -E "Verifies|Verified using v[123] scheme|Signer #1 certificate (SHA-256|SHA-1) digest" || true
  printf '%s\n' "$CERT" | grep -q "Verifies" || { echo "::error::$APK did not verify"; exit 1; }
  printf '%s\n' "$CERT" | grep -q "Verified using v2 scheme (APK Signature Scheme v2): true" || {
    echo "::error::$APK is missing APK Signature Scheme v2"; exit 1
  }
  FP256="$(printf '%s\n' "$CERT" | grep -i "certificate SHA-256 digest" | head -1 | awk '{print $NF}' | tr -d ':' | tr '[:lower:]' '[:upper:]')"
  [[ "$FP256" == "$EXPECT256" ]] || { echo "::error::$APK signing certificate mismatch: expected $EXPECT256, got $FP256"; exit 1; }

  # 3) 16 KB page-size alignment (Android 15+ rejects unaligned uncompressed .so).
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
  if [[ -x "$ZIPALIGN" ]]; then
    "$ZIPALIGN" -c -P 16 4 "$APK" || { echo "::error::$APK is not 16 KB ZIP aligned"; exit 1; }
    echo "ZIP 16 KB alignment OK"
  fi
  echo "APK gate OK: $APK ($(stat -c %s "$APK") bytes, sha256 $(sha256sum "$APK" | awk '{print $1}'))"
done
