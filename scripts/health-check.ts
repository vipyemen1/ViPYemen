#!/usr/bin/env node
/**
 * 🩺 Platform health check — Vercel + Supabase + Upstash.
 *
 * Calls /api/health on the deployed site (default: the canonical origin) and
 * prints one line per dependency. Exit code 1 when the platform is degraded, so
 * CI, cron or a local shell can gate on it.
 *
 * Usage:
 *   npm run health
 *   npm run health -- --url http://localhost:5173
 */
import { siteUrl } from "../lib/env.ts";

interface HealthBody {
  status?: string;
  checks?: Record<string, string>;
  region?: string | null;
  timestamp?: string;
}

function argValue(name: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 ? String(process.argv[index + 1] ?? "") : "";
}

async function main(): Promise<void> {
  const base = (argValue("--url") || siteUrl()).replace(/\/+$/, "");
  const endpoint = `${base}/api/health`;

  let body: HealthBody | null = null;
  let status = 0;
  try {
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(10_000) });
    status = res.status;
    body = (await res.json()) as HealthBody;
  } catch (error) {
    console.log(`[health] ${endpoint} unreachable: ${(error as Error).message}`);
    process.exitCode = 1;
    return;
  }

  console.log(`[health] ${endpoint} → HTTP ${status}`);
  console.log(`[health] status: ${body?.status ?? "unknown"}`);
  for (const [name, value] of Object.entries(body?.checks ?? {})) {
    const mark = value === "ok" || value === "not_configured" ? "✓" : "✗";
    console.log(`  ${mark} ${name}: ${value}`);
  }
  if (body?.region) console.log(`  region: ${body.region}`);
  if (body?.timestamp) console.log(`  checked: ${body.timestamp}`);

  if (body?.status !== "ok") process.exitCode = 1;
}

main();
