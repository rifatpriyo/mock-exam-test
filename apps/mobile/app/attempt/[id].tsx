import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { secondsRemaining, type Choice } from '@bangla-mock-prep/domain';
import { ApiError, pushAnswers, recoverAttempt, submitAttempt } from '../../lib/learner';
import { useSession } from '../../lib/session';
import { cacheDraft, type Draft } from '../../lib/store';
import { bn, Button, color, Copy, message, Screen, Status, styles } from '../../lib/ui';

function Option({ label, text, selected, disabled, onPress }: {
  label: string; text: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [quiz.option, selected && quiz.selected, focused && styles.focus, pressed && styles.dim]}
    >
      <Copy tone="label" style={quiz.letter}>{label}</Copy>
      <Copy style={quiz.optionText}>{text}</Copy>
      {selected && <Copy tone="label" importantForAccessibility="no">✓</Copy>}
    </Pressable>
  );
}

function AttemptSession({ owner, id }: { owner: string; id: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [index, setIndex] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState('');
  const [syncIssue, setSyncIssue] = useState(false);
  const [attemptedLoad, setAttemptedLoad] = useState(0);
  const latest = useRef<Draft | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const inFlight = useRef<Promise<void> | null>(null);
  const mounted = useRef(false);
  const closed = useRef(false);
  const submitted = useRef(false);
  const automatic = useRef(false);

  const openReview = useCallback(() => {
    router.replace({ pathname: '/review/[id]', params: { id } });
  }, [id, router]);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    setLoading(true);
    setError('');
    void recoverAttempt(owner, id).then((recovered) => {
      if (!current) return;
      if (recovered.attempt.completedAt !== null) openReview();
      latest.current = recovered;
      setDraft(recovered);
      setNow(Date.now());
    }).catch((failure: unknown) => {
      if (current) setError(message(failure));
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; mounted.current = false; };
  }, [owner, id, openReview, attemptedLoad]);

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 400);
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => { clearInterval(clock); listener.remove(); };
  }, []);

  const persist = useCallback((update: (current: Draft) => Draft) => {
    const write = writes.current.catch(() => undefined).then(async () => {
      if (!latest.current || !mounted.current) return;
      const next = update(latest.current);
      if (next === latest.current) return;
      await cacheDraft(owner, next);
      latest.current = next;
      if (mounted.current) setDraft(next);
    });
    writes.current = write;
    return write;
  }, [owner]);

  const synchronize = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    const operation = (async () => {
      await writes.current;
      if (!mounted.current || owner === 'demo' || closed.current || !latest.current) return;
      const pending = latest.current.pending;
      if (!Object.keys(pending).length) return;
      try {
        const received = await pushAnswers(id, pending);
        const offset = received.serverTime - Date.now();
        await persist((current) => {
          const remaining = { ...current.pending };
          for (const [key, choice] of Object.entries(pending)) {
            if (remaining[key] === choice) delete remaining[key];
          }
          return { ...current, pending: remaining, offset, attempt: { ...received, answers: { ...received.answers, ...remaining } } };
        });
        if (mounted.current) setSyncIssue(false);
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 409) {
          closed.current = true;
          if (mounted.current) setNow(Date.now());
          return;
        }
        if (mounted.current) setSyncIssue(true);
        throw failure;
      }
    })().finally(() => {
      if (inFlight.current === operation) inFlight.current = null;
    });
    inFlight.current = operation;
    return operation;
  }, [id, owner, persist]);

  const hasPending = !!draft && Object.keys(draft.pending).length > 0;
  useEffect(() => {
    if (!hasPending || finishing) return;
    const sync = () => { void synchronize().catch(() => undefined); };
    const initial = setTimeout(sync, 300);
    const retry = setInterval(sync, 4_000);
    return () => { clearTimeout(initial); clearInterval(retry); };
  }, [hasPending, finishing, synchronize]);

  const deadline = draft?.attempt.deadline ?? null;
  const remaining = deadline === null ? null : secondsRemaining(deadline, now + (draft?.offset ?? 0));
  const expired = remaining === 0 || closed.current;

  const finish = useCallback(async () => {
    if (!latest.current || submitted.current) return;
    submitted.current = true;
    setFinishing(true);
    setError('');
    try {
      await writes.current;
      try {
        await synchronize();
        await synchronize();
      } catch (failure) {
        const { attempt, offset } = latest.current;
        if (!closed.current && (attempt.deadline === null || Date.now() + offset < attempt.deadline)) throw failure;
      }
      await submitAttempt(owner, latest.current);
      if (mounted.current) openReview();
    } catch (failure) {
      if (mounted.current) setError(message(failure));
    } finally {
      submitted.current = false;
      if (mounted.current) setFinishing(false);
    }
  }, [openReview, owner, synchronize]);

  useEffect(() => {
    if (expired && draft && !automatic.current) {
      automatic.current = true;
      void finish();
    }
  }, [draft, expired, finish]);

  if (!draft) return <Screen><Status busy={loading} text={error} retry={error ? () => setAttemptedLoad((value) => value + 1) : undefined} /></Screen>;

  const question = draft.attempt.questions[index];
  const count = draft.attempt.questions.length;
  const answered = draft.attempt.questions.filter(({ id }) => draft.attempt.answers[id] !== undefined).length;

  function choose(choice: Choice) {
    if (expired || submitted.current) return;
    setError('');
    void persist((current) => {
      const { deadline } = current.attempt;
      if (closed.current || (deadline !== null && Date.now() + current.offset >= deadline)) return current;
      return {
        ...current,
        attempt: { ...current.attempt, answers: { ...current.attempt.answers, [question.id]: choice } },
        pending: owner === 'demo' ? {} : { ...current.pending, [question.id]: choice },
      };
    }).catch((failure: unknown) => { if (mounted.current) setError(message(failure)); });
  }

  return (
    <Screen>
      <View style={quiz.top}>
        <Copy tone="label">{bn(index + 1)} / {bn(count)} প্রশ্ন</Copy>
        {remaining !== null && (
          <Copy tone="label" style={quiz.timer} accessibilityLabel={`বাকি ${bn(Math.floor(remaining / 60))} মিনিট ${bn(remaining % 60)} সেকেন্ড`}>
            {bn(Math.floor(remaining / 60))}:{bn(remaining % 60).padStart(2, '০')}
          </Copy>
        )}
      </View>
      <Copy tone="heading">{draft.attempt.title}</Copy>
      <View style={quiz.card}>
        <Copy tone="heading" style={quiz.prompt}>{question.prompt}</Copy>
        <View accessibilityRole="radiogroup" style={quiz.options}>
          {question.options.map((text, option) => (
            <Option key={option} label={['A', 'B', 'C', 'D'][option]} text={text} selected={draft.attempt.answers[question.id] === option}
              disabled={expired || finishing} onPress={() => choose(option as Choice)} />
          ))}
        </View>
      </View>
      <View style={quiz.navigation}>
        <View style={quiz.flex}><Button title="আগের প্রশ্ন" secondary onPress={() => setIndex(index - 1)} disabled={index === 0 || finishing} /></View>
        <View style={quiz.flex}><Button title="পরের প্রশ্ন" secondary onPress={() => setIndex(index + 1)} disabled={index === count - 1 || finishing} /></View>
      </View>
      <Copy tone="muted">{bn(answered)}টি প্রশ্নের উত্তর দিয়েছেন</Copy>
      {syncIssue && !expired && <Copy tone="muted">উত্তর ফোনে আছে। সংযোগ ফিরলে পাঠানো হবে।</Copy>}
      {remaining === 0 && <Copy tone="muted">{owner === 'demo' ? 'সময় শেষ।' : 'সময় শেষ। সময়ের মধ্যে সার্ভারে পাঠানো উত্তর দিয়েই ফলাফল তৈরি হবে।'}</Copy>}
      {expired && remaining !== 0 && <Copy tone="muted">পরীক্ষাটি আগেই জমা হয়েছে।</Copy>}
      <Button title={expired ? 'ফলাফল দেখুন' : 'উত্তর জমা দিন'} onPress={() => void finish()} disabled={finishing} />
      <Status text={error} busy={finishing} />
    </Screen>
  );
}

export default function Attempt() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { owner, loading } = useSession();
  const router = useRouter();
  if (loading) return <Screen><Status busy /></Screen>;
  if (!owner) return <Screen><Button title="অ্যাকাউন্টে প্রবেশ করুন" onPress={() => router.replace('/account')} /></Screen>;
  return <AttemptSession key={`${owner}/${id}`} owner={owner} id={id} />;
}

const quiz = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timer: { backgroundColor: color.soft, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 6 },
  card: { backgroundColor: color.surface, padding: 16, borderWidth: 1, borderColor: color.line, borderRadius: 12, gap: 16 },
  prompt: { fontSize: 21, lineHeight: 32 },
  options: { gap: 9 },
  option: { minHeight: 49, alignItems: 'center', flexDirection: 'row', gap: 11, borderWidth: 2, borderColor: color.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  optionText: { flex: 1 },
  letter: { minWidth: 15 },
  selected: { backgroundColor: color.soft, borderColor: color.accent },
  navigation: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
