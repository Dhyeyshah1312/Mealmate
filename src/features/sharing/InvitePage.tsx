import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { LogIn, UserPlus } from 'lucide-react';
import { Alert, Button, Card, Spinner } from '@/components/ui';
import { BRAND } from '@/app/navigation';
import { FullPageSpinner } from '@/app/guards/FullPageSpinner';
import { SetupRequiredPage } from '@/app/guards/SetupRequiredPage';
import { useAuth } from '@/features/auth/auth-context';
import { useHouseholdApi } from '@/features/household/household-context';
import { toUserMessage } from '@/lib/errors';
import { acceptInvite, previewInvite, tokenFromHash } from './api';
import { clearPendingInvite, loadPendingInvite, savePendingInvite } from './pending-invite';

/**
 * `/invite#<token>`: join a household from an invite link.
 * The token lives in the URL fragment (never sent to a server) and is moved to this device's
 * storage straight away, so it survives the sign-in round trip and leaves the address bar.
 */
export default function InvitePage() {
  const { state: auth } = useAuth();
  // Read during render (no side effects: React may render more than once before committing)…
  const [token] = useState<string | null>(
    () => tokenFromHash(window.location.hash) ?? loadPendingInvite(),
  );
  // …then, once shown, keep it on this device and take it out of the address bar.
  useEffect(() => {
    if (token) savePendingInvite(token);
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, [token]);

  return <InviteRouter auth={auth} token={token} />;
}

function InviteRouter({
  auth,
  token,
}: {
  auth: ReturnType<typeof useAuth>['state'];
  token: string | null;
}) {
  // A new invite tapped while this page is already open only changes the hash; start over.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.length > 1) window.location.reload();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (auth.status === 'unconfigured') return <SetupRequiredPage />;
  if (auth.status === 'loading') return <FullPageSpinner label="Checking sign-in" />;

  return (
    <Frame>
      {!token ? (
        <Alert title="This invite link is incomplete">
          Open the full link you were sent, or ask a household admin for a new one.
        </Alert>
      ) : auth.status === 'signed-out' ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">
            You have been invited to a household on {BRAND.name}. Sign in with your email to see the
            invite and join.
          </p>
          <Link
            to="/sign-in?next=%2Finvite"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-sage-600 px-4 text-sm font-medium text-white hover:bg-sage-700"
          >
            <LogIn className="size-4" aria-hidden /> Sign in to continue
          </Link>
        </div>
      ) : (
        <InviteDetails token={token} />
      )}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const BrandIcon = BRAND.icon;
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="grid size-9 place-items-center rounded-xl bg-sage-600 text-white">
          <BrandIcon className="size-5" aria-hidden />
        </div>
        <span className="text-lg font-semibold tracking-tight">{BRAND.name}</span>
      </div>
      <h1 className="mb-4 flex items-center gap-2 text-2xl font-semibold tracking-tight">
        <UserPlus className="size-6 text-sage-600" aria-hidden /> Household invite
      </h1>
      <Card className="p-5 sm:p-6">{children}</Card>
    </div>
  );
}

function InviteDetails({ token }: { token: string }) {
  const { refresh, switchHousehold } = useHouseholdApi();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const preview = useQuery({
    queryKey: ['invite-preview', token],
    queryFn: () => previewInvite(token),
    retry: false,
    staleTime: Infinity,
  });

  // A dead link is of no further use on this device.
  useEffect(() => {
    if (preview.error) clearPendingInvite();
  }, [preview.error]);

  if (preview.isPending) return <Spinner label="Checking the invite" />;
  if (preview.error) {
    return (
      <div className="space-y-4">
        <Alert title="This invite can't be used">{toUserMessage(preview.error)}</Alert>
        <Link to="/" className="text-sm font-medium text-sage-700 hover:text-sage-800">
          Go to {BRAND.name}
        </Link>
      </div>
    );
  }

  const { household_name, role, already_member, household_id } = preview.data;

  async function join() {
    setBusy(true);
    setError(undefined);
    try {
      await acceptInvite(token);
      clearPendingInvite();
      await refresh();
      navigate('/', { replace: true });
    } catch (e) {
      setError(toUserMessage(e));
      setBusy(false);
    }
  }

  if (already_member) {
    return (
      <div className="space-y-4">
        <p className="text-sm">
          You are already a member of <strong>{household_name}</strong>.
        </p>
        <Button
          onClick={async () => {
            clearPendingInvite();
            await switchHousehold(household_id);
            navigate('/', { replace: true });
          }}
        >
          Open {household_name}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Join <strong>{household_name}</strong> as{' '}
        <strong>{role === 'admin' ? 'an admin' : 'a member'}</strong>?
      </p>
      <p className="text-sm text-ink-muted">
        {role === 'admin'
          ? 'Admins plan meals, change household settings, invite people and manage Cook View links.'
          : 'Members see and plan the household’s meals.'}
      </p>
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void join()} loading={busy}>
          Join household
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            clearPendingInvite();
            navigate('/', { replace: true });
          }}
        >
          Not now
        </Button>
      </div>
    </div>
  );
}
