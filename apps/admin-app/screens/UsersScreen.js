import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';

export default function UsersScreen() {
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);

  async function load(){ setLoading(true); try{ const sb=getSupabase(); const {data,error}=await sb.from('profiles').select('id,email,name,phone,role,status,created_at').order('created_at',{ascending:false}).limit(200); if(error) throw error; setItems(data||[]);}catch(e){Alert.alert('خطأ',String(e?.message||e));} finally{setLoading(false);} }
  useEffect(()=>{ load(); }, []);

  async function setRole(id, role){ try{ const sb=getSupabase(); const {error}=await sb.from('profiles').update({role}).eq('id',id); if(error) throw error; await load(); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }
  async function setStatus(id, status){ try{ const sb=getSupabase(); const {error}=await sb.from('profiles').update({status}).eq('id',id); if(error) throw error; await load(); }catch(e){Alert.alert('خطأ',String(e?.message||e));} }

  const filtered = items.filter(u => !q || (u.name||'').includes(q) || (u.email||'').includes(q) || (u.phone||'').includes(q));
  return (
    <ScrollView style={{flex:1,padding:16,backgroundColor:'#F6F7FB'}} contentContainerStyle={{paddingBottom:30}}>
      <Text style={S.h1}>المستخدمون</Text>
      <Text style={S.sub}>إدارة profiles (role/status) عبر Supabase.</Text>
      <View style={S.card}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={S.h2}>القائمة ({filtered.length})</Text><Pressable onPress={load}><Text style={{color:'#0B6B4F',fontWeight:'700'}}>{loading?'...':'تحديث'}</Text></Pressable></View>
        <TextInput style={S.input} placeholder="بحث بالاسم/البريد/الهاتف" value={q} onChangeText={setQ} />
        {filtered.map(u => (
          <View key={u.id} style={S.row}>
            <Text style={{fontWeight:'700',color:'#0B1B2B'}}>{u.name || u.email || u.id}</Text>
            <Text style={{color:'#666',fontSize:12}}>{u.email || '-'} • {u.phone || '-'}</Text>
            <Text style={{color:'#334155',fontSize:12,marginTop:2}}>الدور: {u.role} • الحالة: {u.status}</Text>
            <View style={{flexDirection:'row',gap:8,marginTop:8,flexWrap:'wrap'}}>
              <Pressable onPress={()=>setRole(u.id, u.role==='admin'?'user':'admin')} style={S.smallBtn}><Text style={S.smallBtnT}>{u.role==='admin'?'جعله مستخدم':'جعله أدمن'}</Text></Pressable>
              <Pressable onPress={()=>setStatus(u.id, u.status==='active'?'blocked':'active')} style={[S.smallBtn,{backgroundColor:'#F2F4F7'}]}><Text style={[S.smallBtnT,{color:'#344054'}]}>{u.status==='active'?'حظر':'تفعيل'}</Text></Pressable>
            </View>
          </View>
        ))}
        {filtered.length===0 && <Text style={{color:'#666'}}>لا يوجد مستخدمون أو لا تملك صلاحية القراءة.</Text>}
      </View>
    </ScrollView>
  );
}
const S = { h1:{fontSize:22,fontWeight:'bold',color:'#0B1B2B'}, sub:{color:'#607080',marginTop:4,marginBottom:12}, card:{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E7EAF0',marginBottom:12}, h2:{fontWeight:'700',color:'#0B1B2B',marginBottom:10}, input:{borderWidth:1,borderColor:'#D7DCE5',borderRadius:10,padding:12,marginBottom:10,backgroundColor:'#fff',textAlign:'right'}, row:{paddingVertical:10,borderBottomWidth:1,borderColor:'#F0F2F5'}, smallBtn:{backgroundColor:'#0B1B2B',paddingVertical:8,paddingHorizontal:10,borderRadius:8}, smallBtnT:{color:'#F5D76E',fontSize:12,fontWeight:'700'} };
