import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ListChecks, Plus, Trash2 } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  SelectInput,
  TextInput,
  useToast,
} from '@/components/ui';
import { HOLIDAY_TYPES } from '@/domain/calendar/holidays';
import type { Paksha } from '@/domain/calendar/tithi';
import { STATUS_INFO, type MealSlot, type MealStatus } from '@/domain/meals';
import {
  describeRule,
  HOLIDAY_TYPE_LABEL,
  PARVA_LABEL,
  RULE_STATUSES,
  WEEKDAY_LABEL,
  type Parva,
  type RuleEffect,
  type RuleTarget,
  type RuleTrigger,
} from '@/domain/rules';
import type { HolidayType } from '@/domain/calendar/holidays';
import { useCurrentHousehold } from '@/features/household/household-context';
import { useCatalogue } from '@/features/inventory/hooks';
import { toUserMessage } from '@/lib/errors';
import { createRule, deleteRule, ruleKeys, updateRule, type RuleInput } from './api';
import { useRules } from './hooks';

/** Household meal rules: none are preloaded; only admins change them (M8). */
export function MealRulesCard() {
  const { household, isAdmin } = useCurrentHousehold();
  const rules = useRules();
  const catalogue = useCatalogue();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const c = catalogue.data;
  const names = {
    tag: (id: string) => c?.tags.find((t) => t.id === id)?.name,
    category: (id: string) => c?.categories.find((x) => x.id === id)?.name,
    dish: (id: string) => c?.dishes.find((d) => d.id === id)?.name,
    status: (s: MealStatus) => STATUS_INFO[s].label,
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: ruleKeys.all(household.id) });

  async function run(key: string, action: () => Promise<void>, done: string) {
    setBusy(key);
    try {
      await action();
      await refresh();
      toast.show({ title: done, tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<ListChecks className="size-5" aria-hidden />}
        title="Meal rules"
        subtitle="Rules guide Smart Suggestions, e.g. on Chovdas never suggest dishes tagged Paneer. None are set up for you."
      />
      <CardBody className="space-y-4">
        {rules.isPending ? (
          <p className="text-sm text-ink-subtle">Loading…</p>
        ) : rules.data?.length === 0 ? (
          <p className="text-sm text-ink-muted" data-testid="rules-empty">
            No rules yet.
          </p>
        ) : (
          <ul className="divide-y divide-cream-200" data-testid="rules">
            {rules.data?.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{r.name}</span>
                  {!r.is_active && (
                    <Badge tone="neutral" className="ml-2">
                      Off
                    </Badge>
                  )}
                  <span className="block text-ink-muted">{describeRule(r, names)}</span>
                </span>
                {isAdmin && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busy === `toggle-${r.id}`}
                      onClick={() =>
                        void run(
                          `toggle-${r.id}`,
                          () => updateRule(r.id, { is_active: !r.is_active }),
                          r.is_active ? 'Rule turned off' : 'Rule turned on',
                        )
                      }
                    >
                      {r.is_active ? 'Turn off' : 'Turn on'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete rule ${r.name}`}
                      loading={busy === `delete-${r.id}`}
                      onClick={() =>
                        void run(`delete-${r.id}`, () => deleteRule(r.id), 'Rule deleted')
                      }
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {isAdmin ? (
          adding ? (
            <RuleForm
              onCancel={() => setAdding(false)}
              onSave={async (rule) => {
                await createRule(household.id, rule);
                await refresh();
                toast.show({ title: 'Rule added', tone: 'success' });
                setAdding(false);
              }}
            />
          ) : (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden />
              Add a rule
            </Button>
          )
        ) : (
          <p className="text-sm text-ink-muted">Only an admin can change meal rules.</p>
        )}
      </CardBody>
    </Card>
  );
}

function RuleForm({
  onSave,
  onCancel,
}: {
  onSave: (rule: RuleInput) => Promise<void>;
  onCancel: () => void;
}) {
  const catalogue = useCatalogue();
  const c = catalogue.data;
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<RuleTrigger>('jain_parva');
  const [parva, setParva] = useState<Parva>('chovdas');
  const [paksha, setPaksha] = useState<Paksha | ''>('');
  const [weekday, setWeekday] = useState(1);
  const [eventType, setEventType] = useState<HolidayType>('festival');
  const [slot, setSlot] = useState<MealSlot | ''>('');
  const [effect, setEffect] = useState<RuleEffect>('exclude');
  const [targetType, setTargetType] = useState<RuleTarget>('tag');
  const [targetId, setTargetId] = useState('');
  const [status, setStatus] = useState<MealStatus>('fasting');
  const [weight, setWeight] = useState(2);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const targets =
    targetType === 'tag'
      ? (c?.tags ?? []).map((t) => ({ id: t.id, name: t.name }))
      : targetType === 'category'
        ? (c?.categories ?? [])
            .filter((x) => !x.is_archived)
            .map((x) => ({ id: x.id, name: x.name }))
        : (c?.dishes ?? [])
            .filter((d) => !d.is_archived)
            .map((d) => ({ id: d.id, name: d.name }))
            .sort((a, b) => a.name.localeCompare(b.name));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setError('Give the rule a name (1–60 characters)');
      return;
    }
    if (effect !== 'set_status' && !targetId) {
      setError('Choose what the rule applies to');
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      await onSave({
        name: trimmed,
        is_active: true,
        trigger,
        parva: trigger === 'jain_parva' ? parva : null,
        paksha: trigger === 'jain_parva' && paksha ? paksha : null,
        weekday: trigger === 'weekday' ? weekday : null,
        event_type: trigger === 'calendar_event' ? eventType : null,
        slot: slot || null,
        effect,
        target_type: effect === 'set_status' ? null : targetType,
        target_tag_id: effect !== 'set_status' && targetType === 'tag' ? targetId : null,
        target_category_id: effect !== 'set_status' && targetType === 'category' ? targetId : null,
        target_dish_id: effect !== 'set_status' && targetType === 'dish' ? targetId : null,
        status_value: effect === 'set_status' ? status : null,
        weight: effect === 'prefer' ? weight : 2,
      });
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-3 rounded-xl border border-cream-300 p-3"
      aria-label="New meal rule"
    >
      <Field label="Rule name">
        {(p) => (
          <TextInput {...p} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <div className="flex flex-wrap gap-3">
        <Field label="When" className="w-48">
          {(p) => (
            <SelectInput
              {...p}
              value={trigger}
              onChange={(e) => setTrigger(e.target.value as RuleTrigger)}
            >
              <option value="jain_parva">Jain parva</option>
              <option value="weekday">Weekday</option>
              <option value="calendar_event">Holiday type</option>
              <option value="always">Always</option>
            </SelectInput>
          )}
        </Field>
        {trigger === 'jain_parva' && (
          <>
            <Field label="Parva" className="w-36">
              {(p) => (
                <SelectInput
                  {...p}
                  value={parva}
                  onChange={(e) => setParva(e.target.value as Parva)}
                >
                  {(Object.keys(PARVA_LABEL) as Parva[]).map((x) => (
                    <option key={x} value={x}>
                      {PARVA_LABEL[x]}
                    </option>
                  ))}
                </SelectInput>
              )}
            </Field>
            <Field label="Paksha" className="w-36">
              {(p) => (
                <SelectInput
                  {...p}
                  value={paksha}
                  onChange={(e) => setPaksha(e.target.value as Paksha | '')}
                >
                  <option value="">Sud and Vad</option>
                  <option value="sud">Sud only</option>
                  <option value="vad">Vad only</option>
                </SelectInput>
              )}
            </Field>
          </>
        )}
        {trigger === 'weekday' && (
          <Field label="Day" className="w-40">
            {(p) => (
              <SelectInput
                {...p}
                value={weekday}
                onChange={(e) => setWeekday(Number(e.target.value))}
              >
                {WEEKDAY_LABEL.map((w, i) => (
                  <option key={w} value={i}>
                    {w}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        )}
        {trigger === 'calendar_event' && (
          <Field label="Holiday type" className="w-56">
            {(p) => (
              <SelectInput
                {...p}
                value={eventType}
                onChange={(e) => setEventType(e.target.value as HolidayType)}
              >
                {HOLIDAY_TYPES.map((h) => (
                  <option key={h} value={h}>
                    {HOLIDAY_TYPE_LABEL[h]}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        )}
        <Field label="Meal" className="w-36">
          {(p) => (
            <SelectInput
              {...p}
              value={slot}
              onChange={(e) => setSlot(e.target.value as MealSlot | '')}
            >
              <option value="">Lunch and dinner</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
            </SelectInput>
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label="Then" className="w-48">
          {(p) => (
            <SelectInput
              {...p}
              value={effect}
              onChange={(e) => setEffect(e.target.value as RuleEffect)}
            >
              <option value="exclude">Never suggest</option>
              <option value="prefer">Prefer</option>
              <option value="set_status">Set the meal to</option>
            </SelectInput>
          )}
        </Field>
        {effect === 'set_status' ? (
          <Field label="Status" className="w-48">
            {(p) => (
              <SelectInput
                {...p}
                value={status}
                onChange={(e) => setStatus(e.target.value as MealStatus)}
              >
                {RULE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_INFO[s].label}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        ) : (
          <>
            <Field label="Applies to" className="w-36">
              {(p) => (
                <SelectInput
                  {...p}
                  value={targetType}
                  onChange={(e) => {
                    setTargetType(e.target.value as RuleTarget);
                    setTargetId('');
                  }}
                >
                  <option value="tag">Tag</option>
                  <option value="category">Category</option>
                  <option value="dish">Dish</option>
                </SelectInput>
              )}
            </Field>
            <Field
              label={targetType === 'tag' ? 'Tag' : targetType === 'category' ? 'Category' : 'Dish'}
              className="w-56"
            >
              {(p) => (
                <SelectInput {...p} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                  <option value="">Choose…</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </SelectInput>
              )}
            </Field>
            {effect === 'prefer' && (
              <Field label="Strength" className="w-32">
                {(p) => (
                  <SelectInput
                    {...p}
                    value={weight}
                    onChange={(e) => setWeight(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5].map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </SelectInput>
                )}
              </Field>
            )}
          </>
        )}
      </div>
      {error && <Alert title={error} />}
      <div className="flex gap-2">
        <Button type="submit" loading={busy}>
          Save rule
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
