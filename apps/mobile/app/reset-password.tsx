import { isNewPassword, isRecoveryCode } from '@bangla-mock-prep/domain';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { authEmailFlowsEnabled, recoveryClient, useSession } from '../lib/session';
import { Button, color, Copy, fonts, Screen, Status } from '../lib/ui';

export default function ResetPassword() {
  const router = useRouter();
  const { session, demo, loading } = useSession();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState('');

  async function send() {
    const client = recoveryClient();
    if (!client || busy) return;
    const address = email.trim();
    if (!address || address.length > 254) {
      setStatus('আপনার ইমেইল ঠিকানা লিখুন।');
      return;
    }
    setBusy(true);
    try {
      const { error } = await client.auth.resetPasswordForEmail(address);
      if (error && !error.status) {
        setStatus('ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
        return;
      }
      setSentTo(address);
      setCode('');
      setStatus('এই ইমেইলে অ্যাকাউন্ট থাকলে একবার ব্যবহারের কোড পাঠানো হয়েছে।');
    } catch {
      setStatus('ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    const client = recoveryClient();
    if (!client || busy) return;
    if (sentTo !== email.trim() || !isRecoveryCode(code.trim()) || !isNewPassword(password)) {
      setStatus('ইমেইলের কোড লিখুন। নতুন পাসওয়ার্ডে অন্তত ৮টি অক্ষর দিন।');
      return;
    }
    setBusy(true);
    try {
      const verified = await client.auth.verifyOtp({ email: sentTo, token: code.trim(), type: 'recovery' });
      if (verified.error || !verified.data.session) {
        setStatus('কোড যাচাই করুন। মেয়াদ শেষ হলে নতুন কোড নিন।');
        return;
      }
      const { error } = await client.auth.updateUser({ password });
      await client.auth.signOut({ scope: error ? 'local' : 'global' });
      if (error) setStatus('পাসওয়ার্ড বদলানো যায়নি। নতুন কোড নিয়ে আবার চেষ্টা করুন।');
      else router.replace({ pathname: '/account', params: { recovered: '1' } });
    } catch {
      setStatus('ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
    } finally {
      setBusy(false);
    }
  }

  if (!authEmailFlowsEnabled) return <Redirect href="/account" />;
  if (loading) return <Screen><Status busy /></Screen>;
  if (session || demo) return <Redirect href="/account" />;
  return (
    <Screen>
      <Copy tone="title">পাসওয়ার্ড বদলান</Copy>
      <View style={form.field}>
        <Copy tone="label">ইমেইল</Copy>
        <TextInput testID="recovery-email" accessibilityLabel="ইমেইল" value={email} onChangeText={setEmail} keyboardType="email-address"
          autoCapitalize="none" autoComplete="email" maxLength={254} editable={!busy}
          onFocus={() => setFocus('email')} onBlur={() => setFocus('')} style={[form.input, focus === 'email' && form.focus]} />
      </View>
      <Button title={sentTo ? 'নতুন কোড পাঠান' : 'কোড পাঠান'} onPress={() => void send()} secondary={!!sentTo} disabled={busy} />
      {sentTo && sentTo === email.trim() && (
        <>
          <View style={form.field}>
            <Copy tone="label">ইমেইলের কোড</Copy>
            <TextInput testID="recovery-code" accessibilityLabel="ইমেইলের কোড" value={code} onChangeText={setCode} keyboardType="number-pad"
              autoComplete="one-time-code" maxLength={10} editable={!busy} onFocus={() => setFocus('code')}
              onBlur={() => setFocus('')} style={[form.input, focus === 'code' && form.focus]} />
          </View>
          <View style={form.field}>
            <Copy tone="label">নতুন পাসওয়ার্ড</Copy>
            <TextInput testID="recovery-password" accessibilityLabel="নতুন পাসওয়ার্ড" value={password} onChangeText={setPassword} autoComplete="new-password"
              secureTextEntry editable={!busy} onFocus={() => setFocus('password')} onBlur={() => setFocus('')}
              style={[form.input, focus === 'password' && form.focus]} />
          </View>
          <Button title="পাসওয়ার্ড সংরক্ষণ করুন" onPress={() => void reset()} disabled={busy} />
        </>
      )}
      <Status text={status} busy={busy} />
    </Screen>
  );
}

const form = StyleSheet.create({
  field: { gap: 4 },
  input: { minHeight: 50, borderWidth: 2, borderColor: color.line, borderRadius: 9, backgroundColor: color.surface, color: color.ink, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 12 },
  focus: { borderColor: color.accent },
});
