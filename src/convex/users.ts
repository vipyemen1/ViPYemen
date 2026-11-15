import { action, internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import {
  ADMIN_EMAIL,
  ADMIN_EMAIL_NORMALIZED,
  createSession,
  hashPassword,
  newSalt,
  requireAdmin,
  sha256Hex,
} from "./auth";
import { api, internal } from "./_generated/api";

// ⏱️ لماذا الأكشنز وليس المعاملات؟
// سقف تنفيذ المعاملات/الاستعلامات في Convex **ثانية واحدة** لشيفرة المستخدم
// (docs.convex.dev/production/state/limits) بينما الأكشنز **10 دقائق**
// (docs.convex.dev/functions/actions). تجزئة PBKDF2 بـ 120,000 دورة تتجاوز
// الثانية فتُرفض من الخادم برسالة عامة «Server Error» — وهو ما عطّل دخول لوحة
// التحكم بالكامل (v6.14.4) لأن التجزئة كانت تجري داخل المعاملة نفسها.
// القاعدة: كل ما هو ثقيل (PBKDF2) في أكشن، وكل ما هو سريع (SHA-256 + قاعدة
// البيانات) في معاملات داخلية لا يستدعيها العميل مباشرة أبداً.
// ⚠️ أي دالة داخلية هنا لا تُستدعى من الواجهة — مسارها الوحيد عبر الأكشنز.

export const adminExists = query({
  args: {},
  handler: async (ctx) => {
    const current = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", ADMIN_EMAIL_NORMALIZED))
      .first();
    if (current) return true;
    // حساب إداري قديم (قبل توحيد البريد الرسمي) — لا نعيد التهيئة فوقه.
    const legacy = await ctx.db.query("users").take(200);
    return legacy.some((u) => u.role === "admin");
  },
});

/**
 * 🔐 ترحيل حساب الإدارة القديم إلى البريد الرسمي الثابت دون تغيير كلمة المرور.
 * يُستدعى عند أول دخول بالبريد الجديد؛ لا يُنشئ حساباً جديداً ولا يمسّ كلمة السر.
 */
export const claimAdminEmail = internalMutation({
  args: {},
  handler: async (ctx) => {
    const current = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", ADMIN_EMAIL_NORMALIZED))
      .first();
    if (current) return { migrated: false as const, email: ADMIN_EMAIL };
    const users = await ctx.db.query("users").take(200);
    const legacy = users.find((u) => u.role === "admin" && u.email !== ADMIN_EMAIL_NORMALIZED);
    if (!legacy) return { migrated: false as const, email: ADMIN_EMAIL };
    await ctx.db.patch(legacy._id, { email: ADMIN_EMAIL_NORMALIZED });
    return { migrated: true as const, email: ADMIN_EMAIL };
  },
});

// ── 🌱 تهيئة حساب الإدارة (أول تشغيل) ─────────────────────────────────────────

/** استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار). */
export const seedAdmin = mutation({
  args: {},
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

/** يقرأ كلمة التهيئة من بيئة النشر ويجعل التجزئة في الأكشن ثم يزرع السجل. */
interface SeedMaterial {
  role: "admin" | "editor";
  name: string;
  passwordSalt: string;
  passwordHash: string;
}

/**
 * تسجيل دخولات تيليجرام + واتساب/يوتيوب/فيسبوك كمسؤولين — كل منها
 * يملك بريده الخاص وصلاحياته. مناسب لمنح دخول فريق فيức Syndicationyemen
 * دون مشاركة حساب الإدارة الرئيسي (`ViPYemen1@outlook.com`).
 *
 * كيف تُستعمل:
 *  • الدخول الأول يزال دائماً عبر `seedAdminAction` (كلمة المرور الافتراضية
 *    أو كلمة مرور مُعيَّنة عبر المتغير `ADMIN_INITIAL_PASSWORD` في بيئة النشر).
 *  • بعد الدخول تُنشَأ حسابات فرعية من داخل لوحة التحكم ← «العاملون» (أو أي
 *    بطاقة تدير المستخدمين) — وكل حساب يحصل على بريده + كلمة مرور أولية
 *    يغيرها عند أول دخول، ويُفصَل من صلاحياته في أي وقت.
 *
 * ملاحظة أمنية: لا يُنشَأ أي حساب هنا تلقائياً إلا لحساب الإدارة الأول.
 * القنوات (تيليجرام/واتساب/يوتيوب/فيسبوك) لا تملك حسابات دخول — هي مفاتيح
 * نشر فقط، وتُربط من لوحة التحكم ← مفاتيح القنوات.
 */
export const seedAdminAction = action({
  args: {},
  handler: async (ctx): Promise<{ ok: boolean; reason?: string }> => {
    const initialPassword = process.env.ADMIN_INITIAL_PASSWORD;
    if (!initialPassword) {
      return {
        ok: false,
        reason:
          "لم يُضبَط متغيّر تهيئة كلمة المرور (ADMIN_INITIAL_PASSWORD) في بيئة نشر Convex للإنتاج — أضِف سرّ المستودع باسم ADMIN_INITIAL_PASSWORD (يُزامَن تلقائياً إلى Convex)، أو اضبطه يدوياً من Convex Dashboard ← النشر الإنتاجي ← Environment Variables، ثم أعد فتح لوحة التحكم ليُنشأ حساب الإدارة ويُسمح لك بالدخول."
      };
    }

    // توزيع الأدوار الافتراضية: حساب الإدارة الوحيد الذي يُنشَأ أوتوماتيكياً هنا.
    // الحسابات الإضافية (الموظفون / المراجعون / الناشرون) تُنشَأ يدوياً من اللوحة
    // بعد تسجيل الدخول الأول، وليس من هذا المسار — فلا أي حساب تلقائي سري أو
    // حساب قنوات (تيليجرام/واتساب/يوتيوب/فيسبوك) تتحكَّم به هذه الدالة.
    const salt = newSalt();
    let passwordHash: string;
    try {
      passwordHash = await hashPassword(initialPassword, salt);
    } catch (e: any) {
      return {
        ok: false,
        reason: `تعذّر تجزئة كلمة التهيئة: ${e?.message ?? "خطأ غير معروف"}`,
      };
    }

    const material: SeedMaterial = {
      role: "admin",
      name: "إدارة منصة ViP Yemen",
      passwordSalt: salt,
      passwordHash,
    };

    return await ctx.runMutation(internal.users.seedAdminWithHash, {
      email: ADMIN_EMAIL,
      name: material.name,
      role: material.role,
      passwordSalt: material.passwordSalt,
      passwordHash: material.passwordHash,
    });
  },
});

// ── 👥 إدارة المستخدمين (العاملون) — لوحة التحكم فقط ──────────────────────────

/**
 * استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار).
 */
export const addEditor = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

/** تحقق الجلسة وصلاحية المسؤول من داخل الأكشن — داخلي فقط (للأكشن لا db). */
export const requireAdminInternal = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireAdmin(ctx, token);
    return { id: user._id, role: user.role };
  },
});

