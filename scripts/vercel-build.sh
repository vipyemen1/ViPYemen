#!/usr/bin/env bash
set -euo pipefail

# Vercel build (V6.28.0) - Supabase only (no Convex).
# Required env vars (set in Vercel dashboard / secrets):
#   EXPO_PUBLIC_SUPABASE_URL
#   EXPO_PUBLIC_SUPABASE_ANON_KEY

echo "==> Vercel build (Supabase)"
echo "==> Building web..."
npm run build
echo "==> Build complete."
