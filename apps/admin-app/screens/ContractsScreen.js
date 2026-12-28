import RecordsScreen from './RecordsScreen';

/**
 * التوثيق الإلكتروني والعقود — port of web AdminContracts.
 * Table: contracts (migration 20261215000000_v6303_admin_tables.sql).
 */
const config = {
  title: 'التوثيق الإلكتروني والعقود',
  subtitle: 'contracts · Supabase',
  table: 'contracts',
  searchFields: ['title', 'phone', 'party_a', 'party_b', 'national_id', 'body'],
  searchPlaceholder: 'العنوان / الهاتف / الأطراف / الهوية',
  statusCol: 'status',
  statusOptions: [
    { key: 'draft', label: 'مسودة' },
    { key: 'signed', label: 'موقّع' },
    { key: 'paid', label: 'مدفوع' },
    { key: 'void', label: 'ملغى' },
  ],
  statsOf: (rows) => {
    const live = rows.filter((r) => r.status !== 'void');
    const sum = (list, key) => list.reduce((a, r) => a + (Number(r[key]) || 0), 0);
    const cur = live[0]?.currency || 'YER';
    return [
      { label: 'الوثائق', value: String(rows.length) },
      { label: 'موقّعة', value: String(live.filter((r) => r.status === 'signed').length) },
      { label: 'بانتظار التوقيع', value: String(live.filter((r) => r.status === 'draft').length) },
      { label: 'مسدَّدة', value: String(live.filter((r) => r.status === 'paid').length) },
      { label: `إجمالي المبالغ (${cur})`, value: sum(live, 'amount').toLocaleString() },
      { label: `عمولة المنصة (${cur})`, value: sum(live, 'commission').toLocaleString() },
      { label: 'عمولة محصّلة', value: sum(live.filter((r) => r.status === 'paid'), 'commission').toLocaleString() },
      { label: 'عمولة متبقية', value: sum(live.filter((r) => r.status !== 'paid'), 'commission').toLocaleString(), color: '#f59e0b' },
    ];
  },
  titleOf: (r) => r.title || 'عقد',
  summaryOf: (r) => [
    `${r.party_a || '-'} ↔ ${r.party_b || '-'}`,
    `${r.amount != null ? `${r.amount} ${r.currency || 'YER'}` : '-'} • ${r.phone || '-'}`,
    r.created_at ? new Date(r.created_at).toLocaleString() : '',
  ].filter(Boolean),
  detailsOf: (r) => [
    ['الطرف الأول', r.party_a],
    ['الطرف الثاني', r.party_b],
    ['رقم الهوية', r.national_id],
    ['الهاتف', r.phone],
    ['المبلغ', r.amount != null ? `${r.amount} ${r.currency || 'YER'}` : ''],
    ['عمولة المنصة', r.commission != null ? `${r.commission} ${r.currency || 'YER'}` : ''],
    ['رقم السند', r.receipt_no],
    ['التوقيع الإلكتروني', r.signature ? 'مسجّل' : 'غير موقّع'],
    ['النص', r.body],
    ['ملاحظات', r.notes],
    ['رابط التسجيل الصوتي', r.voice_url],
    ['وقت التوقيع', r.signed_at ? new Date(r.signed_at).toLocaleString() : ''],
    ['وقت الدفع', r.paid_at ? new Date(r.paid_at).toLocaleString() : ''],
    ['مؤرشف', r.archived_at ? 'نعم' : 'لا'],
  ],
  actionsOf: (r) => [
    r.status === 'draft' && { label: 'توقيع', kind: 'warn', patch: { status: 'signed', signed_at: new Date().toISOString() } },
    r.status !== 'paid' && { label: 'تم الدفع', kind: 'success', patch: { status: 'paid', paid_at: new Date().toISOString() } },
    r.status !== 'void' && { label: 'إلغاء العقد', kind: 'danger', patch: { status: 'void' }, confirm: 'إلغاء العقد' },
    r.status === 'signed' && { label: 'إلغاء العقد', kind: 'danger', patch: { status: 'void' }, confirm: 'إلغاء العقد' },
    !r.archived_at && { label: 'أرشفة', kind: 'ghost', patch: { archived_at: new Date().toISOString() } },
    !!r.archived_at && { label: 'استعادة من الأرشيف', kind: 'success', patch: { archived_at: null } },
  ].filter(Boolean),
  editFields: [
    { col: 'title', label: 'العنوان' },
    { col: 'party_a', label: 'الطرف الأول' },
    { col: 'party_b', label: 'الطرف الثاني' },
    { col: 'national_id', label: 'رقم الهوية' },
    { col: 'phone', label: 'الهاتف' },
    { col: 'amount', label: 'المبلغ', numeric: true },
    { col: 'commission', label: 'عمولة المنصة', numeric: true },
    { col: 'currency', label: 'العملة' },
    { col: 'body', label: 'نص العقد', multiline: true },
    { col: 'voice_url', label: 'رابط التسجيل الصوتي' },
    { col: 'notes', label: 'ملاحظات', multiline: true },
  ],
  createFields: [
    { col: 'title', label: 'عنوان العقد', required: true },
    { col: 'party_a', label: 'الطرف الأول' },
    { col: 'party_b', label: 'الطرف الثاني' },
    { col: 'national_id', label: 'رقم الهوية' },
    { col: 'phone', label: 'الهاتف', required: true },
    { col: 'amount', label: 'المبلغ', numeric: true, defaultValue: '0' },
    { col: 'commission', label: 'عمولة المنصة', numeric: true, defaultValue: '0' },
    { col: 'currency', label: 'العملة', defaultValue: 'YER' },
    { col: 'body', label: 'نص العقد', multiline: true },
    { col: 'voice_url', label: 'رابط التسجيل الصوتي' },
  ],
  createTitle: 'إنشاء عقد جديد',
  emptyText: 'لا توجد عقود.',
};

export default function ContractsScreen() {
  return <RecordsScreen config={config} />;
}
