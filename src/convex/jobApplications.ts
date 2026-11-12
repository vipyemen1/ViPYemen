/**
 * 💼 طلبات التوظيف الموثّقة — من المتقدم إلى صاحب العمل.
 *
 * - `submit` عامة: تحفظ هوية المتقدم وبيانات جهة النشر كلقطة، وتمنع التكرار
 *   والحمولة الزائدة عبر `rateLimits`، ولا تعيد أي بيانات داخلية.
 * - `list` / `stats` / `setStatus` خلف `requireAdmin` فقط.
 * - لا يوجد أي استعلام عام يعيد بيانات المتقدمين.
 */
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./auth";
import { enforceRateLimit } from "./rateLimit";

const DUPLICATE_WINDOW_MS = 7 * 24 * 3600_000;

function cleanText(value: string | undefined, max: number): string | undefined {
  const s = (value ?? "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : undefined;
}

function normalizePhone(value: string): string {
  const digits = value.replace(/[^\d+]/g, "");
  return digits.startsWith("+") ? `00${digits.slice(1)}` : digits;
}

function validHttpUrl(value: string | undefined): string | undefined {
  const s = value?.trim();
  if (!s) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : undefined;
  } catch {
    return undefined;
  }
}

export const submit = mutation({
  args: {
    jobId: v.id("submissions"),
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    city: v.optional(v.string()),
    profession: v.optional(v.string()),
    experience: v.optional(v.string()),
    coverNote: v.optional(v.string()),
    cvUrl: v.optional(v.string()),
    channel: v.optional(v.string()),
    consent: v.boolean(),
  },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.category !== "jobs" || job.status !== "published") {
      throw new ConvexError("الوظيفة غير متاحة أو لم تعد منشورة");
    }
    // 🛡️ لا استقبال تقديمات على إعلان بلا جهة نشر معروفة.
    if (!job.fullName?.trim() || !job.phone?.trim()) {
      throw new ConvexError("جهة النشر غير موثّقة — لا يمكن استقبال التقديم");
    }
    if (!job.phoneVerified) {
      throw new ConvexError("رقم جهة النشر لم يُوثَّق بعد — لا يُستقبل التقديم على إعلان غير موثّق");
    }
    if (!args.consent) {
      throw new ConvexError("يلزم الموافقة على مشاركة بياناتك مع جهة النشر");
    }

    const name = cleanText(args.name, 80);
    const phone = normalizePhone(args.phone);
    if (!name || name.length < 2) throw new ConvexError("الاسم قصير جداً");
    if (phone.replace(/\D/g, "").length < 7) throw new ConvexError("رقم التواصل غير صالح");

    const email = cleanText(args.email, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new ConvexError("البريد الإلكتروني غير صالح");
    }

    await enforceRateLimit(ctx, "job_application", phone, 6, 3600_000);

    const existing = await ctx.db
      .query("jobApplications")
      .withIndex("by_job", (q) => q.eq("jobId", args.jobId))
      .order("desc")
      .take(50);
    const now = Date.now();
    const duplicate = existing.find(
      (r) => r.applicantPhone === phone && now - r.createdAt < DUPLICATE_WINDOW_MS
    );
    if (duplicate) {
      return { ok: true as const, id: duplicate._id, duplicate: true as const };
    }

    const id = await ctx.db.insert("jobApplications", {
      jobId: args.jobId,
      jobTitle: job.title.slice(0, 140),
      employerName: job.fullName.slice(0, 100),
      employerPhone: job.phone,
      employerEmail: job.email,
      applicantName: name,
      applicantPhone: phone,
      applicantEmail: email,
      city: cleanText(args.city, 80),
      profession: cleanText(args.profession, 80),
      experience: cleanText(args.experience, 80),
      coverNote: cleanText(args.coverNote, 1200),
      cvUrl: validHttpUrl(args.cvUrl),
      channel: cleanText(args.channel, 20),
      consent: true,
      status: "new",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("notifications", {
      title: `💼 تقديم جديد: ${job.title.slice(0, 70)}`,
      message:
        `المتقدم: ${name}\n` +
        `الهاتف: ${phone}\n` +
        (email ? `البريد: ${email}\n` : "") +
        (args.city ? `المدينة: ${args.city}\n` : "") +
        (args.experience ? `الخبرة: ${args.experience}\n` : "") +
        `جهة النشر: ${job.fullName} — ${job.phone}\n` +
        `افتح قسم الوظائف في اللوحة للربط والمتابعة.`,
      category: "job_application",
      createdAt: now,
    });

    return { ok: true as const, id, duplicate: false as const };
  },
});

export const list = query({
  args: {
    token: v.string(),
    status: v.optional(v.string()),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const rows = await ctx.db
      .query("jobApplications")
      .withIndex("by_created")
      .order("desc")
      .take(400);
    const q = args.search?.trim().toLowerCase();
    return rows.filter((r) => {
      if (args.status && r.status !== args.status) return false;
      if (!q) return true;
      return [r.applicantName, r.applicantPhone, r.jobTitle, r.employerName]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  },
});

export const stats = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const rows = await ctx.db.query("jobApplications").withIndex("by_created").order("desc").take(1000);
    const by = (status: string) => rows.filter((r) => r.status === status).length;
    return {
      total: rows.length,
      today: rows.filter((r) => Date.now() - r.createdAt < 86400_000).length,
      new: by("new"),
      shortlisted: by("shortlisted"),
      hired: by("hired"),
      linked: by("linked"),
    };
  },
});

export const setStatus = mutation({
  args: {
    token: v.string(),
    id: v.id("jobApplications"),
    status: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.token);
    const allowed = ["new", "reviewed", "shortlisted", "rejected", "hired", "linked"];
    if (!allowed.includes(args.status)) throw new ConvexError("حالة غير صالحة");
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("طلب التقديم غير موجود");
    const now = Date.now();
    const history = [
      ...(row.history ?? []),
      {
        at: now,
        by: admin.name,
        from: row.status,
        to: args.status,
        note: cleanText(args.note, 400),
      },
    ].slice(-30);
    await ctx.db.patch(row._id, { status: args.status, updatedAt: now, history });
    return { ok: true as const };
  },
});
