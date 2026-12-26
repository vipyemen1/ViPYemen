// ViP Yemen — job source parsers and job gate helpers (v6.34.0).
// Pure functions: no network, no DB. Safe to unit test offline.
// Sources:
//  - HR Yemen (yemenhr.com): server HTML, no working sitemap (HTTP 500).
//  - Bab Al-Yemen (al-yemen.com): official structured text export /jobs/llms-full.txt.
//  - UN jobs via ReliefWeb: official API/RSS — requires an approved appname.
import { publishGate, type PublishGateResult, str } from "./quality.ts";

export type JobItem = {
  source: "yemenhr" | "al-yemen" | "un-reliefweb";
  externalId: string;
  sourceUrl: string;
  title: string;
  organization: string;
  city: string;
  workType: string;
  deadline: string | null; // ISO date YYYY-MM-DD
  applyUrl: string;
  description: string;
  postedAt?: string | null;
};

export type JobGateResult = {
  ok: boolean;
  missing: string[];
  publish: PublishGateResult;
  expired: boolean;
  dedupeKey: string;
};

const AR_DIACRITICS = /[\u064B-\u0652\u0640]/g;

export function normalizeAr(v: any): string {
  return str(v)
    .replace(AR_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const ORG_SUFFIX = /\b(organization|organisation|foundation|for development|for relief|for humanitarian|ngo|inc|ltd|llc|group|company|co\.?)\b/gi;
const ORG_SUFFIX_AR = /(منظمة|مؤسسة|جمعية|شركة|مكتب|برنامج|صندوق|هيئة|المركز|مركز)\s*$/;

export function normalizeOrganization(v: any): string {
  let s = normalizeAr(v)
    .replace(/[()\[\].,،؛;:"'’\-–—/\\]/g, " ")
    .replace(ORG_SUFFIX, " ")
    .replace(ORG_SUFFIX_AR, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

/** Same job = same normalized title + same normalized organization (any source). */
export function jobDedupeKey(job: { title?: any; organization?: any; company?: any }): string {
  const org = job.organization ?? job.company ?? "";
  return `${normalizeAr(job.title)}|${normalizeOrganization(org)}`;
}

const GENERIC_CITIES = new Set(["", "اليمن", "yemen", "الجمهورية اليمنية", "متعدد المدن", "multiple cities", "remote", "عن بعد", "عن بُعد"]);

const YEMEN_HINTS = /(اليمن|yemen|صنعاء|sanaa|sana'a|عدن|aden|تعز|taiz|ta'izz|الحديدة|hodeidah|hodiedah|حجة|hajjah|إب|ibb|ذمار|dhamar|المكلا|mukalla|حضرموت|hadramout|hadramawt|مأرب|marib|صعدة|saada|لحج|lahj|الضالع|dhale|أبين|abyan|شبوة|shabwah|المهرة|mahrah|الجوف|jawf|ريمة|raymah|سقطرى|socotra|سيئون|sayun|عتق|ataq|زنجبار|zinjibar|بيحان|bayhan|مخا|mokha|يريم|yarim|رداع|rada'a|harib|حريب|باجل|bajil|بيت الفقيه|bayt al-faqih)/i;
const REMOTE_HINT = /(remote|home[- ]based|homebased|work from home|عن بعد|عن بُعد|من المنزل)/i;

export function isJobRelevantToYemen(location: any, title: any = "", description: any = ""): boolean {
  const loc = str(location).trim();
  if (YEMEN_HINTS.test(loc)) return true;
  if (REMOTE_HINT.test(loc)) return true;
  // For remote roles the body usually says whether Yemen-based applicants are eligible.
  if (REMOTE_HINT.test(`${str(title)} ${str(description)}`) && YEMEN_HINTS.test(`${str(title)} ${str(description)}`)) return true;
  return false;
}

/** Parse "2027-01-02", "02 Jan, 27", "2 January 2027", "02/01/2027" to YYYY-MM-DD. */
export function parseDeadline(raw: any): string | null {
  const s = str(raw).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return isValidYmd(+m[1], +m[2], +m[3]) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  const months: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  };
  // 02 Jan, 27 / 2 January 2027 / Jan 2, 2027
  m = s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4}|\d{2})(?!\d)/);
  if (m) {
    const d = +m[1], mo = months[m[2].toLowerCase().slice(0, 4)] || months[m[2].toLowerCase().slice(0, 3)];
    let y = +m[3]; if (y < 100) y += 2000;
    if (mo && isValidYmd(y, mo, d)) return ymd(y, mo, d);
  }
  m = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) {
    const mo = months[m[1].toLowerCase().slice(0, 4)] || months[m[1].toLowerCase().slice(0, 3)];
    const d = +m[2], y = +m[3];
    if (mo && isValidYmd(y, mo, d)) return ymd(y, mo, d);
  }
  m = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/);
  if (m) {
    const d = +m[1], mo = +m[2], y = +m[3];
    if (isValidYmd(y, mo, d)) return ymd(y, mo, d);
  }
  return null;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (!(y >= 2000 && y <= 2100)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function isJobExpired(deadline: string | null | undefined, now = new Date()): boolean {
  if (!deadline) return false;
  const today = now.toISOString().slice(0, 10);
  return deadline < today;
}

function decodeEntities(v: string): string {
  return v
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
}

export function stripHtml(html: any): string {
  return decodeEntities(str(html).replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/p>|<\/li>|<\/div>|<\/h\d>/gi, "\n").replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

/**
 * Official structured export: https://al-yemen.com/jobs/llms-full.txt
 * Block format:
 * ### Title
 * - Company: X
 * - Location: عدن
 * - Type: عقد
 * - Deadline: 2026-12-30
 * - Summary: ...
 * - Apply: https://yemenhr.com/jobs/...
 * - Page: https://al-yemen.com/jobs/.../
 */
export function parseBabYemenLlms(text: string): JobItem[] {
  const out: JobItem[] = [];
  const blocks = str(text).split(/\n---+\n/);
  for (const block of blocks) {
    const titleM = block.match(/^###\s+(.+)$/m);
    if (!titleM) continue;
    const field = (name: string) => {
      const m = block.match(new RegExp(`^-\\s*${name}\\s*:\\s*(.+)$`, "mi"));
      return m ? m[1].trim() : "";
    };
    const page = field("Page");
    const apply = field("Apply");
    if (!/^https?:\/\//i.test(page)) continue;
    const idM = page.match(/-([0-9a-f]{8})\/?$/) || page.match(/\/([^/]+)\/?$/);
    out.push({
      source: "al-yemen",
      externalId: idM ? idM[1] : page,
      sourceUrl: page,
      title: titleM[1].trim(),
      organization: field("Company"),
      city: field("Location"),
      workType: field("Type"),
      deadline: parseDeadline(field("Deadline")),
      applyUrl: /^https?:\/\//i.test(apply) ? apply : page,
      description: field("Summary"),
    });
  }
  return out;
}

/** HR Yemen public job list page: unique job URLs in page order. */
export function parseYemenHrList(html: string, base = "https://yemenhr.com/jobs"): string[] {
  const h = str(html);
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /href=["']([^"']*\/jobs\/[a-z0-9][a-z0-9\-]*-[0-9a-f]{8})\/?["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(h))) {
    let u = m[1].replace(/&amp;/g, "&");
    if (u.startsWith("/")) u = "https://yemenhr.com" + u;
    if (!/^https:\/\/yemenhr\.com\/jobs\/[^/?#]+\/?$/i.test(u)) continue;
    u = u.replace(/\/$/, "");
    if (u === "https://yemenhr.com/jobs") continue;
    if (u.endsWith("/jobs")) continue;
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

/** HR Yemen job page (server HTML). URL looks like https://yemenhr.com/jobs/<slug>-<hash>. */
export function parseYemenHrHtml(html: string, url: string): JobItem | null {
  const h = str(html);
  if (!h) return null;
  const titleTag = decodeEntities((h.match(/<title>([^<]+)<\/title>/i) || [])[1] || "").trim();
  const h1 = stripHtml((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "");
  let title = h1 || titleTag.replace(/\s*\|\s*Yemen HR.*$/i, "").replace(/\s+at\s+.+$/i, "").trim();
  let org = "";
  const atM = titleTag.match(/^(.+?)\s+at\s+(.+?)\s*\|\s*Yemen HR/i);
  if (atM) { title = h1 || atM[1].trim(); org = atM[2].trim(); }
  const descHtml = (h.match(/class="job-description-container[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || "";
  const description = stripHtml(descHtml);
  const text = decodeEntities(h.replace(/<[^>]+>/g, " ")).replace(/\u00a0/g, " ").replace(/\s+/g, " ");
  const locM = text.match(/(?:Duty station|Location|المدينة|مكان العمل)\s*:?\s*([^\n]{2,80}?)(?:\s{2,}|Reports to|Contract|Deadline|Application deadline|Reports|$)/i);
  let city = locM ? locM[1].trim() : "";
  if (!city) {
    const cityM = text.match(/\b(Sanaa|Aden|Taiz|Hodeidah|Hajjah|Ibb|Dhamar|Mukalla|Marib|Saada|Lahj|Abyan|Shabwah|Al Mahrah|Socotra|Amran|Al Jawf|Raymah|Al Dhale'e|Al Bayda|Hadramout)\b[^,.]{0,30}/i);
    city = cityM ? cityM[0].trim() : "";
  }
  // Remove trailing governorate noise to keep the city/area readable.
  city = city.replace(/,?\s*(Yemen|اليمن)\s*$/i, "").trim();
  // v6.39.0: reject noisy navigation text ("Hajjah (14) Jobs in Aden (12)...").
  if (/jobs in|وظائف في|\(\d+\)/i.test(city) || city.length > 60) city = "";
  if (!city) {
    const cityM2 = text.match(/\b(Sanaa|Aden|Taiz|Hodeidah|Hajjah|Ibb|Dhamar|Mukalla|Marib|Saada|Lahj|Abyan|Shabwah|Al Mahrah|Socotra|Amran|Al Jawf|Raymah|Al Dhale'e|Al Bayda|Hadramout)\b[^,.]{0,30}/i);
    city = cityM2 ? cityM2[0].trim() : "";
  }
  const dlM = text.match(/(?:Deadline|Application deadline|آخر موعد[^:]*)\s*:?\s*([0-9]{1,2}\s+[A-Za-z]{3,9}\.?,?\s+[0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}|[A-Za-z]{3,9}\s+[0-9]{1,2},?\s+[0-9]{4})/i);
  const deadline = parseDeadline(dlM ? dlM[1] : "");
  const typeM = text.match(/(?:Contract|Job Type|نوع الدوام|Employment Type)\s*:?\s*([^\n]{2,60}?)(?:\s{2,}|Vacancies|Expected start|Application deadline|Duration|$)/i);
  const workType = typeM ? typeM[1].trim() : "";
  const companyM = text.match(/About\s+([A-Z][A-Za-z0-9&.\- ]{2,60}?)(?:\s{2,}|\.|,|$)/);
  if (!org && companyM) org = companyM[1].trim();
  if (!title || !/^https?:\/\//i.test(url)) return null;
  const idM = url.match(/-([0-9a-f]{8})\/?$/) || url.match(/\/jobs\/([^/?#]+)/);
  return {
    source: "yemenhr",
    externalId: idM ? idM[1] : url,
    sourceUrl: url,
    title,
    organization: org,
    city,
    workType,
    deadline,
    applyUrl: url,
    description,
  };
}

/**
 * ReliefWeb jobs API/RSS item (UN and humanitarian jobs). Only fields allowed by
 * the source terms are kept: title, organization, location, deadline, apply link
 * and a short factual summary. Full body text is intentionally NOT republished.
 */
export function parseReliefWebJob(raw: any): JobItem | null {
  const title = str(raw?.title).trim();
  const url = str(raw?.url || raw?.link).trim();
  if (!title || !/^https?:\/\//i.test(url)) return null;
  const org = str(raw?.source?.name || raw?.["source.name"] || raw?.source || "").trim();
  let locs = Array.isArray(raw?.city) ? raw.city.map((c: any) => c?.name).filter(Boolean).join(", ") : str(raw?.city || "");
  if (!locs) locs = Array.isArray(raw?.country) ? raw.country.map((c: any) => c?.name).filter(Boolean).join(", ") : str(raw?.country || raw?.location);
  let summary = str(raw?.summary || raw?.["description"] || "").trim();
  if (!summary) summary = stripHtml(raw?.["body-html"] || raw?.description || "").slice(0, 280);
  summary = stripHtml(summary).replace(/\s+/g, " ").trim().slice(0, 320);
  const closing = str(raw?.["date.closing"] || raw?.date?.closing || raw?.closing || raw?.deadline || "");
  const deadline = closing ? (parseDeadline(closing.length >= 10 ? closing.slice(0, 10) : closing) || parseDeadline(closing)) : null;
  // A country-only location is generic. Use a Yemeni city named in the job text when present.
  if (GENERIC_CITIES.has(normalizeAr(locs))) {
    const hay = `${title} ${locs} ${summary}`;
    const cm = hay.match(/\b(Sana'a|Sanaa|Aden|Taiz|Hodeidah|Hajjah|Ibb|Dhamar|Mukalla|Marib|Saada|Lahj|Abyan|Shabwah|Al Mahrah|Socotra|Amran|Al Jawf|Raymah|Al Dhale'e|Al Bayda|Hadramout)\b/i);
    if (cm) locs = cm[1];
  }
  const id = str(raw?.id || raw?.guid || url);
  return {
    source: "un-reliefweb",
    externalId: id,
    sourceUrl: url,
    title,
    organization: org,
    city: locs,
    workType: str(raw?.["career-category"]?.[0]?.name || raw?.type || ""),
    deadline,
    applyUrl: str(raw?.["url"] || raw?.link || url),
    description: summary,
  };
}

/** Required job fields before the shared publish gate is even considered. */
export function jobMissing(job: JobItem, now = new Date()): string[] {
  const missing: string[] = [];
  if (!str(job.title).trim()) missing.push("المسمى الوظيفي مفقود");
  if (!str(job.organization).trim()) missing.push("الجهة مفقودة");
  if (GENERIC_CITIES.has(normalizeAr(job.city))) missing.push("المدينة مفقودة");
  if (!/^https?:\/\//i.test(str(job.applyUrl))) missing.push("رابط التقديم مفقود");
  if (!job.deadline) missing.push("آخر موعد للتقديم مفقود");
  else if (isJobExpired(job.deadline, now)) missing.push("انتهى آخر موعد للتقديم");
  return missing;
}

/**
 * Dedicated job gate (v6.39.0): no price and no image required. Requires title,
 * organization, city, deadline (not expired), apply URL, short summary (40+
 * chars) and no duplicate. Title may be English; summary is Arabic for publish.
 */
export function jobPublishGate(job: JobItem, opts?: { duplicatePublished?: boolean; duplicateAcrossSources?: boolean; now?: Date }): JobGateResult {
  const now = opts?.now || new Date();
  const expired = isJobExpired(job.deadline, now);
  const missing = jobMissing(job, now);
  const dup = Boolean(opts?.duplicatePublished || opts?.duplicateAcrossSources);
  const desc = str(job.description).trim();
  const checks: Array<{ key: string; ok: boolean; reason?: string }> = [
    { key: "title", ok: str(job.title).trim().length >= 2, reason: "المسمى الوظيفي مفقود" },
    { key: "organization", ok: str(job.organization).trim().length >= 2, reason: "الجهة مفقودة" },
    { key: "city", ok: !GENERIC_CITIES.has(normalizeAr(job.city)), reason: "المدينة مفقودة" },
    { key: "applyUrl", ok: /^https?:\/\//i.test(str(job.applyUrl)), reason: "رابط التقديم مفقود" },
    { key: "deadline", ok: Boolean(job.deadline) && !expired, reason: !job.deadline ? "آخر موعد للتقديم مفقود" : "انتهى آخر موعد للتقديم" },
    { key: "description", ok: desc.length >= 40, reason: "الوصف أقصر من 40 حرفاً" },
    { key: "duplicate", ok: !dup, reason: "مكرر لمنشور قائم" },
  ];
  const gateReasons = checks.filter((c) => !c.ok && c.reason).map((c) => c.reason!);
  const reasons = [...new Set([...gateReasons, ...missing])];
  const publish = {
    ok: reasons.length === 0 && !expired,
    checks: checks.map((c) => ({ key: c.key, label: c.key, ok: c.ok, detail: c.ok ? "ok" : c.reason })),
    reasons,
  } as unknown as PublishGateResult;
  return { ok: reasons.length === 0 && !expired, missing, publish, expired, dedupeKey: jobDedupeKey(job) };
}

/** Unified Telegram post for a published, gate-passing job. */
export function buildJobTelegramMessage(job: JobItem, listingUrl: string): string {
  const lines = [
    "💼 وظيفة جديدة | ViP Yemen",
    `المسمى: ${job.title}`,
    `الجهة: ${job.organization || "غير محددة"}`,
    `المدينة: ${job.city || "غير محددة"}`,
    `آخر موعد: ${job.deadline || "غير محدد"}`,
    `الإعلان في منصتنا: ${listingUrl}`,
    `رابط التقديم: ${job.applyUrl}`,
  ];
  return lines.join("\n");
}
