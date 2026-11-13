/**
 * 🔐 مصادقة ثنائية TOTP (Google Authenticator / Authy / 1Password).
 *
 * - الإعداد يتم من جلسة إدارية فقط.
 * - السر يُخزَّن خادمياً ولا يُعاد للعميل بعد التفعيل.
 * - الدخول: كلمة المرور ← تحدي مؤقت 5 دقائق ← رمز 6 أرقام.
 * - لا يوجد مسار تجاوز: تعطيل 2FA يتطلب رمزاً صحيحاً من التطبيق.
 */
import { action, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { internal } from "./_generated/api";
import { randomToken, requireAdmin, sha256Hex } from "./auth";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(secret: string): Uint8Array {
  const clean = secret.replace(/=+$/g, "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const idx = BASE32.indexOf(char);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

function generateBase32Secret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

async function totpCode(secret: string, counter: number): Promise<string> {
  const key = base32Decode(secret);
  const msg = new Uint8Array(8);
  let value = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = value & 255;
    value = Math.floor(value / 256);
  }
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key as unknown as BufferSource,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, msg as unknown as BufferSource)
  );
  const offset = sig[sig.length - 1] & 15;
  const binary =
    ((sig[offset] & 127) << 24) |
    ((sig[offset + 1] & 255) << 16) |
    ((sig[offset + 2] & 255) << 8) |
    (sig[offset + 3] & 255);
  return String(binary % 1_000_000).padStart(6, "0");
}

async function verifyTotp(secret: string, code: string, at = Date.now()): Promise<boolean> {
  const clean = code.replace(/\D/g, "");
  if (clean.length !== 6 || !secret) return false;
  const counter = Math.floor(at / 1000 / 30);
  for (const offset of [-1, 0, 1]) {
    if ((await totpCode(secret, counter + offset)) === clean) return true;
  }
  return false;
}

function otpauthUri(email: string, secret: string): string {
  const label = encodeURIComponent(`ViP Yemen:${email}`);
  const issuer = encodeURIComponent("ViP Yemen");
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

/** حالة 2FA للإدارة (بلا كشف السر). */
export const status = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireAdmin(ctx, token);
    return { enabled: user.twoFactorEnabled === true };
  },
});

/** إنشاء سر جديد — لا يُفعّل حتى يُدخل رمز صحيح. */
export const begin = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireAdmin(ctx, token);
    if (user.twoFactorEnabled) {
      throw new ConvexError("2FA مفعّلة بالفعل — عطّلها برمز صحيح قبل إعادة الإعداد");
    }
    const secret = generateBase32Secret();
    await ctx.db.patch(user._id, { twoFactorSecret: secret, twoFactorEnabled: false });
    return { secret, otpauth: otpauthUri(user.email, secret) };
  },
});

/** تفعيل 2FA بعد التحقق من رمز التطبيق. */
export const enable = mutation({
  args: { token: v.string(), code: v.string() },
  handler: async (ctx, { token, code }) => {
    const user = await requireAdmin(ctx, token);
    if (!user.twoFactorSecret) throw new ConvexError("ابدأ الإعداد أولاً لإنشاء السر");
    if (!(await verifyTotp(user.twoFactorSecret, code))) {
      throw new ConvexError("رمز التحقق غير صحيح — تأكد من رمز التطبيق الحالي");
    }
    // 🔑 رموز استرداد لمرة واحدة — تُعرض مرة واحدة وتُخزَّن مجزّأة فقط.
    const recoveryCodes = Array.from({ length: 8 }, () =>
      randomToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase()
    );
    const hashes = await Promise.all(recoveryCodes.map((code) => sha256Hex(code)));
    await ctx.db.patch(user._id, {
      twoFactorEnabled: true,
      twoFactorRecoveryHashes: hashes,
    });
    return { ok: true as const, recoveryCodes };
  },
});

/** تعطيل 2FA يتطلب رمزاً صحيحاً — منعاً للتعطيل بجلسة مسروقة. */
export const disable = mutation({
  args: { token: v.string(), code: v.string() },
  handler: async (ctx, { token, code }) => {
    const user = await requireAdmin(ctx, token);
    if (!user.twoFactorSecret) throw new ConvexError("2FA غير مفعّل");
    if (!(await verifyTotp(user.twoFactorSecret, code))) {
      throw new ConvexError("رمز التحقق غير صحيح");
    }
    await ctx.db.patch(user._id, {
      twoFactorEnabled: false,
      twoFactorSecret: undefined,
      twoFactorRecoveryHashes: undefined,
    });
    return { ok: true as const };
  },
});

