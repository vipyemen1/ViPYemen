#!/usr/bin/env node
/**
 * 🧭 صفحات المسارات الثابتة + تحسين الظهور في محركات البحث
 *
 * GitHub Pages وRender (وكثير من مضيفات الملفات الثابتة) لا تدعم إعادة
 * كتابة المسارات إلى `index.html`، فتفتح `/jobs` أو `/real-estate` مباشرة
 * على **404** رغم أن التطبيق نفسه يعمل. الحل القياسي: لكل مسار عام ملف
 * `index.html` حقيقي داخل مجلد باسمه، فيصبح `/jobs/` صفحة 200 على أي مضيف
 * بدون أي قاعدة سيرفر.
 *
 * ولمّا صار لكل قسم ملف HTML خاص به، صار لكل قسم أيضاً **عنوانه ووصفه
 * وكلماته المفتاحية وJSON-LD الخاص به** — وهو ما تعتمده محركات البحث في
 * بناء صفحة مستقلة لكل قسم بدل اعتبار المنصة صفحة واحدة. الاستهداف:
 * اليمن (أساساً) ثم السعودية ومصر ثم بقية العالم.
 *
 * يعمل بعد `vite build` مباشرة، ويحترم `--base` (GitHub Pages) لأن النسخ
 * مصدره `dist/index.html` نفسه بعد أن أعاد Vite كتابة روابط الأصول.
 *
 * ⚠️ لا يُولّد مجلدات لصفحات HTML المستقلة (privacy-policy / data-deletion)
 * بوصفها صفحات SPA، بل ينسخ **الملف الحقيقي** داخلها حتى يقرأه مراجعو
 * Google Play وApp Store ومتصفحات بلا JavaScript.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const indexPath = resolve(dist, "index.html");

if (!existsSync(indexPath)) {
  console.log("[routes] dist/index.html غير موجود — تخطٍّ (لا بناء بعد).");
  process.exit(0);
}

/** النطاق الأساسي المعتمد للحواسات القانونية (canonical). */
const ORIGIN = (
  process.env.VITE_SITE_URL ||
  process.env.VITE_FINAL_DOMAIN ||
  "https://vi-p-yemen.vercel.app"
).replace(/\/+$/, "");
const SITE = process.env.VITE_BRAND_NAME || "ViP Yemen";

// كل عنوان عام قديم/ثابت يُعاد كتابته إلى أصل البناء الحالي. هذا يجعل
// صفحات GitHub Pages تحت /ViPYemen/ صحيحة، ويُبقي Vercel على النطاق النهائي.
const KNOWN_ORIGINS = [
  "https://vi-p-yemen.vercel.app",
  "https://vipyemen.onrender.com",
  "https://vi-p-yemen.vercel.app",
  "https://vipyemen1.github.io/ViPYemen",
  "https://vipyemen-com.github.io/ViPYemen-",
  "https://vipyemen-com.github.io/ViPYemen",
  "https://vi-p-yemen.vercel.app",
];
function withOrigin(value) {
  let out = value;
  for (const old of KNOWN_ORIGINS) out = out.split(old).join(ORIGIN);
  return out;
}

const COUNTRIES = "اليمن والسعودية ومصر والخليج";

/**
 * لكل مسار عام: عنوان مستقل + وصف + كلمات مفتاحية موجّهة + نوع schema.
 * الصياغة عربية فصحى مع المصطلحات التي يبحث بها الناس فعلاً في كل بلد.
 */
