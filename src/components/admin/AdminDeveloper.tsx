// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@/lib/backendShim";
import { api } from '@/lib/api';
import {
  PackageOpen,
  Store,
  ShieldCheck,
  KeyRound,
  Smartphone,
  Apple,
  Save,
  Plus,
  Trash2,
  Landmark,
  Wallet,
  CheckCircle2,
} from "lucide-react";
import { Button, Input, Label } from "@/components/ui";
import { useLang } from "@/lib/i18n";
import { AdminReleases } from "./AdminReleases";
import { AdminFinance } from "./AdminFinance";
import { AdminPayments } from "./AdminPayments";
import { AdminSecureDocs } from "./AdminSecureDocs";
import { AdminSettings } from "./AdminSettings";
import {
  type AppStoreLink,
  type StorePlatform,
  isValidStoreUrl,
  normalizeAppStores,
  resolveStore,
  storeKey,
} from "../../lib/appStores";

/**
 * 👨‍💻 قسم المطور — كل ما يخص البنية التقنية والمالية والأمان في مكان واحد:
 * الإصدارات، روابط المتاجر (Android/iOS — يُفعَّل رابط iOS تلقائياً عند حفظه)،
 * النظام المالي، سندات الدفع، الخزنة، الإعدادات، وحماية البصمة.
 *
 * Developer hub: releases, store links (iOS activates automatically once the
 * App Store URL is saved), finance, payment receipts, vault, settings, biometrics.
 */

type SubTab = "releases" | "store" | "finance" | "payments" | "vault" | "settings";

