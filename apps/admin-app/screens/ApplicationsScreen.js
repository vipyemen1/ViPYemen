import RecordsScreen from './RecordsScreen';

/**
 * طلبات التوظيف — port of web AdminJobApplications.
 * Table: job_applications (migration 20261215000000_v6303_admin_tables.sql).
 */
const config = {
  title: 'طلبات التوظيف',
  subtitle: 'job_applications · Supabase',
  table: 'job_applications',
  searchFields: ['name', 'phone', 'job_title', 'email', 'city', 'cover_note'],
  searchPlaceholder: 'الاسم / الهاتف / الوظيفة / المدينة',
  statusCol: 'status',
  statusOptions: [
    { key: 'new', label: 'جديد' },
    { key: 'reviewing', label: 'قيد المراجعة' },
    { key: 'shortlisted', label: 'قائمة مختصرة' },
    { key: 'interview', label: 'مقابلة' },
    { key: 'hired', label: 'تم التعيين' },
    { key: 'rejected', label: 'مرفوض' },
  ],
  titleOf: (r) => r.name || r.job_title || 'متقدم',
  summaryOf: (r) => [
    `${r.job_title || '-'} • ${r.city || '-'} • ${r.phone || '-'}`,
    r.email ? `البريد: ${r.email}` : 'بدون بريد',
    r.created_at ? new Date(r.created_at).toLocaleString() : '',
  ].filter(Boolean),
  detailsOf: (r) => [
    ['الوظيفة', r.job_title],
    ['الاسم', r.name],
    ['الهاتف', r.phone],
    ['البريد', r.email],
    ['المدينة', r.city],
    ['السيرة (رابط)', r.cv_url],
    ['رسالة التقديم', r.cover_note],
    ['ملاحظة الإدارة', r.admin_note],
    ['تاريخ التقديم', r.created_at ? new Date(r.created_at).toLocaleString() : ''],
  ],
  actionsOf: (r) => [
    r.status !== 'shortlisted' && { label: 'قائمة مختصرة', kind: 'warn', patch: { status: 'shortlisted' } },
    r.status !== 'interview' && { label: 'مقابلة', kind: 'ghost', patch: { status: 'interview' } },
    r.status !== 'hired' && { label: 'تعيين', kind: 'success', patch: { status: 'hired' } },
    r.status !== 'rejected' && { label: 'رفض', kind: 'danger', patch: { status: 'rejected' } },
  ].filter(Boolean),
  editFields: [
    { col: 'job_title', label: 'الوظيفة' },
    { col: 'name', label: 'الاسم' },
    { col: 'phone', label: 'الهاتف' },
    { col: 'email', label: 'البريد' },
    { col: 'city', label: 'المدينة' },
    { col: 'cv_url', label: 'رابط السيرة الذاتية' },
    { col: 'cover_note', label: 'رسالة التقديم', multiline: true },
    { col: 'admin_note', label: 'ملاحظة الإدارة', multiline: true },
  ],
  emptyText: 'لا توجد طلبات توظيف.',
};

export default function ApplicationsScreen() {
  return <RecordsScreen config={config} />;
}
