#!/usr/bin/env bash
# Verify a signed ViP Yemen APK before or after release.
#
#   ./scripts/verify-release.sh <apk> user|admin
#
# Checks: file SHA-256, package name, versionName, versionCode, signer SHA-256.
# Needs Android SDK build-tools (aapt/apksigner) or keytool from a JDK.
set -euo pipefail

APK="${1:-}"
KIND="${2:-}"
if [[ -z "$APK" || ! -f "$APK" ]]; then
  echo "usage: $0 <apk> user|admin" >&2
  exit 2
fi
if [[ "$KIND" != "user" && "$KIND" != "admin" ]]; then
  echo "kind must be user or admin" >&2
  exit 2
fi

if [[ "$KIND" == "user" ]]; then
  EXPECT_PKG="com.vip.yemen"
  EXPECT_SHA256="FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B"
  EXPECT_VERSION="$(node -p "require('./native/app.json').expo.version")"
  EXPECT_CODE="$(node -p "require('./native/app.json').expo.android.versionCode")"
else
  EXPECT_PKG="com.vipyemen.admin"
  EXPECT_SHA256="FAC61745DC0903786FB9EDE62A962B399F7348F0BB6F899B8332667591033B9C"
  EXPECT_VERSION="$(node -p "require('./apps/admin-app/app.json').expo.version")"
  EXPECT_CODE="$(node -p "require('./apps/admin-app/app.json').expo.android.versionCode")"
fi

AAPT="${AAPT:-$(command -v aapt2 || command -v aapt || true)}"
APKSIGNER="${APKSIGNER:-$(command -v apksigner || true)}"

fail() { echo "FAIL: $*" >&2; exit 1; }

echo "== $APK ($KIND) =="
FILE_SHA="$(sha256sum "$APK" | awk '{print $1}')"
echo "file sha256      : $FILE_SHA"

if [[ -z "$AAPT" ]]; then
  fail "aapt/aapt2 not found; set AAPT=/path/to/aapt2"
fi
BADGING="$("$AAPT" dump badging "$APK")"
PACKAGE_LINE="$(printf '%s\n' "$BADGING" | awk '/^package:/ {print; exit}')"
echo "package          : $PACKAGE_LINE"
[[ "$PACKAGE_LINE" == *"name='$EXPECT_PKG'"* ]] || fail "package name is not $EXPECT_PKG"
[[ "$PACKAGE_LINE" == *"versionName='$EXPECT_VERSION'"* ]] || fail "versionName is not $EXPECT_VERSION"
[[ "$PACKAGE_LINE" == *"versionCode='$EXPECT_CODE'"* ]] || fail "versionCode is not $EXPECT_CODE"

if [[ -z "$APKSIGNER" ]]; then
  fail "apksigner not found; set APKSIGNER=/path/to/apksigner"
fi
CERT="$("$APKSIGNER" verify --print-certs "$APK")" || fail "apksigner verify failed"
FP="$(printf '%s\n' "$CERT" | awk -F': ' '/Signer #1 certificate SHA-256 digest:/ {print $2; exit}' | tr -d ':' | tr '[:lower:]' '[:upper:]')"
[[ -n "$FP" ]] || fail "could not read the signing certificate"
echo "signer sha256    : $FP"
[[ "$FP" == "$EXPECT_SHA256" ]] || fail "signer is not the official key (expected $EXPECT_SHA256)"

echo "PASS: $EXPECT_PKG v$EXPECT_VERSION ($EXPECT_CODE), official signer, sha256 $FILE_SHA"
