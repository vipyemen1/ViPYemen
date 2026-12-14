/**
 * Web Admin Dashboard sections — copied from src/pages/AdminPage.tsx getTabs().
 * Same names, same order, same count (20). Arabic labels are the web labels.
 *
 * `screen` is the React Native route that exists in this app today.
 * `null` means the section is on the web dashboard but is not ported to the
 * app yet; AdminMaster says so instead of showing an empty fake screen.
 */
export const WEB_ADMIN_SECTIONS = [
  { key: 'overview', label: 'نظرة عامة', icon: '📊', screen: 'Dashboard' },
  { key: 'control', label: 'لوحة الكنترول', icon: '🎛️', screen: null },
  { key: 'jobs', label: 'طلبات التوظيف', icon: '💼', screen: null },
  { key: 'applications', label: 'طلبات التوظيف', icon: '📥', screen: null },
  { key: 'real_estate', label: 'طلبات العقارات', icon: '🏠', screen: null },
  { key: 'emarket', label: 'طلبات التسويق الإلكتروني', icon: '🛍️', screen: null },
  { key: 'software', label: 'طلبات البرمجيات', icon: '💻', screen: null },
  { key: 'archived', label: 'الأرشيف', icon: '🗄️', screen: null },
  { key: 'operations', label: 'العمليات', icon: '📋', screen: null },
  { key: 'requests', label: 'طلبات العملاء', icon: '📨', screen: null },
  { key: 'promotions', label: 'إدارة الإعلانات والعروض', icon: '🤝', screen: null },
  { key: 'ads', label: 'الإعلانات الترويجية', icon: '📢', screen: 'Ads' },
  { key: 'offers', label: 'العروض', icon: '👑', screen: 'Offers' },
  { key: 'notifications', label: 'الإشعارات', icon: '🔔', screen: 'Notifications' },
  { key: 'clients', label: 'بيانات العملاء', icon: '👥', screen: 'Users' },
  { key: 'email_campaigns', label: 'الحملات البريدية', icon: '✉️', screen: null },
  { key: 'contracts', label: 'التوثيق الإلكتروني والعقود', icon: '📝', screen: null },
  { key: 'channel_publish', label: 'النشر اليدوي في القنوات', icon: '📤', screen: 'Publishing' },
  { key: 'sources', label: 'المصادر وإخفاء الهوية', icon: '🌳', screen: 'AutoIngest' },
  { key: 'developer', label: 'قسم المطور', icon: '⌨️', screen: 'Settings' },
];

export const WEB_SECTION_COUNT = WEB_ADMIN_SECTIONS.length; // 20
