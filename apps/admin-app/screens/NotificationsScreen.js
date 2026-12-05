import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';

export default function NotificationsScreen() {
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState({ title:'', message:'', category:'general' });
  const [loading, setLoading] = useState(false);

  async function load(){ setLoading(true); try{ const sb=getSupabase(); const {data,error}=await sb.from('notifications').select('*').order('created_at',{ascending:false}).limit(50); if(error) throw error; setItems(data||[]);}catch(e){Alert.alert('خطأ',String(e?.message||e));} finally{setLoading(false);} }
  useEffect(()=>{ load(); }, []);

  async function send(){ if(!draft.title.trim()) return Alert.alert('تنبيه','العنوان مطلوب'); try{ const sb=getSupabase(); const {error}=await sb.from('notifications').insert({ title:draft.title.trim(), message:draft.message.trim(), category:draft.category||'general', target_type:'all', status:'sent' }); if(error) throw error; setDraft({title:'',message:'',category:'general'}); await load(); Alert.alert('تم','تم إرسال/حفظ الإشعار.'); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }
  async function remove(id){ try{ const sb=getSupabase(); const {error}=await sb.from('notifications').delete().eq('id',id); if(error) throw error; await load(); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }

  return (
    <ScrollView style={{flex:1,padding:16,backgroundColor:'#F6F7FB'}} contentContainerStyle={{paddingBottom:30}}>
      <Text style={S.h1}>الإشعارات</Text>
      <Text style={S.sub}>إرسال إشعارات محفوظة في Supabase (notifications).</Text>
      <View style={S.card}>
        <Text style={S.h2}>إشعار جديد</Text>
        <TextInput style={S.input} placeholder="العنوان" value={draft.title} onChangeText={v=>setDraft(d=>({...d,title:v}))} />
        <TextInput style={[S.input,{height:90}]} multiline placeholder="الرسالة" value={draft.message} onChangeText={v=>setDraft(d=>({...d,message:v}))} />
        <TextInput style={S.input} placeholder="التصنيف (general/offers/system)" value={draft.category} onChangeText={v=>setDraft(d=>({...d,category:v}))} />
        <Pressable onPress={send} style={S.btn}><Text style={S.btnT}>إرسال / حفظ</Text></Pressable>
      </View>
      <View style={S.card}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={S.h2}>السجل ({items.length})</Text><Pressable onPress={load}><Text style={{color:'#0B6B4F',fontWeight:'700'}}>{loading?'...':'تحديث'}</Text></Pressable></View>
        {items.map(n => (
          <View key={n.id} style={S.row}>
            <Text style={{fontWeight:'700',color:'#0B1B2B'}}>{n.title}</Text>
            <Text style={{color:'#666',fontSize:12}}>{n.category} • {n.created_at ? new Date(n.created_at).toLocaleString():''}</Text>
            <Text style={{color:'#334155',marginTop:4}}>{n.message}</Text>
            <Pressable onPress={()=>remove(n.id)} style={[S.smallBtn,{backgroundColor:'#FEE4E2',alignSelf:'flex-start',marginTop:8}]}><Text style={[S.smallBtnT,{color:'#B42318'}]}>حذف</Text></Pressable>
          </View>
        ))}
        {items.length===0 && <Text style={{color:'#666'}}>لا توجد إشعارات.</Text>}
      </View>
    </ScrollView>
  );
}
const S = { h1:{fontSize:22,fontWeight:'bold',color:'#0B1B2B'}, sub:{color:'#607080',marginTop:4,marginBottom:12}, card:{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E7EAF0',marginBottom:12}, h2:{fontWeight:'700',color:'#0B1B2B',marginBottom:10}, input:{borderWidth:1,borderColor:'#D7DCE5',borderRadius:10,padding:12,marginBottom:10,backgroundColor:'#fff',textAlign:'right'}, btn:{backgroundColor:'#D4AF37',padding:13,borderRadius:10}, btnT:{textAlign:'center',fontWeight:'bold',color:'#0B1B2B'}, row:{paddingVertical:10,borderBottomWidth:1,borderColor:'#F0F2F5'}, smallBtn:{backgroundColor:'#0B1B2B',paddingVertical:8,paddingHorizontal:10,borderRadius:8}, smallBtnT:{color:'#F5D76E',fontSize:12,fontWeight:'700'} };
