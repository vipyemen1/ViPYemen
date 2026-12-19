import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { adminLogin, checkIsAdmin } from '../lib/adminGuard';
import { PRIVACY_URL } from '../lib/links';
import { ui, C } from '../lib/ui';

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
      if (guard.ok) {
        navigation.reset({ index: 0, routes: [{ name: 'AdminMaster' }] });
      } else if (guard.reason === 'NEED_2FA' || guard.reason === 'NEED_2FA_SETUP') {
        navigation.reset({ index: 0, routes: [{ name: 'TwoFactor' }] });
      } else {
        setError(guard.error || (guard.reason === 'NOT_ADMIN' ? 'هذا الحساب ليس حساب إدارة نشط.' : 'تعذّر التحقق من صلاحية الإدارة.'));
      }
    } catch (cause) {
      setError(String(cause?.message || 'تعذّر تسجيل الدخول.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={ui.header}>
          <Text style={ui.headerTitle}>ViP Yemen Admin</Text>
          <Text style={ui.headerSub}>تسجيل دخول موثّق عبر Supabase Auth</Text>
        </View>
        <View style={ui.card}>
          <Text style={[ui.h2, { marginBottom: 14 }]}>دخول الإدارة</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder="البريد الإلكتروني"
            placeholderTextColor={C.textMuted}
            textAlign="right"
            editable={!busy}
            style={ui.input}
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="كلمة المرور"
            placeholderTextColor={C.textMuted}
            textAlign="right"
            editable={!busy}
            onSubmitEditing={submit}
            style={ui.input}
          />
          {!!error && <Text accessibilityRole="alert" style={[ui.error, { marginBottom: 12 }]}>{error}</Text>}
          <Pressable onPress={submit} disabled={busy || !email.trim() || !password} accessibilityRole="button" style={[ui.btnGold, { opacity: busy ? 0.7 : 1 }]}>
            {busy ? <ActivityIndicator color={C.onGold} /> : <Text style={ui.btnGoldText}>تسجيل الدخول</Text>}
          </Pressable>
          <Text style={[ui.muted, { marginTop: 12 }]}>يُسمح فقط بحسابات الإدارة المعتمدة ذات role=admin. التحقق بخطوتين (TOTP) إلزامي.</Text>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link" style={{ marginTop: 12, padding: 10 }}>
            <Text style={[ui.gold, { textAlign: 'center' }]}>سياسة الخصوصية</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
