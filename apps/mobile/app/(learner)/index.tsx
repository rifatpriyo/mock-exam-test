import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { summarizeProgress, weakestTopic } from '@bangla-mock-prep/domain';
import { getCatalog, getProgress } from '../../lib/learner';
import { useSession } from '../../lib/session';
import { Button, color, Copy, LearnerStatus, Screen, useFocusData } from '../../lib/ui';

export default function Home() {
  const router = useRouter();
  const { owner, demo, loading } = useSession();
  const load = useCallback(async () => {
    const catalog = await getCatalog(owner!);
    if (catalog.activeAttemptId) return { catalog, nextTopic: undefined };
    const progress = await getProgress(owner!).catch(() => []);
    return { catalog, nextTopic: weakestTopic(catalog.topics, summarizeProgress(progress).byTopic) };
  }, [owner]);
  const { data, failure, pending, refresh } = useFocusData(owner ? load : null);
  const active = data?.catalog.activeAttemptId;
  const activeKind = data?.catalog.activeAttemptKind;
  const activeTitle = activeKind === 'mock' ? 'মক চালিয়ে যান' : activeKind === 'practice' ? 'অনুশীলন চালিয়ে যান' : 'চলমান সেশনে ফিরুন';
  const activeHeading = activeKind === 'mock' ? 'অসমাপ্ত মক পরীক্ষা' : activeKind === 'practice' ? 'অসমাপ্ত অনুশীলন' : 'অসমাপ্ত সেশন';
  const nextTopic = data?.nextTopic;

  return (
    <Screen tab>
      <View style={home.masthead}>
        <View style={home.brandMark}><Copy style={home.brandLetter}>ম</Copy></View>
        <Copy tone="heading" style={home.brand}>Bangla Mock Prep</Copy>
      </View>
      <View style={home.hero}>
        <Copy tone="label">চাকরির পরীক্ষার প্রস্তুতি</Copy>
        <Copy tone="title">{active ? activeHeading : nextTopic ? `${nextTopic.name} আরও অনুশীলন করুন` : 'আজ কী অনুশীলন করবেন?'}</Copy>
        {active ? <>
          <Copy tone="muted">যেখান থেকে থেমেছিলেন, সেখান থেকে শুরু করুন।</Copy>
          <Button title={activeTitle} testID="resume-session" onPress={() => router.push({ pathname: '/attempt/[id]', params: { id: active } })} />
        </> : owner && data ? <>
          <Copy tone="muted">{nextTopic ? 'আগের উত্তরগুলোতে এই বিষয়ে আরও অনুশীলনের সুযোগ আছে।' : 'একটি বিষয় বেছে নিয়ে শুরু করুন।'}</Copy>
          <Button title={nextTopic ? `${nextTopic.name} অনুশীলন` : 'বিষয় বেছে নিন'}
            onPress={() => router.navigate({ pathname: '/practice', params: nextTopic ? { topic: nextTopic.id } : {} })} />
        </> : !owner && !loading && <>
          <Copy tone="muted">অনুশীলন ও মকের ফলাফল এক জায়গায় রাখুন।</Copy>
          <Button title="অ্যাকাউন্ট তৈরি করুন" onPress={() => router.push({ pathname: '/account', params: { mode: 'signup' } })} />
        </>}
      </View>
      <LearnerStatus busy={loading || (pending && !data)} failure={failure} retry={failure ? refresh : undefined} />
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
});
