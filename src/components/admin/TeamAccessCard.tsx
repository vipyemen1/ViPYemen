// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
/**
 * 👥 حسابات الفريق (بصمات دخول إضافية)
 *
 * تتيح للإدارة إنشاء حساب فرعي من داخل لوحة التحكم ليتمكن صاحبه من الدخول
 * ومتابعة الصلاحيات المحدودة التي يحددها لها المسؤول:
 *  • editor — تحرير ومتابعة الأقسام المسموح بها
 *  • viewer — مشاهدة فقط (بلا أي تعديل)
 *
 * الأمان:
 *  • كل العمليات تمر عبر أكشنز تتطلب جلسة مسؤول فعلاً (requireAdminInternal).
 *  • التجزئة PBKDF2 تجري في الأكشن (تتجاوز سقف الثانية للمعاملات).
 *  • حساب الإدارة الرئيسي غير قابل للحذف أو تغيير صلاحياته من هنا.
 */
import { useState } from "react";
import { useAction, useQuery } from "@/lib/backendShim";
import { UserPlus, Trash2, KeyRound, ShieldCheck, Fingerprint } from "lucide-react";
import { api } from '@/lib/api';
import { Button, Card, Input, Label } from "@/components/ui";
import { useLang } from "@/lib/i18n";

type EditorRow = { _id: string; email: string; name: string; createdAt: number };

