import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChefHat, KeyRound, LogOut, RefreshCw, Sun, Moon } from 'lucide-react';
import { Alert, Button, Card, Spinner, TextInput } from '@/components/ui';
import { SetupRequiredPage } from '@/app/guards/SetupRequiredPage';
import { OfflineBanner } from '@/components/pwa/OfflineBanner';
import { tokenFromHash } from '@/features/sharing/api';
import { minutesUntil } from '@/features/sharing/format';
import { supabase } from '@/lib/supabase';
import { toUserMessage } from '@/lib/errors';
import {
  clearCookSession,
  endCookSession,
  fetchCookMenu,
  loadCookSession,
  loadSavedMenu,
  openCookSession,
  saveCookSession,
  saveMenu,
  type CookDay,
  type CookMeal,
  type CookMenu,
  type OpenSessionResult,
} from './api';

const REFRESH_MS = 5 * 60_000;

type Phase =
  | { kind: 'opening' }
  | { kind: 'pin'; attemptsLeft?: number }
  | { kind: 'locked'; until: string }
  | { kind: 'invalid'; reason: 'link' | 'session' | 'missing' }
  | { kind: 'menu'; session: string };

/**
 * `/cook#<token>` — the read-only Cook View. No account: the link token (from the URL fragment,
 * removed from the address bar immediately) plus an optional PIN opens a device session, which
 * is the only thing stored on the phone. There are no editing controls and no write calls.
 */
export default function CookPage() {
  if (!supabase) return <SetupRequiredPage />;
  return <CookView />;
}

function initialPhase(token: string | null): Phase {
  if (token) return { kind: 'opening' };
  const session = loadCookSession();
  return session ? { kind: 'menu', session } : { kind: 'invalid', reason: 'missing' };
}

function CookView() {
  // Read during render (no side effects: React may render more than once before committing);
  // the link token leaves the address bar only after the page has committed.
  const [token] = useState<string | null>(() => tokenFromHash(window.location.hash));
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);
  const [phase, setPhase] = useState<Phase>(() => initialPhase(token));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const apply = useCallback((res: OpenSessionResult) => {
    if (res.status === 'ok') {
      saveCookSession(res.session);
      setPhase({ kind: 'menu', session: res.session });
    } else if (res.status === 'pin_required') {
      setPhase({ kind: 'pin' });
    } else if (res.status === 'wrong_pin') {
      setPhase({ kind: 'pin', attemptsLeft: res.attempts_left });
    } else if (res.status === 'locked') {
      setPhase({ kind: 'locked', until: res.locked_until });
    } else {
      setPhase({ kind: 'invalid', reason: 'link' });
    }
  }, []);

  const open = useCallback(
    async (pin: string | null) => {
      if (!token) return;
      setBusy(true);
      setError(undefined);
      try {
        apply(await openCookSession(token, pin));
      } catch (e) {
        setError(toUserMessage(e));
      } finally {
        setBusy(false);
      }
    },
    [token, apply],
  );

  // Opening a link: try without a PIN first. Links without a PIN open straight away; asking
  // a PIN-protected link without a PIN only reports that one is needed (not a wrong attempt).
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    openCookSession(token, null)
      .then((res) => {
        if (!cancelled) apply(res);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(toUserMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [token, apply]);

  // A new link tapped while this page is already open only changes the hash; start over.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.length > 1) window.location.reload();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const signOut = useCallback(async (session: string) => {
    clearCookSession();
    setPhase({ kind: 'invalid', reason: 'missing' });
    await endCookSession(session).catch(() => undefined);
  }, []);

  return (
    <div className="min-h-dvh bg-cream-50">
      <div className="mx-auto w-full max-w-xl px-4 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <header className="mb-5 flex items-center gap-2.5">
          <div className="grid size-10 place-items-center rounded-xl bg-sage-600 text-white">
            <ChefHat className="size-6" aria-hidden />
          </div>
          <span className="text-xl font-semibold tracking-tight">Cook View</span>
        </header>
        <OfflineBanner className="mb-4" />

        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}

        {phase.kind === 'opening' &&
          (error ? (
            <Button variant="secondary" onClick={() => void open(null)}>
              Try again
            </Button>
          ) : (
            <Spinner label="Opening the menu" />
          ))}
        {phase.kind === 'pin' && (
          <PinForm
            attemptsLeft={phase.attemptsLeft}
            busy={busy}
            onSubmit={(pin) => void open(pin)}
          />
        )}
        {phase.kind === 'locked' && <Locked until={phase.until} onRetry={() => void open(null)} />}
        {phase.kind === 'invalid' && <Invalid reason={phase.reason} />}
        {phase.kind === 'menu' && (
          <MenuScreen
            session={phase.session}
            onInvalid={() => {
              clearCookSession();
              setPhase({ kind: 'invalid', reason: 'session' });
            }}
            onSignOut={() => void signOut(phase.session)}
          />
        )}
      </div>
    </div>
  );
}

