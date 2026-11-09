#!/usr/bin/env node
/**
 * 🛡️ درع CI لهوية بوت تيليجرام (فوري — عند كل دفع)
 *
 * المشكلة التي يحلها: وصف البوت (الاسم/الوصف) تغيّر مراراً إلى محتوى مخلّ
 * وروابط إحالة إباحية من طرف يملك توكن البوت — يظهر فوراً لمن يفتح البوت.
 *
 * ما يفعله: يقرأ النص الحي من Bot API، فإن وجد علامة تخريب (محتوى إباحي أو
 * روابط تقصير) يستبدله فوراً بالنص المعتمد في config/bot-profile.approved.json.
 * التعديلات الشرعية من لوحة التحكم لا تُمس (التنقية عند التخريب فقط، والمقارنة
 * الدقيقة مع النص المعتمد يتكفّل بها دور Convex كل 3 ساعات).
 *
 * 🔒 أمان: التوكن يُقرأ من بيئة الخطوة ولا يُطبع أبداً، ولا تُطبع نصوص
 * المحتوى المنحرف — تُطبع فقط أسماء الحالات والأطوال.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
if (!token) {
  console.log("::notice::TELEGRAM_BOT_TOKEN غير مضبوط — تُتخطى حماية وصف البوت.");
  process.exit(0);
}

const approved = JSON.parse(
  readFileSync(resolve(__dirname, "..", "config", "bot-profile.approved.json"), "utf8"),
);

// أنماط التخريب — نفس القائمة في src/convex/channelKeys.ts (SAFE/ TAMPER_PATTERNS).
const TAMPER_PATTERNS = [
  /\b(porn|porno|xxx|nsfw|adult[_ -]?content|camgirl|onlyfans|escort|undress)\b/i,
  /(إباح|اباح|سكس|عاري|عارية)/,
  /\b(bit\.ly|tinyurl|t\.co\/|goo\.gl|cutt\.ly|rb\.gy|is\.gd|shorturl)\b/i,
];

const call = async (method, payload) => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {}),
  });
  return await res.json().catch(() => ({}));
};

const tamperHit = (text) => TAMPER_PATTERNS.some((re) => re.test(String(text ?? "")));

/**
 * تنظيف أي نص قادم من خارج السكربت قبل طباعته في السجل: إزالة محارف
 * التحكم والأسطر الجديدة يمنع حقن سطر سجل مزيّف (log injection) في تقرير CI.
 */
const safeLog = (value) =>
  String(value ?? "")
    .replaceAll(/[\u0000-\u001f\u007f]/g, " ")
    .slice(0, 200);

const me = await call("getMe");
if (!me.ok) {
  console.log(`::error::تعذّر الاتصال ببوت تيليجرام (getMe) — ${safeLog(me.description ?? "HTTP")}`);
  process.exit(1);
}
const desc = await call("getMyDescription");
const short = await call("getMyShortDescription");
const liveDescription = desc.ok ? String(desc.result?.description ?? "") : "";
const liveShort = short.ok ? String(short.result?.short_description ?? "") : "";
const liveName = String(me.result?.first_name ?? "");

const dirty = [];
if (tamperHit(liveName)) dirty.push("name");
if (tamperHit(liveDescription)) dirty.push("description");
if (tamperHit(liveShort)) dirty.push("shortDescription");

if (dirty.length === 0) {
  const matchesApproved =
    liveName === approved.name &&
    liveDescription === approved.description &&
    liveShort === approved.shortDescription;
  console.log(
    `✔ وصف البوت نظيف (اسم=${liveName.length} حرف، وصف=${liveDescription.length} حرف، ` +
      `يطابق النص المعتمد=${matchesApproved ? "نعم" : "لا — نص مختلف غير منحرف فيُحترم"}) — لا تغيير.`,
  );
  process.exit(0);
}

// تنقية فورية: إعادة النص المعتمد في الحقول المنحرفة فقط.
const results = [];
const apply = async (method, field, payload) => {
  const r = await call(method, payload);
  results.push(`${field}:${r.ok ? "restored" : "FAILED"}`);
  return r.ok;
};
if (dirty.includes("name")) await apply("setMyName", "name", { name: approved.name });
if (dirty.includes("description"))
  await apply("setMyDescription", "description", { description: approved.description });
if (dirty.includes("shortDescription"))
  await apply("setMyShortDescription", "shortDescription", {
    short_description: approved.shortDescription,
  });

const allOk = results.every((r) => r.endsWith("restored"));
console.log(
  `🛡️ تنقية هوية البوت: عُثر على علامة تخريب في [${dirty.join(", ")}] ` +
    `(الأطوال قبل التنقية: اسم=${liveName.length}، وصف=${liveDescription.length}، قصير=${liveShort.length}) ` +
    `— النتائج: ${results.join(", ")}`,
);
if (!allOk) {
  console.log("::error::تعذّرت إعادة كتابة بعض الحقول — تحقق من صلاحية TELEGRAM_BOT_TOKEN في @BotFather.");
  process.exit(1);
}
console.log("✅ هوية البوت تُطابق النص المعتمد الآن.");
