import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Home } from 'lucide-react';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Card } from '@/components/ui';
import { createHousehold } from './api';
import { HouseholdForm } from './HouseholdForm';
import { DEFAULT_FORM_VALUES } from './schema';
import { useHouseholdApi } from './household-context';

export default function OnboardingPage() {
  const { state, refresh } = useHouseholdApi();
  const navigate = useNavigate();
  const hasHousehold = state.status === 'ready' && state.current !== null;

  return (
    <AuthLayout photo="hero-kitchen">
      {hasHousehold && (
        <Link
          to="/settings"
          className="mb-6 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to settings
        </Link>
      )}

      <div className="mb-6">
        <p className="mb-2 inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-ink-subtle uppercase">
          <Home className="size-4 text-brand-600" aria-hidden /> New household
        </p>
        <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">
          {hasHousehold ? 'Create another household' : 'Set up your household'}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          You'll be its admin. Family members and your cook can be invited later.
        </p>
      </div>

      <Card className="p-5 sm:p-7">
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
    </AuthLayout>
  );
}
