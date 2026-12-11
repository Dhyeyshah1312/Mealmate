import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Chip,
  SegmentedControl,
  Spinner,
  useToast,
} from '@/components/ui';
import { CONVENTIONS } from '@/domain/calendar/conventions';
import {
  HOLIDAY_TYPE_INFO,
  REGION_LABEL,
  REGION_TYPES,
  type HolidayRegion,
  type HolidayType,
} from '@/domain/calendar/holidays';
import { PAKSHA_LABEL, type Paksha, type SunriseConvention } from '@/domain/calendar/tithi';
import { useCurrentHousehold } from '@/features/household/household-context';
import { householdKeys } from '@/features/household/keys';
import { toUserMessage } from '@/lib/errors';
import { updateCalendarPreferences, updateCookingDays } from './api';
import { usePreferences, useInvalidateCalendar } from './hooks';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PAKSHAS: Paksha[] = ['sud', 'vad'];
const REGIONS: HolidayRegion[] = ['IN', 'IN-GJ'];
const TYPE_ORDER: HolidayType[] = [
  'national',
  'central_gazetted',
  'state_public',
  'optional',
  'festival',
  'bank',
];
const SUNRISE_LABEL: Record<SunriseConvention, string> = {
  upper_limb_refraction: 'Top edge (standard)',
  disc_centre: 'Centre of disc',
};

interface Draft {
  pakshas: Paksha[];
  convention: string;
  sunrise: SunriseConvention;
  cookDays: number[];
  weekStart: number;
  regions: HolidayRegion[];
  types: HolidayType[];
}

function toggle<T>(list: T[], value: T, on: boolean): T[] {
  return on ? [...new Set([...list, value])] : list.filter((x) => x !== value);
}

