import { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { View, Text, Pressable, ScrollView, TextInput, Alert, Switch } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { checkIsAdmin } from '../lib/adminGuard';

const nowIso = () => new Date().toISOString();
const plusDaysIso = (d) => new Date(Date.now() + d*24*60*60*1000).toISOString();

export default function PublishingScreen() {
  const navigation = useNavigation();
  const [tab, setTab] = useState('ads');
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState([]);
  const [ads, setAds] = useState([]);
  const [offers, setOffers] = useState([]);
  const [form, setForm] = useState({ title:'', message:'', image_url:'', link:'', is_featured:false, original_price:'', offer_price:'', advertiser_name:'', advertiser_phone:'', advertiser_whatsapp:'', advertiser_email:'', advertiser_address:'', advertiser_url:'' });

  useEffect(()=>{ loadAll(); }, []);

  async function loadAll(){
    try {
      const sb = getSupabase();
      const [a,o,l] = await Promise.all([
        sb.from('ads').select('*').order('created_at',{ascending:false}).limit(30),
        sb.from('offers').select('*').order('created_at',{ascending:false}).limit(30),
        sb.from('publishing_logs').select('*').order('created_at',{ascending:false}).limit(30),
      ]);
      setAds(a.data||[]); setOffers(o.data||[]); setLogs(l.data||[]);
    } catch(e) { /* shown on action */ }
  }

  async function guard(){
    const r = await checkIsAdmin();
    if (!r.ok) throw new Error(r.error || 'ليس لديك صلاحية أدمن');
    return r.user;
  }

  async function log(actor, entity_type, entity_id, action, status, details={}){
    try {
      const sb = getSupabase();
      await sb.from('publishing_logs').insert({ actor_id: actor?.id||null, entity_type, entity_id, action, channel:'app', status, details });
    } catch {}
  }

  async function createAndPublish(){
    if (busy) return;
    if (!form.title.trim()) { Alert.alert('تنبيه','العنوان مطلوب'); return; }
    setBusy(true);
    try {
      const actor = await guard();
      const sb = getSupabase();
      if (tab === 'ads') {
        const payload = {
          title: form.title.trim(),
          message: form.message.trim(),
          image_url: form.image_url.trim() || null,
          link: form.link.trim() || null,
          advertiser_name: form.advertiser_name.trim() || null,
          advertiser_phone: form.advertiser_phone.trim() || null,
          advertiser_whatsapp: form.advertiser_whatsapp.trim() || null,
          advertiser_email: form.advertiser_email.trim() || null,
          advertiser_address: form.advertiser_address.trim() || null,
          advertiser_url: form.advertiser_url.trim() || null,
          status: 'active',
          starts_at: nowIso(),
          ends_at: plusDaysIso(7),
          created_by: actor.id,
        };
        const { data, error } = await sb.from('ads').insert(payload).select().single();
        if (error) throw error;
        await log(actor,'ad',data.id,'publish_now','success',{title:data.title});
        Alert.alert('تم','تم نشر الإعلان وسيظهر فوراً في تطبيق المستخدمين (Realtime).');
      } else {
        const payload = {
          title: form.title.trim(),
          description: form.message.trim(),
          image_url: form.image_url.trim() || null,
          original_price: form.original_price ? Number(form.original_price) : null,
          offer_price: form.offer_price ? Number(form.offer_price) : null,
          is_featured: !!form.is_featured,
          advertiser_name: form.advertiser_name.trim() || null,
          advertiser_phone: form.advertiser_phone.trim() || null,
          advertiser_whatsapp: form.advertiser_whatsapp.trim() || null,
          advertiser_email: form.advertiser_email.trim() || null,
          advertiser_address: form.advertiser_address.trim() || null,
          advertiser_url: form.advertiser_url.trim() || null,
          status: 'published',
          starts_at: nowIso(),
          ends_at: plusDaysIso(7),
          created_by: actor.id,
        };
        const { data, error } = await sb.from('offers').insert(payload).select().single();
        if (error) throw error;
        await log(actor,'offer',data.id,'publish_now','success',{title:data.title});
        Alert.alert('تم','تم نشر العرض وسيظهر فوراً في تطبيق المستخدمين (Realtime).');
      }
      setForm({ title:'', message:'', image_url:'', link:'', is_featured:false, original_price:'', offer_price:'', advertiser_name:'', advertiser_phone:'', advertiser_whatsapp:'', advertiser_email:'', advertiser_address:'', advertiser_url:'' });
      await loadAll();
    } catch(e) {
      Alert.alert('فشل النشر', String(e?.message||e));
    } finally { setBusy(false); }
  }

  async function toggleStatus(kind, item){
    try {
      const actor = await guard();
      const sb = getSupabase();
      if (kind==='ad') {
        const next = item.status === 'active' ? 'paused' : 'active';
        const { error } = await sb.from('ads').update({ status: next }).eq('id', item.id);
        if (error) throw error;
        await log(actor,'ad',item.id, next==='active'?'activate':'pause','success',{});
      } else {
        const next = item.status === 'published' ? 'archived' : 'published';
        const { error } = await sb.from('offers').update({ status: next, starts_at: item.starts_at||nowIso(), ends_at: item.ends_at||plusDaysIso(7) }).eq('id', item.id);
        if (error) throw error;
        await log(actor,'offer',item.id, next==='published'?'publish':'archive','success',{});
      }
      await loadAll();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }

  async function markSold(kind, item){
    try {
      const actor = await guard();
      const sb = getSupabase();
      const table = kind==='ad' ? 'ads' : 'offers';
      const payload = { status: 'archived', sold_at: nowIso(), archived_at: nowIso(), updated_at: nowIso() };
      const { error } = await sb.from(table).update(payload).eq('id', item.id);
      if (error) throw error;
      await log(actor, kind==='ad'?'ad':'offer', item.id, 'sold_archived', 'success', { title: item.title });
      await loadAll();
      Alert.alert('تم', 'تم وضع علامة تم البيع/انتهى. سيختفي من الواجهات وسيُحذف تلقائياً بعد فترة الأرشفة.');
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }

  async function remove(kind, id){
    try {
      const actor = await guard();
      const sb = getSupabase();
      const table = kind==='ad' ? 'ads' : 'offers';
      const { error } = await sb.from(table).delete().eq('id', id);
      if (error) throw error;
      await log(actor, kind==='ad'?'ad':'offer', id, 'delete', 'success', {});
      await loadAll();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }

  const list = tab==='ads' ? ads : offers;
  return (
    <ScrollView style={{flex:1,padding:16,backgroundColor:'#F6F7FB'}} contentContainerStyle={{paddingBottom:40}}>
      <Pressable onPress={()=>navigation.navigate('AutoIngest')} style={{backgroundColor:'#0B1B2B',padding:12,borderRadius:10,marginBottom:12}}>
        <Text style={{color:'#F5D76E',fontWeight:'700',textAlign:'center'}}>مصادر السحب الآلي / المراجعة / المحظورات</Text>
      </Pressable>
      <View style={{flexDirection:'row',marginBottom:12}}>
        {['ads','offers'].map(t => (
          <Pressable key={t} onPress={()=>setTab(t)} style={{flex:1,padding:12,borderRadius:10,marginRight:8,backgroundColor:tab===t?'#0B1B2B':'#fff',borderWidth:1,borderColor:'#E7EAF0'}}>
            <Text style={{textAlign:'center',fontWeight:'700',color:tab===t?'#F5D76E':'#0B1B2B'}}>{t==='ads'?'إعلانات':'عروض'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E7EAF0',marginBottom:12}}>
        <Text style={{fontWeight:'700',color:'#0B1B2B',marginBottom:10}}>إنشاء ونشر فوري ({tab==='ads'?'إعلان':'عرض'})</Text>
        <TextInput style={S.input} placeholder="العنوان *" value={form.title} onChangeText={v=>setForm(f=>({...f,title:v}))} />
        <TextInput style={[S.input,{height:90}]} multiline placeholder={tab==='ads'?'نص الإعلان':'وصف العرض'} value={form.message} onChangeText={v=>setForm(f=>({...f,message:v}))} />
        <TextInput style={S.input} placeholder="رابط الصورة (اختياري)" value={form.image_url} onChangeText={v=>setForm(f=>({...f,image_url:v}))} />
        <Text style={{fontWeight:'700',color:'#0B1B2B',marginBottom:6,marginTop:4}}>بيانات المعلن الأصلية (داخل لوحة التحكم فقط)</Text>
        <TextInput style={S.input} placeholder="اسم الجهة/المتجر/المعلن" value={form.advertiser_name} onChangeText={v=>setForm(f=>({...f,advertiser_name:v}))} />
        <View style={{flexDirection:'row',gap:8}}>
          <TextInput style={[S.input,{flex:1}]} placeholder="هاتف" value={form.advertiser_phone} onChangeText={v=>setForm(f=>({...f,advertiser_phone:v}))} />
          <TextInput style={[S.input,{flex:1}]} placeholder="واتساب" value={form.advertiser_whatsapp} onChangeText={v=>setForm(f=>({...f,advertiser_whatsapp:v}))} />
        </View>
        <TextInput style={S.input} placeholder="البريد الإلكتروني (اختياري)" value={form.advertiser_email} onChangeText={v=>setForm(f=>({...f,advertiser_email:v}))} />
        <TextInput style={S.input} placeholder="العنوان (اختياري)" value={form.advertiser_address} onChangeText={v=>setForm(f=>({...f,advertiser_address:v}))} />
        <TextInput style={S.input} placeholder="رابط المصدر/الجهة الأصلي (للتوثيق الداخلي)" value={form.advertiser_url} onChangeText={v=>setForm(f=>({...f,advertiser_url:v}))} />
        {tab==='ads' ? (
          <TextInput style={S.input} placeholder="رابط عند الضغط (اختياري)" value={form.link} onChangeText={v=>setForm(f=>({...f,link:v}))} />
        ) : (
          <View>
            <View style={{flexDirection:'row',gap:8}}>
              <TextInput style={[S.input,{flex:1}]} placeholder="السعر قبل" keyboardType="numeric" value={form.original_price} onChangeText={v=>setForm(f=>({...f,original_price:v}))} />
              <TextInput style={[S.input,{flex:1}]} placeholder="سعر العرض" keyboardType="numeric" value={form.offer_price} onChangeText={v=>setForm(f=>({...f,offer_price:v}))} />
            </View>
            <View style={{flexDirection:'row',alignItems:'center',marginBottom:10}}>
              <Switch value={form.is_featured} onValueChange={v=>setForm(f=>({...f,is_featured:v}))} />
              <Text style={{marginLeft:8,color:'#0B1B2B'}}>عرض مميز</Text>
            </View>
          </View>
        )}
        <Pressable onPress={createAndPublish} disabled={busy} style={{backgroundColor:busy?'#999':'#D4AF37',padding:14,borderRadius:10}}>
          <Text style={{textAlign:'center',fontWeight:'bold',color:'#0B1B2B'}}>{busy?'جارٍ النشر...':'نشر فوري (يظهر للمستخدمين الآن)'}</Text>
        </Pressable>
        <Text style={{marginTop:8,color:'#607080',fontSize:12}}>يُحفظ في Supabase + يُسجل في publishing_logs. ظهور فوري عبر Realtime.</Text>
      </View>

      <View style={{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E7EAF0',marginBottom:12}}>
        <Text style={{fontWeight:'700',color:'#0B1B2B',marginBottom:10}}>آخر العناصر ({tab==='ads'?'الإعلانات':'العروض'})</Text>
        {list.length===0 ? <Text style={{color:'#666'}}>لا يوجد عناصر.</Text> : list.map(item => (
          <View key={item.id} style={{paddingVertical:10,borderBottomWidth:1,borderColor:'#F0F2F5'}}>
            <Text style={{fontWeight:'700',color:'#0B1B2B'}}>{item.title}</Text>
            <Text style={{color:'#666',fontSize:12}}>الحالة: {item.status} • {item.created_at ? new Date(item.created_at).toLocaleString() : ''}</Text>
            {(item.advertiser_name || item.advertiser_phone || item.advertiser_whatsapp) ? (
              <Text style={{color:'#445',fontSize:12,marginTop:4}}>المعلن: {item.advertiser_name||'-'} | هاتف: {item.advertiser_phone||'-'} | واتساب: {item.advertiser_whatsapp||'-'}</Text>
            ) : null}
            <View style={{flexDirection:'row',gap:8,marginTop:8}}>
              <Pressable onPress={()=>toggleStatus(tab==='ads'?'ad':'offer', item)} style={{backgroundColor:'#0B1B2B',paddingVertical:8,paddingHorizontal:10,borderRadius:8}}>
                <Text style={{color:'#F5D76E',fontSize:12,fontWeight:'700'}}>{(item.status==='active'||item.status==='published')?'إيقاف/أرشفة':'تفعيل/نشر'}</Text>
              </Pressable>
              <Pressable onPress={()=>markSold(tab==='ads'?'ad':'offer', item)} style={{backgroundColor:'#f59e0b22',paddingVertical:8,paddingHorizontal:10,borderRadius:8}}>
                <Text style={{color:'#92400e',fontSize:12,fontWeight:'700'}}>تم البيع/انتهى</Text>
              </Pressable>
              <Pressable onPress={()=>remove(tab==='ads'?'ad':'offer', item.id)} style={{backgroundColor:'#fee4e2',paddingVertical:8,paddingHorizontal:10,borderRadius:8}}>
                <Text style={{color:'#b42318',fontSize:12,fontWeight:'700'}}>حذف</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      <View style={{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E7EAF0'}}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
          <Text style={{fontWeight:'700',color:'#0B1B2B'}}>سجل النشر</Text>
          <Pressable onPress={loadAll}><Text style={{color:'#0B6B4F',fontWeight:'700'}}>تحديث</Text></Pressable>
        </View>
        {logs.length===0 ? <Text style={{color:'#666'}}>لا توجد سجلات.</Text> : logs.map(l => (
          <View key={l.id} style={{paddingVertical:8,borderBottomWidth:1,borderColor:'#F0F2F5'}}>
            <Text style={{color:'#0B1B2B',fontWeight:'600'}}>{l.action} • {l.entity_type} • {l.status}</Text>
            <Text style={{color:'#666',fontSize:12}}>{l.channel} — {l.created_at ? new Date(l.created_at).toLocaleString() : ''}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
const S = { input: { borderWidth:1,borderColor:'#D7DCE5',backgroundColor:'#fff',borderRadius:10,padding:12,marginBottom:10, textAlign:'right' } };
