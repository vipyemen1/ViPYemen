/**
 * 🎛️ إدارة الإعلانات والعروض — مركز التحكم الموحّد (لوحة التحكم فقط)
 *
 * يجمع في شاشة واحدة كل ما نُشر على واجهات المنصة:
 *   التوظيف · العقارات · التسويق الإلكتروني · البرمجيات · العروض الترويجية
 * مع **جهة النشر الرئيسية** لكل إعلان (الاسم، النشاط، العنوان، المنطقة،
 * أرقام التواصل والبريد) وكل طلب وصله من العملاء، وأدوات الربط المباشر:
 *   • إرسال بيانات العميل إلى الناشر برسالة واتساب جاهزة.
 *   • الرد على العميل وبيانات الناشر كاملة.
 *   • تعليم الطلب «مُوجَّه/مربوط» مع تسجيل من نفّذه ووسيلته.
 *
 * 🔐 كل دوال هذا الملف خلف `requireAdmin` — لا استعلام عام واحد هنا، ولا
 * يخرج أي حقل داخلي (internalSourceRef/sourceUrl) إلى أي واجهة.
 */
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import type { QueryCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./auth";
import { cleanText, normalizeYemenPhone } from "./ingestParsers";
import { computeExpiry, DAY_MS } from "./platformExpiry";
import { pushVerificationHistory, VERIFY_POLICY } from "./verification";

const SECTION_KEYS = ["jobs", "real_estate", "emarket", "software", "offers"] as const;

/** ناشر العروض الترويجية هو المنصة نفسها (لا ناشر خارجي في جدول offers). */
const PLATFORM_PUBLISHER = {
  name: "ViP Yemen — إدارة العروض الترويجية",
  phone: "00967711780999",
  email: "ViPYemen1@outlook.com",
  activity: "منصة إعلانية",
} as const;

function normPhone(raw?: string): string {
  return (raw ?? "").replace(/[^\d]/g, "");
}

function locationOf(fields: unknown): string | undefined {
  const f = (fields ?? {}) as Record<string, unknown>;
  for (const key of ["district", "city", "governorate", "location"]) {
    const value = f[key];
    if (typeof value === "string" && value.trim()) return cleanText(value, 80);
  }
  return undefined;
}

type PublisherSource = {
  fullName?: string;
  phone?: string;
  email?: string;
  address?: string;
  sourceUrl?: string;
  publisher?: {
    name?: string;
    address?: string;
    phones?: string[];
    whatsapp?: string;
    email?: string;
    capturedFrom?: string;
    capturedAt?: number;
    evidenceUrl?: string;
  };
  verification?: {
    state: string;
    attempts?: number;
    lastContactAt?: number;
    confirmedAt?: number;
    confirmedBy?: string;
    method?: string;
    note?: string;
    nextCheckAt?: number;
    graceUntil?: number;
    history?: unknown[];
  };
};

/** يجمع بيانات الناشر الكاملة: ما استُخرج آلياً + ما في سجل الإعلان نفسه. */
function contactOf(row: PublisherSource, location?: string): PublisherContactRow {
  const p = row.publisher;
  const fromDoc = row.phone ? [normalizeYemenPhone(row.phone) ?? row.phone.replace(/\D/g, "")] : [];
  const phones = [...new Set([...(p?.phones ?? []), ...fromDoc].filter(Boolean))].slice(0, 4);
  return {
    name: (p?.name ?? "").trim() || row.fullName?.trim() || "غير معروف",
    phones,
    whatsapp: p?.whatsapp ?? phones[0],
    email: p?.email ?? row.email,
    address: p?.address ?? row.address,
    location,
    capturedFrom: p?.capturedFrom,
    capturedAt: p?.capturedAt,
    evidenceUrl: p?.evidenceUrl ?? row.sourceUrl,
  };
}

/** خلاصة التوثيق مع قيم افتراضية واضحة للإعلانات التي لم تُوثَّق بعد. */
function verificationOf(row: PublisherSource): VerificationRow {
  const v = row.verification;
  return {
    state: v?.state ?? "pending",
    attempts: v?.attempts ?? 0,
    lastContactAt: v?.lastContactAt,
    confirmedAt: v?.confirmedAt,
    confirmedBy: v?.confirmedBy,
    method: v?.method,
    note: v?.note,
    nextCheckAt: v?.nextCheckAt,
    graceUntil: v?.graceUntil,
    history: ((v?.history ?? []) as VerificationRow["history"]).slice(-6),
  };
}

/** أعلى رقم مسموح به لأي قائمة في هذه اللوحة (حماية حجم الاستجابة). */
const MAX_LISTINGS = 220;
const MAX_PUBLISHERS = 90;
const MAX_REQUESTS_PER_LISTING = 6;

/** بيانات التواصل الكاملة لجهة النشر كما وردت في الإعلان الأصلي. */
type PublisherContactRow = {
  name: string;
  phones: string[];
  whatsapp?: string;
  email?: string;
  address?: string;
  location?: string;
  capturedFrom?: string;
  capturedAt?: number;
  evidenceUrl?: string;
};

/** خلاصة توثيق الإعلان المعروضة للإدارة (حالة + آخر تأكيد + موعد المراجعة). */
type VerificationRow = {
  state: string;
  attempts: number;
  lastContactAt?: number;
  confirmedAt?: number;
  confirmedBy?: string;
  method?: string;
  note?: string;
  nextCheckAt?: number;
  graceUntil?: number;
  history: Array<{ at?: number; action?: string; by?: string; note?: string }>;
};

type PublisherBucket = {
  phone: string;
  name: string;
  email?: string;
  address?: string;
  location?: string;
  activity: string;
  sections: string[];
  listings: number;
  requests: number;
  newRequests: number;
  lastRequestAt?: number;
};

/** الحد الأدنى من الوثيقة الموقّعة المطلوب لزر PDF في مركز الإعلانات. */
type ContractMini = {
  _id: string;
  submissionId?: string;
  title: string;
  beneficiaryName: string;
  phone: string;
  amount: number;
  commission: number;
  currency: string;
  signature: string;
  signatureType: string;
  fingerprint?: { mode: string; credentialId?: string; verified: boolean };
  receiptNo?: string;
  serviceType?: string;
  commitmentText?: string;
  voiceDurationMs?: number;
  status: string;
  signedAt?: number;
  paidAt?: number;
  createdAt: number;
};

export const board = query({
  args: {
    token: v.string(),
    category: v.optional(v.string()),
    search: v.optional(v.string()),
    /** all | pending | confirmed | unavailable */
    verification: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);

    const subs = await ctx.db.query("submissions").withIndex("by_created").order("desc").take(700);
    const offers = await ctx.db.query("offers").take(300);
    const requests = await ctx.db
      .query("contactRequests")
      .withIndex("by_created")
      .order("desc")
      .take(1500);
    // الوثائق الموقّعة مرتبطة بالطلب — تُعاد كخلاصة صغيرة ليظهر زر PDF
    // بجانب الإعلان في مركز الإدارة، دون استعلام إضافي من الواجهة.
    const contracts = (await ctx.db
      .query("contracts")
      .withIndex("by_created")
      .order("desc")
      .take(500)) as ContractMini[];
    const contractBySubmission = new Map<string, ContractMini>();
    for (const c of contracts) {
      if (c.submissionId && !c.submissionId.startsWith("legacy:")) {
        contractBySubmission.set(c.submissionId, c);
      }
    }

    const requestsBySubmission = new Map<string, typeof requests>();
    const requestsByOffer = new Map<string, typeof requests>();
    for (const r of requests) {
      const key = r.submissionId ?? r.offerId;
      if (!key) continue;
      const map = r.submissionId ? requestsBySubmission : requestsByOffer;
      const arr = map.get(key as string) ?? [];
      arr.push(r);
      map.set(key as string, arr);
    }

    const publishers = new Map<string, PublisherBucket>();
    const bucket = (input: {
      phone: string;
      name: string;
      email?: string;
      address?: string;
      location?: string;
      activity: string;
      section: string;
    }) => {
      const key = normPhone(input.phone) || `name:${input.name}`;
      const cur =
        publishers.get(key) ??
        ({
          phone: input.phone,
          name: input.name,
          email: input.email,
          address: input.address,
          location: input.location,
          activity: input.activity,
          sections: [],
          listings: 0,
          requests: 0,
          newRequests: 0,
        } as PublisherBucket);
      if (!cur.email && input.email) cur.email = input.email;
      if (!cur.address && input.address) cur.address = input.address;
      if (!cur.location && input.location) cur.location = input.location;
      if (!cur.sections.includes(input.section)) cur.sections.push(input.section);
      publishers.set(key, cur);
      return cur;
    };

    type ListingRow = {
      kind: "ad" | "offer";
      _id: string;
      title: string;
      category: string;
      type: string;
      status: string;
      price?: number;
      currency?: string;
      createdAt: number;
      publishedAt?: number;
      liveUntil?: number;
      archived?: boolean;
      publisher: PublisherBucket;
      contact: PublisherContactRow;
      verification: VerificationRow;
      contract?: ContractMini;
      requestsTotal: number;
      requestsNew: number;
      requests: Array<{
        _id: string;
        requesterName: string;
        requesterPhone: string;
        requesterNote?: string;
        status: string;
        createdAt: number;
        linkedAt?: number;
        handledBy?: string;
      }>;
    };

    const rows: ListingRow[] = [];
    const seenSections = new Set<string>();
    for (const s of subs) {
      if (!SECTION_KEYS.includes(s.category as (typeof SECTION_KEYS)[number])) continue;
      if (s.category !== "offers") seenSections.add(s.category);
      const list = requestsBySubmission.get(s._id) ?? [];
      const contact = contactOf(s, locationOf(s.fields));
      const pub = bucket({
        phone: contact.phones[0] ?? s.phone,
        name: contact.name,
        email: contact.email,
        address: contact.address,
        location: contact.location,
        activity: s.category,
        section: s.category,
      });
      pub.listings += 1;
      pub.requests += list.length;
      pub.newRequests += list.filter((r) => r.status === "new").length;
      if (list[0] && (!pub.lastRequestAt || list[0].createdAt > pub.lastRequestAt)) {
        pub.lastRequestAt = list[0].createdAt;
      }
      rows.push({
        kind: "ad",
        _id: s._id,
        title: s.title,
        category: s.category,
        type: s.type,
        status: s.status,
        price: s.price,
        currency: s.currency,
        createdAt: s.createdAt,
        publishedAt: s.publishedAt,
        liveUntil: s.platformExpiresAt,
        publisher: pub,
        contact,
        verification: verificationOf(s),
        contract: contractBySubmission.get(s._id),
        requestsTotal: list.length,
        requestsNew: list.filter((r) => r.status === "new").length,
        requests: list.slice(0, MAX_REQUESTS_PER_LISTING).map((r) => ({
          _id: r._id,
          requesterName: r.requesterName,
          requesterPhone: r.requesterPhone,
          requesterNote: r.requesterNote,
          status: r.status,
          createdAt: r.createdAt,
          linkedAt: r.linkedAt,
          handledBy: r.handledBy,
        })),
      });
    }

    for (const o of offers) {
      const list = requestsByOffer.get(o._id) ?? [];
      const contact = contactOf(o);
      const named = Boolean(o.publisher?.name);
      const pub = bucket({
        phone: contact.phones[0] ?? PLATFORM_PUBLISHER.phone,
        name: named ? contact.name : PLATFORM_PUBLISHER.name,
        email: contact.email ?? PLATFORM_PUBLISHER.email,
        activity: PLATFORM_PUBLISHER.activity,
        section: "offers",
      });
      pub.listings += 1;
      pub.requests += list.length;
      pub.newRequests += list.filter((r) => r.status === "new").length;
      if (list[0] && (!pub.lastRequestAt || list[0].createdAt > pub.lastRequestAt)) {
        pub.lastRequestAt = list[0].createdAt;
      }
      rows.push({
        kind: "offer",
        _id: o._id,
        title: o.title,
        category: "offers",
        type: "offer",
        status: o.status,
        price: o.offerPrice,
        currency: "yer",
        createdAt: o.createdAt,
        liveUntil: o.platformExpiresAt,
        publisher: pub,
        contact,
        verification: verificationOf(o),
        requestsTotal: list.length,
        requestsNew: list.filter((r) => r.status === "new").length,
        requests: list.slice(0, MAX_REQUESTS_PER_LISTING).map((r) => ({
          _id: r._id,
          requesterName: r.requesterName,
          requesterPhone: r.requesterPhone,
          requesterNote: r.requesterNote,
          status: r.status,
          createdAt: r.createdAt,
          linkedAt: r.linkedAt,
          handledBy: r.handledBy,
        })),
      });
    }

    const q = (args.search ?? "").trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    let filtered = rows;
    if (args.category && args.category !== "all") {
      filtered = filtered.filter((r) => r.category === args.category);
    }
    if (args.verification && args.verification !== "all") {
      const state = args.verification;
      filtered = filtered.filter((r) => {
        if (state === "pending") return ["pending", "contacted"].includes(r.verification.state);
        if (state === "confirmed") return r.verification.state === "confirmed";
        if (state === "unavailable") return ["unavailable", "expired"].includes(r.verification.state);
        return true;
      });
    }
    if (q) {
      filtered = filtered.filter(
        (r) =>
          [
            r.title,
            r.publisher.name,
            r.contact.name,
            r.publisher.phone,
            r.contact.phones.join(" "),
            r.contact.email ?? "",
            r.publisher.address ?? "",
            r.publisher.location ?? "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(q) ||
          (digits.length >= 3 &&
            `${r.publisher.phone} ${r.requests.map((x) => x.requesterPhone).join(" ")}`
              .replace(/\D/g, "")
              .includes(digits))
      );
    }

    const publisherList = [...publishers.values()]
      .sort((a, b) => b.requests - a.requests || b.listings - a.listings)
      .slice(0, MAX_PUBLISHERS);

    const publishedAds = rows.filter((r) => r.kind === "ad" && r.status === "published").length;
    return {
      stats: {
        listed: rows.length,
        ads: rows.filter((r) => r.kind === "ad").length,
        publishedAds,
        offers: rows.filter((r) => r.kind === "offer").length,
        publishers: publisherList.length,
        requests: rows.reduce((n, r) => n + r.requestsTotal, 0),
        newRequests: rows.reduce((n, r) => n + r.requestsNew, 0),
        pendingPublishers: publisherList.filter((p) => p.newRequests > 0).length,
        verified: rows.filter((r) => r.verification.state === "confirmed").length,
        needVerification: rows.filter((r) => ["pending", "contacted"].includes(r.verification.state)).length,
        recheck: rows.filter((r) => r.verification.state === "recheck").length,
        unavailable: rows.filter((r) => ["unavailable", "expired"].includes(r.verification.state)).length,
        sections: [...SECTION_KEYS].filter((s) => s === "offers" || seenSections.has(s)),
      },
      publishers: publisherList,
      listings: filtered.slice(0, MAX_LISTINGS),
      platformPublisher: PLATFORM_PUBLISHER,
    };
  },
});

/**
 * تصحيح بيانات جهة النشر من داخل المركز — يُحدّث الإعلان نفسه **ولقطة**
 * الطلبات المفتوحة عليه، فلا يبقى عميل مربوطاً برقم قديم بعد التعديل.
 */
export const updatePublisher = mutation({
  args: {
    token: v.string(),
    submissionId: v.id("submissions"),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const sub = await ctx.db.get(args.submissionId);
    if (!sub) throw new ConvexError("الإعلان غير موجود");

    const name = args.name !== undefined ? cleanText(args.name, 80) : undefined;
    const phone = args.phone !== undefined ? args.phone.replace(/[^\d+]/g, "").slice(0, 20) : undefined;
    const email = args.email !== undefined ? cleanText(args.email, 120) : undefined;
    const address = args.address !== undefined ? cleanText(args.address, 160) : undefined;

    if (name !== undefined && name.length < 2) throw new ConvexError("اسم الناشر قصير جداً");
    if (phone !== undefined && phone.replace(/\D/g, "").length < 7) {
      throw new ConvexError("رقم الناشر غير صالح");
    }

    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (name) patch.fullName = name;
    if (phone) patch.phone = phone;
    if (email !== undefined) patch.email = email || undefined;
    if (address !== undefined) patch.address = address || undefined;
    await ctx.db.patch(args.submissionId, patch);

    // تحديث لقطة الطلبات غير المغلقة حتى لا يوجَّه عميل إلى رقم قديم.
    const open = await ctx.db
      .query("contactRequests")
      .withIndex("by_submission", (q) => q.eq("submissionId", args.submissionId))
      .order("desc")
      .take(60);
    let patched = 0;
    for (const r of open) {
      if (r.status === "closed" || r.status === "declined") continue;
      const snap: Record<string, unknown> = {};
      if (name) snap.advertiserName = name;
      if (phone) snap.advertiserPhone = phone;
      if (email !== undefined) snap.advertiserEmail = email || undefined;
      if (address !== undefined) snap.advertiserAddress = address || undefined;
      if (Object.keys(snap).length === 0) continue;
      snap.updatedAt = Date.now();
      snap.notes = [
        ...(r.notes ?? []),
        {
          at: Date.now(),
          by: user.name || "الإدارة",
          text: "تم تصحيح بيانات الناشر في هذا الطلب من مركز إدارة الإعلانات والعروض.",
        },
      ].slice(-40);
      await ctx.db.patch(r._id, snap);
      patched += 1;
    }

    return { ok: true, updatedRequests: patched };
  },
});

/** تسجيل توجيه العميل إلى الناشر (يُستدعى بعد فتح واتساب الناشر بالرسالة الجاهزة). */
export const markForwarded = mutation({
  args: {
    token: v.string(),
    requestId: v.id("contactRequests"),
    method: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.requestId);
    if (!row) throw new ConvexError("الطلب غير موجود");
    const now = Date.now();
    const actor = user.name || "الإدارة";
    await ctx.db.patch(args.requestId, {
      status: "linked",
      linkedAt: now,
      linkedBy: actor,
      handledBy: actor,
      linkMethod: args.method ?? "whatsapp",
      updatedAt: now,
      notes: [
        ...(row.notes ?? []),
        {
          at: now,
          by: actor,
          status: "linked",
          text:
            args.note ??
            "تم توجيه العميل إلى جهة النشر الرئيسية برسالة واتساب تحمل بياناته كاملة وطلب الإعلان.",
        },
      ].slice(-40),
    });
    return { ok: true };
  },
});

