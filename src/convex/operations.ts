/**
 * 🧾 العمليات — السجل الإداري الكامل لكل بيع/توظيف/صفقة في ViP Yemen.
 *
 * الواجهات العامة تعرض الرقم الإجمالي فقط، وكل التفاصيل تُدار من لوحة
 * التحكم هنا. كل عملية تُولّد تلقائياً:
 *   • قيداً محاسبياً في جدول finance (إيراد مرتبط بالعملية).
 *   • رقم فاتورة تسلسلياً ورقم إيصال مستقل.
 *   • سجلاً قابلاً للتعديل والأرشفة والحذف والتصدير.
 */
import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireAdmin } from "./auth";

const STATUSES = ["open", "in_progress", "completed", "cancelled", "archived"] as const;
const CATEGORIES = ["jobs", "real_estate", "emarket", "software", "other"] as const;
const SOURCES = ["platform", "source", "manual"] as const;

function secureDigits(count: number): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % Math.pow(10, count)).padStart(count, "0");
}

function makeReference(now: number): string {
  return `OP-${new Date(now).getFullYear()}-${secureDigits(6)}`;
}

function makeInvoiceNo(now: number): string {
  return `INV-${new Date(now).getFullYear()}-${secureDigits(6)}`;
}

function makeReceiptNo(now: number): string {
  return `RCP-${new Date(now).getFullYear()}-${secureDigits(6)}`;
}

function normalizeCategory(value: string): string {
  return (CATEGORIES as readonly string[]).includes(value) ? value : "other";
}

function validateInput(args: {
  title: string;
  clientName: string;
  amount: number;
  commission: number;
  status: string;
  source: string;
}): void {
  if (args.title.trim().length < 2) throw new ConvexError("عنوان العملية مطلوب");
  if (args.clientName.trim().length < 2) throw new ConvexError("اسم العميل مطلوب");
  if (!(args.amount > 0)) throw new ConvexError("مبلغ العملية يجب أن يكون أكبر من صفر");
  if (args.commission < 0) throw new ConvexError("العمولة لا يمكن أن تكون سالبة");
  if (!(STATUSES as readonly string[]).includes(args.status)) {
    throw new ConvexError("حالة العملية غير صالحة");
  }
  if (!(SOURCES as readonly string[]).includes(args.source)) {
    throw new ConvexError("مصدر العملية غير صالح");
  }
}

function financeDescription(row: {
  reference: string;
  title: string;
  clientName: string;
  commission: number;
  currency: string;
}): string {
  return `عملية ${row.reference} — ${row.title} (${row.clientName}) · عمولة ${row.commission.toLocaleString("en-US")} ${row.currency}`;
}

export const list = query({
  args: {
    token: v.string(),
    category: v.optional(v.string()),
    status: v.optional(v.string()),
    source: v.optional(v.string()),
    search: v.optional(v.string()),
    includeArchived: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const rows = await ctx.db
      .query("operations")
      .withIndex("by_created")
      .order("desc")
      .take(1000);
    const q = args.search?.trim().toLowerCase() ?? "";
    return rows.filter((row) => {
      if (!args.includeArchived && row.archivedAt) return false;
      if (args.category && args.category !== "all" && row.category !== args.category) return false;
      if (args.source && args.source !== "all" && row.source !== args.source) return false;
      if (args.status && args.status !== "all") {
        if (args.status === "archived") {
          if (!row.archivedAt) return false;
        } else if (row.status !== args.status || row.archivedAt) {
          return false;
        }
      }
      if (!q) return true;
      return (
        row.reference.toLowerCase().includes(q) ||
        row.invoiceNo.toLowerCase().includes(q) ||
        row.receiptNo.toLowerCase().includes(q) ||
        row.title.toLowerCase().includes(q) ||
        row.clientName.toLowerCase().includes(q) ||
        (row.phone ?? "").toLowerCase().includes(q) ||
        (row.notes ?? "").toLowerCase().includes(q)
      );
    });
  },
});

