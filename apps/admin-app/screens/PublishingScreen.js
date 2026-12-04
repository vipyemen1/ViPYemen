import { useState } from 'react';
import { View, Text, TextInput, Pressable, Alert, Switch, ScrollView } from 'react-native';
import { createOffer } from '../../../packages/publishing/publishEngine';

export default function PublishingScreen() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [image, setImage] = useState('');
  const [durationDays, setDurationDays] = useState('7');
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);

  async function handlePublish() {
    if (busy) return;
    if (!title.trim()) { Alert.alert('تنبيه', 'اكتب عنوان العرض/الإعلان'); return; }
    const days = Math.max(1, Number(durationDays || 7) || 7);
    const startAt = new Date().toISOString();
    const endAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    setBusy(true);
    try {
      const res = await createOffer({
        title: title.trim(),
        description: description.trim(),
        price: price.trim(),
        image: image.trim(),
        startAt,
        endAt,
        channels: ['app_home', 'app_banner'],
        autoPublish: auto,
      });
      const warn = res?.errors?.length ? `\n\nتنبيهات:\n- ${res.errors.join('\n- ')}` : '';
      Alert.alert('تم', `${auto ? 'تم حفظ العرض ونشره' : 'تم حفظ العرض كمسودة'} بنجاح.${warn}`);
      setTitle(''); setDescription(''); setPrice(''); setImage('');
    } catch (e) {
      const msg = e?.message === 'NO_URL' ? 'رابط PocketBase غير مضبوط (EXPO_PUBLIC_POCKETBASE_URL).' : (e?.message || 'حدث خطأ غير متوقع');
      Alert.alert('تعذر النشر', msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, padding: 16, backgroundColor:'#fff' }} contentContainerStyle={{ paddingBottom: 30 }}>
      <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>نشر عرض / إعلان جديد</Text>
      <TextInput placeholder="عنوان العرض" value={title} onChangeText={setTitle} style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10 }} />
      <TextInput placeholder="وصف العرض" value={description} onChangeText={setDescription} multiline style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10, minHeight: 90 }} />
      <TextInput placeholder="السعر (اختياري)" value={price} onChangeText={setPrice} style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10 }} />
      <TextInput placeholder="رابط الصورة (اختياري)" value={image} onChangeText={setImage} autoCapitalize="none" style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10 }} />
      <TextInput placeholder="المدة بالأيام (افتراضي 7)" value={durationDays} onChangeText={setDurationDays} keyboardType="numeric" style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems:'center', marginVertical: 10 }}>
        <Text>نشر تلقائي فوراً؟</Text>
        <Switch value={auto} onValueChange={setAuto} />
      </View>
      <Pressable onPress={handlePublish} disabled={busy} style={{ backgroundColor: busy ? '#999' : '#0b57d0', padding: 14, borderRadius: 10 }}>
        <Text style={{ color:'#fff', textAlign:'center', fontWeight:'bold' }}>{busy ? 'جارٍ الحفظ...' : (auto ? 'نشر الآن' : 'حفظ كمسودة')}</Text>
      </Pressable>
      <Text style={{ marginTop: 16, color: '#666', lineHeight: 20 }}>
        • يتم الحفظ في PocketBase (offers).{"\n"}
        • عند النشر التلقائي يحاول النظام أيضاً إنشاء سجل app_feed/notifications إذا كانت المجموعات موجودة.{"\n"}
        • تاريخ الانتهاء يُحسب تلقائياً من مدة الأيام.{"\n"}
        • لا يوجد أي رابط GitHub أو نشر لمتجر من داخل هذا التطبيق.
      </Text>
    </ScrollView>
  );
}