/** رد الإدارة على العميل (يُخزَّن في سجل الطلب ويُسجَّل من نفّذه). */
export const replyToCustomer = mutation({
  args: { token: v.string(), requestId: v.id("contactRequests"), text: v.string() },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.requestId);
    if (!row) throw new ConvexError("الطلب غير موجود");
    const text = cleanText(args.text, 400);
    if (text.length < 2) throw new ConvexError("الرد قصير جداً");
    const now = Date.now();
    const actor = user.name || "الإدارة";
    await ctx.db.patch(args.requestId, {
      adminNote: text,
      handledBy: actor,
      updatedAt: now,
      status: row.status === "new" ? "contacted" : row.status,
      notes: [
        ...(row.notes ?? []),
        { at: now, by: actor, status: row.status === "new" ? "contacted" : row.status, text },
      ].slice(-40),
    });
    return { ok: true };
  },
});

/** يحوّل نص أرقام (مفصولة بفاصلة/شرطة) إلى قائمة أرقام موحّدة. */
function parsePhoneList(raw?: string): string[] {
  const out: string[] = [];
  for (const part of (raw ?? "").split(/[,،/\n;]+/)) {
    const digits = part.replace(/[^\d+]/g, "");
    if (digits.replace(/\D/g, "").length < 7) continue;
    const normalized = normalizeYemenPhone(digits) ?? digits;
    if (!out.includes(normalized) && out.length < 4) out.push(normalized);
  }
  return out;
}

