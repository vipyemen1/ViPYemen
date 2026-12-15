#!/usr/bin/env bash
# Mandatory signing verification before attaching an AAB to the release.
# Compares the old published APK with the new AAB:
#   - package name
#   - SHA-1 and SHA-256 certificate fingerprints
#   - certificate subject and issuer
# Exits non-zero on any mismatch.
set -euo pipefail

OLD_APK="${1:?old APK path}"
NEW_AAB="${2:?new AAB path}"
EXPECTED_PACKAGE="${3:?expected package name}"
EXPECTED_VERSION_CODE="${4:?expected versionCode}"
EXPECTED_VERSION_NAME="${5:?expected versionName}"
REPORT="${6:?report path}"
ENVFILE="${7:?fingerprints env path}"
PREFIX="${8:?env prefix}"

EXPECTED_SHA256="FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B"
EXPECTED_OLD_CODE="6301000"
BUNDLETOOL_JAR="${BUNDLETOOL_JAR:-/tmp/bundletool-all.jar}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"

AAPT="$(find "$SDK/build-tools" -name aapt2 -type f 2>/dev/null | sort -V | tail -1 || true)"
APKSIGNER="$(find "$SDK/build-tools" -name apksigner -type f 2>/dev/null | sort -V | tail -1 || true)"
[[ -n "$AAPT" && -x "$AAPT" ]] || { echo "::error::aapt2 not found in $SDK/build-tools"; exit 1; }
[[ -n "$APKSIGNER" && -x "$APKSIGNER" ]] || { echo "::error::apksigner not found in $SDK/build-tools"; exit 1; }
[[ -s "$BUNDLETOOL_JAR" ]] || { echo "::error::bundletool jar not found at $BUNDLETOOL_JAR"; exit 1; }
[[ -s "$OLD_APK" ]] || { echo "::error::old APK not found: $OLD_APK"; exit 1; }
[[ -s "$NEW_AAB" ]] || { echo "::error::new AAB not found: $NEW_AAB"; exit 1; }

TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT
mkdir -p "$(dirname "$REPORT")" "$(dirname "$ENVFILE")"

cert_info() {
  local artifact="$1" out="$2"
  if keytool -printcert -jarfile "$artifact" > "$out" 2>/dev/null && grep -q '^Owner:' "$out"; then
    return 0
  fi
  local tmp="$TMPDIR/cert"
  mkdir -p "$tmp"
  if unzip -o -j "$artifact" 'META-INF/*.RSA' 'META-INF/*.DSA' 'META-INF/*.EC' -d "$tmp" >/dev/null 2>&1; then
    local cert
    cert="$(find "$tmp" -type f | head -1 || true)"
    if [[ -n "$cert" ]] && keytool -printcert -file "$cert" > "$out" 2>/dev/null && grep -q '^Owner:' "$out"; then
      return 0
    fi
  fi
  return 1
}

cert_owner() { sed -n 's/^Owner: //p' "$1" | head -1; }
cert_issuer() { sed -n 's/^Issuer: //p' "$1" | head -1; }
cert_sha1() {
  grep -iE '^[[:space:]]*SHA-?1:' "$1" | head -1 | sed -E 's/^[[:space:]]*[Ss][Hh][Aa]-?1:[[:space:]]*//' | tr -d ':' | tr '[:lower:]' '[:upper:]'
}
cert_sha256() {
  grep -iE '^[[:space:]]*SHA-?256:' "$1" | head -1 | sed -E 's/^[[:space:]]*[Ss][Hh][Aa]-?256:[[:space:]]*//' | tr -d ':' | tr '[:lower:]' '[:upper:]'
}

# --- Old APK metadata and signature ---
OLD_BADGING="$("$AAPT" dump badging "$OLD_APK")"
OLD_PACKAGE="$(printf '%s\n' "$OLD_BADGING" | sed -n "s/^package: name='\([^']*\)'.*/\1/p" | head -1)"
OLD_VERSION_CODE="$(printf '%s\n' "$OLD_BADGING" | sed -n "s/.* versionCode='\([^']*\)'.*/\1/p" | head -1)"
OLD_VERSION_NAME="$(printf '%s\n' "$OLD_BADGING" | sed -n "s/.* versionName='\([^']*\)'.*/\1/p" | head -1)"

