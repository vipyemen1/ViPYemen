/**
 * Admin sections — same 20 sections, order and icons as the web dashboard.
 * Every section has a real screen and real actions. No duplicate labels.
 */
export const WEB_ADMIN_SECTIONS = [
  { key: 'overview', label: 'نظرة عامة', icon: 'LayoutDashboard', screen: 'Dashboard', desc: 'إحصائيات الطلبات والمستخدمين والإعلانات والعروض' },
  { key: 'control', label: 'لوحة الكنترول', icon: 'Gauge', screen: 'Control', desc: 'أرقام شاملة، إشعارات مباشرة، أرشفة، فهرسة، فحص القناة' },
  { key: 'jobs', label: 'إعلانات التوظيف', icon: 'Briefcase', screen: 'Listings', params: { category: 'jobs' }, desc: 'مراجعة إعلانات الوظائف المنشورة من المستخدمين' },
  { key: 'applications', label: 'طلبات التوظيف (المتقدمون)', icon: 'Inbox', screen: 'Applications', desc: 'طلبات التوظيف المقدمة على الوظائف' },
  { key: 'real_estate', label: 'طلبات العقارات', icon: 'Home', screen: 'Listings', params: { category: 'real_estate' }, desc: 'مراجعة طلبات العقارات' },
  { key: 'emarket', label: 'طلبات التسويق الإلكتروني', icon: 'ShoppingBag', screen: 'Listings', params: { category: 'emarket' }, desc: 'مراجعة طلبات التسويق الإلكتروني' },
  { key: 'software', label: 'طلبات البرمجيات', icon: 'Code2', screen: 'Listings', params: { category: 'software' }, desc: 'مراجعة طلبات البرمجيات' },
  { key: 'archived', label: 'الأرشيف', icon: 'Archive', screen: 'Listings', params: { category: 'all', archived: true }, desc: 'الطلبات المؤرشفة' },
  { key: 'operations', label: 'العمليات', icon: 'ClipboardList', screen: 'Operations', desc: 'إضافة وتعديل ومتابعة العمليات' },
  { key: 'requests', label: 'طلبات العملاء', icon: 'Inbox', screen: 'Requests', desc: 'طلبات العملاء ورسائل التواصل' },
  { key: 'promotions', label: 'إدارة الإعلانات والعروض', icon: 'Handshake', screen: 'Promotions', desc: 'الناشرون والتحققات والردود وسحب الإعلانات' },
  { key: 'ads', label: 'الإعلانات الترويجية', icon: 'Megaphone', screen: 'Ads', desc: 'إنشاء وتعديل ونشر الإعلانات' },
  { key: 'offers', label: 'العروض', icon: 'Crown', screen: 'Offers', desc: 'إنشاء وتعديل ونشر العروض' },
  { key: 'notifications', label: 'الإشعارات', icon: 'Bell', screen: 'Notifications', desc: 'إرسال الإشعارات وإدارتها' },
  { key: 'clients', label: 'بيانات العملاء', icon: 'Users2', screen: 'Clients', desc: 'دفتر العملاء والمتابعات' },
  { key: 'email_campaigns', label: 'الحملات البريدية', icon: 'Mail', screen: 'EmailCampaigns', desc: 'الحملات والمشتركون' },
  { key: 'contracts', label: 'التوثيق الإلكتروني والعقود', icon: 'FileSignature', screen: 'Contracts', desc: 'إنشاء العقود وتوقيعها ودفعها وأرشفتها' },
  { key: 'channel_publish', label: 'النشر اليدوي في القنوات', icon: 'Send', screen: 'Publishing', desc: 'قناة تلغرام، إرسال تجريبي، نشر الإعلانات والعروض' },
  { key: 'sources', label: 'المصادر وإخفاء الهوية', icon: 'FolderTree', screen: 'AutoIngest', desc: 'المصادر والمراجعة والمحظورات وإخفاء الهوية' },
  { key: 'health', label: 'المراقبة والصحة', icon: 'Activity', screen: 'Health', desc: 'حالة قاعدة البيانات والبوت والقنوات والمصادر والأتمتة والطابور والأخطاء' },
  { key: 'developer', label: 'قسم المطور', icon: 'Terminal', screen: 'Settings', desc: 'إعدادات app_config والصيانة والتكاملات' },
];

export const WEB_SECTION_COUNT = WEB_ADMIN_SECTIONS.length; // 21 (20 original + health monitoring)
