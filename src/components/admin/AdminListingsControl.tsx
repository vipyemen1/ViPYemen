// @ts-nocheck — Phase 3 addendum: full control over listings & offers (all categories)
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useMutation, useQuery } from "@/lib/backendShim";
import { Badge, Button, Card, EmptyState, Input, Label, Modal, Select, Textarea } from "@/components/ui";
import { formatDateTime } from "@/lib/utils";
import {
  CATEGORY_OPTIONS, STATUS_OPTIONS, CURRENCY_OPTIONS, CATEGORY_LABELS, STATUS_LABELS, CURRENCY_LABELS,
  normalizeCategory, normalizeCurrency,
} from "@/lib/listingConstraints";

const CATEGORIES = [{ key: "all", label: "كل الأقسام" }, ...CATEGORY_OPTIONS.map((o) => ({ key: o.value, label: o.label }))];
const STATUSES = [{ key: "all", label: "كل الحالات" }, ...STATUS_OPTIONS.map((o) => ({ key: o.value, label: o.label }))];
// مفاتيح app_config/commission_rates القديمة (realestate/emarket) مستقلة عن قيد listings.category.
const COMMISSION_CATEGORIES = [
  { key: "realestate", label: "العقاري" },
  { key: "jobs", label: "التوظيف" },
  { key: "market", label: "السوق" },
  { key: "emarket", label: "التسويق الإلكتروني" },
];
const STATUS_LABEL: Record<string, string> = STATUS_LABELS;
const CAT_LABEL: Record<string, string> = CATEGORY_LABELS;
const catLabel = (value: any) => CAT_LABEL[normalizeCategory(value)] || String(value || "");

function imagesOf(l: any): string[] {
  const f = l?.fields || {};
  const arr = Array.isArray(f.images) ? f.images.filter(Boolean) : [];
  if (arr.length) return [...arr];
  if (l?.image_url) return [l.image_url];
  if (f.imageUrl) return [f.imageUrl];
  return [];
}

