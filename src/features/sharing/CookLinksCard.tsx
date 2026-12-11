import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChefHat, KeyRound, Lock, Plus } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  SelectInput,
  Spinner,
  TextInput,
  useToast,
} from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-context';
import { toUserMessage } from '@/lib/errors';
import {
  cookUrl,
  createCookLink,
  deleteCookLink,
  fetchCookLinks,
  revokeCookLink,
  setCookLinkPin,
  sharingKeys,
  updateCookLink,
  type CookLink,
} from './api';
import { formatInTimeZone, pinError } from './format';
import { ConfirmButton, OneTimeLink } from './shared';

const DAY_OPTIONS = [
  { value: 0, label: 'Today only' },
  { value: 1, label: 'Today and tomorrow' },
  { value: 2, label: 'Today + 2 days' },
  { value: 3, label: 'Today + 3 days' },
  { value: 7, label: 'Today + 7 days' },
];

function dayLabel(days: number): string {
  return DAY_OPTIONS.find((o) => o.value === days)?.label ?? `Today + ${days} days`;
}

function NewLinkForm({
  onCreated,
  onCancel,
}: {
  onCreated: (token: string) => void;
  onCancel: () => void;
}) {
  const { household } = useCurrentHousehold();
  const toast = useToast();
  const [label, setLabel] = useState('Kitchen phone');
  const [pin, setPin] = useState('');
  const [days, setDays] = useState(1);
  const [notes, setNotes] = useState(true);
  const [errors, setErrors] = useState<{ label?: string; pin?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = label.trim();
    const next = {
      label: trimmed.length < 1 || trimmed.length > 40 ? 'Use 1–40 characters' : undefined,
      pin: pinError(pin) ?? undefined,
    };
    setErrors(next);
    if (next.label || next.pin) return;
    setBusy(true);
    try {
      const res = await createCookLink(household.id, {
        label: trimmed,
        pin: pin === '' ? null : pin,
        upcomingDays: days,
        showPrepNotes: notes,
        expiresAt: null,
      });
      onCreated(res.token);
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-cream-300 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name for this link" error={errors.label}>
          {(p) => (
            <TextInput
              {...p}
              value={label}
              maxLength={40}
              onChange={(e) => setLabel(e.target.value)}
            />
          )}
        </Field>
        <Field label="PIN (optional)" hint="4–8 digits. Recommended." error={errors.pin}>
          {(p) => (
            <TextInput
              {...p}
              value={pin}
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            />
          )}
        </Field>
        <Field label="Days shown">
          {(p) => (
            <SelectInput {...p} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {DAY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <label className="flex items-center gap-3 self-end pb-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-brand-600"
            checked={notes}
            onChange={(e) => setNotes(e.target.checked)}
          />
          Show dish prep notes
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" loading={busy}>
          Create link
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function PinEditor({ link, onDone }: { link: CookLink; onDone: () => void }) {
  const toast = useToast();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(value: string | null) {
    if (value !== null) {
      const err = pinError(value) ?? (value === '' ? 'Enter a PIN' : null);
      if (err) {
        setError(err);
        return;
      }
    }
    setBusy(true);
    try {
      await setCookLinkPin(link.id, value);
      toast.show({
        title: value === null ? 'PIN removed' : 'PIN saved. Devices must enter the new PIN.',
        tone: 'success',
      });
      onDone();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <Field label={link.has_pin ? 'New PIN' : 'PIN'} error={error} className="w-40">
        {(p) => (
          <TextInput
            {...p}
            value={pin}
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        )}
      </Field>
      <Button size="sm" loading={busy} onClick={() => void save(pin)}>
        Save PIN
      </Button>
      {link.has_pin && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save(null)}>
          Remove PIN
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={busy} onClick={onDone}>
        Cancel
      </Button>
    </div>
  );
}

function LinkRow({ link }: { link: CookLink }) {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editingPin, setEditingPin] = useState(false);
  const [busy, setBusy] = useState<'revoke' | 'delete' | 'days' | null>(null);
  const tz = household.timezone;
  const revoked = link.revoked_at !== null;
  const expired = !revoked && link.expires_at !== null && new Date(link.expires_at) <= new Date();
  const locked = !revoked && link.locked_until !== null && new Date(link.locked_until) > new Date();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: sharingKeys.cookLinks(household.id) });

  async function run(kind: 'revoke' | 'delete' | 'days', fn: () => Promise<void>, done: string) {
    setBusy(kind);
    try {
      await fn();
      await invalidate();
      toast.show({ title: done, tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{link.label}</span>
        {revoked ? (
          <Badge tone="danger">Revoked</Badge>
        ) : expired ? (
          <Badge tone="amber">Expired</Badge>
        ) : (
          <Badge tone="sage">Active</Badge>
        )}
        {link.has_pin && !revoked && (
          <Badge tone="neutral">
            <KeyRound className="size-3" aria-hidden /> PIN
          </Badge>
        )}
        {locked && (
          <Badge tone="amber">
            <Lock className="size-3" aria-hidden /> Locked
          </Badge>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        {dayLabel(link.upcoming_days)} ·{' '}
        {link.show_prep_notes ? 'with prep notes' : 'no prep notes'} ·{' '}
        {link.last_used_at
          ? `last used ${formatInTimeZone(link.last_used_at, tz)}`
          : 'not used yet'}
        {revoked && link.revoked_at && ` · revoked ${formatInTimeZone(link.revoked_at, tz)}`}
        {locked &&
          link.locked_until &&
          ` · locked until ${formatInTimeZone(link.locked_until, tz)}`}
      </p>
      {!revoked && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <SelectInput
            aria-label={`Days shown for ${link.label}`}
            className="h-8 w-auto py-0 text-sm"
            value={link.upcoming_days}
            disabled={busy !== null}
            onChange={(e) =>
              void run(
                'days',
                () =>
                  updateCookLink(link.id, {
                    label: link.label,
                    upcomingDays: Number(e.target.value),
                    showPrepNotes: link.show_prep_notes,
                    expiresAt: link.expires_at,
                  }),
                'Saved',
              )
            }
          >
            {DAY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectInput>
          <Button
            size="sm"
            variant="ghost"
            icon={<KeyRound className="size-4" aria-hidden />}
            onClick={() => setEditingPin((v) => !v)}
          >
            {link.has_pin ? (locked ? 'Reset PIN' : 'Change PIN') : 'Add PIN'}
          </Button>
          <ConfirmButton
            label="Revoke"
            ariaLabel={`Revoke ${link.label}`}
            confirmLabel="Revoke link"
            busy={busy === 'revoke'}
            onConfirm={() =>
              void run(
                'revoke',
                () => revokeCookLink(link.id),
                'Link revoked. It stopped working on every device.',
              )
            }
          />
        </div>
      )}
      {revoked && (
        <div className="mt-1">
          <ConfirmButton
            label="Delete"
            ariaLabel={`Delete ${link.label}`}
            confirmLabel="Delete"
            busy={busy === 'delete'}
            onConfirm={() => void run('delete', () => deleteCookLink(link.id), 'Deleted')}
          />
        </div>
      )}
      {editingPin && !revoked && (
        <PinEditor
          link={link}
          onDone={() => {
            setEditingPin(false);
            void invalidate();
          }}
        />
      )}
    </li>
  );
}

export function CookLinksCard() {
  const { household, isAdmin } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const links = useQuery({
    queryKey: sharingKeys.cookLinks(household.id),
    queryFn: () => fetchCookLinks(household.id),
    enabled: isAdmin,
  });

  return (
    <Card>
      <CardHeader
        icon={<ChefHat className="size-5" aria-hidden />}
        title="Cook View"
        subtitle={
          isAdmin
            ? 'A read-only link for your cook: today’s lunch and dinner, notes and prep notes. No account needed.'
            : 'Only a household admin can create or revoke Cook View links.'
        }
      />
      {isAdmin && (
        <CardBody className="space-y-3">
          {createdToken ? (
            <OneTimeLink
              title="Cook View link"
              url={cookUrl(createdToken)}
              onDone={() => setCreatedToken(null)}
            >
              Open it on the cook’s phone and add it to the home screen. You can revoke it here at
              any time.
            </OneTimeLink>
          ) : adding ? (
            <NewLinkForm
              onCancel={() => setAdding(false)}
              onCreated={(token) => {
                setAdding(false);
                setCreatedToken(token);
                void queryClient.invalidateQueries({
                  queryKey: sharingKeys.cookLinks(household.id),
                });
              }}
            />
          ) : (
            <Button
              variant="secondary"
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => setAdding(true)}
            >
              New Cook View link
            </Button>
          )}
          {links.isPending ? (
            <Spinner label="Loading Cook View links" />
          ) : links.error ? (
            <Alert>{toUserMessage(links.error)}</Alert>
          ) : links.data.length > 0 ? (
            <ul className="divide-y divide-cream-200" aria-label="Cook View links">
              {links.data.map((l) => (
                <LinkRow key={l.id} link={l} />
              ))}
            </ul>
          ) : null}
        </CardBody>
      )}
    </Card>
  );
}
