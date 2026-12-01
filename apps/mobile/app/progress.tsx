import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { accuracy, summarizeProgress, topics } from '@bangla-mock-prep/domain';
import { getProgress } from '../lib/learner';
import { useSession } from '../lib/session';
import { bn, Button, color, Copy, Row, Screen, Status, useFocusData } from '../lib/ui';

export default function Progress() {
  const router = useRouter();
  const { owner, loading } = useSession();
  const load = useCallback(() => getProgress(owner!), [owner]);
  const { data, error, pending, refresh } = useFocusData(owner ? load : null);
  const summary = data && summarizeProgress(data);
  return (
    <Screen>
      <Copy tone="title">আমার অগ্রগতি</Copy>
      <Status busy={loading || pending} text={error} retry={error ? refresh : undefined} />
      {!owner && !loading && <Button title="অ্যাকাউন্টে প্রবেশ করুন" onPress={() => router.replace('/account')} />}
      {data && summary && (
        summary.attempts === 0 ? (
          <>
            <Copy tone="muted">একটি অনুশীলন বা মক শেষ করলে এখানে ফলাফল দেখা যাবে।</Copy>
            <Button title="অনুশীলন শুরু করুন" onPress={() => router.replace('/practice')} />
          </>
        ) : (
          <>
            <View style={progress.totals}>
              <View style={progress.metric}><Copy tone="title">{bn(summary.attempts)}</Copy><Copy tone="muted">শেষ করেছেন</Copy></View>
              <View style={progress.metric}><Copy tone="title">{bn(summary.accuracy)}%</Copy><Copy tone="muted">সঠিক উত্তর</Copy></View>
            </View>
            <Copy tone="heading">বিষয়ভিত্তিক ফলাফল</Copy>
            <View style={progress.topics}>
              {topics.map(({ id, name }) => {
                const counts = summary.byTopic[id];
                const rate = counts ? accuracy(counts.correct, counts.total) : 0;
                return (
                  <View key={id} style={progress.topic}>
                    <View style={progress.line}><Copy>{name}</Copy><Copy tone="muted">{counts ? `${bn(counts.correct)} / ${bn(counts.total)} সঠিক` : 'এখনো চেষ্টা করেননি'}</Copy></View>
                    <View style={progress.track}><View style={[progress.fill, { width: `${rate}%` }]} /></View>
                  </View>
                );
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
  totals: { flexDirection: 'row', gap: 12 },
  metric: { backgroundColor: color.soft, borderRadius: 9, flex: 1, padding: 12 },
  topics: { backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: 10, padding: 14, gap: 13 },
  topic: { gap: 5 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  track: { height: 6, borderRadius: 3, backgroundColor: color.soft },
  fill: { height: '100%', borderRadius: 3, backgroundColor: color.accent },
});
