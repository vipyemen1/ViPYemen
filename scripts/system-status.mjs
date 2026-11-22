/**
 * حالة النظام المزدوج: أي نسخة تخدم البيانات الآن؟
 *
 *   npm run system:status
 *
 * يطبع أهداف PocketBase المهيّأة، نتيجة فحص كل منها، حالة Supabase، وعمق
 * طابور Upstash. لا يطبع أي مفتاح.
 */

import { probeTargets, pocketBaseTargets, supabaseConfig } from "../lib/db-client.js";
import { depth, upstashConfig, writesAllowed } from "../lib/upstash-queue.js";

const targets = pocketBaseTargets();
const probes = await probeTargets();
const queue = await depth();

const active = (() => {
  if (probes.pocketbase.local === "ok") return "PocketBase محلي (الأساسي)";
  if (probes.pocketbase.render === "ok") return "PocketBase على Render (النسخة السحابية)";
  if (probes.supabase === "ok") return "Supabase (الاحتياطي)";
  return "لا يوجد هدف متاح";
})();

const report = {
  at: new Date().toISOString(),
  active_layer: active,
  pocketbase_targets: targets.map((target) => target.name),
  pocketbase_health: probes.pocketbase,
  supabase_configured: Boolean(supabaseConfig()),
  supabase_health: probes.supabase,
  upstash_configured: Boolean(upstashConfig()),
  upstash_writable: writesAllowed(),
  queue,
};

if (targets.length === 0) {
  report.hint =
    "لم يُضبط أي هدف PocketBase. على الكمبيوتر يُفترض http://127.0.0.1:8090 تلقائياً؛ للسحابة أضف POCKETBASE_RENDER_URL.";
}

console.log(JSON.stringify(report, null, 2));
process.exitCode = active === "لا يوجد هدف متاح" ? 1 : 0;
