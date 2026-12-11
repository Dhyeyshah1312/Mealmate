import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, BookOpen, Home, LogOut, Plus, User } from 'lucide-react';
import { InstallAppCard } from '@/components/pwa/InstallApp';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  TextInput,
  useToast,
} from '@/components/ui';
import { SECTIONS } from '@/app/navigation';
import { useAuth, useUser } from '@/features/auth/auth-context';
import { CalendarSettingsCard } from '@/features/calendar/CalendarSettingsCard';
import { CookLinksCard } from '@/features/sharing/CookLinksCard';
import { MembersCard } from '@/features/sharing/MembersCard';
import { MealRulesCard } from '@/features/suggestions/MealRulesCard';
import { SuggestionSettingsCard } from '@/features/suggestions/SuggestionSettingsCard';
import { catalogueKeys } from '@/features/inventory/api';
import { stockKeys } from '@/features/stock/api';
import { toUserMessage } from '@/lib/errors';
import {
  fetchPreferences,
  setMembersCanEditCatalogue,
  updateStockPreferences,
  updateDisplayName,
  updateHousehold,
} from './api';
import { HouseholdForm } from './HouseholdForm';
import { toFormValues } from './schema';
import { householdKeys } from './keys';
import { HouseholdSwitcher } from './HouseholdSwitcher';
import { useCurrentHousehold } from './household-context';
import { PhotoCreditsCard } from './PhotoCreditsCard';