/** إنشاء تحدي دخول بعد كلمة المرور الصحيحة. */
export const createChallenge = internalMutation({
  args: { userId: v.id("users"), email: v.string() },
  handler: async (ctx, { userId, email }) => {
    const token = randomToken();
    const now = Date.now();
    await ctx.db.insert("twoFactorChallenges", {
      tokenHash: await sha256Hex(token),
      userId,
      email,
      expiresAt: now + CHALLENGE_TTL_MS,
      used: false,
      attempts: 0,
      createdAt: now,
    });
    return { challenge: token };
  },
});

export const challengeMaterial = internalQuery({
  args: { challenge: v.string() },
  handler: async (ctx, { challenge }) => {
    const tokenHash = await sha256Hex(challenge);
    const row = await ctx.db
      .query("twoFactorChallenges")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .first();
    if (!row) return null;
    const user = await ctx.db.get(row.userId);
    return {
      id: row._id,
      used: row.used,
      expiresAt: row.expiresAt,
      userId: row.userId,
      email: row.email,
      enabled: user?.twoFactorEnabled === true,
      secret: user?.twoFactorSecret ?? null,
      attempts: row.attempts ?? 0,
    };
  },
});

export const consumeChallenge = internalMutation({
  args: { id: v.id("twoFactorChallenges") },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!row || row.used || row.expiresAt < Date.now()) {
      throw new ConvexError("انتهت جلسة التحقق — أعد تسجيل الدخول");
    }
    await ctx.db.patch(id, { used: true });
    return { userId: row.userId, email: row.email };
  },
});

export const userMaterial = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    return user
      ? {
          twoFactorRecoveryHashes: user.twoFactorRecoveryHashes ?? [],
        }
      : null;
  },
});

export const consumeRecoveryCode = internalMutation({
  args: { userId: v.id("users"), hash: v.string() },
  handler: async (ctx, { userId, hash }) => {
    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError("الحساب غير موجود");
    const remaining = (user.twoFactorRecoveryHashes ?? []).filter((h) => h !== hash);
    await ctx.db.patch(userId, { twoFactorRecoveryHashes: remaining });
  },
});

export const noteFailedChallenge = internalMutation({
  args: { id: v.id("twoFactorChallenges") },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!row) return;
    await ctx.db.patch(id, { attempts: (row.attempts ?? 0) + 1 });
  },
});

/** الخطوة الثانية من الدخول: تحدي + رمز 6 أرقام ← جلسة كاملة. */
export const verifyLogin = action({
  args: { challenge: v.string(), code: v.string() },
  handler: async (ctx, { challenge, code }): Promise<{
    token: string;
    name: string;
    email: string;
    mustChangePassword: boolean;
  }> => {
    const material = await ctx.runQuery(internal.twoFactor.challengeMaterial, { challenge });
    if (!material || material.used) {
      throw new ConvexError("جلسة التحقق غير صالحة — أعد تسجيل الدخول");
    }
    if (material.expiresAt < Date.now()) {
      throw new ConvexError("انتهت جلسة التحقق — أعد تسجيل الدخول");
    }
    if (!material.enabled || !material.secret) {
      throw new ConvexError("2FA غير مفعّل لهذا الحساب");
    }
    if ((material.attempts ?? 0) >= 5) {
      throw new ConvexError("محاولات كثيرة — أعد تسجيل الدخول لطلب جلسة تحقق جديدة");
    }
    const totpOk = await verifyTotp(material.secret, code);
    // 🔑 رمز استرداد بديل: يُقبل مرة واحدة ويُحذف من الحساب فوراً.
    let recoveryOk = false;
    if (!totpOk) {
      const normalized = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (normalized.length >= 6) {
        const user = await ctx.runQuery(internal.twoFactor.userMaterial, {
          userId: material.userId,
        });
        const hashes = (user?.twoFactorRecoveryHashes ?? []) as string[];
        const hash = await sha256Hex(normalized);
        if (hashes.includes(hash)) {
          recoveryOk = true;
          await ctx.runMutation(internal.twoFactor.consumeRecoveryCode, {
            userId: material.userId,
            hash,
          });
        }
      }
    }
    if (!totpOk && !recoveryOk) {
      await ctx.runMutation(internal.twoFactor.noteFailedChallenge, { id: material.id });
      throw new ConvexError("رمز التحقق أو الاسترداد غير صحيح");
    }
    await ctx.runMutation(internal.twoFactor.consumeChallenge, { id: material.id });
    return await ctx.runMutation(internal.users.finishLogin, {
      userId: material.userId,
      email: material.email,
    });
  },
});
