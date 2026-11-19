/**
 * 🧾 فاتورة/إيصال العملية — معاينة RTL قابلة للطباعة والحفظ PDF.
 *
 * تُفتح من قسم «العمليات» في لوحة التحكم، وتحتوي بيانات العملية والعميل
 * والمبالغ والعمولة وأرقام الفاتورة/الإيصال ومرجع العملية.
 */
type OperationDocument = {
  reference: string;
  title: string;
  category?: string;
  clientName: string;
  phone?: string;
  amount: number;
  commission: number;
  currency: string;
  status: string;
  paymentMethod?: string;
  invoiceNo: string;
  receiptNo: string;
  operationDate: number;
  notes?: string;
};

const CATEGORY_LABELS: Record<string, string> = {
  jobs: "توظيف",
  real_estate: "عقارات",
  emarket: "تسويق إلكتروني",
  software: "برمجيات",
  other: "أخرى",
};

const STATUS_LABELS: Record<string, string> = {
  open: "مفتوحة",
  in_progress: "قيد التنفيذ",
  completed: "مكتملة",
  cancelled: "ملغاة",
  archived: "مؤرشفة",
};

function esc(value: string | number | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(value: number, currency: string): string {
  return `${value.toLocaleString("en-US")} ${currency}`;
}

function buildHtml(op: OperationDocument, kind: "invoice" | "receipt"): string {
  const isInvoice = kind === "invoice";
  const docNo = isInvoice ? op.invoiceNo : op.receiptNo;
  const docTitle = isInvoice ? "فاتورة" : "إيصال استلام";
  const date = new Date(op.operationDate).toLocaleDateString("ar-YE", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8" />
<title>${docTitle} ${esc(docNo)} — ViP Yemen</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Tahoma, Arial, sans-serif; color: #101528; background: #fff; }
  .sheet { max-width: 760px; margin: 0 auto; padding: 30px; border: 2px solid #c9a227; border-radius: 16px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 3px solid #0b1b33; padding-bottom: 14px; }
  .brand { font-size: 22px; font-weight: 900; color: #0b1b33; }
  .brand span { color: #b98a12; }
  .brand small { display: block; margin-top: 4px; font-size: 10px; font-weight: 700; color: #6b7280; }
  .no { text-align: left; font-size: 12px; color: #555; line-height: 1.7; }
  .no b { display: block; font-size: 17px; color: #0b1b33; letter-spacing: 1px; }
  h1 { margin: 20px 0 4px; text-align: center; font-size: 22px; color: #0b1b33; }
  .sub { margin-bottom: 18px; text-align: center; font-size: 12px; color: #6b7280; }
  .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #0b1b33; color: #fff; font-size: 11px; font-weight: 800; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { border: 1px solid #d7dce5; padding: 9px 12px; text-align: right; }
  th { width: 34%; background: #f4f6fb; color: #0b1b33; font-weight: 800; }
  .items { margin-top: 18px; }
  .items th { width: auto; background: #0b1b33; color: #fff; }
  .totals { width: 320px; margin: 14px 0 0 auto; }
  .totals td { font-weight: 800; }
  .totals .grand { background: #fbf8ef; color: #8a6408; font-size: 16px; }
  .note { margin-top: 18px; border: 1px dashed #c9a227; border-radius: 10px; background: #fbf8ef; padding: 12px 14px; font-size: 12px; line-height: 1.9; }
  footer { display: flex; justify-content: space-between; gap: 12px; margin-top: 24px; border-top: 1px solid #d7dce5; padding-top: 12px; font-size: 10.5px; color: #6b7280; }
  .sign { display: flex; justify-content: space-between; gap: 24px; margin-top: 28px; font-size: 11px; color: #555; }
  .line { width: 220px; border-top: 1px solid #9ca3af; padding-top: 6px; text-align: center; }
  .noprint { text-align: center; margin: 18px 0; }
  .noprint button { border: 0; border-radius: 10px; padding: 11px 26px; background: #0b1b33; color: #fff; font-size: 14px; font-weight: 800; cursor: pointer; }
  @media print { .noprint { display: none !important; } .sheet { border: none; padding: 0; } }
</style></head>
<body>
<div class="sheet">
  <header>
    <div class="brand">ViP <span>Yemen</span><small>منصة التوظيف والتسويق والعقار والبرمجيات</small></div>
    <div class="no">رقم ${isInvoice ? "الفاتورة" : "الإيصال"}<b>${esc(docNo)}</b>مرجع العملية: ${esc(op.reference)}</div>
  </header>
  <h1>${docTitle}</h1>
  <div class="sub"><span class="badge">${esc(STATUS_LABELS[op.status] ?? op.status)}</span> · ${esc(CATEGORY_LABELS[op.category ?? ""] ?? "خدمة")} · ${esc(date)}</div>

  <table>
    <tr><th>العميل</th><td><b>${esc(op.clientName)}</b></td></tr>
    <tr><th>الهاتف</th><td dir="ltr">${esc(op.phone || "—")}</td></tr>
    <tr><th>موضوع العملية</th><td>${esc(op.title)}</td></tr>
    <tr><th>طريقة الدفع</th><td>${esc(op.paymentMethod || "—")}</td></tr>
  </table>

  <table class="items">
    <thead><tr><th>الوصف</th><th>المبلغ</th></tr></thead>
    <tbody>
      <tr><td>${esc(op.title)}</td><td>${esc(money(op.amount, op.currency))}</td></tr>
      <tr><td>عمولة المنصة</td><td>${esc(money(op.commission, op.currency))}</td></tr>
    </tbody>
  </table>

  <table class="totals">
    <tr><td>الإجمالي</td><td>${esc(money(op.amount, op.currency))}</td></tr>
    <tr class="grand"><td>${isInvoice ? "المطلوب" : "المستلم"}</td><td>${esc(money(op.amount, op.currency))}</td></tr>
  </table>

  ${
    op.notes
      ? `<div class="note"><b>ملاحظات:</b><div style="white-space:pre-line">${esc(op.notes)}</div></div>`
      : ""
  }
  <div class="note">
    هذه الوثيقة صادرة آلياً من نظام العمليات في منصة ViP Yemen، ومرتبطة بقيد محاسبي رقم
    <b>${esc(op.reference)}</b>. أي تعديل على العملية يُحدّث بياناتها في النظام المالي،
    وتبقى الوثيقة المطبوعة صورة عن لحظة إصدارها.
  </div>

  <div class="sign">
    <div class="line">توقيع العميل</div>
    <div class="line">ختم منصة ViP Yemen</div>
  </div>

  <footer>
    <span>vi-p-yemen.vercel.app · ViP Yemen</span>
    <span>أُنشئت: ${esc(new Date().toLocaleString("ar-YE"))}</span>
  </footer>
</div>
<div class="noprint"><button onclick="window.print()">🖨️ طباعة / حفظ PDF</button></div>
</body></html>`;
}

function closeOverlay() {
  document.getElementById("vp-operation-doc")?.remove();
  document.body.style.overflow = "";
}

export function printOperationDocument(op: OperationDocument, kind: "invoice" | "receipt"): void {
  closeOverlay();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  const el = document.createElement("div");
  el.id = "vp-operation-doc";
  el.className = "fixed inset-0 z-[10000] flex flex-col bg-ink-950/95 backdrop-blur-sm";
  el.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gold-500/30 bg-ink-900 px-4 py-3">
      <p class="text-sm font-black text-cream">${kind === "invoice" ? "🧾 فاتورة" : "🧾 إيصال"} — ${op.reference}</p>
      <div class="flex items-center gap-2">
        <button type="button" data-print class="rounded-xl bg-gold-500 px-4 py-2 text-xs font-black text-ink-950 hover:bg-gold-400">
          🖨️ طباعة / حفظ PDF
        </button>
        <button type="button" data-close aria-label="إغلاق"
          class="flex h-9 w-9 items-center justify-center rounded-xl border border-ink-600/60 bg-ink-800/60 text-lg text-ink-200 hover:border-rose-500/60 hover:text-rose-300">✕</button>
      </div>
    </div>
    <iframe title="معاينة الوثيقة" class="w-full flex-1 border-0 bg-white"></iframe>`;
  const frame = el.querySelector("iframe") as HTMLIFrameElement;
  frame.srcdoc = buildHtml(op, kind);
  el.querySelector("[data-print]")?.addEventListener("click", () => frame.contentWindow?.print());
  el.querySelector("[data-close]")?.addEventListener("click", closeOverlay);
  document.body.appendChild(el);
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      closeOverlay();
      document.removeEventListener("keydown", onKey);
    }
  };
  document.addEventListener("keydown", onKey);
  const prev = prevOverflow;
  el.addEventListener("remove", () => {
    document.body.style.overflow = prev;
  });
}
