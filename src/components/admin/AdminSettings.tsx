// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useEffect, useState } from "react";
import { useAction, useMutation, useQuery } from "@/lib/backendShim";
import {
  Save,
  Smartphone,
  Share2,
  ShieldCheck,
  CheckCircle2,
  KeyRound,
  AlertTriangle,
  Fingerprint,
  RefreshCw,
  Send,
  XCircle,
  Mail,
  Power,
  FlaskConical,
} from "lucide-react";
import {
  enrollBiometric,
  disableBiometric,
  isBiometricSupported,
  isBiometricEnrolled,
} from "@/lib/biometric";
import {
  DEFAULT_WHATSAPP_CHANNEL_LINK,
  getWhatsAppChannelLink,
  publishToWhatsAppChannel,
  setWhatsAppChannelLink,
} from "@/lib/whatsappChannel";
import { ChannelKeysCard } from "./ChannelKeysCard";
import { FreePlanUsageCard } from "./FreePlanUsageCard";
import { SupabaseMirrorCard } from "./SupabaseMirrorCard";
import { api } from '@/lib/api';
import { Button, Card, Input, Label, Spinner, Textarea } from "@/components/ui";
import { ChannelPublishCard } from "@/components/admin/ChannelPublishCard";

const CONTACT_FIELDS = [
  { key: "brandName", label: "اسم المنصة" },
  { key: "brandTagline", label: "الشعار التعريفي" },
  { key: "whatsappNumber", label: "رقم واتساب المنصة (لعرضه للعملاء)" },
  { key: "phone", label: "رقم الهاتف" },
  { key: "email", label: "البريد الإلكتروني" },
  { key: "address", label: "العنوان" },
];

const SOCIAL_FIELDS = [
  { key: "facebook", label: "فيسبوك" },
  { key: "tiktok", label: "تيك توك" },
  { key: "instagram", label: "إنستغرام" },
  { key: "twitter", label: "تويتر / X" },
  { key: "linkedin", label: "لينكدإن" },
  { key: "youtube", label: "يوتيوب" },
  { key: "telegram", label: "قناة واتساب / تيليجرام" },
];

