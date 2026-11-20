import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Apple,
  ArrowLeft,
  BadgeCheck,
  Download,
  Fingerprint,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { useLang } from "@/lib/i18n";

const REPO =
  (import.meta.env.VITE_GITHUB_REPO as string | undefined)?.trim() ||
  "vipyemen1/ViPYemen";
const RELEASE = `https://github.com/${REPO}/releases/latest`;

/**
 * أسماء ملفات الإصدار تحمل رقم النسخة (vip-yemen-native-android-v6.20.5.apk)،
 * لذلك الروابط الثابتة القديمة كانت 404. نقرأ أصول آخر إصدار من GitHub API
 * ونستخدم رابط الأصل الحقيقي، ونسقط إلى صفحة الإصدار إن تعذّر الوصول.
 */
function useReleaseDownloads() {
  const [links, setLinks] = useState<{ apk: string; aab: string; ipa: string }>({
    apk: RELEASE,
    aab: RELEASE,
    ipa: RELEASE,
  });

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((release: { assets?: Array<{ name?: string; browser_download_url?: string }> } | null) => {
        if (!alive || !Array.isArray(release?.assets)) return;
        const pick = (ext: string) =>
          release.assets!.find(
            (asset) =>
              typeof asset?.name === "string" &&
              asset.name.toLowerCase().endsWith(ext) &&
              typeof asset.browser_download_url === "string"
          )?.browser_download_url;
        setLinks({
          apk: pick(".apk") ?? RELEASE,
          aab: pick(".aab") ?? RELEASE,
          ipa: pick(".ipa") ?? RELEASE,
        });
      })
      .catch(() => {
        /* offline / rate-limited — the release page stays the fallback */
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      alive = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);

  return links;
}

const STEPS = [
  "نزّل ملف APK من الزر أعلاه.",
  "اسمح بتثبيت التطبيقات من هذا المصدر عند طلب النظام.",
  "ثبّت التطبيق وافتحه — سيستخدم نفس بيانات المنصة.",
  "عند التحديث ثبّت النسخة الجديدة فوق القديمة؛ نفس التوقيع يحفظ بياناتك.",
];

export function AppsPage() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const { apk: APK, aab: AAB, ipa: IPA } = useReleaseDownloads();

  return (
    <div className="container-app py-12 md:py-20">
      <div className="mx-auto max-w-5xl">
        <div className="text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[28px] border border-gold-500/30 bg-gold-500/10">
            <LogoMark className="h-12 w-12" />
          </div>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-bold text-emerald-300">
            <BadgeCheck className="h-4 w-4" />
            {ar ? "تطبيق أصلي — ليس غلاف ويب" : "Native app — not a web wrapper"}
          </div>
          <h1 className="mt-5 text-3xl font-black leading-tight text-cream md:text-5xl">
            {ar ? "تطبيق ViP Yemen الأصلي" : "The native ViP Yemen app"}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-ink-200 md:text-base">
            {ar
              ? "واجهات React Native أصلية، نفس بيانات Convex ونفس الحساب والتوقيع، مع تخزين محلي وعمل دون اتصال. الإدارة الكاملة تبقى على الويب."
              : "Native React Native screens, the same Convex data, package and signature, plus offline caching. Full administration stays on the web."}
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <a href={APK} className="group relative overflow-hidden rounded-3xl border border-gold-500/40 bg-gradient-to-b from-gold-500/15 to-ink-950 p-6 transition-all hover:-translate-y-1 hover:border-gold-400/70">
            <Smartphone className="h-8 w-8 text-gold-300" />
            <h2 className="mt-4 text-xl font-black text-cream">{ar ? "Android — APK" : "Android — APK"}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-300">
              {ar
                ? "تثبيت مباشر على Android 7 وأحدث (arm64 / arm32). موقّع بنفس مفتاح الإصدارات السابقة. إن ظهرت رسالة «تعذر تحليل الحزمة» فالتنزيل لم يكتمل: أعد التنزيل وتأكد من الحجم والبصمة قبل التثبيت."
                : "Direct install on Android 7+ (arm64 / arm32). Signed with the same release key. If Android reports a parse error, the download was incomplete — re-download and check the size and checksum first."}
            </p>
            <span className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gold-500 px-4 py-2 text-xs font-black text-ink-950">
              <Download className="h-4 w-4" />
              {ar ? "تحميل APK" : "Download APK"}
            </span>
          </a>

          <a href={AAB} className="group rounded-3xl border border-sky-500/30 bg-sky-500/[0.06] p-6 transition-all hover:-translate-y-1 hover:border-sky-400/60">
            <BadgeCheck className="h-8 w-8 text-sky-300" />
            <h2 className="mt-4 text-xl font-black text-cream">Android — AAB</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-300">
              {ar ? "حزمة Google Play الرسمية. جاهزة للرفع إلى Play Console." : "Official Google Play bundle, ready for Play Console."}
            </p>
            <span className="mt-5 inline-flex items-center gap-2 rounded-xl border border-sky-400/40 px-4 py-2 text-xs font-black text-sky-200">
              <Download className="h-4 w-4" />
              {ar ? "تحميل AAB" : "Download AAB"}
            </span>
          </a>

          <a href={IPA} className="group rounded-3xl border border-ink-600/60 bg-ink-900/60 p-6 transition-all hover:-translate-y-1 hover:border-gold-500/40">
            <Apple className="h-8 w-8 text-cream" />
            <h2 className="mt-4 text-xl font-black text-cream">iOS — IPA</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-300">
              {ar ? "حزمة iOS للاختبار والتوقيع. النشر في App Store يتطلب شهادة Apple وحساب المطوّر." : "iOS build for testing/signing. App Store distribution requires Apple credentials."}
            </p>
            <span className="mt-5 inline-flex items-center gap-2 rounded-xl border border-ink-500 px-4 py-2 text-xs font-black text-cream">
              <Download className="h-4 w-4" />
              {ar ? "تحميل IPA" : "Download IPA"}
            </span>
          </a>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <section className="rounded-3xl border border-ink-700/60 bg-ink-950/70 p-6">
            <h2 className="flex items-center gap-2 text-lg font-black text-gold-200">
              <ShieldCheck className="h-5 w-5" />
              {ar ? "التوقيع والأمان" : "Signing & security"}
            </h2>
            <ul className="mt-4 space-y-3 text-xs leading-relaxed text-ink-200">
              <li className="rounded-xl border border-ink-700/60 bg-ink-900/60 p-3">
                <b className="text-cream">{ar ? "الحزمة:" : "Package:"}</b> <span dir="ltr">com.vip.yemen</span>
              </li>
              <li className="rounded-xl border border-ink-700/60 bg-ink-900/60 p-3">
                <b className="text-cream">{ar ? "بصمة شهادة APK (SHA-256):" : "APK certificate SHA-256:"}</b>
                <div dir="ltr" className="mt-1 break-all font-mono text-[10px] text-gold-200">
                  FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B
                </div>
              </li>
              <li className="rounded-xl border border-ink-700/60 bg-ink-900/60 p-3">
                <b className="text-cream">{ar ? "الملكية:" : "Ownership:"}</b>{" "}
                {ar ? "المهندس علي درهم الدحان — جميع الحقوق محفوظة." : "Eng. Ali Al-Dahan — all rights reserved."}
              </li>
            </ul>
          </section>

          <section className="rounded-3xl border border-ink-700/60 bg-ink-950/70 p-6">
            <h2 className="flex items-center gap-2 text-lg font-black text-gold-200">
              <Fingerprint className="h-5 w-5" />
              {ar ? "خطوات التثبيت" : "Install steps"}
            </h2>
            <ol className="mt-4 space-y-3">
              {STEPS.map((step, index) => (
                <li key={step} className="flex items-start gap-3 text-xs leading-relaxed text-ink-200">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-[11px] font-black text-gold-300">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-gold-500/25 bg-gold-500/[0.06] px-6 py-5">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-gold-300" />
            <div>
              <p className="text-sm font-black text-cream">{ar ? "الإدارة الكاملة على الويب" : "Full admin on the web"}</p>
              <p className="text-[11px] text-ink-300">
                {ar ? "لوحة التحكم والعقود والتعاقد الإلكتروني والأرشفة في مكانها الآمن." : "Dashboard, contracts, e-signature and archive remain in the secure web admin."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={RELEASE} className="rounded-xl border border-gold-500/40 px-4 py-2 text-xs font-bold text-gold-200">
              {ar ? "كل الإصدارات" : "All releases"}
            </a>
            <Link to="/admin" className="inline-flex items-center gap-2 rounded-xl bg-gold-500 px-4 py-2 text-xs font-black text-ink-950">
              {ar ? "لوحة التحكم" : "Admin"}
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
