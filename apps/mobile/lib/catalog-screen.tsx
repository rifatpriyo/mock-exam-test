import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { topics, type AttemptSource } from '@bangla-mock-prep/domain';
import { beginAttempt, getCatalog } from './learner';
import { useSession } from './session';
import { bn, Button, Copy, message, Row, Screen, Status, useFocusData } from './ui';

export function CatalogScreen({ kind }: { kind: AttemptSource['kind'] }) {
  const router = useRouter();
  const { owner, loading } = useSession();
  const load = useCallback(() => getCatalog(owner!), [owner]);
  const { data, error, pending, refresh } = useFocusData(owner ? load : null);
  const [starting, setStarting] = useState(false);
  const startLock = useRef(false);
  const [startError, setStartError] = useState('');

  function open(id: string) {
    router.push({ pathname: '/attempt/[id]', params: { id } });
  }
  async function start(source: AttemptSource) {
    if (!owner || startLock.current) return;
    startLock.current = true;
    setStarting(true);
    setStartError('');
    try {
      open(await beginAttempt(owner, source));
    } catch (failure) {
      setStartError(message(failure));
    } finally {
      startLock.current = false;
      setStarting(false);
    }
  }

  return (
    <Screen>
      <Copy tone="title">{kind === 'practice' ? 'বিষয় বেছে নিন' : 'মক বেছে নিন'}</Copy>
      {!owner && !loading && <Button title="অ্যাকাউন্টে প্রবেশ করুন" onPress={() => router.push('/account')} />}
      {data?.activeAttemptId && <Button title="চলমান পরীক্ষায় ফিরুন" onPress={() => open(data.activeAttemptId!)} />}
      <Status busy={loading || pending || starting} text={startError || error} retry={error ? refresh : undefined} />
      {data && kind === 'practice' && topics.map(({ id, name, description }) => (
        <Row key={id} title={name} detail={data.topics[id] ? `${description} · ${bn(data.topics[id])} প্রশ্ন` : 'প্রশ্ন এখনো প্রকাশিত হয়নি'} onPress={() => void start({ kind, topic: id })} disabled={!data.topics[id] || !!data.activeAttemptId || starting} />
      ))}
      {data && kind === 'mock' && (data.mocks.length ? data.mocks.map((mock) => (
        <Row key={mock.id} title={mock.title} detail={`${bn(mock.minutes)} মিনিট · ${bn(mock.questionCount)} প্রশ্ন`} onPress={() => void start({ kind, mockId: mock.id })} disabled={!!data.activeAttemptId || starting} />
      )) : <Copy tone="muted">কোনো মক এখনো প্রকাশিত হয়নি।</Copy>)}
    </Screen>
  );
}
