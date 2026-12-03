import 'react-native-url-polyfill/auto';
import { createClient, processLock, type Session } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const authEmailFlowsEnabled = Constants.expoConfig?.extra?.authEmailFlowsEnabled !== false;
export const auth = url && key ? createClient(url, key, {
  auth: {
    storage: {
      getItem: SecureStore.getItemAsync,
      setItem: SecureStore.setItemAsync,
      removeItem: SecureStore.deleteItemAsync,
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    lock: processLock,
  },
}) : null;

export function recoveryClient() {
  if (!authEmailFlowsEnabled || !url || !key) return null;
  return createClient(url, key, {
    auth: {
      storageKey: 'bangla-mock-prep-recovery',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

type SessionState = { session: Session | null; loading: boolean; owner: string | null; demo: boolean };
const SessionContext = createContext<SessionState>({ session: null, loading: true, owner: null, demo: false });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(auth));
  useEffect(() => {
    if (!auth) return;
    const client = auth;
    const { data: { subscription } } = client.auth.onAuthStateChange((event, current) => {
      setSession(current);
      if (event === 'INITIAL_SESSION') setLoading(false);
    });
    if (AppState.currentState === 'active') void client.auth.startAutoRefresh();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    });
    return () => {
      subscription.unsubscribe();
      listener.remove();
      void client.auth.stopAutoRefresh();
    };
  }, []);

  const demo = !auth;
  return <SessionContext.Provider value={{ session, loading, demo, owner: demo ? 'demo' : session?.user.id ?? null }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