function ProfileCard() {
  const user = useUser();
  const { signOut } = useAuth();
  const { profile, refresh } = useCurrentHousehold();
  const toast = useToast();
  const [name, setName] = useState(profile.display_name ?? '');
  const [fieldError, setFieldError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setFieldError('Use 1–60 characters');
      return;
    }
    setFieldError(undefined);
    setBusy(true);
    try {
      await updateDisplayName(user.id, trimmed);
      await refresh();
      toast.show({ title: 'Name saved', tone: 'success' });
    } catch (e) {
      setFieldError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<User className="size-5" aria-hidden />}
        title="Your profile"
        subtitle={<>Signed in as {user.email}</>}
      />
      <CardBody>
        <form onSubmit={save} noValidate className="flex flex-wrap items-end gap-3">
          <Field
            label="Your name"
            hint="Shown to other members of your households."
            error={fieldError}
            className="min-w-0 flex-1 basis-56"
          >
            {(p) => (
              <TextInput
                {...p}
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" variant="secondary" loading={busy}>
            Save name
          </Button>
        </form>
        <div className="mt-5 border-t border-cream-200 pt-4">
          <Button
            variant="ghost"
            onClick={() => void signOut()}
            icon={<LogOut className="size-4" aria-hidden />}
          >
            Sign out
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function HouseholdCard() {
  const { household, isAdmin, memberships, refresh } = useCurrentHousehold();
  const toast = useToast();
  return (
    <Card>
      <CardHeader
        icon={<Home className="size-5" aria-hidden />}
        title="Household"
        subtitle={
          isAdmin
            ? 'Name, location and timezone. Changes apply to everyone in the household.'
            : 'Only a household admin can change these details.'
        }
        action={
          <Badge tone={isAdmin ? 'sage' : 'neutral'}>{isAdmin ? 'Admin' : 'View only'}</Badge>
        }
      />
      <CardBody className="space-y-5">
        {memberships.length > 1 && <HouseholdSwitcher />}
        <HouseholdForm
          // Re-mount when switching household so the form shows the new values.
          key={household.id}
          initial={toFormValues(household)}
          submitLabel="Save household"
          readOnly={!isAdmin}
          onSubmit={async (data) => {
            await updateHousehold(household.id, data);
            await refresh();
            toast.show({ title: 'Household saved', tone: 'success' });
          }}
        />
        <div className="border-t border-cream-200 pt-4">
          <Link
            to="/onboarding"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-800"
          >
            <Plus className="size-4" aria-hidden /> Create another household
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

function CataloguePermissionsCard() {
  const { household, isAdmin } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const prefs = useQuery({
    queryKey: householdKeys.preferences(household.id),
    queryFn: () => fetchPreferences(household.id),
  });
  // Show the new value immediately; fall back to the server's value afterwards.
  const [pending, setPending] = useState<boolean | null>(null);
  const enabled = pending ?? prefs.data?.members_can_edit_inventory ?? false;

  async function toggle(value: boolean) {
    setPending(value);
    setBusy(true);
    try {
      await setMembersCanEditCatalogue(household.id, value);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: householdKeys.preferences(household.id) }),
        queryClient.invalidateQueries({ queryKey: catalogueKeys.canEdit(household.id) }),
      ]);
      toast.show({ title: 'Saved', tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<BookOpen className="size-5" aria-hidden />}
        title="Dish catalogue"
        subtitle="Admins can always edit dishes, categories and tags. Everyone can mark favourites."
      />
      <CardBody>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 accent-brand-600"
            checked={enabled}
            disabled={!isAdmin || busy || prefs.isPending}
            onChange={(e) => void toggle(e.target.checked)}
          />
          <span>
            <span className="font-medium">Members can edit the dish catalogue</span>
            <span className="block text-ink-muted">
              {isAdmin ? 'Off by default.' : 'Only an admin can change this.'}
            </span>
          </span>
        </label>
      </CardBody>
    </Card>
  );
}

function StockPreferencesCard() {
  const { household, isAdmin } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const toast = useToast();
  const prefs = useQuery({
    queryKey: householdKeys.preferences(household.id),
    queryFn: () => fetchPreferences(household.id),
  });
  const [pendingToggle, setPendingToggle] = useState<boolean | null>(null);
  const [pendingOffer, setPendingOffer] = useState<boolean | null>(null);
  const [days, setDays] = useState<string | null>(null);
  const [daysError, setDaysError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const membersCanEdit = pendingToggle ?? prefs.data?.members_can_edit_stock ?? true;
  const offerDeduction = pendingOffer ?? prefs.data?.offer_stock_deduction_on_confirm ?? true;
  const savedDays = prefs.data?.default_expiry_warning_days ?? 7;

  async function save(patch: Parameters<typeof updateStockPreferences>[1]) {
    setBusy(true);
    try {
      await updateStockPreferences(household.id, patch);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: householdKeys.preferences(household.id) }),
        queryClient.invalidateQueries({ queryKey: stockKeys.canManage(household.id) }),
      ]);
      toast.show({ title: 'Saved', tone: 'success' });
      return true;
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function toggle(value: boolean) {
    setPendingToggle(value);
    await save({ members_can_edit_stock: value });
    setPendingToggle(null);
  }

  async function toggleOffer(value: boolean) {
    setPendingOffer(value);
    await save({ offer_stock_deduction_on_confirm: value });
    setPendingOffer(null);
  }

  async function saveDays(event: FormEvent) {
    event.preventDefault();
    const n = Number(days);
    if (days === null || days.trim() === '' || !Number.isInteger(n) || n < 0 || n > 60) {
      setDaysError('Use a whole number of days from 0 to 60');
      return;
    }
    setDaysError(undefined);
    if (await save({ default_expiry_warning_days: n })) setDays(null);
  }

  return (
    <Card>
      <CardHeader
        icon={<Archive className="size-5" aria-hidden />}
        title="Kitchen stock"
        subtitle="Admins can always change stock. Everyone in the household can see it."
      />
      <CardBody className="space-y-4">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 accent-brand-600"
            checked={membersCanEdit}
            disabled={!isAdmin || busy || prefs.isPending}
            onChange={(e) => void toggle(e.target.checked)}
          />
          <span>
            <span className="font-medium">Members can change stock</span>
            <span className="block text-ink-muted">
              Add, consume, adjust and edit items, and confirm purchases that update stock.{' '}
              {isAdmin ? 'On by default.' : 'Only an admin can change this.'}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 accent-brand-600"
            checked={offerDeduction}
            disabled={!isAdmin || busy || prefs.isPending}
            onChange={(e) => void toggleOffer(e.target.checked)}
          />
          <span>
            <span className="font-medium">Offer to deduct ingredients after cooking</span>
            <span className="block text-ink-muted">
              After a meal is confirmed as cooked, ask whether to take its linked ingredients out of
              stock. Nothing is deducted without approval, and the step can always be skipped.{' '}
              {isAdmin ? 'On by default.' : 'Only an admin can change this.'}
            </span>
          </span>
        </label>
        <form onSubmit={saveDays} className="flex flex-wrap items-end gap-2" noValidate>
          <Field
            label="Warn before expiry (days)"
            hint="Items show Expiring soon this many days before their date. Items can override it."
            error={daysError}
            className="w-64"
          >
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                disabled={!isAdmin || prefs.isPending}
                value={days ?? String(savedDays)}
                onChange={(e) => setDays(e.target.value)}
              />
            )}
          </Field>
          {isAdmin && days !== null && (
            <Button type="submit" variant="secondary" loading={busy}>
              Save
            </Button>
          )}
        </form>
      </CardBody>
    </Card>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title={SECTIONS.settings.label}
        description={SECTIONS.settings.description}
        eyebrow="Your home"
      />
      <div className="space-y-4">
        <HouseholdCard />
        <MembersCard />
        <CookLinksCard />
        <CataloguePermissionsCard />
        <StockPreferencesCard />
        <SuggestionSettingsCard />
        <MealRulesCard />
        <CalendarSettingsCard />
        <InstallAppCard />
        <ProfileCard />
        <PhotoCreditsCard />
      </div>
    </>
  );
}
