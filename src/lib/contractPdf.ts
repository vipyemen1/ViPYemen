/**
 * 🧾 استخراج «سند الدفع» كملف PDF — ViP Yemen
 *
 * يعرض المستند العربي (RTL) منسّقاً **داخل الصفحة نفسها** في طبقة معاينة
 * كاملة الشاشة (iframe بـ srcdoc) بأزرار: طباعة/حفظ PDF · فتح في نافذة
 * مستقلة · إغلاق (زر ✕ أو مفتاح Esc). لا نافذة منبثقة ضرورية أصلاً، فلا
 * يعطل مانع النوافذ المنبثقة (المُفعّل في المعاينة ومتصفحات الهاتف) الزر.
 *
 * الطباعة من الـiframe تعطي حوار طابعة المتصفح بجودة عربية حقيقية (حفظ كـ
 * PDF) — موثوقة على كل الأجهزة. إن منع المتصفح طباعة الأطر (بعض إصدارات
 * iOS Safari) نفتح المستند من مسار بديل (blob URL) حيث تعمل الطباعة.
 *
 * يشمل المستند: نص الالتزام الرسمي المُجمَّد، نوع الخدمة، البصمة الإلكترونية
 * وتفاصيلها، التوقيع الحقيقي (صورته الفعلية)، وتنبيه التسجيل الصوتي إن وُجد.
 */
import { buildCommitmentText, serviceTypeLabel, PLATFORM_MANAGER } from "./commitment";

export type PrintableContract = {
  receiptNo?: string;
  title: string;
  beneficiaryName: string;
  phone: string;
  amount: number;
  commission: number;
  currency: string;
  signature: string;
  signatureType?: string;
  fingerprint?: { mode: string; credentialId?: string; verified: boolean };
  serviceType?: string;
  /** نص الالتزام المُجمَّد لحظة التوقيع — يُعرض كما هو إن وُجد. */
  commitmentText?: string;
  voiceDurationMs?: number;
  status: string;
  signedAt?: number;
  paidAt?: number;
  createdAt: number;
};

const STATUS_LABELS: Record<string, string> = {
  draft: "مسودة — بانتظار التوقيع",
  signed: "موقّعة إلكترونياً بالبصمة",
  paid: "مسدَّدة — سند دفع نهائي",
  void: "ملغاة",
};

const CURRENCY_LABELS: Record<string, string> = {
  USD: "دولار أميركي",
  YER: "ريال يمني",
  SAR: "ريال سعودي",
  EUR: "يورو",
};

function fmtDate(ms?: number): string {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleString("ar-YE", { dateStyle: "full", timeStyle: "short" });
  } catch {
    return new Date(ms).toISOString();
  }
}