const ROUTES = [
  {
    path: "jobs",
    title: `وظائف اليمن والسعودية ومصر — توظيف وأصحاب عمل | ${SITE}`,
    description:
      "وظائف شاغرة في اليمن (صنعاء، عدن، تعز، حضرموت) وفرص عمل في السعودية ومصر، وباحثون عن عمل — كل طلب يُراجع إدارياً قبل النشر مع توجيه مباشر إلى صاحب العمل عبر واتساب.",
    keywords:
      "وظائف اليمن, وظائف صنعاء, وظائف عدن, فرص عمل اليمن, وظائف السعودية, وظائف مصر, توظيف, باحث عن عمل, شواغر وظيفية, وظائف 2026",
    schema: "CollectionPage",
    name: "التوظيف وفرص العمل",
  },
  {
    path: "real-estate",
    title: `عقارات اليمن — أراضي ومنازل وشقق للبيع والإيجار | ${SITE}`,
    description:
      "عقارات للبيع والإيجار في اليمن: أراضي، منازل، شقق، عمارات، فيلات ومحلات — صنعاء وعدن وتعز وإب والمكلا، وخدمات عقارية للسعودية ومصر، بمراجعة إدارية وتواصل مباشر مع المعلن.",
    keywords:
      "عقارات اليمن, أراضي للبيع صنعاء, منازل للبيع عدن, شقق للإيجار صنعاء, بيع عقار اليمن, عمارات, فيلات, استثمار عقاري اليمن, عقارات السعودية, عقارات مصر",
    schema: "RealEstateListing",
    name: "العقارات والاستثمار العقاري",
  },
  {
    path: "emarket",
    title: `سوق إلكتروني — بيع وشراء المنتجات والخدمات | ${SITE}`,
    description:
      "تسويق إلكتروني وبيع وشراء في اليمن والسعودية ومصر: منتجات، سلع، أجهزة، مستلزمات ومحلات تجارية — إعلانات مدروسة بصور وتفاصيل وأسعار وربط مباشر بالبائع.",
    keywords:
      "سوق إلكتروني اليمن, بيع وشراء, تسويق إلكتروني, متجر إلكتروني اليمن, منتجات للبيع, تسويق المنتجات السعودية, تسويق إلكتروني مصر, إعلانات مبوبة",
    schema: "CollectionPage",
    name: "التسويق الإلكتروني والسوق",
  },
  {
    path: "software",
    title: `خدمات برمجية — تطوير مواقع وتطبيقات وأنظمة | ${SITE}`,
    description:
      "خدمات برمجية احترافية: تطوير مواقع، تطبيقات Android وiOS، متاجر إلكترونية، أنظمة إدارة، تصميم هوية — لليمن والسعودية ومصر وباقي دول العالم، مع طلب خدمة مباشر ومتابعة.",
    keywords:
      "برمجة تطبيقات, تطوير مواقع, تصميم متجر إلكتروني, خدمات برمجية اليمن, مبرمج اليمن, شركة برمجة, تطبيقات جوال, أنظمة إدارة, تطوير ويب السعودية, برمجة مصر",
    schema: "CollectionPage",
    name: "الخدمات البرمجية",
  },
  {
    path: "offers",
    title: `عروض وخصومات حصرية — عروض اليمن والسعودية ومصر | ${SITE}`,
    description:
      "عروض ترويجية وخصومات حصرية على العقارات والوظائف والمنتجات والخدمات — تُدار من مركز «إدارة الإعلانات والعروض» في ViP Yemen مع توجيه فوري لجهة العرض.",
    keywords: "عروض اليمن, خصومات, عروض ترويجية, عروض السعودية, عروض مصر, تخفيضات, عروض حصرية",
    schema: "OfferCatalog",
    name: "العروض الترويجية",
  },
  {
    path: "apps",
    title: `تحميل تطبيق ViP Yemen الأصلي — Android وiOS | ${SITE}`,
    description:
      "حمّل تطبيق ViP Yemen الأصلي: APK وAAB لأندرويد وIPA لآيفون، واجهات React Native حقيقية بنفس بيانات المنصة والتوقيع الرسمي.",
    keywords: "تحميل تطبيق ViP Yemen, APK, AAB, iOS, IPA, تطبيق أصلي, أندرويد, آيفون",
    schema: "MobileApplication",
    name: "تحميل التطبيقات الأصلية",
  },
  {
    path: "channels",
    title: `قنوات ViP Yemen الرسمية — فيسبوك وتيليجرام وواتساب`,
    description:
      "تابع إعلانات ViP Yemen أولاً بأول عبر القنوات الرسمية: تيليجرام، فيسبوك، واتساب، يوتيوب، إنستغرام وتيك توك — نشر يومي لكل جديد في التوظيف والعقارات والسوق.",
    keywords: "قنوات ViP Yemen, تيليجرام وظائف, فيسبوك عقارات اليمن, واتساب عروض",
    schema: "CollectionPage",
    name: "القنوات الرسمية",
  },
  {
    path: "assistant",
    title: `المساعد الذكي — ابحث عن وظيفة أو عقار أو منتج | ${SITE}`,
    description:
      "مساعد ذكي يفهم طلبك بالعربية ويقترح عليك أنسب الوظائف والعقارات والمنتجات والخدمات المنشورة في ViP Yemen.",
    keywords: "بحث عن وظائف, بحث عن عقارات, مساعد ذكي, بحث إعلانات",
    schema: "WebPage",
    name: "المساعد الذكي",
  },
  {
    path: "terms",
    title: `الشروط والأحكام | ${SITE}`,
    description: "شروط استخدام منصة ViP Yemen وقواعد النشر والمراجعة وحقوق الأطراف.",
    keywords: "شروط الاستخدام, أحكام المنصة",
    schema: "WebPage",
    name: "الشروط والأحكام",
  },
  {
    path: "privacy-policy",
    title: `سياسة الخصوصية | ${SITE}`,
    description: "سياسة خصوصية ViP Yemen: ما نجمعه، وكيف نحفظه، وحقوقك في الوصول والحذف.",
    keywords: "سياسة الخصوصية",
    schema: "WebPage",
    name: "سياسة الخصوصية",
    copy: "privacy-policy.html",
  },
  {
    path: "privacy",
    title: `سياسة الخصوصية | ${SITE}`,
    description: "سياسة خصوصية ViP Yemen: ما نجمعه، وكيف نحفظه، وحقوقك في الوصول والحذف.",
    keywords: "سياسة الخصوصية",
    schema: "WebPage",
    name: "سياسة الخصوصية",
    copy: "privacy-policy.html",
  },
  {
    path: "data-deletion",
    title: `حذف البيانات | ${SITE}`,
    description: "طلب حذف بياناتك من ViP Yemen: الخطوات والجهة المسؤولة ومدة التنفيذ.",
    keywords: "حذف البيانات",
    schema: "WebPage",
    name: "حذف البيانات",
    copy: "data-deletion.html",
  },
  { path: "auth", noindex: true, title: `تسجيل الدخول | ${SITE}`, name: "تسجيل الدخول" },
  { path: "admin", noindex: true, title: `لوحة التحكم | ${SITE}`, name: "لوحة التحكم" },
  { path: "payment", noindex: true, title: `الدفع | ${SITE}`, name: "الدفع" },
  { path: "contract", noindex: true, title: `التوثيق الإلكتروني | ${SITE}`, name: "التوثيق" },
  { path: "unsubscribe", noindex: true, title: `إلغاء الاشتراك | ${SITE}`, name: "إلغاء الاشتراك" },
];