/** إنشاء/تحديث حساب تحريري — معاملة داخلية (يؤمّنها الأكشن ويجزّئ كلمة المرور). */
export const addEditorInternal = internalMutation({
  args: { email: v.string(), passwordSalt: v.string(), passwordHash: v.string() },
  handler: async (ctx, { email, passwordSalt, passwordHash }) => {
    const normalized = email.trim().toLowerCase();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalized))
      .first();
    if (existing && existing.email !== ADMIN_EMAIL_NORMALIZED) {
      return {
        ok: false,
        created: false,
        reason: `الحساب ${existing.email} موجود بالفعل — استخدم حسابه الحالي، أو احذفَه ثم أعد الإنشاء.`,
      };
    }

    let created = false;
    if (!existing) {
      await ctx.db.insert("users", {
        email: normalized,
        name: normalized.split("@")[0],
        passwordSalt,
        passwordHash,
        role: "editor",
        mustChangePassword: true,
        createdAt: Date.now(),
      });
      created = true;
    } else if (existing.role !== "editor" && existing.role !== "admin") {
      await ctx.db.patch(existing._id, {
        role: "editor",
        passwordSalt,
        passwordHash,
        mustChangePassword: true,
      });
      created = true;
    } else {
      // حساب موجود لديه صلاحيات كافية — نحدّث كلمة المرور فقط.
      await ctx.db.patch(existing._id, {
        passwordSalt,
        passwordHash,
        mustChangePassword: true,
      });
      created = true;
    }

    return { ok: true, created };
  },
});

