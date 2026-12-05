import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';

export default function AdsScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ title:'', message:'', image_url:'', link:'' });

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('ads').select('*').order('created_at',{ascending:false}).limit(100);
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
      const { error } = await sb.from('ads').insert({ title:draft.title.trim(), message:draft.message.trim(), image_url:draft.image_url||null, link:draft.link||null, status:'active', starts_at:new Date().toISOString() });
      if (error) throw error;
      setDraft({title:'',message:'',image_url:'',link:''}); await load();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }
  async function setStatus(id, status){ try{ const sb=getSupabase(); const {error}=await sb.from('ads').update({status}).eq('id',id); if(error) throw error; await load(); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }
  async function remove(id){ try{ const sb=getSupabase(); const {error}=await sb.from('ads').delete().eq('id',id); if(error) throw error; await load(); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }

  const filtered = items.filter(i => !q || (i.title||'').includes(q) || (i.message||'').includes(q));
  return (
    <ScrollView style={{flex:1,padding:16,backgroundColor:'#F6F7FB'}} contentContainerStyle={{paddingBottom:30}}>
      <Text style={S.h1}>إدارة الإعلانات</Text>
      <Text style={S.sub}>مصدر البيانات: Supabase (ads) — النشر يظهر فوراً للمستخدمين.</Text>
      <View style={S.card}>
        <Text style={S.h2}>إعلان جديد</Text>
        <TextInput style={S.input} placeholder="العنوان" value={draft.title} onChangeText={v=>setDraft(d=>({...d,title:v}))} />
        <TextInput style={[S.input,{height:80}]} multiline placeholder="النص" value={draft.message} onChangeText={v=>setDraft(d=>({...d,message:v}))} />
        <TextInput style={S.input} placeholder="رابط الصورة" value={draft.image_url} onChangeText={v=>setDraft(d=>({...d,image_url:v}))} />
        <TextInput style={S.input} placeholder="رابط" value={draft.link} onChangeText={v=>setDraft(d=>({...d,link:v}))} />
        <Pressable onPress={create} style={S.btn}><Text style={S.btnT}>نشر إعلان</Text></Pressable>
      </View>
      <View style={S.card}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
          <Text style={S.h2}>القائمة ({filtered.length})</Text>
          <Pressable onPress={load}><Text style={{color:'#0B6B4F',fontWeight:'700'}}>{loading?'...':'تحديث'}</Text></Pressable>
        </View>
        <TextInput style={S.input} placeholder="بحث..." value={q} onChangeText={setQ} />
        {filtered.map(item => (
          <View key={item.id} style={S.row}>
            <Text style={{fontWeight:'700',color:'#0B1B2B'}}>{item.title}</Text>
            <Text style={{color:'#666',fontSize:12,marginTop:2}}>{item.status} • {item.starts_at ? new Date(item.starts_at).toLocaleDateString() : ''}</Text>
            <View style={{flexDirection:'row',gap:8,marginTop:8}}>
              <Pressable onPress={()=>setStatus(item.id, item.status==='active'?'paused':'active')} style={S.smallBtn}><Text style={S.smallBtnT}>{item.status==='active'?'إيقاف':'تفعيل'}</Text></Pressable>
              <Pressable onPress={()=>setStatus(item.id,'archived')} style={[S.smallBtn,{backgroundColor:'#F2F4F7'}]}><Text style={[S.smallBtnT,{color:'#344054'}]}>أرشفة</Text></Pressable>
              <Pressable onPress={()=>remove(item.id)} style={[S.smallBtn,{backgroundColor:'#FEE4E2'}]}><Text style={[S.smallBtnT,{color:'#B42318'}]}>حذف</Text></Pressable>
            </View>
          </View>
        ))}
        {filtered.length===0 && <Text style={{color:'#666'}}>لا توجد إعلانات.</Text>}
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
