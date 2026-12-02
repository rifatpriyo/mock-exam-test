import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Choice, ReviewedQuestion } from '@bangla-mock-prep/domain';
import { color, Copy, styles } from './ui';

const letters = ['ক', 'খ', 'গ', 'ঘ'];

export function QuestionCard({ prompt, children }: { prompt: string; children: ReactNode }) {
  return <View style={questionStyles.card}>
    <Copy tone="heading" style={questionStyles.prompt}>{prompt}</Copy>
    {children}
  </View>;
}

function ChoiceOption({ text, choice, selected, disabled, onChoose }: {
  text: string; choice: Choice; selected: boolean; disabled: boolean; onChoose: (choice: Choice) => void;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable
    testID={`choice-${choice}`}
    accessibilityRole="radio"
    accessibilityLabel={`${letters[choice]}। ${text}`}
    accessibilityState={{ checked: selected, disabled }}
    disabled={disabled}
    onPress={() => onChoose(choice)}
    onFocus={() => setFocused(true)}
    onBlur={() => setFocused(false)}
    style={({ pressed }) => [
      questionStyles.option, selected && questionStyles.selected, focused && styles.focus, pressed && styles.dim,
    ]}
  >
    <View style={[questionStyles.letter, selected && questionStyles.selectedLetter]} accessible={false}>
      <Copy tone="label" style={selected && questionStyles.selectedLabel}>{letters[choice]}</Copy>
    </View>
    <View style={questionStyles.optionText}>
      <Copy>{text}</Copy>
      {selected && <Copy tone="label" importantForAccessibility="no">নির্বাচিত</Copy>}
    </View>
  </Pressable>;
}

export function Choices({ options, selected, disabled, onChoose }: {
  options: readonly string[]; selected?: Choice; disabled: boolean; onChoose: (choice: Choice) => void;
}) {
  return <View accessibilityRole="radiogroup" style={questionStyles.choices}>
    {selected === undefined && <Copy tone="muted">এখনো উত্তর দেননি</Copy>}
    {options.map((text, index) => (
      <ChoiceOption key={index} choice={index as Choice} text={text} selected={index === selected} disabled={disabled} onChoose={onChoose} />
    ))}
  </View>;
}

export function AnswerReview({ question, children }: { question: ReviewedQuestion; children?: ReactNode }) {
  const { prompt, options, selected, correct, explanation } = question;
  const verdict = selected === null ? 'উত্তর দেননি' : selected === correct ? 'সঠিক উত্তর দিয়েছেন' : 'ভুল উত্তর দিয়েছেন';
  return <QuestionCard prompt={prompt}>
    <Copy tone="label" style={selected === null ? questionStyles.unanswered : selected !== correct ? questionStyles.wrongLabel : undefined}>{verdict}</Copy>
    <View style={[questionStyles.answer, selected !== null && selected !== correct && questionStyles.incorrect]}>
      <Copy tone="label">আপনার উত্তর</Copy><Copy>{selected === null ? 'উত্তর দেননি' : `${letters[selected]}। ${options[selected]}`}</Copy>
    </View>
    <View style={[questionStyles.answer, questionStyles.selected]}>
      <Copy tone="label">সঠিক উত্তর</Copy><Copy>{letters[correct]}। {options[correct]}</Copy>
    </View>
    <View style={questionStyles.explanation}>
      <Copy tone="label">পর্যালোচিত ব্যাখ্যা</Copy>
      <Copy>{explanation}</Copy>
    </View>
    {children}
  </QuestionCard>;
}

const questionStyles = StyleSheet.create({
  card: { backgroundColor: color.surface, padding: 16, borderWidth: 1, borderColor: color.line, borderRadius: 14, gap: 12 },
  prompt: { fontSize: 21, lineHeight: 32 },
  choices: { gap: 9 },
  option: { minHeight: 52, alignItems: 'center', flexDirection: 'row', gap: 11, borderWidth: 2, borderColor: color.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  optionText: { flex: 1 },
  selected: { backgroundColor: color.soft, borderColor: color.accent },
  letter: { minWidth: 32, paddingHorizontal: 6, paddingVertical: 3, alignItems: 'center', borderRadius: 6, backgroundColor: color.paper },
  selectedLetter: { backgroundColor: color.accent },
  selectedLabel: { color: color.white },
  answer: { padding: 10, borderWidth: 1, borderColor: color.line, borderRadius: 8 },
  incorrect: { backgroundColor: color.errorSurface },
  wrongLabel: { color: color.error },
  unanswered: { color: color.warning },
  explanation: { gap: 4, paddingTop: 8, borderTopWidth: 1, borderColor: color.line },
});
