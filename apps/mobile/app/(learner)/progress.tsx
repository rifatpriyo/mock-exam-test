import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { summarizeProgress, topics } from '@bangla-mock-prep/domain';
import { beginAttempt, getProgress } from '../../lib/learner';
import { useSession } from '../../lib/session';
import { bn, Button, color, Copy, LearnerStatus, Row, Screen, TopicProgress, useFocusData } from '../../lib/ui';

export default function Progress() {
  const router = useRouter();
  const { owner, loading } = useSession();
  const load = useCallback(() => getProgress(owner!), [owner]);
  const { data, failure, pending, refresh } = useFocusData(owner ? load : null);
  const summary = data && summarizeProgress(data);
  const recentMistakes = data?.find((entry) => entry.correct < entry.total);
  const retrying = useRef(false);
  const [starting, setStarting] = useState(false);
  const [retryError, setRetryError] = useState<unknown>(null);

  async function retryMistakes(attemptId: string) {
    if (!owner || retrying.current) return;
    retrying.current = true;
    setStarting(true);
    setRetryError(null);
    try {
      const id = await beginAttempt(owner, { kind: 'retry', attemptId });
      router.push({ pathname: '/attempt/[id]', params: { id } });
    } catch (problem) {
      setRetryError(problem);
    } finally {
      retrying.current = false;
      setStarting(false);
    }
  }
  return (
    <Screen tab>
      <Copy tone="title">আমার অগ্রগতি</Copy>
      <LearnerStatus busy={loading || pending} failure={failure} retry={refresh} />
      {!owner && !loading && <Button title="অ্যাকাউন্টে প্রবেশ করুন" onPress={() => router.replace('/account')} />}
      {data && summary && (
        summary.attempts === 0 ? (
          <>
            <Copy tone="muted">একটি অনুশীলন বা মক শেষ করলে এখানে ফলাফল দেখা যাবে।</Copy>
            <Button title="অনুশীলন শুরু করুন" onPress={() => router.navigate('/practice')} />
          </>
        ) : (
          <>
            <View style={progress.totals}>
              <View style={progress.metric}><Copy tone="title">{bn(summary.attempts)}</Copy><Copy tone="muted">শেষ করেছেন</Copy></View>
              <View style={progress.metric}><Copy tone="title">{summary.answered ? `${bn(summary.accuracy)}%` : '—'}</Copy><Copy tone="muted">{summary.answered ? `${bn(summary.answered)}টি দেওয়া উত্তরের মধ্যে সঠিক` : 'কোনো উত্তর দেননি'}</Copy></View>
            </View>
            {recentMistakes && <>
              <Button title="সাম্প্রতিক ভুল ও বাদ দেওয়া প্রশ্ন আবার করুন" onPress={() => void retryMistakes(recentMistakes.id)} disabled={starting} />
              <LearnerStatus busy={starting} failure={retryError} retry={() => void retryMistakes(recentMistakes.id)} />
            </>}
            <Copy tone="heading">বিষয়ভিত্তিক ফলাফল</Copy>
            <View style={progress.topics}>
              {topics.map(({ id, name }) => {
                const counts = summary.byTopic[id];
                return <TopicProgress key={id} name={name} correct={counts?.correct ?? 0} answered={counts?.answered ?? 0} />;
              })}
            </View>
            <Copy tone="heading">আগের ফলাফল</Copy>
            {data.map((entry) => (
              <Row key={entry.id} title={entry.title} detail={`${bn(entry.correct)} / ${bn(entry.total)} সঠিক`}
                onPress={() => router.push({ pathname: '/review/[id]', params: { id: entry.id } })} />
            ))}
          </>
        )
      )}
    </Screen>
  );
}

const progress = StyleSheet.create({
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metric: { backgroundColor: color.soft, borderRadius: 9, flexBasis: 130, flexGrow: 1, padding: 12 },
  topics: { backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: 10, padding: 14, gap: 13 },
});