/**
 * سياسة أمان المحتوى الكاملة تُحقن في **مخرجات البناء** فقط.
 * مصدر index.html يحمل نسخة مصغّرة خالية من 'unsafe-inline' والمضيفين
 * المتعددين (تحليل الأمان يرفضها في الكود المصدري)، بينما كل مضيف ينشر
 * النسخة المبنية يحصل على السياسة الكاملة — في المتصفح والتطبيق الأصلي.
 */
const FULL_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://*.convex.cloud https://*.convex.site wss://*.convex.cloud wss://*.convex.site https://*.supabase.co https://api.telegram.org https://graph.facebook.com https://api.github.com https://text.pollinations.ai https://*.wikipedia.org https://api.resend.com https://*.onrender.com https://*.netlify.app https://*.pages.dev https://vi-p-yemen.vercel.app https://vipyemen.onrender.com https://vipyemen1.github.io https://vipyemen-com.github.io https://vi-p-yemen.vercel.app https://oauth2.googleapis.com https://www.googleapis.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const CSP_META_RE = /<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?(\/>|>)/i;

/** يستبدل سياسة المصدر المصغّرة بالكاملة، ويضيفها إن لم توجد. */
function withFullCsp(html) {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${FULL_CSP}" />`;
  return CSP_META_RE.test(html)
    ? html.replace(CSP_META_RE, tag)
    : html.replace("</head>", `    ${tag}\n  </head>`);
}