function StoreLinks({ token }: { token: string }) {
  const { lang } = useLang();
  const settings = useQuery(api.settings.getAll, { token });
  const update = useMutation(api.settings.updateSetting);
  const [stores, setStores] = useState<AppStoreLink[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!settings) return;
    console.info('[AdminDeveloper] settings.getAll shape:', Array.isArray(settings) ? { type: 'array', length: settings.length } : { type: typeof settings, keys: Object.keys(settings || {}).slice(0, 40) });
    const managed = normalizeAppStores(settings.appStores);
    if (managed.length) {
      setStores(managed);
      return;
    }
    // ترحيل تلقائي من الحقلين القديمين إلى القائمة الجديدة.
    const legacy: AppStoreLink[] = [];
    const android = String(settings.androidDownloadUrl ?? "").trim();
    const ios = String(settings.iosDownloadUrl ?? "").trim();
    if (isValidStoreUrl(android)) {
      legacy.push({ id: "android", name: "APKPure", platform: "android", url: android, primary: true });
    }
    if (isValidStoreUrl(ios)) {
      legacy.push({ id: "ios", name: "App Store", platform: "ios", url: ios });
    }
    setStores(legacy);
  }, [settings]);

  function patchStore(index: number, patch: Partial<AppStoreLink>) {
    setStores((current) => current.map((store, i) => (i === index ? { ...store, ...patch } : store)));
  }

  function addStore() {
    setStores((current) => [
      ...current,
      { id: storeKey(`store-${current.length + 1}`), name: "", platform: "android", url: "" },
    ]);
  }

  function removeStore(index: number) {
    setStores((current) => normalizeAppStores(current.filter((_, i) => i !== index)));
  }

  function makePrimary(index: number) {
    setStores((current) => current.map((store, i) => ({ ...store, primary: i === index })));
  }

  async function save() {
    setError("");
    const clean = normalizeAppStores(stores);
    if (stores.some((store) => store.url.trim() && !isValidStoreUrl(store.url))) {
      setError(L("رابط غير صالح — يجب أن يبدأ بـ https:// ونطاق متجر حقيقي", "Invalid URL — must be https:// with a real store domain"));
      return;
    }
    if (stores.some((store) => store.url.trim() && !store.name.trim())) {
      setError(L("اكتب اسم المتجر لكل رابط", "Name every store that has a URL"));
      return;
    }
    setSaving(true);
    setSaved(false);
    try {
      // تُحفظ القائمة لحظياً، وتُزامَن الحقول القديمة حتى تتبعها كل الواجهات.
      await update({ token, key: "appStores", value: clean });
      await update({ token, key: "androidDownloadUrl", value: resolveStore(clean, "android")?.url ?? "" });
      await update({
        token,
        key: "iosDownloadUrl",
        value: clean.find((store) => store.platform !== "android")?.url ?? "",
      });
      setStores(clean);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : L("تعذر الحفظ", "Could not save"));
    } finally {
      setSaving(false);
    }
  }

  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const activeStores = stores.filter((store) => isValidStoreUrl(store.url));
  const primaryStore = resolveStore(activeStores, "android");

  return (
    <div className="space-y-5">
      <div className="card-surface p-6">
        <h3 className="flex items-center gap-2 text-sm font-black text-gold-300">
          <Store className="h-4 w-4" />
          {L("روابط تحميل التطبيقات — التذييل يتبعها تلقائياً", "App download links — footer follows automatically")}
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-ink-300">
          {L(
            "أضف كل متجر تنشر فيه التطبيق: الاسم، رابط تنزيل vipyemen من المتجر، والمنصة. يُحفظ فوراً ويصبح زر «التطبيقات» وتذييل الموقع والتطبيق يوجّهان إليه تلقائياً — المتجر المعلَّم «أساسي» هو أول ما يُفتح، وبقية المتاجر تبقى ظاهرة. لا يُقبل أي رابط لمستودع كود.",
            "Add every store you publish in: name, the vipyemen download URL and its platform. Saving applies instantly — the Apps button and site/app footer point to it automatically, the store marked primary opens first. Repository links are rejected."
          )}
        </p>

        <div className="mt-5 space-y-4">
          {stores.map((store, index) => (
            <div
              key={`${store.id}-${index}`}
              className={`space-y-2 rounded-xl border p-3.5 ${
                store.primary ? "border-gold-500/50 bg-gold-500/5" : "border-ink-600/60 bg-ink-950/40"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={store.name}
                  onChange={(e) => patchStore(index, { name: e.target.value, id: store.id || storeKey(e.target.value) })}
                  placeholder={L("ASM اسم المتجر", "Store name")}
                  className="!w-40"
                />
                <select
                  value={store.platform}
                  onChange={(e) => patchStore(index, { platform: e.target.value as StorePlatform })}
                  className="rounded-lg border border-ink-600/70 bg-ink-900 px-2 py-2 text-xs text-cream"
                  aria-label={L("منصة المتجر", "Store platform")}
                >
                  <option value="android">Android</option>
                  <option value="ios">iOS</option>
                  <option value="both">{L("كلتاهما", "Both")}</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink-300">
                  <input
                    type="radio"
                    name="primary-store"
                    checked={store.primary === true}
                    onChange={() => makePrimary(index)}
                  />
                  {L("أساسي", "Primary")}
                </label>
                <button
                  type="button"
                  onClick={() => removeStore(index)}
                  className="ms-auto inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-2 py-1.5 text-[11px] font-bold text-red-300 hover:bg-red-500/10"
                  aria-label={L("حذف المتجر", "Remove store")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {L("حذف", "Remove")}
                </button>
              </div>
              <Input
                dir="ltr"
                value={store.url}
                onChange={(e) => patchStore(index, { url: e.target.value })}
                placeholder="https://apkpure.com/vipyemen/com.vip.yemen/download"
              />
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={addStore}>
              <Plus className="h-4 w-4" />
              {L("إضافة متجر", "Add store")}
            </Button>
            <Button onClick={save} loading={saving}>
              <Save className="h-4 w-4" />
              {L("حفظ المتاجر", "Save stores")}
            </Button>
          </div>

          {error && <p className="text-xs font-bold text-red-400">{error}</p>}
          {saved && <p className="text-xs font-bold text-emerald-400">{L("تم الحفظ ✓ — يعمل فوراً على كل الواجهات", "Saved ✓ — live across all interfaces instantly")}</p>}

          <div className="rounded-xl border border-ink-600/60 bg-ink-950/50 p-3.5 text-[11px] leading-relaxed text-ink-400">
            <span className="font-bold text-ink-200">{L("الحالة الحالية:", "Current status:")}</span>{" "}
            {activeStores.length ? (
              <>
                {activeStores.map((store) => (
                  <span key={store.id} className="me-2">
                    {store.name} ({store.platform}){store.primary ? " ★" : ""}
                  </span>
                ))}
                · {L("زر التطبيقات →", "Apps button →")}{" "}
                <span className="font-bold text-emerald-400">{primaryStore?.name}</span>
                {!activeStores.some((store) => store.platform !== "android") && (
                  <span className="ms-2 font-bold text-amber-400">
                    {L("· iOS بانتظار رابط App Store", "· iOS waiting for the App Store URL")}
                  </span>
                )}
              </>
            ) : (
              <span className="font-bold text-amber-400">
                {L("لا متجر مضبوط — التذييل يعود إلى APKPure", "No store set — footer falls back to APKPure")}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SecurityTab() {
  const { lang } = useLang();
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const items = [
    {
      title: L("حماية لوحة التحكم بالبصمة والوجه", "Dashboard fingerprint & face protection"),
      desc: L(
        "لوحة التحكم محمية بتحقق حيوي (WebAuthn / Biometric) — عند تسجيل بصمتك على الجهاز، لا تُفتح اللوحة إلا بعد التحقق. زر «قفل بالبصمة» يمنحك قفلاً فورياً عند الابتعاد.",
        "The dashboard is protected by biometric verification (WebAuthn). Once enrolled on the device, the panel only opens after verification; the lock button gives instant protection when you step away."
      ),
      active: true,
    },
    {
      title: L("تشفير كلمات المرور PBKDF2 (120,000 تكرار)", "PBKDF2 password hashing (120,000 iterations)"),
      desc: L(
        "كلمات المرور مُجزّأة بـ PBKDF2-SHA256 مع ملح عشوائي لكل حساب — لا تُخزّن أبداً كنص صريح.",
        "Passwords are hashed with PBKDF2-SHA256 and a per-account random salt — never stored in plaintext."
      ),
      active: true,
    },
    {
      title: L("جلسات آمنة وحماية من التخمين", "Secure sessions & brute-force protection"),
      desc: L(
        "جلسات موقّعة بمدة 30 يوماً مع تتبع محاولات الدخول وقفل مؤقت عند التكرار الفاشل.",
        "Signed 30-day sessions with login-attempt tracking and temporary lockout after repeated failures."
      ),
      active: true,
    },
    {
      title: L("رؤوس أمان CSP + COOP على النطاق المباشر", "CSP + COOP security headers on the live domain"),
      desc: L(
        "سياسة أمان محتوى صارمة (بدون unsafe-inline) وسياسة Cross-Origin-Opener-Policy مع HSTS على vipyemen / Vercel.",
        "Strict Content-Security-Policy (no unsafe-inline), Cross-Origin-Opener-Policy and HSTS on the Vercel deployment."
      ),
      active: true,
    },
    {
      title: L("الخزنة — أسرار الإدارة داخل اللوحة فقط", "Vault — admin secrets inside the dashboard only"),
      desc: L(
        "مفاتيح التوقيع وFirebase وVercel تُحفظ في جدول secureDocs ولا يصل إليها أحد سوى الإدارة — لا تُرفع أبداً في المستودع.",
        "Signing keys, Firebase and Vercel secrets live in the secureDocs table — admin-only access, never committed to the repository."
      ),
      active: true,
    },
    {
      title: L("استعادة كلمة المرور عبر البريد الرسمي", "Password reset via the official email"),
      desc: L(
        "رمز استعادة من 6 أرقام يُرسل إلى ViPYemen1@outlook.com مع صلاحية زمنية واستخدام مرة واحدة.",
        "A 6-digit reset code is emailed to ViPYemen1@outlook.com with expiry and single-use enforcement."
      ),
      active: true,
    },
  ];
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.title} className="card-surface flex items-start gap-3 p-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
            <ShieldCheck className="h-4.5 w-4.5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-cream">{it.title}</h4>
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                {L("مفعّل", "Active")}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-300">{it.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminDeveloper({ token }: { token: string }) {
  const { lang } = useLang();
  const [sub, setSub] = useState<SubTab>("releases");
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);

  const SUB_TABS: { key: SubTab; label: string; icon: typeof PackageOpen }[] = [
    { key: "releases", label: L("الإصدارات والبناء", "Releases & builds"), icon: PackageOpen },
    { key: "store", label: L("روابط المتاجر", "Store links"), icon: Store },
    { key: "finance", label: L("النظام المالي", "Finance"), icon: Landmark },
    { key: "payments", label: L("سندات الدفع", "Payment receipts"), icon: Wallet },
    { key: "vault", label: L("الخزنة والأسرار", "Vault & secrets"), icon: KeyRound },
    { key: "settings", label: L("الأمان والإعدادات", "Security & settings"), icon: ShieldCheck },
  ];

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-2">
        {SUB_TABS.map((s) => (
          <button
            key={s.key}
            onClick={() => setSub(s.key)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
              sub === s.key
                ? "bg-gold-500/15 text-gold-300"
                : "border border-ink-600/60 text-ink-300 hover:text-cream"
            }`}
          >
            <s.icon className="h-3.5 w-3.5" />
            {s.label}
          </button>
        ))}
      </div>

      {sub === "releases" && <AdminReleases token={token} />}
      {sub === "store" && <StoreLinks token={token} />}
      {sub === "finance" && <AdminFinance token={token} />}
      {sub === "payments" && <AdminPayments token={token} />}
      {sub === "vault" && <AdminSecureDocs token={token} />}
      {sub === "settings" && (
        <div className="space-y-6">
          <SecurityTab />
          <AdminSettings token={token} />
        </div>
      )}
    </div>
  );
}
