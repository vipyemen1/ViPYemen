// @ts-nocheck — V6.28.0 Supabase migration
import { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAction, useMutation } from "@/lib/hooks";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as LocalAuthentication from "expo-local-authentication";
import * as Haptics from "expo-haptics";
import { Base64 } from "js-base64";
import { sha256 } from "js-sha256";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  FileText,
  Fingerprint,
  ImagePlus,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react-native";
import { api } from "@/lib/api";
import { getCategory, getType } from "@/lib/categories";
import { isValidYemeniPhone, normalizeYemeniPhone } from "@/lib/utils";
import { SignaturePad } from "@/components/SignaturePad";
import {
  Badge,
  Card,
  ChoiceChips,
  Field,
  GhostButton,
  GoldButton,
  PickerField,
  Screen,
} from "@/components/ui";
import { colors, fonts, radius } from "@/theme";
import { useResponsive } from "@/lib/responsive";

type Attachment = {
  name: string;
  storageId: string;
  kind: string;
  sha256: string;
  size: number;
  mime: string;
  localUri?: string;
};

const MAX_FILES = 6;

function kindFor(mime: string): string {
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("video/")) return "video";
  return "document";
}

export default function SubmitScreen() {
  const { category: categoryKey } = useLocalSearchParams<{ category: string }>();
  const category = getCategory(categoryKey);
  const router = useRouter();
  const { pagePadding } = useResponsive();

  const submit = useMutation(api.submissions.submit);
  const requestOtp = useAction(api.submissions.requestPhoneOtp);
  const generateUploadUrl = useMutation(api.storage.generateUploadUrl);
  const registerUpload = useMutation(api.storage.registerUpload);

  const [typeValue, setTypeValue] = useState(category.types[0].value);
  const type = useMemo(() => getType(category, typeValue), [category, typeValue]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [district, setDistrict] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [address, setAddress] = useState("");
  const [price, setPrice] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpState, setOtpState] = useState<any>(null);
  const [otpBusy, setOtpBusy] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadLabel, setUploadLabel] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [marketConsent, setMarketConsent] = useState(false);

  const [certEnabled, setCertEnabled] = useState(false);
  const [certAmount, setCertAmount] = useState("");
  const [certCommission, setCertCommission] = useState("");
  const [certSignature, setCertSignature] = useState("");
  const [certFingerprint, setCertFingerprint] = useState<{ mode: string; verified: boolean } | null>(null);
  const [certConsent, setCertConsent] = useState(false);
  const [certBusy, setCertBusy] = useState(false);

  const isJob = category.key === "jobs";
  const isMarketSeller = category.key === "emarket" && typeValue === "seller";
  const needsPrice = !isJob;

  function changeType(next: string) {
    setTypeValue(next);
    setValues({});
    setError("");
    setMarketConsent(false);
  }

  function setField(name: string, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  async function sendOtp() {
    setError("");
    if (!isValidYemeniPhone(phone)) {
      setError("أدخل رقم هاتف يمني صحيحاً أولاً (7xxxxxxxx).");
      return;
    }
    setOtpBusy(true);
    try {
      const result: any = await requestOtp({ phone });
      setOtpState(result);
      if (result?.code) setOtpCode(String(result.code));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setError(e?.message || "تعذّر إرسال رمز التحقق.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function uploadOne(asset: { uri: string; name?: string; mimeType?: string; fileSize?: number; base64?: string }) {
    const name = asset.name || `file-${Date.now()}`;
    const mime = asset.mimeType || (name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
    const base64 = asset.base64 || (await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 }));
    const bytes = Base64.toUint8Array(base64);
    const hash = sha256(bytes);
    const size = asset.fileSize || bytes.length;

    const uploadUrl = (await generateUploadUrl({})) as unknown as string;
    const uploaded = await FileSystem.uploadAsync(uploadUrl, asset.uri, {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { "Content-Type": mime },
    });
    if (uploaded.status < 200 || uploaded.status >= 300) {
      throw new Error("تعذّر رفع الملف إلى التخزين.");
    }
    const parsed = JSON.parse(uploaded.body || "{}");
    if (!parsed.storageId) throw new Error("لم يُرجع التخزين معرّف الملف.");

    const registered: any = await registerUpload({
      sha256: hash,
      storageId: parsed.storageId,
      name,
      mime,
      size,
      kind: kindFor(mime),
    });

    return {
      name,
      storageId: registered.storageId || parsed.storageId,
      kind: registered.kind || kindFor(mime),
      sha256: hash,
      size: registered.size || size,
      mime: registered.mime || mime,
      localUri: mime.startsWith("image/") ? asset.uri : undefined,
    } satisfies Attachment;
  }

  async function addAssets(assets: any[]) {
    if (attachments.length + assets.length > MAX_FILES) {
      setError(`الحد الأقصى ${MAX_FILES} ملفات.`);
      return;
    }
    setError("");
    setUploading(true);
    try {
      for (let i = 0; i < assets.length; i++) {
        setUploadLabel(`جارٍ رفع ${i + 1} من ${assets.length}…`);
        const attachment = await uploadOne(assets[i]);
        setAttachments((current) => {
          if (current.some((item) => item.sha256 === attachment.sha256)) return current;
          return [...current, attachment];
        });
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setError(e?.message || "فشل رفع أحد الملفات.");
    } finally {
      setUploading(false);
      setUploadLabel("");
    }
  }

  async function pickImages() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"] as any,
      allowsMultipleSelection: true,
      selectionLimit: MAX_FILES - attachments.length,
      quality: 0.78,
      base64: true,
    });
    if (!result.canceled) {
      await addAssets(
        result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.fileName || `image-${Date.now()}.jpg`,
          mimeType: asset.mimeType || "image/jpeg",
          fileSize: asset.fileSize,
          base64: asset.base64,
        }))
      );
    }
  }

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError("يلزم السماح بالكاميرا لالتقاط صورة الإعلان.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"] as any,
      quality: 0.78,
      base64: true,
    });
    if (!result.canceled) {
      await addAssets(
        result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.fileName || `camera-${Date.now()}.jpg`,
          mimeType: asset.mimeType || "image/jpeg",
          fileSize: asset.fileSize,
          base64: asset.base64,
        }))
      );
    }
  }

  async function pickDocuments() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (!result.canceled) {
      await addAssets(
        result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType,
          fileSize: asset.size,
        }))
      );
    }
  }

  async function verifyBiometric() {
    setError("");
    setCertBusy(true);
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        throw new Error("التحقق الحيوي غير مهيأ على هذا الجهاز. فعّل البصمة أو الوجه أولاً.");
      }
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "تأكيد التوقيع الإلكتروني",
        cancelLabel: "إلغاء",
        fallbackLabel: "استخدم رمز الجهاز",
      });
      if (!result.success) throw new Error("لم يكتمل التحقق الحيوي — التوقيع لم يُعتمد.");
      setCertFingerprint({ mode: "biometric", verified: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setCertFingerprint(null);
      setError(e?.message || "تعذّر التحقق الحيوي.");
    } finally {
      setCertBusy(false);
    }
  }

  function buildAddress(): string {
    if (isJob) return [governorate, district, neighborhood].filter(Boolean).join(" — ");
    return address.trim() || [district, governorate].filter(Boolean).join(" — ");
  }

  function validate(): string | null {
    if (title.trim().length < 3) return "العنوان مطلوب (3 أحرف على الأقل).";
    if (fullName.trim().length < 3) return "الاسم الكامل مطلوب.";
    if (!isValidYemeniPhone(phone) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      return "يلزم رقم هاتف يمني صحيح أو بريد إلكتروني صحيح.";
    }
    if (isJob) {
      if (!isValidYemeniPhone(phone)) return "بيانات التوظيف تتطلب رقم هاتف يمني صحيحاً.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return "بيانات التوظيف تتطلب بريداً إلكترونياً صحيحاً.";
      if (!governorate.trim() || !district.trim() || !neighborhood.trim()) return "أكمل المحافظة والمديرية والحي.";
      if (description.trim().length < 30) return "تفاصيل الوظيفة مطلوبة (30 حرفاً على الأقل).";
    }
    for (const field of type.fields) {
      if (field.required && !String(values[field.name] || "").trim()) {
        return `حقل «${field.label}» مطلوب.`;
      }
    }
    if (isMarketSeller) {
      if (!(Number(price) > 0)) return "سعر المنتج مطلوب ويجب أن يكون أكبر من صفر.";
      if (description.trim().length < 30) return "وصف المنتج مطلوب (30 حرفاً على الأقل).";
      if (!marketConsent) return "يلزم الإقرار بصحة البيانات والامتثال قبل النشر.";
    }
    if (certEnabled) {
      if (!(Number(certAmount) > 0)) return "مبلغ التوثيق مطلوب.";
      if (!(Number(certCommission) >= 0)) return "عمولة المنصة مطلوبة (يمكن أن تكون صفراً).";
      if (Number(certCommission) > Number(certAmount)) return "العمولة لا يمكن أن تتجاوز المبلغ.";
      if (certSignature.trim().length < 10) return "ارسم توقيعك في خانة التوقيع.";
      if (!certFingerprint?.verified) return "أكمل التحقق بالبصمة أو الوجه لاعتماد التوقيع.";
      if (!certConsent) return "يلزم قبول الالتزام المالي بعمولة المنصة.";
    }
    return null;
  }

  async function handleSubmit() {
    setError("");
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    if (uploading) {
      setError("انتظر انتهاء رفع الملفات.");
      return;
    }
    setBusy(true);
    try {
      const fields: Record<string, string> = { ...values };
      if (isJob) {
        fields.governorate = governorate.trim();
        fields.district = district.trim();
        fields.neighborhood = neighborhood.trim();
      }
      if (isMarketSeller) fields.complianceAccepted = "1";

      const result: any = await submit({
        category: category.key,
        type: typeValue,
        title: title.trim(),
        description: description.trim() || undefined,
        fullName: fullName.trim(),
        phone: normalizeYemeniPhone(phone),
        email: email.trim() || undefined,
        address: buildAddress() || undefined,
        price: needsPrice && price ? Number(price) : undefined,
        currency: "YER",
        fields,
        attachments: attachments.length
          ? attachments.map(({ localUri, ...attachment }) => attachment)
          : undefined,
        otpCode: otpCode.trim() || undefined,
        certification: certEnabled
          ? {
              amount: Number(certAmount),
              commission: Number(certCommission),
              currency: "YER",
              signature: certSignature,
              signatureType: "drawn",
              fingerprint: certFingerprint || undefined,
              consent: certConsent,
            }
          : undefined,
      });
      setDone(result);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setError(e?.message || "تعذّر إرسال الطلب. تحقق من البيانات وحاول مرة أخرى.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={styles.doneWrap}>
          <View style={styles.doneIcon}>
            <CheckCircle2 size={48} color={colors.green} />
          </View>
          <Text style={styles.doneTitle}>تم إرسال طلبك بنجاح</Text>
          <Text style={styles.doneText}>
            {isJob
              ? "تم استلام إعلان التوظيف. ستتم مراجعته من الإدارة، وقد يُنشر تلقائياً عند اكتمال البيانات."
              : "تم استلام طلبك وسيُراجع من الإدارة قبل النشر. يمكنك متابعة القسم لاحقاً."}
          </Text>
          {done.receiptNo ? (
            <Card style={{ width: "100%", gap: 6 }}>
              <Text style={styles.doneLabel}>رقم إيصال التوثيق</Text>
              <Text style={styles.doneReceipt}>{done.receiptNo}</Text>
            </Card>
          ) : null}
          <GoldButton
            label="العودة إلى القسم"
            onPress={() =>
              router.replace(
                `/(tabs)/${category.key === "real_estate" ? "estate" : category.key === "emarket" ? "market" : category.key}` as any
              )
            }
            style={{ width: "100%" }}
          />
          <GhostButton label="إضافة طلب آخر" onPress={() => setDone(null)} style={{ width: "100%" }} />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={[styles.header, { paddingHorizontal: pagePadding }]}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>أضف إعلاناً</Text>
          <Text style={styles.subtitle}>{category.label} · نموذج أصلي مربوط بالمنصة</Text>
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingHorizontal: pagePadding, width: "100%", maxWidth: 900, alignSelf: "center" },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Card style={{ gap: 12 }}>
            <Text style={styles.sectionTitle}>نوع الإعلان</Text>
            <ChoiceChips options={category.types.map((item) => ({ value: item.value, label: item.label }))} value={typeValue} onChange={changeType} />
          </Card>

          <Card style={{ gap: 13 }}>
            <Text style={styles.sectionTitle}>بيانات أساسية</Text>
            <Field label={type.titleLabel} value={title} onChangeText={setTitle} placeholder={type.titlePlaceholder} required />
            <Field
              label={type.descriptionLabel}
              value={description}
              onChangeText={setDescription}
              placeholder={type.descriptionPlaceholder}
              required={isJob || isMarketSeller}
              multiline
            />
            <Field label="الاسم الكامل" value={fullName} onChangeText={setFullName} placeholder="الاسم الكامل" required />
            <View style={styles.twoCols}>
              <Field
                label="رقم الهاتف"
                value={phone}
                onChangeText={setPhone}
                placeholder="7xxxxxxxx"
                keyboardType="phone-pad"
                required={isJob}
                containerStyle={{ flex: 1 }}
                style={{ textAlign: "left" }}
              />
              <Field
                label="البريد الإلكتروني"
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                required={isJob}
                containerStyle={{ flex: 1 }}
                style={{ textAlign: "left" }}
              />
            </View>
            {isJob ? (
              <View style={{ gap: 10 }}>
                <Text style={styles.subLabel}>العنوان الحقيقي (مطلوب للتوظيف)</Text>
                <View style={styles.twoCols}>
                  <Field label="المحافظة" value={governorate} onChangeText={setGovernorate} placeholder="صنعاء" required containerStyle={{ flex: 1 }} />
                  <Field label="المديرية" value={district} onChangeText={setDistrict} placeholder="بني الحارث" required containerStyle={{ flex: 1 }} />
                </View>
                <Field label="الحي / الشارع" value={neighborhood} onChangeText={setNeighborhood} placeholder="حي شميلة" required />
              </View>
            ) : (
              <>
                <Field label="العنوان / المدينة" value={address} onChangeText={setAddress} placeholder="المدينة والحي" />
                <Field label="الحي / المديرية" value={district} onChangeText={setDistrict} placeholder="اختياري" />
              </>
            )}
            {needsPrice ? (
              <Field
                label={isMarketSeller ? "السعر (ريال يمني)" : "السعر / الميزانية (اختياري)"}
                value={price}
                onChangeText={setPrice}
                placeholder="0"
                keyboardType="numeric"
                required={isMarketSeller}
              />
            ) : null}
          </Card>

          <Card style={{ gap: 12 }}>
            <Text style={styles.sectionTitle}>تفاصيل القسم</Text>
            {type.fields.map((field) =>
              field.type === "select" ? (
                <PickerField
                  key={field.name}
                  label={field.label}
                  value={values[field.name] || ""}
                  options={field.options || []}
                  onChange={(value) => setField(field.name, value)}
                  required={field.required}
                />
              ) : (
                <Field
                  key={field.name}
                  label={field.label}
                  value={values[field.name] || ""}
                  onChangeText={(value) => setField(field.name, value)}
                  placeholder={field.placeholder}
                  required={field.required}
                  multiline={field.type === "textarea"}
                />
              )
            )}
            {isMarketSeller ? (
              <Pressable onPress={() => setMarketConsent((value) => !value)} style={styles.consentRow}>
                <Switch
                  value={marketConsent}
                  onValueChange={setMarketConsent}
                  trackColor={{ false: colors.panelAlt, true: colors.green }}
                  thumbColor={colors.white}
                />
                <Text style={styles.consentText}>أقر بصحة بيانات المنتج والالتزام بسياسة المنصة والإفصاح الكامل.</Text>
              </Pressable>
            ) : null}
          </Card>

          <Card style={{ gap: 12 }}>
            <View style={styles.cardHead}>
              <Badge label="اختياري" color={colors.muted} background="rgba(255,255,255,0.04)" />
              <Text style={styles.sectionTitle}>المرفقات</Text>
            </View>
            <Text style={styles.hint}>صور أو PDF — حتى {MAX_FILES} ملفات. تُخزّن في تخزين المنصة الخاص.</Text>
            <View style={styles.uploadRow}>
              <GhostButton label="صور" icon={<ImagePlus size={16} color={colors.goldSoft} />} onPress={pickImages} style={{ flex: 1 }} />
              <GhostButton label="PDF" icon={<FileText size={16} color={colors.goldSoft} />} onPress={pickDocuments} style={{ flex: 1 }} />
              <GhostButton label="كاميرا" icon={<Camera size={16} color={colors.goldSoft} />} onPress={takePhoto} style={{ flex: 1 }} />
            </View>
            {uploading ? (
              <View style={styles.uploadState}>
                <Loader2 size={14} color={colors.gold} />
                <Text style={styles.uploadText}>{uploadLabel || "جارٍ الرفع…"}</Text>
              </View>
            ) : null}
            {attachments.map((attachment) => (
              <View key={attachment.storageId} style={styles.attachment}>
                {attachment.localUri ? (
                  <Image source={{ uri: attachment.localUri }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={[styles.thumb, { alignItems: "center", justifyContent: "center" }]}>
                    <FileText size={18} color={colors.gold} />
                  </View>
                )}
                <Text style={styles.attachmentName} numberOfLines={1}>{attachment.name}</Text>
                <Pressable onPress={() => setAttachments((current) => current.filter((item) => item.storageId !== attachment.storageId))} hitSlop={10}>
                  <X size={16} color={colors.red} />
                </Pressable>
              </View>
            ))}
          </Card>

          <Card style={{ gap: 12 }}>
            <View style={styles.cardHead}>
              <Badge label="موصى به" color={colors.green} background={colors.greenSoft} />
              <Text style={styles.sectionTitle}>تحقق الهاتف (OTP)</Text>
            </View>
            <Text style={styles.hint}>أرسل رمزاً إلى رقمك لتوثيق الإعلان وتسريع المراجعة.</Text>
            <GhostButton
              label={otpBusy ? "جارٍ الإرسال…" : "أرسل رمز التحقق"}
              icon={otpBusy ? <Loader2 size={16} color={colors.goldSoft} /> : <ShieldCheck size={16} color={colors.goldSoft} />}
              onPress={sendOtp}
            />
            {otpState ? (
              <View style={{ gap: 8 }}>
                <Text style={styles.otpInfo}>
                  {otpState.code
                    ? `الوضع اليدوي: استخدم الرمز ${otpState.code}`
                    : "تم إرسال الرمز عبر واتساب أو SMS."}
                </Text>
                <Field label="رمز التحقق" value={otpCode} onChangeText={setOtpCode} placeholder="6 أرقام" keyboardType="number-pad" style={{ textAlign: "center" }} />
              </View>
            ) : null}
          </Card>

          <Card style={{ gap: 12 }}>
            <Pressable onPress={() => setCertEnabled((value) => !value)} style={styles.certHead}>
              <Switch
                value={certEnabled}
                onValueChange={setCertEnabled}
                trackColor={{ false: colors.panelAlt, true: colors.gold }}
                thumbColor={colors.white}
              />
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Text style={styles.sectionTitle}>التوثيق الإلكتروني</Text>
                <Text style={styles.hint}>توقيع + تحقق حيوي + التزام مالي مرتبط بالطلب.</Text>
              </View>
              <Fingerprint size={22} color={certEnabled ? colors.gold : colors.faint} />
            </Pressable>

            {certEnabled ? (
              <View style={{ gap: 12 }}>
                <View style={styles.twoCols}>
                  <Field label="المبلغ المتفق عليه" value={certAmount} onChangeText={setCertAmount} keyboardType="numeric" placeholder="0" required containerStyle={{ flex: 1 }} />
                  <Field label="عمولة المنصة" value={certCommission} onChangeText={setCertCommission} keyboardType="numeric" placeholder="0" required containerStyle={{ flex: 1 }} />
                </View>
                <SignaturePad onChange={setCertSignature} />
                <Pressable onPress={verifyBiometric} disabled={certBusy} style={[styles.bio, certFingerprint?.verified && styles.bioDone]}>
                  {certBusy ? <Loader2 size={18} color={colors.gold} /> : <Fingerprint size={18} color={certFingerprint?.verified ? colors.green : colors.gold} />}
                  <Text style={[styles.bioText, certFingerprint?.verified && { color: colors.green }]}>
                    {certFingerprint?.verified ? "تم التحقق الحيوي — التوقيع معتمد" : "تأكيد التوقيع بالبصمة أو الوجه"}
                  </Text>
                </Pressable>
                <Pressable onPress={() => setCertConsent((value) => !value)} style={styles.consentRow}>
                  <Switch
                    value={certConsent}
                    onValueChange={setCertConsent}
                    trackColor={{ false: colors.panelAlt, true: colors.green }}
                    thumbColor={colors.white}
                  />
                  <Text style={styles.consentText}>أقر بالمبلغ والعمولة وأوافق على الالتزام المالي وسياسة المنصة.</Text>
                </Pressable>
              </View>
            ) : null}
          </Card>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <GoldButton
            label={busy ? "جارٍ الإرسال…" : "إرسال الطلب"}
            onPress={handleSubmit}
            loading={busy}
            disabled={uploading}
            icon={<CheckCircle2 size={18} color={colors.bg} />}
          />
          <Text style={styles.disclaimer}>
            بإرسالك الطلب توافق على الشروط وسياسة الخصوصية. بيانات التواصل الحساسة لا تظهر للعامة.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  content: { paddingHorizontal: 16, paddingBottom: 40, gap: 12 },
  sectionTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.text, textAlign: "right" },
  subLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.text, textAlign: "right" },
  twoCols: { flexDirection: "row-reverse", gap: 9 },
  cardHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  hint: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", lineHeight: 18 },
  uploadRow: { flexDirection: "row-reverse", gap: 7 },
  uploadState: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  uploadText: { fontFamily: fonts.medium, fontSize: 10.5, color: colors.goldSoft },
  attachment: { flexDirection: "row-reverse", alignItems: "center", gap: 8, backgroundColor: colors.bgDeep, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, padding: 8 },
  thumb: { width: 38, height: 38, borderRadius: 8, backgroundColor: colors.panelAlt },
  attachmentName: { flex: 1, fontFamily: fonts.medium, fontSize: 10.5, color: colors.text, textAlign: "right" },
  otpInfo: { fontFamily: fonts.bold, fontSize: 11, color: colors.green, textAlign: "right" },
  certHead: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  bio: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 7, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: "rgba(212,175,55,0.06)" },
  bioDone: { borderColor: "rgba(16,185,129,0.4)", backgroundColor: colors.greenSoft },
  bioText: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft },
  consentRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  consentText: { flex: 1, fontFamily: fonts.regular, fontSize: 10.5, color: colors.muted, textAlign: "right", lineHeight: 18 },
  errorBox: { backgroundColor: colors.redSoft, borderWidth: 1, borderColor: "rgba(251,113,133,0.35)", borderRadius: radius.md, padding: 12 },
  errorText: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.red, textAlign: "right", lineHeight: 19 },
  disclaimer: { fontFamily: fonts.regular, fontSize: 9.5, color: colors.faint, textAlign: "center", lineHeight: 17 },
  doneWrap: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  doneIcon: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(16,185,129,0.35)" },
  doneTitle: { fontFamily: fonts.black, fontSize: 24, color: colors.text, textAlign: "center" },
  doneText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, textAlign: "center", lineHeight: 22 },
  doneLabel: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint, textAlign: "right" },
  doneReceipt: { fontFamily: fonts.black, fontSize: 18, color: colors.goldSoft, textAlign: "center" },
});
