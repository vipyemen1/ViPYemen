#!/bin/sh
# ViPYemen PocketBase container entrypoint. Secrets are read only from process env.
set -eu

DATA_DIR="${PB_DATA_DIR:-/pb_data}"
PUBLIC_DIR="${PB_PUBLIC_DIR:-/pb_public}"
PB_BIN="${PB_BIN:-/usr/local/bin/pocketbase}"

: "${PB_ADMIN_EMAIL:?PB_ADMIN_EMAIL must be configured in Render Environment}"
: "${PB_ADMIN_PASSWORD:?PB_ADMIN_PASSWORD must be configured in Render Environment}"

mkdir -p "$DATA_DIR" "$PUBLIC_DIR"

# Provision the first superuser exactly once on the persistent volume.
# The marker lives on the disk, so routine restarts do not reset credentials.
if [ ! -f "$DATA_DIR/.admin-provisioned" ]; then
  echo "[pocketbase] provisioning initial superuser"
  "$PB_BIN" superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" --dir="$DATA_DIR"
  touch "$DATA_DIR/.admin-provisioned"
  echo "[pocketbase] initial superuser ready"
fi

exec "$PB_BIN" serve \
  --http=0.0.0.0:8090 \
  --dir="$DATA_DIR" \
  --publicDir="$PUBLIC_DIR" \
  --automigrate