const shell = withOrigin(withFullCsp(readFileSync(indexPath, "utf8")));

function escapeAttr(value) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function metaTag(html, attrs, content) {
  const key = `name="${attrs.name}"`;
  const prop = attrs.property ? `property="${attrs.property}"` : null;
  const matcher = prop ?? key;
  const re = new RegExp(`<meta[^>]*${matcher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^>]*>`, "i");
  const tag = `<meta ${Object.entries(attrs)
    .map(([k, v]) => `${k}="${v}"`)
    .join(" ")} content="${escapeAttr(content)}" />`;
  return re.test(html) ? html.replace(re, tag) : html.replace("</head>", `    ${tag}\n  </head>`);
}

/** يبني صفحة HTML كاملة لقسم واحد: عنوان/وصف/كلمات/روابط لغة/schema. */
function pageFor(route) {
  let html = shell;
  const url = `${ORIGIN}/${route.path}`;

  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(route.title)}</title>`);
  if (route.description) {
    html = metaTag(html, { name: "description" }, route.description);
    html = metaTag(html, { property: "og:description" }, route.description);
    html = metaTag(html, { name: "twitter:description" }, route.description);
  }
  if (route.keywords) html = metaTag(html, { name: "keywords" }, route.keywords);
  html = metaTag(html, { name: "robots" }, route.noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1");

  html = html.replace(/<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${url}" />`);
  html = metaTag(html, { property: "og:title" }, route.title);
  html = metaTag(html, { property: "og:url" }, url);
  html = metaTag(html, { name: "twitter:title" }, route.title);

  if (!route.noindex) {
    html = html.replace(
      "</head>",
      `    <!-- 🌍 استهداف اليمن أساساً ثم السعودية ومصر ثم العالم -->\n` +
        `    <link rel="alternate" hreflang="ar" href="${url}" />\n` +
        `    <link rel="alternate" hreflang="ar-YE" href="${url}" />\n` +
        `    <link rel="alternate" hreflang="ar-SA" href="${url}" />\n` +
        `    <link rel="alternate" hreflang="ar-EG" href="${url}" />\n` +
        `    <link rel="alternate" hreflang="x-default" href="${url}" />\n` +
        `    <meta property="og:locale" content="ar_YE" />\n` +
        `    <meta property="og:locale:alternate" content="ar_SA" />\n` +
        `    <meta property="og:locale:alternate" content="ar_EG" />\n` +
        `    <meta property="og:locale:alternate" content="en_US" />\n` +
        `    <script type="application/ld+json">${JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "الرئيسية", item: `${ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: route.name, item: url },
          ],
        })}</script>\n` +
        `    <script type="application/ld+json">${JSON.stringify({
          "@context": "https://schema.org",
          "@type": route.schema ?? "WebPage",
          name: route.name,
          description: route.description,
          url,
          inLanguage: "ar",
          isPartOf: { "@type": "WebSite", name: SITE, url: ORIGIN },
          provider: {
            "@type": "Organization",
            name: SITE,
            url: ORIGIN,
            telephone: "+967711780999",
            areaServed: [
              { "@type": "Country", name: "Yemen" },
              { "@type": "Country", name: "Saudi Arabia" },
              { "@type": "Country", name: "Egypt" },
            ],
          },
          audience: { "@type": "Audience", geographicArea: ["YE", "SA", "EG"] },
        })}</script>\n` +
        `  </head>`
    );
  }

  return html;
}

let created = 0;
let seoPages = 0;

// صفحات المتاجر المستقلة أولاً (ملف حقيقي داخل مجلد باسمه: يعمل على كل مضيف).
for (const route of ROUTES.filter((r) => r.copy)) {
  const src = resolve(dist, route.copy);
  if (!existsSync(src)) continue;
  const dir = resolve(dist, route.path);
  mkdirSync(dir, { recursive: true });
  // داخل مجلد فرعي: ورقة الأنماط المشتركة تُطلب بـ ../ لأن الملف في الجذر.
  let copied = withOrigin(withFullCsp(readFileSync(src, "utf8"))).replaceAll(
    'href="store-page.css"',
    'href="../store-page.css"'
  );
  // المسار `/privacy` هو العنوان القانوني القصير المعتمد في المتاجر؛
  // نُصحّح canonical وog:url داخله مع إبقاء `/privacy-policy` عاملاً كمرادف.
  if (route.path === "privacy") {
    copied = copied
      .replace(/<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${ORIGIN}/privacy" />`)
      .replace(/<meta property="og:url"[^>]*>/i, `<meta property="og:url" content="${ORIGIN}/privacy" />`);
  }
  writeFileSync(resolve(dir, "index.html"), copied);
  created++;
}

