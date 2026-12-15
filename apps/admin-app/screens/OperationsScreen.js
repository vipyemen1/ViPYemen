import RecordsScreen from './RecordsScreen';

/**
 * العمليات — port of web AdminOperations.
 * Table: operations. Adds, edits, changes status, archives and deletes.
 */
const config = {
  title: 'العمليات',
  subtitle: 'operations · Supabase',
  table: 'operations',
  searchFields: ['title', 'phone', 'city', 'notes', 'category'],
  searchPlaceholder: 'العنوان / الهاتف / المدينة',
  statusCol: 'status',
  statusOptions: [
    { key: 'pending', label: 'قيد الانتظار' },
    { key: 'in_progress', label: 'جارية' },
    { key: 'completed', label: 'مكتملة' },
    { key: 'cancelled', label: 'ملغاة' },
  ],
  titleOf: (r) => r.title || 'عملية',
  summaryOf: (r) => [
    `${r.category || 'general'} • ${r.city || '-'} • ${r.amount != null ? `${r.amount} ${r.currency || 'YER'}` : '-'}`,
    `الهاتف: ${r.phone || '-'}`,
    r.created_at ? new Date(r.created_at).toLocaleString() : '',
  ].filter(Boolean),
  detailsOf: (r) => [
    ['التصنيف', r.category],
    ['المدينة', r.city],
    ['الهاتف', r.phone],
    ['المبلغ', r.amount != null ? `${r.amount} ${r.currency || 'YER'}` : ''],
    ['ملاحظات', r.notes],
    ['مؤرشفة', r.archived_at ? 'نعم' : 'لا'],
    ['تاريخ الإنشاء', r.created_at ? new Date(r.created_at).toLocaleString() : ''],
  ],
  actionsOf: (r) => [
    r.status !== 'in_progress' && { label: 'بدء', kind: 'warn', patch: { status: 'in_progress' } },
    r.status !== 'completed' && { label: 'إكمال', kind: 'success', patch: { status: 'completed' } },
    r.status !== 'cancelled' && { label: 'إلغاء', kind: 'danger', patch: { status: 'cancelled' } },
    r.archived_at ? { label: 'إلغاء الأرشفة', kind: 'ghost', patch: { archived_at: null } } : { label: 'أرشفة', kind: 'ghost', patch: { archived_at: new Date().toISOString() } },
  ].filter(Boolean),
  editFields: [
    { col: 'title', label: 'العنوان' },
    { col: 'category', label: 'التصنيف' },
    { col: 'city', label: 'المدينة' },
    { col: 'phone', label: 'الهاتف' },
    { col: 'amount', label: 'المبلغ', numeric: true },
    { col: 'currency', label: 'العملة' },
    { col: 'notes', label: 'ملاحظات', multiline: true },
  ],
  createFields: [
    { col: 'title', label: 'العنوان', required: true },
    { col: 'category', label: 'التصنيف', defaultValue: 'general' },
    { col: 'city', label: 'المدينة' },
    { col: 'phone', label: 'الهاتف' },
    { col: 'amount', label: 'المبلغ', numeric: true, defaultValue: '0' },
    { col: 'currency', label: 'العملة', defaultValue: 'YER' },
    { col: 'status', label: 'الحالة', defaultValue: 'pending' },
    { col: 'notes', label: 'ملاحظات', multiline: true },
  ],
  createTitle: 'إضافة عملية',
  emptyText: 'لا توجد عمليات.',
};

export default function OperationsScreen() {
  return <RecordsScreen config={config} />;
}