function money(value: number, currency: string): string {
  const symbol = currency === "USD" ? "$" : "";
  return `${symbol}${value.toLocaleString("en-US")} ${CURRENCY_LABELS[currency] ?? currency}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** يبني مستند السند كصفحة HTML عربية كاملة (تُحقن في iframe المعاينة). */
export function buildContractPdfHtml(contract: PrintableContract): string {
  const isPaid = contract.status === "paid";
  const fpMode =
    contract.fingerprint?.mode === "webauthn"
      ? "تحقق مستخدم الجهاز عبر WebAuthn"
      : contract.fingerprint
        ? "تأكيد إلكتروني بديل — لم يُتحقق من بصمة الجهاز"
        : "—";
  const fpVerified = contract.fingerprint?.verified === true;
  // نص الالتزام: المُجمَّد عند التوقيع إن وُجد، وإلا يُعاد بناؤه من البيانات.
  const commitment =
    contract.commitmentText?.trim() ||
    buildCommitmentText({
      beneficiaryName: contract.beneficiaryName,
      amount: contract.amount,
      commission: contract.commission,
      currency: contract.currency,
      serviceType: contract.serviceType,
      title: contract.title,
    });
  const serviceLabel = serviceTypeLabel(contract.serviceType);
  const hasVoice = typeof contract.voiceDurationMs === "number" && contract.voiceDurationMs > 0;
  const voiceMin = hasVoice ? Math.round((contract.voiceDurationMs as number) / 60000) : 0;
  const voiceSec = hasVoice ? Math.round(((contract.voiceDurationMs as number) % 60000) / 1000) : 0;
  const voiceLabel = hasVoice
    ? `${String(voiceMin).padStart(2, "0")}:${String(voiceSec).padStart(2, "0")}`
    : "—";

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>سند دفع ${escapeHtml(contract.receiptNo ?? "")} — ViP Yemen</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Tahoma, Arial, sans-serif; color: #101528; margin: 0; background: #fff; }
  .sheet { max-width: 760px; margin: 0 auto; padding: 28px; border: 2px solid #c9a227; border-radius: 14px; }
  header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b1b33; padding-bottom: 14px; }
  .brand { font-size: 22px; font-weight: 900; color: #0b1b33; }
  .brand span { color: #b98a12; }
  .no { text-align: left; font-size: 13px; color: #444; }
  .no b { display: block; font-size: 17px; color: #0b1b33; letter-spacing: 1px; }
  h1 { text-align: center; font-size: 20px; margin: 18px 0 4px; color: #0b1b33; }
  .sub { text-align: center; font-size: 12px; color: #6b7280; margin-bottom: 16px; }
  .pill { display: inline-block; padding: 4px 14px; border-radius: 999px; font-size: 12px; font-weight: 800;
          background: ${isPaid ? "#065f46" : "#713f12"}; color: #fff; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 14px; }
  th, td { border: 1px solid #d7dce5; padding: 9px 12px; text-align: right; }
  th { background: #f4f6fb; color: #0b1b33; width: 34%; font-weight: 800; }
  .clause { margin-top: 16px; font-size: 13px; line-height: 1.9; background: #fbf8ef; border: 1px dashed #c9a227;
            border-radius: 10px; padding: 12px 14px; }
  .sign { display: flex; gap: 18px; margin-top: 20px; align-items: flex-start; }
  .box { flex: 1; border: 1px solid #d7dce5; border-radius: 10px; padding: 10px; min-height: 110px; }
  .box h4 { margin: 0 0 6px; font-size: 12px; color: #6b7280; }
  .box img { max-width: 100%; max-height: 90px; }
  .stamp { text-align: center; border: 2px solid #059669; color: #059669; border-radius: 10px; padding: 10px;
           font-weight: 900; font-size: 13px; width: 210px; }
  footer { margin-top: 18px; border-top: 1px solid #d7dce5; padding-top: 10px; font-size: 11px; color: #6b7280;
           display: flex; justify-content: space-between; }
  @media print { .noprint { display: none !important; } .sheet { border: none; padding: 0; } }
  .noprint { text-align: center; margin: 16px 0; }
  .noprint button { background: #0b1b33; color: #fff; border: 0; border-radius: 10px; padding: 12px 28px;
                    font-size: 15px; font-weight: 800; cursor: pointer; }
</style>
</head>
<body>
<div class="sheet">
  <header>
    <div class="brand">ViP <span>Yemen</span> — منصة التوظيف والتسويق والعقار والبرمجيات</div>
    <div class="no">رقم السند<br><b>${escapeHtml(contract.receiptNo ?? "—")}</b></div>
  </header>
  <h1>${isPaid ? "سند دفع" : "وثيقة توثيق إلكتروني"} ببصمة إلكترونية</h1>
  <div class="sub"><span class="pill">${STATUS_LABELS[contract.status] ?? contract.status}</span></div>

  <table>
    <tr><th>المستفيد الكامل</th><td>${escapeHtml(contract.beneficiaryName)}</td></tr>
    <tr><th>رقم الهاتف</th><td dir="ltr">${escapeHtml(contract.phone)}</td></tr>
    <tr><th>موضوع الاتفاق</th><td>${escapeHtml(contract.title)}</td></tr>
    <tr><th>نوع الخدمة</th><td><b>${escapeHtml(serviceLabel)}</b></td></tr>
    <tr><th>المبلغ المتفق عليه</th><td><b>${money(contract.amount, contract.currency)}</b></td></tr>
    <tr><th>عمولة المنصة</th><td><b>${money(contract.commission, contract.currency)}</b></td></tr>
    <tr><th>المسؤول عن تحصيل العمولة</th><td>منصة ViP Yemen — مديرها العام ${PLATFORM_MANAGER}</td></tr>
    <tr><th>الالتزام الصوتي</th><td>${hasVoice ? `مُسجَّل ✓ (طول ${voiceLabel})` : "غير مُسجَّل (اختياري)"}</td></tr>
    <tr><th>تاريخ التوقيع</th><td>${fmtDate(contract.signedAt)}</td></tr>
    <tr><th>${isPaid ? "تاريخ التسديد" : "حالة السند"}</th><td>${isPaid ? fmtDate(contract.paidAt) : "بانتظار التسديد"}</td></tr>
  </table>

  <div class="clause">
    <b style="display:block;margin-bottom:6px;color:#0b1b33">🔐 نص الالتزام الرسمي (${escapeHtml(serviceLabel)}):</b>
    <div style="white-space:pre-line">${escapeHtml(commitment)}</div>
    ${
      hasVoice
        ? `<div style="margin-top:8px;font-size:12px;color:#065f46">🔊 أُرفق التزام صوتي للمستفيد يقرأ فيه هذا النص (طول ${voiceLabel}) — محفوظ في سجل الوثيقة.</div>`
        : ""
    }
  </div>

  <div class="clause" style="background:#f7f9ff;border-color:#9db4e0">
    يُقرّ ويتعهّد المستفيد أعلاه إقراراً نهائياً موثّقاً بالبصمة الإلكترونية والتوقيع الإلكتروني
    بالالتزامه بتسديد المبلغ المتفق عليه أعلاه كعمولة للمنصة، ويُعدّ هذا السند وثيقة إثبات حق
    في مواجهة الطرفين والمنصة، موقّعة إلكترونياً عبر أنظمة المنصة الموثّقة. نص الالتزام
    أعلاه مُجمَّد لحظة التوقيع ولا يمكن تعديله لاحقاً.
  </div>

  <div class="sign">
    <div class="box">
      <h4>التوقيع الإلكتروني (الصورة الفعلية الموقّعة)</h4>
      ${
        contract.signature
          ? `<img src="${contract.signature}" alt="توقيع" style="border:1px dashed #c9a227;border-radius:6px;background:#fff" />`
          : "—"
      }
      <div style="font-size:11px;color:#6b7280;margin-top:6px">
        ${contract.signatureType === "drawn" ? "مُرسَم يدوياً على اللوحة — مطابق 100% لما رسمه المستفيد" : "مكتوب إلكترونياً"}
      </div>
    </div>
    <div class="box" style="display:flex;flex-direction:column;justify-content:space-between">
      <h4>البصمة الإلكترونية</h4>
      <div style="font-size:13px;font-weight:800;color:${fpVerified ? "#065f46" : "#92400e"}">
        ${fpVerified ? "✔ تم تأكيد الهوية" : "غير مؤكَّدة"} — ${fpMode}
      </div>
      ${
        contract.fingerprint?.credentialId
          ? `<div dir="ltr" style="font-size:10px;color:#6b7280;word-break:break-all">معرّف بيانات الاعتماد: ${escapeHtml(contract.fingerprint.credentialId)}…</div>`
          : ""
      }
      <div style="font-size:11px;color:#444;line-height:1.7">
        عند استخدام WebAuthn يتحقق نظام التشغيل من بصمة/وجه صاحب الجهاز محلياً،
        ولا تُرسل صورة البصمة ولا تُخزَّن. المسار البديل تأكيد إلكتروني مسجَّل
        وليس مطابقة بيومترية — يُذكر بصراحة في الوثيقة.
      </div>
      <div class="stamp">✔ موثّق بواسطة<br />منصة ViP Yemen</div>
    </div>
  </div>

  <footer>
    <span>vipyemen.com · وثيقة مُولّدة آلياً من نظام التوثيق الإلكتروني</span>
    <span>أُنشئ: ${fmtDate(Date.now())}</span>
  </footer>
</div>
<div class="noprint"><button onclick="window.print()">🖨️ حفظ / طباعة سند الدفع (PDF)</button></div>
</body>
</html>`;
}

