/**
 * Vercel cron entry point — one sync pass per day.
 *
 * Vercel cannot reach the owner's computer or Render PocketBase unless those
 * hosts are public; when they are unreachable the pass still drains the Upstash
 * queue and logs the outcome. Protected by CRON_SECRET when it is configured.
 */
import { runOnce } from "../workers/sync-worker.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = String(req.headers.authorization ?? "");
    if (header !== `Bearer ${secret}`) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
  }

  try {
    const summary = await runOnce({ quiet: true });
    res.status(200).json({ ok: true, summary });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error?.message ?? error).slice(0, 200) });
  }
}