/**
 * 📇 حفظ/تصحيح بيانات جهة النشر كاملة (الاسم، العنوان، كل الأرقام،
 * الواتساب، البريد) لأي إعلان أو عرض، مع تسجيل التصحيح في سجل التوثيق.
 * للإعلانات يُحدّث أيضاً **لقطة الطلبات المفتوحة** كي لا يُوجَّه عميل إلى
 * رقم قديم بعد التصحيح.
 */
export const savePublisher = mutation({
  args: {
    token: v.string(),
    kind: v.string(),
    id: v.string(),
    name: v.optional(v.string()),
    /** قائمة أرقام مفصولة بفواصل — تُوحّد وتُنظّف هنا */
    phones: v.optional(v.string()),
    whatsapp: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const now = Date.now();
    const actor = user.name || "الإدارة";

    const name = args.name !== undefined ? cleanText(args.name, 80) : undefined;
    const address = args.address !== undefined ? cleanText(args.address, 160) : undefined;
    const email = args.email !== undefined ? cleanText(args.email, 120) : undefined;
    const list = parsePhoneList(args.phones);
    const whatsapp = normalizeYemenPhone(args.whatsapp ?? "") ?? list[0];

    if (args.kind === "offer") {
      const doc = await ctx.db.get(args.id as Id<"offers">);
      if (!doc) throw new ConvexError("العرض غير موجود");
      const prev = doc.verification;
      await ctx.db.patch(doc._id, {
        publisher: {
          name: name || doc.publisher?.name,
          address: address ?? doc.publisher?.address,
          phones: list.length ? list : doc.publisher?.phones,
          whatsapp: whatsapp ?? doc.publisher?.whatsapp,
          email: email ?? doc.publisher?.email,
          capturedFrom: "admin_edit",
          capturedAt: now,
          evidenceUrl: doc.publisher?.evidenceUrl ?? doc.sourceUrl,
        },
        verification: {
          state: prev?.state ?? "pending",
          attempts: prev?.attempts ?? 0,
          lastContactAt: prev?.lastContactAt,
          confirmedAt: prev?.confirmedAt,
          confirmedBy: prev?.confirmedBy,
          method: prev?.method,
          note: prev?.note,
          nextCheckAt: prev?.nextCheckAt,
          graceUntil: prev?.graceUntil,
          history: pushVerificationHistory(prev?.history, {
            at: now,
            action: "publisher_corrected",
            by: actor,
            note: "حُدّثت بيانات جهة النشر من مركز الإعلانات والعروض.",
          }),
        },
      } as never);
      return { ok: true, updatedRequests: 0 };
    }

    const doc = await ctx.db.get(args.id as Id<"submissions">);
    if (!doc) throw new ConvexError("الإعلان غير موجود");
    if (!name && !address && !email && list.length === 0) {
      throw new ConvexError("أدخل بيانات جهة النشر أولاً");
    }
    const prev = doc.verification;
    const patch: Record<string, unknown> = {
      updatedAt: now,
      ...(name ? { fullName: name } : {}),
      ...(list.length ? { phone: list[0] } : {}),
      ...(email !== undefined ? { email: email || undefined } : {}),
      ...(address !== undefined ? { address: address || undefined } : {}),
      publisher: {
        name: name || doc.publisher?.name || doc.fullName,
        address: address ?? doc.publisher?.address ?? doc.address,
        phones: list.length ? list : doc.publisher?.phones,
        whatsapp: whatsapp ?? doc.publisher?.whatsapp,
        email: email ?? doc.publisher?.email,
        capturedFrom: "admin_edit",
        capturedAt: now,
        evidenceUrl: doc.publisher?.evidenceUrl ?? doc.sourceUrl,
      },
      verification: {
        state: prev?.state ?? "pending",
        attempts: prev?.attempts ?? 0,
        lastContactAt: prev?.lastContactAt,
        confirmedAt: prev?.confirmedAt,
        confirmedBy: prev?.confirmedBy,
        method: prev?.method,
        note: prev?.note,
        nextCheckAt: prev?.nextCheckAt,
        graceUntil: prev?.graceUntil,
        history: pushVerificationHistory(prev?.history, {
          at: now,
          action: "publisher_corrected",
          by: actor,
          note: "حُدّثت بيانات جهة النشر من مركز الإعلانات والعروض.",
        }),
      },
    };
    await ctx.db.patch(doc._id, patch);

    const open = await ctx.db
      .query("contactRequests")
      .withIndex("by_submission", (q) => q.eq("submissionId", doc._id))
      .order("desc")
      .take(60);
    let patched = 0;
    for (const r of open) {
      if (r.status === "closed" || r.status === "declined") continue;
      await ctx.db.patch(r._id, {
        ...(name ? { advertiserName: name } : {}),
        ...(list.length ? { advertiserPhone: list[0] } : {}),
        ...(email !== undefined ? { advertiserEmail: email || undefined } : {}),
        ...(address !== undefined ? { advertiserAddress: address || undefined } : {}),
        updatedAt: now,
        notes: [
          ...(r.notes ?? []),
          {
            at: now,
            by: actor,
            text: "تم تصحيح بيانات الناشر في هذا الطلب من مركز الإعلانات والعروض.",
          },
        ].slice(-40),
      });
      patched += 1;
    }

    return { ok: true, updatedRequests: patched };
  },
});

