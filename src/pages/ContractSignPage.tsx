// @ts-nocheck — V6.28.0 Supabase migration (runtime-safe shim)
/**
 * 📜 صفحة توقيع المستفيد العامة — تُفتح من رابط `…/contract?t=<signToken>`
 * على جهاز المستفيد أينما كان: اسم كامل + هاتف + توقيع إلكتروني + بصمة،
 * فتُصدر الوثيقة وسند الدفع للإدارة استخراجاً كملف PDF.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@/lib/backendShim";
import { Link } from "react-router-dom";
import { FileSignature, Fingerprint, Home, XCircle, CheckCircle2, ShieldCheck, ScrollText } from "lucide-react";
import { api } from '@/lib/api';
import { LogoMark } from "@/components/Logo";
import { Button, Input, Label, Spinner } from "@/components/ui";
import { SignaturePad } from "@/components/admin/ContractModal";
import { VoiceRecorder, type VoiceResult } from "@/components/admin/VoiceRecorder";
import { buildCommitmentText, serviceTypeLabel } from "@/lib/commitment";
import { createFingerprint, fallbackFingerprint, FingerprintUnavailable, type FingerprintResult } from "@/lib/fingerprint";

export function ContractSignPage() {
  const t = new URLSearchParams(window.location.search).get("t") || "";
  const doc = useQuery(api.contracts.getBySignToken, { t });
  const sign = useMutation(api.contracts.sign);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [signature, setSignature] = useState("");
  const [fingerprint, setFingerprint] = useState<FingerprintResult | null>(null);
  const [voice, setVoice] = useState<VoiceResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  // تعبئة بيانات المستفيد المحفوظة عند وصول الوثيقة.
  useEffect(() => {
    if (doc) {
      setName((prev) => prev || doc.beneficiaryName);
      setPhone((prev) => prev || doc.phone);
    }
  }, [doc?.title, doc?.beneficiaryName, doc?.phone]);

  async function captureFingerprint() {
    setError("");
    try {
      setFingerprint(await createFingerprint());
    } catch (err) {
      if (err instanceof FingerprintUnavailable) {
        setError("جهازك لا يدعم ماسح البصمة — استخدم «تأكيد بديل مسجّل».");
      } else {
        setError("لم يُؤكَّد البصمة — أعد المحاولة.");
      }
    }
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const r = await sign({
        t,
        beneficiaryName: name,
        phone,
        signature,
        signatureType: "drawn",
        voiceStorageId: voice?.storageId,
        voiceDurationMs: voice?.durationMs,
        fingerprint: fingerprint ?? undefined,
      });
      setDone(r.receiptNo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر التوقيع — أعد المحاولة.");
    } finally {
      setBusy(false);
    }
  }

  // نص الالتزام الرسمي المعبّأ — يُقرأ صوتياً اختيارياً ويُجمَّد عند التوقيع.
  const commitmentText = doc
    ? buildCommitmentText({
        beneficiaryName: name,
        amount: doc.amount,
        commission: doc.commission,
        currency: doc.currency,
        serviceType: doc.serviceType,
        title: doc.title,
      })
    : "";

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="card-surface relative w-full max-w-lg p-7">
        {/* زر خروج ثابت في كل الحالات — لا تبقى شاشة بلا مخرج */}
        <Link
          to="/"
          aria-label="الخروج إلى الصفحة الرئيسية"
          title="الخروج إلى الصفحة الرئيسية"
          className="absolute end-4 top-4 flex items-center gap-1 rounded-lg border border-ink-600/60 bg-ink-900/60 px-3 py-1.5 text-[11px] font-bold text-ink-200 transition-colors hover:border-gold-500/50 hover:text-gold-300"
        >
          <XCircle className="h-3.5 w-3.5" /> خروج
        </Link>
        <div className="text-center">
          <LogoMark className="mx-auto h-12 w-12" />
          <h1 className="mt-3 flex items-center justify-center gap-2 text-lg font-black text-cream">
            <ShieldCheck className="h-5 w-5 text-gold-400" />
            وثيقة توثيق إلكتروني بالبصمة
          </h1>
          <p className="mt-1 text-[12px] text-ink-400">منصة ViP Yemen — إثبات حق موثّق وموقّع إلكترونياً</p>
        </div>

        {doc === undefined ? (
          <div className="flex justify-center py-10 text-gold-400">
            <Spinner className="h-7 w-7" />
          </div>
        ) : !doc ? (
          <>
            <p className="mt-6 flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm font-bold text-rose-300">
              <XCircle className="h-5 w-5 shrink-0" /> رابط التوقيع غير صالح أو منتهي.
            </p>
            <Link to="/" className="btn-ghost mt-4 w-full text-xs">
              <Home className="h-4 w-4" /> العودة للصفحة الرئيسية
            </Link>
          </>
        ) : done ? (
          <>
            <p className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-sm font-bold text-emerald-300">
              <CheckCircle2 className="h-7 w-7" />
              تم التوقيع والتوثيق بالبصمة بنجاح.
              <span className="text-[13px] text-emerald-200">رقم سند الدفع: <b dir="ltr">{done}</b></span>
            </p>
            <p className="mt-4 text-center text-[12px] leading-relaxed text-ink-400">
              احتفظ برقم السند — تُراجع الإدارة التوثيق وتستخرج سند الدفع النهائي (PDF) عند التسديد.
            </p>
            <Link to="/" className="btn-ghost mt-4 w-full text-xs">
              <Home className="h-4 w-4" /> العودة للصفحة الرئيسية
            </Link>
          </>
        ) : (
          <>
            <div className="mt-5 space-y-3 rounded-xl border border-ink-700/60 p-3 text-[12px]">
              <p><span className="text-ink-400">الموضوع:</span> <b className="text-cream">{doc.title}</b></p>
              <p>
                <span className="text-ink-400">المبلغ المتفق عليه:</span>{" "}
                <b className="text-gold-300">{doc.amount} {doc.currency}</b>
                <span className="text-ink-400"> — عمولة المنصة:</span>{" "}
                <b className="text-gold-300">{doc.commission} {doc.currency}</b>
              </p>
              <p className="text-ink-400">
                بالتوقيع أدناه تُقرّ والتزاماً بتسديد المبلغ المتفق عليه كعمولة للمنصة ضمن هذه الوثيقة الموثّقة.
              </p>
            </div>

            {/* نص الالتزام الرسمي — يقرؤه المستفيد ويُجمَّد نصّه لحظة التوقيع */}
            <div className="rounded-xl border border-gold-500/30 bg-gold-500/[0.05] p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black text-gold-300">
                <ScrollText className="h-3.5 w-3.5" /> نص الالتزام الرسمي ({serviceTypeLabel(doc.serviceType)})
              </p>
              <p className="whitespace-pre-line text-[12px] leading-relaxed text-ink-200">
                {commitmentText}
              </p>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <Label>الاسم الكامل</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الثلاثي" />
              </div>
              <div>
                <Label>رقم الهاتف</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="7XXXXXXXX" />
              </div>
            </div>

            <div className="mt-3">
              <Label>التوقيع الإلكتروني ✍️</Label>
              <SignaturePad onChange={setSignature} />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant={fingerprint ? "success" : "gold"} onClick={captureFingerprint} type="button">
                <Fingerprint className="h-4 w-4" />
                {fingerprint?.mode === "webauthn" ? "تحقق الجهاز ✓" : "تأكيد الهوية الإلكتروني"}
              </Button>
                            {!fingerprint && (
                <Button variant="ghost" onClick={() => setFingerprint(fallbackFingerprint())} type="button">
                  تأكيد بديل (غير بيومتري)
                </Button>
              )}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
              المطابقة البيومترية تُجريها نواة الجهاز/نظام التشغيل محلياً عبر WebAuthn، ولا تُخزَّن صورة البصمة.
              «التأكيد البديل» لا يُعد مطابقة بيومترية حقيقية ويُسجَّل بذلك بوضوح في الوثيقة.
            </p>

            <div className="mt-3">
              <VoiceRecorder
                commitmentText={commitmentText}
                onUploaded={setVoice}
                onCleared={() => setVoice(null)}
                disabled={busy}
              />
            </div>

            {doc.status !== "draft" && (
              <p className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-[12px] font-bold text-emerald-300">
                ✅ هذه الوثيقة موقّعة سابقاً برقم سند {doc.receiptNo}.
              </p>
            )}

            {error && (
              <p className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-[12px] font-bold text-rose-300">
                <XCircle className="h-4 w-4 shrink-0" /> {error}
              </p>
            )}

            <Button
              className="mt-4 w-full"
              variant="gold"
              loading={busy}
              disabled={doc.status !== "draft"}
              onClick={submit}
            >
              <FileSignature className="h-4 w-4" /> توقيع وتأكيد بالبصمة
            </Button>

            <Link to="/" className="btn-ghost mt-3 w-full text-xs">
              <Home className="h-4 w-4" /> العودة للصفحة الرئيسية
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
