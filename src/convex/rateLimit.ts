import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { sha256Hex } from "./auth";

/**
 * 🚦 حد معدل بسيط بنافذة ثابتة — يُستدعى داخل المعاملات العامة فقط.
 * لا يخزّن الهاتف نفسه، بل تجزئته مع اسم الإجراء.
 */
export async function enforceRateLimit(
  ctx: MutationCtx,
  action: string,
  identifier: string,
  limit: number,
  windowMs: number
): Promise<void> {
  const trimmed = identifier.replace(/\D/g, "");
  if (trimmed.length < 7) return; // الأرقام غير الصالحة تُرفض قبل هذا الحاجز.
  const key = `${action}:${await sha256Hex(trimmed)}`;
  const now = Date.now();

  const row = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .first();

  if (!row) {
    await ctx.db.insert("rateLimits", { key, count: 1, windowStart: now, updatedAt: now });
    return;
  }

  if (now - row.windowStart >= windowMs) {
    await ctx.db.patch(row._id, { count: 1, windowStart: now, updatedAt: now });
    return;
  }

  if (row.count >= limit) {
    throw new ConvexError("عدد المحاولات كبير — انتظر قليلاً ثم أعد المحاولة");
  }

  await ctx.db.patch(row._id, { count: row.count + 1, updatedAt: now });
}