const sameSet = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Household-wide calendar settings. Admins edit; everyone else sees the same values read-only. */
export function CalendarSettingsCard() {
  const { household, isAdmin, refresh } = useCurrentHousehold();
  const prefs = usePreferences();
  const queryClient = useQueryClient();
  const invalidateCalendar = useInvalidateCalendar();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (prefs.isPending) {
    return (
      <Card>
        <CardBody>
          <Spinner label="Loading calendar settings" />
        </CardBody>
      </Card>
    );
  }
  if (prefs.error || !prefs.data) {
    return (
      <Card>
        <CardBody>
          <Alert>{toUserMessage(prefs.error)}</Alert>
        </CardBody>
      </Card>
    );
  }

  const saved: Draft = {
    pakshas: prefs.data.jain_pakshas as Paksha[],
    convention: prefs.data.jain_convention_code,
    sunrise: prefs.data.sunrise_convention as SunriseConvention,
    cookDays: [...household.cook_holiday_weekdays],
    weekStart: household.week_starts_on,
    regions: prefs.data.holiday_regions as HolidayRegion[],
    types: prefs.data.holiday_types as HolidayType[],
  };
  const v = draft ?? saved;
  const set = (patch: Partial<Draft>) => setDraft({ ...v, ...patch });
  const dirty =
    draft !== null &&
    (!sameSet(v.pakshas, saved.pakshas) ||
      v.convention !== saved.convention ||
      v.sunrise !== saved.sunrise ||
      !sameSet(v.cookDays, saved.cookDays) ||
      v.weekStart !== saved.weekStart ||
      !sameSet(v.regions, saved.regions) ||
      !sameSet(v.types, saved.types));
  const offeredTypes = TYPE_ORDER.filter((t) => v.regions.some((r) => REGION_TYPES[r].includes(t)));
  const disabled = !isAdmin || busy;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (v.pakshas.length === 0) {
      setError('Choose at least one paksha.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await updateCalendarPreferences(household.id, {
        jain_pakshas: PAKSHAS.filter((p) => v.pakshas.includes(p)),
        jain_convention_code: v.convention,
        sunrise_convention: v.sunrise,
        holiday_regions: REGIONS.filter((r) => v.regions.includes(r)),
        holiday_types: TYPE_ORDER.filter((t) => v.types.includes(t)),
      });
      if (!sameSet(v.cookDays, saved.cookDays) || v.weekStart !== saved.weekStart) {
        await updateCookingDays(household.id, {
          cook_holiday_weekdays: [...v.cookDays].sort(),
          week_starts_on: v.weekStart,
        });
        await refresh();
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: householdKeys.preferences(household.id) }),
        invalidateCalendar(),
      ]);
      setDraft(null);
      toast.show({ title: 'Calendar settings saved', tone: 'success' });
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<CalendarDays className="size-5" aria-hidden />}
        title="Calendar & cooking days"
        subtitle={
          isAdmin
            ? 'Shared by everyone in the household.'
            : 'Shared by everyone in the household. Only an admin can change these.'
        }
      />
      <CardBody>
        <form onSubmit={save} className="space-y-5 text-sm" aria-label="Calendar settings">
          <fieldset className="space-y-2">
            <legend className="font-medium">Highlighted Jain tithis</legend>
            <p className="text-ink-muted">
              Only{' '}
              {['Pacham (5)', 'Atham (8)', 'Chovdas (14)'].map((t) => (
                <Badge key={t} tone="saffron" className="mx-0.5">
                  {t}
                </Badge>
              ))}{' '}
              are highlighted. Every other tithi is shown as plain text.
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Pakshas">
              {PAKSHAS.map((p) => (
                <Chip
                  key={p}
                  selected={v.pakshas.includes(p)}
                  disabled={disabled}
                  onSelectedChange={(on) => set({ pakshas: toggle(v.pakshas, p, on) })}
                >
                  {PAKSHA_LABEL[p]} {p === 'sud' ? '(Shukla)' : '(Krishna)'}
                </Chip>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="font-medium">Kshaya / vriddhi convention</legend>
            {CONVENTIONS.map((c) => (
              <label
                key={c.code}
                className={`flex items-start gap-3 ${c.implemented ? '' : 'opacity-60'}`}
              >
                <input
                  type="radio"
                  name="convention"
                  className="mt-0.5 size-4 accent-brand-600"
                  value={c.code}
                  checked={v.convention === c.code}
                  disabled={disabled || !c.implemented}
                  onChange={() => set({ convention: c.code })}
                />
                <span>
                  <span className="font-medium">{c.name}</span>
                  {!c.implemented && (
                    <Badge tone="neutral" className="ml-2">
                      Awaiting family confirmation
                    </Badge>
                  )}
                  <span className="block text-ink-muted">{c.description}</span>
                </span>
              </label>
            ))}
            <p className="text-ink-muted">
              Calculated dates stay <strong>Provisional</strong> until an admin verifies them
              against the printed calendar.
            </p>
          </fieldset>

          <div className="space-y-2">
            <p className="font-medium">Sunrise used for the tithi</p>
            <SegmentedControl<SunriseConvention>
              label="Sunrise used for the tithi"
              disabled={disabled}
              options={(['upper_limb_refraction', 'disc_centre'] as const).map((s) => ({
                value: s,
                label: SUNRISE_LABEL[s],
              }))}
              value={v.sunrise}
              onChange={(s) => set({ sunrise: s })}
            />
            <p className="text-ink-muted">
              Location: {household.location_name ?? 'not set'}
              {household.latitude !== null && household.longitude !== null
                ? ` (${household.latitude}, ${household.longitude})`
                : ''}{' '}
              · {household.timezone}. Change these under Household details above.
            </p>
          </div>

          <fieldset className="space-y-2">
            <legend className="font-medium">Cook Holiday</legend>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cook holiday weekdays">
              {WEEKDAYS.map((d, i) => (
                <Chip
                  key={d}
                  aria-label={WEEKDAY_LONG[i]}
                  selected={v.cookDays.includes(i)}
                  disabled={disabled}
                  onSelectedChange={(on) => set({ cookDays: toggle(v.cookDays, i, on) })}
                >
                  {d}
                </Chip>
              ))}
            </div>
          </fieldset>

          <div className="space-y-2">
            <p className="font-medium">Week starts on</p>
            <SegmentedControl<string>
              label="Week starts on"
              disabled={disabled}
              options={[
                { value: '1', label: 'Monday' },
                { value: '0', label: 'Sunday' },
              ]}
              value={String(v.weekStart)}
              onChange={(s) => set({ weekStart: Number(s) })}
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="font-medium">Holidays to show</legend>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Holiday regions">
              {REGIONS.map((r) => (
                <Chip
                  key={r}
                  selected={v.regions.includes(r)}
                  disabled={disabled}
                  onSelectedChange={(on) => set({ regions: toggle(v.regions, r, on) })}
                >
                  {REGION_LABEL[r]}
                </Chip>
              ))}
            </div>
            <div className="space-y-1.5">
              {offeredTypes.map((t) => (
                <label key={t} className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-brand-600"
                    checked={v.types.includes(t)}
                    disabled={disabled}
                    onChange={(e) => set({ types: toggle(v.types, t, e.target.checked) })}
                  />
                  <span>
                    <span className="font-medium">{HOLIDAY_TYPE_INFO[t].label}</span>
                    <span className="block text-ink-muted">{HOLIDAY_TYPE_INFO[t].hint}</span>
                  </span>
                </label>
              ))}
              {offeredTypes.length === 0 && (
                <p className="text-ink-muted">No region chosen — no holidays will be shown.</p>
              )}
            </div>
          </fieldset>

          {error && <Alert>{error}</Alert>}
          {isAdmin && (
            <div className="flex gap-2">
              <Button type="submit" loading={busy} disabled={!dirty}>
                Save calendar settings
              </Button>
              {dirty && (
                <Button variant="ghost" onClick={() => setDraft(null)} disabled={busy}>
                  Discard changes
                </Button>
              )}
            </div>
          )}
        </form>
      </CardBody>
    </Card>
  );
}
