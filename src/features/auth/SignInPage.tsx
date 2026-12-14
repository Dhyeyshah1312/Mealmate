import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { ChefHat, User } from 'lucide-react';
import { Alert, Card } from '@/components/ui';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { toUserMessage } from '@/lib/errors';
import { requireSupabase } from '@/lib/supabase';
import { useAuth } from './auth-context';
import { safeNextPath } from './redirect';

const PROFILES = [
  { name: 'Dhyey', email: 'dhyey@mealmate.app', role: 'member' as const },
  { name: 'Prasham', email: 'prasham@mealmate.app', role: 'member' as const },
  { name: 'Smit', email: 'smit@mealmate.app', role: 'member' as const },
  { name: 'Harsh', email: 'harsh@mealmate.app', role: 'member' as const },
  { name: 'Hitesh Bhai', email: 'hitesh@mealmate.app', role: 'cook' as const },
];

const PASSWORD = 'mealmate2026';

export default function SignInPage() {
  const { state } = useAuth();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);

  if (state.status === 'signed-in') return <Navigate to={next} replace />;

  async function signIn(profile: (typeof PROFILES)[number]) {
    setError(undefined);
    setBusy(profile.name);
    try {
      const sb = requireSupabase();
      const { error: signInError } = await sb.auth.signInWithPassword({
        email: profile.email,
        password: PASSWORD,
      });
      if (signInError?.message?.includes('Invalid login credentials')) {
        const { error: signUpError } = await sb.auth.signUp({
          email: profile.email,
          password: PASSWORD,
          options: { data: { display_name: profile.name, household_role: profile.role } },
        });
        if (signUpError) throw signUpError;
      } else if (signInError) {
        throw signInError;
      }
    } catch (e) {
      setError(toUserMessage(e));
      setBusy(null);
    }
  }

  return (
    <AuthLayout>
      <div className="mb-8">
        <p className="text-[11px] font-semibold tracking-[0.2em] text-ink-subtle uppercase">
          Welcome to
        </p>
        <h1 className="mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl">
          Meal<span className="editorial font-normal text-brand-600">Mate</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-muted">Meals, kitchen and calendar for your home</p>
      </div>

      <Card className="p-6 sm:p-7">
        <div className="mb-5">
          <h2 className="text-2xl font-extrabold">Who&rsquo;s here?</h2>
          <p className="mt-1 text-sm text-ink-muted">Pick your profile to continue.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {PROFILES.map((profile) => (
            <button
              key={profile.name}
              disabled={busy !== null}
              onClick={() => signIn(profile)}
              className="flex flex-col items-center gap-2 rounded-2xl border border-cream-200 bg-cream-50 p-4 transition-all hover:border-brand-500 hover:bg-brand-50 disabled:opacity-50"
            >
              <span className="grid size-12 place-items-center rounded-full bg-ink text-cream-50">
                {profile.role === 'cook' ? (
                  <ChefHat className="size-5" />
                ) : (
                  <User className="size-5" />
                )}
              </span>
              <span className="text-sm font-semibold">{profile.name}</span>
              {profile.role === 'cook' && (
                <span className="text-[11px] text-ink-muted">Cook</span>
              )}
              {busy === profile.name && (
                <span className="text-[11px] text-brand-600">Signing in…</span>
              )}
            </button>
          ))}
        </div>

        {error && (
          <Alert className="mt-4">{error}</Alert>
        )}
      </Card>
      <p className="mt-6 text-center text-xs text-ink-subtle">
        Your household&rsquo;s data stays private to its members.
      </p>
    </AuthLayout>
  );
}