/**
 * ✅ تسجيل نتيجة التواصل مع جهة النشر — يبني ملف التوثيق الذي يجعل الإعلان
 * «حقيقياً ومؤكداً» أو يخفيه فوراً:
 *   contact      → تم التواصل، بانتظار التأكيد.
 *   confirm      → أكّد الناشر أن الإعلان قائم والمنتج متوفر، مع وسيلة التأكيد.
 *   unavailable  → أكّد انتهاءه/نفاد المنتج ⇒ يُوقف فوراً عن واجهة المنصة.
 *   reopen       → إعادة فتح التوثيق بعد إخفاء، مع مهلة جديدة.
 */
export const recordVerification = mutation({
  args: {
    token: v.string(),
    kind: v.string(),
    id: v.string(),
    action: v.string(),
    method: v.optional(v.string()),
    note: v.optional(v.string()),
    /** مدة إعادة التأكيد بالأيام عند confirm */
    days: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const now = Date.now();
    const actor = user.name || "الإدارة";
    const note = args.note !== undefined ? cleanText(args.note, 300) : undefined;
    const method = args.method ?? "whatsapp";

    const doc =
      args.kind === "offer"
        ? await ctx.db.get(args.id as Id<"offers">)
        : await ctx.db.get(args.id as Id<"submissions">);
    if (!doc) throw new ConvexError("العنصر غير موجود");

    const prev = doc.verification;
    const base = {
      attempts: prev?.attempts ?? 0,
      lastContactAt: prev?.lastContactAt,
      confirmedAt: prev?.confirmedAt,
      confirmedBy: prev?.confirmedBy,
      method: prev?.method,
      note: prev?.note,
      nextCheckAt: prev?.nextCheckAt,
      graceUntil: prev?.graceUntil,
      history: prev?.history,
    };
    const visibleDays = (doc as { platformVisibleDays?: number }).platformVisibleDays;
    const patch: Record<string, unknown> = {};

    if (args.action === "contact") {
      patch.verification = {
        ...base,
        state: "contacted",
        attempts: base.attempts + 1,
        lastContactAt: now,
        method,
        note: note ?? base.note,
        history: pushVerificationHistory(base.history, {
          at: now,
          action: "contacted",
          by: actor,
          method,
          note: note ?? "تم التواصل مع جهة النشر بانتظار تأكيد توفّر الإعلان.",
        }),
      };
    } else if (args.action === "confirm") {
      const days = Math.min(Math.max(Math.round(args.days ?? VERIFY_POLICY.recheckDays), 3), 180);
      patch.verification = {
        ...base,
        state: "confirmed",
        attempts: base.attempts + 1,
        lastContactAt: now,
        confirmedAt: now,
        confirmedBy: actor,
        method,
        note: note ?? base.note,
        nextCheckAt: now + days * DAY_MS,
        graceUntil: undefined,
        history: pushVerificationHistory(base.history, {
          at: now,
          action: "confirmed",
          by: actor,
          method,
          note: note ?? `أكّدت جهة النشر أن الإعلان قائم والمنتج/العرض متوفر — إعادة التأكيد بعد ${days} يوماً.`,
        }),
      };
      // إعادة إظهاره على واجهات المنصة بالمدة المعتمدة لذلك الإعلان.
      patch.platformExpiresAt = computeExpiry(visibleDays === undefined ? 30 : visibleDays, now);
    } else if (args.action === "unavailable") {
      patch.verification = {
        ...base,
        state: "unavailable",
        attempts: base.attempts + 1,
        lastContactAt: now,
        method,
        note: note ?? base.note,
        nextCheckAt: undefined,
        history: pushVerificationHistory(base.history, {
          at: now,
          action: "unavailable",
          by: actor,
          method,
          note: note ?? "أكّدت جهة النشر انتهاء الإعلان/نفاد المنتج ⇒ أُوقف عن واجهات المنصة.",
        }),
      };
      patch.platformExpiresAt = now;
    } else if (args.action === "reopen") {
      const grace = 7 * DAY_MS;
      patch.verification = {
        ...base,
        state: "pending",
        nextCheckAt: undefined,
        graceUntil: now + grace,
        history: pushVerificationHistory(base.history, {
          at: now,
          action: "reopened",
          by: actor,
          note: note ?? "أُعيد فتح التوثيق، ومُنح الإعلان مهلة جديدة للتحقق.",
        }),
      };
      patch.platformExpiresAt = now + grace;
    } else {
      throw new ConvexError("إجراء توثيق غير معروف");
    }

    if (args.kind !== "offer") patch.updatedAt = now;
    await ctx.db.patch(doc._id, patch);
    return { ok: true, state: (patch.verification as { state?: string })?.state };
  },
});

/**
 * تشغيل فحص التوثيق فوراً من داخل المركز (نفس محرك الكرون اليومي):
 * ترحيل الإعلانات القديمة، إخفاء غير الموثّق، وطلب إعادة تأكيد ما انتهى
 * موعده. زر «فحص التوثيق الآن» يستدعي هذه الدالة.
 */
export const runVerificationSweep = mutation({
  args: { token: v.string() },
  handler: async (
    ctx,
    args
  ): Promise<{ initialized: number; hidden: number; recheck: number; contacted: number; at: number }> => {
    await requireAdmin(ctx, args.token);
    return await ctx.runMutation(internal.verification.enforceDue, {});
  },
});

/** عدّاد سريع لشارة القسم في القائمة الجانبية. */
export async function promotionsBadge(ctx: QueryCtx): Promise<number> {
  const rows = await ctx.db
    .query("contactRequests")
    .withIndex("by_created")
    .order("desc")
    .take(500);
  return rows.filter((r) => r.status === "new").length;
}
