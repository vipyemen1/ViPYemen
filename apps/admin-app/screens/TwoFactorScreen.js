import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import {
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  markTwoFactorVerified,
  startTwoFactorSetup,
  verifyTwoFactor,
} from '../lib/twoFactor';
import { adminLogout, checkIsAdmin } from '../lib/adminGuard';

const COLORS = { navy: '#0B1B2B', gold: '#D4AF37', light: '#F6F7FB', white: '#FFFFFF', muted: '#607080', border: '#E7EAF0', error: '#B42318', ok: '#0B7A3B' };

/**
 * Two states:
 *  - enabled = false -> show the secret and confirm the first code (setup).
 *  - enabled = true  -> ask for the current code (verify).
 * A lock after 5 wrong codes is enforced by the database; the message shows the time.
 */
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
        if (status.enabled !== true) {
          const setup = await startTwoFactorSetup();
          if (!active) return;
          setSecret(setup.secret || '');
          setOtpauth(setup.otpauth_url || '');
        }
      } catch (cause) {
        if (!active) return;
        setError(String(cause?.message || 'تعذّر تحميل حالة التحقق بخطوتين.'));
        setLoading(false);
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
      setSecret(setup.secret || '');
      setOtpauth(setup.otpauth_url || '');
      setNotice('تم إنشاء مفتاح جديد. أضفه إلى تطبيق المصادقة.');
    } catch (cause) {
      setError(String(cause?.message || 'تعذّر إنشاء مفتاح جديد.'));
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
        setNotice('تم إيقاف التحقق بخطوتين. يجب إعادة التفعيل قبل الدخول التالي.');
        const setup = await startTwoFactorSetup();
        setSecret(setup.secret || '');
        setOtpauth(setup.otpauth_url || '');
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
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: COLORS.light }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: COLORS.navy, borderRadius: 18, padding: 22, marginBottom: 18 }}>
          <Text style={{ color: '#F5D76E', fontSize: 22, fontWeight: 'bold', textAlign: 'right' }}>التحقق بخطوتين</Text>
          <Text style={{ color: '#D7E2F0', marginTop: 7, fontSize: 13, textAlign: 'right' }}>خطوة إلزامية لحسابات الإدارة</Text>
        </View>

        <View style={{ backgroundColor: COLORS.white, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 18 }}>
          {loading ? <ActivityIndicator color={COLORS.gold} /> : null}

          {!loading && enabled === false ? (
            <View>
              <Text style={{ color: COLORS.navy, fontWeight: '700', fontSize: 16, textAlign: 'right', marginBottom: 8 }}>١. أضف المفتاح إلى تطبيق المصادقة</Text>
              <Text style={{ color: COLORS.muted, textAlign: 'right', fontSize: 12, marginBottom: 8 }}>Google Authenticator أو Microsoft Authenticator أو أي تطبيق TOTP.</Text>
              <View style={{ backgroundColor: '#F1F4F9', borderRadius: 10, padding: 12, marginBottom: 8 }}>
                <Text selectable style={{ color: COLORS.navy, fontSize: 15, textAlign: 'center', letterSpacing: 2 }}>{secret || '…'}</Text>
              </View>
              {!!otpauth && <Text selectable numberOfLines={2} style={{ color: COLORS.muted, fontSize: 10, textAlign: 'right', marginBottom: 10 }}>{otpauth}</Text>}
              <Text style={{ color: COLORS.navy, fontWeight: '700', fontSize: 16, textAlign: 'right', marginBottom: 8 }}>٢. أدخل الرمز الظاهر للتأكيد</Text>
            </View>
          ) : null}

          {!loading && enabled === true ? (
            <Text style={{ color: COLORS.navy, fontWeight: '700', fontSize: 16, textAlign: 'right', marginBottom: 10 }}>أدخل رمز تطبيق المصادقة</Text>
          ) : null}

          {!loading ? (
            <TextInput
              value={code}
              onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
              keyboardType="number-pad"
              placeholder="000000"
              placeholderTextColor={COLORS.muted}
              textAlign="center"
              maxLength={6}
              editable={!busy}
              onSubmitEditing={submit}
              style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 13, marginBottom: 10, color: COLORS.navy, fontSize: 20, letterSpacing: 6 }}
            />
          ) : null}

          {!!lockedUntil ? (
            <Text style={{ color: COLORS.error, textAlign: 'right', marginBottom: 8 }}>محاولات مقفلة حتى {new Date(lockedUntil).toLocaleString('ar')}</Text>
          ) : null}
          {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.error, textAlign: 'right', marginBottom: 10 }}>{error}</Text>}
          {!!notice && <Text style={{ color: COLORS.ok, textAlign: 'right', marginBottom: 10 }}>{notice}</Text>}

          {!loading ? (
            <Pressable onPress={submit} disabled={busy} accessibilityRole="button" style={{ backgroundColor: COLORS.gold, opacity: busy ? 0.7 : 1, padding: 14, borderRadius: 10, alignItems: 'center' }}>
              {busy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={{ color: COLORS.navy, fontWeight: 'bold' }}>{enabled ? 'تحقق ودخول' : 'تفعيل وحفظ'}</Text>}
            </Pressable>
          ) : null}

          {!loading && enabled === false ? (
            <Pressable onPress={resetSetup} disabled={busy} style={{ marginTop: 10, padding: 10 }}>
              <Text style={{ color: COLORS.muted, textAlign: 'center' }}>إنشاء مفتاح جديد</Text>
            </Pressable>
          ) : null}

          {!loading && enabled === true ? (
            <Pressable onPress={turnOff} disabled={busy} style={{ marginTop: 10, padding: 10 }}>
              <Text style={{ color: COLORS.muted, textAlign: 'center' }}>إيقاف التحقق بخطوتين</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={async () => { await adminLogout(); navigation.reset({ index: 0, routes: [{ name: 'Login' }] }); }}
            style={{ marginTop: 4, padding: 10 }}
          >
            <Text style={{ color: COLORS.muted, textAlign: 'center' }}>تسجيل الخروج</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
