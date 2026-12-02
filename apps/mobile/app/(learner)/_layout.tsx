import { Tabs } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../../lib/session';
import { color, Copy } from '../../lib/ui';

const labels = { index: 'শুরু', practice: 'অনুশীলন', mocks: 'মক', progress: 'অগ্রগতি' } as const;

export default function LearnerTabs() {
  const { owner } = useSession();
  const [focused, setFocused] = useState<string>();
  return (
    <Tabs backBehavior="history" screenOptions={{ headerShown: false }} tabBar={({ state, emitter, navigateToTab }) => (
      <SafeAreaView edges={['bottom', 'left', 'right']} style={owner ? bar.shell : bar.signedOut}>
        {!!owner && <View style={bar.items}>{state.routes.map((route, index) => {
          const label = labels[route.name as keyof typeof labels];
          if (!label) return null;
          const selected = state.index === index;
          return <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected }} testID={`tab-${route.name}`}
            onFocus={() => setFocused(route.key)} onBlur={() => setFocused(undefined)}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!selected && !event.defaultPrevented) navigateToTab(route.key);
            }}
            style={({ pressed }) => [bar.tab, selected && bar.selected, focused === route.key && bar.focus, pressed && bar.pressed]}>
            <Copy tone="label" style={bar.label}>{label}</Copy>
          </Pressable>;
        })}</View>}
      </SafeAreaView>
    )}>
      <Tabs.Screen name="index" options={{ title: labels.index }} />
      <Tabs.Screen name="practice" options={{ title: labels.practice }} />
      <Tabs.Screen name="mocks" options={{ title: labels.mocks }} />
      <Tabs.Screen name="progress" options={{ title: labels.progress }} />
    </Tabs>
  );
}

const bar = StyleSheet.create({
  shell: { backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.line },
  signedOut: { backgroundColor: color.paper },
  items: { flexDirection: 'row' },
  tab: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center', paddingHorizontal: 3, paddingVertical: 6,
    borderWidth: 1, borderTopWidth: 3, borderColor: 'transparent' },
  selected: { backgroundColor: color.soft, borderTopColor: color.accent },
  focus: { borderColor: color.ink },
  pressed: { opacity: .7 },
  label: { textAlign: 'center', fontSize: 14 },
});
