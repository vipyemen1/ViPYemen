import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { getSupabase } from './supabaseClient';
import { fmtDate } from './adminApi';
import { ui, C } from './ui';

/**
 * Telegram channel card — the real calls go to the `telegram-admin` edge
 * function. The bot token never reaches this app.
 * Actions match supabase/functions/telegram-admin/index.ts.
 */
export default function TelegramCard({ initialText = '' }) {
  const [status, setStatus] = useState(null);
  const [health, setHealth] = useState(null);
  const [switches, setSwitches] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState(initialText);
  const [profile, setProfile] = useState({ name: '', description: '' });
  const [channelInput, setChannelInput] = useState('');
  const [channelMsg, setChannelMsg] = useState('');

  async function call(action, extra = {}) {
    const sb = getSupabase();
    const { data, error: invokeError } = await sb.functions.invoke('telegram-admin', { body: { action, ...extra } });
    if (invokeError) throw new Error(invokeError.message || 'invoke failed');
    if (data?.ok === false) throw new Error(String(data.error || 'TELEGRAM_ERROR'));
    return data;
  }

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      const [s, h, sw] = await Promise.all([
        call('getChannelSetup').catch((e) => ({ error: String(e.message || e) })),
        call('getChannelHealth').catch((e) => ({ error: String(e.message || e) })),
        call('getChannelSwitches').catch((e) => ({ error: String(e.message || e) })),
      ]);
      setStatus(s); setHealth(h); setSwitches(sw?.switches ?? null);
      if (s && !s.error && s.channel_id) setChannelInput((prev) => prev || s.channel_id);
    } finally { setBusy(false); }
  }

  useEffect(() => { refresh(); }, []);

  async function run(action, extra = {}, okText = 'تم') {
    setBusy(true);
    setError('');
    try {
      const data = await call(action, extra);
      Alert.alert(okText, JSON.stringify(data).slice(0, 300));
      await refresh();
    } catch (e) {
      const message = String(e?.message || e);
      setError(message);
      Alert.alert('تلغرام', `${message}\n\nانشر الدالة: supabase functions deploy telegram-admin`);
    } finally { setBusy(false); }
  }

  async function saveChannel() {
    if (!channelInput.trim()) { setError('اكتب معرف القناة أولاً (مثال 100441201882 أو -100441201882).'); return; }
    setBusy(true); setError(''); setChannelMsg('');
    try {
      const data = await call('saveTelegram', { chatIds: channelInput.trim() });
      const msg = `✅ تم التحقق من القناة ${data.title ? `«${data.title}»` : ''} وحفظها بمعرف ${data.channel_id}${data.chats?.[0]?.normalized && data.chats[0].normalized !== data.channel_id ? ` (طُبِّع من ${data.chats[0].normalized})` : ''}.`;
      setChannelMsg(msg);
      setChannelInput(data.channel_id || '');
      await refresh();
    } catch (e) {
      const message = String(e?.message || e);
      setError(message);
      Alert.alert('تعذّر حفظ معرف القناة', message);
    } finally { setBusy(false); }
  }

  async function sendTestMessage() {
    setBusy(true); setError(''); setChannelMsg('');
    try {
      const data = await call('sendTest', { text: text || undefined });
      const msg = `✅ أُرسلت رسالة تجريبية إلى القناة ${data.title ? `«${data.title}»` : ''} (رسالة #${data.message_id}).`;
      setChannelMsg(msg);
      Alert.alert('إرسال تجريبي', msg);
      await refresh();
    } catch (e) {
      const message = String(e?.message || e);
      setError(message);
      Alert.alert('فشل الإرسال التجريبي', message);
    } finally { setBusy(false); }
  }

  const configured = status && !status.error;
  return (
    <View style={ui.card}>
      <View style={ui.rowBetween}>
        <Text style={ui.h2}>قناة تلغرام</Text>
        <Pressable onPress={refresh} style={ui.smallBtn}><Text style={ui.smallBtnText}>{busy ? '...' : 'فحص'}</Text></Pressable>
      </View>
      <Text style={[ui.muted, { marginBottom: 6 }]}>البوت: {configured ? `@${status.bot_username || '-'}` : 'غير مهيأ'} • القناة: {configured ? (status.channel_configured ? status.channel_id : 'غير مضبوطة') : '-'}</Text>
      {health && !health.error ? (
        <Text style={[ui.muted, { marginBottom: 6 }]}>
          {health.title || health.channel_id || '-'} • حالة البوت: {health.bot_status || '-'} • أدمن: {health.is_admin ? 'نعم' : 'لا'}
        </Text>
      ) : null}
      {health?.error ? <Text style={[ui.error, { marginBottom: 6 }]}>فحص القناة: {health.error}</Text> : null}
      {status?.error ? <Text style={[ui.error, { marginBottom: 6 }]}>حالة البوت: {status.error}</Text> : null}
      {switches ? <Text style={[ui.muted, { marginBottom: 6 }]}>النشر متوقف: {switches.paused ? 'نعم' : 'لا'} {switches.at ? `• ${fmtDate(switches.at)}` : ''}</Text> : null}
      {error ? <Text style={[ui.error, { marginBottom: 6 }]}>{error}</Text> : null}

      <Text style={ui.label}>معرف القناة (رقمي مثل 100441201882 أو @username)</Text>
      <TextInput style={ui.input} autoCapitalize="none" value={channelInput} onChangeText={setChannelInput} placeholder="100441201882" placeholderTextColor={C.textMuted} />
      <Text style={[ui.muted, { marginBottom: 8 }]}>يُطبَّع تلقائياً إلى -100441201882، ويُتحقق منه عبر getChat قبل الحفظ. لا يُحفظ توكن البوت هنا.</Text>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <Pressable onPress={saveChannel} disabled={busy} accessibilityRole="button" style={ui.btnGold}><Text style={ui.btnGoldText}>حفظ وتحقق من القناة</Text></Pressable>
        <Pressable onPress={sendTestMessage} disabled={busy} accessibilityRole="button" style={ui.successBtn}><Text style={ui.successBtnText}>إرسال تجريبي</Text></Pressable>
      </View>
      {channelMsg ? <Text style={[ui.ok, { marginBottom: 8 }]}>{channelMsg}</Text> : null}
      <Text style={ui.label}>نص النشر اليدوي</Text>
      <TextInput style={[ui.input, ui.inputMultiline]} multiline value={text} onChangeText={setText} placeholder="VIP Yemen - رسالة تجريبية" placeholderTextColor={C.textMuted} />
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
        <Pressable onPress={() => run('publishManual', { text: text || undefined }, 'نُشر في القناة')} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>نشر الآن</Text></Pressable>
        <Pressable onPress={() => run('setChannelPaused', { paused: !(switches?.paused) }, 'تم تغيير حالة النشر')} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>{switches?.paused ? 'استئناف النشر' : 'إيقاف النشر'}</Text></Pressable>
        <Pressable onPress={() => run('requestChannelCheck', {}, 'فحص القناة')} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>طلب فحص</Text></Pressable>
        <Pressable onPress={() => run('syncCommands', {}, 'مزامنة الأوامر')} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>مزامنة الأوامر</Text></Pressable>
        <Pressable onPress={() => run('webhookStatus', {}, 'حالة الويبهوك')} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>حالة الويبهوك</Text></Pressable>
        <Pressable onPress={() => run('unregisterWebhook', { dropPending: false }, 'إلغاء الويبهوك')} disabled={busy} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>إلغاء الويبهوك</Text></Pressable>
      </View>

      <Text style={[ui.label, { marginTop: 12 }]}>ملف البوت</Text>
      <TextInput style={ui.input} value={profile.name} onChangeText={(v) => setProfile((p) => ({ ...p, name: v }))} placeholder="اسم البوت" placeholderTextColor={C.textMuted} />
      <TextInput style={[ui.input, ui.inputMultiline]} multiline value={profile.description} onChangeText={(v) => setProfile((p) => ({ ...p, description: v }))} placeholder="وصف البوت" placeholderTextColor={C.textMuted} />
      <Pressable onPress={() => run('setBotProfile', profile, 'تم تحديث ملف البوت')} disabled={busy} style={ui.btnGhost}><Text style={ui.btnGhostText}>حفظ ملف البوت</Text></Pressable>
    </View>
  );
}
