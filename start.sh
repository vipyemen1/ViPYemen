#!/usr/bin/env bash
# ViPYemen one-command startup (macOS / Linux)
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 22+ is required"; exit 1; }
command -v npm >/dev/null || { echo "npm is required"; exit 1; }
mkdir -p logs pocketbase/pb_data
[ -x pocketbase/pocketbase ] || bash scripts/install-pocketbase.sh
[ -d node_modules ] || npm ci --ignore-scripts
[ -f dist/index.html ] || npm run build

if ! curl -fsS --max-time 2 http://127.0.0.1:8090/api/health >/dev/null 2>&1; then
  nohup ./pocketbase/pocketbase serve --http=127.0.0.1:8090 --dir="$PWD/pocketbase/pb_data" >> logs/pocketbase.log 2>&1 &
  echo $! > logs/pocketbase.pid
  sleep 3
fi
node --env-file-if-exists=.env scripts/pb-bootstrap.mjs >> logs/bootstrap.log 2>&1 || true

if ! curl -fsS --max-time 2 http://127.0.0.1:4173/ >/dev/null 2>&1; then
  nohup node --env-file-if-exists=.env scripts/serve.mjs >> logs/site.log 2>&1 &
  echo $! > logs/site.pid
fi
if ! pgrep -f "node workers/sync-worker.js" >/dev/null 2>&1; then
  nohup node --env-file-if-exists=.env workers/sync-worker.js >> logs/sync.log 2>&1 &
  echo $! > logs/sync.pid
fi
echo "Web:        http://127.0.0.1:4173"
echo "PocketBase: http://127.0.0.1:8090/_/"
echo "Logs:      logs/"
