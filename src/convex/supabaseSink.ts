"use node";

/**
 * 🏭 مرساة المزامنة — Convex → Supabase (النسخة الآمنة)
 * -----------------------------------------------------
 * ينسخ **السجلات التجميعية فقط** (append-only) إلى مستودع Supabase، ويترك
 * كل البيانات الحيّة والكتابات كما هي تماماً داخل Convex — مصدر الحقيقة.
 *
 * ضمانات الأمان وال_availability:
 *   • بلا مفتاح Supabase ⇒ لا يفعل شيئاً ويحفظ حالة «غير مضبوط» (لا خطأ،
 *     لا إعادة محاولة عشوائية، لا تأثير على التطبيق).
 *   • أي فشل يُلتقط ويُسجَّل في الحالة — لا يُرمى خطأ أبداً إلى cron.
 *   • upsert بالمفتاح (source, convex_id) ⇒ إعادة تشغيل لا تُكرّر ولا تضيع.
 *   • القيم الحسّاسة (token/password/secret/hash…) تُحجب قبل الإرسال، والنصوص
 *     تُقصّ عند 4000 حرف — لا يُنقل أي سرّ ولا يتضخّم المستودع.
 *
 * المفاتيح المطلوبة (تُزامَن تلقائياً من أسرار المستودع عبر convex-env-sync):
 *   SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY
 */

import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { MIRROR_SOURCES, PAGE_LIMIT } from "./sinkSource";

type Cfg = { url: string; key: string };

/**
 * 🔧 المعايرة التلقائية: إن ضُبط المفتاح ولم يُضبط الرابط، يُستخرج معرّف
 * المشروع من مطالبة `ref` داخل مفتاح الخدمة (JWT) ويُبنى الرابط منه.
 * لا يُطبع المفتاح ولا الرابط المستخرج — يُستخدم داخلياً فقط، والمرجع نفسه
 * ليس سرّاً (يظهر في عنوان المشروع العادي). يرجع null للأمصار الحديثة
 * غير المبنيّة على JWT ( sb_secret_* ) — عندها يلزم ضبط SUPABASE_URL يدوياً.
 */
function deriveUrlFromKey(key: string): string | null {
  const parts = key.split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as {
      ref?: unknown;
    };
    const ref = typeof payload.ref === "string" ? payload.ref.trim() : "";
    if (!/^[a-z0-9]{10,40}$/.test(ref)) return null;
    return `https://${ref}.supabase.co`;
  } catch {
    return null;
  }
}

/** قراءة الإعداد — تقبل الأسماء البديلة الشائعة ولا تطبع القيمة أبداً. */
function config(): { cfg: Cfg | null; reason?: string } {
  let url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE ||
    ""
  ).trim();

  // معايرة تلقائية: رابط غير مضبوط + مفتاح قديم الصيغة (JWT) ⇒ استنتاج الرابط.
  if (!url && key) url = deriveUrlFromKey(key) ?? "";

  if (!url && !key) {
    return {
      cfg: null,
      reason: "غير مضبوط: SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY (يُزامَنان من أسرار المستودع تلقائياً)",
    };
  }
  if (!url) {
    return {
      cfg: null,
      reason:
        "غير مضبوط: SUPABASE_URL (لا يمكن استنتاجه من هذا المفتاح — أضِف الرابط https://<project-ref>.supabase.co في أسرار المستودع)",
    };
  }
  if (!key) return { cfg: null, reason: "غير مضبوط: SUPABASE_SERVICE_ROLE_KEY" };
  if (!/^https:\/\//.test(url)) return { cfg: null, reason: "SUPABASE_URL ليس رابط https" };
  return { cfg: { url, key } };
}