/** الطبقة المفتوحة حالياً (لضمان معاينة واحدة في كل مرة). */
let activeOverlay: { el: HTMLDivElement; prevOverflow: string; onKey: (e: KeyboardEvent) => void } | null = null;

function closeContractPdfView(): void {
  if (!activeOverlay) return;
  activeOverlay.el.remove();
  document.body.style.overflow = activeOverlay.prevOverflow;
  document.removeEventListener("keydown", activeOverlay.onKey);
  activeOverlay = null;
}

/**
 * يعرض سند الدفع في معاينة كاملة الشاشة داخل الصفحة — أزرار: طباعة/حفظ PDF،
 * فتح في نافذة مستقلة، وإغلاق (✕ أو Esc). لا نوافذ منبثقة مطلوبة.
 */
export function printContractPdf(contract: PrintableContract): void {
  closeContractPdfView();

  const html = buildContractPdfHtml(contract);
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  const el = document.createElement("div");
  el.className =
    "fixed inset-0 z-[10000] flex flex-col bg-ink-950/95 backdrop-blur-sm";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "معاينة سند الدفع");
  el.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gold-500/30 bg-ink-900 px-4 py-3">
      <p class="text-sm font-black text-cream">📄 سند الدفع — معاينة جاهزة للحفظ PDF</p>
      <div class="flex items-center gap-2">
        <button type="button" data-print class="rounded-xl bg-gold-500 px-4 py-2 text-xs font-black text-ink-950 hover:bg-gold-400">
          ⬇️ حفظ / طباعة PDF
        </button>
        <button type="button" data-pop class="hidden rounded-xl border border-ink-600/60 bg-ink-800/60 px-3 py-2 text-xs font-bold text-ink-200 hover:border-gold-500/50 sm:block">
          فتح في نافذة مستقلة
        </button>
        <button type="button" data-close aria-label="إغلاق"
          class="flex h-9 w-9 items-center justify-center rounded-xl border border-ink-600/60 bg-ink-800/60 text-lg text-ink-200 hover:border-rose-500/60 hover:text-rose-300">
          ✕
        </button>
      </div>
    </div>
    <iframe title="معاينة سند الدفع" class="w-full flex-1 border-0 bg-white"></iframe>`;

  const iframe = el.querySelector("iframe") as HTMLIFrameElement;
  iframe.srcdoc = html;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") closeContractPdfView();
  };
  document.addEventListener("keydown", onKey);
  document.body.appendChild(el);
  activeOverlay = { el, prevOverflow, onKey };

  let loaded = false;
  iframe.addEventListener("load", () => {
    loaded = true;
  });

  el.querySelector("[data-close]")!.addEventListener("click", closeContractPdfView);

  el.querySelector("[data-print]")!.addEventListener("click", () => {
    const frameWin = iframe.contentWindow as Window | null;
    if (loaded && frameWin && typeof frameWin.print === "function") {
      try {
        frameWin.focus();
        frameWin.print();
        return;
      } catch {
        /* نسقط إلى المسار البديل أدناه */
      }
    }
    // مسار بديل: متصفحات تمنع طباعة الأطر (بعض إصدارات iOS Safari) —
    // نفتح المستند من عنوان blob حيث تعمل الطباعة/مشاركة الملف.
    try {
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const w = window.open(url, "_blank");
      if (!w) {
        alert("تعذّر فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة ثم أعد المحاولة، أو استخدم زر الطباعة داخل المعاينة.");
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      alert("تعذّر فتح الطباعة على هذا الجهاز — جرّب زر الطباعة داخل المعاينة.");
    }
  });

  el.querySelector("[data-pop]")!.addEventListener("click", () => {
    try {
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const w = window.open(url, "_blank", "width=860,height=1000");
      if (!w) alert("اسمح بالنوافذ المنبثقة لفتح نافذة مستقلة، أو استخدم زر الطباعة.");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      alert("تعذّر فتح النافذة المستقلة على هذا الجهاز.");
    }
  });
}
