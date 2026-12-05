// @ts-nocheck — V6.28.0 Supabase migration
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation } from "@/lib/hooks";
import { useOptionalQuery } from "@/lib/useOptionalQuery";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Landmark,
  Search,
  ShieldCheck,
  Smartphone,
  UploadCloud,
  Wallet,
  XCircle,
} from "lucide-react-native";
import { api } from "@/lib/api";
import { useResponsive } from "@/lib/responsive";
import { openUrl } from "@/lib/utils";
import { Card, Field, Screen } from "@/components/ui";
import { Ownership } from "@/components/AppFooter";
import { colors, fonts, radius, SITE_URL } from "@/theme";

const PAYMENT_PHONE = "967773597404";

const METHODS = [
  {
    key: "kuraimi",
    label: "حساب بنك الكريمي",
    note: "رقم الحساب البنكي — تحويل بنكي",
    account: "121147699",
    qr: `${SITE_URL}/qr/qr-kuraimi.png`,
    icon: Landmark,
    color: colors.violet,
    soft: colors.violetSoft,
  },
  {
    key: "jawali",
    label: "محفظة جوالي",
    note: "رقم المحفظة = رقم الحساب",
    account: "773597404",
    qr: `${SITE_URL}/qr/qr-jawali.png`,
    icon: Smartphone,
    color: colors.blue,
    soft: colors.blueSoft,
  },
  {
    key: "jaib",
    label: "محفظة جيب",
    note: "رقم المحفظة = رقم الحساب",
    account: "773597404",
    qr: `${SITE_URL}/qr/qr-jaib.png`,
    icon: Wallet,
    color: colors.red,
    soft: colors.redSoft,
  },
] as const;

type MethodKey = (typeof METHODS)[number]["key"];

const STATUS: Record<string, { label: string; color: string; soft: string; Icon: typeof Clock3 }> = {
  pending: { label: "قيد التدقيق", color: colors.amber, soft: colors.amberSoft, Icon: Clock3 },
  confirmed: { label: "تم التأكيد", color: colors.blue, soft: colors.blueSoft, Icon: CheckCircle2 },
  settled: { label: "مُسوَّى ومؤرشف", color: colors.green, soft: colors.greenSoft, Icon: FileCheck2 },
  rejected: { label: "مرفوض", color: colors.red, soft: colors.redSoft, Icon: XCircle },
};

