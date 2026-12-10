import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Home } from 'lucide-react';
import { Card } from '@/components/ui';
import { BRAND } from '@/app/navigation';
import { createHousehold } from './api';
import { HouseholdForm } from './HouseholdForm';
import { DEFAULT_FORM_VALUES } from './schema';
import { useHouseholdApi } from './household-context';

export default function OnboardingPage() {
  const { state, refresh } = useHouseholdApi();
  const navigate = useNavigate();
  const hasHousehold = state.status === 'ready' && state.current !== null;
  const BrandIcon = BRAND.icon;

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-10">
      {hasHousehold ? (
        <Link
          to="/settings"
          className="mb-6 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to settings
        </Link>
      ) : (
        <div className="mb-6 flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-sage-600 text-white">
            <BrandIcon className="size-5" aria-hidden />
          </div>
          <span className="text-lg font-semibold tracking-tight">{BRAND.name}</span>
        </div>
      )}

      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Home className="size-6 text-sage-600" aria-hidden />
          {hasHousehold ? 'Create another household' : 'Set up your household'}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          You'll be its admin. Family members and your cook can be invited later.
        </p>
      </div>

      <Card className="p-5 sm:p-6">
        <HouseholdForm
          initial={DEFAULT_FORM_VALUES}
          submitLabel="Create household"
          onSubmit={async (data) => {
            await createHousehold(data);
            await refresh();
            navigate('/', { replace: true });
          }}
        />
      </Card>
    </div>
  );
}