export function AdminListingsControl({ token }: { token: string }) {
  const [tab, setTab] = useState<"list" | "commissions" | "audit">("list");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [images, setImages] = useState<string[]>([]);
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [rateDraft, setRateDraft] = useState<any>(null);

  const data = useQuery(api.promotions.fullControl, { token, category, status, search, limit: 500 });
  const report = useQuery(api.promotions.commissionReport, { token });
  const logs = useQuery(api.promotions.auditLog, { token, limit: 200 });
  const updateFull = useMutation(api.promotions.updateListingFull);
  const setState = useMutation(api.promotions.setListingState);
  const saveCfg = useMutation(api.promotions.saveCommissionConfig);
  const saveOverride = useMutation(api.promotions.saveListingCommission);
  const collectMut = useMutation(api.promotions.collectCommission);

  const listings: any[] = data?.listings || [];
  const stats = data?.stats || {};
  const rates = rateDraft || data?.commissionRates || {};

  async function run(label: string, fn: () => Promise<any>) {
    setBusy(label); setNotice("");
    try { const r = await fn(); setNotice("تم تنفيذ الإجراء بنجاح."); return r; }
    catch (e: any) { setNotice(String(e?.message || e || "تعذّر تنفيذ الإجراء")); }
    finally { setBusy(null); }
  }

  function openEdit(l: any) {
    setEditing(l);
    setImages(imagesOf(l));
    setImageUrl("");
    setForm({
      title: l.title || "", description: l.description || "", price: l.price ?? "",
      currency: normalizeCurrency(l.currency), city: l.city || l.fields?.address || "",
      contact_name: l.contact_name || "", contact_phone: l.contact_phone || "",
      contact_whatsapp: l.contact_whatsapp || "", contact_email: l.contact_email || "",
      category: normalizeCategory(l.category), featured: Boolean(l.fields?.featured), pinned: Boolean(l.fields?.pinned),
    });
  }

  function addImage() {
    const u = imageUrl.trim();
    if (!u) return;
    setImages((prev) => [...prev, u]);
    setImageUrl("");
  }

  async function saveEdit() {
    if (!editing) return;
    if (!String(form.title || "").trim()) { setNotice("العنوان مطلوب"); return; }
    // أعمدة listings الفعلية فقط (تحقق حي 2026-12-31): العنوان هو city.
    const patch: any = {
      title: String(form.title).trim(), description: form.description || "", price: form.price === "" ? null : Number(form.price),
      currency: normalizeCurrency(form.currency), city: String(form.city || "").trim(),
      contact_name: form.contact_name || "", contact_phone: form.contact_phone || "",
      contact_whatsapp: form.contact_whatsapp || "", contact_email: form.contact_email || "",
      category: normalizeCategory(form.category), images,
      image_url: images[0] || null,
      fields: { featured: Boolean(form.featured), pinned: Boolean(form.pinned) },
    };
    const ok = await run("save", () => updateFull({ token, id: editing.id, patch }));
    if (ok) setEditing(null);
  }

  async function doState(l: any, action: string, extra?: any) {
    if (action === "reject") {
      const reason = window.prompt("سبب الرفض (سيصل إلى المعلن):", "");
      if (!reason || !reason.trim()) return;
      await run("state", () => setState({ token, id: l.id, action, reason: reason.trim() }));
      return;
    }
    if (action === "delete") {
      if (!window.confirm(`حذف الإعلان «${l.title}» نهائياً؟`)) return;
    }
    await run("state", () => setState({ token, id: l.id, action, ...(extra || {}) }));
  }

  async function saveRates() {
    const ok = await run("rates", () => saveCfg({ token, rates }));
    if (ok) setRateDraft(null);
  }

  async function saveOverrideFor(row: any) {
    const type = window.prompt("نوع التجاوز: percent أو amount", row.override ? (row.rate?.type || "percent") : "percent");
    if (type === null) return;
    const valueRaw = window.prompt("قيمة التجاوز (اتركها فارغة لإزالة التجاوز):", row.override ? String(row.rate?.value ?? 0) : "");
    if (valueRaw === null) return;
    const override = valueRaw.trim() === "" ? null : { type: type === "amount" || type === "fixed" ? "amount" : "percent", value: Number(valueRaw) || 0 };
    await run("override", () => saveOverride({ token, id: row.id, override }));
  }

  async function collectFor(row: any) {
    const remaining = Math.max(0, Number(row.due || 0) - Number(row.collected || 0));
    const raw = window.prompt(`المبلغ المحصل لإعلان «${row.title}»:`, String(remaining));
    if (raw === null) return;
    const amount = Number(raw);
    if (!(amount > 0)) { setNotice("المبلغ يجب أن يكون أكبر من صفر"); return; }
    await run("collect", async () => {
      const res = await collectMut({ token, id: row.id, amount, currency: row.currency || "USD" });
      // Best-effort mirror into the ledger when available; the commission table is the source of truth.
      return res;
    });
  }

  const auditRows = useMemo(() => {
    const rows = Array.isArray(logs) ? logs : [];
    return rows.filter((r: any) => String(r.entity_type || "").includes("listing") || String(r.action || "").startsWith("listing.") || String(r.action || "").startsWith("commission."));
  }, [logs]);

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-gold-300">التحكم الكامل بالإعلانات والعروض</h2>
            <p className="mt-1 text-xs text-ink-300">قائمة موحدة لكل الأقسام (العقاري، التوظيف، السوق والتسويق الإلكتروني) مع تعديل كامل، نشر فوري، عمولات، وسجل تدقيق.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant={tab === "list" ? "gold" : "ghost"} onClick={() => setTab("list")}>الإعلانات ({stats.total ?? listings.length})</Button>
            <Button variant={tab === "commissions" ? "gold" : "ghost"} onClick={() => setTab("commissions")}>العمولات</Button>
            <Button variant={tab === "audit" ? "gold" : "ghost"} onClick={() => setTab("audit")}>سجل التدقيق</Button>
          </div>
        </div>
        {notice && <p className="mt-2 rounded-lg border border-gold-500/30 bg-gold-500/10 px-3 py-1.5 text-xs text-gold-200">{notice}</p>}
      </Card>

      {tab === "list" && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ["الإجمالي", stats.total], ["منشور", stats.active], ["بانتظار الاعتماد", stats.pending],
              ["موقوف", stats.paused], ["مرفوض", stats.rejected],
            ].map(([label, val]: any) => (
              <Card key={label} className="p-3 text-center">
                <div className="text-[11px] text-ink-300">{label}</div>
                <div className="text-xl font-black text-cream">{val ?? 0}</div>
              </Card>
            ))}
          </div>
          <Card className="p-3">
            <div className="grid gap-2 md:grid-cols-4">
              <Select value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 text-xs">
                {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </Select>
              <Select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 text-xs">
                {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </Select>
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث بالعنوان أو المدينة أو التواصل…" className="h-9 text-xs md:col-span-2" />
            </div>
          </Card>

          {listings.length === 0 ? <EmptyState title="لا توجد إعلانات مطابقة" hint="غيّر التصفية أو البحث." /> : (
            <div className="space-y-2">
              {listings.map((l: any) => {
                const f = l.fields || {};
                const paused = f.paused || l.status === "archived";
                const imgs = imagesOf(l);
                return (
                  <Card key={l.id} className="p-3">
                    <div className="flex flex-wrap items-start gap-3">
                      {imgs[0] ? <img src={imgs[0]} alt="" className="h-16 w-24 shrink-0 rounded-lg border border-ink-700 object-cover" /> : <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg border border-dashed border-ink-700 text-[10px] text-ink-400">بلا صورة</div>}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-cream">{l.title}</span>
                          <Badge>{STATUS_LABEL[l.status] || l.status}</Badge>
                          <Badge>{catLabel(l.category)}</Badge>
                          {paused && <Badge>إيقاف مؤقت</Badge>}
                          {f.featured && <Badge>مميز</Badge>}
                          {f.pinned && <Badge>مثبت</Badge>}
                        </div>
                        <p className="mt-1 line-clamp-1 text-[11px] text-ink-300">{l.description}</p>
                        <p className="mt-1 text-[11px] text-ink-400">
                          {l.price != null ? `${l.price} ${l.currency || ""}` : "بدون سعر"} • {l.city || "—"} • {l.contact_phone || "—"} • {imgs.length} صورة
                          {l.admin_note ? ` • سبب الرفض: ${l.admin_note}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => openEdit(l)} className="rounded-lg border border-gold-500/40 bg-gold-500/10 px-2.5 py-1.5 text-[11px] font-bold text-gold-200">فتح وتعديل كامل</button>
                      {l.status !== "active" && <button type="button" disabled={!!busy} onClick={() => doState(l, "approve", { days: 30 })} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white">اعتماد ونشر</button>}
                      {l.status === "active" && <button type="button" disabled={!!busy} onClick={() => doState(l, "republish", { days: 30 })} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white">إعادة نشر</button>}
                      {l.status !== "rejected" && <button type="button" disabled={!!busy} onClick={() => doState(l, "reject")} className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300">رفض مع سبب</button>}
                      {!paused ? <button type="button" disabled={!!busy} onClick={() => doState(l, "pause")} className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300">إيقاف مؤقت</button> : <button type="button" disabled={!!busy} onClick={() => doState(l, "republish", { days: 30 })} className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">إلغاء الإيقاف</button>}
                      <button type="button" disabled={!!busy} onClick={() => doState(l, f.featured ? "unfeature" : "feature")} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-[11px] font-bold text-ink-200">{f.featured ? "إلغاء التمييز" : "تمييز"}</button>
                      <button type="button" disabled={!!busy} onClick={() => doState(l, f.pinned ? "unpin" : "pin")} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-[11px] font-bold text-ink-200">{f.pinned ? "إلغاء التثبيت" : "تثبيت"}</button>
                      <button type="button" disabled={!!busy} onClick={() => doState(l, "delete")} className="rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-300">حذف</button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "commissions" && (
        <div className="space-y-3">
          <Card className="p-4">
            <h3 className="mb-2 text-sm font-black text-cream">نسبة أو مبلغ العمولة لكل قسم</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {COMMISSION_CATEGORIES.map((c) => {
                const r = rates[c.key] || { type: "percent", value: 0 };
                return (
                  <div key={c.key} className="rounded-xl border border-ink-700 p-2">
                    <Label>{c.label}</Label>
                    <div className="mt-1 flex gap-1">
                      <Select value={r.type || "percent"} onChange={(e) => setRateDraft({ ...rates, [c.key]: { type: e.target.value, value: r.value ?? 0 } })} className="h-8 text-[11px]">
                        <option value="percent">نسبة %</option>
                        <option value="amount">مبلغ ثابت</option>
                      </Select>
                      <Input type="number" value={r.value ?? 0} onChange={(e) => setRateDraft({ ...rates, [c.key]: { type: r.type || "percent", value: Number(e.target.value) } })} className="h-8 text-[11px]" />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button onClick={saveRates} disabled={!!busy}>حفظ إعدادات العمولات</Button>
              <Button variant="ghost" onClick={() => setRateDraft(null)}>تراجع</Button>
              <span className="text-[11px] text-ink-300">إجمالي مستحق: {(report?.totals?.due ?? 0).toLocaleString()} • محصل: {(report?.totals?.collected ?? 0).toLocaleString()} • متبقي: {(report?.totals?.outstanding ?? 0).toLocaleString()}</span>
            </div>
          </Card>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-right text-[11px]">
              <thead className="border-b border-ink-700 text-ink-300">
                <tr>
                  <th className="p-2">الإعلان</th><th className="p-2">القسم</th><th className="p-2">السعر</th>
                  <th className="p-2">العمولة المطبقة</th><th className="p-2">مستحق</th><th className="p-2">محصل</th>
                  <th className="p-2">الحالة</th><th className="p-2">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {(report?.rows || []).map((row: any) => (
                  <tr key={row.id} className="border-b border-ink-800/60">
                    <td className="p-2 font-bold text-cream">{row.title}</td>
                    <td className="p-2">{catLabel(row.category)}</td>
                    <td className="p-2">{row.price ?? "—"} {row.currency}</td>
                    <td className="p-2">{row.rate?.value ?? 0} {row.rate?.type === "amount" || row.rate?.type === "fixed" ? "(مبلغ)" : "%"} {row.override ? "• تجاوز" : ""}</td>
                    <td className="p-2">{Number(row.due || 0).toLocaleString()}</td>
                    <td className="p-2">{Number(row.collected || 0).toLocaleString()}</td>
                    <td className="p-2">{row.commissionStatus}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        <button type="button" disabled={!!busy} onClick={() => saveOverrideFor(row)} className="rounded border border-ink-600 px-2 py-1">تجاوز</button>
                        <button type="button" disabled={!!busy} onClick={() => collectFor(row)} className="rounded border border-emerald-500/40 px-2 py-1 text-emerald-300">تحصيل</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(report?.rows || []).length === 0 && <EmptyState title="لا توجد عمولات بعد" />}
          </Card>
        </div>
      )}

      {tab === "audit" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-right text-[11px]">
            <thead className="border-b border-ink-700 text-ink-300">
              <tr><th className="p-2">الوقت</th><th className="p-2">من</th><th className="p-2">الإجراء</th><th className="p-2">المعرّف</th><th className="p-2">التفاصيل</th></tr>
            </thead>
            <tbody>
              {auditRows.map((r: any) => (
                <tr key={r.id} className="border-b border-ink-800/60 align-top">
                  <td className="p-2 whitespace-nowrap">{r.created_at ? formatDateTime(r.created_at) : "—"}</td>
                  <td className="p-2">{r.actor_email || r.actor_id || "—"}</td>
                  <td className="p-2 font-bold text-gold-200">{r.action}</td>
                  <td className="p-2" dir="ltr">{String(r.entity_id || "")}</td>
                  <td className="p-2"><pre className="max-w-md overflow-x-auto whitespace-pre-wrap text-[10px] text-ink-300" dir="ltr">{JSON.stringify(r.details || {}, null, 0)}</pre></td>
                </tr>
              ))}
            </tbody>
          </table>
          {auditRows.length === 0 && <EmptyState title="لا يوجد سجل تدقيق إعلانات بعد" />}
        </Card>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={`تعديل الإعلان: ${editing?.title || ""}`} wide>
        {editing && (
          <div className="space-y-3">
            <div><Label>العنوان *</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div><Label>الوصف</Label><Textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div><Label>السعر</Label><Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
              <div><Label>العملة</Label>
                <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  {Array.from(new Set([...CURRENCY_OPTIONS.map((o) => o.value), String(form.currency || "")].filter(Boolean))).map((code) => (
                    <option key={code} value={code}>{CURRENCY_LABELS[code] ? `${code} — ${CURRENCY_LABELS[code]}` : code}</option>
                  ))}
                </Select>
              </div>
              <div><Label>القسم</Label>
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {CATEGORIES.filter((c) => c.key !== "all").map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><Label>المدينة / العنوان</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><Label>اسم جهة التواصل</Label><Input value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></div>
              <div><Label>هاتف التواصل</Label><Input value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} dir="ltr" /></div>
              <div><Label>واتساب</Label><Input value={form.contact_whatsapp} onChange={(e) => setForm({ ...form, contact_whatsapp: e.target.value })} dir="ltr" /></div>
              <div><Label>البريد الإلكتروني</Label><Input value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} dir="ltr" /></div>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-xs text-ink-200"><input type="checkbox" checked={!!form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} /> تمييز الإعلان</label>
              <label className="flex items-center gap-2 text-xs text-ink-200"><input type="checkbox" checked={!!form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> تثبيت الإعلان</label>
            </div>

            <div className="rounded-xl border border-ink-700 p-3">
              <Label>الصور (إضافة، حذف، استبدال، ترتيب)</Label>
              <div className="mt-2 flex gap-2">
                <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="رابط صورة جديد https://…" dir="ltr" className="text-left text-xs" />
                <Button type="button" variant="ghost" onClick={addImage}>إضافة</Button>
              </div>
              <div className="mt-2 space-y-2">
                {images.map((u, i) => (
                  <div key={`${u}-${i}`} className="flex items-center gap-2 rounded-lg border border-ink-800 p-2">
                    <img src={u} alt="" className="h-12 w-16 rounded object-cover" />
                    <span className="min-w-0 flex-1 truncate text-[10px] text-ink-300" dir="ltr">{u}</span>
                    <button type="button" disabled={i === 0} onClick={() => setImages((p) => { const n = [...p]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className="rounded border border-ink-600 px-2 py-1 text-[10px]">↑</button>
                    <button type="button" disabled={i === images.length - 1} onClick={() => setImages((p) => { const n = [...p]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} className="rounded border border-ink-600 px-2 py-1 text-[10px]">↓</button>
                    <button type="button" onClick={() => { const v = window.prompt("رابط الصورة البديلة:", u); if (v && v.trim()) setImages((p) => p.map((x, j) => j === i ? v.trim() : x)); }} className="rounded border border-gold-500/40 px-2 py-1 text-[10px] text-gold-200">استبدال</button>
                    <button type="button" onClick={() => setImages((p) => p.filter((_, j) => j !== i))} className="rounded border border-rose-500/40 px-2 py-1 text-[10px] text-rose-300">حذف</button>
                  </div>
                ))}
                {images.length === 0 && <p className="text-[11px] text-ink-400">لا توجد صور.</p>}
              </div>
            </div>

            {editing.fields?.commissionOverride && <p className="text-[11px] text-ink-300">تجاوز العمولة الحالي: {editing.fields.commissionOverride.value} ({editing.fields.commissionOverride.type})</p>}

            <div className="flex flex-wrap gap-2">
              <Button onClick={saveEdit} disabled={!!busy || busy === "save"}>حفظ التعديلات</Button>
              <Button variant="success" disabled={!!busy} onClick={async () => { const ok = await saveEdit(); if (!ok) return; await run("state", () => setState({ token, id: editing.id, action: "republish", days: 30 })); setEditing(null); }}>حفظ وإعادة نشر فوري</Button>
              <Button variant="ghost" onClick={() => setEditing(null)}>إلغاء</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
