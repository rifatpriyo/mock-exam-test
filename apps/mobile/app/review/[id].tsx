import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ReviewedQuestion } from '@bangla-mock-prep/domain';
import { getExplanation, getReview } from '../../lib/learner';
import { useSession } from '../../lib/session';
import { bn, Button, color, Copy, message, Screen, Status, useFocusData } from '../../lib/ui';

function Mistake({ question, attempt, demo }: { question: ReviewedQuestion; attempt: string; demo: boolean }) {
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<{ language: string; text: string }>();
  const [error, setError] = useState('');

  async function ask(language: 'bangla' | 'banglish') {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const { explanation } = await getExplanation(attempt, question.id, language);
      setAnswer({ language: language === 'bangla' ? 'বাংলা' : 'Banglish', text: explanation });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={review.card}>
      <Copy tone="heading">{question.prompt}</Copy>
      <Copy tone="muted">আপনার উত্তর · {question.selected === null ? 'উত্তর দেননি' : question.options[question.selected]}</Copy>
      <Copy tone="label">সঠিক উত্তর · {question.options[question.correct]}</Copy>
      <Copy>{question.explanation}</Copy>
      {!demo && (
        <>
          <Copy tone="label">মেন্টরের কাছে ব্যাখ্যা চান</Copy>
          <View style={review.actions}>
            <Button title="বাংলায়" onPress={() => void ask('bangla')} secondary disabled={loading} />
            <Button title="Banglish-এ" onPress={() => void ask('banglish')} secondary disabled={loading} />
          </View>
          <Status busy={loading} text={error} />
          {answer && <View style={review.answer}><Copy tone="label">মেন্টরের ব্যাখ্যা · {answer.language}</Copy><Copy>{answer.text}</Copy></View>}
        </>
      )}
    </View>
  );
}

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { owner, demo, loading } = useSession();
  const router = useRouter();
  const load = useCallback(() => getReview(owner!, id), [owner, id]);
  const { data, error, pending, refresh } = useFocusData(owner ? load : null);
  return (
    <Screen>
      <Copy tone="title">ফলাফল ও ভুল উত্তর</Copy>
      <Status busy={loading || pending} text={error} retry={error ? refresh : undefined} />
      {!owner && !loading && <Button title="অ্যাকাউন্টে প্রবেশ করুন" onPress={() => router.replace('/account')} />}
      {data && (
        <>
          <View style={review.score}>
            <Copy tone="label">{data.title}</Copy>
            <Copy tone="title">{bn(data.correct)} / {bn(data.total)} সঠিক</Copy>
            <Copy tone="muted">{bn(data.unanswered)}টি প্রশ্নের উত্তর দেননি।</Copy>
          </View>
          {data.mistakes.length ? data.mistakes.map((question) => <Mistake key={question.id} question={question} attempt={data.id} demo={demo} />) : <Copy>সব উত্তর সঠিক হয়েছে।</Copy>}
          <Button title="অগ্রগতি দেখুন" onPress={() => router.dismissTo('/progress')} />
          <Button title="শুরুর পাতায় ফিরুন" onPress={() => router.dismissTo('/')} secondary />
        </>
      )}
    </Screen>
  );
}

const review = StyleSheet.create({
  score: { gap: 4, backgroundColor: color.soft, borderRadius: 10, padding: 16 },
  card: { gap: 8, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface, borderRadius: 10, padding: 15 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  answer: { padding: 12, borderRadius: 8, backgroundColor: color.soft, gap: 4 },
});
