/** Dynamic sitemap: all public sections + every active listing (v6.38.0). */
const ORIGIN = (process.env.VITE_SITE_URL || process.env.VITE_FINAL_DOMAIN || "https://vi-p-yemen.vercel.app").replace(/\/+$/, "");
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || "https://yubjinfqrrikxpcuwdum.supabase.co").replace(/\/+$/, "");
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "").trim();
const SECTIONS = [
  ["/", "daily", "1.0"], ["/jobs", "daily", "0.9"], ["/real-estate", "daily", "0.9"],
  ["/emarket", "daily", "0.9"], ["/software", "weekly", "0.8"], ["/offers", "daily", "0.8"],
  ["/apps", "weekly", "0.8"], ["/channels", "weekly", "0.7"], ["/assistant", "weekly", "0.7"],
  ["/terms", "yearly", "0.4"], ["/privacy-policy", "yearly", "0.3"], ["/privacy", "yearly", "0.3"], ["/data-deletion", "yearly", "0.3"],
];
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const today = new Date().toISOString().slice(0, 10);
const pathOf = (r) => `/` + (r.category === "jobs" ? "job" : r.category === "real_estate" ? "property" : "offer") + "/" + encodeURIComponent(String(r.id));
let rows = [];
let ok = false;
if (KEY) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/listings?select=id,category,updated_at&status=eq.active&order=updated_at.desc&limit=5000`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    });
    if (res.ok) { const j = await res.json(); rows = Array.isArray(j) ? j.filter((r) => r && r.id) : []; ok = true; }
  } catch { /* sections only */ }
}
const urls = [
  ...SECTIONS.map(([p, f, pr]) => ({ loc: `${ORIGIN}${p}`, lastmod: today, changefreq: f, priority: pr })),
  ...rows.map((r) => ({ loc: `${ORIGIN}${pathOf(r)}`, lastmod: String(r.updated_at || today).slice(0, 10), changefreq: "weekly", priority: r.category === "jobs" || r.category === "real_estate" ? "0.8" : "0.7" })),
];
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join("\n")}\n</urlset>\n`;
export default function handler(_req, res) {
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", ok ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store");
  res.status(200).send(xml);
}
