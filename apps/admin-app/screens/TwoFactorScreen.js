import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  markTwoFactorVerified,
  startTwoFactorSetup,
  verifyTwoFactor,
} from '../lib/twoFactor';
import { adminLogout, checkIsAdmin } from '../lib/adminGuard';
import { ui, C } from '../lib/ui';

function extractSetup(setup) {
  let payload = setup;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = {};
    }
  }
  if (Array.isArray(payload)) {
    payload = (payload && payload.length ? payload[0] : {}) || {};
  }
  if (!payload || typeof payload !== 'object') payload = {};
  const secret = payload.secret ?? payload.key ?? payload.two_factor_secret ?? payload.totp_secret ?? '';
  const otpauth = payload.otpauth_url ?? payload.otpauth ?? payload.otpauthUrl ?? payload.url ?? '';
  return { secret: String(secret || ''), otpauth: String(otpauth || '') };
}

export default function TwoFactorScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(null);
  const [secret, setSecret] = useState('');
  const [otpauth, setOtpauth] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lockedUntil, setLockedUntil] = useState(null);
  const [rpcMissing, setRpcMissing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const guard = await checkIsAdmin();
        if (!active) return;
        if (guard.ok) {
          navigation.reset({ index: 0, routes: [{ name: 'AdminMaster' }] });
          return;
        }
        if (guard.reason === 'NO_SESSION' || guard.reason === 'NOT_ADMIN') {
          await adminLogout();
          navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          return;
        }
        const status = await getTwoFactorStatus();
        if (!active) return;
        if (status.authorized === false) {
          await adminLogout();
          navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          return;
        }
        setEnabled(status.enabled === true);
        setLockedUntil(status.locked_until || null);
        setLoading(false);
      } catch (cause) {
        if (!active) return;
        const msg = String(cause?.message || 'تعذّر تحميل حالة التحقق بخطوتين.');
        const missing = msg.includes('admin_2fa_status') || msg.includes('does not exist') || String(cause?.code||'') === '42883' || String(cause?.code||'') === 'PGRST202';
        if (missing) {
          setNotice('التحقق بخطوتين غير مُفعّل على قاعدة البيانات حالياً (RPC غير مثبت). يمكنك الدخول مؤقتاً.');
          setEnabled(null);
          setLoading(false);
          setRpcMissing(true);
        } else {
          setError(msg);
          setLoading(false);
        }
      }
    })();
    return () => { active = false; };
  }, [navigation]);

  async function submit() {
    setError('');
    setNotice('');
    if (!/^[0-9]{6}$/.test(code.trim())) {
      setError('أدخل رمزاً من ٦ أرقام.');
      return;
    }
    setBusy(true);
    try {
      const guard = await checkIsAdmin();
      if (!guard?.user?.id) {
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
        return;
      }
      const result = enabled ? await verifyTwoFactor(code) : await enableTwoFactor(code);

      if (enabled ? result.ok === true : result.enabled === true) {
        await markTwoFactorVerified(guard.user.id);
        setCode('');
        navigation.reset({ index: 0, routes: [{ name: 'AdminMaster' }] });
        return;
      }
      if (result.reason === 'LOCKED') {
        setLockedUntil(result.locked_until || null);
        setError('تم قفل المحاولات ١٥ دقيقة بعد ٥ أخطاء.');
      } else if (result.reason === 'NOT_ENABLED') {
        setEnabled(false);
        setError('التحقق بخطوتين غير مُفعّل. أعد الإعداد.');
      } else {
        setError('الرمز غير صحيح. تحقق من وقت الجهاز ثم أعد المحاولة.');
      }
    } catch (cause) {
      setError(String(cause?.message || 'تعذّر التحقق من الرمز.'));
    } finally {
      setBusy(false);
    }
  }

  async function resetSetup() {
    setError('');
    setNotice('');
    try {
      const setup = await startTwoFactorSetup();
      const extracted = extractSetup(setup);
      setSecret(extracted.secret);
      setOtpauth(extracted.otpauth);
      setNotice('تم إنشاء مفتاح جديد. أضفه إلى تطبيق المصادقة.');
    } catch (cause) {
      setError(String(cause?.message || 'تعذّر إنشاء مفتاح جديد.'));
    }
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await Clipboard.setStringAsync(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  }

  async function turnOff() {
    if (!/^[0-9]{6}$/.test(code.trim())) {
      setError('أدخل رمزاً من ٦ أرقام لإيقاف التحقق.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const result = await disableTwoFactor(code);
      if (result.enabled === false) {
        setEnabled(false);
        setCode('');
        setSecret('');
        setOtpauth('');
        setNotice('تم إيقاف التحقق بخطوتين. يجب إعادة التفعيل قبل الدخول التالي.');
        const setup = await startTwoFactorSetup();
        const extracted = extractSetup(setup);
        setSecret(extracted.secret);
        setOtpauth(extracted.otpauth);
      } else {
        setError('الرمز غير صحيح. لم يتم الإيقاف.');
      }
    } catch (cause) {
      setError(String(cause?.message || 'تعذّر إيقاف التحقق.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={ui.header}>
          <Text style={[ui.headerTitle, { fontSize: 22 }]}>التحقق بخطوتين</Text>
          <Text style={ui.headerSub}>خطوة إلزامية لحسابات الإدارة</Text>
        </View>

        <View style={ui.card}>
          {loading ? <ActivityIndicator color={C.gold400} /> : null}

          {!loading && enabled === false ? (
            <View>
              <Text style={[ui.h2, { fontSize: 16, marginBottom: 8 }]}>١. أضف المفتاح إلى تطبيق المصادقة</Text>
              <Text style={[ui.muted, { marginBottom: 8 }]}>Google Authenticator أو Microsoft Authenticator أو أي تطبيق TOTP.</Text>
              {secret ? (
                <View>
                  <View style={{ backgroundColor: C.ink950, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, padding: 12, marginBottom: 8 }}>
                    <Text selectable style={{ color: C.gold300, fontSize: 15, textAlign: 'center', letterSpacing: 2 }}>{secret}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 10 }}>
                    <Pressable onPress={copySecret} style={{ padding: 8 }}>
                      <Text style={[ui.muted, { textAlign: 'center' }]}>{copied ? 'تم النسخ' : 'نسخ'}</Text>
                    </Pressable>
                    {!!otpauth && <Text selectable numberOfLines={2} style={[ui.muted, { fontSize: 10, marginBottom: 10 }]}>{otpauth}</Text>}
                  </View>
                </View>
              ) : (
                <Pressable onPress={resetSetup} disabled={busy} style={{ marginBottom: 10, padding: 10, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12 }}>
                  <Text style={[ui.muted, { textAlign: 'center' }]}>إنشاء مفتاح جديد</Text>
                </Pressable>
              )}
              <Text style={[ui.h2, { fontSize: 16, marginBottom: 8 }]}>٢. أدخل الرمز الظاهر للتأكيد</Text>
            </View>
          ) : null}

          {!loading && enabled === true ? (
            <Text style={[ui.h2, { fontSize: 16, marginBottom: 10 }]}>أدخل رمز تطبيق المصادقة</Text>
          ) : null}

          {!loading ? (
            <TextInput
              value={code}
              onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
              keyboardType="number-pad"
              placeholder="000000"
              placeholderTextColor={C.textMuted}
              textAlign="center"
              maxLength={6}
              editable={!busy}
              onSubmitEditing={submit}
              style={[ui.input, { color: C.text, fontSize: 20, letterSpacing: 6 }]}
            />
          ) : null}

          {!!lockedUntil ? (
            <Text style={[ui.error, { marginBottom: 8 }]}>محاولات مقفلة حتى {new Date(lockedUntil).toLocaleString('ar')}</Text>
          ) : null}
          {!!error && <Text accessibilityRole="alert" style={[ui.error, { marginBottom: 10 }]}>{error}</Text>}
          {!!notice && <Text style={[ui.ok, { marginBottom: 10 }]}>{notice}</Text>}

          {!loading ? (
            <Pressable onPress={submit} disabled={busy} accessibilityRole="button" style={[ui.btnGold, { opacity: busy ? 0.7 : 1 }]}>
              {busy ? <ActivityIndicator color={C.onGold} /> : <Text style={ui.btnGoldText}>{enabled ? 'تحقق ودخول' : 'تفعيل وحفظ'}</Text>}
            </Pressable>
          ) : null}

          {!loading && enabled === false && !!secret ? (
            <Pressable onPress={resetSetup} disabled={busy} style={{ marginTop: 10, padding: 10 }}>
              <Text style={[ui.muted, { textAlign: 'center' }]}>إنشاء مفتاح جديد</Text>
            </Pressable>
          ) : null}

          {!loading && enabled === true ? (
            <Pressable onPress={turnOff} disabled={busy} style={{ marginTop: 10, padding: 10 }}>
              <Text style={[ui.muted, { textAlign: 'center' }]}>إيقاف التحقق بخطوتين</Text>
            </Pressable>
          ) : null}

          {!loading && rpcMissing ? (
            <Pressable onPress={() => navigation.reset({ index: 0, routes: [{ name: 'AdminMaster' }] })} accessibilityRole="button" style={[ui.btnGold, { marginTop: 8 }]}>
              <Text style={ui.btnGoldText}>متابعة إلى لوحة الإدارة</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={async () => { await adminLogout(); navigation.reset({ index: 0, routes: [{ name: 'Login' }] }); }}
            style={{ marginTop: 4, padding: 10 }}
          >
            <Text style={[ui.muted, { textAlign: 'center' }]}>تسجيل الخروج</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}