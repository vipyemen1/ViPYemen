// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useState } from "react";
import { useMutation, useQuery } from "@/lib/backendShim";
import {
  Archive,
  ArchiveRestore,
  Download,
  FileSignature,
  Wallet,
  TrendingUp,
  TrendingDown,
  Trash2,
} from "lucide-react";
import { api } from '@/lib/api';
import { Badge, Button, Card, EmptyState, Input, Label, Select, Spinner, StatCard, Textarea } from "@/components/ui";
import { formatDateTime } from "@/lib/utils";
import { downloadContractPdf } from "@/lib/contractPdf";

export function AdminFinance({ token }: { token: string }) {
  const entries = useQuery(api.finance.listEntries, { token });
  const contracts = useQuery(api.contracts.list, { token }) as any[] | undefined;
  const addEntry = useMutation(api.finance.addEntry);
  const deleteEntry = useMutation(api.finance.deleteEntry);
  const archiveContract = useMutation(api.contracts.archiveContract);

  const [type, setType] = useState("income");
  const [contractView, setContractView] = useState<"active" | "archived" | "all">("active");
  const [contractBusy, setContractBusy] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const totals = (entries ?? []).reduce(
    (acc, e: any) => {
      if (e.type === "income") acc.income += e.amount;
      else acc.expense += e.amount;
      return acc;
    },
    { income: 0, expense: 0 }
  );
  const balance = totals.income - totals.expense;
  const financialContracts = (contracts ?? []).filter((c) =>
    ["signed", "paid", "void"].includes(c.status)
  );
  const visibleContracts = financialContracts.filter((c) => {
    if (contractView === "all") return true;
    if (contractView === "archived") return Boolean(c.archivedAt);
    return !c.archivedAt;
  });

  async function toggleArchive(contract: any) {
    setContractBusy(contract._id);
    try {
      await archiveContract({
        token,
        id: contract._id,
        archived: !contract.archivedAt,
      });
    } catch (err: any) {
      alert(err?.message ?? "تعذّر تحديث أرشيف السند");
    } finally {
      setContractBusy(null);
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await addEntry({
        token,
        type,
        amount: Number(amount),
        description,
        category: category || undefined,
      });
      setAmount("");
      setDescription("");
      setCategory("");
    } catch (err: any) {
      setError(err.message ?? "خطأ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="إجمالي الإيرادات" value={`${totals.income.toLocaleString("en-US")} ريال`} icon={<TrendingUp className="h-5 w-5" />} accent="emerald" />
        <StatCard label="إجمالي المصروفات" value={`${totals.expense.toLocaleString("en-US")} ريال`} icon={<TrendingDown className="h-5 w-5" />} accent="rose" />
        <StatCard label="الرصيد" value={`${balance.toLocaleString("en-US")} ريال`} icon={<Wallet className="h-5 w-5" />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-4 text-sm font-extrabold text-cream">تسجيل عملية مالية</h3>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setType("income")}
                className={`flex-1 rounded-xl border px-4 py-2.5 text-xs font-black transition-colors ${
                  type === "income"
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-ink-600/60 text-ink-300"
                }`}
              >
                إيراد +
              </button>
              <button
                type="button"
                onClick={() => setType("expense")}
                className={`flex-1 rounded-xl border px-4 py-2.5 text-xs font-black transition-colors ${
                  type === "expense"
                    ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                    : "border-ink-600/60 text-ink-300"
                }`}
              >
                مصروف −
              </button>
            </div>
            <div>
              <Label>المبلغ (ريال يمني)</Label>
              <Input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0" dir="ltr" className="text-left" />
            </div>
            <div>
              <Label>الوصف</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="مثال: عمولة نشر إعلان عقاري" />
            </div>
            <div>
              <Label>التصنيف (اختياري)</Label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">بدون تصنيف</option>
                <option value="توظيف">توظيف</option>
                <option value="عقارات">عقارات</option>
                <option value="تسويق إلكتروني">تسويق إلكتروني</option>
                <option value="برمجيات">برمجيات</option>
                <option value="إعلانات">إعلانات</option>
                <option value="مصاريف تشغيل">مصاريف تشغيل</option>
              </Select>
            </div>
            {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-300">{error}</p>}
            <Button type="submit" loading={busy} className="w-full">تسجيل العملية</Button>
          </form>
        </Card>

        <div className="space-y-3">
          <h3 className="text-sm font-extrabold text-cream">سجل العمليات ({entries?.length ?? 0})</h3>
          {!entries ? (
            <div className="flex justify-center py-10 text-gold-400"><Spinner className="h-7 w-7" /></div>
          ) : entries.length === 0 ? (
            <EmptyState title="لا توجد عمليات مسجلة" hint="سجّل أول عملية مالية" />
          ) : (
            (entries as any[]).map((e) => (
              <div key={e._id} className="card-surface flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={e.type === "income" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-rose-500/40 bg-rose-500/10 text-rose-300"}>
                      {e.type === "income" ? "إيراد" : "مصروف"}
                    </Badge>
                    {e.category && <Badge className="border-ink-600/60 bg-ink-800/60 text-ink-200">{e.category}</Badge>}
                    {e.reference && (
                      <Badge className="border-gold-500/40 bg-gold-500/10 text-gold-300">
                        🔗 {e.reference}
                      </Badge>
                    )}
                    <span className="text-[10px] font-bold text-ink-400">{formatDateTime(e.createdAt)}</span>
                  </div>
                  <p className="mt-1 truncate text-[13px] font-bold text-cream">{e.description}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`text-sm font-black ${e.type === "income" ? "text-emerald-300" : "text-rose-300"}`}>
                    {e.type === "income" ? "+" : "−"}{e.amount.toLocaleString("en-US")}
                  </span>
                  <button
                    onClick={async () => { if (confirm("حذف العملية؟")) await deleteEntry({ token, id: e._id }); }}
                    className="text-rose-300/70 hover:text-rose-300"
                    aria-label="حذف"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-cream">
              <FileSignature className="h-4 w-4 text-gold-400" />
              أرشيف السندات المالية والإدارية
            </h3>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-300">
              السندات الموقّعة والمسدَّدة من نظام التوثيق الإلكتروني. الأرشفة تحفظ الوثيقة
              وتُبقيها قابلة للتنزيل والاستعادة، ولا تحذفها ولا تغيّر حالتها المالية.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "active" as const, label: "النشطة" },
              { key: "archived" as const, label: "المؤرشفة" },
              { key: "all" as const, label: "الكل" },
            ].map((v) => (
              <button
                key={v.key}
                type="button"
                onClick={() => setContractView(v.key)}
                className={`rounded-lg border px-2.5 py-1 text-[10px] font-black ${
                  contractView === v.key
                    ? "border-gold-500/60 bg-gold-500/15 text-gold-200"
                    : "border-ink-700/60 bg-ink-900/60 text-ink-300"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        {!contracts ? (
          <div className="flex justify-center py-6"><Spinner /></div>
        ) : visibleContracts.length === 0 ? (
          <EmptyState
            title={contractView === "archived" ? "لا توجد سندات مؤرشفة" : "لا توجد سندات مالية بعد"}
            hint="تُنشأ السندات من قسم التوثيق الإلكتروني والعقود، ثم يمكن أرشفتها هنا."
          />
        ) : (
          <div className="mt-3 space-y-2">
            {visibleContracts.map((c) => (
              <div key={c._id} className="rounded-xl border border-ink-700/60 bg-ink-950/40 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-cream">{c.beneficiaryName}</span>
                      {c.receiptNo && (
                        <span className="rounded-md border border-gold-500/30 bg-gold-500/10 px-1.5 py-0.5 text-[10px] font-black text-gold-300">
                          {c.receiptNo}
                        </span>
                      )}
                      <Badge className={c.status === "paid" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : c.status === "void" ? "border-rose-500/40 bg-rose-500/10 text-rose-300" : "border-gold-500/40 bg-gold-500/10 text-gold-300"}>
                        {c.status === "paid" ? "مسدَّد" : c.status === "void" ? "ملغى" : "موقّع"}
                      </Badge>
                      {c.archivedAt && (
                        <Badge className="border-sky-500/40 bg-sky-500/10 text-sky-300">
                          <Archive className="mr-1 h-3 w-3" /> مؤرشف
                        </Badge>
                      )}
                      <span className="text-[10px] text-ink-400">{formatDateTime(c.signedAt ?? c.createdAt)}</span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-ink-300">{c.title}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">
                      المبلغ: {Number(c.amount).toLocaleString("en-US")} {c.currency} · العمولة:{" "}
                      {Number(c.commission).toLocaleString("en-US")} {c.currency}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void downloadContractPdf(c).catch((err) =>
                          alert(err instanceof Error ? err.message : "تعذّر تنزيل سند PDF")
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-gold-500 px-2.5 py-1.5 text-[10px] font-black text-ink-950 hover:bg-gold-400"
                    >
                      <Download className="h-3.5 w-3.5" /> تنزيل PDF
                    </button>
                    <button
                      type="button"
                      disabled={contractBusy === c._id}
                      onClick={() => toggleArchive(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[10px] font-black text-sky-300 disabled:opacity-50"
                    >
                      {c.archivedAt ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                      {c.archivedAt ? "استعادة" : "أرشفة"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}