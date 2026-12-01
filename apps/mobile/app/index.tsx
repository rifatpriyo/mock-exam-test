import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { getCatalog } from '../lib/learner';
import { useSession } from '../lib/session';
import { Button, color, Copy, Row, Screen, Status, useFocusData } from '../lib/ui';

export default function Home() {
  const router = useRouter();
  const { owner, demo, loading } = useSession();
  const load = useCallback(() => getCatalog(owner!), [owner]);
  const { data, error, refresh } = useFocusData(owner ? load : null);

  return (
    <Screen home>
      <View style={home.masthead}>
        <View style={home.brandMark}><Copy style={home.brandLetter}>ম</Copy></View>
        <Copy tone="heading" style={home.brand}>Bangla Mock Prep</Copy>
      </View>
      <View style={home.hero}>
        <Copy tone="label">চাকরির পরীক্ষার প্রস্তুতি</Copy>
        <Copy tone="title">{'আজ কী অনুশীলন\nকরবেন?'}</Copy>
        <Copy tone="muted">বিষয় ধরে পড়ুন, মক দিন, আর ভুলগুলো বুঝে নিন।</Copy>
        {data?.activeAttemptId && (
          <Button title="চলমান পরীক্ষায় ফিরুন" onPress={() => router.push({ pathname: '/attempt/[id]', params: { id: data.activeAttemptId! } })} />
        )}
        {!owner && !loading && <Button title="অ্যাকাউন্ট তৈরি করুন" onPress={() => router.push({ pathname: '/account', params: { mode: 'signup' } })} />}
      </View>
      {loading && <Status busy />}
      {error && owner && <Status text={error} retry={refresh} />}
      {owner && (
        <View style={home.menu}>
          <Row title="বিষয়ভিত্তিক অনুশীলন" detail="বাংলা, গণিত ও ইংরেজি" mark="অ" onPress={() => router.push('/practice')} />
          <Row title="মক পরীক্ষা" detail="সময় বেঁধে পরীক্ষা দিন" mark="ম" onPress={() => router.push('/mocks')} />
          <Row title="আমার অগ্রগতি" detail="ফলাফল ও ভুল উত্তর দেখুন" mark="ফ" onPress={() => router.push('/progress')} />
        </View>
      )}
      {demo ? <Copy tone="muted">নমুনা মোড · ফলাফল এই ফোনে থাকে।</Copy> : !loading && (
        <Button title={owner ? 'অ্যাকাউন্ট' : 'আগের অ্যাকাউন্টে প্রবেশ করুন'} onPress={() => router.push('/account')} secondary />
      )}
    </Screen>
  );
}

const home = StyleSheet.create({
  masthead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  brandMark: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center', backgroundColor: color.accent, borderRadius: 7 },
  brandLetter: { color: color.white, fontSize: 20 },
  brand: { fontSize: 17 },
  hero: { backgroundColor: color.surface, borderWidth: 1, borderTopWidth: 4, borderTopColor: color.accent, borderColor: color.line, padding: 18, borderRadius: 13, gap: 11 },
  menu: { gap: 9 },
});
