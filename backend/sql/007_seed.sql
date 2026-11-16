-- ViP Yemen — Seed Data
-- بيانات بذرية فقط. المخطط نفسه (الجداول/الفهارس/السياسات/الدوال/العروض)
-- مصدره الوحيد supabase/migrations/ ولا يتكرر هنا.

-- =============================================================================
-- INITIAL ADS
-- =============================================================================

INSERT INTO public.ads (title, message, status, priority) VALUES
  ('مرحباً بكم في ViP Yemen', 'منصة التوظيف والتسويق العقاري والإلكتروني والخدمات البرمجية في اليمن', 'active', 10),
  ('تواصل معنا', 'للإعلان أو الاستفسار: واتساب 00967711780999', 'active', 8),
  ('عروض حصرية', 'تابع قسم العروض الترويجية — خصومات وخدمات مميزة', 'active', 6),
  ('وظائف شاغرة', 'تحقق من قسم التوظيف للفرص الحالية والوظائف المتوفرة', 'active', 7),
  ('عقارات للبيع', 'أراضي ومنازل وفيلات بأسعار منافسة في جميع المناطق', 'active', 9);

-- =============================================================================
-- INITIAL OFFERS
-- =============================================================================

INSERT INTO public.offers (title, description, original_price, offer_price, discount_percent, is_featured, status) VALUES
  ('باقة التسويق الشامل', 'حملة تسويقية متكاملة لمنشأتك على جميع منصات التواصل الاجتماعي — تصميم إعلانات، نشر دوري، وتقارير أداء.', 200000, 150000, 25, true, 'published'),
  ('تصميم شعار احترافي', 'تصميم هوية بصرية كاملة لعلامتك التجارية: شعار + بطاقات + ألوان وخطوط — بجودة عالمية.', 80000, 50000, 37, false, 'published'),
  ('تطوير موقع متكامل', 'موقع ويب متجاوب مع لوحة تحكم إدارية ونظام إدارة محتوى — يشمل الاستضافة والنطاق للسنة الأولى.', 600000, 450000, 25, true, 'published'),
  ('تطبيق موبايل احترافي', 'تطبيق Android + iOS متكامل مع لوحة تحكم وإشعارات — يصلح لمتجر أو منصة خدمات.', 800000, 600000, 25, false, 'published'),
  ('حملة إعلانية متكاملة', 'حملة إعلانية على Google Ads + Facebook + Instagram لمدة شهر مع تقارير أداء أسبوعية.', 150000, 100000, 33, true, 'published');

-- =============================================================================
-- INITIAL SETTINGS
-- =============================================================================

INSERT INTO public.settings (key, value) VALUES
  ('platform_name', '"ViP Yemen"'),
  ('platform_name_ar', '"منصة ViP Yemen"'),
  ('whatsapp_number', '"00967711780999"'),
  ('email', '"ViPYemen1@outlook.com"'),
  ('telegram_channel', '"@vipyemen77"'),
  ('telegram_bot', '"@vipyemen_bot"'),
  ('facebook_page', '"https://www.facebook.com/vipyemen1"'),
  ('facebook_group', '"https://www.facebook.com/groups/346010664332427"'),
  ('instagram', '"https://www.instagram.com/vipyemen1"'),
  ('twitter', '"https://x.com/Vipyemen7"'),
  ('youtube', '"https://www.youtube.com/@vipyemen1"'),
  ('tiktok', '"https://www.tiktok.com/@vip_yemen7"'),
  ('whatsapp_community', '"https://chat.whatsapp.com/FWq6W6zHbDF8kgWlGHSMqb"'),
  ('location', '"اليمن — صنعاء"'),
  ('copyright', '"© 2026 VIP Yemen — All Rights Reserved — Owned by Eng. Ali Al-Dahan"'),
  ('default_currency', '"YER"'),
  ('auto_publish', 'true'),
  ('require_phone_verification', 'true'),
  ('maintenance_mode', 'false');

-- =============================================================================
-- INITIAL ADMIN USER
-- ⚠️ لا تُكتب كلمة مرور في المستودع إطلاقاً: أي كلمة مرور هنا تصبح عامة
--    ومكشوفة لمن يقرأ الشيفرة. يُنشأ الحساب بكلمة مرور عشوائية غير معروفة
--    (must_change_password = true)، وتُضبط كلمة المرور الحقيقية من لوحة
--    الإدارة أو من رابط استعادة كلمة المرور بعد التثبيت.
-- =============================================================================

INSERT INTO public.users (email, name, password_hash, role, must_change_password) VALUES
  ('ViPYemen1@outlook.com', 'المهندس علي درهم الدحان', crypt(encode(gen_random_bytes(32), 'hex'), gen_salt('bf')), 'admin', true);

SELECT 'Seed data inserted successfully' as status;