export const addEditorAction = action({
  args: {
    token: v.string(),
    email: v.string(),
    password: v.string(),
  },
  handler: async (ctx, { token, email, password }): Promise<{ ok: boolean; created?: boolean; reason?: string }> => {
    // تحقق الجلسة داخل استعلام داخلي (الأكشن لا يملك ctx.db) — يرمي ConvexError عربية واضحة.
    await ctx.runQuery(internal.users.requireAdminInternal, { token });

    if (!email || !password) {
      return { ok: false, reason: "البريد وكلمة المرور مطلوبان" };
    }
    if (password.length < 8) {
      return { ok: false, reason: "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل" };
    }

    const salt = newSalt();
    let hash: string;
    try {
      hash = await hashPassword(password, salt);
    } catch (e: any) {
      return { ok: false, reason: `تعذّر تجزئة كلمة المرور: ${e?.message ?? "خطأ غير معروف"}` };
    }

    const res = await ctx.runMutation(internal.users.addEditorInternal, {
      email,
      passwordSalt: salt,
      passwordHash: hash,
    });
    return { ok: res.ok, created: res.created, reason: res.reason };
  },
});

/** استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار). */
export const listEditors = query({
  args: {},
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

export const listEditorsQuery = query({
  args: {},
  handler: async (ctx) => {
    const admin = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", ADMIN_EMAIL_NORMALIZED))
      .first();
    if (!admin) {
      return [];
    }
    const rows = await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("role"), "editor"))
      .collect();
    return rows.map((u) => ({
      _id: u._id,
      email: u.email,
      name: u.name,
      createdAt: u.createdAt,
    }));
  },
});

/** استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار). */
export const removeEditor = mutation({
  args: { email: v.string() },
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

export const removeEditorAction = action({
  args: {
    token: v.string(),
    email: v.string(),
  },
  handler: async (ctx, { token, email }): Promise<{ ok: boolean; reason?: string }> => {
    await ctx.runQuery(internal.users.requireAdminInternal, { token });

    if (!email) {
      return { ok: false, reason: "البريد مطلوب" };
    }
    const normalized = email.trim().toLowerCase();
    if (normalized === ADMIN_EMAIL_NORMALIZED) {
      return { ok: false, reason: "لا يمكن إزالة حساب الإدارة نفسه — أولد حساب مختلفاً أو انسخه إلى حساب آخر ثم أعد العملية." };
    }
    return await ctx.runMutation(internal.users.removeEditorInternal, { email: normalized });
  },
});

/** حذف حساب تحريري — معاملة داخلية. */
export const removeEditorInternal = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (!existing) {
      return { ok: false as const, reason: `لا يوجد حساب بـ ${email}` };
    }
    if (existing.role !== "editor") {
      return { ok: false as const, reason: `الحساب ${existing.email} ليس حقلاً تحريرياً — لا يمكن حذفه من هنا.` };
    }
    await ctx.db.delete(existing._id);
    return { ok: true as const };
  },
});

/** استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار). */
export const resetEditorPassword = mutation({
  args: { email: v.string(), newPassword: v.string() },
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

export const resetEditorPasswordAction = action({
  args: {
    token: v.string(),
    email: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, { token, email, newPassword }): Promise<{ ok: boolean; reason?: string }> => {
    await ctx.runQuery(internal.users.requireAdminInternal, { token });
    if (newPassword.length < 8) {
      return { ok: false, reason: "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل" };
    }
    const salt = newSalt();
    let hash: string;
    try {
      hash = await hashPassword(newPassword, salt);
    } catch (e: any) {
      return { ok: false, reason: `تعذّر تجزئة كلمة المرور: ${e?.message ?? "خطأ غير معروف"}` };
    }
    return await ctx.runMutation(internal.users.resetEditorPasswordInternal, {
      email,
      passwordSalt: salt,
      passwordHash: hash,
    });
  },
});

/** إعادة تعيين كلمة مرور حقل تحريري — معاملة داخلية. */
export const resetEditorPasswordInternal = internalMutation({
  args: { email: v.string(), passwordSalt: v.string(), passwordHash: v.string() },
  handler: async (ctx, { email, passwordSalt, passwordHash }) => {
    const normalized = email.trim().toLowerCase();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalized))
      .first();
    if (!existing) {
      return { ok: false as const, reason: `لا يوجد حساب بـ ${normalized}` };
    }
    if (existing.role !== "editor") {
      return { ok: false as const, reason: `الحساب ${existing.email} ليس حقلاً تحريرياً — لا يمكن تغيير كلمته من هنا.` };
    }
    await ctx.db.patch(existing._id, {
      passwordSalt,
      passwordHash,
      mustChangePassword: true,
    });
    return { ok: true as const };
  },
});

/** استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار). */
export const changeEditorRole = mutation({
  args: { email: v.string(), role: v.string() },
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

export const changeEditorRoleAction = action({
  args: {
    token: v.string(),
    email: v.string(),
    role: v.string(),
  },
  handler: async (ctx, { token, email, role }): Promise<{ ok: boolean; reason?: string }> => {
    await ctx.runQuery(internal.users.requireAdminInternal, { token });
    const normalizedRole = role.trim().toLowerCase();
    if (normalizedRole !== "editor" && normalizedRole !== "viewer") {
      return { ok: false, reason: `الصلاحية يجب أن تكون editor أو viewer` };
    }
    return await ctx.runMutation(internal.users.changeEditorRoleInternal, {
      email,
      role: normalizedRole,
    });
  },
});

/** تغيير صلاحية حقل تحريري — معاملة داخلية. */
export const changeEditorRoleInternal = internalMutation({
  args: { email: v.string(), role: v.string() },
  handler: async (ctx, { email, role }) => {
    const normalized = email.trim().toLowerCase();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalized))
      .first();
    if (!existing) {
      return { ok: false as const, reason: `لا يوجد حساب بـ ${normalized}` };
    }
    if (existing.role !== "editor") {
      return { ok: false as const, reason: `الحساب ${existing.email} ليس حقلاً تحريرياً — لا يمكن تغيير صلاحياته من هنا.` };
    }
    await ctx.db.patch(existing._id, { role });
    return { ok: true as const };
  },
});

// ── 🔒 الحساب الوحيد للإدارة (يُقرأ من أي مكان يحتاج بطاقة «المستخدمون») ────────────────────────────────

/** استعلام داخلي — بيانات الإدارة الشخصية (غير السرية) للعرض في بطاقة المستخدمين */
export const adminUserInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", ADMIN_EMAIL_NORMALIZED))
      .first();
    if (!user) return null;
    return {
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt ?? null,
    };
  },
});

/** زراعة سجل الإدارة من مادة جاهزة (ملح + تجزئة) — داخلي فقط. */
export const seedAdminWithHash = internalMutation({
  args: {
    email: v.string(),
    name: v.string(),
    role: v.string(),
    passwordSalt: v.string(),
    passwordHash: v.string(),
  },
  handler: async (ctx, { email, name, role, passwordSalt, passwordHash }) => {
    const normalized = email.trim().toLowerCase();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalized))
      .first();
    if (existing) return { ok: false, reason: "exists" };
    await ctx.db.insert("users", {
      email: normalized,
      name,
      passwordSalt,
      passwordHash,
      role: role === "editor" ? "editor" : "admin",
      mustChangePassword: true,
      createdAt: Date.now(),
    });
    return { ok: true };
  },
});

// ── 🚦 حدّ المحاولات (الطبقة البطيئة SHA-256 فقط — آمنة داخل المعاملات) ────────

const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

async function recordFailedLogin(ctx: MutationCtx, email: string) {
  const existing = await ctx.db
    .query("loginAttempts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  const now = Date.now();
  if (!existing) {
    await ctx.db.insert("loginAttempts", {
      email,
      count: 1,
      updatedAt: now,
    });
    return;
  }
  const count = existing.lockedUntil && existing.lockedUntil > now ? existing.count + 1 : 1;
  const lockedUntil =
    count >= MAX_LOGIN_ATTEMPTS ? now + LOCKOUT_MS : existing.lockedUntil && existing.lockedUntil > now ? existing.lockedUntil : undefined;
  await ctx.db.patch(existing._id, { count, lockedUntil, updatedAt: now });
}

async function clearLoginAttempts(ctx: MutationCtx, email: string) {
  const existing = await ctx.db
    .query("loginAttempts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  if (existing) await ctx.db.delete(existing._id);
}

function getAttemptLockMinutes(attempt: { count: number; lockedUntil?: number }): number {
  if (!attempt.lockedUntil) return 0;
  return Math.max(1, Math.ceil((attempt.lockedUntil - Date.now()) / 60000));
}

// ── 🔐 الدخول: الأكشن يجزّئ، والمعاملة الداخلية تكتب ────────────────────────

/** مادة الدخول (داخلي فقط — لا يراها العميل أبداً: تجزئة السجل). */
export const loginMaterial = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const attempt = await ctx.db
      .query("loginAttempts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    return {
      attempt: attempt ? { count: attempt.count, lockedUntil: attempt.lockedUntil } : null,
      user: user
        ? {
            id: user._id,
            name: user.name,
            email: user.email,
            mustChangePassword: user.mustChangePassword ?? false,
            twoFactorEnabled: user.twoFactorEnabled === true,
            passwordSalt: user.passwordSalt,
            passwordHash: user.passwordHash,
          }
        : null,
    };
  },
});

