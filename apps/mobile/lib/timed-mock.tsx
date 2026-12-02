import { useFocusEffect, useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { secondsRemaining, type Attempt, type Choice } from '@bangla-mock-prep/domain';
import { acknowledgeMockChoice, emptyMockReplay, pendingChoice, queueMockChoice } from '@bangla-mock-prep/domain/mock-replay';
import { finishMock, isUnavailable, refreshAttempt, sendMockAnswer } from './learner';
import { Choices, QuestionCard } from './questions';
import { cacheDraft, type Draft } from './store';
import { bn, Button, color, Copy, LearnerStatus, Screen, space } from './ui';

type MockDraft = Draft & { mockReplay: NonNullable<Draft['mockReplay']> };

function serverSnapshot(draft: MockDraft, attempt: Attempt): MockDraft {
  return { ...draft, attempt, offset: attempt.serverTime - Date.now() };
}

export function TimedMock({ owner, initial }: { owner: string; initial: Draft }) {
  const router = useRouter();
  const [draft, setDraft] = useState<MockDraft>(() => ({ ...initial, mockReplay: initial.mockReplay ?? emptyMockReplay() }));
  const [now, setNow] = useState(Date.now);
  const [confirming, setConfirming] = useState(false);
  const [showQuestions, setShowQuestions] = useState(false);
  const [connection, setConnection] = useState<unknown>(null);
  const [storageError, setStorageError] = useState<unknown>(null);
  const latest = useRef(draft);
  const writes = useRef(Promise.resolve());
  const syncing = useRef<Promise<void> | null>(null);
  const focus = useRef(false);
  const navigated = useRef(false);
  const { fontScale } = useWindowDimensions();

  const persist = useCallback((update: (current: MockDraft) => MockDraft) => {
    const nextWrite = writes.current.catch(() => undefined).then(async () => {
      const next = update(latest.current);
      if (next === latest.current) return;
      await cacheDraft(owner, next);
      latest.current = next;
      setDraft(next);
      setStorageError(null);
    });
    writes.current = nextWrite;
    return nextWrite;
  }, [owner]);

  const synchronize = useCallback(() => {
    if (syncing.current) return syncing.current;
    const work = (async () => {
      await writes.current.catch(() => undefined);
      const id = latest.current.attempt.id;
      if (!latest.current.review) {
        let operation = latest.current.mockReplay.operations[0];
        while (operation && focus.current) {
          const sent = operation;
          const receipt = await sendMockAnswer(id, sent);
          await persist((current) => ({
            ...serverSnapshot(current, receipt.attempt),
            mockReplay: acknowledgeMockChoice(current.mockReplay, sent, receipt),
          }));
          operation = latest.current.mockReplay.operations[0];
        }
        if (!focus.current) return;
        const received = await refreshAttempt(id);
        await persist((current) => serverSnapshot(current, received));
        const { mockReplay } = latest.current;
        if (mockReplay.operations.length === 0 && (received.completedAt !== null || mockReplay.submitRequested)) {
          const review = await finishMock(id);
          await persist((current) => ({
            ...current, review, attempt: { ...current.attempt, completedAt: review.completedAt },
          }));
        }
      }
      setConnection(null);
      if (latest.current.review && focus.current && !navigated.current) {
        navigated.current = true;
        router.replace({ pathname: '/review/[id]', params: { id } });
      }
    })().catch((problem: unknown) => {
      setConnection(problem);
    }).finally(() => { if (syncing.current === work) syncing.current = null; });
    syncing.current = work;
    return work;
  }, [persist, router]);

  useFocusEffect(useCallback(() => {
    focus.current = true;
    void synchronize();
    const refresh = setInterval(() => {
      if (AppState.currentState === 'active') void synchronize();
    }, 4_000);
    const wake = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(Date.now());
        void synchronize();
      }
    });
    return () => {
      focus.current = false;
      clearInterval(refresh);
      wake.remove();
    };
  }, [synchronize]));

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(clock);
  }, []);

  const { attempt, mockReplay } = draft;
  const count = attempt.questions.length;
  const index = Math.min(draft.position ?? 0, count - 1);
  const question = attempt.questions[index];
  const local = pendingChoice(mockReplay, question.id);
  const omitted = attempt.questions.filter(({ id }) => !pendingChoice(mockReplay, id) && attempt.answers[id] === undefined).length;
  const remaining = secondsRemaining(attempt.deadline!, now + draft.offset);
  const closed = attempt.completedAt !== null || remaining === 0;
  const submissionLocked = closed || !!mockReplay.submitRequested;
  const locked = submissionLocked || confirming || showQuestions;
  const networkDown = isUnavailable(connection);

  function save(update: (current: MockDraft) => MockDraft, sync = false) {
    void persist(update).then(() => {
      if (sync && focus.current) void synchronize();
    }).catch(() => setStorageError(new Error('ফোনে পরিবর্তন সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।')));
  }

  function choose(choice: Choice) {
    save((current) => {
      const { attempt: paper, mockReplay: replay, offset } = current;
      if (paper.completedAt !== null || replay.submitRequested || Date.now() + offset >= paper.deadline!) return current;
      const previous = pendingChoice(replay, question.id)?.choice ?? paper.answers[question.id];
      if (previous === choice && !replay.unscored[question.id]) return current;
      return { ...current, mockReplay: queueMockChoice(replay, paper, randomUUID(), question.id, choice) };
    }, true);
  }

  function move(position: number) {
    save((current) => ({ ...current, position }));
  }

  const clock = `${bn(Math.floor(remaining / 60)).padStart(2, '০')}:${bn(remaining % 60).padStart(2, '০')}`;
  const header = <View style={[mock.rail, mock.header]}>
    <View style={mock.top}>
      <View style={mock.position}>
        <Copy tone="label">{bn(index + 1)} / {bn(count)} প্রশ্ন</Copy>
        <Copy tone="muted" style={mock.small}>{bn(count - omitted)} / {bn(count)} উত্তর</Copy>
      </View>
      <Copy tone="label" style={[mock.timer, remaining <= 60 && mock.urgent]} accessibilityLabel={`বাকি ${bn(Math.floor(remaining / 60))} মিনিট ${bn(remaining % 60)} সেকেন্ড`}>
        {clock}
      </Copy>
    </View>
  </View>;
  const footer = <View style={[mock.rail, mock.footer]}>
    {local ? <Copy tone="label" style={mock.syncLabel} accessibilityLiveRegion="polite">এই নির্বাচন শুধু ফোনে সংরক্ষিত</Copy> :
      attempt.answers[question.id] !== undefined && <Copy tone="label" style={mock.syncLabel} accessibilityLiveRegion="polite">এই উত্তর সার্ভার নিশ্চিত করেছে</Copy>}
    <View style={mock.steps}>
      <View style={mock.step}><Button title="আগের প্রশ্ন" secondary onPress={() => move(index - 1)} disabled={index === 0 || confirming} /></View>
      <View style={mock.step}><Button title="পরের প্রশ্ন" onPress={() => move(index + 1)} disabled={index === count - 1 || confirming} /></View>
    </View>
  </View>;

  return <Screen key={question.id} header={header} footer={footer}>
    <Copy tone="heading">{attempt.title}</Copy>
    <View style={mock.notice}>
      <Copy tone="muted">সার্ভারে নিশ্চিত · {bn(Object.keys(attempt.answers).length)}টি প্রশ্ন</Copy>
      {mockReplay.operations.length > 0 && <Copy tone="muted">এই ফোনে সংরক্ষিত · {bn(mockReplay.operations.length)}টি পরিবর্তন অপেক্ষায়</Copy>}
      {mockReplay.unscored[question.id]?.reason === 'stale' && <Copy tone="muted">অন্য ডিভাইসের উত্তর বহাল আছে। চাইলে এখানে আবার উত্তর বাছুন।</Copy>}
      {mockReplay.unscored[question.id]?.reason === 'late' && <Copy tone="label" style={mock.warning}>উত্তর সময়ের পরে পৌঁছেছে। নম্বরে যোগ হয়নি।</Copy>}
      {networkDown && <Copy tone="muted">সংযোগ নেই। সংযোগ ফিরলে সংরক্ষিত উত্তর পাঠানো হবে।</Copy>}
      {remaining === 0 ? <Copy tone="label">সময় শেষ। ফলাফল সার্ভার থেকে আসবে।</Copy> :
        attempt.completedAt !== null && <Copy tone="label">মক জমা হয়েছে। ফলাফল আসছে।</Copy>}
      {mockReplay.submitRequested && !closed && <Copy tone="label">জমা দেওয়ার অনুরোধ এই ফোনে সংরক্ষিত।</Copy>}
    </View>
    <LearnerStatus failure={storageError || (!networkDown && connection)} retry={() => void synchronize()} />
    <QuestionCard prompt={question.prompt}>
      <Choices options={question.options} selected={local?.choice ?? attempt.answers[question.id]} disabled={locked} onChoose={choose} />
    </QuestionCard>
    <View style={mock.end}>
      <Button title="প্রশ্নের তালিকা" secondary onPress={() => setShowQuestions(true)} />
      {!submissionLocked && <Button title="মক জমা দিন" secondary onPress={() => setConfirming(true)} />}
      {submissionLocked && <Button title="সার্ভারের সঙ্গে আবার সংযোগ করুন" secondary onPress={() => void synchronize()} />}
    </View>
    <MockDialog visible={showQuestions} close={() => setShowQuestions(false)}>
      <Copy tone="heading">প্রশ্নে যান</Copy>
      <Copy tone="muted">{bn(omitted)}টি প্রশ্নের উত্তর বাকি</Copy>
      <View style={mock.navigator}>
        {attempt.questions.map(({ id }, position) => {
          const current = position === index;
          const status = pendingChoice(mockReplay, id) ? 'ফোনে' : attempt.answers[id] !== undefined ? 'নিশ্চিত' : 'বাকি';
          return <View key={id} style={[mock.jump, fontScale >= 1.4 && mock.largeJump]}>
            <Button title={`${bn(position + 1)} · ${current ? 'এখন · ' : ''}${status}`} secondary={!current}
              selected={current} onPress={() => { setShowQuestions(false); move(position); }} />
          </View>;
        })}
      </View>
      <Button title="পরীক্ষায় ফিরুন" secondary onPress={() => setShowQuestions(false)} />
    </MockDialog>
    <MockDialog visible={confirming && !submissionLocked} close={() => setConfirming(false)}>
      <Copy tone="heading">মক জমা দেবেন?</Copy>
      <Copy>{bn(omitted)}টি প্রশ্নের উত্তর বাকি। জমা হলে উত্তর আর বদলাতে পারবেন না।</Copy>
      <Copy>সময় থাকতে সার্ভারে পৌঁছানো উত্তরই নম্বরে যোগ হবে।</Copy>
      {!!mockReplay.operations.length && <Copy>ফোনে সংরক্ষিত উত্তর আগে পাঠানোর চেষ্টা করা হবে।</Copy>}
      <Button title="নিশ্চিত করে জমা দিন" onPress={() => {
        setConfirming(false);
        save((current) => ({ ...current, mockReplay: { ...current.mockReplay, submitRequested: true } }), true);
      }} />
      <Button title="পরীক্ষায় ফিরুন" secondary onPress={() => setConfirming(false)} />
    </MockDialog>
  </Screen>;
}

