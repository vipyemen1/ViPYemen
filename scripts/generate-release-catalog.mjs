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
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

const USER_APK = /^vip-yemen-(?:user|native)(?:-android)?(?:-v?\d+\.\d+\.\d+)?\.apk$/i;
const ADMIN_APK = /^vip-yemen-admin-v?\d+\.\d+\.\d+\.apk$/i;
const USER_PKG = /^vip-yemen-(?:user|native)(?:-android-v?\d+\.\d+\.\d+)?\.(?:aab|apk\.sha256|aab\.sha256)$/i;
const ADMIN_PKG = /^vip-yemen-admin-v?\d+\.\d+\.\d+\.(?:aab|apk\.sha256|aab\.sha256)$/i;

const findAsset = (release, pattern) => release.assets.find((asset) => pattern.test(asset.name));
const sizeOf = (asset) => `${(asset.size / 1048576).toFixed(1)} MB`;

// A unified release holds BOTH the user APK and the admin APK under one tag.
function isUnified(release) {
  return /^v\d+\.\d+\.\d+$/.test(release.tag_name)
    && Boolean(findAsset(release, USER_APK))
    && Boolean(findAsset(release, ADMIN_APK));
}

const byDate = (items) => [...items].sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0))[0];
const unifiedReleases = releases.filter(isUnified);
const unifiedRelease = byDate(unifiedReleases);
const legacyUserReleases = releases.filter((release) => /^v\d+\.\d+\.\d+$/.test(release.tag_name) && !isUnified(release));
const legacyAdminReleases = releases.filter((release) => /^v\d+\.\d+\.\d+-admin(?:-[0-9a-f]{7,40})?$/.test(release.tag_name));

const button = (asset, label) => {
  if (!asset) return `<div class="btn disabled">${escapeHtml(label)}<small>غير متوفر</small></div>`;
  return `<a class="btn" href="${escapeHtml(asset.browser_download_url)}">⬇ ${escapeHtml(label)}<small>${escapeHtml(asset.name)} · ${sizeOf(asset)}</small></a>`;
};

function renderUnified(release) {
  if (!release) return '';
  const userApk = findAsset(release, USER_APK);
  const adminApk = findAsset(release, ADMIN_APK);
  const sums = release.assets.find((asset) => /^sha256sums\.txt$/i.test(asset.name));
  const published = release.published_at ? new Date(release.published_at).toISOString().slice(0, 10) : '—';
  const digestRow = (asset) => (asset && asset.digest
    ? `<tr><td>${escapeHtml(asset.name)}</td><td><small>${escapeHtml(asset.digest.replace(/^sha256:/i, ''))}</small></td></tr>`
    : '');
  const notes = escapeHtml((release.body || '').trim());
  return `<section class="release highlight">
    <h2>الإصدار ${escapeHtml(release.tag_name)}</h2>
    <p>تاريخ النشر: ${published} · <a href="${escapeHtml(release.html_url)}">صفحة الإصدار على GitHub</a></p>
    <div class="buttons">
      ${button(userApk, 'Download User App')}
      ${button(adminApk, 'Download Admin App')}
    </div>
    ${sums ? `<p><a href="${escapeHtml(sums.browser_download_url)}">SHA256SUMS.txt</a></p>` : ''}
    <table>${digestRow(userApk)}${digestRow(adminApk)}</table>
    ${notes ? `<details><summary>ملاحظات الإصدار</summary><pre>${notes}</pre></details>` : ''}
  </section>`;
}

function renderLegacy(release, appLabel, isAdmin) {
  if (!release) return '';
  const assets = release.assets.filter((asset) => (isAdmin
    ? (ADMIN_APK.test(asset.name) || ADMIN_PKG.test(asset.name) || /^vip-yemen-admin-v\d+\.\d+\.\d+-release\.md$/i.test(asset.name))
    : (USER_APK.test(asset.name) || USER_PKG.test(asset.name) || /^vip-yemen-native-v\d+\.\d+\.\d+-release\.md$/i.test(asset.name))));
  const links = assets.map((asset) => `<li><a href="${escapeHtml(asset.browser_download_url)}">${escapeHtml(asset.name)}</a><small> (${sizeOf(asset)})</small></li>`).join('');
  const published = release.published_at ? new Date(release.published_at).toISOString().slice(0, 10) : '—';
  return `<section class="release"><h2>${escapeHtml(appLabel)} ${escapeHtml(release.tag_name)}</h2><p>تاريخ النشر: ${published} · <a href="${escapeHtml(release.html_url)}">صفحة الإصدار</a></p><ul>${links || '<li>لم تُرفق حزمة مطابقة في هذا الإصدار.</li>'}</ul></section>`;
}

