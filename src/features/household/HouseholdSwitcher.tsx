import { useId, useState } from 'react';
import { SelectInput, useToast } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { cn } from '@/lib/cn';
import { useCurrentHousehold } from './household-context';

/** Choose the active household (only rendered when the user belongs to several). */
export function HouseholdSwitcher({ compact = false }: { compact?: boolean }) {
  const { household, memberships, switchHousehold } = useCurrentHousehold();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <div className={cn(!compact && 'space-y-1.5')}>
      <label htmlFor={id} className={cn(compact ? 'sr-only' : 'block text-sm font-medium')}>
        Current household
      </label>
      <SelectInput
        id={id}
        value={household.id}
        disabled={busy}
        className={cn(compact && 'h-9 text-sm')}
        onChange={async (e) => {
          setBusy(true);
          try {
            await switchHousehold(e.target.value);
          } catch (err) {
            toast.show({ title: toUserMessage(err), tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
      >
        {memberships.map((m) => (
          <option key={m.household.id} value={m.household.id}>
            {m.household.name}
          </option>
        ))}
      </SelectInput>
    </div>
  );
}
