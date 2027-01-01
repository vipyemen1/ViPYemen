#!/usr/bin/env node
/**
 * فحص آلي لعقد قيود public.listings (v6.36.6).
 *
 * يقارن:
 *   1) القيم المسموحة في config/listings-constraints.json مع قيود check في هجرات SQL.
 *   2) نسخة تطبيق الأدمن apps/admin-app/lib/listings-constraints.json مع المصدر.
 *   3) أن النموذجين (تطبيق الأدمن وويب الأدمن) يستخدمان العقد ويطبعان القسم/الحالة/العملة
 *      برموز الجدول، ولا يرسلان أسماء العرض العربية أو الرموز القديمة (realestate/emarket/market).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const fail = (msg) => failures.push(msg);
const requireCond = (cond, msg) => { if (!cond) fail(msg); };

const parseInList = (text) => [...String(text).matchAll(/'([^']+)'/g)].map((m) => m[1]);

const config = JSON.parse(readFileSync(join(root, 'config/listings-constraints.json'), 'utf8'));
const appConfig = JSON.parse(readFileSync(join(root, 'apps/admin-app/lib/listings-constraints.json'), 'utf8'));
requireCond(JSON.stringify(config) === JSON.stringify(appConfig), 'apps/admin-app/lib/listings-constraints.json يختلف عن config/listings-constraints.json');

// --- استخراج قيود check على public.listings من الهجرات ---
const migrationsDir = join(root, 'supabase/migrations');
const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
let categoryAllowed = null;
let categoryConstraint = null;
let statusAllowed = null;
let statusConstraint = null;
let otherListingChecks = [];

for (const file of migrationFiles) {
  const sql = readFileSync(join(migrationsDir, file), 'utf8');

  // قيد القسم داخل create table public.listings (v6300) أو add constraint لاحق.
  const createBlock = sql.match(/create table if not exists public\.listings\s*\(([\s\S]*?)\n\);/i);
  if (createBlock) {
    const cat = createBlock[1].match(/category\s+text\s+not null\s+check\s*\(\s*category\s+in\s*\(([^)]+)\)\s*\)/i);
    if (cat) {
      categoryAllowed = parseInList(cat[1]);
      categoryConstraint = 'listings_category_check';
    }
  }
  const ops = [];
  for (const m of sql.matchAll(/alter table public\.listings\s+add constraint\s+(\w+)\s+check\s*\(\s*(category|status|currency)\s+in\s*\(([^)]+)\)\s*\)/gi)) {
    ops.push({ index: m.index || 0, type: 'add', name: m[1], field: m[2].toLowerCase(), values: parseInList(m[3]) });
  }
  for (const m of sql.matchAll(/alter table public\.listings\s+drop constraint(?:\s+if exists)?\s+(\w+)/gi)) {
    ops.push({ index: m.index || 0, type: 'drop', name: m[1] });
  }
  ops.sort((a, b) => a.index - b.index);
  for (const op of ops) {
    if (op.type === 'drop') {
      if (op.name === categoryConstraint) { categoryAllowed = null; categoryConstraint = null; }
      if (op.name === statusConstraint) { statusAllowed = null; statusConstraint = null; }
      continue;
    }
    if (op.field === 'category') { categoryAllowed = op.values; categoryConstraint = op.name; }
    if (op.field === 'status') { statusAllowed = op.values; statusConstraint = op.name; }
    if (op.field === 'currency') fail(`وجد قيد check على currency في ${file} لكن config.json لا يعرّف قيداً له`);
  }
  for (const m of sql.matchAll(/alter table public\.listings\s+add constraint\s+(\w+)\s+check\s*\(([^)]+)\)/gi)) {
    const name = m[1];
    if (!/status|category/i.test(name)) otherListingChecks.push(`${file}: ${name}`);
  }
}

requireCond(categoryAllowed && categoryAllowed.length > 0, 'لم يُعثر على قيد check للقسم على public.listings في الهجرات');
requireCond(statusAllowed && statusAllowed.length > 0, 'لم يُعثر على قيد check للحالة على public.listings في الهجرات');
requireCond(categoryConstraint === config.category.constraint, `اسم قيد القسم في الهجرات (${categoryConstraint}) لا يطابق العقد (${config.category.constraint})`);
requireCond(statusConstraint === config.status.constraint, `اسم قيد الحالة في الهجرات (${statusConstraint}) لا يطابق العقد (${config.status.constraint})`);
const sorted = (arr) => [...(arr || [])].sort();
requireCond(JSON.stringify(sorted(categoryAllowed)) === JSON.stringify(sorted(config.category.allowed)), `قيم القسم في العقد [${config.category.allowed}] لا تطابق قيد الجدول [${categoryAllowed}]`);
requireCond(JSON.stringify(sorted(statusAllowed)) === JSON.stringify(sorted(config.status.allowed)), `قيم الحالة في العقد [${config.status.allowed}] لا تطابق قيد الجدول [${statusAllowed}]`);
requireCond(config.currency.constraint === null, 'العقد يفترض عدم وجود قيد check على العملة');
requireCond(otherListingChecks.length === 0, `قيود check إضافية غير موثقة على listings: ${otherListingChecks.join(', ')}`);

for (const field of ['category', 'status', 'currency']) {
  const cfg = config[field];
  for (const value of cfg.allowed) {
    requireCond(Boolean(cfg.labels[value]), `لا يوجد اسم عرض عربي للقيمة ${field}.${value}`);
    requireCond(!cfg.allowed.includes(cfg.labels[value]), `اسم العرض العربي يستخدم كقيمة في ${field}.${value}`);
  }
  for (const [alias, target] of Object.entries(cfg.aliases)) {
    requireCond(cfg.allowed.includes(target), `alias ${field}.${alias} يشير إلى قيمة غير مسموحة: ${target}`);
    requireCond(!cfg.allowed.includes(alias), `alias ${field}.${alias} يكرر قيمة مسموحة`);
  }
}

// --- فحص استخدام العقد في النماذج ---
const mobileConstraints = readFileSync(join(root, 'apps/admin-app/lib/listingConstraints.js'), 'utf8');
const webConstraints = readFileSync(join(root, 'src/lib/listingConstraints.ts'), 'utf8');
requireCond(mobileConstraints.includes("from './listings-constraints.json'"), 'وحدة قيود تطبيق الأدمن لا تقرأ listings-constraints.json');
requireCond(webConstraints.includes("from '../../config/listings-constraints.json'"), 'وحدة قيود الويب لا تقرأ config/listings-constraints.json');

const promotions = readFileSync(join(root, 'apps/admin-app/screens/PromotionsScreen.js'), 'utf8');
const listingsApp = readFileSync(join(root, 'apps/admin-app/screens/ListingsScreen.js'), 'utf8');
const webControl = readFileSync(join(root, 'src/components/admin/AdminListingsControl.tsx'), 'utf8');
const adminModules = readFileSync(join(root, 'src/lib/adminModules.ts'), 'utf8');
const backendShim = readFileSync(join(root, 'src/lib/backendShim.ts'), 'utf8');

requireCond(promotions.includes("from '../lib/listingConstraints'"), 'PromotionsScreen لا يستورد عقد القيود');
for (const needle of ['CATEGORY_OPTIONS', 'STATUS_OPTIONS', 'CURRENCY_OPTIONS', 'normalizeCategory(', 'normalizeStatus(', 'normalizeCurrency(', 'validateListingEnums(', 'listingErrorMessage(']) {
  requireCond(promotions.includes(needle), `PromotionsScreen يفتقد: ${needle}`);
}
requireCond(/const CAT_OPTIONS = \[\{ key: 'all'[^\n]*\.\.\.CATEGORY_OPTIONS\.map/.test(promotions), 'PromotionsScreen يجب أن يبني CAT_OPTIONS من CATEGORY_OPTIONS في العقد');
requireCond(/const ST_OPTIONS = \[\{ key: 'all'[^\n]*\.\.\.STATUS_OPTIONS\.map/.test(promotions), 'PromotionsScreen يجب أن يبني ST_OPTIONS من STATUS_OPTIONS في العقد');
requireCond(!/category:\s*form\.category\s*\|\|/.test(promotions), 'PromotionsScreen يرسل form.category بدون تطبيع');
requireCond(!/category:\s*['"](realestate|emarket|market|software)['"]/.test(promotions), 'PromotionsScreen يرسل رمز قسم قديم/غير مسموح');
requireCond(!/\{ key: 'realestate'|\{ key: 'emarket'|\{ key: 'market'/.test(promotions), 'PromotionsScreen يحتوي خيارات أقسام برموز قديمة');

requireCond(webControl.includes('@/lib/listingConstraints'), 'AdminListingsControl لا يستورد عقد القيود');
for (const needle of ['CATEGORY_OPTIONS', 'STATUS_OPTIONS', 'CURRENCY_OPTIONS', 'normalizeCategory(', 'normalizeCurrency(']) {
  requireCond(webControl.includes(needle), `AdminListingsControl يفتقد: ${needle}`);
}
requireCond(!/category:\s*form\.category\s*\|\|/.test(webControl), 'AdminListingsControl يرسل form.category بدون تطبيع');
requireCond(!/category:\s*['"](realestate|emarket|market|software)['"]/.test(webControl), 'AdminListingsControl يرسل رمز قسم قديم/غير مسموح');

requireCond(adminModules.includes("from './listingConstraints'"), 'adminModules لا يستورد عقد القيود');
requireCond(adminModules.includes('listingErrorMessage('), 'adminModules لا يترجم أخطاء القيود');
requireCond(!/patch\[k\]\s*=\s*k === 'category' \? normalizeListingCategory/.test(adminModules), 'updateListingFull ما زال يستخدم التطبيع القديم للقسم');

requireCond(backendShim.includes("from './listingConstraints'"), 'backendShim لا يستورد عقد القيود');
requireCond(backendShim.includes('canonicalCategory('), 'backendShim لا يتحقق من القسم قبل الإرسال');
requireCond(listingsApp.includes("from '../lib/listingConstraints'"), 'ListingsScreen لا يستورد عقد القيود');

// كل قيم الخيارات في النموذج يجب أن تكون من allowed (فحص ثابت للنصوص الحرفية المرسلة).
const forbiddenLegacy = /['"](?:realestate|emarket|market)['"]/;
for (const [name, src] of [['PromotionsScreen.js', promotions], ['AdminListingsControl.tsx', webControl]]) {
  const sends = [...src.matchAll(/category:\s*([^,\n]+)/g)].map((m) => m[1]).filter((v) => !v.includes('normalizeCategory') && !v.includes('form.category') && !v.includes('normalizeListingCategory'));
  for (const expr of sends) {
    requireCond(!forbiddenLegacy.test(expr), `${name}: إرسال قسم بقيمة غير مطبّعة: ${expr.trim()}`);
  }
}

if (failures.length) {
  console.error('✘ فحص قيود listings فشل:');
  for (const msg of failures) console.error(`  - ${msg}`);
  process.exit(1);
}
console.log(`✔ listings constraints: category [${categoryAllowed.join(', ')}] · status ${statusAllowed.length} قيمة · currency [${config.currency.allowed.join(', ')}] (بلا قيد DB) · النماذج تستخدم رموز الجدول فقط`);
