// Simulation test for v6.31.0 automation worker (NOT a live Telegram test).
// Uses the same shared chat-id helpers as the edge functions and models the
// queue lifecycle: approve -> one job -> worker publish -> no duplicate on
// re-run; already-published by admin path is skipped; failures retry with
// backoff and dead-letter after 5 attempts; paused channel retries.
import { readFileSync } from 'node:fs';
import { normalizeChatId, parseChatIds, chatValidationError } from '../supabase/functions/_shared/telegram.ts';

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; }
  else console.log('PASS:', name);
};

// ---- in-memory queue mirroring the DB functions ---------------------------
class Queue {
  constructor() { this.jobs = []; this.seq = 0; }
  enqueue(type, payload, dedupe) {
    if (dedupe && this.jobs.some((j) => j.dedupe_key === dedupe)) {
      return this.jobs.find((j) => j.dedupe_key === dedupe).id;
    }
    const id = ++this.seq;
    this.jobs.push({ id, job_type: type, payload, dedupe_key: dedupe || null, status: 'pending', attempts: 0, max_attempts: 5, run_at: Date.now(), last_error: null, result: {} });
    return id;
  }
  claim(worker) {
    const j = this.jobs.find((x) => x.status === 'pending' && x.run_at <= Date.now());
    if (!j) return null;
    j.status = 'running'; j.attempts += 1; j.locked_by = worker;
    return j;
  }
  complete(id, result) { const j = this.jobs.find((x) => x.id === id); j.status = 'done'; j.result = result; }
  fail(id, error) {
    const j = this.jobs.find((x) => x.id === id);
    j.last_error = error;
    if (j.attempts >= j.max_attempts) { j.status = 'failed'; return 'failed'; }
    j.status = 'pending'; j.run_at = Date.now() + (1000 * 2 ** (j.attempts - 1)); return 'pending';
  }
}

// ---- fake Telegram + store ------------------------------------------------
class FakeWorld {
  constructor() {
    this.listings = new Map();
    this.config = { telegram_channel: { chat_ids: ['-100441201882'] }, paused: false };
    this.sent = [];
    this.fail = null;
  }
  addListing(id, extra = {}) {
    this.listings.set(id, { id, title: `إعلان ${id}`, category: 'jobs', status: 'active', source_url: 'https://example.com/x', telegram_message_id: null, ...extra });
  }
  async tg(method, payload) {
    if (method !== 'sendMessage') throw new Error('unexpected ' + method);
    if (this.fail) throw new Error(this.fail);
    const ids = parseChatIds(this.config.telegram_channel.chat_ids);
    if (!ids.includes(String(payload.chat_id))) throw new Error('TELEGRAM_API: chat not found (code 400)');
    const msg = { message_id: 5000 + this.sent.length, chat: { id: Number(payload.chat_id) } };
    this.sent.push({ payload, msg });
    return msg;
  }
}

async function workerRun(world, queue, worker = 'cron') {
  const job = queue.claim(worker);
  if (!job) return { claimed: 0, done: 0, skipped: 0, retried: 0, failed: 0 };
  const listingId = String(job.payload?.listing_id || '');
  const listing = world.listings.get(listingId);
  if (!listing || listing.status !== 'active') { queue.complete(job.id, { skipped: 'not_active' }); return { claimed: 1, done: 0, skipped: 1, retried: 0, failed: 0 }; }
  if (listing.telegram_message_id) { queue.complete(job.id, { skipped: 'already_published' }); return { claimed: 1, done: 0, skipped: 1, retried: 0, failed: 0 }; }
  if (world.config.paused) {
    const st = queue.fail(job.id, 'نشر القناة موقوف مؤقتاً');
    return { claimed: 1, done: 0, skipped: 0, retried: st === 'pending' ? 1 : 0, failed: st === 'failed' ? 1 : 0 };
  }
  try {
    const ids = parseChatIds(world.config.telegram_channel.chat_ids);
    let first = null;
    for (const id of ids) {
      const sent = await world.tg('sendMessage', { chat_id: id, text: `📢 ${listing.title}` });
      if (!first) first = sent;
    }
    listing.telegram_message_id = first.message_id;
    queue.complete(job.id, { message_id: first.message_id, chat_id: String(first.chat.id) });
    return { claimed: 1, done: 1, skipped: 0, retried: 0, failed: 0 };
  } catch (e) {
    const msg = chatValidationError(e);
    const st = queue.fail(job.id, msg);
    return { claimed: 1, done: 0, skipped: 0, retried: st === 'pending' ? 1 : 0, failed: st === 'failed' ? 1 : 0 };
  }
}

