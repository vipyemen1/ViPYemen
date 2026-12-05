// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
/**
 * 🧾 قسم «العمليات» — لوحة التحكم
 *
 * كل تفاصيل البيع/التوظيف/الصفقات هنا فقط، بينما الواجهة العامة تعرض
 * الرقم الإجمالي. كل عملية مرتبطة تلقائياً بقيد محاسبي وفاتورة وإيصال،
 * مع إضافة/تعديل/حذف/أرشفة/بحث/فلترة/تصدير ومتابعة الحالة.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@/lib/backendShim";
import {
  Archive,
  ArchiveRestore,
  BadgeCheck,
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { api } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  Select,
  Spinner,
  StatCard,
  Textarea,
} from "@/components/ui";
import { printOperationDocument } from "@/lib/operationPdf";

const CATEGORIES = [
  { value: "jobs", label: "توظيف" },
  { value: "real_estate", label: "عقارات" },
  { value: "emarket", label: "تسويق إلكتروني" },
  { value: "software", label: "برمجيات" },
  { value: "other", label: "أخرى" },
];

const SOURCES = [
  { value: "platform", label: "عبر المنصة" },
  { value: "source", label: "المصدر الرئيسي" },
  { value: "manual", label: "إدخال إداري" },
];

const STATUSES = [
  { value: "open", label: "مفتوحة" },
  { value: "in_progress", label: "قيد التنفيذ" },
  { value: "completed", label: "مكتملة" },
  { value: "cancelled", label: "ملغاة" },
];

const STATUS_STYLES: Record<string, string> = {
  open: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  in_progress: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  completed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  cancelled: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  archived: "border-ink-500/40 bg-ink-500/10 text-ink-300",
};

type Operation = {
  _id: string;
  reference: string;
  title: string;
  category: string;
  source: string;
  clientName: string;
  phone?: string;
  amount: number;
  commission: number;
  currency: string;
  status: string;
  paymentMethod?: string;
  notes?: string;
  operationDate: number;
  invoiceNo: string;
  receiptNo: string;
  archivedAt?: number;
  archivedBy?: string;
  createdAt: number;
};

function labelOf(list: { value: string; label: string }[], value: string) {
  return list.find((item) => item.value === value)?.label ?? value;
}

function money(value: number, currency: string) {
  return `${value.toLocaleString("en-US")} ${currency}`;
}

function dateLabel(ms?: number) {
  if (!ms) return "—";
  return new Date(ms).toLocaleDateString("ar-YE", { year: "numeric", month: "2-digit", day: "2-digit" });
}

function todayInput() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type FormState = {
  title: string;
  category: string;
  source: string;
  clientName: string;
  phone: string;
  amount: string;
  commission: string;
  currency: string;
  status: string;
  paymentMethod: string;
  notes: string;
  operationDate: string;
};

function emptyForm(): FormState {
  return {
    title: "",
    category: "jobs",
    source: "platform",
    clientName: "",
    phone: "",
    amount: "",
    commission: "",
    currency: "YER",
    status: "completed",
    paymentMethod: "",
    notes: "",
    operationDate: todayInput(),
  };
}

export function AdminOperations({ token }: { token: string }) {
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [source, setSource] = useState("all");
  const [search, setSearch] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Operation | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const rows = useQuery(api.operations.list, {
    token,
    status,
    category,
    source,
    search: search.trim() || undefined,
    includeArchived,
  }) as Operation[] | undefined;
  const stats = useQuery(api.operations.stats, { token });
  const create = useMutation(api.operations.create);
  const update = useMutation(api.operations.update);
  const setStatusMut = useMutation(api.operations.setStatus);
  const setArchived = useMutation(api.operations.setArchived);
  const remove = useMutation(api.operations.remove);

  const visible = useMemo(() => rows ?? [], [rows]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setError("");
    setFormOpen(true);
  }

  function openEdit(row: Operation) {
    setEditing(row);
    setForm({
      title: row.title,
      category: row.category,
      source: row.source,
      clientName: row.clientName,
      phone: row.phone ?? "",
      amount: String(row.amount),
      commission: String(row.commission),
      currency: row.currency,
      status: row.status === "archived" ? "completed" : row.status,
      paymentMethod: row.paymentMethod ?? "",
      notes: row.notes ?? "",
      operationDate: new Date(row.operationDate).toISOString().slice(0, 10),
    });
    setError("");
    setFormOpen(true);
  }

  async function submit() {
    setError("");
    const amount = Number(form.amount);
    const commission = Number(form.commission || 0);
    if (!form.title.trim() || !form.clientName.trim()) {
      setError("عنوان العملية واسم العميل مطلوبان.");
      return;
    }
    if (!(amount > 0)) {
      setError("أدخل مبلغاً صحيحاً أكبر من صفر.");
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await update({
          token,
          id: editing._id as any,
          title: form.title.trim(),
          category: form.category,
          source: form.source,
          clientName: form.clientName.trim(),
          phone: form.phone.trim(),
          amount,
          commission,
          currency: form.currency,
          status: form.status,
          paymentMethod: form.paymentMethod,
          notes: form.notes,
          operationDate: new Date(`${form.operationDate}T12:00:00`).getTime(),
        });
      } else {
        await create({
          token,
          title: form.title.trim(),
          category: form.category,
          source: form.source,
          clientName: form.clientName.trim(),
          phone: form.phone.trim() || undefined,
          amount,
          commission,
          currency: form.currency,
          status: form.status,
          paymentMethod: form.paymentMethod.trim() || undefined,
          notes: form.notes.trim() || undefined,
          operationDate: new Date(`${form.operationDate}T12:00:00`).getTime(),
        });
      }
      setFormOpen(false);
    } catch (err: any) {
      setError(err?.message ?? String(err?.data ?? err));
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(row: Operation, next: string) {
    try {
      await setStatusMut({ token, id: row._id as any, status: next });
    } catch (err: any) {
      alert(err?.message ?? "تعذّر تحديث حالة العملية");
    }
  }

  async function toggleArchive(row: Operation) {
    try {
      await setArchived({ token, id: row._id as any, archived: !row.archivedAt });
    } catch (err: any) {
      alert(err?.message ?? "تعذّر تحديث أرشيف العملية");
    }
  }

  async function removeRow(row: Operation) {
    if (!confirm(`حذف العملية ${row.reference} نهائياً وحذف قيدها المحاسبي المرتبط؟`)) return;
    try {
      await remove({ token, id: row._id as any });
    } catch (err: any) {
      alert(err?.message ?? "تعذّر حذف العملية");
    }
  }

  function exportCsv() {
    if (!visible.length) return;
    const headers = [
      "المرجع",
      "العنوان",
      "التصنيف",
      "المصدر",
      "العميل",
      "الهاتف",
      "المبلغ",
      "العملة",
      "العمولة",
      "الحالة",
      "الفاتورة",
      "الإيصال",
      "تاريخ العملية",
      "ملاحظات",
    ];
    const lines = visible.map((row) => [
      row.reference,
      row.title,
      labelOf(CATEGORIES, row.category),
      labelOf(SOURCES, row.source),
      row.clientName,
      row.phone ?? "",
      String(row.amount),
      row.currency,
      String(row.commission),
      labelOf(STATUSES, row.status),
      row.invoiceNo,
      row.receiptNo,
      dateLabel(row.operationDate),
      row.notes ?? "",
    ]);
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const csv = "\uFEFF" + [headers, ...lines].map((line) => line.map(escape).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ViP-Yemen-operations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="إجمالي العمليات" value={String(stats?.count ?? 0)} icon={<BadgeCheck className="h-5 w-5" />} accent="gold" />
        <StatCard label="مكتملة" value={String(stats?.completed ?? 0)} icon={<Archive className="h-5 w-5" />} accent="emerald" />
        <StatCard
          label="إجمالي المبالغ"
          value={`${(stats?.total ?? 0).toLocaleString("en-US")} ${stats?.currency ?? "YER"}`}
          icon={<Wallet className="h-5 w-5" />}
          accent="sky"
        />
        <StatCard
          label="عمولات المنصة"
          value={`${(stats?.commission ?? 0).toLocaleString("en-US")} ${stats?.currency ?? "YER"}`}
          icon={<FileText className="h-5 w-5" />}
          accent="violet"
        />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="gold" className="!py-2 text-xs" onClick={openCreate}>
            <Plus className="h-4 w-4" /> عملية جديدة
          </Button>
          <Button variant="ghost" className="!py-2 text-xs" onClick={exportCsv} disabled={!visible.length}>
            <Download className="h-4 w-4" /> تصدير CSV
          </Button>
          <Button
            variant={includeArchived ? "gold" : "ghost"}
            className="!py-2 text-xs"
            onClick={() => setIncludeArchived((value) => !value)}
          >
            <Archive className="h-4 w-4" /> {includeArchived ? "إخفاء المؤرشفة" : "عرض المؤرشفة"}
          </Button>
          <span className="ms-auto text-[11px] font-bold text-ink-400">
            {visible.length} عملية معروضة
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-2 lg:flex-row">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالمرجع/الفاتورة/العميل/الهاتف…"
              className="ps-9"
            />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[190px]">
            <option value="all">كل الحالات</option>
            {STATUSES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
            <option value="archived">مؤرشفة</option>
          </Select>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="max-w-[190px]">
            <option value="all">كل التصنيفات</option>
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </Select>
          <Select value={source} onChange={(e) => setSource(e.target.value)} className="max-w-[190px]">
            <option value="all">كل المصادر</option>
            {SOURCES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </Select>
        </div>
      </Card>

      {rows === undefined ? (
        <div className="flex justify-center py-14 text-gold-400"><Spinner className="h-8 w-8" /></div>
      ) : visible.length === 0 ? (
        <EmptyState title="لا توجد عمليات" hint="أضف أول عملية من زر «عملية جديدة»، أو غيّر الفلاتر." />
      ) : (
        <div className="space-y-2">
          {visible.map((row) => (
            <Card key={row._id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-gold-500/30 bg-gold-500/10 px-2 py-0.5 text-[10px] font-black text-gold-300">
                      {row.reference}
                    </span>
                    <h3 className="text-sm font-extrabold text-cream">{row.title}</h3>
                    <Badge className={STATUS_STYLES[row.status] ?? STATUS_STYLES.open}>
                      {labelOf(STATUSES, row.status)}
                    </Badge>
                    <Badge className="border-ink-600/60 bg-ink-800/60 text-ink-200">
                      {labelOf(CATEGORIES, row.category)}
                    </Badge>
                    <Badge className="border-sky-500/30 bg-sky-500/10 text-sky-300">
                      {labelOf(SOURCES, row.source)}
                    </Badge>
                    {row.archivedAt && (
                      <Badge className="border-ink-500/40 bg-ink-500/10 text-ink-300">
                        🗄️ مؤرشف {row.archivedBy ? `— ${row.archivedBy}` : ""}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-ink-300">
                    {row.clientName}
                    {row.phone ? <> · <span dir="ltr">{row.phone}</span></> : null}
                    {" · "}{dateLabel(row.operationDate)}
                  </p>
                  <p className="mt-1 text-[10px] font-bold text-ink-400" dir="ltr">
                    INV: {row.invoiceNo} · RCP: {row.receiptNo}
                  </p>
                  {row.notes && <p className="mt-1 text-[11px] text-ink-400">{row.notes}</p>}
                </div>
                <div className="text-end">
                  <p className="text-sm font-black text-cream">{money(row.amount, row.currency)}</p>
                  <p className="text-[11px] font-bold text-gold-300">عمولة: {money(row.commission, row.currency)}</p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {row.status !== "completed" && row.status !== "cancelled" && (
                  <Button variant="success" className="!py-1.5 text-[11px]" onClick={() => changeStatus(row, "completed")}>
                    <BadgeCheck className="h-3.5 w-3.5" /> إتمام
                  </Button>
                )}
                {row.status !== "cancelled" && (
                  <Button variant="danger" className="!py-1.5 text-[11px]" onClick={() => changeStatus(row, "cancelled")}>
                    <XCircle className="h-3.5 w-3.5" /> إلغاء
                  </Button>
                )}
                <Button variant="ghost" className="!py-1.5 text-[11px]" onClick={() => printOperationDocument(row, "invoice")}>
                  <Printer className="h-3.5 w-3.5" /> فاتورة
                </Button>
                <Button variant="ghost" className="!py-1.5 text-[11px]" onClick={() => printOperationDocument(row, "receipt")}>
                  <FileText className="h-3.5 w-3.5" /> إيصال
                </Button>
                <Button variant="ghost" className="!py-1.5 text-[11px]" onClick={() => openEdit(row)}>
                  <Pencil className="h-3.5 w-3.5" /> تعديل
                </Button>
                <Button variant="ghost" className="!py-1.5 text-[11px]" onClick={() => toggleArchive(row)}>
                  {row.archivedAt ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                  {row.archivedAt ? "استعادة" : "أرشفة"}
                </Button>
                <Button variant="ghost" className="!py-1.5 text-[11px] !text-rose-300" onClick={() => removeRow(row)}>
                  <Trash2 className="h-3.5 w-3.5" /> حذف
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `تعديل العملية ${editing.reference}` : "عملية جديدة"}
        wide
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label>عنوان العملية *</Label>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="مثال: بيع شقة سكنية — صنعاء" />
          </div>
          <div>
            <Label>التصنيف</Label>
            <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
              {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
          </div>
          <div>
            <Label>المصدر</Label>
            <Select value={form.source} onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}>
              {SOURCES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
          </div>
          <div>
            <Label>اسم العميل *</Label>
            <Input value={form.clientName} onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))} />
          </div>
          <div>
            <Label>رقم الهاتف</Label>
            <Input dir="ltr" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          </div>
          <div>
            <Label>المبلغ *</Label>
            <Input type="number" min="1" dir="ltr" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
          </div>
          <div>
            <Label>العمولة</Label>
            <Input type="number" min="0" dir="ltr" value={form.commission} onChange={(e) => setForm((f) => ({ ...f, commission: e.target.value }))} />
          </div>
          <div>
            <Label>العملة</Label>
            <Select value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}>
              <option value="YER">ريال يمني</option>
              <option value="USD">دولار أميركي</option>
              <option value="SAR">ريال سعودي</option>
            </Select>
          </div>
          <div>
            <Label>الحالة</Label>
            <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
              {STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
          </div>
          <div>
            <Label>تاريخ العملية</Label>
            <Input type="date" value={form.operationDate} onChange={(e) => setForm((f) => ({ ...f, operationDate: e.target.value }))} />
          </div>
          <div>
            <Label>طريقة الدفع</Label>
            <Input value={form.paymentMethod} onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))} placeholder="نقداً / تحويل / محفظة" />
          </div>
          <div className="sm:col-span-2">
            <Label>ملاحظات إدارية</Label>
            <Textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={3} />
          </div>
        </div>

        <p className="mt-3 rounded-xl border border-sky-500/30 bg-sky-500/10 p-2.5 text-[11px] leading-relaxed text-sky-200">
          عند الحفظ تُنشأ العملية مع <b>قيد محاسبي تلقائي</b> ورقم <b>فاتورة</b> و<b>إيصال</b>، ويظهر القيد في قسم النظام المالي.
        </p>

        {error && (
          <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">{error}</p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="gold" loading={busy} onClick={submit}>
            {editing ? "حفظ التعديلات" : "حفظ العملية"}
          </Button>
          <Button variant="ghost" onClick={() => setFormOpen(false)}>إلغاء</Button>
        </div>
      </Modal>
    </div>
  );
}
