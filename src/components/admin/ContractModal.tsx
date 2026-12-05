// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
/**
 * 📜 نافذة التوثيق الإلكتروني الموثق بالبصمة — ViP Yemen
 *
 * تُفتح من «قائمة إتمام التوافق» قبل إتمام المطابقة:
 *   • خانات: الاسم الكامل · رقم الهاتف · المبلغ المتفق · عمولة المنصة.
 *   • خانة التوقيع الإلكتروني (رسم على اللوحة).
 *   • تأكيد البصمة الإلكترونية (WebAuthn) مع مسار بديل مسجَّل.
 *   • إنشاء فوري (المستفيد حاضر) أو رابط توقيع عن بُعد من جهازه.
 *   • استخراج سند الدفع PDF وتسجيل التسديد.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@/lib/backendShim";
import { Fingerprint, FileSignature, Printer, CheckCircle2, Link2, Copy, XCircle, Ban, ScrollText, Volume2, Play } from "lucide-react";
import { api } from '@/lib/api';
import { Badge, Button, Input, Label, Modal, Select } from "@/components/ui";
import { createFingerprint, fallbackFingerprint, FingerprintUnavailable, type FingerprintResult } from "@/lib/fingerprint";
import { printContractPdf, type PrintableContract } from "@/lib/contractPdf";
import { SERVICE_TYPES, buildCommitmentText, serviceTypeLabel } from "@/lib/commitment";
import { VoiceRecorder, type VoiceResult } from "./VoiceRecorder";

export type ContractRecord = PrintableContract & {
  _id: string;
  matchId?: string;
  submissionId?: string;
  signToken?: string;
  /** معرّف التسجيل الصوتي في التخزين (للاستماع من الوثيقة القائمة) */
  voiceStorageId?: string;
  /** أُرشف في النظام المالي/الإداري — يبقى قابلاً للتنزيل والاستعادة. */
  archivedAt?: number;
  archivedBy?: string;
  archiveEmailStatus?: string;
  archiveEmailAt?: number;
  archiveEmailError?: string;
};

/* ───────────────────────── خانة التوقيع الإلكتروني ───────────────────────── */

export function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#e7c66a";
    setReady(true);
  }, []);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawing.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = point(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.01, y);
    ctx.stroke();
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = point(event);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    dirty.current = true;
    onChange(canvasRef.current?.toDataURL("image/png") ?? "");
  }

  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dirty.current = false;
    onChange("");
  }

  return (
    <div>
      <div className="rounded-xl border border-dashed border-gold-500/50 bg-ink-950/60 p-1">
        <canvas
          ref={canvasRef}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          className="h-32 w-full touch-none rounded-lg"
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between">
        <span className="text-[11px] text-ink-400">{ready ? "✍️ ارسم توقيعك داخل الإطار" : "…"}</span>
        <button type="button" onClick={clear} className="text-[11px] font-bold text-rose-300 hover:text-rose-200">
          مسح التوقيع
        </button>
      </div>
    </div>
  );
}

/* ───────────────────────── نافذة التوثيق ───────────────────────── */

