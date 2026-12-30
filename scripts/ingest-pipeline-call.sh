#!/usr/bin/env bash
# ViP Yemen — call the ingest-pipeline Edge Function from GitHub Actions.
# Usage: scripts/ingest-pipeline-call.sh <action> [full-json-body]
#   action: fetch | process | alert_failure | stats
#   full-json-body: optional complete JSON body including the action key,
#     for example '{"action":"fetch","worker":"github-cron"}'
# Environment (GitHub secrets, never printed):
#   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or INGEST_SECRET + SUPABASE_ANON_KEY)
# Exit codes:
#   0 = ok:true or nothing configured (SKIP)
#   1 = call failed or action did not return ok:true
set -uo pipefail

ACTION="${1:-fetch}"
EXTRA="${2:-}"
trim() { printf '%s' "${1:-}" | tr -d '\r\n' | sed -E "s/^[[:space:]\"']+//; s/[[:space:]\"']+\$//"; }

SUPABASE_URL="${SUPABASE_URL:-https://yubjinfqrrikxpcuwdum.supabase.co}"
URL="${SUPABASE_URL%/}/functions/v1/ingest-pipeline"
SERVICE_KEY="$(trim "${SUPABASE_SERVICE_ROLE_KEY:-}")"
INGEST="$(trim "${INGEST_SECRET:-}")"
ANON="$(trim "${SUPABASE_ANON_KEY:-}")"

if [ "$ACTION" = "alert_failure" ]; then
  if [ -z "$SERVICE_KEY" ] && [ -z "$INGEST" ]; then
    echo "SKIP: no automation secrets configured; alert not sent."
    exit 0
  fi
elif [ -z "$SERVICE_KEY" ] && [ -z "$INGEST" ]; then
  echo "SKIP: SUPABASE_SERVICE_ROLE_KEY and INGEST_SECRET secrets are not configured."
  exit 0
fi

if [ -n "$EXTRA" ]; then
  BODY="$EXTRA"
else
  BODY="{\"action\":\"${ACTION}\"}"
fi

OUT="/tmp/ingest-pipeline-${ACTION}.json"
TRIED=""
HTTP=000

if [ -n "$SERVICE_KEY" ]; then
  TRIED="service_role"
  HTTP=$(curl -s -o "$OUT" -w "%{http_code}" -X POST "$URL" \
    -H "Authorization: Bearer $SERVICE_KEY" -H "apikey: $SERVICE_KEY" \
    -H "Content-Type: application/json" -d "$BODY") || true
  echo "ingest-pipeline ${ACTION} via service_role: HTTP=$HTTP"
fi
if { [ "$HTTP" != "200" ] || ! grep -q '"ok":true' "$OUT" 2>/dev/null; } && [ -n "$INGEST" ]; then
  TRIED="${TRIED:+$TRIED,}ingest_secret"
  HTTP=$(curl -s -o "$OUT" -w "%{http_code}" -X POST "$URL" \
    -H "x-ingest-secret: $INGEST" ${ANON:+-H "apikey: $ANON"} \
    -H "Content-Type: application/json" -d "$BODY") || true
  echo "ingest-pipeline ${ACTION} via ingest_secret: HTTP=$HTTP"
fi

echo "HTTP=$HTTP"
head -c 2000 "$OUT" 2>/dev/null || true
echo

if [ "$ACTION" = "alert_failure" ]; then
  # Never mask the original failure with an alert failure.
  if [ "$HTTP" != "200" ]; then
    echo "::warning::alert_failure returned HTTP $HTTP"
  fi
  exit 0
fi

if [ "$HTTP" != "200" ]; then
  echo "::error::ingest-pipeline ${ACTION} returned HTTP $HTTP (tried: $TRIED)"
  exit 1
fi
if ! grep -q '"ok":true' "$OUT"; then
  echo "::error::ingest-pipeline ${ACTION} did not return ok:true (tried: $TRIED)"
  exit 1
fi
exit 0
