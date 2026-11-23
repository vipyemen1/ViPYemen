import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./auth";
import {
  FACEBOOK_PAGE_URL,
  INSTAGRAM_URL,
  LINKEDIN_URL,
  TELEGRAM_CHANNEL_URL,
  TIKTOK_URL,
  X_URL,
  YOUTUBE_URL,
} from "../lib/socialLinks";

export const PUBLIC_KEYS = [
  "brandName",
  "brandTagline",
  "whatsappNumber",
  "phone",
  "email",
  "address",
  "facebook",
  "tiktok",
  "instagram",
  "twitter",
  "linkedin",
  "youtube",
  "telegram",
  "androidDownloadUrl",
  "iosDownloadUrl",
  "appStores",
] as const;

export const getPublicSettings = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("settings").collect();
    const out: Record<string, unknown> = {};
    for (const key of PUBLIC_KEYS) {
      const row = all.find((s) => s.key === key);
      if (row) out[key] = row.value;
    }
    return out;
  },
});

export const getAll = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const all = await ctx.db.query("settings").collect();
    return Object.fromEntries(all.map((s) => [s.key, s.value]));
  },
});

export const updateSetting = mutation({
  args: { token: v.string(), key: v.string(), value: v.any() },
  handler: async (ctx, { token, key, value }) => {
    await requireAdmin(ctx, token);
    const existing = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", key))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { value });
    } else {
      await ctx.db.insert("settings", { key, value });
    }
    return { ok: true };
  },
});

export const ensureDefaults = mutation({
  args: {},
  handler: async (ctx) => {
    const defaults: Record<string, unknown> = {
      brandName: "ViP Yemen",
      brandTagline: "التوظيف · التسويق العقاري · التسويق الإلكتروني · الخدمات البرمجية",
      whatsappNumber: "00967711780999",
      phone: "773597404",
      email: "ViPYemen1@outlook.com",
      address: "اليمن · صنعاء · حي شميلة",
      facebook: FACEBOOK_PAGE_URL,
      tiktok: TIKTOK_URL,
      instagram: INSTAGRAM_URL,
      twitter: X_URL,
      linkedin: LINKEDIN_URL,
      youtube: YOUTUBE_URL,
      telegram: TELEGRAM_CHANNEL_URL,
      // Android: متجر APKPure — النسخة الأحدث تُنشر هناك يدوياً من لوحة
      // المطوّر، وتُحدَّث جديداً رابط المتجر. iOS: empty until the App Store
      // link is added from the Developer dashboard section — the footer icon
      // waits silently.
      androidDownloadUrl: "https://apkpure.com/vipyemen/com.vip.yemen/download",
      iosDownloadUrl: "",
      // قائمة متاجر التطبيقات التي يديرها المشرف من قسم المطور. أي متجر
      // يُضاف هنا يصبح فعّالاً في كل الواجهات فوراً (see src/lib/appStores.ts).
      appStores: [
        {
          id: "apkpure",
          name: "APKPure",
          platform: "android",
          url: "https://apkpure.com/vipyemen/com.vip.yemen/download",
          primary: true,
        },
      ],
    };
    for (const [key, value] of Object.entries(defaults)) {
      const existing = await ctx.db
        .query("settings")
        .withIndex("by_key", (q) => q.eq("key", key))
        .first();
      if (!existing) {
        await ctx.db.insert("settings", { key, value });
      }
    }
    return { ok: true };
  },
});