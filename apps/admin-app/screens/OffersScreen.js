import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, Switch } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';

export default function OffersScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ title:'', description:'', image_url:'', original_price:'', offer_price:'', is_featured:false });

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('offers').select('*').order('created_at',{ascending:false}).limit(100);
      if (error) throw error;
      setItems(data||[]);
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
    finally { setLoading(false); }
  }
  useEffect(()=>{ load(); }, []);

  async function create() {
    if (!draft.title.trim()) return Alert.alert('تنبيه','العنوان مطلوب');
    try {
      const sb = getSupabase();
      const { error } = await sb.from('offers').insert({
        title:draft.title.trim(), description:draft.description.trim(), image_url:draft.image_url||null,
        original_price: draft.original_price?Number(draft.original_price):null,
        offer_price: draft.offer_price?Number(draft.offer_price):null,
        is_featured: !!draft.is_featured, status:'published', starts_at:new Date().toISOString(),
      });
      if (error) throw error;
      setDraft({title:'',description:'',image_url:'',original_price:'',offer_price:'',is_featured:false}); await load();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }
  async function setStatus(id, status){ try{ const sb=getSupabase(); const {error}=await sb.from('offers').update({status}).eq('id',id); if(error) throw error; await load(); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }
  async function remove(id){ try{ const sb=getSupabase(); const {error}=await sb.from('offers').delete().eq('id',id); if(error) throw error; await load(); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }

  const filtered = items.filter(i => !q || (i.title||'').includes(q) || (i.description||'').includes(q));
  return (
    <ScrollView style={{flex:1,padding:16,backgroundColor:'#F6F7FB'}} contentContainerStyle={{paddingBottom:30}}>
      <Text style={S.h1}>إدارة العروض</Text>
      <Text style={S.sub}>مصدر البيانات: Supabase (offers) — يظهر فوراً للمستخدمين.</Text>
      <View style={S.card}>
        <Text style={S.h2}>عرض جديد</Text>
        <TextInput style={S.input} placeholder="عنوان العرض" value={draft.title} onChangeText={v=>setDraft(d=>({...d,title:v}))} />
        <TextInput style={[S.input,{height:80}]} multiline placeholder="الوصف" value={draft.description} onChangeText={v=>setDraft(d=>({...d,description:v}))} />
        <TextInput style={S.input} placeholder="رابط الصورة" value={draft.image_url} onChangeText={v=>setDraft(d=>({...d,image_url:v}))} />
        <View style={{flexDirection:'row',gap:8}}>
          <TextInput style={[S.input,{flex:1}]} placeholder="السعر قبل" keyboardType="numeric" value={draft.original_price} onChangeText={v=>setDraft(d=>({...d,original_price:v}))} />
          <TextInput style={[S.input,{flex:1}]} placeholder="سعر العرض" keyboardType="numeric" value={draft.offer_price} onChangeText={v=>setDraft(d=>({...d,offer_price:v}))} />
        </View>
        <View style={{flexDirection:'row',alignItems:'center',marginBottom:10}}><Switch value={draft.is_featured} onValueChange={v=>setDraft(d=>({...d,is_featured:v}))} /><Text style={{marginLeft:8}}>مميز</Text></View>
        <Pressable onPress={create} style={S.btn}><Text style={S.btnT}>نشر العرض</Text></Pressable>
      </View>
      <View style={S.card}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
          <Text style={S.h2}>القائمة ({filtered.length})</Text>
          <Pressable onPress={load}><Text style={{color:'#0B6B4F',fontWeight:'700'}}>{loading?'...':'تحديث'}</Text></Pressable>
        </View>
        <TextInput style={S.input} placeholder="بحث..." value={q} onChangeText={setQ} />
        {filtered.map(item => (
          <View key={item.id} style={S.row}>
            <Text style={{fontWeight:'700',color:'#0B1B2B'}}>{item.title} {item.is_featured?'⭐':''}</Text>
            <Text style={{color:'#666',fontSize:12,marginTop:2}}>{item.status} • {item.offer_price ?? '-'} / {item.original_price ?? '-'}</Text>
            <View style={{flexDirection:'row',gap:8,marginTop:8}}>
              <Pressable onPress={()=>setStatus(item.id, item.status==='published'?'archived':'published')} style={S.smallBtn}><Text style={S.smallBtnT}>{item.status==='published'?'أرشفة':'نشر'}</Text></Pressable>
              <Pressable onPress={()=>remove(item.id)} style={[S.smallBtn,{backgroundColor:'#FEE4E2'}]}><Text style={[S.smallBtnT,{color:'#B42318'}]}>حذف</Text></Pressable>
            </View>
          </View>
        ))}
        {filtered.length===0 && <Text style={{color:'#666'}}>لا توجد عروض.</Text>}
      </View>
    </ScrollView>
  );
}
const S = {
  h1:{fontSize:22,fontWeight:'bold',color:'#0B1B2B'}, sub:{color:'#607080',marginTop:4,marginBottom:12},
  card:{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E7EAF0',marginBottom:12},
  h2:{fontWeight:'700',color:'#0B1B2B',marginBottom:10},
  input:{borderWidth:1,borderColor:'#D7DCE5',borderRadius:10,padding:12,marginBottom:10,backgroundColor:'#fff',textAlign:'right'},
  btn:{backgroundColor:'#D4AF37',padding:13,borderRadius:10}, btnT:{textAlign:'center',fontWeight:'bold',color:'#0B1B2B'},
  row:{paddingVertical:10,borderBottomWidth:1,borderColor:'#F0F2F5'}, smallBtn:{backgroundColor:'#0B1B2B',paddingVertical:8,paddingHorizontal:10,borderRadius:8}, smallBtnT:{color:'#F5D76E',fontSize:12,fontWeight:'700'}
};
