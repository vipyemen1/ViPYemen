import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { adminLogin, checkIsAdmin } from '../lib/adminGuard';

const COLORS = { navy: '#0B1B2B', gold: '#D4AF37', light: '#F6F7FB', white: '#FFFFFF', muted: '#607080', border: '#E7EAF0', error: '#B42318' };

export default function AdminLogin({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let active = true;
    checkIsAdmin().then(
      (result) => {
        if (!active) return;
        if (result.ok) navigation.reset({ index: 0, routes: [{ name: 'AdminMaster' }] });
        else if (result.reason === 'NEED_2FA' || result.reason === 'NEED_2FA_SETUP') {
          navigation.reset({ index: 0, routes: [{ name: 'TwoFactor' }] });
        }
        setBusy(false);
      },
      () => {
        if (active) {
          setError('تعذّر التحقق من صلاحية الحساب. تحقق من الاتصال ثم أعد المحاولة.');
          setBusy(false);
        }
      },
    );
    return () => { active = false; };
  }, [navigation]);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      await adminLogin(email, password);
      setPassword('');
      const guard = await checkIsAdmin();
      if (guard.ok) navigation.reset({ index: 0, routes: [{ name: 'AdminMaster' }] });
      else navigation.reset({ index: 0, routes: [{ name: 'TwoFactor' }] });
    } catch (cause) {
      setError(String(cause?.message || 'تعذّر تسجيل الدخول.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: COLORS.light }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: COLORS.navy, borderRadius: 18, padding: 22, marginBottom: 18 }}>
          <Text style={{ color: '#F5D76E', fontSize: 24, fontWeight: 'bold', textAlign: 'right' }}>ViP Yemen Admin</Text>
          <Text style={{ color: '#D7E2F0', marginTop: 7, fontSize: 13, textAlign: 'right' }}>تسجيل دخول موثّق عبر Supabase Auth</Text>
        </View>
        <View style={{ backgroundColor: COLORS.white, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 18 }}>
          <Text style={{ color: COLORS.navy, fontWeight: '700', fontSize: 16, textAlign: 'right', marginBottom: 14 }}>دخول الإدارة</Text>
          <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="البريد الإلكتروني" placeholderTextColor={COLORS.muted} textAlign="right" editable={!busy} style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 13, marginBottom: 10, color: COLORS.navy }} />
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="كلمة المرور" placeholderTextColor={COLORS.muted} textAlign="right" editable={!busy} onSubmitEditing={submit} style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 13, marginBottom: 12, color: COLORS.navy }} />
          {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.error, textAlign: 'right', marginBottom: 12 }}>{error}</Text>}
          <Pressable onPress={submit} disabled={busy || !email.trim() || !password} accessibilityRole="button" style={{ backgroundColor: COLORS.gold, opacity: busy ? 0.7 : 1, padding: 14, borderRadius: 10, alignItems: 'center' }}>
            {busy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={{ color: COLORS.navy, fontWeight: 'bold' }}>تسجيل الدخول</Text>}
          </Pressable>
          <Text style={{ color: COLORS.muted, textAlign: 'right', fontSize: 11, marginTop: 12 }}>يُسمح فقط بحسابات الإدارة المعتمدة ذات role=admin.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
