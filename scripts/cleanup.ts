#!/usr/bin/env node
/**
 * 🧹 Redis cleanup — removes only this platform's stale cache keys.
 *
 * What it deletes:
 *  - Every key under the legacy prefix `vip:public-cache:v1:` (old endpoint).
 *  - Any key under `vip:v1:` that has NO expiry (TTL = -1), because an immortal
 *    key is a quota leak on the free plan.
 *
 * What it never touches: keys outside `vip:`, sessions of live users, and any
 * key that still has a TTL.
 *
 * Usage:
 *   npm run cleanup            # live
 *   npm run cleanup -- --dry-run
 *   npm run cleanup -- --max 500
 */
import { redisConfig } from "../lib/env.ts";
import { deleteKeys, scan, ttl } from "../lib/redis.ts";

const LEGACY_PREFIX = "vip:public-cache:v1:";
const MAX_SCAN_PAGES = 10;

function argValue(name: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 ? String(process.argv[index + 1] ?? "") : "";
}

async function main(): Promise<void> {
  if (!redisConfig()) {
    console.log("[cleanup] Redis not configured — nothing to clean.");
    return;
  }

  const dryRun = process.argv.includes("--dry-run");
  const max = Math.min(Math.max(Number(argValue("--max")) || 300, 1), 1000);

  const stale: string[] = [];

  // 1) Legacy cache prefix (no TTL grandfathering needed: the new endpoint
  //    rebuilds its own keys on demand).
  let cursor = "0";
  for (let page = 0; page < MAX_SCAN_PAGES; page += 1) {
    const result = await scan(`${LEGACY_PREFIX}*`, 100, cursor);
    stale.push(...result.keys);
    cursor = result.cursor;
    if (cursor === "0" || stale.length >= max) break;
  }

  // 2) Immortal keys inside the current namespace.
  cursor = "0";
  for (let page = 0; page < MAX_SCAN_PAGES; page += 1) {
    const result = await scan("vip:v1:*", 100, cursor);
    for (const key of result.keys) {
      if (stale.length >= max) break;
      if (stale.includes(key)) continue;
      const remaining = await ttl(key);
      if (remaining === -1) stale.push(key);
    }
    cursor = result.cursor;
    if (cursor === "0" || stale.length >= max) break;
  }

  const selected = stale.slice(0, max);
  if (selected.length === 0) {
    console.log("[cleanup] No stale or immortal keys found.");
    return;
  }

  if (dryRun) {
    console.log(`[cleanup] Would delete ${selected.length} key(s):`);
    for (const key of selected) console.log(`  - ${key}`);
    return;
  }

  const removed = await deleteKeys(selected);
  console.log(`[cleanup] Removed ${removed}/${selected.length} stale key(s).`);
}

main().catch((error) => {
  console.error(`[cleanup] failed: ${(error as Error).message}`);
  process.exitCode = 1;
});