export const stats = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const rows = await ctx.db.query("operations").withIndex("by_created").take(1000);
    const live = rows.filter((row) => !row.archivedAt);
    const total = live.reduce((sum, row) => sum + row.amount, 0);
    const commission = live.reduce((sum, row) => sum + row.commission, 0);
    return {
      count: rows.length,
      archived: rows.filter((row) => row.archivedAt).length,
      open: live.filter((row) => row.status === "open").length,
      inProgress: live.filter((row) => row.status === "in_progress").length,
      completed: live.filter((row) => row.status === "completed").length,
      cancelled: live.filter((row) => row.status === "cancelled").length,
      total,
      commission,
      currency: live[0]?.currency ?? "YER",
    };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    title: v.string(),
    category: v.string(),
    source: v.string(),
    clientName: v.string(),
    phone: v.optional(v.string()),
    amount: v.number(),
    commission: v.number(),
    currency: v.optional(v.string()),
    status: v.string(),
    paymentMethod: v.optional(v.string()),
    notes: v.optional(v.string()),
    submissionId: v.optional(v.string()),
    operationDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    validateInput(args);
    const now = Date.now();
    const operationDate = args.operationDate ?? now;
    const currency = (args.currency || "YER").trim().toUpperCase();
    const reference = makeReference(now);
    const invoiceNo = makeInvoiceNo(now);
    const receiptNo = makeReceiptNo(now);
    const operationId = await ctx.db.insert("operations", {
      reference,
      title: args.title.trim(),
      category: normalizeCategory(args.category),
      source: args.source,
      clientName: args.clientName.trim(),
      phone: args.phone?.trim() || undefined,
      amount: args.amount,
      commission: args.commission,
      currency,
      status: args.status,
      paymentMethod: args.paymentMethod?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
      submissionId: args.submissionId?.trim() || undefined,
      operationDate,
      completedAt: args.status === "completed" ? now : undefined,
      invoiceNo,
      receiptNo,
      createdBy: user.name || "الإدارة",
      createdAt: now,
      updatedAt: now,
    });
    const financeEntryId = await ctx.db.insert("finance", {
      type: "income",
      amount: args.amount,
      description: financeDescription({
        reference,
        title: args.title.trim(),
        clientName: args.clientName.trim(),
        commission: args.commission,
        currency,
      }),
      category: normalizeCategory(args.category),
      operationId,
      reference,
      createdAt: now,
    });
    await ctx.db.patch(operationId, { financeEntryId });
    await ctx.db.insert("notifications", {
      title: "عملية جديدة مرتبطة بالحسابات",
      message: `${reference} — ${args.title.trim()} · ${args.amount.toLocaleString("en-US")} ${currency} · فاتورة ${invoiceNo}`,
      category: "operations",
      createdAt: now,
    });
    return { id: operationId, reference, invoiceNo, receiptNo, financeEntryId };
  },
});

export const update = mutation({
  args: {
    token: v.string(),
    id: v.id("operations"),
    title: v.optional(v.string()),
    category: v.optional(v.string()),
    source: v.optional(v.string()),
    clientName: v.optional(v.string()),
    phone: v.optional(v.string()),
    amount: v.optional(v.number()),
    commission: v.optional(v.number()),
    currency: v.optional(v.string()),
    status: v.optional(v.string()),
    paymentMethod: v.optional(v.string()),
    notes: v.optional(v.string()),
    operationDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("العملية غير موجودة");
    const next = {
      title: args.title?.trim() ?? row.title,
      category: args.category ? normalizeCategory(args.category) : row.category,
      source: args.source ?? row.source,
      clientName: args.clientName?.trim() ?? row.clientName,
      amount: args.amount ?? row.amount,
      commission: args.commission ?? row.commission,
      currency: (args.currency ?? row.currency).trim().toUpperCase(),
      status: args.status ?? row.status,
    };
    validateInput(next);
    const now = Date.now();
    await ctx.db.patch(args.id, {
      ...next,
      phone: args.phone !== undefined ? args.phone.trim() || undefined : row.phone,
      paymentMethod:
        args.paymentMethod !== undefined ? args.paymentMethod.trim() || undefined : row.paymentMethod,
      notes: args.notes !== undefined ? args.notes.trim() || undefined : row.notes,
      operationDate: args.operationDate ?? row.operationDate,
      completedAt:
        next.status === "completed" ? row.completedAt ?? now : undefined,
      updatedAt: now,
    });
    if (row.financeEntryId) {
      const entry = await ctx.db.get(row.financeEntryId);
      if (entry) {
        await ctx.db.patch(row.financeEntryId, {
          amount: next.amount,
          description: financeDescription({ ...next, reference: row.reference }),
          category: next.category,
        });
      }
    }
    return { ok: true };
  },
});

export const setStatus = mutation({
  args: {
    token: v.string(),
    id: v.id("operations"),
    status: v.string(),
  },
  handler: async (ctx, { token, id, status }) => {
    await requireAdmin(ctx, token);
    if (!(STATUSES as readonly string[]).includes(status)) {
      throw new ConvexError("حالة العملية غير صالحة");
    }
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("العملية غير موجودة");
    await ctx.db.patch(id, {
      status,
      completedAt: status === "completed" ? row.completedAt ?? Date.now() : undefined,
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

export const setArchived = mutation({
  args: { token: v.string(), id: v.id("operations"), archived: v.boolean() },
  handler: async (ctx, { token, id, archived }) => {
    const user = await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("العملية غير موجودة");
    await ctx.db.patch(id, {
      archivedAt: archived ? Date.now() : undefined,
      archivedBy: archived ? user.name || "الإدارة" : undefined,
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

export const remove = mutation({
  args: { token: v.string(), id: v.id("operations") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("العملية غير موجودة");
    // حذف القيد المالي المرتبط فقط إذا كان قد أُنشئ تلقائياً لهذه العملية.
    if (row.financeEntryId) {
      const entry = await ctx.db.get(row.financeEntryId);
      if (entry?.operationId === id) await ctx.db.delete(row.financeEntryId);
    }
    await ctx.db.delete(id);
    return { ok: true };
  },
});
