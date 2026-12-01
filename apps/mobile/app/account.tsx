import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { auth, useSession } from '../lib/session';
import { Button, color, Copy, fonts, Screen, Status } from '../lib/ui';

export default function Account() {
  const router = useRouter();
  const { session } = useSession();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [signingUp, setSigningUp] = useState(mode === 'signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState('');

  async function submit() {
    if (!auth || busy) return;
    if (!email.trim() || !password || (signingUp && password.length < 8)) {
      setStatus('ইমেইল ও পাসওয়ার্ড লিখুন। নতুন পাসওয়ার্ডে অন্তত ৮টি অক্ষর দিন।');
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      const credentials = { email: email.trim(), password };
      const { data, error } = signingUp ? await auth.auth.signUp(credentials) : await auth.auth.signInWithPassword(credentials);
      if (error) {
        setStatus(error.code === 'email_not_confirmed' ? 'ইমেইলের লিংকে চাপ দিয়ে অ্যাকাউন্ট নিশ্চিত করুন।' : 'ইমেইল ও পাসওয়ার্ড যাচাই করে আবার চেষ্টা করুন।');
      } else if (data.session) {
        router.replace('/');
      } else {
        setSigningUp(false);
        setPassword('');
        setStatus('ইমেইলে পাঠানো লিংক দিয়ে অ্যাকাউন্ট নিশ্চিত করুন। তারপর এখানে প্রবেশ করুন।');
      }
    } catch {
      setStatus('ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!auth || busy) return;
    setBusy(true);
    try {
      const { error } = await auth.auth.signOut({ scope: 'local' });
      if (error) setStatus('সাইন আউট করা যায়নি। আবার চেষ্টা করুন।');
      else router.replace('/');
    } catch {
      setStatus('সাইন আউট করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setBusy(false);
    }
  }

  if (!auth) return <Screen><Copy tone="title">নমুনা মোড</Copy><Copy>এই মোডে অ্যাকাউন্টের প্রয়োজন নেই।</Copy></Screen>;
  if (session) return (
    <Screen>
      <Copy tone="title">আমার অ্যাকাউন্ট</Copy>
      <Copy>{session.user.email}</Copy>
      <Button title="সাইন আউট" onPress={() => void signOut()} secondary disabled={busy} />
      <Status text={status} busy={busy} />
    </Screen>
  );
  return (
    <Screen>
      <Copy tone="title">{signingUp ? 'অ্যাকাউন্ট তৈরি করুন' : 'অ্যাকাউন্টে প্রবেশ করুন'}</Copy>
      <View style={form.field}>
        <Copy tone="label">ইমেইল</Copy>
        <TextInput accessibilityLabel="ইমেইল" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onFocus={() => setFocus('email')} onBlur={() => setFocus('')} style={[form.input, focus === 'email' && form.focus]} />
      </View>
      <View style={form.field}>
        <Copy tone="label">পাসওয়ার্ড</Copy>
        <TextInput accessibilityLabel="পাসওয়ার্ড" value={password} onChangeText={setPassword} autoComplete={signingUp ? 'new-password' : 'current-password'} secureTextEntry onFocus={() => setFocus('password')} onBlur={() => setFocus('')} style={[form.input, focus === 'password' && form.focus]} />
      </View>
      <Button title={signingUp ? 'অ্যাকাউন্ট তৈরি করুন' : 'প্রবেশ করুন'} onPress={() => void submit()} disabled={busy} />
      <Button title={signingUp ? 'আগের অ্যাকাউন্টে প্রবেশ করুন' : 'নতুন অ্যাকাউন্ট তৈরি করুন'} onPress={() => { setSigningUp(!signingUp); setStatus(''); }} secondary disabled={busy} />
      <Status text={status} busy={busy} />
    </Screen>
  );
}

const form = StyleSheet.create({
  field: { gap: 4 },
  input: { minHeight: 50, borderWidth: 2, borderColor: color.line, borderRadius: 9, backgroundColor: color.surface, color: color.ink, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 12 },
  focus: { borderColor: color.accent },
});