export function AdminSettings({ token }: { token: string }) {
  const settings = useQuery(api.settings.getAll, { token });
  const updateSetting = useMutation(api.settings.updateSetting);
  const ensureDefaults = useMutation(api.settings.ensureDefaults);
  const changePassword = useAction(api.users.changePasswordAction);

  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Password change form state
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwDone, setPwDone] = useState(false);

  useEffect(() => {
    if (settings) {
      const shape = Array.isArray(settings) ? { type: 'array', length: settings.length } : { type: typeof settings, keys: Object.keys(settings || {}).slice(0, 40) };
      console.info('[AdminSettings] settings.getAll shape:', shape);
      setValues(
        Object.fromEntries(
          Object.entries(settings || {})
            .filter(([, v]) => v === null || typeof v !== 'object')
            .map(([k, v]) => [k, String(v ?? "")])
        )
      );
    }
  }, [settings]);

  useEffect(() => {
    ensureDefaults().catch(() => {});
  }, [ensureDefaults]);

  async function handleSave() {
    setBusy(true);
    setSaved(false);
    try {
      for (const [key, value] of Object.entries(values)) {
        await updateSetting({ token, key, value });
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError("");
    setPwDone(false);
    if (pwNew !== pwConfirm) {
      setPwError("كلمتا المرور غير متطابقتين");
      return;
    }
    if (pwNew.length < 8) {
      setPwError("كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل");
      return;
    }
    setPwBusy(true);
    try {
      await changePassword({ token, currentPassword: pwCurrent, newPassword: pwNew });
      setPwDone(true);
      setPwCurrent("");
      setPwNew("");
      setPwConfirm("");
    } catch (err: any) {
      setPwError(err.message ?? "تعذر تغيير كلمة المرور");
    } finally {
      setPwBusy(false);
    }
  }

  if (!settings) {
    return (
      <div className="flex justify-center py-20 text-gold-400">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <FreePlanUsageCard token={token} />
      <SupabaseMirrorCard token={token} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-cream">
            <Smartphone className="h-4 w-4 text-gold-400" />
            بيانات التواصل
          </h3>
          <div className="space-y-3">
            {CONTACT_FIELDS.map((f) => (
              <div key={f.key}>
                <Label>{f.label}</Label>
                <Input
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  dir={f.key === "whatsappNumber" || f.key === "phone" ? "ltr" : "rtl"}
                  className={f.key === "whatsappNumber" || f.key === "phone" ? "text-left" : ""}
                />
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-cream">
              <Share2 className="h-4 w-4 text-gold-400" />
              روابط التواصل الاجتماعي
            </h3>
            <div className="space-y-3">
              {SOCIAL_FIELDS.map((f) => (
                <div key={f.key}>
                  <Label>{f.label}</Label>
                  <Input
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    dir="ltr"
                    className="text-left"
                    placeholder="https://"
                  />
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-cream">
              <ShieldCheck className="h-4 w-4 text-gold-400" />
              أمان الحساب
            </h3>
            <p className="text-xs leading-relaxed text-ink-300">
              بريد الإدارة: <b className="text-cream" dir="ltr">ViPYemen1@outlook.com</b>
            </p>
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                غيّر كلمة المرور الافتراضية فوراً بعد أول دخول. في حال نسيان
                كلمة المرور استخدم استعادة كلمة المرور من صفحة تسجيل الدخول.
              </p>
            </div>
            <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
              <div>
                <Label>كلمة المرور الحالية</Label>
                <Input
                  type="password"
                  value={pwCurrent}
                  onChange={(e) => setPwCurrent(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>
              <div>
                <Label>كلمة المرور الجديدة</Label>
                <Input
                  type="password"
                  value={pwNew}
                  onChange={(e) => setPwNew(e.target.value)}
                  placeholder="8 أحرف على الأقل"
                  required
                />
              </div>
              <div>
                <Label>تأكيد كلمة المرور الجديدة</Label>
                <Input
                  type="password"
                  value={pwConfirm}
                  onChange={(e) => setPwConfirm(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور"
                  required
                />
              </div>
              {pwError && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">
                  {pwError}
                </p>
              )}
              {pwDone && (
                <p className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  تم تغيير كلمة المرور بنجاح
                </p>
              )}
              <Button type="submit" variant="ghost" loading={pwBusy} className="!py-2 text-xs">
                <KeyRound className="h-4 w-4 text-gold-400" />
                تغيير كلمة المرور
              </Button>
            </form>
          </Card>
        </div>
      </div>

      <ChannelSetupCard />
      <ChannelKeysCard token={token} />

      <EmailSetupCard token={token} />

      <ChannelSwitchesCard token={token} />

      <ChannelPublishCard token={token} />

      <RemoteConfigCard token={token} />

      <BiometricCard accountName={values.brandName || "admin"} />

      <div className="flex items-center gap-3">
        <Button onClick={handleSave} loading={busy}>
          <Save className="h-4 w-4" />
          حفظ جميع الإعدادات
        </Button>
        {saved && (
          <span className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            تم الحفظ — ستنعكس التغييرات فوراً
          </span>
        )}
      </div>
    </div>
  );
}

/**
/**
 * 📧 إعداد البريد الإلكتروني — مفتاح Resend وهوية المُرسل
 *
 * تُحفظ القيم في جدول settings (مفاتيح emailProviderKey · emailFromName ·
 * emailFromAddress · emailReplyTo) فيُشغَّل نظام الحملات البريدية بلا أي متغير
 * بيئة ولا إعادة نشر.
 */
function EmailSetupCard({ token }: { token: string }) {
  const updateSetting = useMutation(api.settings.updateSetting);
  const status = useQuery(api.campaigns.getEmailStatus, { token });

  const [apiKey, setApiKey] = useState("");
  const [fromName, setFromName] = useState("");
  const [fromAddress, setFromAddress] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      if (apiKey.trim()) await updateSetting({ token, key: "emailProviderKey", value: apiKey.trim() });
      if (fromName.trim()) await updateSetting({ token, key: "emailFromName", value: fromName.trim() });
      if (fromAddress.trim()) await updateSetting({ token, key: "emailFromAddress", value: fromAddress.trim() });
      if (replyTo.trim()) await updateSetting({ token, key: "emailReplyTo", value: replyTo.trim() });
      setApiKey("");
      setMsg("تم الحفظ — قناة البريد جاهزة");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/15 text-sky-300">
          <Mail className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <h3 className="text-base font-extrabold text-cream">إعداد البريد الإلكتروني (حملات النشرة)</h3>
          <p className="text-xs text-ink-400">
            ألصق مفتاح Resend API مرة واحدة — تُرسَل الحملات البريدية آلياً بعدها من تبويب
            «الحملات البريدية» بلا أي متغير بيئة
          </p>
        </div>
        {status === undefined ? null : status.configured ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-black text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            مضبوط {status.keyPrefix}
          </span>
        ) : (
          <span className="flex shrink-0 items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-black text-amber-300">
            <AlertTriangle className="h-3 w-3" />
            غير مضبوط
          </span>
        )}
      </div>

      {status && status.configured && (
        <div className="mb-3 grid gap-2 text-[11px] sm:grid-cols-2">
          <div className="rounded-lg border border-ink-700/50 bg-ink-800/40 px-3 py-2 text-ink-200">
            <span className="text-ink-400">اسم المُرسل: </span>
            {status.fromName}
          </div>
          <div className="rounded-lg border border-ink-700/50 bg-ink-800/40 px-3 py-2 text-ink-200" dir="ltr">
            <span className="text-ink-400">From: </span>
            {status.fromAddress}
          </div>
          <div className="rounded-lg border border-ink-700/50 bg-ink-800/40 px-3 py-2 text-ink-200">
            <span className="text-ink-400">المشتركون: </span>
            {status.subscribers} نشط · {status.unsubscribed} منسحب
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <Label>مفتاح Resend API</Label>
          <Input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            dir="ltr"
            className="text-left"
            placeholder="re_… (اتركه فارغاً للإبقاء على المحفوظ)"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label>اسم المُرسل</Label>
            <Input value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder={status?.fromName || "ViP Yemen"} />
          </div>
          <div>
            <Label>بريد المُرسل (From)</Label>
            <Input value={fromAddress} onChange={(e) => setFromAddress(e.target.value)} dir="ltr" className="text-left" placeholder={status?.fromAddress || "noreply@yourdomain.com"} />
          </div>
          <div>
            <Label>الرد على (Reply-To) — اختياري</Label>
            <Input value={replyTo} onChange={(e) => setReplyTo(e.target.value)} dir="ltr" className="text-left" placeholder={status?.replyTo || "ViPYemen1@outlook.com"} />
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Button onClick={save} loading={busy} className="!py-2 text-xs">
            <Save className="h-4 w-4" />
            حفظ إعدادات البريد
          </Button>
        </div>
        {msg && (
          <p className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            {msg}
          </p>
        )}
        {err && (
          <p className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">
            <XCircle className="h-4 w-4" />
            {err}
          </p>
        )}
      </div>
    </Card>
  );
}

/**
 * 🔀 مفاتيح تشغيل/إيقاف القنوات — إيقاف يدوي آمن لكل قناة.
 *
 * القنوات الموقوفة لا تُرسل شيئاً وتظهر «متوقفة» في فحص الصحة بلا تنبيه خاطئ.
 * تُستأنف قنوات فيسبوك تلقائياً بمجرد ربط توكن صالح بنشر ممنوح.
 */
function ChannelSwitchesCard({ token }: { token: string }) {
  const switches = useQuery(api.channelPush.getChannelSwitches, { token });
  const setPaused = useMutation(api.channelPush.setChannelPaused);
  const [busy, setBusy] = useState("");

  const LABEL: Record<string, string> = {
    telegram: "تلجرام",
    telegram_channel: "تلجرام",
    whatsapp: "واتساب",
    whatsapp_group: "مجتمع/جروب واتساب",
    facebook_page: "صفحة فيسبوك",
    facebook_group: "مجموعة فيسبوك",
    platform: "إشعار داخل المنصة",
  };

  if (!switches) return null;

  const rawSwitches = switches as any;
  const channels: { channel: string; paused: boolean; reason?: string }[] = Array.isArray(rawSwitches?.channels)
    ? rawSwitches.channels
    : rawSwitches?.switches && typeof rawSwitches.switches === 'object'
      ? [{ channel: 'telegram', paused: Boolean(rawSwitches.switches.paused), reason: rawSwitches.switches.reason }]
      : [];
  console.info('[AdminSettings] channelPush.getChannelSwitches shape:', {
    keys: Object.keys(rawSwitches || {}),
    channelsIsArray: Array.isArray(rawSwitches?.channels),
  });

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold-500/40 bg-gold-500/15 text-gold-300">
          <Power className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <h3 className="text-base font-extrabold text-cream">مفاتيح القنوات (تشغيل / إيقاف)</h3>
          <p className="text-xs text-ink-400">
            أوقف أي قناة مؤقتاً بضغطة — مثلاً فيسبوك حتى تحدّث التوكن — وتبقى القنوات
            الأخرى تنشر طبيعياً. قنوات فيسبوك تعود وحدها عند ربط توكن صالح.
          </p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {channels.map((c) => (
          <div key={c.channel} className="flex items-center justify-between gap-3 rounded-lg border border-ink-700/50 bg-ink-800/40 px-3 py-2.5">
            <div>
              <p className="text-xs font-black text-cream">{LABEL[c.channel] ?? c.channel}</p>
              <p className={`text-[10px] font-bold ${c.paused ? "text-amber-300" : "text-emerald-300"}`}>
                {c.paused ? c.reason || "متوقفة" : "تعمل"}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!c.paused}
              disabled={busy === c.channel}
              onClick={async () => {
                setBusy(c.channel);
                try {
                  await setPaused({ token, channel: c.channel, paused: !c.paused });
                } finally {
                  setBusy("");
                }
              }}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${c.paused ? "bg-ink-600" : "bg-emerald-500"}`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-cream transition-all ${c.paused ? "right-0.5" : "right-[1.375rem]"}`}
              />
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}

/**
 * 🔗 ربط فيسبوك بتوكن طويل الأجل
 *
 * الوضع «تبديل» يأخذ توكن Graph API Explorer القصير + معرّف التطبيق وسرّه،
 * ويبدله بتوكن مستخدم طويل الأجل (٦٠ يوماً) ثم يستخرج توكن الصفحة الذي لا
 * ينتهي — ويحفظ المفاتيح ليتم تجديدها آلياً قبل انتهائها.
 */


function ChannelSetupCard() {
  const getSetup = useAction(api.channels.getChannelSetup);
  const [setup, setSetup] = useState<{ telegram: boolean; whatsapp: boolean; facebook: boolean; facebookGroup: boolean; _diag?: Record<string, unknown> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getSetup()
      .then((s) => { if (live) { setSetup(s); setError(null); } })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[ChannelSetup] Action failed:", msg);
        if (live) { setSetup({ telegram: false, whatsapp: false, facebook: false, facebookGroup: false }); setError(msg); }
      });
    return () => {
      live = false;
    };
  }, [getSetup]);

  const channels = [
    {
      key: "telegram" as const,
      name: "تيليجرام @vipyemen77",
      ready: setup?.telegram ?? false,
      vars: "TELEGRAM_BOT_TOKEN + TELEGRAM_CHANNEL_ID",
      hint: "بوت @vipyemen_bot → قناة @vipyemen77",
    },
    {
      key: "whatsapp" as const,
      name: "واتساب (Cloud API)",
      ready: setup?.whatsapp ?? false,
      vars: "WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_BROADCAST_TO",
      hint: "توكن واتساب أعمال، معرّف الرقم، وأرقام البث المستهدفة",
    },
    {
      key: "facebook" as const,
      name: "فيسبوك — صفحة VIP YEMEN",
      ready: setup?.facebook ?? false,
      vars: "FACEBOOK_ACCESS_TOKEN + FACEBOOK_PAGE_ID",
      hint: "صفحة vipyemen1 — نشر تلقائي بالصور والنص",
    },
    {
      key: "facebookGroup" as const,
      name: "فيسبوك — جروب VIP YEMEN",
      ready: setup?.facebookGroup ?? false,
      vars: "FACEBOOK_ACCESS_TOKEN + FACEBOOK_GROUP_ID",
      hint: "جروب 346010664332427 — نشر تلقائي بالنص والرابط",
    },
  ];

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold-500/30 bg-gold-500/10 text-gold-300">
          <Send className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-cream">النشر التلقائي للقنوات</h3>
          <p className="text-xs text-ink-400">
            كل إعلان أو عرض أو منشور يُنشر من لوحة التحكم يُرسل تلقائياً إلى قنوات المنصة
          </p>
        </div>
      </div>
      {error && (
        <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
          <p className="text-[11px] font-bold text-red-300">⚠️ خطأ في الاتصال بالخادم:</p>
          <p className="mt-1 text-[10px] text-red-400" dir="ltr">{error}</p>
          <p className="mt-1 text-[10px] text-ink-400">تأكد من أن المتصفح مسجّل الدخول كمدير.</p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {channels.map((c) => (
          <div
            key={c.key}
            className={`rounded-xl border p-3 ${
              c.ready ? "border-emerald-500/30 bg-emerald-500/5" : "border-ink-600/60 bg-ink-800/40"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-cream">{c.name}</span>
              {setup === null ? (
                <Spinner className="h-4 w-4 text-gold-400" />
              ) : c.ready ? (
                <span className="flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  مضبوط — يُنشر تلقائياً
                </span>
              ) : (
                <span className="flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-black text-amber-300">
                  <XCircle className="h-3 w-3" />
                  غير مضبوط
                </span>
              )}
            </div>
            <p className="mt-2 text-[10px] font-bold text-ink-400" dir="ltr" style={{ textAlign: "right" }}>
              {c.vars}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-300">{c.hint}</p>
          </div>
        ))}
      </div>
      {setup?._diag && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[10px] font-bold text-ink-400 hover:text-cream">
            🔍 معلومات التشخيص (اضغط للفتح)
          </summary>
          <div className="mt-2 rounded-lg border border-ink-600/50 bg-ink-950/40 p-3 text-[10px] leading-relaxed text-ink-300" dir="ltr">
            <pre className="whitespace-pre-wrap">{JSON.stringify(setup._diag, null, 2)}</pre>
            {setup._diag && !(setup._diag as Record<string, unknown>).fbTokenPresent && (
              <p className="mt-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[10px] font-bold text-amber-200">
                ❌ FACEBOOK_ACCESS_TOKEN غير موجود في بيئة backend الإنتاجية.<br/>
                أضفه في: Production → Settings → Environment Variables<br/>
                (وليس Development → Environment Variables)
              </p>
            )}
            {setup._diag && !!(setup._diag as Record<string, unknown>).fbTokenPresent && (
              <p className="mt-2 rounded border border-emerald-500/30 bg-emerald-500/10 p-2 text-[10px] font-bold text-emerald-200">
                ✅ التوكن موجود ومُحمَّل من: {String((setup._diag as Record<string, unknown>).fbTokenSource)}
              </p>
            )}
          </div>
        </details>
      )}
      <div className="mt-3 space-y-2">
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
          <p className="text-[11px] font-bold text-amber-200">
            ⚠️ مهم: المتغيرات يجب أن تكون على بيئة <b>Production</b> وليس <b>Development</b>
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-amber-300/80">
            1. افتح <b className="text-cream">dashboard.backend.dev</b> → مشروع VIPYemen<br/>
            2. في الشريط العلوي اختر <b className="text-cream">Production</b> (وليس Development)<br/>
            3. اذهب إلى <b className="text-cream">Settings → Environment Variables</b><br/>
            4. أضف: <code className="text-[9px] text-cream" dir="ltr">FACEBOOK_ACCESS_TOKEN</code>
          </p>
        </div>
        <p className="rounded-lg border border-ink-600/50 bg-ink-950/40 p-3 text-[11px] leading-relaxed text-ink-300">
          بدون مفاتيح تبقى المنصة تعمل بالكامل وتنشر الإعلانات على الواجهة، وعند ضبط المفاتيح
          يبدأ النشر التلقائي للقنوات فوراً — مع زر «إعادة نشر للقنوات» على كل عنصر منشور.
        </p>
      </div>
    </Card>
  );
}

function BiometricCard({ accountName }: { accountName: string }) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [enrolled, setEnrolled] = useState(isBiometricEnrolled());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    isBiometricSupported()
      .then(setSupported)
      .catch(() => setSupported(false));
  }, []);

  async function handleEnroll() {
    setBusy(true);
    setMsg("");
    const ok = await enrollBiometric(accountName);
    setBusy(false);
    if (ok) {
      setEnrolled(true);
      setMsg("تم التفعيل — ستُطلب البصمة أو الوجه عند كل دخول للوحة التحكم");
    } else {
      setMsg("تعذّر التفعيل — تأكد من تسجيل بصمتك/وجهك في إعدادات الجهاز");
    }
  }

  function handleDisable() {
    disableBiometric();
    setEnrolled(false);
    setMsg("تم إلغاء التأمين بالبصمة");
  }

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold-500/30 bg-gold-500/10 text-gold-300">
          <Fingerprint className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-cream">التأمين بالبصمة والوجه</h3>
          <p className="text-xs text-ink-400">
            حماية حيوية حقيقية عبر مستشعر الجهاز (بصمة / بصمة الوجه) لفتح لوحة التحكم
          </p>
        </div>
      </div>
      {supported === false ? (
        <p className="rounded-lg border border-ink-600/50 bg-ink-800/60 p-3 text-xs leading-relaxed text-ink-300">
          هذا الجهاز لا يدعم التحقق الحيوي — افتح لوحة التحكم من هاتف يدعم البصمة (WebAuthn على الويب، BiometricPrompt داخل التطبيق).
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {enrolled ? (
            <>
              <span className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-black text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                مُفعّل على هذا الجهاز
              </span>
              <Button variant="ghost" onClick={handleDisable} className="!py-2 text-xs">
                إلغاء التفعيل
              </Button>
            </>
          ) : (
            <Button onClick={handleEnroll} loading={busy} className="!py-2 text-xs">
              <Fingerprint className="h-4 w-4" />
              تفعيل التأمين بالبصمة
            </Button>
          )}
        </div>
      )}
      {msg && <p className="mt-3 text-xs leading-relaxed text-gold-300">{msg}</p>}
    </Card>
  );
}
export function RemoteConfigCard({ token }: { token: string }) {
  const rows = useQuery((api as any).remoteConfig.getAll, { token });
  const update = useMutation((api as any).remoteConfig.update);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function save(key: string) {
    setBusy(true);
    setMsg("");
    try {
      let vj: any = undefined;
      if (draft.trim()) vj = JSON.parse(draft);
      await update({ token, key, valueJson: vj });
      setEditing(null);
      setDraft("");
      setMsg("تم الحفظ — سيُطبَّق على التطبيق خلال <5 ثوانٍ");
    } catch (e: any) {
      setMsg(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(key: string, current: boolean) {
    setBusy(true);
    setMsg("");
    try {
      await update({ token, key, isActive: !current });
      setMsg("تم التحديث");
    } catch (e: any) {
      setMsg(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <h3 className="mb-3 text-sm font-extrabold text-cream">Remote Config (OTA/flags)</h3>
      <p className="mb-3 text-xs text-ink-300">التطبيق يقرأ هذه القيم عند البدء وفي كل 5 ثوانٍ — تغيير is_active/value_json ينعكس بدون إعادة تثبيت.</p>
      <div className="space-y-2">
        {(Array.isArray(rows) ? rows : []).map((r: any) => (
          <div key={r.key} className="rounded-lg border border-ink-700/50 bg-ink-800/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-cream">{r.key}</span>
              <button
                type="button"
                onClick={() => toggle(r.key, r.is_active)}
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.is_active ? "bg-emerald-500/20 text-emerald-300" : "bg-ink-600 text-ink-300"}`}
              >
                {r.is_active ? "active" : "inactive"}
              </button>
            </div>
            <pre className="mt-1 overflow-x-auto text-[10px] text-ink-300">{JSON.stringify(r.value_json)}</pre>
            {editing === r.key ? (
              <div className="mt-2 space-y-2">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder='{"enabled":true}'
                  className="w-full rounded border border-ink-600 bg-ink-900 p-2 text-[11px] text-cream"
                  rows={3}
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => save(r.key)} disabled={busy} className="rounded bg-gold-500 px-3 py-1 text-[11px] font-bold text-ink-900">
                    حفظ
                  </button>
                  <button type="button" onClick={() => { setEditing(null); setDraft(""); }} className="rounded border border-ink-600 px-3 py-1 text-[11px] text-ink-300">
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => { setEditing(r.key); setDraft(JSON.stringify(r.value_json)); }}
                className="mt-2 text-[11px] text-gold-300"
              >
                تعديل value_json
              </button>
            )}
          </div>
        ))}
      </div>
      {msg && <p className="mt-3 text-xs text-gold-300">{msg}</p>}
    </Card>
  );
}
