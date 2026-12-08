import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, Alert, TextInput } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { checkIsAdmin } from '../lib/adminGuard';

const forbidden = ['facebook.com','fb.watch','instagram.com','wa.me','whatsapp.com','t.me','play.google.com','apps.apple.com','linktr.ee'];

export default function AutoIngestScreen() {
  const [sources, setSources] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pending, setPending] = useState([]);
  const [blocklist, setBlocklist] = useState([]);
  const [kw, setKw] = useState('');

  async function load() {
    const sb = getSupabase();
    const [s,l,p,b] = await Promise.all([
      sb.from('ingest_sources').select('*').order('created_at',{ascending:false}).limit(50),
      sb.from('ingest_logs').select('*,ingest_sources(name)').order('run_at',{ascending:false}).limit(30),
      sb.from('listings').select('*').eq('status','pending_review').order('created_at',{ascending:false}).limit(30),
      sb.from('ingest_blocklist').select('*').order('keyword',{ascending:true}).limit(100),
    ]);
    setSources(s.data||[]); setLogs(l.data||[]); setPending(p.data||[]); setBlocklist(b.data||[]);
  }
  useEffect(()=>{ load().catch(()=>{}); }, []);

  async function guard(){ const r = await checkIsAdmin(); if(!r.ok) throw new Error(r.error||'NOT_ADMIN'); return r; }

  async function toggleSource(src){
    try { await guard(); const sb=getSupabase();
      const { error } = await sb.from('ingest_sources').update({ is_active: !src.is_active }).eq('id', src.id);
      if(error) throw error; await load();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }
  async function runNow(){
    try {
      await guard();
      const sb = getSupabase();
      // call edge function
      const { data, error } = await sb.functions.invoke('auto-ingest', { body: { manual: true } });
      if (error) throw error;
      Alert.alert('تم التشغيل', JSON.stringify(data).slice(0,300));
      await load();
    } catch(e){ Alert.alert('تعذر التشغيل', String(e?.message||e)); }
  }
  async function review(id, status){
    try { await guard(); const sb=getSupabase();
      const { error } = await sb.from('listings').update({ status }).eq('id', id);
      if(error) throw error; await load();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }
  async function addBlocked(){
    const k = kw.trim(); if(!k) return;
    try { await guard(); const sb=getSupabase();
      const { error } = await sb.from('ingest_blocklist').insert({ keyword:k, reason:'manual' });
      if(error) throw error; setKw(''); await load();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }
  async function removeBlocked(keyword){
    try { await guard(); const sb=getSupabase();
      const { error } = await sb.from('ingest_blocklist').delete().eq('keyword', keyword);
      if(error) throw error; await load();
    } catch(e){ Alert.alert('خطأ', String(e?.message||e)); }
  }

  return (
    <ScrollView style={{flex:1,backgroundColor:'#F6F7FB',padding:16}} contentContainerStyle={{paddingBottom:40}}>
      <Text style={S.h}>مصادر السحب الآلي (Allowlist فقط)</Text>
      <Text style={S.note}>ممنوع Facebook/WhatsApp/Google Play/App Store/Linktree. السحب RSS/Sitemap فقط.</Text>
      <Pressable onPress={runNow} style={S.btn}><Text style={S.btnT}>تشغيل يدوي الآن</Text></Pressable>
      {sources.map(s=> (
        <View key={s.id} style={S.card}>
          <Text style={S.title}>{s.name} ({s.category})</Text>
          <Text style={S.meta}>{s.url}</Text>
          <Text style={S.meta}>الحالة: {s.is_active?'نشط':'متوقف'} | آخر تشغيل: {s.last_run_at?new Date(s.last_run_at).toLocaleString():'-'} | fail={s.fail_count}</Text>
          <Text style={S.meta}>آخر نتيجة: {s.last_status||'-'}</Text>
          <Pressable onPress={()=>toggleSource(s)} style={[S.smallBtn,{backgroundColor:s.is_active?'#fee4e2':'#ecfdf3'}]}>
            <Text style={{fontWeight:'700',color:s.is_active?'#b42318':'#027a48'}}>{s.is_active?'إيقاف':'تفعيل'}</Text>
          </Pressable>
        </View>
      ))}

      <Text style={S.h}>مراجعة المعلّق (pending_review)</Text>
      {pending.length===0 ? <Text style={S.meta}>لا يوجد.</Text> : pending.map(p=> (
        <View key={p.id} style={S.card}>
          <Text style={S.title}>{p.title}</Text>
          <Text style={S.meta}>{p.category} | {p.city||'-'} | {p.source_name||'-'}</Text>
          <Text style={S.meta}>{p.source_url||''}</Text>
          <View style={{flexDirection:'row',gap:8,marginTop:8}}>
            <Pressable onPress={()=>review(p.id,'active')} style={[S.smallBtn,{backgroundColor:'#ecfdf3'}]}><Text style={{color:'#027a48',fontWeight:'700'}}>قبول</Text></Pressable>
            <Pressable onPress={()=>review(p.id,'blocked')} style={[S.smallBtn,{backgroundColor:'#fee4e2'}]}><Text style={{color:'#b42318',fontWeight:'700'}}>حظر</Text></Pressable>
          </View>
        </View>
      ))}

      <Text style={S.h}>المحظورات</Text>
      <View style={{flexDirection:'row',gap:8}}>
        <TextInput style={[S.input,{flex:1}]} value={kw} onChangeText={setKw} placeholder="كلمة محظورة" />
        <Pressable onPress={addBlocked} style={[S.smallBtn,{backgroundColor:'#0B1B2B'}]}><Text style={{color:'#F5D76E',fontWeight:'700'}}>إضافة</Text></Pressable>
      </View>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {blocklist.map(b=> (
          <Pressable key={b.keyword} onPress={()=>removeBlocked(b.keyword)} style={{backgroundColor:'#fff',borderWidth:1,borderColor:'#eee',paddingHorizontal:10,paddingVertical:6,borderRadius:999}}>
            <Text style={{color:'#333'}}>{b.keyword} ✕</Text>
          </Pressable>
        ))}
      </View>

      <Text style={S.h}>سجل التشغيل</Text>
      {logs.map(l=> (
        <View key={l.id} style={S.card}>
          <Text style={S.title}>{l.ingest_sources?.name || l.source_id}</Text>
          <Text style={S.meta}>fetched={l.fetched} inserted={l.inserted} skipped={l.skipped_duplicate} blocked={l.blocked}</Text>
          <Text style={S.meta}>{l.error||'ok'} • {l.run_at?new Date(l.run_at).toLocaleString():''}</Text>
        </View>
      ))}
      <Pressable onPress={load} style={[S.smallBtn,{marginTop:10,backgroundColor:'#fff'}]}><Text style={{fontWeight:'700',color:'#0B1B2B'}}>تحديث</Text></Pressable>
    </ScrollView>
  );
}
const S = {
  h:{fontSize:18,fontWeight:'800',color:'#0B1B2B',marginTop:12,marginBottom:8},
  note:{color:'#666',marginBottom:10,fontSize:12},
  card:{backgroundColor:'#fff',borderRadius:12,padding:12,marginBottom:10,borderWidth:1,borderColor:'#E7EAF0'},
  title:{fontWeight:'700',color:'#0B1B2B'},
  meta:{color:'#666',fontSize:12,marginTop:2},
  btn:{backgroundColor:'#D4AF37',padding:14,borderRadius:10,marginBottom:10},
  btnT:{textAlign:'center',fontWeight:'800',color:'#0B1B2B'},
  smallBtn:{paddingVertical:8,paddingHorizontal:12,borderRadius:8,alignSelf:'flex-start',marginTop:8},
  input:{borderWidth:1,borderColor:'#D7DCE5',backgroundColor:'#fff',borderRadius:10,padding:12,marginBottom:10,textAlign:'right'},
};