// ---- Case A: approve -> one job -> publish once ----------------------------
{
  const world = new FakeWorld(); const queue = new Queue();
  world.addListing('L1');
  queue.enqueue('telegram_publish', { listing_id: 'L1' }, 'telegram:listing:L1');
  queue.enqueue('telegram_publish', { listing_id: 'L1' }, 'telegram:listing:L1'); // trigger + still-pending dedupe
  ok('A1: duplicate enqueue produces one job', queue.jobs.length === 1);
  const r1 = await workerRun(world, queue);
  ok('A2: worker publishes to normalized channel -100441201882', r1.done === 1 && world.sent.length === 1 && world.sent[0].payload.chat_id === '-100441201882', JSON.stringify(world.sent));
  ok('A3: listing gets telegram_message_id', world.listings.get('L1').telegram_message_id === 5000);
  const r2 = await workerRun(world, queue);
  ok('A4: second worker run claims nothing (no double publish)', r2.claimed === 0 && world.sent.length === 1);
}

// ---- Case B: admin direct publish wins before worker ------------------------
{
  const world = new FakeWorld(); const queue = new Queue();
  world.addListing('L2');
  queue.enqueue('telegram_publish', { listing_id: 'L2' }, 'telegram:listing:L2');
  // admin path: telegram-admin publishListing sends and sets message id
  const sent = await world.tg('sendMessage', { chat_id: '-100441201882', text: 'direct' });
  world.listings.get('L2').telegram_message_id = sent.message_id;
  const r = await workerRun(world, queue);
  ok('B1: worker skips already published listing without sending again', r.skipped === 1 && r.done === 0 && world.sent.length === 1);
  ok('B2: job completed with already_published result', queue.jobs[0].status === 'done' && queue.jobs[0].result.skipped === 'already_published');
}

// ---- Case C: Telegram failure -> retry/backoff -> dead-letter --------------
{
  const world = new FakeWorld(); const queue = new Queue();
  world.addListing('L3'); world.fail = 'TELEGRAM_API: chat not found (code 400)';
  queue.enqueue('telegram_publish', { listing_id: 'L3' }, 'telegram:listing:L3');
  const r1 = await workerRun(world, queue);
  ok('C1: first failure retried with Arabic error and backoff', r1.retried === 1 && queue.jobs[0].status === 'pending' && queue.jobs[0].last_error.includes('chat not found') && queue.jobs[0].run_at > Date.now());
  for (let i = 2; i <= 5; i += 1) { queue.jobs[0].run_at = Date.now() - 1; await workerRun(world, queue); }
  ok('C2: after 5 attempts job dead-lettered (failed), no infinite retry', queue.jobs[0].status === 'failed' && queue.jobs[0].attempts === 5 && world.sent.length === 0);
  const r6 = await workerRun(world, queue);
  ok('C3: failed job is never claimed again', r6.claimed === 0);
}

// ---- Case D: paused channel retries, does not dead-letter on first attempt -
{
  const world = new FakeWorld(); const queue = new Queue();
  world.addListing('L4'); world.config.paused = true;
  queue.enqueue('telegram_publish', { listing_id: 'L4' }, 'telegram:listing:L4');
  const r = await workerRun(world, queue);
  ok('D1: paused channel keeps job pending (retry later)', r.retried === 1 && queue.jobs[0].status === 'pending' && world.sent.length === 0);
  world.config.paused = false; queue.jobs[0].run_at = Date.now() - 1;
  const r2 = await workerRun(world, queue);
  ok('D2: after unpause the same job publishes once', r2.done === 1 && world.sent.length === 1);
}

// ---- Case E: rejected / inactive listing is never published ----------------
{
  const world = new FakeWorld(); const queue = new Queue();
  world.addListing('L5', { status: 'rejected' });
  queue.enqueue('telegram_publish', { listing_id: 'L5' }, 'telegram:listing:L5');
  const r = await workerRun(world, queue);
  ok('E1: inactive listing skipped (never published)', r.skipped === 1 && world.sent.length === 0 && queue.jobs[0].status === 'done');
}

// ---- Static checks: worker edge exists with the right handlers + auth gate -
{
  const worker = readFileSync('supabase/functions/automation-worker/index.ts', 'utf8');
  ok('S1: worker handles telegram_publish, claims jobs atomically and retries', worker.includes('claim_system_jobs') && worker.includes('telegram_publish') && worker.includes('fail_system_job') && worker.includes('complete_system_job'));
  ok('S2: worker checks already published (telegram_message_id) before sending', worker.includes('telegram_message_id') && worker.includes('already_published'));
  ok('S3: worker has an auth gate (service role / ingest secret / admin JWT)', worker.includes('UNAUTHORIZED') && worker.includes('x-ingest-secret'));
  ok('S4: worker normalizes stored channel ids', worker.includes('parseChatIds') && normalizeChatId('100441201882') === '-100441201882');
  ok('S5: auto-ingest enqueues a retry job on Telegram failure and records runs', readFileSync('supabase/functions/auto-ingest/index.ts', 'utf8').includes('enqueue_system_job') && readFileSync('supabase/functions/auto-ingest/index.ts', 'utf8').includes('record_automation_run'));
  ok('S6: worker workflow runs every 5 minutes', readFileSync('.github/workflows/automation-worker.yml', 'utf8').includes('*/5 * * * *'));
}

console.log(failed ? 'INTEGRATION SIMULATION v6.31.0 FAILED' : 'INTEGRATION SIMULATION v6.31.0 PASSED');
process.exit(failed);
