#!/usr/bin/env bash
set -e
echo "Starting ViPYemen local stack..."
echo ""

echo "[1/3] Starting PocketBase Local..."
pocketbase serve --http="localhost:8090" &
PB_PID=$!
sleep 3

echo "[2/3] Starting sync worker..."
node workers/sync-worker.js &
SYNC_PID=$!
sleep 2

echo "[3/3] Starting site server..."
npm run dev &
SITE_PID=$!

echo ""
echo "ViPYemen stack started."
echo "PIDs: PocketBase=$PB_PID SyncWorker=$SYNC_PID Site=$SITE_PID"
echo "Close these processes to stop."

wait
