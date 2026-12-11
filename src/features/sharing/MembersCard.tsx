import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, LogOut, UserMinus, UserPlus, Users } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  SegmentedControl,
  SelectInput,
  Spinner,
  useToast,
} from '@/components/ui';
import { useUser } from '@/features/auth/auth-context';
import { fetchMembers, type MemberRole, type MemberSummary } from '@/features/household/api';
import { useCurrentHousehold } from '@/features/household/household-context';
import { householdKeys } from '@/features/household/keys';
import { toUserMessage } from '@/lib/errors';
import {
  createInvite,
  fetchInvites,
  inviteState,
  inviteUrl,
  removeMember,
  revokeInvite,
  setMemberRole,
  sharingKeys,
  type CreatedInvite,
  type InviteRole,
} from './api';
import { formatInTimeZone } from './format';
import { ConfirmButton, OneTimeLink } from './shared';

const ROLE_LABEL: Record<MemberRole, string> = { admin: 'Admin', member: 'Member', cook: 'Cook' };
const ROLE_OPTIONS: { value: InviteRole; label: string }[] = [
  { value: 'member', label: 'Member' },
  { value: 'admin', label: 'Admin' },
];

function MemberRow({
  m,
  isSelf,
  isAdmin,
  adminCount,
}: {
  m: MemberSummary;
  isSelf: boolean;
  isAdmin: boolean;
  adminCount: number;
}) {
  const { household, refresh } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState<'role' | 'remove' | null>(null);
  const name = m.display_name ?? 'Unnamed member';
  const lastAdmin = m.role === 'admin' && adminCount <= 1;

  async function run(kind: 'role' | 'remove', fn: () => Promise<void>, done: string) {
    setBusy(kind);
    try {
      await fn();
      await queryClient.invalidateQueries({ queryKey: householdKeys.members(household.id) });
      toast.show({ title: done, tone: 'success' });
      if (isSelf) {
        await refresh();
        if (kind === 'remove') navigate('/', { replace: true });
      }
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  }

  const canEditRole = isAdmin && m.role !== 'cook';
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <span
        className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700"
        aria-hidden
      >
        {name.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {name}
        {isSelf && <span className="text-ink-muted"> (you)</span>}
      </span>
      {canEditRole ? (
        <SelectInput
          aria-label={`Role for ${name}`}
          className="h-9 w-auto py-0 text-sm"
          value={m.role}
          disabled={busy !== null || lastAdmin}
          title={lastAdmin ? 'A household must keep at least one admin.' : undefined}
          onChange={(e) => {
            const role = e.target.value as InviteRole;
            void run(
              'role',
              () => setMemberRole(household.id, m.user_id, role),
              `${name} is now ${ROLE_LABEL[role].toLowerCase()}`,
            );
          }}
        >
          {ROLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </SelectInput>
      ) : (
        <Badge tone={m.role === 'admin' ? 'sage' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge>
      )}
      {isSelf ? (
        <ConfirmButton
          label="Leave"
          confirmLabel="Leave household"
          icon={<LogOut className="size-4" aria-hidden />}
          disabled={lastAdmin}
          busy={busy === 'remove'}
          onConfirm={() =>
            void run(
              'remove',
              () => removeMember(household.id, m.user_id),
              'You left the household',
            )
          }
        />
      ) : (
        isAdmin && (
          <ConfirmButton
            label="Remove"
            ariaLabel={`Remove ${name}`}
            confirmLabel={`Remove ${name}`}
            icon={<UserMinus className="size-4" aria-hidden />}
            busy={busy === 'remove'}
            onConfirm={() =>
              void run('remove', () => removeMember(household.id, m.user_id), `${name} removed`)
            }
          />
        )
      )}
    </li>
  );
}

function InvitesSection() {
  const { household } = useCurrentHousehold();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [role, setRole] = useState<InviteRole>('member');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const invites = useQuery({
    queryKey: sharingKeys.invites(household.id),
    queryFn: () => fetchInvites(household.id),
  });
  const open = (invites.data ?? []).filter((i) => inviteState(i) === 'open');

  async function create() {
    setCreating(true);
    try {
      setCreated(await createInvite(household.id, role));
      await queryClient.invalidateQueries({ queryKey: sharingKeys.invites(household.id) });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    setRevoking(id);
    try {
      await revokeInvite(id);
      await queryClient.invalidateQueries({ queryKey: sharingKeys.invites(household.id) });
      toast.show({ title: 'Invite revoked', tone: 'success' });
    } catch (e) {
      toast.show({ title: toUserMessage(e), tone: 'error' });
    } finally {
      setRevoking(null);
    }
  }

  return (
    <div className="space-y-3 border-t border-cream-200 pt-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <UserPlus className="size-4 text-brand-600" aria-hidden /> Invite someone
      </h3>
      {created ? (
        <OneTimeLink
          title={`Invite link for a new ${ROLE_LABEL[created.role].toLowerCase()}`}
          url={inviteUrl(created.token)}
          onDone={() => setCreated(null)}
        >
          It works once and expires on {formatInTimeZone(created.expires_at, household.timezone)}.
          They sign in with their own email, then join {household.name}.
        </OneTimeLink>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <SegmentedControl
            label="Invite as"
            options={ROLE_OPTIONS}
            value={role}
            onChange={setRole}
          />
          <Button
            onClick={() => void create()}
            loading={creating}
            icon={<Link2 className="size-4" aria-hidden />}
          >
            Create invite link
          </Button>
        </div>
      )}
      <p className="text-xs text-ink-muted">
        Admins can change settings, invite people and manage Cook View links. Members plan meals.
      </p>
      {invites.isPending ? (
        <Spinner label="Loading invites" />
      ) : invites.error ? (
        <Alert>{toUserMessage(invites.error)}</Alert>
      ) : open.length > 0 ? (
        <div>
          <h4 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
            Open invites
          </h4>
          <ul className="divide-y divide-cream-200" aria-label="Open invites">
            {open.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <Badge tone={i.role === 'admin' ? 'sage' : 'neutral'}>{ROLE_LABEL[i.role]}</Badge>
                <span className="min-w-0 flex-1 text-ink-muted">
                  Expires {formatInTimeZone(i.expires_at, household.timezone)}
                  {i.max_uses > 1 && ` · used ${i.use_count} of ${i.max_uses}`}
                </span>
                <ConfirmButton
                  label="Revoke"
                  ariaLabel={`Revoke ${ROLE_LABEL[i.role].toLowerCase()} invite`}
                  confirmLabel="Revoke invite"
                  busy={revoking === i.id}
                  onConfirm={() => void revoke(i.id)}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function MembersCard() {
  const { household, isAdmin } = useCurrentHousehold();
  const user = useUser();
  const members = useQuery({
    queryKey: householdKeys.members(household.id),
    queryFn: () => fetchMembers(household.id),
  });
  const adminCount = (members.data ?? []).filter((m) => m.role === 'admin').length;

  return (
    <Card>
      <CardHeader
        icon={<Users className="size-5" aria-hidden />}
        title="Members"
        subtitle={
          isAdmin
            ? 'Invite family members, change roles or remove someone.'
            : 'Only a household admin can invite people or change roles.'
        }
      />
      <CardBody className="space-y-2">
        {members.isPending ? (
          <Spinner label="Loading members" />
        ) : members.error ? (
          <Alert>{toUserMessage(members.error)}</Alert>
        ) : (
          <ul className="divide-y divide-cream-200" aria-label="Household members">
            {members.data.map((m) => (
              <MemberRow
                key={m.user_id}
                m={m}
                isSelf={m.user_id === user.id}
                isAdmin={isAdmin}
                adminCount={adminCount}
              />
            ))}
          </ul>
        )}
        {isAdmin && <InvitesSection />}
      </CardBody>
    </Card>
  );
}
