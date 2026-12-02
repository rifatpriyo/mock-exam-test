import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { pendingChoice } from '@bangla-mock-prep/domain/mock-replay';
import { beginAttempt, getLocalMockReplay, getReview } from '../../lib/learner';
import { MentorPanel } from '../../lib/mentor-panel';
import { AnswerReview } from '../../lib/questions';
import { useSession } from '../../lib/session';
import { bn, Button, color, Copy, LearnerStatus, Screen, useFocusData } from '../../lib/ui';

const filters = [
  { id: 'all', label: 'সব' }, { id: 'correct', label: 'সঠিক' },
  { id: 'incorrect', label: 'ভুল' }, { id: 'unanswered', label: 'উত্তর নেই' },
] as const;

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { owner, demo, loading } = useSession();
  const router = useRouter();
  const load = useCallback(async () => {
    const result = await getReview(owner!, id);
    return { result, replay: await getLocalMockReplay(owner!, id) };
  }, [owner, id]);
  const { data: loaded, failure, pending, refresh } = useFocusData(owner ? load : null);
  const data = loaded?.result;
  const replay = loaded?.replay;
  const [starting, setStarting] = useState(false);
  const [startFailure, setStartFailure] = useState<unknown>(null);
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all');
  const questions = (data?.questions ?? data?.mistakes ?? []).filter((question) => {
    const verdict = question.selected === null ? 'unanswered' : question.selected === question.correct ? 'correct' : 'incorrect';
    return filter === 'all' || filter === verdict;
  });

  async function retryMistakes() {
    if (!owner || starting) return;
    setStarting(true);
    setStartFailure(null);
    try {
      const retryId = await beginAttempt(owner, { kind: 'retry', attemptId: id });
      router.replace({ pathname: '/attempt/[id]', params: { id: retryId } });
    } catch (problem) {
      setStartFailure(problem);
    } finally {
      setStarting(false);
    }
  }
  return (
    <Screen keepInputVisible>
      <Copy tone="title">ফলাফল ও ব্যাখ্যা</Copy>
      <LearnerStatus busy={loading || pending} failure={failure} retry={refresh} />
      {!owner && !loading && <Button title="অ্যাকাউন্টে প্রবেশ করুন" onPress={() => router.replace('/account')} />}
      {data && (
        <>
          <View style={review.score}>
            <Copy tone="label">{data.title}</Copy>
            <Copy tone="title">{bn(data.correct)} / {bn(data.total)} সঠিক</Copy>
            <View style={review.counts}>
              <Copy style={review.count}>{bn(data.correct)} সঠিক</Copy>
              <Copy style={[review.count, review.wrong]}>{bn(data.total - data.correct - data.unanswered)} ভুল</Copy>
              <Copy style={[review.count, review.omitted]}>{bn(data.unanswered)} উত্তর নেই</Copy>
            </View>
            {data.kind === 'mock' && <Copy tone="muted">সময়ের মধ্যে সার্ভার যে উত্তর পেয়েছে, ফলাফলে সেই উত্তরগুলো আছে।</Copy>}
          </View>
          {!!replay?.operations.length && <Button title="ফোনে রাখা উত্তরগুলোর অবস্থা দেখুন" onPress={refresh} secondary />}
          {data.mistakes.length > 0 && <>
            <Button title="ভুল ও বাদ দেওয়া প্রশ্ন আবার করুন" onPress={() => void retryMistakes()} disabled={starting} />
            <LearnerStatus busy={starting} failure={startFailure} retry={() => void retryMistakes()} />
          </>}
          <Copy tone="heading">উত্তর পর্যালোচনা</Copy>
          <View style={review.counts}>
            {filters.map(({ id: value, label }) => <Button key={value} title={label} selected={filter === value}
              secondary={filter !== value} onPress={() => setFilter(value)} />)}
          </View>
          {!questions.length && <Copy tone="muted">এই বিভাগে কোনো প্রশ্ন নেই।</Copy>}
          {questions.map((question) => {
            const awaiting = replay && pendingChoice(replay, question.id);
            const excluded = replay?.unscored[question.id];
            return <AnswerReview key={question.id} question={question}>
              {awaiting ? <Copy tone="muted">এই ফোনে বেছে নিয়েছিলেন · {question.options[awaiting.choice]}। সার্ভারের নিশ্চিতকরণ বাকি।</Copy> :
                excluded && <View style={review.answer}>
                  <Copy tone="label">এই ফোনে বেছে নিয়েছিলেন · {question.options[excluded.choice]}</Copy>
                  <Copy>{excluded.reason === 'late' ? 'উত্তরটি সময়ের পরে পৌঁছেছে। নম্বরে যোগ হয়নি।'
                    : excluded.reason === 'stale' ? 'অন্য ডিভাইসের উত্তর আগে নিশ্চিত হয়েছিল।'
                    : 'উত্তরটি মক জমা দেওয়ার পরে পৌঁছেছে। নম্বরে যোগ হয়নি।'}</Copy>
                </View>}
              {!demo && <MentorPanel questionId={question.id} attemptId={data.id} />}
            </AnswerReview>;
          })}
          <Button title="অগ্রগতি দেখুন" onPress={() => router.dismissTo('/progress')} secondary />
          <Button title="শুরুর পাতায় ফিরুন" onPress={() => router.dismissTo('/')} secondary />
        </>
      )}
    </Screen>
  );
}

const review = StyleSheet.create({
  score: { gap: 8, backgroundColor: color.soft, borderRadius: 14, padding: 16 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  count: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: color.surface },
  wrong: { backgroundColor: color.errorSurface, color: color.error },
  omitted: { backgroundColor: color.warningSurface, color: color.warning },
  answer: { padding: 12, borderRadius: 8, backgroundColor: color.warningSurface, gap: 4 },
});
