#!/usr/bin/env node
// Runtime test for the admin cache security: expiry + full wipe on logout.
// Bundles apps/admin-app/lib/cache.js with an in-memory AsyncStorage mock.
import { build } from 'esbuild';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'admin-cache-test-'));
const mockPath = join(dir, 'async-storage-mock.mjs');
// Shared on globalThis so the bundled cache module and this test see the same store.
writeFileSync(mockPath, `
const g = globalThis;
if (!g.__adminMock) g.__adminMock = { store: new Map(), stats: { removeItem: 0, multiRemove: 0, setItem: 0 } };
export const store = g.__adminMock.store;
export const stats = g.__adminMock.stats;
export default {
  async getItem(k) { return store.has(k) ? store.get(k) : null; },
  async setItem(k, v) { stats.setItem += 1; store.set(k, String(v)); },
  async removeItem(k) { stats.removeItem += 1; store.delete(k); },
  async getAllKeys() { return [...store.keys()]; },
  async multiRemove(keys) { stats.multiRemove += keys.length; for (const k of keys) store.delete(k); },
};
`);
const outFile = join(dir, 'cache.bundle.mjs');
await build({
  entryPoints: ['apps/admin-app/lib/cache.js'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: outFile,
  plugins: [{
    name: 'mock-async-storage',
    setup(b) {
      b.onResolve({ filter: /^@react-native-async-storage\/async-storage$/ }, () => ({ path: mockPath }));
    },
  }],
});
const cache = await import(pathToFileURL(outFile).href);
const mock = await import(pathToFileURL(mockPath).href);

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };

// 1) Basic set/read + persisted.
cache.setCached('listings:test', { items: [{ id: 1 }] });
await new Promise((r) => setTimeout(r, 30));
ok(cache.getCached('listings:test')?.data?.items?.length === 1, 'setCached/getCached failed');
ok([...mock.store.keys()].some((k) => k.startsWith('admin_cache_v1:listings:test')), 'cache not persisted to AsyncStorage');
ok(cache.isExpired({ updatedAt: Date.now() - cache.MAX_AGE_MS - 1 }), 'isExpired does not reject old entries');

// 2) Expired entry must not be returned and must be removed.
cache.setCached('listings:old', { items: [] }, Date.now() - cache.MAX_AGE_MS - 1000);
ok(cache.getCached('listings:old') === null, 'expired entry still visible');
ok(![...mock.store.keys()].some((k) => k.includes('listings:old')), 'expired entry not removed from storage');

// 3) clearAllCache wipes memory + storage (used on logout in adminGuard).
cache.setCached('listings:a', { items: [1] });
cache.setCached('followups:b', { items: [2] });
await cache.clearAllCache();
ok(cache.getCached('listings:a') === null && cache.getCached('followups:b') === null, 'memory not cleared');
ok([...mock.store.keys()].filter((k) => k.startsWith('admin_cache_v1:')).length === 0, 'AsyncStorage keys not cleared');
ok(mock.stats.multiRemove >= 2, 'AsyncStorage.multiRemove was not used');

// 4) Logout wiring: adminGuard must call clearAllCache.
import { readFileSync } from 'node:fs';
const guard = readFileSync('apps/admin-app/lib/adminGuard.js', 'utf8');
ok(/export async function adminLogout[\s\S]*clearAllCache\(\)/.test(guard), 'adminLogout does not call clearAllCache');

if (failures.length) {
  console.error('ADMIN CACHE TEST FAILURES:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('RESULT: admin cache test passed (set/get, persistence, expiry, full wipe on logout).');