OLD_SIGNER="$("$APKSIGNER" verify --print-certs "$OLD_APK")"
OLD_APK_SHA1="$(printf '%s\n' "$OLD_SIGNER" | grep -i 'SHA-1 digest' | head -1 | awk '{print $NF}' | tr -d ':' | tr '[:lower:]' '[:upper:]')"
OLD_APK_SHA256="$(printf '%s\n' "$OLD_SIGNER" | grep -i 'SHA-256 digest' | head -1 | awk '{print $NF}' | tr -d ':' | tr '[:lower:]' '[:upper:]')"

OLD_CERT_FILE="$TMPDIR/old-cert.txt"
cert_info "$OLD_APK" "$OLD_CERT_FILE" || { echo "::error::Cannot read old APK certificate: $OLD_APK"; exit 1; }
OLD_OWNER="$(cert_owner "$OLD_CERT_FILE")"
OLD_ISSUER="$(cert_issuer "$OLD_CERT_FILE")"
OLD_SHA1="$(cert_sha1 "$OLD_CERT_FILE")"
OLD_SHA256="$(cert_sha256 "$OLD_CERT_FILE")"

# --- New AAB metadata and signature ---
MANIFEST_FILE="$TMPDIR/aab-manifest.xml"
java -jar "$BUNDLETOOL_JAR" dump manifest --bundle="$NEW_AAB" > "$MANIFEST_FILE"
eval "$(python3 - "$MANIFEST_FILE" <<'PY'
import shlex
import sys
import xml.etree.ElementTree as ET

root = ET.parse(sys.argv[1]).getroot()
ns = "{http://schemas.android.com/apk/res/android}"
print("NEW_PACKAGE=" + shlex.quote(root.attrib.get("package", "")))
print("NEW_VERSION_CODE=" + shlex.quote(root.attrib.get(ns + "versionCode", "")))
print("NEW_VERSION_NAME=" + shlex.quote(root.attrib.get(ns + "versionName", "")))
PY
)"

JARSIGNER_OUT="$TMPDIR/jarsigner.txt"
JARSIGNER_OK=0
if jarsigner -verify "$NEW_AAB" > "$JARSIGNER_OUT" 2>&1 && grep -q "jar verified" "$JARSIGNER_OUT"; then
  JARSIGNER_OK=1
fi

NEW_CERT_FILE="$TMPDIR/new-cert.txt"
cert_info "$NEW_AAB" "$NEW_CERT_FILE" || { echo "::error::Cannot read new AAB certificate: $NEW_AAB"; exit 1; }
NEW_OWNER="$(cert_owner "$NEW_CERT_FILE")"
NEW_ISSUER="$(cert_issuer "$NEW_CERT_FILE")"
NEW_SHA1="$(cert_sha1 "$NEW_CERT_FILE")"
NEW_SHA256="$(cert_sha256 "$NEW_CERT_FILE")"

# --- Compare ---
MISMATCH=0
[[ "$JARSIGNER_OK" == "1" ]] || MISMATCH=1
[[ -n "$OLD_PACKAGE" && "$OLD_PACKAGE" == "$NEW_PACKAGE" && "$NEW_PACKAGE" == "$EXPECTED_PACKAGE" ]] || MISMATCH=1
[[ -n "$OLD_SHA1" && "$OLD_SHA1" == "$NEW_SHA1" && "$NEW_SHA1" == "$OLD_APK_SHA1" ]] || MISMATCH=1
[[ -n "$OLD_SHA256" && "$OLD_SHA256" == "$NEW_SHA256" && "$NEW_SHA256" == "$OLD_APK_SHA256" && "$NEW_SHA256" == "$EXPECTED_SHA256" ]] || MISMATCH=1
[[ -n "$OLD_OWNER" && "$OLD_OWNER" == "$NEW_OWNER" ]] || MISMATCH=1
[[ -n "$OLD_ISSUER" && "$OLD_ISSUER" == "$NEW_ISSUER" ]] || MISMATCH=1
[[ "$OLD_VERSION_NAME" == "$EXPECTED_VERSION_NAME" ]] || MISMATCH=1
[[ "$OLD_VERSION_CODE" == "$EXPECTED_OLD_CODE" ]] || MISMATCH=1
[[ "$NEW_VERSION_NAME" == "$EXPECTED_VERSION_NAME" ]] || MISMATCH=1
[[ "$NEW_VERSION_CODE" == "$EXPECTED_VERSION_CODE" ]] || MISMATCH=1