function archiveItem(release) {
  const hasUser = release.assets.some((asset) => USER_APK.test(asset.name));
  const hasAdmin = release.assets.some((asset) => ADMIN_APK.test(asset.name));
  const app = hasUser && hasAdmin ? 'مستخدم + إدارة' : (hasAdmin ? 'تطبيق الإدارة' : 'تطبيق المستخدم');
  const assets = release.assets.filter((asset) => USER_APK.test(asset.name) || ADMIN_APK.test(asset.name)
    || USER_PKG.test(asset.name) || ADMIN_PKG.test(asset.name));
  const links = assets.map((asset) => `<li><a href="${escapeHtml(asset.browser_download_url)}">${escapeHtml(asset.name)}</a> (${sizeOf(asset)})</li>`).join('');
  const date = release.published_at ? new Date(release.published_at).toISOString().slice(0, 10) : '—';
  return `<li><strong>${escapeHtml(app)} ${escapeHtml(release.tag_name)}</strong> · ${date} · <a href="${escapeHtml(release.html_url)}">GitHub Release</a><ul>${links || '<li>لم تُرفق حزمة تطبيق.</li>'}</ul></li>`;
}

const legacyUser = legacyUserReleases.length ? byDate(legacyUserReleases) : null;
const legacyAdmin = legacyAdminReleases.length ? byDate(legacyAdminReleases) : null;
const archive = releases.map(archiveItem).join('');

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
    .buttons{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:16px 0}
    .btn{display:block;background:var(--navy);color:#fff;text-decoration:none;border-radius:12px;padding:14px 16px;font-weight:700;text-align:center}
    .btn small{display:block;font-weight:400;color:#cfe0ee;font-size:.8rem;margin-top:4px;overflow-wrap:anywhere}
    .btn.disabled{background:#8c9aa8}
    table{width:100%;border-collapse:collapse;margin:10px 0}td{border-top:1px solid var(--line);padding:6px;font-size:.85rem;overflow-wrap:anywhere}
    a{color:#0759a5;overflow-wrap:anywhere}small{color:#526477}ul{padding-right:22px}details{margin-top:12px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;color:#43566a}
    footer{border-top:1px solid var(--line);margin-top:28px;padding-top:16px;color:#526477;font-size:.9rem}
  </style>
</head>
<body><main>
  <header><h1>إصدارات ViPYemen</h1><p>حزم Android الرسمية: تطبيق المستخدم وتطبيق الإدارة في إصدار واحد، مع روابط التنزيل وبيانات التحقق.</p></header>
  ${renderUnified(unifiedRelease)}
  ${unifiedRelease ? '' : renderLegacy(legacyUser, 'تطبيق المستخدم', false)}
  ${unifiedRelease ? '' : renderLegacy(legacyAdmin, 'تطبيق الإدارة', true)}
  <section class="release"><h2>الأرشيف الكامل</h2><ul>${archive || '<li>لا توجد إصدارات منشورة.</li>'}</ul></section>
  <footer>يُعرض المحتوى من GitHub Releases عند نشر صفحة الإصدارات. تحقّق من بصمات الملفات قبل التثبيت.<br/><a href="https://vipyemen1.github.io/ViPYemen/privacy-policy.html">سياسة الخصوصية — Privacy Policy</a> · <a href="https://vipyemen1.github.io/ViPYemen/DATA_SAFETY.md">Data Safety</a></footer>
</main></body></html>`;

await mkdir('_site/releases', { recursive: true });
await writeFile('_site/releases/index.html', html, 'utf8');
console.log(`Generated _site/releases/index.html from ${releases.length} published releases (${unifiedReleases.length} unified).`);