export function TeamAccessCard({ token }: { token: string }) {
  const { lang } = useLang();
  const editors = useQuery(api.users.listEditorsQuery, {}) as EditorRow[] | undefined;
  const addEditor = useAction(api.users.addEditorAction);
  const removeEditor = useAction(api.users.removeEditorAction);
  const resetPassword = useAction(api.users.resetEditorPasswordAction);
  const changeRole = useAction(api.users.changeEditorRoleAction);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("viewer");
  const [busy, setBusy] = useState<"" | "add" | string>("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);

  async function handleAdd() {
    setBusy("add");
    setMsg(null);
    try {
      const res = await addEditor({ token, email, password });
      if (res.ok) {
        setMsg({
          ok: true,
          text: L(
            `تم إنشاء حساب ${email} بصلاحية ${role === "editor" ? "تحرير" : "مشاهدة"} — يسجّل الدخول بنفس البريد وكلمة المرور.`,
            `Created ${email} with ${role} access — signs in with that email and password.`,
          ),
        });
        setEmail("");
        setPassword("");
      } else {
        setMsg({ ok: false, text: res.reason ?? L("تعذّر إنشاء الحساب", "Could not create account") });
      }
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleRemove(row: EditorRow) {
    if (!confirm(L(`حذف الحساب ${row.email}؟`, `Delete account ${row.email}?`))) return;
    setBusy(row._id);
    setMsg(null);
    try {
      const res = await removeEditor({ token, email: row.email });
      setMsg(
        res.ok
          ? { ok: true, text: L(`تم حذف ${row.email}.`, `Deleted ${row.email}.`) }
          : { ok: false, text: res.reason ?? L("تعذّر الحذف", "Delete failed") },
      );
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleReset(row: EditorRow) {
    const next = prompt(
      L(
        `كلمة مرور جديدة لـ ${row.email} (8 أحرف على الأقل):`,
        `New password for ${row.email} (min 8 chars):`,
      ),
    );
    if (!next) return;
    setBusy(row._id);
    setMsg(null);
    try {
      const res = await resetPassword({ token, email: row.email, newPassword: next });
      setMsg(
        res.ok
          ? { ok: true, text: L(`تم تحديث كلمة مرور ${row.email}.`, `Password updated for ${row.email}.`) }
          : { ok: false, text: res.reason ?? L("تعذّر التحديث", "Update failed") },
      );
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleRole(row: EditorRow, nextRole: "editor" | "viewer") {
    setBusy(row._id);
    setMsg(null);
    try {
      const res = await changeRole({ token, email: row.email, role: nextRole });
      setMsg(
        res.ok
          ? {
              ok: true,
              text: L(
                `صلاحيات ${row.email}: ${nextRole === "editor" ? "تحرير" : "مشاهدة"}.`,
                `${row.email} is now ${nextRole}.`,
              ),
            }
          : { ok: false, text: res.reason ?? L("تعذّر تغيير الصلاحية", "Role update failed") },
      );
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center gap-2">
        <Fingerprint className="h-5 w-5 text-gold-400" />
        <h3 className="text-base font-black text-cream">
          {L("حسابات الفريق (بصمات دخول إضافية)", "Team accounts (extra sign-ins)")}
        </h3>
      </div>
      <p className="mb-4 text-xs leading-relaxed text-ink-300">
        {L(
          "أنشئ حساباً لموظف آخر ليدخل لوحة التحكم ويتابع صلاحيات محدودة كما تحدّدها: «محرّر» للتحرير أو «مشاهد» للمشاهدة فقط. كل عملية هنا تتطلب جلسة مسؤول موثّقة.",
          "Create an account for another person to sign in with limited permissions you define: editor or viewer. Every action here requires a verified admin session.",
        )}
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <Label>{L("البريد الإلكتروني", "Email")}</Label>
          <Input
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </div>
        <div className="sm:col-span-1">
          <Label>{L("كلمة المرور الأولية", "Initial password")}</Label>
          <Input
            type="text"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>
        <div className="sm:col-span-1">
          <Label>{L("الصلاحية", "Role")}</Label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as "editor" | "viewer")}
            className="h-10 w-full rounded-lg border border-ink-600/60 bg-ink-900 px-3 text-sm font-bold text-cream outline-none focus:border-gold-500/60"
          >
            <option value="viewer">{L("مشاهد (مشاهدة فقط)", "Viewer (read-only)")}</option>
            <option value="editor">{L("محرّر (تحرير ومتابعة)", "Editor")}</option>
          </select>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Button onClick={handleAdd} disabled={busy !== "" || !email || password.length < 8}>
          <UserPlus className="h-4 w-4" />
          {busy === "add" ? L("جارٍ الإنشاء…", "Creating…") : L("إضافة الحساب", "Add account")}
        </Button>
        {password.length > 0 && password.length < 8 && (
          <span className="text-[11px] font-bold text-rose-400">
            {L("8 أحرف على الأقل", "Min 8 characters")}
          </span>
        )}
      </div>

      {msg && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs font-bold ${
            msg.ok
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-300"
          }`}
          dir="auto"
        >
          {msg.text}
        </div>
      )}

      <div className="mt-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black text-ink-300">
          <ShieldCheck className="h-4 w-4 text-gold-400" />
          {L("الحسابات الموجودة", "Existing accounts")}
        </div>
        {(editors ?? []).length === 0 ? (
          <p className="text-xs text-ink-400">
            {L("لا توجد حسابات فرعية بعد — الإدارة الرئيسة تُدار من الحساب الأساسي.", "No sub-accounts yet — the primary admin account manages everything.")}
          </p>
        ) : (
          (editors ?? []).map((row) => (
            <div
              key={row._id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-600/60 bg-ink-900/60 px-3 py-2"
            >
              <div className="min-w-0">
                <p dir="ltr" className="truncate text-xs font-black text-cream">
                  {row.email}
                </p>
                <p className="text-[11px] text-ink-400">{row.name}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => handleRole(row, "editor")}
                  disabled={busy === row._id}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-black text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50"
                >
                  {L("محرّر", "Editor")}
                </button>
                <button
                  onClick={() => handleRole(row, "viewer")}
                  disabled={busy === row._id}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] font-black text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
                >
                  {L("مشاهد", "Viewer")}
                </button>
                <button
                  onClick={() => handleReset(row)}
                  disabled={busy === row._id}
                  className="inline-flex items-center gap-1 rounded-lg border border-ink-600 px-2 py-1 text-[11px] font-black text-ink-200 transition hover:text-gold-300 disabled:opacity-50"
                >
                  <KeyRound className="h-3 w-3" />
                  {L("كلمة مرور", "Password")}
                </button>
                <button
                  onClick={() => handleRemove(row)}
                  disabled={busy === row._id}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2 py-1 text-[11px] font-black text-rose-300 transition hover:bg-rose-500/10 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  {L("حذف", "Delete")}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
