import { useState } from 'react';
import { View, Text, TextInput, Button, Alert, Switch } from 'react-native';
import { createOffer } from '../../packages/publishing/publishEngine';

export default function PublishingScreen() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [auto, setAuto] = useState(true);

  async function handlePublish() {
    try {
      await createOffer({
        title, description, price,
        image: '', startAt: new Date().toISOString(),
        endAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        channels: ['app_home', 'app_banner', 'telegram', 'facebook'],
        autoPublish: auto,
      });
      Alert.alert('تم', auto ? 'تم النشر على التطبيق + إشعار' : 'تم الحفظ كمسودة');
    } catch (e) { Alert.alert('خطأ', e.message); }
  }

  return (
    <View style={{ flex: 1, padding: 16 }}>
      <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>نشر عرض / إعلان جديد</Text>
      <TextInput placeholder="عنوان العرض" value={title} onChangeText={setTitle} style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10 }} />
      <TextInput placeholder="وصف العرض" value={description} onChangeText={setDescription} multiline style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10, height: 80 }} />
      <TextInput placeholder="السعر" value={price} onChangeText={setPrice} keyboardType="numeric" style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 10 }}>
        <Text>نشر تلقائي فوراً؟</Text>
        <Switch value={auto} onValueChange={setAuto} />
      </View>
      <Button title={auto ? 'نشر الآن على التطبيق + إشعار' : 'حفظ كمسودة'} onPress={handlePublish} />
      <Text style={{ marginTop: 16, color: '#666' }}>• تلقائي: ينشر فوراً على الرئيسية + البانر + إشعار{"\n"}• يدوي: يحفظ كمسودة وتنشره أنت لاحقاً{"\n"}• مجدول: يحدد وقت البدء، والـ Workflow ينشره تلقائياً</Text>
    </View>
  );
}
