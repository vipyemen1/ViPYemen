// workers/sync-worker.js
// Bidirectional sync between PocketBase and Supabase via Upstash queue + cache.
// Uses only process.env. No hardcoded secrets.

import { localPb, renderPb, supabase, sources } from '../src/lib/db-client.js';
import { loadEnvConfig } from '../src/lib/env-utils.js';
import { enqueue, dequeue, cacheGet, cacheSet, cacheDelete } from '../src/lib/upstash-queue.js';

const env = loadEnvConfig();
const RETRY = Number(env.SYNC_RETRY) || 3;
const INTERVAL = Number(env.SYNC_INTERVAL_MS) || 60000;

async function syncAll() {
  for (let attempt = 0; attempt < RETRY; attempt++) {
    try {
      await Promise.all([
        syncFromLocalToSupabase(),
        syncFromRenderToSupabase(),
        syncFromSupabaseToLocalPocketBase(),
      ]);
      return;
    } catch (err) {
      console.warn(`[sync-worker] attempt ${attempt + 1}/${RETRY} failed: ${err?.message || err}`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`[sync-worker] failed after ${RETRY} attempts`);
}

async function syncFromLocalToSupabase() {
  const pbCollections = ['settings', 'requests', 'users', 'workflows'];
  for (const coll of pbCollections) {
    const list = await localPb.collection(coll).getList(1, 500);
    if (list?.records) {
      const upserted = [];
      for (const record of list.records) {
        const { data, error } = await supabase.from(coll).upsert(record).select();
        if (error) throw error;
        upserted.push(data);
      }
      console.log(`[sync-worker] synced ${coll} from local to supabase`);
      upstash.cacheSet(`sync:${coll}:local`, upserted, 600);
    }
  }
}

async function syncFromRenderToSupabase() {
  if (!renderPb) return;
  const pbCollections = ['settings', 'requests', 'users', 'workflows'];
  for (const coll of pbCollections) {
    const list = await renderPb.collection(coll).getList(1, 500);
    if (list?.records) {
      const upserted = [];
      for (const record of list.records) {
        const { data, error } = await supabase.from(coll).upsert(record).select();
        if (error) throw error;
        upserted.push(data);
      }
      console.log(`[sync-worker] synced ${coll} from render to supabase`);
      upstash.cacheSet(`sync:${coll}:render`, upserted, 600);
    }
  }
}

async function syncFromSupabaseToLocalPocketBase() {
  const collections = ['settings', 'requests', 'users', 'workflows'];
  for (const coll of collections) {
    const { data, error } = await supabase.from(coll).select('*');
    if (error) throw error;
    if (!data) continue;
    for (const record of data) {
      const existing = await localPb.collection(coll).getList(1, 1, { filter: `id = "${record.id}"` });
      if (!existing?.records?.length) {
        await localPb.collection(coll).create(record);
      } else {
        await localPb.collection(coll).update(record.id, record);
      }
    }
    console.log(`[sync-worker] synced ${coll} from supabase to local pocketbase`);
  }
}

export async function runSyncWorker() {
  console.log('[sync-worker] started');
  while (true) {
    try {
      await syncAll();
    } catch (err) {
      console.error(`[sync-worker] sync failed: ${err?.message || err}`);
      await enqueue('sync-failures', { time: Date.now(), error: err?.message || err });
    }
    await new Promise((r) => setTimeout(r, INTERVAL));
  }
}

if (process.argv[1]?.endsWith('sync-worker.js') || process.argv[2] === 'sync-worker') {
  runSyncWorker().catch((err) => {
    console.error(`[sync-worker] fatal: ${err?.message || err}`);
    process.exit(1);
  });
}
