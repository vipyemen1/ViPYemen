/**
 * Web Admin Dashboard sections — copied from src/pages/AdminPage.tsx getTabs().
 * Same names, same order, same count (20). Arabic labels are the web labels.
 * Icons are the same lucide icons the web imports (see lib/icons.js).
 *
 * Every one of the 20 sections now maps to a real React Native route.
 * `null` would mean a section is not ported yet; AdminMaster says so in that case.
 */
export const WEB_ADMIN_SECTIONS = [
  { key: 'overview', label: 'نظرة عامة', icon: 'LayoutDashboard', screen: 'Dashboard' },
  { key: 'control', label: 'لوحة الكنترول', icon: 'Gauge', screen: 'Control' },
  { key: 'jobs', label: 'طلبات التوظيف', icon: 'Briefcase', screen: 'Listings', params: { category: 'jobs' } },
  { key: 'applications', label: 'طلبات التوظيف', icon: 'Inbox', screen: 'Applications' },
  { key: 'real_estate', label: 'طلبات العقارات', icon: 'Home', screen: 'Listings', params: { category: 'real_estate' } },
  { key: 'emarket', label: 'طلبات التسويق الإلكتروني', icon: 'ShoppingBag', screen: 'Listings', params: { category: 'emarket' } },
  { key: 'software', label: 'طلبات البرمجيات', icon: 'Code2', screen: 'Listings', params: { category: 'software' } },
  { key: 'archived', label: 'الأرشيف', icon: 'Archive', screen: 'Listings', params: { category: 'all', archived: true } },
  { key: 'operations', label: 'العمليات', icon: 'ClipboardList', screen: 'Operations' },
  { key: 'requests', label: 'طلبات العملاء', icon: 'Inbox', screen: 'Requests' },
  { key: 'promotions', label: 'إدارة الإعلانات والعروض', icon: 'Handshake', screen: 'Promotions' },
  { key: 'ads', label: 'الإعلانات الترويجية', icon: 'Megaphone', screen: 'Ads' },
  { key: 'offers', label: 'العروض', icon: 'Crown', screen: 'Offers' },
  { key: 'notifications', label: 'الإشعارات', icon: 'Bell', screen: 'Notifications' },
  { key: 'clients', label: 'بيانات العملاء', icon: 'Users2', screen: 'Clients' },
  { key: 'email_campaigns', label: 'الحملات البريدية', icon: 'Mail', screen: 'EmailCampaigns' },
  { key: 'contracts', label: 'التوثيق الإلكتروني والعقود', icon: 'FileSignature', screen: 'Contracts' },
  { key: 'channel_publish', label: 'النشر اليدوي في القنوات', icon: 'Send', screen: 'Publishing' },
  { key: 'sources', label: 'المصادر وإخفاء الهوية', icon: 'FolderTree', screen: 'AutoIngest' },
  { key: 'developer', label: 'قسم المطور', icon: 'Terminal', screen: 'Settings' },
];

export const WEB_SECTION_COUNT = WEB_ADMIN_SECTIONS.length; // 20
