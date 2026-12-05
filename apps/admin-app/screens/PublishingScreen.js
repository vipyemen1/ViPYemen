import { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, Alert, Switch, ScrollView, ActivityIndicator } from 'react-native';
import { createOffer, createAd, listOffers, listAds, publishOffer, publishAd } from '../lib/publish';

export default function PublishingScreen() {
  const [mode, setMode] = useState('offer'); // offer | ad
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [discountPercent, setDiscountPercent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [link, setLink] = useState('');
  const [durationDays, setDurationDays] = useState('7');
  const [publishNow, setPublishNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  async function load() {
    setLoadingList(true);
    try {
      const rows = mode === 'offer' ? await listOffers() : await listAds();
      setItems(Array.isArray(rows) ? rows.slice(0, 15) : []);
    } catch (e) {
      // keep silent but visible
      setItems([]);
    } finally { setLoadingList(false); }
  }

  useEffect(() => { load(); }, [mode]);

  async function handlePublish() {
    if (busy) return;
    if (!title.trim()) { Alert.alert('تنبيه', 'العنوان مطلوب'); return; }
    if (mode === 'offer' && !description.trim()) { Alert.alert('تنبيه', 'وصف العرض مطلوب'); return; }
    setBusy(true);
    try {
      if (mode === 'offer') {
        await createOffer({
          title, description, imageUrl, price, discountPercent,
          durationDays, isFeatured: false, publishNow,
        });
      } else {
        await createAd({
          title, message: description || title, imageUrl, link,
          durationDays, publishNow, priority: 1,
        });
      }
      Alert.alert('تم ✅', publishNow ? 'تم النشر فوراً. سيظهر في تطبيق المستخدمين مباشرة.' : 'تم الحفظ كمسودة.');
      setTitle(''); setDescription(''); setPrice(''); setDiscountPercent(''); setImageUrl(''); setLink('');
      await load();
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg === 'NO_SESSION') Alert.alert('الجلسة منتهية', 'سجّل الدخول مرة أخرى.');
      else Alert.alert('تعذر النشر', msg);
    } finally { setBusy(false); }
  }

  async function quickPublish(item) {
    try {
      if (mode === 'offer') await publishOffer(item._id);
      else await publishAd(item._id);
      Alert.alert('تم', 'تم النشر.');
      await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }

  return (
    <ScrollView style={{ flex: 1, padding: 16, backgroundColor:'#fff' }} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 10 }}>النشر التلقائي (Convex)</Text>
      <Text style={{ color:'#666', marginBottom: 12, fontSize: 12 }}>ينشر مباشرة إلى نفس قاعدة البيانات التي يقرأ منها تطبيق المستخدمين، فيظهر فوراً.</Text>

      <View style={{ flexDirection:'row', marginBottom: 12 }}>
        <Pressable onPress={() => setMode('offer')} style={{ flex:1, padding:10, backgroundColor: mode==='offer'?'#0b57d0':'#eee', borderRadius:8, marginRight:6 }}>
          <Text style={{ textAlign:'center', color: mode==='offer'?'#fff':'#333', fontWeight:'700' }}>عرض</Text>
        </Pressable>
        <Pressable onPress={() => setMode('ad')} style={{ flex:1, padding:10, backgroundColor: mode==='ad'?'#0b57d0':'#eee', borderRadius:8 }}>
          <Text style={{ textAlign:'center', color: mode==='ad'?'#fff':'#333', fontWeight:'700' }}>إعلان</Text>
        </Pressable>
      </View>

      <TextInput placeholder={mode==='offer' ? 'عنوان العرض *' : 'عنوان الإعلان *'} value={title} onChangeText={setTitle} style={S.input} />
      <TextInput placeholder={mode==='offer' ? 'وصف العرض *' : 'نص الإعلان'} value={description} onChangeText={setDescription} multiline style={[S.input,{minHeight:90}]} />
      {mode==='offer' && <TextInput placeholder="سعر العرض (اختياري)" value={price} onChangeText={setPrice} keyboardType="numeric" style={S.input} />}
      {mode==='offer' && <TextInput placeholder="نسبة الخصم % (اختياري)" value={discountPercent} onChangeText={setDiscountPercent} keyboardType="numeric" style={S.input} />}
      {mode==='ad' && <TextInput placeholder="رابط عند الضغط (اختياري)" value={link} onChangeText={setLink} autoCapitalize='none' style={S.input} />}
      <TextInput placeholder="رابط الصورة (اختياري)" value={imageUrl} onChangeText={setImageUrl} autoCapitalize='none' style={S.input} />
      <TextInput placeholder="مدة الظهور بالأيام (0 = دائم)" value={durationDays} onChangeText={setDurationDays} keyboardType="numeric" style={S.input} />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems:'center', marginVertical: 10 }}>
        <Text>نشر فوري (يظهر للمستخدمين الآن)</Text>
        <Switch value={publishNow} onValueChange={setPublishNow} />
      </View>
      <Pressable onPress={handlePublish} disabled={busy} style={{ backgroundColor: busy ? '#999' : '#0b57d0', padding: 14, borderRadius: 10 }}>
        <Text style={{ color:'#fff', textAlign:'center', fontWeight:'bold' }}>{busy ? 'جارٍ النشر...' : (publishNow ? 'نشر الآن' : 'حفظ كمسودة')}</Text>
      </Pressable>

      <View style={{ marginTop: 22, borderTopWidth:1, borderColor:'#eee', paddingTop: 14 }}>
        <View style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center' }}>
          <Text style={{ fontSize: 16, fontWeight:'700' }}>{mode==='offer' ? 'آخر العروض' : 'آخر الإعلانات'}</Text>
          <Pressable onPress={load}><Text style={{ color:'#0b57d0' }}>تحديث</Text></Pressable>
        </View>
        {loadingList ? <ActivityIndicator style={{ marginTop: 12 }} /> : null}
        {!loadingList && items.length === 0 ? <Text style={{ color:'#666', marginTop: 10 }}>لا توجد عناصر أو تعذر التحميل.</Text> : null}
        {items.map((it) => {
          const status = it.status || '';
          const published = status === 'published' || status === 'active';
          return (
            <View key={String(it._id)} style={{ paddingVertical:10, borderBottomWidth:1, borderColor:'#f0f0f0' }}>
              <Text style={{ fontWeight:'600' }}>{it.title || '(بدون عنوان)'}</Text>
              <Text style={{ color:'#666', fontSize:12, marginTop:2 }}>الحالة: {status || '-'} {it.platformVisibleDays ? `• ${it.platformVisibleDays} يوم` : ''}</Text>
              {!published && (
                <Pressable onPress={() => quickPublish(it)} style={{ marginTop:6, alignSelf:'flex-start', backgroundColor:'#16a34a', paddingHorizontal:10, paddingVertical:6, borderRadius:6 }}>
                  <Text style={{ color:'#fff', fontSize:12 }}>نشر الآن</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const S = { input: { borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 8, marginBottom: 10 } };
