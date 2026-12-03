import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, TextInput, View } from 'react-native';
import Constants from 'expo-constants';
import { isNewPassword } from '@bangla-mock-prep/domain';
import { deleteAccount, getProfile, saveProfile } from '../lib/learner';
import { clearOwnerCache } from '../lib/store';
import { auth, authEmailFlowsEnabled, useSession } from '../lib/session';
import { Button, color, Copy, fonts, message, Screen, Status, useFocusData } from '../lib/ui';

function ProfileEditor() {
  const { data, error, pending, refresh } = useFocusData(getProfile);
  const [name, setName] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);

  async function save() {
    if (name === null || busy) return;
    setBusy(true);
    setStatus('');
    try {
      const profile = await saveProfile(name);
      setName(profile.displayName);
      setStatus('নাম সংরক্ষিত হয়েছে।');
    } catch (error) {
      setStatus(message(error));
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <Status busy={pending} text={error} retry={error ? refresh : undefined} />;
  return (
    <View style={form.field}>
      <Copy tone="label">আপনার নাম</Copy>
      <TextInput accessibilityLabel="আপনার নাম" value={name ?? data.displayName} onChangeText={setName}
        autoComplete="name" maxLength={80} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[form.input, focused && form.focus]} />
      {name !== null && <Button title="নাম সংরক্ষণ করুন" onPress={() => void save()} disabled={busy} />}
      <Status text={status} busy={busy} />
    </View>
  );
}

