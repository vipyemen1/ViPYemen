#!/bin/sh
# ViP Yemen — PocketBase entrypoint (Render)
#
# PocketBase ≥0.23 refuses to create the first superuser without auth, so this
# creates it ONCE from the environment (PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD),
# then starts the server normally. No password is stored in the repository.
#
# Expected disk mount: /pb/pb_data
set -eu

DATA_DIR="${PB_DATA_DIR:-/pb/pb_data}"
mkdir -p "$DATA_DIR" /pb/pb_public

if [ -n "${PB_ADMIN_EMAIL:-}" ] && [ -n "${PB_ADMIN_PASSWORD:-}" ] && [ ! -f "$DATA_DIR/.admin-provisioned" ]; then
  echo "[pb] creating superuser ${PB_ADMIN_EMAIL}"
  if /pb/pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" --dir="$DATA_DIR"; then
    touch "$DATA_DIR/.admin-provisioned"
    echo "[pb] superuser ready"
  else
    echo "[pb] superuser upsert failed — will retry on next boot"
  fi
fi

exec /pb/pocketbase serve --http=0.0.0.0:8090 --dir="$DATA_DIR" --publicDir=/pb/pb_public