export function ContractModal({
  token,
  open,
  onClose,
  matchTitle,
  requestName,
  requestPhone,
  contract,
  submissionId,
}: {
  token: string;
  open: boolean;
  onClose: () => void;
  matchTitle: string;
  requestName: string;
  requestPhone: string;
  contract: ContractRecord | null;
  /** ربط التوثيق بطلب/عرض معيّن من قسم تقديم الطلب */
  submissionId?: string;
}) {
  const createContract = useMutation(api.contracts.createContract);
  const createDraft = useMutation(api.contracts.createDraft);
  const updateDraft = useMutation(api.contracts.updateDraft);
  const markPaid = useMutation(api.contracts.markPaid);
  const voidContract = useMutation(api.contracts.voidContract);
  // رابط تشغيل التسجيل الصوتي للوثيقة القائمة (يتخطّى إن لم يوجد تسجيل).
  const voiceUrl = useQuery(
    api.contracts.getVoiceUrl,
    contract && contract.voiceStorageId ? { token, id: contract._id as any } : "skip"
  );

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [commission, setCommission] = useState("");
  const [signature, setSignature] = useState("");
  const [fingerprint, setFingerprint] = useState<FingerprintResult | null>(null);
  const [serviceType, setServiceType] = useState("");
  const [voice, setVoice] = useState<VoiceResult | null>(null);
  const [remoteToken, setRemoteToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // إعادة تهيئة الحقول عند فتح النافذة على مطابقة/وثيقة جديدة.
  useEffect(() => {
    if (!open) return;
    setError("");
    setSignature("");
    setFingerprint(null);
    setVoice(null);
    setRemoteToken(null);
    setCopied(false);
    setName(contract?.beneficiaryName || requestName || "");
    setPhone(contract?.phone || requestPhone || "");
    setAmount(contract ? String(contract.amount) : "");
    setCommission(contract ? String(contract.commission) : "");
    setServiceType(contract?.serviceType || "");
  }, [open, contract?._id, matchTitle, requestName, requestPhone]);

  const amountNum = Number(amount) || 0;
  const commissionNum = Number(commission) || 0;
  // نص الالتزام المُعبّأ يُعرض للمستخدم ليقرؤه ويُجمَّد لحظة التوقيع.
  const commitmentPreview = buildCommitmentText({
    beneficiaryName: name,
    amount: amountNum,
    commission: commissionNum,
    currency: contract?.currency ?? "USD",
    serviceType,
    title: matchTitle,
  });
  const remoteLink = remoteToken
    ? `${window.location.origin}${(import.meta.env.BASE_URL || "/").replace(/\/$/, "")}/contract?t=${remoteToken}`
    : null;

  async function captureFingerprint() {
    setError("");
    try {
      setFingerprint(await createFingerprint());
    } catch (err) {
      if (err instanceof FingerprintUnavailable) {
        setError("هذا الجهاز لا يدعم ماسح البصمة — استخدم «تأكيد بديل مسجّل».");
      } else {
        setError("لم يُؤكَّد البصمة — أعد المحاولة.");
      }
    }
  }

  async function signNow() {
    setBusy(true);
    setError("");
    try {
      await createContract({
        token,
        matchId: contract?.matchId,
        submissionId: submissionId ?? contract?.submissionId,
        title: matchTitle,
        beneficiaryName: name,
        phone,
        amount: amountNum,
        commission: commissionNum,
        signature,
        signatureType: "drawn",
        serviceType: serviceType || undefined,
        voiceStorageId: voice?.storageId,
        voiceDurationMs: voice?.durationMs,
        fingerprint: fingerprint ?? undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String((err as any)?.data ?? err));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!contract) return;
    setBusy(true);
    setError("");
    try {
      await updateDraft({
        token,
        id: contract._id as any,
        title: matchTitle,
        beneficiaryName: name,
        phone,
        amount: amountNum,
        commission: commissionNum,
        serviceType: serviceType || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String((err as any)?.data ?? err));
    } finally {
      setBusy(false);
    }
  }

  async function makeRemoteLink() {
    setBusy(true);
    setError("");
    try {
      const r = await createDraft({
        token,
        matchId: contract?.matchId,
        submissionId: submissionId ?? contract?.submissionId,
        title: matchTitle,
        beneficiaryName: name,
        phone,
        amount: amountNum,
        commission: commissionNum,
        serviceType: serviceType || undefined,
      });
      setRemoteToken(r.signToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : String((err as any)?.data ?? err));
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!remoteLink) return;
    try {
      await navigator.clipboard.writeText(remoteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("انسخ الرابط يدوياً: " + remoteLink);
    }
  }

  const statusTone =
    contract?.status === "paid"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
      : contract?.status === "signed"
        ? "border-gold-500/40 bg-gold-500/10 text-gold-300"
        : contract?.status === "void"
          ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
          : "border-amber-500/40 bg-amber-500/10 text-amber-300";

  return (
    <Modal open={open} onClose={onClose} title="📜 التوثيق الإلكتروني بالبصمة" wide>
      <div className="space-y-4">
        <p className="rounded-xl border border-ink-700/60 bg-ink-900/50 p-3 text-[12px] leading-relaxed text-ink-300">
          يُستكمل هذا التوثيق داخل قائمة <b className="text-gold-300">إتمام التوافق</b> قبل إتمام المطابقة وتسليم
          المستفيد — الاسم الكامل + الهاتف + التوقيع الإلكتروني + تأكيد البصمة + المبلغ المتفق عليه
          (يلتزم بتسديده عمولة للمنصة)، ويُصدر منه <b className="text-gold-300">سند الدفع PDF</b>.
        </p>

        {contract && contract.status !== "draft" ? (
          /* ── وثيقة قائمة: عرض + إجراءات ── */
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={statusTone}>{contract.receiptNo ?? "بلا رقم"}</Badge>
              <Badge className="border-ink-600/60 bg-ink-800/60 text-ink-200">
                {contract.status === "paid" ? "مسدَّد" : contract.status === "signed" ? "موقّع بالبصمة" : contract.status === "void" ? "ملغى" : "مسودة"}
              </Badge>
            </div>
            <div className="grid gap-2 rounded-xl border border-ink-700/60 p-3 text-[12px] sm:grid-cols-2">
              <p><span className="text-ink-400">المستفيد:</span> <b className="text-cream">{contract.beneficiaryName || "—"}</b></p>
              <p><span className="text-ink-400">الهاتف:</span> <b dir="ltr" className="text-cream">{contract.phone || "—"}</b></p>
              <p><span className="text-ink-400">المبلغ المتفق:</span> <b className="text-gold-300">{contract.amount} {contract.currency}</b></p>
              <p><span className="text-ink-400">عمولة المنصة:</span> <b className="text-gold-300">{contract.commission} {contract.currency}</b></p>
            </div>
            {contract.signature && (
              <div className="rounded-xl border border-ink-700/60 p-3">
                <p className="mb-1 text-[11px] text-ink-400">التوقيع الإلكتروني (مطابق 100% لما رسمه المستفيد):</p>
                <img src={contract.signature} alt="توقيع" className="max-h-24" />
              </div>
            )}
            {contract.serviceType && (
              <p className="rounded-xl border border-ink-700/60 p-2.5 text-[12px]">
                <span className="text-ink-400">نوع الخدمة:</span>{" "}
                <b className="text-gold-300">{serviceTypeLabel(contract.serviceType)}</b>
              </p>
            )}
            {contract.commitmentText && (
              <div className="rounded-xl border border-gold-500/30 bg-gold-500/[0.05] p-3">
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black text-gold-300">
                  <ScrollText className="h-3.5 w-3.5" /> نص الالتزام المُجمَّد عند التوقيع
                </p>
                <p className="whitespace-pre-line text-[11.5px] leading-relaxed text-ink-200">
                  {contract.commitmentText}
                </p>
              </div>
            )}
            {contract.voiceStorageId && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3">
                <Volume2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span className="text-[11.5px] font-bold text-emerald-200">التزام صوتي مُسجَّل ✓</span>
                {voiceUrl ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const a = new Audio(voiceUrl);
                      void a.play();
                    }}
                  >
                    <Play className="h-4 w-4" /> استماع
                  </Button>
                ) : (
                  <span className="text-[11px] text-ink-400">…</span>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="gold" onClick={() => printContractPdf(contract)}>
                <Printer className="h-4 w-4" /> استخراج سند الدفع PDF
              </Button>
              {contract.status === "signed" && (
                <Button
                  variant="success"
                  loading={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await markPaid({ token, id: contract._id as any });
                      onClose();
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <CheckCircle2 className="h-4 w-4" /> تسجيل كمُسدَّد
                </Button>
              )}
              {contract.status !== "void" && (
                <Button
                  variant="danger"
                  onClick={async () => {
                    if (!confirm("إلغاء هذه الوثيقة نهائياً؟")) return;
                    setBusy(true);
                    try {
                      await voidContract({ token, id: contract._id as any });
                      onClose();
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Ban className="h-4 w-4" /> إلغاء الوثيقة
                </Button>
              )}
            </div>
          </>
        ) : contract && contract.status === "draft" ? (
          /* ── تعديل مسودة قبل التوقيع ── */
          <>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11.5px] leading-relaxed text-amber-200">
              ✏️ هذه مسودة لم تُوقّع بعد — يمكنك تعديل بياناتها لتناسب الخدمة المطلوبة.
              بعد توقيع المستفيد وتوثيق البصمة يُمنع التعديل نهائياً ويصبح السند سجلاً مُجمَّداً.
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>الاسم الكامل للمستفيد</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الثلاثي" />
              </div>
              <div>
                <Label>رقم الهاتف</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="7XXXXXXXX" />
              </div>
              <div>
                <Label>المبلغ المتفق عليه</Label>
                <Input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" min="0" dir="ltr" />
              </div>
              <div>
                <Label>عمولة المنصة</Label>
                <Input value={commission} onChange={(e) => setCommission(e.target.value)} type="number" min="0" dir="ltr" />
              </div>
              <div className="sm:col-span-2">
                <Label>نوع الخدمة</Label>
                <Select value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
                  <option value="">— اختر نوع الخدمة —</option>
                  {SERVICE_TYPES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="rounded-xl border border-gold-500/30 bg-gold-500/[0.05] p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black text-gold-300">
                <ScrollText className="h-3.5 w-3.5" /> معاينة نص الالتزام قبل التوقيع
              </p>
              <p className="whitespace-pre-line text-[12px] leading-relaxed text-ink-200">{commitmentPreview}</p>
            </div>
            {error && (
              <p className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-[12px] font-bold text-rose-300">
                <XCircle className="h-4 w-4 shrink-0" /> {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="gold" loading={busy} onClick={saveDraft}>
                <CheckCircle2 className="h-4 w-4" /> حفظ تعديلات المسودة
              </Button>
              <Button variant="ghost" onClick={onClose}>إغلاق</Button>
            </div>
          </>
        ) : (
          /* ── إنشاء توثيق جديد ── */
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>الاسم الكامل للمستفيد</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الثلاثي" />
              </div>
              <div>
                <Label>رقم الهاتف</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="7XXXXXXXX" />
              </div>
              <div>
                <Label>المبلغ المتفق عليه</Label>
                <Input
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (!commission && Number(e.target.value) > 0) {
                      setCommission(String(Math.round(Number(e.target.value) * 0.1)));
                    }
                  }}
                  type="number"
                  min="0"
                  dir="ltr"
                  placeholder="0"
                />
              </div>
              <div>
                <Label>عمولة المنصة</Label>
                <Input value={commission} onChange={(e) => setCommission(e.target.value)} type="number" min="0" dir="ltr" placeholder="0" />
              </div>
              <div className="sm:col-span-2">
                <Label>نوع الخدمة (يظهر في نص الالتزام)</Label>
                <Select value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
                  <option value="">— اختر نوع الخدمة —</option>
                  {SERVICE_TYPES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </Select>
              </div>
            </div>

            {/* معاينة نص الالتزام الرسمي (يُجمَّد نصّه لحظة التوقيع) */}
            <div className="rounded-xl border border-gold-500/30 bg-gold-500/[0.05] p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black text-gold-300">
                <ScrollText className="h-3.5 w-3.5" /> نص الالتزام الرسمي ({serviceTypeLabel(serviceType)})
              </p>
              <p className="whitespace-pre-line text-[12px] leading-relaxed text-ink-200">
                {commitmentPreview}
              </p>
            </div>

            <div>
              <Label>التوقيع الإلكتروني ✍️</Label>
              <SignaturePad onChange={setSignature} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant={fingerprint ? "success" : "gold"} onClick={captureFingerprint} type="button">
                <Fingerprint className="h-4 w-4" />
                {fingerprint?.mode === "webauthn" ? "تحقق الجهاز ✓" : "تأكيد الهوية الإلكتروني"}
              </Button>
              {!fingerprint && (
                <Button variant="ghost" onClick={() => setFingerprint(fallbackFingerprint())} type="button">
                  تأكيد بديل (غير بيومتري)
                </Button>
              )}
              {fingerprint && (
                <span className="text-[11px] text-emerald-300">
                  {fingerprint.mode === "webauthn" ? "تحقق WebAuthn من مستخدم الجهاز" : "تأكيد بديل مسجَّل — دون مطابقة بصمة"}
                </span>
              )}
            </div>
            <p className="text-[10px] leading-relaxed text-ink-400">
              المطابقة البيومترية تُجريها نواة الجهاز/نظام التشغيل محلياً عبر WebAuthn، ولا تُخزَّن صورة البصمة.
              «التأكيد البديل» لا يُعد مطابقة بيومترية حقيقية ويُسجَّل بذلك بوضوح في الوثيقة.
            </p>

            <VoiceRecorder
              commitmentText={commitmentPreview}
              onUploaded={setVoice}
              onCleared={() => setVoice(null)}
              disabled={busy}
            />

            {error && (
              <p className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-[12px] font-bold text-rose-300">
                <XCircle className="h-4 w-4 shrink-0" /> {error}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button variant="gold" loading={busy} onClick={signNow}>
                <FileSignature className="h-4 w-4" /> توقيع وتوثيق الآن
              </Button>
              <Button variant="ghost" loading={busy} onClick={makeRemoteLink}>
                <Link2 className="h-4 w-4" /> رابط توقيع للمستفيد من جهازه
              </Button>
            </div>

            {remoteLink && (
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3">
                <p className="mb-2 text-[12px] text-sky-200">
                  أرسل هذا الرابط للمستفيد ليُكمل الاسم والتوقيع والبصمة من هاتفه، ثم تظهر الوثيقة هنا جاهزة
                  لاستخراج سند الدفع:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code dir="ltr" className="min-w-0 flex-1 break-all rounded-lg bg-ink-950/70 p-2 text-[11px] text-sky-200">
                    {remoteLink}
                  </code>
                  <Button variant={copied ? "success" : "ghost"} onClick={copyLink}>
                    <Copy className="h-4 w-4" /> {copied ? "تم النسخ" : "نسخ"}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
