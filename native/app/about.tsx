// @ts-nocheck — V6.28.0 Supabase migration
import { Text } from "react-native";
import { InfoBlock, InfoPage } from "@/components/InfoPage";
import { colors } from "@/theme";

export default function AboutScreen() {
  return (
    <InfoPage title="عن ViP Yemen" subtitle="منصة يمنية للتوظيف والتسويق والعقارات والبرمجيات">
      <InfoBlock title="من نحن">
        ViP Yemen منصة رقمية يمنية تجمع الوظائف والتسويق العقاري والسوق الإلكتروني والخدمات البرمجية في مكان واحد،
        مع مراجعة إدارية لكل إعلان قبل النشر وتواصل مباشر بين الأطراف.
      </InfoBlock>
      <InfoBlock title="تطبيق أصلي">
        هذا التطبيق مبني بتقنية React Native/Expo، أي واجهات native فعلية تعمل مباشرة على Android وiOS، وليس غلاف
        WebView. يستخدم نفس قاعدة بيانات Convex ونفس منطق المنصة، مع تخزين محلي للاستخدام دون اتصال.
      </InfoBlock>
      <InfoBlock title="الملكية والحقوق">
        جميع الحقوق محفوظة للمهندس علي درهم الدحان. اسم الحزمة:
        {"\n"}com.vip.yemen
      </InfoBlock>
      <InfoBlock title="الخصوصية">
        لا تُنشر أرقام هواتف الباحثين عن عمل للعامة. تتم حماية بيانات التواصل وتظهر للإدارة المصرح لها فقط،
        بينما تمر طلبات التقديم عبر قنوات المنصة.
      </InfoBlock>
      <InfoBlock title="التواصل">
        واتساب المنصة: 967711780999
        {"\n"}البريد: ViPYemen1@outlook.com
        {"\n"}الموقع الرسمي: https://vi-p-yemen.vercel.app
        {"\n"}الموقع الثاني: https://vi-p-yemen.vercel.app
      </InfoBlock>
      <Text style={{ color: colors.faint, fontSize: 10, textAlign: "center", lineHeight: 18 }}>
        الإدارة الكاملة متاحة على الويب عبر vi-p-yemen.vercel.app/admin
      </Text>
    </InfoPage>
  );
}