/** استدعاء REST موحّد — بدون أي طباعة للقيمة أو للترويسة. */
async function rest(cfg: Cfg, path: string, init: RequestInit): Promise<Response> {
  return fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

const SENSITIVE_KEY = /(token|password|secret|apikey|api_key|authorization|credential|salt|hash)/i;
const MAX_STRING = 4000;
const MAX_DEPTH = 6;
const MAX_ARRAY = 200;

/** تطهير المستند قبل إرساله: حجب المفاتيح الحسّاسة + قصّ النصوص الطويلة. */
function sanitize(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") {
    return value.length > MAX_STRING
      ? `${value.slice(0, MAX_STRING)}…[اقتطع]`
      : value;
  }
  if (typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[بيانات عميقة جداً]";
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY).map((v) => sanitize(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY.test(k) ? "[محجوب]" : sanitize(v, depth + 1);
  }
  return out;
}

/**
 * 🩺 فحص الاتصال — استدعاء عام خفيف يُظهر: هل الإعداد موجود؟ هل المشروع
 * يردّ؟ لا يعيد أي سرّ ولا رابط. تُستخدم لل«معايرة التلقائية» وللتحقق بعد
 * كل نشر (عبر ‎POST /api/action‎).
 */
export const testConnection = action({
  args: {},
  handler: async (ctx: ActionCtx) => {
    const started = Date.now();
    const { cfg, reason } = config();
    if (!cfg) {
      return { configured: false, ok: false, latencyMs: 0, error: reason ?? "غير مضبوط" };
    }
    try {
      const res = await rest(cfg, "mirror_cursor?select=source,cursor&limit=50", {
        method: "GET",
      });
      const body = await res.text();
      if (!res.ok) {
        return {
          configured: true,
          ok: false,
          latencyMs: Date.now() - started,
          error: `HTTP ${res.status}: ${body.slice(0, 200)}`,
        };
      }
      const rows = JSON.parse(body || "[]") as unknown[];

      // عدّ الصفوف في المستودع — الدليل البصري على أن المزامنة تكتب فعلياً.
      let warehouseRows: number | null = null;
      try {
        const cnt = await rest(cfg, "event_warehouse?select=id&limit=1", {
          method: "GET",
          headers: { Prefer: "count=exact" },
        });
        await cnt.text();
        const range = cnt.headers.get("content-range") ?? "";
        const total = range.split("/")[1] ?? "";
        const n = Number(total);
        warehouseRows = Number.isFinite(n) ? n : null;
      } catch {
        warehouseRows = null;
      }

      // آخر دورة مُزامَنة (من حالة الأكشن) — نص الخطأ يُنقّى من الروابط قبل العرض.
      let lastRunAt: number | null = null;
      let mirrored = 0;
      let lastError: string | null = null;
      try {
        const st = (await ctx.runQuery(internal.sinkSource.readMirrorStatus, {})) as {
          lastRunAt?: number;
          mirrored?: number;
          error?: string | null;
        } | null;
        lastRunAt = st?.lastRunAt ?? null;
        mirrored = st?.mirrored ?? 0;
        lastError = st?.error
          ? String(st.error).replace(/https?:\/\/\S+/g, "[رابط]").slice(0, 300)
          : null;
      } catch {
        /* الحالة اختيارية */
      }

      return {
        configured: true,
        ok: true,
        latencyMs: Date.now() - started,
        cursors: rows.length,
        warehouseRows,
        mirrored,
        lastRunAt,
        lastError,
        sources: [...MIRROR_SOURCES],
      };
    } catch (e) {
      return {
        configured: true,
        ok: false,
        latencyMs: Date.now() - started,
        error: String((e as Error)?.message ?? e).slice(0, 300),
      };
    }
  },
});

/** قراءة نقطة التقدّم للمصدر (0 إن لم يوجد). */
async function readCursor(cfg: Cfg, source: string): Promise<number> {
  try {
    const res = await rest(
      cfg,
      `mirror_cursor?source=eq.${encodeURIComponent(source)}&select=cursor&limit=1`,
      { method: "GET" }
    );
    if (!res.ok) return 0;
    const rows = (await res.json()) as { cursor: number }[];
    const cursor = Number(rows?.[0]?.cursor ?? 0);
    return Number.isFinite(cursor) ? cursor : 0;
  } catch {
    return 0;
  }
}

/** كتابة نقطة التقدّم بعد نجاح الدفعة. */
async function writeCursor(cfg: Cfg, source: string, cursor: number): Promise<void> {
  const res = await rest(cfg, "mirror_cursor?on_conflict=source", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ source, cursor, updated_at: new Date().toISOString() }]),
  });
  if (!res.ok) throw new Error(`cursor write HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
}

/** إدراج دفعة (idempotent بفضل المفتاح الفريد source+convex_id). */
async function upsertBatch(cfg: Cfg, rows: unknown[]): Promise<void> {
  const res = await rest(cfg, "event_warehouse?on_conflict=source,convex_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    throw new Error(`batch HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

/**
 * 🔄 المُصرِّف — يُشغَّل بجدولة (cron كل 30 دقيقة) أو يدوياً.
 * يقرأ من Convex صفحةً بعد صفحة لكل مصدر، يرفعها إلى Supabase، ثم يحرّك
 * نقطة التقدّم. كل خطأ يُمتصّ ويُحفظ في الحالة — لا يرمي استثناء أبداً.
 */
export const drain = internalAction({
  args: {},
  handler: async (ctx: ActionCtx) => {
    const startedAt = Date.now();
    const { cfg, reason } = config();

    if (!cfg) {
      await ctx.runMutation(internal.sinkSource.saveStatus, {
        status: {
          configured: false,
          ok: false,
          lastRunAt: startedAt,
          mirrored: 0,
          reason,
          error: null,
        },
      });
      return { configured: false, mirrored: 0 };
    }

    let totalMirrored = 0;
    const perSource: Record<string, number> = {};
    let firstError: string | null = null;

    for (const source of MIRROR_SOURCES) {
      try {
        let cursor = await readCursor(cfg, source);
        let mirroredHere = 0;

        for (let page = 0; page < 25; page++) {
          const rows: { id: string; createdAt: number; doc: Record<string, unknown> }[] =
            await ctx.runQuery(internal.sinkSource.pageSince, {
              source,
              since: cursor,
              limit: PAGE_LIMIT,
            });
          if (rows.length === 0) break;

          await upsertBatch(
            cfg,
            rows.map((r) => ({
              source,
              convex_id: r.id,
              created_at: r.createdAt,
              payload: sanitize(r.doc),
            }))
          );

          cursor = rows[rows.length - 1].createdAt;
          mirroredHere += rows.length;
          totalMirrored += rows.length;
          if (rows.length < PAGE_LIMIT) break;
        }

        if (mirroredHere > 0) await writeCursor(cfg, source, cursor);
        perSource[source] = mirroredHere;
      } catch (e) {
        firstError ??= `${source}: ${String((e as Error)?.message ?? e).slice(0, 200)}`;
        perSource[source] = perSource[source] ?? 0;
      }
    }

    const status = {
      configured: true,
      ok: firstError === null,
      lastRunAt: startedAt,
      mirrored: totalMirrored,
      perSource,
      error: firstError,
    };
    try {
      await ctx.runMutation(internal.sinkSource.saveStatus, { status });
    } catch {
      /* فشل حفظ الحالة لا يُبطل نجاح النسخ */
    }

    return { configured: true, mirrored: totalMirrored, perSource, error: firstError };
  },
});