function MockDialog({ visible, close, children }: { visible: boolean; close: () => void; children: React.ReactNode }) {
  return <Modal visible={visible} transparent animationType="none" onRequestClose={close}>
    <View style={mock.backdrop}>
      <ScrollView style={mock.dialog} contentContainerStyle={mock.dialogContent} keyboardShouldPersistTaps="handled" accessibilityViewIsModal>
        {children}
      </ScrollView>
    </View>
  </Modal>;
}

const mock = StyleSheet.create({
  rail: { alignSelf: 'center', width: '100%', maxWidth: 640, backgroundColor: color.paper, paddingHorizontal: space.edge, paddingVertical: space.small, borderColor: color.line },
  header: { borderBottomWidth: 1 },
  footer: { borderTopWidth: 1, gap: 5 },
  syncLabel: { fontSize: 13, lineHeight: 20 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  position: { flex: 1, flexShrink: 1 },
  small: { fontSize: 14, lineHeight: 21 },
  timer: { backgroundColor: color.soft, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12, fontVariant: ['tabular-nums'], fontSize: 19, lineHeight: 27, width: '41%', textAlign: 'center' },
  urgent: { backgroundColor: color.warningSurface, color: color.warning },
  warning: { color: color.warning },
  notice: { padding: 12, borderRadius: 9, backgroundColor: color.soft, gap: 8 },
  steps: { flexDirection: 'row', gap: 8 },
  step: { flex: 1 },
  end: { borderTopWidth: 1, borderColor: color.line, paddingTop: space.section, gap: space.small },
  navigator: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  jump: { minWidth: 86, flexBasis: '28%', flexGrow: 1 },
  largeJump: { flexBasis: '44%' },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.edge, backgroundColor: '#172B2899' },
  dialog: { flexGrow: 0, width: '100%', maxWidth: 520, maxHeight: '85%', borderRadius: 16, backgroundColor: color.surface },
  dialogContent: { padding: space.edge, gap: space.control },
});
