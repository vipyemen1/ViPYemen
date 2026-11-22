/**
 * Local site server for the owner's computer.
 *
 * Serves the built `dist/` with SPA fallback, and proxies `/api/*` to the live
 * Vercel deployment so serverless endpoints (public-cache, health, sync) keep
 * working without a local Vercel runtime.
 *
 *   node scripts/serve.mjs            # http://127.0.0.1:4173
 *   PORT=8080 node scripts/serve.mjs
 */

import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";

const ROOT = resolve(process.cwd(), "dist");
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "0.0.0.0";
const API_ORIGIN = (process.env.PROXY_API_ORIGIN || "https://vi-p-yemen.vercel.app").replace(/\/+$/, "");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".apk": "application/vnd.android.package-archive",
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const normalized = normalize(decoded).replace(/^([/\\])+/, "");
  const absolute = join(ROOT, normalized);
  if (!absolute.startsWith(ROOT + sep) && absolute !== ROOT) return null;
  return absolute;
}

async function fileAt(path) {
  try {
    const info = await stat(path);
    return info.isFile() ? info : null;
  } catch {
    return null;
  }
}

async function proxy(req, res) {
  const target = `${API_ORIGIN}${req.url}`;
  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers: { ...req.headers, host: undefined },
      signal: AbortSignal.timeout(15_000),
    });
    res.statusCode = upstream.status;
    for (const [key, value] of upstream.headers) {
      if (["content-encoding", "transfer-encoding", "connection"].includes(key.toLowerCase())) continue;
      res.setHeader(key, value);
    }
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.end(buffer);
  } catch (error) {
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "api_unreachable", reason: String(error?.message ?? error).slice(0, 120) }));
  }
}

const server = createServer(async (req, res) => {
  if (!req.url) {
    res.statusCode = 400;
    res.end("bad request");
    return;
  }

  if (req.url.startsWith("/api/")) {
    await proxy(req, res);
    return;
  }

  const path = safePath(req.url);
  if (!path) {
    res.statusCode = 400;
    res.end("bad path");
    return;
  }

  const info = await fileAt(path);
  const filePath = info ? path : join(ROOT, "index.html");
  const finalInfo = info ?? (await fileAt(filePath));

  if (!finalInfo) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("dist/ غير موجود — شغّل npm run build أولاً.");
    return;
  }

  const extension = extname(filePath).toLowerCase();
  res.setHeader("Content-Type", MIME[extension] ?? "application/octet-stream");
  res.setHeader(
    "Cache-Control",
    extension === ".html" ? "no-cache" : "public, max-age=86400"
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.statusCode = 200;
  createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`[site] http://127.0.0.1:${PORT}  →  API ${API_ORIGIN}`);
});