export default function Account() {
  const router = useRouter();
  const { session, loading } = useSession();
  const { mode, recovered } = useLocalSearchParams<{ mode?: string; recovered?: string }>();
  const [deleting, setDeleting] = useState(false);
  const [signingUp, setSigningUp] = useState(mode === 'signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(recovered ? 'পাসওয়ার্ড বদলেছে। নতুন পাসওয়ার্ড দিয়ে প্রবেশ করুন।' : '');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState('');

  async function submit() {
    if (!auth || busy) return;
    if (!email.trim() || !password || (signingUp && !isNewPassword(password))) {
      setStatus('ইমেইল ও পাসওয়ার্ড লিখুন। নতুন পাসওয়ার্ডে অন্তত ৮টি অক্ষর দিন।');
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      const credentials = { email: email.trim(), password };
      const site = process.env.EXPO_PUBLIC_SITE_URL;
      const { data, error } = signingUp ? await auth.auth.signUp({
        ...credentials,
        options: authEmailFlowsEnabled && site ? { emailRedirectTo: `${site.replace(/\/$/, '')}/auth/confirmed` } : undefined,
      }) : await auth.auth.signInWithPassword(credentials);
      if (error) {
        setStatus(authEmailFlowsEnabled && error.code === 'email_not_confirmed'
          ? 'ইমেইলের লিংকে চাপ দিয়ে অ্যাকাউন্ট নিশ্চিত করুন।'
          : 'ইমেইল ও পাসওয়ার্ড যাচাই করে আবার চেষ্টা করুন।');
      } else if (data.session) {
        if (mode === 'reauth' && router.canGoBack()) router.back();
        else router.dismissTo('/');
      } else {
        setSigningUp(false);
        setPassword('');
        setStatus(authEmailFlowsEnabled
          ? 'ইমেইলে পাঠানো লিংক দিয়ে অ্যাকাউন্ট নিশ্চিত করুন। তারপর এখানে প্রবেশ করুন।'
          : 'অ্যাকাউন্টে প্রবেশের চেষ্টা করুন। সমস্যা হলে সহায়তা নিন।');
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

  async function eraseAccount() {
    if (!auth || !session?.user.email || busy || !password) return;
    setBusy(true);
    setStatus('');
    try {
      await deleteAccount(session.user.email, password);
    } catch (error) {
      setStatus(message(error));
      setBusy(false);
      return;
    }
    const [cache] = await Promise.allSettled([
      clearOwnerCache(session.user.id),
      auth.auth.signOut({ scope: 'local' }),
    ]);
    setStatus(cache.status === 'fulfilled' ? 'অ্যাকাউন্ট মুছে ফেলা হয়েছে।' :
      'অ্যাকাউন্ট মুছে ফেলা হয়েছে। এই ফোনের কপি সরাতে অ্যাপের স্টোরেজ মুছুন।');
    setPassword('');
    setDeleting(false);
    setBusy(false);
  }

  const version = Constants.expoConfig?.version ?? '0.1.0';
  const site = process.env.EXPO_PUBLIC_SITE_URL;

  if (!auth) return <Screen><Copy tone="title">নমুনা মোড</Copy><Copy>এই মোডে অ্যাকাউন্টের প্রয়োজন নেই।</Copy></Screen>;
  if (loading) return <Screen><Status busy /></Screen>;
  if (session && mode !== 'reauth') return (
    <Screen>
      <Copy tone="title">আমার অ্যাকাউন্ট</Copy>
      <Copy>{session.user.email}</Copy>
      <ProfileEditor key={session.user.id} />
      <Button title="সাইন আউট" onPress={() => void signOut()} secondary disabled={busy} />
      {site && <Button title="সহায়তা ও গোপনীয়তা" onPress={() => void Linking.openURL(`${site.replace(/\/$/, '')}/support`).catch(() => setStatus('সহায়তা পৃষ্ঠা খোলা যায়নি।'))} secondary />}
      {deleting ? <View style={form.field}>
        <Copy tone="heading">অ্যাকাউন্ট স্থায়ীভাবে মুছবেন?</Copy>
        <Copy>প্রোফাইল, পরীক্ষার উত্তর ও অগ্রগতি মুছে যাবে। নিশ্চিত করতে পাসওয়ার্ড লিখুন।</Copy>
        <TextInput testID="delete-account-password" accessibilityLabel="বর্তমান পাসওয়ার্ড" value={password}
          secureTextEntry autoComplete="current-password" onChangeText={setPassword} style={form.input} editable={!busy} />
        <Button title="স্থায়ীভাবে মুছে ফেলুন" onPress={() => void eraseAccount()} disabled={busy || !password} />
        <Button title="ফিরে যান" secondary onPress={() => { setDeleting(false); setPassword(''); }} disabled={busy} />
      </View> : <Button title="অ্যাকাউন্ট মুছে ফেলুন" secondary onPress={() => { setPassword(''); setDeleting(true); }} disabled={busy} />}
      <Copy tone="muted">সংস্করণ {version}</Copy>
      <Status text={status} busy={busy} />
    </Screen>
  );
  return (
    <Screen>
      <Copy tone="title">{signingUp ? 'অ্যাকাউন্ট তৈরি করুন' : 'অ্যাকাউন্টে প্রবেশ করুন'}</Copy>
      <View style={form.field}>
        <Copy tone="label">ইমেইল</Copy>
        <TextInput testID="account-email" accessibilityLabel="ইমেইল" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onFocus={() => setFocus('email')} onBlur={() => setFocus('')} style={[form.input, focus === 'email' && form.focus]} />
      </View>
      <View style={form.field}>
        <Copy tone="label">পাসওয়ার্ড</Copy>
        <TextInput testID="account-password" accessibilityLabel="পাসওয়ার্ড" value={password} onChangeText={setPassword} autoComplete={signingUp ? 'new-password' : 'current-password'} secureTextEntry onFocus={() => setFocus('password')} onBlur={() => setFocus('')} style={[form.input, focus === 'password' && form.focus]} />
      </View>
      <Button title={signingUp ? 'অ্যাকাউন্ট তৈরি করুন' : 'প্রবেশ করুন'} onPress={() => void submit()} disabled={busy} />
      <Button title={signingUp ? 'আগের অ্যাকাউন্টে প্রবেশ করুন' : 'নতুন অ্যাকাউন্ট তৈরি করুন'} onPress={() => { setSigningUp(!signingUp); setStatus(''); }} secondary disabled={busy} />
      {authEmailFlowsEnabled && !signingUp && <Button title="পাসওয়ার্ড ভুলে গেছেন?" onPress={() => router.push('/reset-password')} secondary disabled={busy} />}
      {!authEmailFlowsEnabled && signingUp && <Copy tone="muted">পাসওয়ার্ড নিরাপদে রাখুন। এই সংস্করণে পাসওয়ার্ড পুনরুদ্ধার বন্ধ।</Copy>}
      <Copy tone="muted">সংস্করণ {version}</Copy>
      <Status text={status} busy={busy} />
    </Screen>
  );
}

const form = StyleSheet.create({
  field: { gap: 4 },
  input: { minHeight: 50, borderWidth: 2, borderColor: color.line, borderRadius: 9, backgroundColor: color.surface, color: color.ink, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 12 },
  focus: { borderColor: color.accent },
});
