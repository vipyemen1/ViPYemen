// @ts-nocheck — V6.28.0 Supabase migration
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Clock, FileText, ListChecks, Mail, MessageCircle, ShieldCheck, Trash2 } from "lucide-react-native";
import { InfoBlock, InfoPage } from "@/components/InfoPage";
import { openUrl } from "@/lib/utils";
import { colors, fonts, radius } from "@/theme";

const STEPS = [
  {
    icon: MessageCircle,
    title: "١) أرسل طلب الحذف",
    body:
      "من واتساب المنصة 00967711780999 أو من البريد ViPYemen1@outlook.com، واذكر «طلب حذف بيانات» مع رقم هاتفك أو بريد حسابك في المنصة. وإن سجّلت الدخول عبر فيسبوك، أرسل الطلب من نفس الحساب كي نتحقق منه.",
  },
  {
    icon: ListChecks,
    title: "٢) ما الذي يُحذف",
    body:
      "حسابك وبياناته (الاسم · الهاتف · البريد · الصورة) · طلباتك وعروضك وملفاتها المرفوعة · سجل رسائلك مع تقديم الخدمة · معرّفك لدى فيسبوك إن ربطته · بيانات الجلسات والأجهزة. تُحذف الصور والملفات من التخزين السحابي كذلك، ولا نُبقي نسخاً بعد الحذف.",
  },
  {
    icon: Clock,
    title: "٣) المدة",
    body:
      "نُنفّذ الحذف خلال ٣٠ يوماً كحد أقصى من التحقق من الطلب، ونرسل لك تأكيداً بالتنفيذ. وبعض السجلات المالية المرتبطة بوثيقة سند دفع يفرض القانون الاحتفاظ بها مدة أقصاها سنتان ثم تُحذف، وتُحفظ مجرّدة من أي بيانات اتصال.",
  },
  {
    icon: ShieldCheck,
    title: "٤) لا حاجة لتطبيق أو حساب لإتمام الحذف",
    body:
      "يمكنك طلب الحذف بلا فتح التطبيق: أرسل رسالة من الرقم المسجّل نفسه إلى واتساب المنصة أو إلى البريد، وسنعالج الطلب ونؤكده لك كتابةً. وإن حذفت حسابك من داخل المنصة، يُحذف فوراً مع بياناته.",
  },
];

export default function DataDeletionScreen() {
  return (
    <InfoPage title="حذف البيانات" subtitle="حقّك محفوظ — تحذف بياناتك متى شئت بطلب واحد">
      <View style={styles.hero}>
        <Trash2 size={27} color={colors.gold} />
        <Text style={styles.heroText}>سياسة وطريقة حذف البيانات</Text>
      </View>

      {STEPS.map((step) => {
        const Icon = step.icon;
        return (
          <View key={step.title} style={styles.step}>
            <View style={styles.stepHead}>
              <View style={styles.stepIcon}>
                <Icon size={18} color={colors.gold} />
              </View>
              <Text style={styles.stepTitle}>{step.title}</Text>
            </View>
            <Text style={styles.stepBody}>{step.body}</Text>
          </View>
        );
      })}

      <Pressable onPress={() => openUrl("https://wa.me/967711780999")} style={styles.contact}>
        <MessageCircle size={18} color={colors.green} />
        <Text style={styles.contactText}>واتساب المنصة: 00967711780999</Text>
      </Pressable>
      <Pressable
        onPress={() =>
          openUrl("mailto:ViPYemen1@outlook.com?subject=%D8%B7%D9%84%D8%A8%20%D8%AD%D8%B0%D9%81%20%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA")
        }
        style={styles.contact}
      >
        <Mail size={18} color={colors.gold} />
        <Text style={styles.contactText}>ViPYemen1@outlook.com</Text>
      </Pressable>

      <InfoBlock title="ملاحظة لمستخدمي فيسبوك">
        {"إذا طلبت حذف بياناتك المرتبطة بتسجيل الدخول عبر فيسبوك، أرسل لنا رمز الحذف (Confirmation Code) في الرسالة نفسها، وسنؤكد لك اكتمال الحذف برمز حالة (Status URL) عبر البريد — كما تشترط Meta في سياسة حذف البيانات."}
      </InfoBlock>

      <View style={styles.note}>
        <FileText size={16} color={colors.gold} />
        <Text style={styles.noteText}>رابط سياسة الخصوصية: vi-p-yemen.vercel.app/privacy</Text>
      </View>
    </InfoPage>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row-reverse", alignItems: "center", gap: 9, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: "rgba(212,175,55,0.06)", padding: 15 },
  heroText: { flex: 1, fontFamily: fonts.black, fontSize: 16, color: colors.text, textAlign: "right" },
  step: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, padding: 14, gap: 7 },
  stepHead: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  stepIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: "rgba(212,175,55,0.12)", alignItems: "center", justifyContent: "center" },
  stepTitle: { flex: 1, fontFamily: fonts.black, fontSize: 14, color: colors.goldSoft, textAlign: "right" },
  stepBody: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 23, color: colors.muted, textAlign: "right" },
  contact: { flexDirection: "row-reverse", alignItems: "center", gap: 9, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, padding: 13 },
  contactText: { fontFamily: fonts.bold, fontSize: 12, color: colors.text, textAlign: "right" },
  note: { flexDirection: "row-reverse", alignItems: "center", gap: 7, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: "rgba(212,175,55,0.06)", padding: 12 },
  noteText: { flex: 1, fontFamily: fonts.bold, fontSize: 11, color: colors.goldSoft, textAlign: "right" },
});
