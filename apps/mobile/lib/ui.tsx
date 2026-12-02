import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextProps } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { accuracy } from '@bangla-mock-prep/domain';
import { ApiError } from './learner';

export const color = { paper: '#F8F3E9', surface: '#FFFCF6', ink: '#172B28', muted: '#4C5953', line: '#D7CFC0', accent: '#145548', soft: '#E3EEE7', white: '#FFFFFF', warning: '#754615', warningSurface: '#F8E9CE', error: '#903A31', errorSurface: '#F8E8E1' };
export const space = { small: 8, control: 12, section: 16, edge: 20 };
export const fonts = { regular: 'NotoSansBengali_400Regular', semibold: 'NotoSansBengali_600SemiBold', bold: 'NotoSansBengali_700Bold' };
export const bn = (number: number) => number.toLocaleString('bn-BD');

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'আবার চেষ্টা করুন।';
}

export function useFocusData<T>(load: (() => Promise<T>) | null) {
  const [data, setData] = useState<{ load: () => Promise<T>; value: T } | null>(null);
  const [error, setError] = useState('');
  const [failure, setFailure] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    if (!load) return;
    let active = true;
    setPending(true);
    setError('');
    setFailure(null);
    void load().then((value) => {
      if (active) setData({ load, value });
    }).catch((problem: unknown) => {
      if (active) { setError(message(problem)); setFailure(problem); }
    }).finally(() => {
      if (active) setPending(false);
    });
    return () => { active = false; };
  }, [load, retry]));
  return { data: data?.load === load ? data.value : null, error, failure, pending, refresh: () => setRetry((value) => value + 1) };
}

export function Copy({ tone = 'body', style, ...props }: TextProps & { tone?: 'body' | 'title' | 'heading' | 'muted' | 'label' }) {
  return <Text {...props} accessibilityRole={tone === 'title' || tone === 'heading' ? 'header' : props.accessibilityRole} style={[styles.body, styles[tone], style]} />;
}

export function Screen({ children, tab = false, header, footer, keepInputVisible = false }: {
  children: ReactNode; tab?: boolean; header?: ReactNode; footer?: ReactNode; keepInputVisible?: boolean;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  useFocusEffect(useCallback(() => {
    if (!keepInputVisible) return;
    let frame = 0;
    const listener = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const input = TextInput.State.currentlyFocusedInput();
        input?.measureInWindow((_x, y, _width, height) => {
          const overlap = y + height + space.edge - endCoordinates.screenY;
          if (overlap > 0) scroll.current?.scrollTo({ y: offset.current + overlap, animated: false });
        });
      });
    });
    return () => {
      listener.remove();
      cancelAnimationFrame(frame);
    };
  }, [keepInputVisible]));
  return (
    <SafeAreaView edges={tab ? ['top', 'left', 'right'] : ['left', 'right', 'bottom']} style={styles.screen}>
      {header}
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode={keepInputVisible ? 'none' : 'on-drag'}
        onScroll={keepInputVisible ? ({ nativeEvent }) => { offset.current = nativeEvent.contentOffset.y; } : undefined}
        scrollEventThrottle={keepInputVisible ? 16 : undefined} contentContainerStyle={styles.screenContent}>
        {children}
      </ScrollView>
      {footer}
    </SafeAreaView>
  );
}

export function LearnerStatus({ failure, retry, busy }: { failure?: unknown; retry?: () => void; busy?: boolean }) {
  const router = useRouter();
  const expired = failure instanceof ApiError && failure.status === 401;
  return <>
    <Status busy={busy} text={failure ? message(failure) : undefined} retry={failure && !expired && !busy ? retry : undefined} />
    {expired && <Button title="আবার প্রবেশ করুন" onPress={() => router.push({ pathname: '/account', params: { mode: 'reauth' } })} />}
  </>;
}

export function Button({ title, onPress, secondary = false, disabled = false, selected, testID }: {
  title: string; onPress: () => void; secondary?: boolean; disabled?: boolean; selected?: boolean; testID?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      style={({ pressed }) => [
        styles.button, secondary && styles.secondary, focused && styles.focus, (pressed || disabled) && styles.dim,
      ]}
    >
      <Copy style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Copy>
    </Pressable>
  );
}

export function TopicProgress({ name, correct, answered }: { name: string; correct: number; answered: number }) {
  const percent = accuracy(correct, answered);
  const label = answered ? `${bn(correct)} / ${bn(answered)} সঠিক · ${bn(percent)}%` : 'এখনো উত্তর দেননি';
  return <View style={styles.topicProgress}>
    <Copy tone="heading">{name}</Copy>
    <Copy tone="muted">{label}</Copy>
    <View accessible accessibilityRole="progressbar" accessibilityLabel={name} accessibilityValue={{ text: label }} style={styles.track}>
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  </View>;
}

export function Row({ title, detail, onPress, mark, disabled = false }: {
  title: string; detail: string; onPress: () => void; mark?: string; disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.row, focused && styles.focus, (pressed || disabled) && styles.dim]}
    >
      {mark && <View style={styles.mark}><Copy style={styles.markText}>{mark}</Copy></View>}
      <View style={styles.rowText}>
        <Copy tone="heading">{title}</Copy>
        <Copy tone="muted">{detail}</Copy>
      </View>
      {!disabled && <Text importantForAccessibility="no" accessible={false} style={styles.chevron}>›</Text>}
    </Pressable>
  );
}

export function Status({ text, retry, busy }: { text?: string; retry?: () => void; busy?: boolean }) {
  if (!text && !busy) return null;
  return (
    <View style={styles.status}>
      {busy && <ActivityIndicator color={color.accent} accessibilityLabel="অপেক্ষা করুন" />}
      {text && <Copy accessibilityLiveRegion="polite">{text}</Copy>}
      {retry && <Button title="আবার চেষ্টা করুন" onPress={retry} secondary />}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  screenContent: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: space.edge, paddingBottom: 36, gap: space.section },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 25, color: color.ink },
  title: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 43 },
  heading: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 29 },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 22, color: color.accent },
  muted: { color: color.muted },
  button: { minHeight: 50, borderRadius: 9, paddingVertical: 10, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: color.accent, borderWidth: 2, borderColor: color.accent },
  secondary: { backgroundColor: 'transparent' },
  buttonText: { color: color.white, fontFamily: fonts.bold, textAlign: 'center' },
  secondaryText: { color: color.accent },
  focus: { borderColor: color.ink, outlineColor: color.ink, outlineWidth: 2, outlineOffset: 2, outlineStyle: 'solid' },
  dim: { opacity: .65 },
  row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderColor: color.line, borderWidth: 1, backgroundColor: color.surface },
  rowText: { flex: 1 },
  mark: { minWidth: 42, paddingHorizontal: 5, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: color.soft },
  markText: { color: color.accent, fontFamily: fonts.bold, fontSize: 16 },
  chevron: { color: color.accent, fontSize: 26, lineHeight: 28, paddingRight: 3 },
  status: { gap: 8, padding: 14, borderRadius: 10, backgroundColor: color.soft },
  topicProgress: { gap: 4 },
  track: { height: 7, borderRadius: 4, backgroundColor: color.soft, marginTop: 4 },
  fill: { height: '100%', borderRadius: 4, backgroundColor: color.accent },
});