export const noteFailedLogin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    await recordFailedLogin(ctx, email);
    return { ok: true };
  },
});

/** إنهاء الدخول الناجح: تفريغ المحاولات + الجلسة + آخر دخول — بلا تجزئة. */
export const finishLogin = internalMutation({
  args: { userId: v.id("users"), email: v.string() },
  handler: async (ctx, { userId, email }) => {
    await clearLoginAttempts(ctx, email);
    const { token } = await createSession(ctx, userId);
    await ctx.db.patch(userId, { lastLoginAt: Date.now() });
    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError("تعذّر إنشاء الجلسة — حاول من جديد");
    return {
      token,
      name: user.name,
      email: user.email,
      mustChangePassword: user.mustChangePassword ?? false,
    };
  },
});

// ⚠️ أسماء الأكشنز تنتهي بـ Action والأسماء القديمة بقيت معاملات عمداً:
// حزم WebView القديمة (مثل APK v6.14.4 المثبّت) تدعو الدخول كمعاملة، ولو
// حُذف الاسم لظهرت لها رسالة تقنية غامضة ("No mutation found"). بقاء المعاملة
// القديمة يعطيه رسالة عربية واضحة: حدّث التطبيق ثم أعد الدخول.
const STALE_CLIENT_MESSAGE =
  "إصدار التطبيق الحالي قديم — حدّثه إلى أحدث إصدار ثم أعد المحاولة (تحوّل تحقق الدخول إلى أكشن لتجاوز سقف المعاملات).";

/** استقبال عملاء الأصدار القديمة برسالة إرشادية بدل خطأ تقني غامض. */
export const login = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

/**
 * تسجيل الدخول — أكشن (لا معاملة) لأن التجزئة بـ PBKDF2 ثقيلة وتتجاوز سقف
 * الثانية المخصص للمعاملات. كل خطأ متوقّع يظهر كـ ConvexError برسالة عربية
 * دقيقة، فلا تصل إلى العميل رسالة «Server Error» غامضة أبداً.
 */
export const loginAction = action({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, { email, password }): Promise<{
    token?: string;
    challenge?: string;
    twoFactorRequired?: boolean;
    name: string;
    email: string;
    mustChangePassword: boolean;
  }> => {
    const normalized = email.trim().toLowerCase();
    const now = Date.now();

    // 🔁 ترحيل شفاف: أول دخول بالبريد الرسمي الجديد يربطه بحساب الإدارة القديم
    // مع الحفاظ على كلمة المرور — فلا يُقفل المسؤول خارج اللوحة بعد توحيد البريد.
    if (normalized === ADMIN_EMAIL_NORMALIZED) {
      try {
        await ctx.runMutation(internal.users.claimAdminEmail, {});
      } catch {
        /* الترحيل إضافة — لا يمنع محاولة الدخول */
      }
    }

    const material = await ctx.runQuery(internal.users.loginMaterial, { email: normalized });

    if (material.attempt?.lockedUntil && material.attempt.lockedUntil > now) {
      const minutes = getAttemptLockMinutes(material.attempt as { count: number; lockedUntil?: number });
      throw new ConvexError(
        `تم تأمين الحساب مؤقتاً بسبب محاولات متكررة — حاول بعد ${minutes} دقيقة`
      );
    }

    if (!material.user) {
      await ctx.runMutation(internal.users.noteFailedLogin, { email: normalized });
      throw new ConvexError("البريد الإلكتروني أو كلمة المرور غير صحيحة");
    }

    if (!material.user.passwordSalt || !material.user.passwordHash) {
      throw new ConvexError(
        "لم تُهيَّأ تجزئة كلمة المرور لهذا الحساب — استخدم «نسيت كلمة المرور» لإعادة التعيين ثم أعد الدخول."
      );
    }

    let hash: string;
    try {
      hash = await hashPassword(password, material.user.passwordSalt);
    } catch (e: any) {
      throw new ConvexError(`تعذّر التحقق من كلمة المرور على الخادم: ${e?.message ?? "خطأ غير معروف"}`);
    }

    if (hash !== material.user.passwordHash) {
      await ctx.runMutation(internal.users.noteFailedLogin, { email: normalized });
      throw new ConvexError("البريد الإلكتروني أو كلمة المرور غير صحيحة");
    }

    // 🔐 إذا كان 2FA مفعّلاً: لا جلسة قبل رمز التطبيق. تحدي مؤقت فقط.
    if (material.user.twoFactorEnabled) {
      const { challenge } = await ctx.runMutation(internal.twoFactor.createChallenge, {
        userId: material.user.id,
        email: material.user.email,
      });
      return {
        twoFactorRequired: true,
        challenge,
        name: material.user.name,
        email: material.user.email,
        mustChangePassword: material.user.mustChangePassword,
      };
    }

    return await ctx.runMutation(internal.users.finishLogin, {
      userId: material.user.id,
      email: material.user.email,
    });
  },
});