export default function PaymentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { pagePadding, isTablet } = useResponsive();

  const qrUrls = (useOptionalQuery<Record<string, string | null>>(api.payments.getQrUrls, {}) || {}) as Record<string, string | null>;
  const submitPayment = useMutation(api.payments.submitPayment);
  const generateUploadUrl = useMutation(api.storage.generateUploadUrl);

  const [method, setMethod] = useState<MethodKey>("kuraimi");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("YER");
  const [payerName, setPayerName] = useState("");
  const [payerPhone, setPayerPhone] = useState("");
  const [reference, setReference] = useState("");
  const [purpose, setPurpose] = useState("");
  const [notes, setNotes] = useState("");
  const [proofStorageId, setProofStorageId] = useState<string | null>(null);
  const [proofName, setProofName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const [lookupPhone, setLookupPhone] = useState("");
  const [lookup, setLookup] = useState("");
  const receipts = useOptionalQuery(
    api.payments.myPayments,
    lookup.trim().length >= 9 ? { phone: lookup } : "skip"
  ) as any[] | undefined;

  const active = useMemo(() => METHODS.find((m) => m.key === method)!, [method]);

  async function pickProof() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"] as any,
      quality: 0.8,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const name = asset.fileName || `receipt-${Date.now()}.jpg`;
    const mime = asset.mimeType || "image/jpeg";
    setUploading(true);
    setError("");
    try {
      const uploadUrl = (await generateUploadUrl({})) as unknown as string;
      const uploaded = await FileSystem.uploadAsync(uploadUrl, asset.uri, {
        httpMethod: "POST",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { "Content-Type": mime },
      });
      if (uploaded.status < 200 || uploaded.status >= 300) throw new Error("تعذّر رفع صورة الإيصال.");
      const parsed = JSON.parse(uploaded.body || "{}");
      if (!parsed.storageId) throw new Error("لم يُرجع التخزين معرّف الملف.");
      setProofStorageId(parsed.storageId);
      setProofName(name);
    } catch (e: any) {
      setError(e?.message || "فشل رفع الإيصال — حاول مرة أخرى.");
    } finally {
      setUploading(false);
    }
  }

  async function sendReceipt() {
    setError("");
    if (!amount.trim() || Number(amount) <= 0) {
      setError("أدخل المبلغ المدفوع.");
      return;
    }
    if (payerName.trim().length < 2) {
      setError("أدخل اسم المُرسل كما في الحوالة.");
      return;
    }
    if (reference.trim().length < 3) {
      setError("أدخل رقم السند أو المرجع.");
      return;
    }
    setBusy(true);
    try {
      await submitPayment({
        method,
        amount: Number(amount),
        currency,
        payerName: payerName.trim(),
        payerPhone: payerPhone.trim(),
        reference: reference.trim(),
        purpose: purpose.trim() || undefined,
        notes: notes.trim() || undefined,
        proofStorageId: proofStorageId || undefined,
      });
      setDone(true);
      setAmount("");
      setReference("");
      setPurpose("");
      setNotes("");
      setProofStorageId(null);
      setProofName("");
    } catch (e: any) {
      setError(e?.message || "تعذّر إرسال السند — تحقق من البيانات.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>المدفوعات وسندات الدفع</Text>
          <Text style={styles.subtitle}>طرق دفع معتمدة وتتبع فوري للحالة</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: pagePadding,
            paddingBottom: Math.max(insets.bottom, 24),
            width: "100%",
            maxWidth: 1080,
            alignSelf: "center",
          },
        ]}
      >
        <Card style={styles.hero}>
          <Landmark size={26} color={colors.gold} />
          <Text style={styles.heroTitle}>الدفع الآمن عبر الحسابات الرسمية</Text>
          <Text style={styles.heroText}>
            حوّل قيمة الخدمة عبر بنك الكريمي أو محفظة جوالي أو جيب، ثم سجّل السند هنا مع صورة الإيصال.
            تُدقَّق السندات من إدارة المنصة بشكل خاص وسري.
          </Text>
        </Card>

        <Text style={styles.sectionTitle}>طرق الدفع المعتمدة</Text>
        <View style={styles.methods}>
          {METHODS.map((item) => {
            const selected = method === item.key;
            const Icon = item.icon;
            return (
              <Pressable
                key={item.key}
                onPress={() => setMethod(item.key)}
                style={[
                  styles.method,
                  { width: isTablet ? "31.6%" : "100%" },
                  selected && { borderColor: `${item.color}99`, backgroundColor: colors.panelAlt },
                ]}
              >
                <View style={styles.methodTop}>
                  <View style={[styles.methodIcon, { backgroundColor: item.soft, borderColor: `${item.color}55` }]}>
                    <Icon size={21} color={item.color} />
                  </View>
                  {selected ? <Text style={[styles.selected, { color: item.color }]}>مختار</Text> : null}
                </View>
                <Text style={styles.methodName}>{item.label}</Text>
                <Text style={styles.methodNote}>{item.note}</Text>
                <Text style={styles.account}>{item.account}</Text>
                <Image
                  source={{ uri: qrUrls[item.key] || item.qr }}
                  style={styles.qr}
                  contentFit="contain"
                  transition={200}
                />
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>تسجيل سند الدفع</Text>
        {done ? (
          <Card style={styles.doneCard}>
            <CheckCircle2 size={42} color={colors.green} />
            <Text style={styles.doneTitle}>تم استلام سندك بنجاح</Text>
            <Text style={styles.doneText}>
              سندك الآن في أرشيف الإدارة قيد التدقيق. ستتواصل معك الإدارة للتأكيد، ويمكنك تتبع الحالة
              بالأسفل برقم هاتفك.
            </Text>
            <Pressable onPress={() => setDone(false)} style={styles.doneButton}>
              <Text style={styles.doneButtonText}>تسجيل سند آخر</Text>
            </Pressable>
          </Card>
        ) : (
          <Card style={styles.form}>
            <View style={styles.methodChips}>
              {METHODS.map((item) => {
                const selected = method === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => setMethod(item.key)}
                    style={[styles.chip, selected && { backgroundColor: colors.gold, borderColor: colors.gold }]}
                  >
                    <Text style={[styles.chipText, selected && { color: colors.bg }]}>
                      {item.key === "kuraimi" ? "الكريمي" : item.key === "jawali" ? "جوالي" : "جيب"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Field
                  label="المبلغ المدفوع"
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  placeholder="150000"
                  required
                />
              </View>
              <View style={{ width: 108 }}>
                <Text style={styles.fieldLabel}>العملة</Text>
                <View style={styles.currencyRow}>
                  {["YER", "USD", "SAR"].map((code) => (
                    <Pressable
                      key={code}
                      onPress={() => setCurrency(code)}
                      style={[styles.currency, currency === code && { backgroundColor: colors.gold }]}
                    >
                      <Text style={[styles.currencyText, currency === code && { color: colors.bg }]}>{code}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            <Field
              label="اسم المُرسل (كما في الحوالة)"
              value={payerName}
              onChangeText={setPayerName}
              placeholder="الاسم الكامل"
              required
            />
            <Field
              label="رقم الهاتف"
              value={payerPhone}
              onChangeText={setPayerPhone}
              keyboardType="phone-pad"
              placeholder="7xxxxxxxx"
              required
            />
            <Field
              label="رقم السند / المرجع من الإيصال"
              value={reference}
              onChangeText={setReference}
              placeholder="مثال: 981234567"
              required
            />
            <Field
              label="مقابل أي خدمة؟ (اختياري)"
              value={purpose}
              onChangeText={setPurpose}
              placeholder="مثال: باقة التسويق الشامل"
            />
            <Field
              label="ملاحظات (اختياري)"
              value={notes}
              onChangeText={setNotes}
              placeholder="أي تفاصيل إضافية"
              multiline
            />

            <Pressable onPress={() => void pickProof()} style={styles.upload}>
              {uploading ? (
                <ActivityIndicator color={colors.gold} />
              ) : (
                <UploadCloud size={22} color={colors.gold} />
              )}
              <Text style={styles.uploadText}>
                {uploading ? "جارٍ الرفع…" : proofName || "إرفاق صورة الإيصال"}
              </Text>
              <Text style={styles.uploadHint}>PNG / JPG</Text>
            </Pressable>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              onPress={() => void sendReceipt()}
              disabled={busy}
              style={[styles.submit, busy && { opacity: 0.6 }]}
            >
              {busy ? <ActivityIndicator color={colors.bg} /> : <ShieldCheck size={17} color={colors.bg} />}
              <Text style={styles.submitText}>إرسال السند للإدارة</Text>
            </Pressable>
            <Text style={styles.privacy}>بياناتك تصل لوحة التحكم بشكل خاص وسري — لا تظهر لأي طرف آخر.</Text>
          </Card>
        )}

        <Text style={styles.sectionTitle}>تتبع السندات</Text>
        <Card style={styles.track}>
          <View style={styles.searchRow}>
            <Field
              label="رقم الهاتف المسجل في السند"
              value={lookupPhone}
              onChangeText={setLookupPhone}
              keyboardType="phone-pad"
              placeholder="7xxxxxxxx"
              containerStyle={{ flex: 1 }}
            />
            <Pressable onPress={() => setLookup(lookupPhone.trim())} style={styles.searchButton}>
              <Search size={19} color={colors.bg} />
            </Pressable>
          </View>

          {lookup.length >= 9 ? (
            receipts === undefined ? (
              <ActivityIndicator color={colors.gold} style={{ marginTop: 12 }} />
            ) : receipts.length === 0 ? (
              <Text style={styles.empty}>لا توجد سندات مسجلة بهذا الرقم بعد.</Text>
            ) : (
              <View style={{ gap: 9, marginTop: 4 }}>
                {receipts.map((receipt) => {
                  const meta = STATUS[receipt.status] || STATUS.pending;
                  const Icon = meta.Icon;
                  return (
                    <View key={receipt._id} style={styles.receipt}>
                      <View style={styles.receiptTop}>
                        <Text style={styles.receiptAmount}>
                          {Number(receipt.amount).toLocaleString("en-US")} {receipt.currency}
                        </Text>
                        <View style={[styles.status, { backgroundColor: meta.soft, borderColor: `${meta.color}55` }]}>
                          <Icon size={11} color={meta.color} />
                          <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                        </View>
                      </View>
                      <Text style={styles.receiptMeta}>
                        المرجع: <Text>{receipt.reference}</Text>
                      </Text>
                      <Text style={styles.receiptMeta}>
                        {new Date(receipt.createdAt).toLocaleDateString("ar-YE")}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )
          ) : (
            <Text style={styles.empty}>أدخل رقم هاتفك لعرض كل سنداتك وحالتها.</Text>
          )}
        </Card>

        <Pressable
          onPress={() =>
            openUrl(
              `https://wa.me/${PAYMENT_PHONE}?text=${encodeURIComponent(
                "مرحباً، لدي استفسار عن سند دفع في منصة ViP Yemen"
              )}`
            )
          }
          style={styles.support}
        >
          <Text style={styles.supportText}>استفسار عبر واتساب</Text>
          <Text style={styles.supportPhone}>+967 773 597 404</Text>
        </Pressable>

        <Ownership />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 21, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  content: { gap: 12 },
  hero: { gap: 8, alignItems: "flex-end", borderColor: colors.lineStrong },
  heroTitle: { fontFamily: fonts.black, fontSize: 18, color: colors.text, textAlign: "right" },
  heroText: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 22, color: colors.muted, textAlign: "right" },
  sectionTitle: { fontFamily: fonts.black, fontSize: 17, color: colors.text, textAlign: "right", marginTop: 6 },
  methods: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 },
  method: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 13, gap: 6 },
  methodTop: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  methodIcon: { width: 42, height: 42, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  selected: { fontFamily: fonts.bold, fontSize: 10 },
  methodName: { fontFamily: fonts.black, fontSize: 14.5, color: colors.text, textAlign: "right" },
  methodNote: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint, textAlign: "right" },
  account: { fontFamily: fonts.black, fontSize: 18, color: colors.goldSoft, textAlign: "right", writingDirection: "ltr", marginTop: 2 },
  qr: { width: "100%", height: 150, borderRadius: radius.sm, backgroundColor: "#FFF" },
  form: { gap: 11 },
  methodChips: { flexDirection: "row-reverse", gap: 7 },
  chip: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgDeep },
  chipText: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.muted },
  row: { flexDirection: "row-reverse", gap: 9, alignItems: "flex-end" },
  fieldLabel: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.text, textAlign: "right", marginBottom: 7 },
  currencyRow: { flexDirection: "row-reverse", gap: 4 },
  currency: { flex: 1, alignItems: "center", paddingVertical: 11, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgDeep },
  currencyText: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.muted },
  upload: { minHeight: 90, borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: colors.lineStrong, backgroundColor: "rgba(255,255,255,0.03)", alignItems: "center", justifyContent: "center", gap: 4 },
  uploadText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.text },
  uploadHint: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint },
  error: { fontFamily: fonts.bold, fontSize: 11, color: colors.red, textAlign: "right" },
  submit: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.gold, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontFamily: fonts.black, fontSize: 14, color: colors.bg },
  privacy: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint, textAlign: "center" },
  doneCard: { alignItems: "center", gap: 7, paddingVertical: 26 },
  doneTitle: { fontFamily: fonts.black, fontSize: 17, color: colors.text },
  doneText: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 21, color: colors.muted, textAlign: "center" },
  doneButton: { marginTop: 6, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: 18, paddingVertical: 10, backgroundColor: "rgba(212,175,55,0.08)" },
  doneButtonText: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft },
  track: { gap: 10 },
  searchRow: { flexDirection: "row-reverse", alignItems: "flex-end", gap: 8 },
  searchButton: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center" },
  empty: { fontFamily: fonts.regular, fontSize: 11, color: colors.faint, textAlign: "center", paddingVertical: 6 },
  receipt: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgDeep, padding: 11, gap: 3 },
  receiptTop: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  receiptAmount: { fontFamily: fonts.black, fontSize: 14, color: colors.text },
  status: { flexDirection: "row-reverse", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  statusText: { fontFamily: fonts.bold, fontSize: 9.5 },
  receiptMeta: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right" },
  support: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingVertical: 12, backgroundColor: "rgba(212,175,55,0.06)" },
  supportText: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.goldSoft },
  supportPhone: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.text },
});
