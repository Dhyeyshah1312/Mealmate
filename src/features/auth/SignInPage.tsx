import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { ArrowLeft, Mail } from 'lucide-react';
import { Alert, Button, Card, Field, TextInput } from '@/components/ui';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { toUserMessage } from '@/lib/errors';
import { requireSupabase } from '@/lib/supabase';
import { useAuth } from './auth-context';
import { safeNextPath } from './redirect';

// Plain checks (no zod) keep the sign-in page light. The server validates again.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE = /^\d{6,10}$/;
const RESEND_SECONDS = 60;

export default function SignInPage() {
  const { state } = useAuth();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (state.status === 'signed-in') return <Navigate to={next} replace />;

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    const address = email.trim();
    if (!EMAIL.test(address)) {
      setFieldError('Enter a valid email address');
      return;
    }
    setFieldError(undefined);
    setError(undefined);
    setBusy(true);
    try {
      const { error: otpError } = await requireSupabase().auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}${next}`,
        },
      });
      if (otpError) throw otpError;
      setEmail(address);
      setStep('code');
      setCooldown(RESEND_SECONDS);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    const token = code.trim();
    if (!CODE.test(token)) {
      setFieldError('Enter the code from the email');
      return;
    }
    setFieldError(undefined);
    setError(undefined);
    setBusy(true);
    try {
      const { error: verifyError } = await requireSupabase().auth.verifyOtp({
        email,
        token,
        type: 'email',
      });
      if (verifyError) throw verifyError;
      // AuthProvider picks up the new session and this page redirects.
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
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
        {step === 'email' ? (
          <form onSubmit={sendCode} noValidate className="space-y-4">
            <div>
              <h2 className="text-2xl font-extrabold">Sign in</h2>
              <p className="mt-1 text-sm text-ink-muted">
                We'll email you a sign-in link and code. No password needed.
              </p>
            </div>
            <Field label="Email address" error={fieldError}>
              {(props) => (
                <TextInput
                  {...props}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              )}
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={busy}
              icon={<Mail className="size-4" aria-hidden />}
            >
              Email me a sign-in code
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyCode} noValidate className="space-y-4">
            <div>
              <h2 className="text-2xl font-extrabold">Check your email</h2>
              <p className="mt-1 text-sm text-ink-muted">
                We sent a message to <strong className="text-ink">{email}</strong>. Tap the link in
                it, or enter the code below.
              </p>
            </div>
            <Field label="Sign-in code" error={fieldError}>
              {(props) => (
                <TextInput
                  {...props}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={10}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  className="h-14 text-center font-display text-2xl font-bold tracking-[0.4em]"
                />
              )}
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              Sign in
            </Button>
            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                className="inline-flex items-center gap-1 text-ink-muted hover:text-ink"
                onClick={() => {
                  setStep('email');
                  setCode('');
                  setError(undefined);
                  setFieldError(undefined);
                }}
              >
                <ArrowLeft className="size-4" aria-hidden /> Different email
              </button>
              <button
                type="button"
                className="font-medium text-brand-700 disabled:text-ink-subtle"
                disabled={cooldown > 0 || busy}
                onClick={() => sendCode()}
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}
      </Card>
      <p className="mt-6 text-center text-xs text-ink-subtle">
        Your household&rsquo;s data stays private to its members.
      </p>
    </AuthLayout>
  );
}
