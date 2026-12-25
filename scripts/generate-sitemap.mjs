#!/usr/bin/env node
// v6.32.0: generate public/sitemap.xml with every public section plus every
// active listing (read-only REST query). Never changes listings or sources.
// If no Supabase key is present (local build), it writes the sections only.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = (process.env.VITE_SITE_URL || process.env.VITE_FINAL_DOMAIN || 'https://vi-p-yemen.vercel.app').replace(/\/+$/, '');
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/+$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const today = new Date().toISOString().slice(0, 10);

const SECTIONS = [
  ['/', 'daily', '1.0'],
  ['/jobs', 'daily', '0.9'],
  ['/real-estate', 'daily', '0.9'],
  ['/emarket', 'daily', '0.9'],
  ['/software', 'weekly', '0.8'],
  ['/offers', 'daily', '0.8'],
  ['/apps', 'weekly', '0.8'],
  ['/channels', 'weekly', '0.7'],
  ['/assistant', 'weekly', '0.7'],
  ['/terms', 'yearly', '0.4'],
  ['/privacy-policy', 'yearly', '0.3'],
  ['/privacy', 'yearly', '0.3'],
  ['/data-deletion', 'yearly', '0.3'],
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let listings = [];
let queryOk = false;
if (KEY) {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/listings?select=id,category,updated_at&status=eq.active&order=updated_at.desc&limit=5000`,
      { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } }
    );
    if (res.ok) {
      const rows = await res.json();
      listings = Array.isArray(rows) ? rows.filter((r) => r && r.id) : [];
      queryOk = true;
    } else {
      console.warn(`[sitemap] listings query HTTP ${res.status}`);
    }
  } catch (e) {
    console.warn(`[sitemap] listings query failed: ${String(e?.message || e)}`);
  }
}
// v6.33.0: if no key/query fails at build time, keep an existing sitemap that
// already contains listing URLs instead of dropping them to sections only.
const sitemapFile = resolve(root, 'public/sitemap.xml');
if (!queryOk && existsSync(sitemapFile)) {
  const prev = readFileSync(sitemapFile, 'utf8');
  if (/<loc>[^<]*\/(offer|job|property)\//.test(prev)) {
    console.log('[sitemap] query unavailable; keeping existing sitemap with listing URLs');
    process.exit(0);
  }
}

const listingPath = (r) => {
  const id = encodeURIComponent(String(r.id));
  if (r.category === 'jobs') return `/job/${id}`;
  if (r.category === 'real_estate') return `/property/${id}`;
  return `/offer/${id}`;
};

const urls = [
  ...SECTIONS.map(([p, f, pr]) => ({ loc: `${ORIGIN}${p}`, changefreq: f, priority: pr, lastmod: today })),
  ...listings.map((r) => ({
    loc: `${ORIGIN}${listingPath(r)}`,
    changefreq: 'weekly',
    priority: r.category === 'real_estate' || r.category === 'jobs' ? '0.8' : '0.7',
    lastmod: String(r.updated_at || today).slice(0, 10),
  })),
];

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`),
  '</urlset>',
  '',
].join('\n');

writeFileSync(resolve(root, 'public/sitemap.xml'), xml);
console.log(`[sitemap] wrote ${urls.length} URLs (${SECTIONS.length} sections + ${listings.length} active listings)`);

