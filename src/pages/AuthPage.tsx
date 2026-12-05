// @ts-nocheck — V6.28.0 Supabase migration (runtime-safe shim)
import { useEffect, useMemo, useState } from "react";
import { useAction, useQuery } from "@/lib/backendShim";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  KeyRound,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { api } from '@/lib/api';
import { Button, Card, Input, Label } from "@/components/ui";
import { LogoMark } from "@/components/Logo";
import { getAdminToken, setAdminToken } from "@/lib/backend";
import { useLang } from "@/lib/i18n";

/**
 * رسالة خطأ عربية موثوقة من أي استدعاء خادم: بيانات backendError أولاً (وهي
 * الرسالة الحقيقية)، ثم رسائل الخطأ الودّية، وأخيراً بديل واضح بدل نصّ
 * الخادم التقني («Server Error / Request ID / Called […]») الذي كان يظهر
 * مشوّحاً على شاشة الدخول دون أي معنى للمستخدم.
 */
function authErrorMessage(err: unknown, fallback: string): string {
  const e = err as { data?: unknown; message?: unknown } | null | undefined;
  const data = e?.data;
  if (typeof data === "string" && data.trim()) return data.trim();
  if (data !== undefined && data !== null) {
    try {
      const text = JSON.stringify(data);
      if (text && text !== "{}") return text;
    } catch {
      /* بيانات غير قابلة للتحويل — نتجاهلها وننتقل للنص */
    }
  }
  const msg = typeof e?.message === "string" ? e.message.trim() : "";
  if (msg && !/Server Error|Request ID|Called \[|backend|\[backend/i.test(msg)) {
    return msg;
  }
  return (
    fallback ||
    "تعذّر إتمام الطلب — أعد المحاولة، وإن تكرّر تواصل مع الدعم الفني للمنصة."
  );
}

export function AuthPage() {
  const { t } = useLang();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get("returnTo") || "/admin";
  const navigate = useNavigate();

  // ⚠️ الأربعة أدناه أكشنز لا معاملات: تجزئة PBKDF2 بـ 120,000 دورة تتجاوز
  // سقف الثانية الخاص بالمعاملات في backend، فتُنقل إلى الأكشنز (10 دقائق).
  const login = useAction(api.users.loginAction);
  const verifyTwoFactor = useAction(api.twoFactor.verifyLogin);
  const changePassword = useAction(api.users.changePasswordAction);
  const requestReset = useAction(api.users.requestPasswordReset);
  const resetPassword = useAction(api.users.resetPasswordAction);
  const seedAdmin = useAction(api.users.seedAdminAction);
  const adminExists = useQuery(api.users.adminExists);
  const session = useQuery(api.users.getSession, { token: getAdminToken() });

  const [mode, setMode] = useState<"login" | "reset" | "change">("login");
  const [email, setEmail] = useState("ViPYemen1@outlook.com");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [seedProblem, setSeedProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");

  const mustChange = useMemo(
    () => session?.mustChangePassword === true,
    [session]
  );

  useEffect(() => {
    if (adminExists !== false) return;
    let cancelled = false;
    // التهيئة لا تُبتلع في صمت أبداً: أي فشل (مثال: غياب متغيّر التهيئة في
    // بيئة النشر) يظهر للمستخدم برسالة عربية دقيقة قابلة للتنفيذ.
    seedAdmin()
      .then((res) => {
        if (cancelled) return;
        if (!res.ok && res.reason && res.reason !== "exists") {
          setSeedProblem(res.reason);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSeedProblem(authErrorMessage(err, "تعذّرت تهيئة حساب الإدارة تلقائياً — أعد تحميل الصفحة، وإن استمر العطل تواصل مع الدعم الفني."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [adminExists, seedAdmin]);

  useEffect(() => {
    if (session && !mustChange) navigate(returnTo, { replace: true });
  }, [session, mustChange, navigate, returnTo]);

  useEffect(() => {
    if (mustChange) setMode("change");
  }, [mustChange]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res: any = await login({ email, password });
      if (res.twoFactorRequired) {
        if (!res.challenge) throw new Error("تعذّر إنشاء جلسة التحقق الثنائي");
        setChallenge(res.challenge);
        setTwoFactorCode("");
        return;
      }
      if (!res.token) throw new Error("تعذّر إنشاء الجلسة");
      setAdminToken(res.token);
      if (res.mustChangePassword) {
        setMode("change");
      } else {
        navigate(returnTo, { replace: true });
      }
    } catch (err: any) {
      setError(authErrorMessage(err, t("loginError")));
    } finally {
      setBusy(false);
    }
  }

  async function handleTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res: any = await verifyTwoFactor({ challenge, code: twoFactorCode.trim() });
      setAdminToken(res.token);
      if (res.mustChangePassword) setMode("change");
      else navigate(returnTo, { replace: true });
    } catch (err: any) {
      setError(authErrorMessage(err, "رمز التحقق غير صحيح"));
    } finally {
      setBusy(false);
    }
  }

  async function handleChange(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError(t("passwordMismatch"));
      return;
    }
    setBusy(true);
    try {
      await changePassword({
        token: getAdminToken(),
        currentPassword: password,
        newPassword,
      });
      setSuccess(t("passwordChanged"));
      setTimeout(() => navigate(returnTo, { replace: true }), 900);
    } catch (err: any) {
      setError(authErrorMessage(err, t("passwordChangeError")));
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setDevCode(null);
    setBusy(true);
    try {
      const res: any = await requestReset({ email });
      if (res.delivered) {
        setSuccess(t("resetCodeSent"));
      } else {
        setDevCode(res.devCode);
        setSuccess(t("resetCodeFailed"));
        // سبب فشل الإرسال يُعرض فوراً (مثال: مزوّد البريد غير مهيّأ) فلا يبقى
        // سبب غامض — والرمز يبقى معروضاً على الشاشة لإتمام الاستعادة.
        if (res.reason) setError(res.reason);
      }
    } catch (err: any) {
      setError(authErrorMessage(err, t("resetCodeError")));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError(t("passwordMismatch"));
      return;
    }
    setBusy(true);
    try {
      await resetPassword({ email, code: resetCode, newPassword });
      setSuccess(t("passwordResetDone"));
      setMode("login");
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setResetCode("");
    } catch (err: any) {
      setError(authErrorMessage(err, t("resetError")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-hidden px-4 py-14">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 60% 50% at 50% 0%, rgba(212,175,55,0.12), transparent)",
        }}
      />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative w-full max-w-md"
      >
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <LogoMark className="h-16 w-16" />
          <div>
            <h1 className="text-2xl font-black text-cream">{t("adminPanel")}</h1>
            <p className="mt-1 text-xs font-semibold text-ink-300">
              {t("adminPanelSub")}
            </p>
          </div>
        </div>

        <Card className="p-6 sm:p-8">
          {mode === "change" ? (
            <>
              <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{t("mustChangePassword")}</p>
              </div>
              <form onSubmit={handleChange} className="space-y-4">
                <div>
                  <Label>{t("email")}</Label>
                  <Input value={email} disabled dir="ltr" className="text-left opacity-60" />
                </div>
                <div>
                  <Label>{t("currentPassword")} *</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                  />
                </div>
                <div>
                  <Label>{t("newPassword")} *</Label>
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t("passwordPlaceholder")}
                    required
                  />
                </div>
                <div>
                  <Label>{t("confirmNewPassword")} *</Label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t("confirmPlaceholder")}
                    required
                  />
                </div>
                {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">{error}</p>}
                <Button type="submit" loading={busy} className="w-full">
                  <ShieldCheck className="h-4 w-4" />
                  {t("saveNewPassword")}
                </Button>
              </form>
            </>
          ) : mode === "reset" ? (
            <>
              <div className="mb-5">
                <h2 className="text-base font-extrabold text-cream">{t("resetPasswordTitle")}</h2>
                <p className="mt-1 text-xs text-ink-300">{t("resetPasswordSub")}</p>
              </div>
              {!success && !devCode ? (
                <form onSubmit={handleRequestReset} className="space-y-4">
                  <div>
                    <Label>{t("email")}</Label>
                    <Input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      dir="ltr"
                      className="text-left"
                      required
                    />
                  </div>
                  {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">{error}</p>}
                  <Button type="submit" loading={busy} className="w-full">
                    <RefreshCw className="h-4 w-4" />
                    {t("sendResetCode")}
                  </Button>
                </form>
              ) : (
                <>
                  {success && (
                    <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-300">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      {success}
                    </div>
                  )}
                  {devCode && (
                    <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center">
                      <p className="text-[11px] font-bold text-amber-200">{t("resetCodeLabel")}</p>
                      <p dir="ltr" className="mt-1 text-2xl font-black tracking-[0.4em] text-amber-300">{devCode}</p>
                    </div>
                  )}
                  <form onSubmit={handleReset} className="space-y-4">
                    <div>
                      <Label>{t("resetCode")} *</Label>
                      <Input
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        dir="ltr"
                        className="text-left tracking-widest"
                        placeholder={t("resetCodePlaceholder")}
                        required
                      />
                    </div>
                    <div>
                      <Label>{t("newPassword")} *</Label>
                      <Input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder={t("passwordPlaceholder")}
                        required
                      />
                    </div>
                    <div>
                      <Label>{t("resetConfirmPassword")} *</Label>
                      <Input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={t("confirmPlaceholder")}
                        required
                      />
                    </div>
                    {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">{error}</p>}
                    <Button type="submit" loading={busy} className="w-full">
                      <KeyRound className="h-4 w-4" />
                      {t("setNewPassword")}
                    </Button>
                  </form>
                </>
              )}
            </>
          ) : (
            <>
              <div className="mb-5">
                <h2 className="text-base font-extrabold text-cream">{t("loginTitle")}</h2>
                <p className="mt-1 text-xs text-ink-300">{t("loginSub")}</p>
              </div>
              {challenge ? (
                <form onSubmit={handleTwoFactor} className="space-y-4">
                  <div className="rounded-xl border border-gold-500/30 bg-gold-500/10 p-3 text-xs leading-relaxed text-gold-200">
                    أدخل رمز التحقق المكوّن من 6 أرقام من تطبيق المصادقة (Google Authenticator / Authy).
                  </div>
                  <div>
                    <Label>رمز التحقق الثنائي *</Label>
                    <Input
                      value={twoFactorCode}
                      onChange={(e) => setTwoFactorCode(e.target.value.replace(/[^A-Za-z0-9-]/g, "").slice(0, 12))}
                      dir="ltr"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      className="text-center tracking-[0.5em]"
                      placeholder="000000"
                      required
                    />
                  </div>
                  {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">{error}</p>}
                  <Button type="submit" loading={busy} className="w-full">
                    <ShieldCheck className="h-4 w-4" /> تحقق ودخول
                  </Button>
                  <button
                    type="button"
                    onClick={() => { setChallenge(""); setError(""); }}
                    className="mx-auto block text-xs font-bold text-ink-400 hover:text-gold-300"
                  >
                    العودة لتسجيل الدخول
                  </button>
                </form>
              ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <Label>{t("email")}</Label>
                  <Input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    dir="ltr"
                    className="text-left"
                    required
                  />
                </div>
                <div>
                  <Label>{t("currentPassword")}</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                  />
                </div>
                {seedProblem && (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs font-bold leading-relaxed text-amber-200">
                    {seedProblem}
                  </p>
                )}
                {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">{error}</p>}
                <Button type="submit" loading={busy} className="w-full">
                  <LogIn className="h-4 w-4" />
                  {t("loginBtn")}
                </Button>
              </form>
              )}
              <button
                onClick={() => setMode("reset")}
                className="mx-auto mt-4 flex items-center gap-1.5 text-xs font-bold text-gold-400 hover:text-gold-300"
              >
                <Lock className="h-3.5 w-3.5" />
                {t("forgotPassword")}
              </button>
            </>
          )}
        </Card>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-ink-400">
          <Mail className="h-3.5 w-3.5" />
          ViPYemen1@outlook.com — {t("supportEmail")}
        </p>
      </motion.div>
    </div>
  );
}
