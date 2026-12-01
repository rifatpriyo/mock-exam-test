import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type TextProps } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export const color = { paper: '#FBF6ED', surface: '#FFFCF6', ink: '#202A25', muted: '#515B50', line: '#D9D1C3', accent: '#245847', soft: '#E8EFE6', white: '#FFFFFF' };
export const fonts = { regular: 'NotoSansBengali_400Regular', semibold: 'NotoSansBengali_600SemiBold', bold: 'NotoSansBengali_700Bold' };
export const bn = (number: number) => number.toLocaleString('bn-BD');

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'আবার চেষ্টা করুন।';
}

export function useFocusData<T>(load: (() => Promise<T>) | null) {
  const [data, setData] = useState<{ load: () => Promise<T>; value: T } | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    if (!load) return;
    let active = true;
    setPending(true);
    setError('');
    void load().then((value) => {
      if (active) setData({ load, value });
    }).catch((failure: unknown) => {
      if (active) setError(message(failure));
    }).finally(() => {
      if (active) setPending(false);
    });
    return () => { active = false; };
  }, [load, retry]));
  return { data: data?.load === load ? data.value : null, error, pending, refresh: () => setRetry((value) => value + 1) };
}

export function Copy({ tone = 'body', style, ...props }: TextProps & { tone?: 'body' | 'title' | 'heading' | 'muted' | 'label' }) {
  return <Text {...props} accessibilityRole={tone === 'title' || tone === 'heading' ? 'header' : props.accessibilityRole} style={[styles.body, styles[tone], style]} />;
}

export function Screen({ children, home = false }: { children: ReactNode; home?: boolean }) {
  return (
    <SafeAreaView edges={home ? ['top', 'left', 'right', 'bottom'] : ['left', 'right', 'bottom']} style={styles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.screenContent}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Button({ title, onPress, secondary = false, disabled = false }: {
  title: string; onPress: () => void; secondary?: boolean; disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button, secondary && styles.secondary, focused && styles.focus, (pressed || disabled) && styles.dim,
      ]}
    >
      <Copy style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Copy>
    </Pressable>
  );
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
  screenContent: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 20, paddingBottom: 36, gap: 16 },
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
});
