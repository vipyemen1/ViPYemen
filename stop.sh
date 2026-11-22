#!/usr/bin/env bash
# ViP Yemen — إيقاف خدمات الكمبيوتر (الموقع يبقى متاحاً من Vercel/Supabase)
set -uo pipefail
cd "$(dirname "$0")"

for name in pocketbase sync site; do
  pidfile="logs/$name.pid"
  if [ -f "$pidfile" ]; then
    pid="$(cat "$pidfile")"
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      echo "أُوقف: $name ($pid)"
    fi
    rm -f "$pidfile"
  fi
done

echo "تم. الخدمات السحابية (Render PocketBase + Supabase) لم تتأثر."