function PinForm({
  attemptsLeft,
  busy,
  onSubmit,
}: {
  attemptsLeft?: number;
  busy: boolean;
  onSubmit: (pin: string) => void;
}) {
  const [pin, setPin] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (/^[0-9]{4,8}$/.test(pin)) onSubmit(pin);
  }
  return (
    <Card className="p-5">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <label htmlFor="cook-pin" className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound className="size-5 text-sage-600" aria-hidden /> Enter the PIN
        </label>
        <TextInput
          id="cook-pin"
          value={pin}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          autoFocus
          className="h-14 text-center text-2xl tracking-[0.4em]"
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          aria-describedby={attemptsLeft !== undefined ? 'cook-pin-error' : undefined}
        />
        {attemptsLeft !== undefined && (
          <p id="cook-pin-error" role="alert" className="text-sm font-medium text-danger-700">
            Wrong PIN. {attemptsLeft} {attemptsLeft === 1 ? 'try' : 'tries'} left before the link
            locks for 15 minutes.
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={pin.length < 4}>
          Open menu
        </Button>
      </form>
    </Card>
  );
}

function Locked({ until, onRetry }: { until: string; onRetry: () => void }) {
  const minutes = minutesUntil(until);
  return (
    <Card className="space-y-4 p-5">
      <Alert title="Too many wrong PINs">
        This link is locked for {minutes} more {minutes === 1 ? 'minute' : 'minutes'}. Try again
        later, or ask the household admin to reset the PIN.
      </Alert>
      <Button
        variant="secondary"
        onClick={onRetry}
        icon={<RefreshCw className="size-4" aria-hidden />}
      >
        Try again
      </Button>
    </Card>
  );
}

function Invalid({ reason }: { reason: 'link' | 'session' | 'missing' }) {
  const text =
    reason === 'missing'
      ? 'Open the Cook View link you were sent to see the menu.'
      : reason === 'link'
        ? 'This Cook View link is not valid. It may have been switched off or expired. Ask the household for a new link.'
        : 'This Cook View has been switched off or has expired. Ask the household for a new link.';
  return (
    <Card className="p-5">
      <Alert title={reason === 'missing' ? 'No menu open on this phone' : 'Link not working'}>
        {text}
      </Alert>
    </Card>
  );
}

const STATUS_TEXT: Record<Exclude<CookMeal['status'], 'planned' | 'special'>, string> = {
  unplanned: 'Not planned yet',
  not_final: 'Menu not final yet',
  cook_holiday: 'Cook Holiday',
  outside_food: 'Eating out · no cooking',
  skipped: 'Skipped · no cooking',
  fasting: 'Fasting · no cooking',
};

function formatDay(date: string, today: string): string {
  const label = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${date}T00:00:00Z`));
  if (date === today) return `Today · ${label}`;
  const next = new Date(`${today}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  if (date === next.toISOString().slice(0, 10)) return `Tomorrow · ${label}`;
  return label;
}

function MenuScreen({
  session,
  onInvalid,
  onSignOut,
}: {
  session: string;
  onInvalid: () => void;
  onSignOut: () => void;
}) {
  const [saved] = useState(() => loadSavedMenu(session));
  const menu = useQuery({
    queryKey: ['cook-menu', session],
    queryFn: async () => {
      const result = await fetchCookMenu(session);
      if (result.status === 'ok') saveMenu(session, result);
      return result;
    },
    // Offline: start from the last menu this phone loaded, then refresh when possible.
    initialData: saved?.menu,
    initialDataUpdatedAt: saved?.savedAt,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    refetchIntervalInBackground: false,
    staleTime: 0,
  });

  const invalid = menu.data?.status === 'invalid';
  useEffect(() => {
    if (invalid) onInvalid();
  }, [invalid, onInvalid]);

  if (menu.isPending) return <Spinner label="Loading the menu" />;
  if (menu.error && !menu.data) {
    return (
      <Card className="space-y-4 p-5">
        <Alert>{toUserMessage(menu.error)}</Alert>
        <Button variant="secondary" onClick={() => void menu.refetch()}>
          Try again
        </Button>
      </Card>
    );
  }
  if (!menu.data || menu.data.status !== 'ok') return null;
  const data: CookMenu = menu.data;
  const updatedAt = new Date(menu.dataUpdatedAt);
  const sameDay = updatedAt.toDateString() === new Date().toDateString();
  const updated = new Intl.DateTimeFormat('en-IN', {
    ...(sameDay ? {} : { day: 'numeric', month: 'short' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(updatedAt);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{data.household_name}</h1>
        <p className="text-sm text-ink-muted">Read-only menu · {data.label}</p>
      </div>
      {menu.error && <Alert>Couldn’t refresh. Showing the menu from {updated}.</Alert>}
      {data.days.map((day) => (
        <DayCard key={day.date} day={day} today={data.today} />
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-200 pt-4 text-sm text-ink-muted">
        <span>Updated {updated}</span>
        <span className="flex gap-1">
          <Button
            size="sm"
            variant="secondary"
            loading={menu.isFetching}
            icon={<RefreshCw className="size-4" aria-hidden />}
            onClick={() => void menu.refetch()}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<LogOut className="size-4" aria-hidden />}
            onClick={onSignOut}
          >
            Close on this phone
          </Button>
        </span>
      </div>
    </div>
  );
}

function DayCard({ day, today }: { day: CookDay; today: string }) {
  return (
    <section aria-label={formatDay(day.date, today)}>
      <h2 className="mb-2 text-lg font-semibold">{formatDay(day.date, today)}</h2>
      <div className="space-y-3">
        {day.meals.map((meal) => (
          <MealCard key={meal.slot} meal={meal} />
        ))}
      </div>
    </section>
  );
}

function MealCard({ meal }: { meal: CookMeal }) {
  const Icon = meal.slot === 'lunch' ? Sun : Moon;
  const cooking = meal.status === 'planned' || meal.status === 'special';
  const main = meal.items.filter((i) => i.role === 'primary');
  const sides = meal.items.filter((i) => i.role === 'accompaniment');
  const dinner = meal.items.filter((i) => i.role === 'dinner_dish');
  return (
    <Card className="p-4">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold tracking-wide text-ink-muted uppercase">
        <Icon className="size-4" aria-hidden />
        {meal.slot === 'lunch' ? 'Lunch' : 'Dinner'}
        {meal.status === 'special' && (
          <span className="rounded-full bg-plum-50 px-2 py-0.5 text-xs text-plum-700 normal-case">
            Special
          </span>
        )}
      </h3>
      {cooking ? (
        meal.items.length === 0 ? (
          <p className="text-lg">No dishes listed</p>
        ) : (
          <ul className="space-y-2">
            {[...main, ...dinner].map((i, n) => (
              <Dish key={`m${n}`} name={i.name} notes={i.prep_notes} strong />
            ))}
            {sides.length > 0 && (
              <li className="text-lg">
                <span className="text-ink-muted">With </span>
                {sides.map((s) => s.name).join(', ')}
                {sides.some((s) => s.prep_notes) && (
                  <ul className="mt-1 space-y-1">
                    {sides
                      .filter((s) => s.prep_notes)
                      .map((s, n) => (
                        <li key={n} className="text-sm text-ink-muted">
                          {s.name}: {s.prep_notes}
                        </li>
                      ))}
                  </ul>
                )}
              </li>
            )}
          </ul>
        )
      ) : (
        <p
          className={
            meal.status === 'cook_holiday' ? 'text-xl font-semibold text-saffron-700' : 'text-lg'
          }
        >
          {STATUS_TEXT[meal.status as keyof typeof STATUS_TEXT]}
        </p>
      )}
      {meal.notes && (
        <p className="mt-3 rounded-lg bg-saffron-50 px-3 py-2 text-base text-saffron-800">
          <span className="font-medium">Note: </span>
          {meal.notes}
        </p>
      )}
    </Card>
  );
}

function Dish({ name, notes, strong }: { name: string; notes: string | null; strong?: boolean }) {
  return (
    <li>
      <span className={strong ? 'text-xl font-semibold' : 'text-lg'}>{name}</span>
      {notes && <p className="text-sm whitespace-pre-line text-ink-muted">{notes}</p>}
    </li>
  );
}