export const logout = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const tokenHash = await sha256Hex(token);
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .first();
    if (session) await ctx.db.delete(session._id);
  },
});

export const getSession = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    if (!token) return null;
    const tokenHash = await sha256Hex(token);
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .first();
    if (!session || session.expiresAt < Date.now()) return null;
    const user = await ctx.db.get(session.userId);
    if (!user) return null;
    return {
      name: user.name,
      email: user.email,
      mustChangePassword: user.mustChangePassword,
    };
  },
});

// ── 🔑 تغيير كلمة المرور — الأكشن يجزّئ والمعاملة الداخلية تكتب ──────────────

/** مادة أمنية للجلسة (داخلي) — تتحقق من التوكن ثم تعيد مادة التجزئة. */
export const adminSecurityMaterial = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireAdmin(ctx, token);
    return {
      id: user._id,
      passwordSalt: user.passwordSalt,
      passwordHash: user.passwordHash,
    };
  },
});

export const applyNewPassword = internalMutation({
  args: { userId: v.id("users"), passwordSalt: v.string(), passwordHash: v.string() },
  handler: async (ctx, { userId, passwordSalt, passwordHash }) => {
    await ctx.db.patch(userId, { passwordSalt, passwordHash, mustChangePassword: false });
    return { ok: true };
  },
});

/** استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار). */
export const changePassword = mutation({
  args: { token: v.string(), currentPassword: v.string(), newPassword: v.string() },
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

export const changePasswordAction = action({
  args: {
    token: v.string(),
    currentPassword: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, { token, currentPassword, newPassword }): Promise<{ ok: boolean }> => {
    if (newPassword.length < 8) {
      throw new ConvexError("كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل");
    }
    const material = await ctx.runQuery(internal.users.adminSecurityMaterial, { token });

    if (!material.passwordSalt || !material.passwordHash) {
      throw new ConvexError(
        "لم تُهيَّأ تجزئة كلمة المرور لهذا الحساب — استخدم «نسيت كلمة المرور» لإعادة التعيين."
      );
    }

    let currentHash: string;
    try {
      currentHash = await hashPassword(currentPassword, material.passwordSalt);
    } catch (e: any) {
      throw new ConvexError(`تعذّر التحقق من كلمة المرور الحالية: ${e?.message ?? "خطأ غير معروف"}`);
    }
    if (currentHash !== material.passwordHash) {
      throw new ConvexError("كلمة المرور الحالية غير صحيحة");
    }

    const salt = newSalt();
    let nextHash: string;
    try {
      nextHash = await hashPassword(newPassword, salt);
    } catch (e: any) {
      throw new ConvexError(`تعذّر تجزئة كلمة المرور الجديدة: ${e?.message ?? "خطأ غير معروف"}`);
    }

    await ctx.runMutation(internal.users.applyNewPassword, {
      userId: material.id,
      passwordSalt: salt,
      passwordHash: nextHash,
    });
    return { ok: true };
  },
});

// ── 📮 استعادة كلمة المرور ───────────────────────────────────────────────────

export const requestPasswordReset = action({
  args: { email: v.string() },
  handler: async (
    ctx,
    { email }
  ): Promise<{ delivered: boolean; devCode: string | null; reason: string | null }> => {
    const { email: to, code } = await ctx.runMutation(
      internal.internal.createPasswordReset,
      { email }
    );
    let delivered = false;
    let reason: string | null = null;
    try {
      const res = await ctx.runAction(api.email.sendEmail, {
        to,
        subject: "استعادة كلمة مرور لوحة تحكم ViP Yemen",
        html: `
          <div dir="rtl" style="font-family: Tahoma, Arial; background:#0a0e1a; color:#f5f0e1; padding:32px; border-radius:16px; max-width:520px">
            <h2 style="color:#d4af37; margin:0 0 12px">ViP Yemen</h2>
            <p>رمز استعادة كلمة المرور الخاص بك:</p>
            <p style="font-size:28px; font-weight:bold; letter-spacing:6px; color:#d4af37; background:#141a2e; padding:12px; border-radius:10px; text-align:center">${code}</p>
            <p>الرمز صالح لمدة 30 دقيقة. إن لم تطلب ذلك، تجاهل هذه الرسالة.</p>
          </div>
        `,
      });
      delivered = res.ok;
      if (!res.ok) reason = res.reason ?? null;
    } catch (e: any) {
      delivered = false;
      reason = e?.message ?? "تعذّر الاتصال بمزوّد البريد";
    }
    // عند فشل الإرسال يبقى الرمز معروضاً على الشاشة (devCode) فلا يُعطَّل
    // استعادة الحساب أبداً — والسبب يُعرض بجانبه كي تُضبط خدمة البريد مرة واحدة.
    return { delivered, devCode: delivered ? null : code, reason };
  },
});

/** تطبيق كلمة مرور جديدة بعد تحقق الرمز — داخلي وذرّي (تحقق + تطبيق معاً). */
export const completePasswordReset = internalMutation({
  args: {
    email: v.string(),
    code: v.string(),
    passwordSalt: v.string(),
    passwordHash: v.string(),
  },
  handler: async (ctx, { email, code, passwordSalt, passwordHash }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email.trim().toLowerCase()))
      .first();
    if (!user) throw new ConvexError("لا يوجد حساب بهذا البريد");
    const codeHash = await sha256Hex(code.trim());
    const resets = await ctx.db
      .query("passwordResets")
      .withIndex("by_email", (q) => q.eq("email", user.email))
      .order("desc")
      .take(5);
    const match = resets.find(
      (r) => !r.used && r.expiresAt > Date.now() && r.codeHash === codeHash
    );
    if (!match) throw new ConvexError("الرمز غير صحيح أو منتهي الصلاحية");
    await ctx.db.patch(user._id, {
      passwordSalt,
      passwordHash,
      mustChangePassword: false,
    });
    await ctx.db.patch(match._id, { used: true });
    return { ok: true };
  },
});

/** استقبال عملاء الأصدار القديمة (غير مدعوم بعد هذا الإصدار). */
export const resetPassword = mutation({
  args: { email: v.string(), code: v.string(), newPassword: v.string() },
  handler: async () => {
    throw new ConvexError(STALE_CLIENT_MESSAGE);
  },
});

export const resetPasswordAction = action({
  args: {
    email: v.string(),
    code: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, { email, code, newPassword }): Promise<{ ok: boolean }> => {
    if (newPassword.length < 8) {
      throw new ConvexError("كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل");
    }
    // التجزئة الجديدة تجري هنا (أكشن)، والمعاملة الداخلية تتحقق من الرمز
    // وتطبق الجديد في خطوة واحدة ذرّية.
    const salt = newSalt();
    let hash: string;
    try {
      hash = await hashPassword(newPassword, salt);
    } catch (e: any) {
      throw new ConvexError(`تعذّر تجزئة كلمة المرور الجديدة: ${e?.message ?? "خطأ غير معروف"}`);
    }
    await ctx.runMutation(internal.users.completePasswordReset, {
      email,
      code,
      passwordSalt: salt,
      passwordHash: hash,
    });
    return { ok: true };
  },
});
