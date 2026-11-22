#!/usr/bin/env bash
# ViP Yemen — تشغيل المنصة على ماك/لينكس: PocketBase + المزامنة + الموقع
set -euo pipefail
cd "$(dirname "$0")"

echo "============================================================"
echo "  ViP Yemen — تشغيل المنصة (PocketBase + المزامنة + الموقع)"
echo "============================================================"

command -v node >/dev/null 2>&1 || { echo "[خطأ] Node.js غير مثبّت."; exit 1; }
mkdir -p logs pocketbase/pb_data

[ -x pocketbase/pocketbase ] || bash scripts/install-pocketbase.sh
[ -d node_modules ] || npm ci --ignore-scripts
[ -f dist/index.html ] || npm run build

echo "[4/4] تشغيل الخدمات..."
if ! curl -fsS --max-time 2 http://127.0.0.1:8090/api/health >/dev/null 2>&1; then
  nohup ./pocketbase/pocketbase serve --http=127.0.0.1:8090 --dir=pocketbase/pb_data \
    > logs/pocketbase.log 2>&1 &
  echo $! > logs/pocketbase.pid
  sleep 2
fi

nohup node workers/sync-worker.js > logs/sync.log 2>&1 &
echo $! > logs/sync.pid

if ! curl -fsS --max-time 2 http://127.0.0.1:4173/ >/dev/null 2>&1; then
  nohup node scripts/serve.mjs > logs/site.log 2>&1 &
  echo $! > logs/site.pid
  sleep 1
fi

echo ""
echo "  الموقع:      http://127.0.0.1:4173"
echo "  PocketBase:  http://127.0.0.1:8090/_/"
echo "  السجلات:     logs/*.log"
echo "  للإيقاف:     bash stop.sh"