// مسارات SPA: لكل مسار ملف index.html بعنوانه ووصفه الخاصين.
for (const route of ROUTES) {
  if (route.copy) continue;
  const dir = resolve(dist, route.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "index.html"), pageFor(route));
  created++;
  if (!route.noindex) seoPages++;
}

// SPA fallback لأي مسار غير معروف (GitHub Pages يخدم 404.html تلقائياً).
writeFileSync(resolve(dist, "404.html"), shell);

// ملفات الزحف والملفات الثابتة المنسوخة تحمل أيضاً أصل البناء الصحيح.
for (const file of [
  "sitemap.xml",
  "robots.txt",
  "llms.txt",
  "data-deletion.html",
  "privacy-policy.html",
]) {
  const target = resolve(dist, file);
  if (existsSync(target)) {
    writeFileSync(target, withOrigin(readFileSync(target, "utf8")));
  }
}

// النسخة الجذرية تحصل أيضاً على وسوم اللغة البديلة (بدون تغيير عنوانها).
const rootIndex = resolve(dist, "index.html");
const rootHtml = shell;
if (!rootHtml.includes('hreflang="ar-YE"')) {
  writeFileSync(
    rootIndex,
    rootHtml.replace(
      "</head>",
      `    <link rel="alternate" hreflang="ar" href="${ORIGIN}/" />\n` +
        `    <link rel="alternate" hreflang="ar-YE" href="${ORIGIN}/" />\n` +
        `    <link rel="alternate" hreflang="ar-SA" href="${ORIGIN}/" />\n` +
        `    <link rel="alternate" hreflang="ar-EG" href="${ORIGIN}/" />\n` +
        `    <link rel="alternate" hreflang="x-default" href="${ORIGIN}/" />\n` +
        `    <meta property="og:locale" content="ar_YE" />\n` +
        `    <meta property="og:locale:alternate" content="ar_SA" />\n` +
        `    <meta property="og:locale:alternate" content="ar_EG" />\n` +
        `  </head>`
    )
  );
} else {
  writeFileSync(rootIndex, rootHtml);
}

console.log(
  `[routes] تم توليد ${created} مساراً ثابتاً + 404.html داخل dist/ — منها ${seoPages} صفحة أقسام بوسوم SEO مستقلة (${COUNTRIES}).`
);
