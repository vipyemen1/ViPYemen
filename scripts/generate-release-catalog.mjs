import { mkdir, writeFile } from 'node:fs/promises';

const repository = process.env.GITHUB_REPOSITORY;
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!repository || !token) {
  throw new Error('GITHUB_REPOSITORY and GH_TOKEN are required to generate the release catalog.');
}

const publishedReleases = [];
for (let page = 1; ; page += 1) {
  const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=100&page=${page}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ViPYemen-release-catalog',
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub Releases API page ${page} returned ${response.status}: ${await response.text()}`);
  }
  const pageReleases = await response.json();
  if (!Array.isArray(pageReleases)) {
    throw new TypeError(`GitHub Releases API page ${page} returned an invalid response.`);
  }
  publishedReleases.push(...pageReleases);
  if (pageReleases.length < 100) break;
}

const releases = publishedReleases.filter((release) => !release.draft && !release.prerelease);
const userReleases = releases.filter((release) => /^v\d+\.\d+\.\d+$/.test(release.tag_name));
const adminReleases = releases.filter((release) => /^v\d+\.\d+\.\d+-admin(?:-[0-9a-f]{7,40})?$/.test(release.tag_name));
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

function isApplicationAsset(assetName, isAdmin) {
  if (isAdmin) {
    return /^vip-yemen-admin-v\d+\.\d+\.\d+\.(?:apk|aab|apk\.sha256|aab\.sha256)$/i.test(assetName)
      || /^vip-yemen-admin-v\d+\.\d+\.\d+-release\.md$/i.test(assetName);
  }
  return /^vip-yemen-native(?:-android-v?\d+\.\d+\.\d+)?\.(?:apk|aab|apk\.sha256|aab\.sha256)$/i.test(assetName)
    || /^vip-yemen-native-v\d+\.\d+\.\d+-release\.md$/i.test(assetName);
}

function renderRelease(release, appLabel, isAdmin) {
  if (!release) {
    return `<section class="release"><h2>${escapeHtml(appLabel)}</h2><p>لا يوجد إصدار منشور بعد.</p></section>`;
  }
  const assets = release.assets.filter((asset) => isApplicationAsset(asset.name, isAdmin));
  const links = assets.map((asset) => {
    const digest = asset.digest ? `<small> · ${escapeHtml(asset.digest)}</small>` : '';
    return `<li><a href="${escapeHtml(asset.browser_download_url)}">${escapeHtml(asset.name)}</a><small> (${(asset.size / 1048576).toFixed(1)} MB)${digest}</small></li>`;
  }).join('');
  const published = release.published_at ? new Date(release.published_at).toISOString().slice(0, 10) : '—';
  const manifest = assets.find((asset) => asset.name.endsWith('-release.md'));
  const notes = escapeHtml((release.body || '').trim());
  return `<section class="release"><h2>${escapeHtml(appLabel)} ${escapeHtml(release.tag_name)}</h2><p>تاريخ النشر: ${published} · <a href="${escapeHtml(release.html_url)}">صفحة الإصدار</a></p><ul>${links || '<li>لم تُرفق حزمة مطابقة في هذا الإصدار.</li>'}</ul>${manifest ? `<p><a href="${escapeHtml(manifest.browser_download_url)}">بيان الإصدار والبصمة والتوثيق</a></p>` : ''}${notes ? `<details><summary>ملاحظات الإصدار</summary><pre>${notes}</pre></details>` : ''}</section>`;
}

const latest = (items) => [...items].sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0))[0];
const userRelease = latest(userReleases);
const adminRelease = latest(adminReleases);
const archive = releases.map((release) => {
  const isAdmin = /^v\d+\.\d+\.\d+-admin(?:-[0-9a-f]{7,40})?$/.test(release.tag_name);
  const app = isAdmin ? 'تطبيق الإدارة' : 'تطبيق المستخدم';
  const assets = release.assets.filter((asset) => isApplicationAsset(asset.name, isAdmin));
  const assetLinks = assets.map((asset) => {
    const url = escapeHtml(asset.browser_download_url);
    const name = escapeHtml(asset.name);
    const size = (asset.size / 1048576).toFixed(1);
    return '<li><a href="' + url + '">' + name + '</a> (' + size + ' MB)</li>';
  }).join('');
  const date = release.published_at ? new Date(release.published_at).toISOString().slice(0, 10) : '—';
  const releaseLink = escapeHtml(release.html_url);
  const releaseTag = escapeHtml(release.tag_name);
  const links = assetLinks || '<li>لم تُرفق حزمة تطبيق.</li>';
  return '<li><strong>' + escapeHtml(app) + ' ' + releaseTag + '</strong> · ' + date
    + ' · <a href="' + releaseLink + '">GitHub Release</a><ul>' + links + '</ul></li>';
}).join('');

const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="الإصدارات الرسمية وروابط تنزيل تطبيقات ViPYemen مع معلومات التحقق.">
  <title>إصدارات ViPYemen</title>
  <style>
    :root{color-scheme:light;--navy:#0B1B2B;--gold:#D4AF37;--paper:#F6F7FB;--ink:#192a3a;--line:#d9e0e8}
    *{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.75 system-ui,-apple-system,"Segoe UI",sans-serif}
    main{max-width:940px;margin:0 auto;padding:32px 18px 64px}header{background:var(--navy);color:#fff;border-radius:18px;padding:24px;margin-bottom:24px}
    h1{margin:0;color:#F5D76E;font-size:2rem}header p{margin:8px 0 0}h2{color:var(--navy);font-size:1.25rem;margin:0 0 8px}
    .release{background:#fff;border:1px solid var(--line);border-right:4px solid var(--gold);border-radius:14px;padding:20px;margin:14px 0}
    a{color:#0759a5;overflow-wrap:anywhere}small{color:#526477}ul{padding-right:22px}details{margin-top:12px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;color:#43566a}
    footer{border-top:1px solid var(--line);margin-top:28px;padding-top:16px;color:#526477;font-size:.9rem}
  </style>
</head>
<body><main>
  <header><h1>إصدارات ViPYemen</h1><p>حزم Android الرسمية وروابط التنزيل المباشرة وبيانات التحقق المنشورة على GitHub.</p></header>
  ${renderRelease(userRelease, 'تطبيق المستخدم', false)}
  ${renderRelease(adminRelease, 'تطبيق الإدارة', true)}
  <section class="release"><h2>الأرشيف الكامل</h2><ul>${archive || '<li>لا توجد إصدارات منشورة.</li>'}</ul></section>
  <footer>يُعرض المحتوى من GitHub Releases عند نشر صفحة الإصدارات. تحقّق من بصمات الملفات قبل التثبيت.</footer>
</main></body></html>`;

await mkdir('_site/releases', { recursive: true });
await writeFile('_site/releases/index.html', html, 'utf8');
console.log(`Generated _site/releases/index.html from ${releases.length} published releases (${userReleases.length} user, ${adminReleases.length} admin).`);
