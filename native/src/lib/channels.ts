import {
  AtSign,
  Camera,
  MessageCircle,
  Music2,
  Play,
  Send,
  Users,
} from "lucide-react-native";

const FACEBOOK_PAGE_URL = "https://www.facebook.com/vipyemen1";
const FACEBOOK_GROUP_URL = "https://www.facebook.com/groups/346010664332427";
const YOUTUBE_URL = "https://www.youtube.com/@vipyemen1";
const TIKTOK_URL = "https://www.tiktok.com/@vip_yemen7";
const WHATSAPP_COMMUNITY_URL = "https://chat.whatsapp.com/FWq6W6zHbDF8kgWlGHSMqb";
const TELEGRAM_CHANNEL_URL = "https://t.me/vipyemen77";
const TELEGRAM_BOT_URL = "https://t.me/vipyemen_bot";
const INSTAGRAM_URL = "https://www.instagram.com/vipyemen1";
const X_URL = "https://x.com/Vipyemen7";

export type NativeChannel = {
  id: string;
  name: string;
  description: string;
  href: string;
  cta: string;
  color: string;
  soft: string;
  icon: typeof Send;
};

/** Official channels — mirrors src/lib/channels.ts on the website. */
export const CHANNELS: NativeChannel[] = [
  {
    id: "telegram",
    name: "قناة تيليجرام",
    description: "أخبار المنصة والعروض الحصرية وكل ما يخص التوظيف والعقارات والتسويق أولاً بأول.",
    href: TELEGRAM_CHANNEL_URL,
    cta: "انضم للقناة",
    color: "#38BDF8",
    soft: "rgba(56,189,248,0.14)",
    icon: Send,
  },
  {
    id: "telegram_bot",
    name: "بوت تيليجرام",
    description: "البوت الرسمي للمنصة — يرد على استفساراتك ويوصلك أحدث العروض لحظة نشرها.",
    href: TELEGRAM_BOT_URL,
    cta: "افتح البوت",
    color: "#38BDF8",
    soft: "rgba(56,189,248,0.14)",
    icon: Send,
  },
  {
    id: "whatsapp",
    name: "مجتمع واتساب",
    description: "كل جديد المنصة — إعلانات وعروض ومنشورات معتمدة تُنشر لحظياً عبر المجتمع الرسمي.",
    href: WHATSAPP_COMMUNITY_URL,
    cta: "انضم للمجتمع",
    color: "#4ADE80",
    soft: "rgba(37,211,102,0.14)",
    icon: MessageCircle,
  },
  {
    id: "facebook",
    name: "صفحة فيسبوك",
    description: "الصفحة الرسمية للمنصة — كل منشور معتمد يُنشر عليها مع رابط المنصة وبيانات التواصل.",
    href: FACEBOOK_PAGE_URL,
    cta: "تابع الصفحة",
    color: "#4DA3FF",
    soft: "rgba(24,119,242,0.14)",
    icon: Users,
  },
  {
    id: "facebook_group",
    name: "مجموعة فيسبوك",
    description: "مجموعة المنصة للنقاش والعروض — تصل فيها الطلبات المعلنة تلقائياً إلى الجمهور.",
    href: FACEBOOK_GROUP_URL,
    cta: "انضم للمجموعة",
    color: "#4DA3FF",
    soft: "rgba(24,119,242,0.14)",
    icon: Users,
  },
  {
    id: "youtube",
    name: "قناة يوتيوب",
    description: "فيديوهات تعريفية بالمنصة وشروحات الخدمات والمنشورات المصوّرة بجودة عالية.",
    href: YOUTUBE_URL,
    cta: "اشترك بالقناة",
    color: "#F87171",
    soft: "rgba(255,0,0,0.14)",
    icon: Play,
  },
  {
    id: "tiktok",
    name: "حساب تيك توك",
    description: "مقاطع قصيرة عن المنصة وأحدث العروض والخدمات — محتوى عملي يصل الجمهور بسرعة.",
    href: TIKTOK_URL,
    cta: "تابع الحساب",
    color: "#67E8F9",
    soft: "rgba(37,244,238,0.14)",
    icon: Music2,
  },
  {
    id: "instagram",
    name: "حساب انستغرام",
    description: "صور ومحتوى مرئي للمنصة — واجهات المنصة وشهادات العملاء وخلاصة العروض.",
    href: INSTAGRAM_URL,
    cta: "تابع الحساب",
    color: "#F9A8D4",
    soft: "rgba(225,48,108,0.14)",
    icon: Camera,
  },
  {
    id: "x",
    name: "حساب X (تويتر)",
    description: "أخبار المنصة والمنشورات الرسمية على X — تغطية سريعة ومتابعة لحظية لكل جديد.",
    href: X_URL,
    cta: "تابع الحساب",
    color: "#FAF7EF",
    soft: "rgba(255,255,255,0.08)",
    icon: AtSign,
  },
];

