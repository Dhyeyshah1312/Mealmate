import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { clearCachedData } from '@/lib/pwa';
import { supabase } from '@/lib/supabase';
import { AuthContext, type AuthState } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>(() =>
    supabase ? { status: 'loading' } : { status: 'unconfigured' },
  );

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setState(
        data.session
          ? { status: 'signed-in', session: data.session, user: data.session.user }
          : { status: 'signed-out' },
      );
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session) {
        setState({ status: 'signed-in', session, user: session.user });
      } else {
        setState({ status: 'signed-out' });
      }
      // Never show one account's cached data to another.
      if (event === 'SIGNED_OUT') queryClient.clear();
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  const api = useMemo(
    () => ({
      state,
      signOut: async () => {
        await supabase?.auth.signOut();
        queryClient.clear();
        // The offline copy of household data must not outlive the session (shared devices).
        await clearCachedData();
      },
    }),
    [state, queryClient],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}
