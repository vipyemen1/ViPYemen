#!/usr/bin/env bash
# ViP Yemen — تنزيل PocketBase على ماك/لينكس (مرة واحدة)
set -euo pipefail

VERSION="0.23.12"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/pocketbase"
BIN="$DEST/pocketbase"

if [ -x "$BIN" ]; then
  echo "[PocketBase] مثبّت مسبقاً: $BIN"
  exit 0
fi

OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
case "$OS" in
  darwin) OS="darwin" ;;
  linux) OS="linux" ;;
  *) echo "نظام غير مدعوم: $OS"; exit 1 ;;
esac

ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|amd64) ARCH="amd64" ;;
  arm64|aarch64) ARCH="arm64" ;;
  *) echo "معمارية غير مدعومة: $ARCH"; exit 1 ;;
esac

mkdir -p "$DEST"
TMP="$(mktemp -d)"
URL="https://github.com/pocketbase/pocketbase/releases/download/v${VERSION}/pocketbase_${VERSION}_${OS}_${ARCH}.zip"

echo "[PocketBase] تنزيل $VERSION ($OS/$ARCH)..."
curl -fsSL "$URL" -o "$TMP/pb.zip"
unzip -oq "$TMP/pb.zip" -d "$DEST"
rm -rf "$TMP"
chmod +x "$BIN"
echo "[PocketBase] جاهز: $BIN"
