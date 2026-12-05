import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, Switch } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';

const DEFAULT = { maintenance_mode:false, maintenance_message:'', apkpure_url:'https://apkpure.com/p/com.vip.yemen', play_url:'https://play.google.com/store/apps/details?id=com.vip.yemen', appstore_url:'https://apps.apple.com/app/id000000000', update_message:'' };

export default function SettingsScreen() {
  const [cfg, setCfg] = useState(DEFAULT);
  const [loading, setLoading] = useState(false);

  async function load(){ setLoading(true); try{ const sb=getSupabase(); const {data,error}=await sb.from('app_config').select('key,value'); if(error) throw error; const next={...DEFAULT}; for(const row of (data||[])){ next[row.key]=row.value?.value ?? row.value; if(row.key==='store_links' && row.value){ next.apkpure_url=row.value.apkpure_url||next.apkpure_url; next.play_url=row.value.play_url||next.play_url; next.appstore_url=row.value.appstore_url||next.appstore_url; } if(row.key==='maintenance' && row.value){ next.maintenance_mode=!!row.value.enabled; next.maintenance_message=row.value.message||''; } if(row.key==='update_message' && row.value){ next.update_message=row.value.text||''; } }
      setCfg(next);
    }catch(e){ Alert.alert('خطأ', String(e?.message||e)); } finally{ setLoading(false);} }
  useEffect(()=>{ load(); }, []);

  async function save(){ try{ const sb=getSupabase(); const rows=[
      { key:'maintenance', value:{ enabled: !!cfg.maintenance_mode, message: cfg.maintenance_message||'' } },
      { key:'store_links', value:{ apkpure_url: cfg.apkpure_url||'', play_url: cfg.play_url||'', appstore_url: cfg.appstore_url||'' } },
      { key:'update_message', value:{ text: cfg.update_message||'' } },
    ];
    for(const row of rows){ const {error}=await sb.from('app_config').upsert(row, { onConflict:'key' }); if(error) throw error; }
    Alert.alert('تم','تم حفظ الإعدادات في Supabase.'); await load();
  }catch(e){ Alert.alert('خطأ', String(e?.message||e)); } }

  return (
    <ScrollView style={{flex:1,padding:16,backgroundColor:'#F6F7FB'}} contentContainerStyle={{paddingBottom:30}}>
      <Text style={S.h1}>الإعدادات</Text>
      <Text style={S.sub}>إعدادات التطبيق (app_config) — بدون GitHub.</Text>
      <View style={S.card}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
          <Text style={S.h2}>وضع الصيانة</Text>
          <Switch value={!!cfg.maintenance_mode} onValueChange={v=>setCfg(c=>({...c,maintenance_mode:v}))} />
        </View>
        <TextInput style={[S.input,{height:80}]} multiline placeholder="رسالة الصيانة" value={cfg.maintenance_message} onChangeText={v=>setCfg(c=>({...c,maintenance_message:v}))} />
        <Text style={S.h2}>روابط المتاجر</Text>
        <TextInput style={S.input} placeholder="رابط Apkpure" value={cfg.apkpure_url} onChangeText={v=>setCfg(c=>({...c,apkpure_url:v}))} />
        <TextInput style={S.input} placeholder="رابط Google Play" value={cfg.play_url} onChangeText={v=>setCfg(c=>({...c,play_url:v}))} />
        <TextInput style={S.input} placeholder="رابط App Store" value={cfg.appstore_url} onChangeText={v=>setCfg(c=>({...c,appstore_url:v}))} />
        <Text style={S.h2}>رسالة التحديث</Text>
        <TextInput style={[S.input,{height:80}]} multiline placeholder="رسالة تظهر للمستخدم عند توفر تحديث (تفتح المتجر)" value={cfg.update_message} onChangeText={v=>setCfg(c=>({...c,update_message:v}))} />
        <View style={{flexDirection:'row',gap:8}}>
          <Pressable onPress={save} style={[S.btn,{flex:1}]}><Text style={S.btnT}>حفظ</Text></Pressable>
          <Pressable onPress={load} style={[S.btn,{flex:1,backgroundColor:'#0B1B2B'}]}><Text style={[S.btnT,{color:'#F5D76E'}]}>{loading?'...':'إعادة تحميل'}</Text></Pressable>
        </View>
      </View>
    </ScrollView>
  );
}
const S = { h1:{fontSize:22,fontWeight:'bold',color:'#0B1B2B'}, sub:{color:'#607080',marginTop:4,marginBottom:12}, card:{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E7EAF0',marginBottom:12}, h2:{fontWeight:'700',color:'#0B1B2B',marginBottom:10}, input:{borderWidth:1,borderColor:'#D7DCE5',borderRadius:10,padding:12,marginBottom:10,backgroundColor:'#fff',textAlign:'right'}, btn:{backgroundColor:'#D4AF37',padding:13,borderRadius:10}, btnT:{textAlign:'center',fontWeight:'bold',color:'#0B1B2B'} };
