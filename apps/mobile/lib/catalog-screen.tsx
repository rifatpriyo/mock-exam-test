import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { summarizeProgress, topics, type AttemptKind, type AttemptSource, type MockSummary } from '@bangla-mock-prep/domain';
import { beginAttempt, getCatalog, getProgress } from './learner';
import { useSession } from './session';
import { bn, Button, color, Copy, LearnerStatus, Row, Screen, TopicProgress, useFocusData } from './ui';

export function CatalogScreen({ kind }: { kind: AttemptKind }) {
  const router = useRouter();
  const { owner, loading, demo } = useSession();
  const load = useCallback(async () => {
    const catalog = await getCatalog(owner!);
    const progress = kind === 'practice' && !catalog.offline
      ? await getProgress(owner!).then((results) => ({ summary: summarizeProgress(results), failure: null })).catch((failure: unknown) => ({ summary: null, failure }))
      : null;
    return { catalog, progress };
  }, [kind, owner]);
  const { data: loaded, failure, pending, refresh } = useFocusData(owner ? load : null);
  const data = loaded?.catalog;
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  const suggested = kind === 'practice' && topics.find(({ id }) => id === topic && (data?.topics[id] ?? 0) > 0);
  const [starting, setStarting] = useState(false);
  const startLock = useRef(false);
  const [startError, setStartError] = useState<unknown>(null);
  const lastSource = useRef<AttemptSource | null>(null);
  const [selectedMock, setSelectedMock] = useState<MockSummary | null>(null);

  useFocusEffect(useCallback(() => {
    if (!selectedMock) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!startLock.current) { setSelectedMock(null); setStartError(null); }
      return true;
    });
    return () => back.remove();
  }, [selectedMock]));

  function open(id: string) {
    router.push({ pathname: '/attempt/[id]', params: { id } });
  }
  async function start(source: AttemptSource) {
    if (!owner || startLock.current) return;
    startLock.current = true;
    setStarting(true);
    setStartError(null);
    lastSource.current = source;
    try {
      const id = await beginAttempt(owner, source);
      setSelectedMock(null);
      open(id);
    } catch (failure) {
      setStartError(failure);
    } finally {
      startLock.current = false;
      setStarting(false);
    }
  }

  if (selectedMock) return (
    <Screen tab key={selectedMock.id}>
      <Copy tone="title">{selectedMock.title}</Copy>
      <Copy tone="heading">{bn(selectedMock.minutes)} মিনিট · {bn(selectedMock.questionCount)} প্রশ্ন</Copy>
      <Copy>সময় সার্ভার থেকে শুরু হবে। সময় শেষ হওয়ার আগে সার্ভারে পৌঁছানো উত্তরই নম্বরে যোগ হবে।</Copy>
      <Copy>সংযোগ না থাকলেও উত্তর এই ফোনে রাখা যাবে। সময় পেরিয়ে পৌঁছানো উত্তর পর্যালোচনায় দেখা যাবে।</Copy>
      <LearnerStatus busy={starting} failure={startError} />
      <Button title="সময় ধরে মক শুরু করুন" onPress={() => void start({ kind: 'mock', mockId: selectedMock.id })} disabled={demo || starting} />
      <Button title="মকের তালিকায় ফিরুন" onPress={() => { setSelectedMock(null); setStartError(null); }} disabled={starting} secondary />
      {demo && <Copy tone="muted">মক শুরু করতে সার্ভারের সঙ্গে সংযোগ দরকার।</Copy>}
    </Screen>
  );

  return (
    <Screen tab>
      <Copy tone="title">{kind === 'practice' ? 'বিষয় বেছে নিন' : 'মক পরীক্ষা'}</Copy>
      {!owner && !loading && <Button title="অ্যাকাউন্টে প্রবেশ করুন" onPress={() => router.push('/account')} />}
      {data?.activeAttemptId && <Button title="চলমান সেশনে ফিরুন" onPress={() => open(data.activeAttemptId!)} />}
      <LearnerStatus busy={loading || (pending && !data) || starting} failure={startError || failure}
        retry={startError && lastSource.current ? () => void start(lastSource.current!) : failure ? refresh : undefined} />
      {data?.offline && <Copy tone="muted">সংযোগ নেই। ফোনে সংরক্ষিত সেশনটি চালিয়ে যেতে পারবেন।</Copy>}
      {loaded?.progress?.failure ? <View style={catalogStyle.topic}><Copy tone="label">বিষয়ের অগ্রগতি দেখা যাচ্ছে না</Copy>
        <LearnerStatus failure={loaded.progress.failure} retry={refresh} /></View> : null}
      {data && kind === 'practice' && !Object.values(data.topics).some(Boolean) && !data.activeAttemptId &&
        <Copy tone="muted">অনুশীলনের প্রশ্ন এখনো প্রকাশিত হয়নি।</Copy>}
      {data && !data.offline && kind === 'practice' && topics.map(({ id, name }) => {
        const counts = loaded?.progress?.summary?.byTopic[id];
        return <View key={id} style={catalogStyle.topic}>
          {loaded?.progress?.summary ? <TopicProgress name={name} correct={counts?.correct ?? 0} answered={counts?.answered ?? 0} /> : <Copy tone="heading">{name}</Copy>}
          <Copy tone="muted">{data.topics[id] ? `${bn(data.topics[id])}টি প্রশ্ন` : 'প্রশ্ন এখনো প্রকাশিত হয়নি'}</Copy>
          {data.topics[id] > 0 && <Button title={`${name} অনুশীলন`} secondary={!(suggested && suggested.id === id)}
            onPress={() => void start({ kind, topic: id })} disabled={!!data.activeAttemptId || starting} />}
        </View>;
      })}
      {data && !data.offline && kind === 'mock' && (data.mocks.length ? data.mocks.map((mock) => (
        <Row key={mock.id} title={mock.title} detail={`${bn(mock.minutes)} মিনিট · ${bn(mock.questionCount)} প্রশ্ন`} onPress={() => setSelectedMock(mock)} disabled={!!data.activeAttemptId || starting} />
      )) : <Copy tone="muted">কোনো মক এখনো প্রকাশিত হয়নি।</Copy>)}
    </Screen>
  );
}

const catalogStyle = StyleSheet.create({
  topic: { backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
});
