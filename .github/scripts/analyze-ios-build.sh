#!/usr/bin/env bash
# Analyze xcodebuild logs for the iOS jobs.
# Usage: analyze-ios-build.sh <out-dir> <log> [<log> ...]
#
# Writes:
#   <out-dir>/first-errors.txt — first real `error:` lines, taken from the END of the failing log
#   <out-dir>/status.txt       — category + first error (single line) for release notes
# Prints the same summary to stdout (also shown in the step summary).
set -uo pipefail

OUT_DIR="${1:?out dir required}"
shift || true
mkdir -p "$OUT_DIR"

ERRORS="$OUT_DIR/first-errors.txt"
: > "$ERRORS"

FOUND_LOG=""
for f in "$@"; do
  [ -f "$f" ] || continue
  # Use the first log that actually failed.
  if grep -qE '(\*\* BUILD FAILED \*\*|^error: |: error: )' "$f"; then
    FOUND_LOG="$f"
    break
  fi
done

if [ -z "$FOUND_LOG" ]; then
  {
    echo "category: unknown"
    echo "first_error: no xcodebuild failure found in logs (the build failed before xcodebuild, or did not fail)"
  } > "$OUT_DIR/status.txt"
  echo "=== iOS failure analysis ==="
  cat "$OUT_DIR/status.txt"
  exit 0
fi

echo "Failing log: $FOUND_LOG" > "$ERRORS"
# Real error lines only (warnings excluded), taken from the END of the log.
grep -n -E '(: error: |^error: |^ld: |Undefined symbols|linker command failed)' "$FOUND_LOG" \
  | grep -v -E 'warning:' | tail -n 25 >> "$ERRORS" || true
grep -n -E '^\*\* BUILD FAILED \*\*|^The following build commands failed:|PhaseScriptExecution ' "$FOUND_LOG" \
  | tail -n 5 >> "$ERRORS" || true

FIRST_ERROR="$(grep -m1 -E '(: error: |^[0-9]+:error: |^error: |^[0-9]+:ld: )' "$ERRORS" | head -1 | sed -E 's/^[0-9]+://' || true)"
if [ -z "$FIRST_ERROR" ]; then
  FIRST_ERROR="(no error: line found in log; see first-errors.txt)"
fi

# Classify the failure root cause from the FIRST real error line.
CATEGORY="unknown"
if printf '%s' "$FIRST_ERROR" | grep -qiE 'CodeSign|code signing|provisioning profile|no signing certificate|requires a provisioning profile|signing for .* requires'; then
  CATEGORY="signing"
elif printf '%s' "$FIRST_ERROR" | grep -qE '\.(swift|m|mm|c|cpp|h):[0-9]+:[0-9]+: error:'; then
  CATEGORY="compile"
elif printf '%s' "$FIRST_ERROR" | grep -qE '(Undefined symbols|linker command failed|(^|:)ld: )'; then
  CATEGORY="link"
elif printf '%s' "$FIRST_ERROR" | grep -qE 'PhaseScriptExecution|Codegen|generate-codegen|FBReactNativeSpec|Codegen has run'; then
  CATEGORY="codegen/script-phase"
elif grep -qE 'Undefined symbols|linker command failed|^[0-9]+:ld: ' "$ERRORS"; then
  CATEGORY="link"
elif grep -qE '\.(swift|m|mm|c|cpp|h):[0-9]+:[0-9]+: error:' "$ERRORS"; then
  CATEGORY="compile"
elif grep -qE 'PhaseScriptExecution|Codegen|generate-codegen|FBReactNativeSpec' "$ERRORS"; then
  CATEGORY="codegen/script-phase"
fi

{
  echo "category: $CATEGORY"
  echo "first_error: $FIRST_ERROR"
} > "$OUT_DIR/status.txt"

echo "=== iOS failure analysis ==="
cat "$OUT_DIR/status.txt"
echo "--- error lines from end of log ---"
cat "$ERRORS"
