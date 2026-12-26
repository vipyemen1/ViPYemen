// v6.40.0 — Build release notes from docs/PROJECT_REFERENCE.md for a tag.
// Usage: TAG=v6.36.0-rc.1 node scripts/release-notes-from-reference.mjs > notes.md
import { readFileSync, existsSync } from 'node:fs';

const TAG = String(process.env.TAG || '').trim();
if (!TAG) { console.error('missing TAG'); process.exit(1); }
const REF = 'docs/PROJECT_REFERENCE.md';
if (!existsSync(REF)) { console.error('missing ' + REF); process.exit(1); }
const md = readFileSync(REF, 'utf8');

// Split into "## " sections.
const sections = [];
const lines = md.split(/\r?\n/);
let cur = null;
for (const line of lines) {
  if (/^## /.test(line)) {
    if (cur) sections.push(cur);
    cur = { title: line.replace(/^##\s+/, '').trim(), body: [] };
  } else if (cur) {
    cur.body.push(line);
  }
}
if (cur) sections.push(cur);

const version = TAG.replace(/^v/, '');
const core = version.split('-')[0]; // 6.36.0
const parts = core.split('.');
const majorMinor = parts.slice(0, 2).join('.'); // 6.36

const status = sections.find((s) => /الحالة المؤكدة/.test(s.title));
const versionSections = sections.filter((s) => {
  const t = s.title;
  switch (TAG) {
    case t: return true;
  }
  if (t.includes(`v${core}`)) return true;
  if (core.endsWith('.0') && t.includes(`v${majorMinor}.0`)) return true;
  // For RC of an older version, include the exact vX.Y.Z headings only.
  if (version.includes('-rc') && t.includes(`v${version}`)) return true;
  return false;
});

// De-duplicate by title.
const seen = new Set();
const chosen = versionSections.filter((s) => (seen.has(s.title) ? false : (seen.add(s.title), true)));

const trimBody = (body) => body.join('\n').replace(/^\n+|\n+$/g, '');
let out = '';
out += `# ViP Yemen — ملاحظات الإصدار ${TAG}\n\n`;
out += `- الوسم: \`${TAG}\`${version.includes('-rc') ? ' (إصدار مرشح — ليس إصداراً ذهبياً)' : ''}\n`;
out += `- المصدر: \`${REF}\`\n`;
if (TAG.startsWith('v7.')) out += `- ⚠️ الإصدار الذهبي v7.0.0 لا يُعلن إلا بتحقق شروطه السبعة وموافقة المالك الصريحة.\n`;
out += `\n`;

if (status) {
  out += `## الحالة المؤكدة\n\n${trimBody(status.body)}\n\n`;
} else {
  out += `## الحالة المؤكدة\n\nراجع \`${REF}\` للتفاصيل الكاملة.\n\n`;
}

if (chosen.length) {
  out += `## تحديثات هذا الإصدار من المرجع\n\n`;
  for (const s of chosen) out += `### ${s.title}\n\n${trimBody(s.body)}\n\n`;
} else {
  out += `## تحديثات هذا الإصدار من المرجع\n\nلا يوجد قسم مطابق لـ \`${TAG}\` في \`${REF}\`؛ راجع قسم «الحالة المؤكدة» و«بنود مفتوحة» في المرجع.\n\n`;
}

out += `## البنود المفتوحة\n\n`;
const open = sections.find((s) => /بنود مفتوحة/.test(s.title));
out += open ? `${trimBody(open.body)}\n\n` : `راجع \`${REF}\`.\n\n`;
out += `---\nالمرجع الكامل: https://github.com/vipyemen1/ViPYemen/blob/main/${REF}\n`;
process.stdout.write(out);
