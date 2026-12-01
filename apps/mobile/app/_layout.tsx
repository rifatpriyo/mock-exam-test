import { NotoSansBengali_400Regular, NotoSansBengali_600SemiBold, NotoSansBengali_700Bold } from '@expo-google-fonts/noto-sans-bengali';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SessionProvider } from '../lib/session';
import { color, fonts } from '../lib/ui';

export default function Layout() {
  const [loaded, error] = useFonts({ NotoSansBengali_400Regular, NotoSansBengali_600SemiBold, NotoSansBengali_700Bold });
  if (!loaded && !error) {
    return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: color.paper }}><ActivityIndicator color={color.accent} /></View>;
  }
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: color.paper },
        headerTintColor: color.accent,
        headerTitleStyle: { fontFamily: loaded ? fonts.semibold : undefined },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: color.paper },
      }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="account" options={{ title: 'অ্যাকাউন্ট' }} />
        <Stack.Screen name="practice" options={{ title: 'অনুশীলন' }} />
        <Stack.Screen name="mocks" options={{ title: 'মক পরীক্ষা' }} />
        <Stack.Screen name="attempt/[id]" options={{ title: 'পরীক্ষা' }} />
        <Stack.Screen name="review/[id]" options={{ title: 'উত্তর পর্যালোচনা' }} />
        <Stack.Screen name="progress" options={{ title: 'অগ্রগতি' }} />
      </Stack>
    </SessionProvider>
  );
}