status_line() {
  if [[ "$1" == "$2" ]]; then printf 'MATCH'; else printf 'MISMATCH'; fi
}

{
  echo "================================================================"
  echo "AAB SIGNING VERIFICATION ($PREFIX)"
  echo "Release: v6.30.3-hotfix1"
  echo "Generated (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "================================================================"
  echo "Old APK: $(basename "$OLD_APK")"
  echo "New AAB: $(basename "$NEW_AAB")"
  echo ""
  echo "1) PACKAGE NAME"
  echo "   Old APK: $OLD_PACKAGE"
  echo "   New AAB: $NEW_PACKAGE"
  echo "   Expected: $EXPECTED_PACKAGE"
  echo "   Status: $(status_line "$OLD_PACKAGE" "$NEW_PACKAGE")"
  echo ""
  echo "2) SHA1 FINGERPRINT"
  echo "   Old APK: $OLD_SHA1"
  echo "   New AAB: $NEW_SHA1"
  echo "   Status: $(status_line "$OLD_SHA1" "$NEW_SHA1")"
  echo ""
  echo "3) SHA256 FINGERPRINT"
  echo "   Old APK: $OLD_SHA256"
  echo "   New AAB: $NEW_SHA256"
  echo "   Status: $(status_line "$OLD_SHA256" "$NEW_SHA256")"
  echo ""
  echo "4) CERTIFICATE SUBJECT"
  echo "   Old APK: $OLD_OWNER"
  echo "   New AAB: $NEW_OWNER"
  echo "   Status: $(status_line "$OLD_OWNER" "$NEW_OWNER")"
  echo ""
  echo "5) CERTIFICATE ISSUER"
  echo "   Old APK: $OLD_ISSUER"
  echo "   New AAB: $NEW_ISSUER"
  echo "   Status: $(status_line "$OLD_ISSUER" "$NEW_ISSUER")"
  echo ""
  echo "VERSION"
  echo "   Old APK: versionName=$OLD_VERSION_NAME versionCode=$OLD_VERSION_CODE"
  echo "   New AAB: versionName=$NEW_VERSION_NAME versionCode=$NEW_VERSION_CODE"
  echo "   Expected new: versionName=$EXPECTED_VERSION_NAME versionCode=$EXPECTED_VERSION_CODE (previous $EXPECTED_OLD_CODE + 1)"
  echo ""
  echo "AAB SIGNATURE (jarsigner): $([[ "$JARSIGNER_OK" == "1" ]] && echo VERIFIED || echo INVALID)"
  if [[ "$JARSIGNER_OK" != "1" ]]; then
    echo "--- jarsigner output ---"
    cat "$JARSIGNER_OUT"
  fi
  echo ""
  if [[ "$MISMATCH" == "0" ]]; then
    echo "RESULT: PASS - old APK and new AAB are IDENTICAL in package, SHA1, SHA256, subject and issuer."
  else
    echo "RESULT: FAIL - MISMATCH. STOP. DO NOT attach this AAB to the release."
  fi
} | tee "$REPORT"

if [[ "$MISMATCH" != "0" ]]; then
  exit 1
fi

{
  printf '%s_PACKAGE=%q\n' "$PREFIX" "$NEW_PACKAGE"
  printf '%s_SHA1=%q\n' "$PREFIX" "$NEW_SHA1"
  printf '%s_SHA256=%q\n' "$PREFIX" "$NEW_SHA256"
  printf '%s_VERSION_NAME=%q\n' "$PREFIX" "$NEW_VERSION_NAME"
  printf '%s_VERSION_CODE=%q\n' "$PREFIX" "$NEW_VERSION_CODE"
  printf '%s_SUBJECT=%q\n' "$PREFIX" "$NEW_OWNER"
  printf '%s_ISSUER=%q\n' "$PREFIX" "$NEW_ISSUER"
} >> "$ENVFILE"
