#!/usr/bin/env node
// v6.33.0: static HTML for every active listing with title, description,
// Open Graph/Twitter tags and JSON-LD structured data. The shell is the app's
// own index.html, so visitors get the full SPA while crawlers get real meta.
// Never changes listings. If no Supabase key is present (local build), it skips.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = (process.env.VITE_SITE_URL || process.env.VITE_FINAL_DOMAIN || 'https://vi-p-yemen.vercel.app').replace(/\/+$/, '');
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/+$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const args = process.argv.slice(2);
const outArg = args.find((a) => a.startsWith('--out='))?.split('=')[1] || '';
const distIndex = resolve(root, 'dist/index.html');
const outDir = outArg === 'public' ? resolve(root, 'public') : (existsSync(distIndex) ? resolve(root, 'dist') : resolve(root, 'public'));
const shellPath = process.env.SHELL_FILE || (existsSync(distIndex) ? distIndex : '');
const logs = [];
const log = (s) => { console.log(s); logs.push(String(s)); };
const flushLog = () => {
  try {
    const lf = resolve(root, 'release/v6.33.0/LISTING_PAGES_LOG.txt');
    mkdirSync(dirname(lf), { recursive: true });
    writeFileSync(lf, logs.join('\n') + '\n');
  } catch { /* log is best effort */ }
};
log(`[listing-pages] key_present=${Boolean(KEY)} shell=${shellPath || '(none)'} out=${outDir}`);
if (!KEY) { log('[listing-pages] no Supabase key; skipped'); flushLog(); process.exit(0); }
if (!shellPath || !existsSync(shellPath)) { log('[listing-pages] no HTML shell; skipped'); flushLog(); process.exit(0); }
const shell = readFileSync(shellPath, 'utf8');
log(`[listing-pages] shell_bytes=${shell.length}`);

const queryUrl = `${SUPABASE_URL}/rest/v1/listings?select=id,title,description,price,currency,category,city,image_url,published_at,created_at,contact_name,contact_phone&status=eq.active&order=updated_at.desc&limit=1000`;
let res;
try {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  res = await fetch(queryUrl, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` }, signal: ctrl.signal });
  clearTimeout(timer);
} catch (e) {
  log(`[listing-pages] query failed: ${String(e?.message || e)}`);
  flushLog();
  process.exit(0);
}
log(`[listing-pages] listings query HTTP ${res.status}`);
if (!res.ok) { log(`[listing-pages] query body: ${(await res.text()).slice(0, 300)}`); flushLog(); process.exit(0); }
const listings = await res.json();
log(`[listing-pages] listings=${Array.isArray(listings) ? listings.length : 'not-array'}`);
if (!Array.isArray(listings)) { flushLog(); process.exit(0); }

const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escJson = (s) => String(s ?? '').replace(/</g, '\\u003c');
const pathFor = (r) => {
  const id = encodeURIComponent(String(r.id));
  if (r.category === 'jobs') return `/job/${id}`;
  if (r.category === 'real_estate') return `/property/${id}`;
  return `/offer/${id}`;
};
const sectionLabel = (cat) => cat === 'jobs' ? 'وظائف' : cat === 'real_estate' ? 'عقارات' : 'سوق ViP Yemen';

function setMeta(html, attr, name, content) {
  const re = new RegExp(`<meta[^>]+${attr}=["']${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`, 'i');
  const tag = `<meta ${attr}="${name}" content="${escHtml(content)}" />`;
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `    ${tag}\n  </head>`);
}

function buildPage(r) {
  const path = pathFor(r);
  const url = `${ORIGIN}${path}`;
  const title = `${r.title} — ${sectionLabel(r.category)} | ViP Yemen`;
  const descRaw = String(r.description || '').replace(/\s+/g, ' ').trim();
  const desc = (descRaw || `${r.title}${r.city ? ` — ${r.city}` : ''} على منصة ViP Yemen`).slice(0, 200);
  const image = r.image_url || `${ORIGIN}/icons/icon-512.png`;
  const priceText = r.price !== null && r.price !== undefined ? `${Number(r.price).toLocaleString('en-US')} ${r.currency || ''}` : 'السعر عند التواصل';

  let html = shell;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(title)}</title>`);
  html = html.replace(/<link[^>]+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${escHtml(url)}" />`);
  html = setMeta(html, 'name', 'description', desc);
  html = setMeta(html, 'property', 'og:title', title);
  html = setMeta(html, 'property', 'og:description', desc);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'og:type', 'article');
  html = setMeta(html, 'property', 'og:image', image);
  html = setMeta(html, 'name', 'twitter:card', 'summary_large_image');
  html = setMeta(html, 'name', 'twitter:title', title);
  html = setMeta(html, 'name', 'twitter:description', desc);
  html = setMeta(html, 'name', 'twitter:image', image);

  const ld = {
    '@context': 'https://schema.org',
    '@type': r.category === 'jobs' ? 'JobPosting' : r.category === 'real_estate' ? 'RealEstateListing' : 'Product',
    name: r.title,
    description: descRaw || desc,
    url,
    image: [image],
    inLanguage: 'ar',
    ...(r.city ? { address: { '@type': 'PostalAddress', addressLocality: r.city, addressCountry: 'YE' } } : {}),
    ...(r.category === 'jobs'
      ? {
          datePosted: r.published_at || r.created_at || new Date().toISOString(),
          jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: r.city || 'صنعاء', addressCountry: 'YE' } },
          hiringOrganization: { '@type': 'Organization', name: r.contact_name || 'ViP Yemen' },
        }
      : {
          offers: {
            '@type': 'Offer',
            url,
            price: r.price !== null && r.price !== undefined ? Number(r.price) : undefined,
            priceCurrency: r.currency || undefined,
            availability: 'https://schema.org/InStock',
          },
        }),
  };
  const ldScript = `<script type="application/ld+json">${escJson(JSON.stringify(ld))}</script>`;
  html = html.replace('</head>', `    ${ldScript}\n  </head>`);

  // Static summary inside #root: React replaces it on mount, crawlers read it.
  const fallback = `<div id="root"><main dir="rtl"><h1>${escHtml(r.title)}</h1><p>${escHtml(priceText)}</p>${r.city ? `<p>${escHtml(r.city)}</p>` : ''}<p>${escHtml(descRaw || desc)}</p><p><a href="${escHtml(url)}">ViP Yemen</a></p></main></div>`;
  html = html.replace(/<div id="root"><\/div>/, fallback);
  return { path, url, html };
}

let written = 0;
try {
  for (const r of listings) {
    if (!r?.id || !r?.title) continue;
    const page = buildPage(r);
    const file = resolve(outDir, `.${page.path}/index.html`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, page.html);
    written++;
  }
} catch (e) {
  log(`[listing-pages] write failed: ${String(e?.message || e)}`);
}
log(`[listing-pages] wrote ${written} listing pages into ${outDir}`);
flushLog();
