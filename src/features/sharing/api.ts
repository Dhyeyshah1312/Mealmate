import { requireSupabase } from '@/lib/supabase';
import type { MemberRole } from '@/features/household/api';

/** Roles that can be given through invites and the members list. `cook` is reserved. */
export type InviteRole = Extract<MemberRole, 'admin' | 'member'>;

export interface Invite {
  id: string;
  role: InviteRole;
  created_at: string;
  expires_at: string;
  max_uses: number;
  use_count: number;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface CreatedInvite {
  id: string;
  token: string;
  role: InviteRole;
  expires_at: string;
  max_uses: number;
}

export interface InvitePreview {
  household_id: string;
  household_name: string;
  role: InviteRole;
  already_member: boolean;
  expires_at: string;
}

export interface CookLink {
  id: string;
  label: string;
  has_pin: boolean;
  upcoming_days: number;
  show_prep_notes: boolean;
  expires_at: string | null;
  revoked_at: string | null;
  locked_until: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface CookLinkInput {
  label: string;
  upcomingDays: number;
  showPrepNotes: boolean;
  expiresAt: string | null;
}

export const sharingKeys = {
  invites: (householdId: string) => ['household-invites', householdId] as const,
  cookLinks: (householdId: string) => ['cook-links', householdId] as const,
};

function check<T>(result: { data: unknown; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

const denied = () => Object.assign(new Error('permission denied'), { code: '42501' });

// ---------------------------------------------------------------------------
// Links. Tokens always travel in the URL fragment, which browsers never send to servers.
// ---------------------------------------------------------------------------
export function inviteUrl(token: string, origin = window.location.origin): string {
  return `${origin}/invite#${token}`;
}

export function cookUrl(token: string, origin = window.location.origin): string {
  return `${origin}/cook#${token}`;
}

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Read a token from a location hash such as `#abc…`; anything malformed gives null. */
export function tokenFromHash(hash: string): string | null {
  const token = hash.replace(/^#/, '').trim();
  return TOKEN_PATTERN.test(token) ? token : null;
}

// ---------------------------------------------------------------------------
// Invites
// ---------------------------------------------------------------------------
export async function fetchInvites(householdId: string): Promise<Invite[]> {
  return check<Invite[]>(
    await requireSupabase()
      .from('household_invites')
      .select('id, role, created_at, expires_at, max_uses, use_count, last_used_at, revoked_at')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false })
      .limit(50),
  );
}

export async function createInvite(
  householdId: string,
  role: InviteRole,
  expiresInDays = 7,
  maxUses = 1,
): Promise<CreatedInvite> {
  return check<CreatedInvite>(
    await requireSupabase().rpc('create_invite', {
      p_household: householdId,
      p_role: role,
      p_expires_in_days: expiresInDays,
      p_max_uses: maxUses,
    }),
  );
}

export async function revokeInvite(inviteId: string): Promise<void> {
  check(await requireSupabase().rpc('revoke_invite', { p_invite: inviteId }));
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  return check<InvitePreview>(await requireSupabase().rpc('invite_preview', { p_token: token }));
}

export async function acceptInvite(
  token: string,
): Promise<{ household_id: string; already_member: boolean }> {
  return check(await requireSupabase().rpc('accept_invite', { p_token: token }));
}

/** Open = usable right now. */
export function inviteState(
  invite: Invite,
  now = new Date(),
): 'open' | 'used' | 'expired' | 'revoked' {
  if (invite.revoked_at) return 'revoked';
  if (invite.use_count >= invite.max_uses) return 'used';
  if (new Date(invite.expires_at) <= now) return 'expired';
  return 'open';
}

// ---------------------------------------------------------------------------
// Members (M2 table privileges: admins update roles / remove; anyone can leave)
// ---------------------------------------------------------------------------
export async function setMemberRole(
  householdId: string,
  userId: string,
  role: InviteRole,
): Promise<void> {
  const rows = check<unknown[]>(
    await requireSupabase()
      .from('household_members')
      .update({ role })
      .eq('household_id', householdId)
      .eq('user_id', userId)
      .select('user_id'),
  );
  if (rows.length === 0) throw denied();
}

export async function removeMember(householdId: string, userId: string): Promise<void> {
  const rows = check<unknown[]>(
    await requireSupabase()
      .from('household_members')
      .delete()
      .eq('household_id', householdId)
      .eq('user_id', userId)
      .select('user_id'),
  );
  if (rows.length === 0) throw denied();
}

// ---------------------------------------------------------------------------
// Cook View links (admin)
// ---------------------------------------------------------------------------
export async function fetchCookLinks(householdId: string): Promise<CookLink[]> {
  return check<CookLink[]>(
    await requireSupabase()
      .from('cook_access_links')
      .select(
        'id, label, has_pin, upcoming_days, show_prep_notes, expires_at, revoked_at, locked_until, last_used_at, created_at',
      )
      .eq('household_id', householdId)
      .order('created_at', { ascending: false }),
  );
}

export async function createCookLink(
  householdId: string,
  input: CookLinkInput & { pin: string | null },
): Promise<{ id: string; token: string }> {
  return check(
    await requireSupabase().rpc('create_cook_link', {
      p_household: householdId,
      p_label: input.label,
      p_pin: input.pin ?? undefined,
      p_upcoming_days: input.upcomingDays,
      p_show_prep_notes: input.showPrepNotes,
      p_expires_at: input.expiresAt ?? undefined,
    }),
  );
}

export async function updateCookLink(linkId: string, input: CookLinkInput): Promise<void> {
  check(
    await requireSupabase().rpc('update_cook_link', {
      p_link: linkId,
      p_label: input.label,
      p_upcoming_days: input.upcomingDays,
      p_show_prep_notes: input.showPrepNotes,
      p_expires_at: input.expiresAt ?? undefined,
    }),
  );
}

/** Set, change or (null) remove the PIN. Signs every device out. */
export async function setCookLinkPin(linkId: string, pin: string | null): Promise<void> {
  check(
    await requireSupabase().rpc('set_cook_link_pin', {
      p_link: linkId,
      // The generated type marks it required; null clears the PIN.
      p_pin: pin as string,
    }),
  );
}

export async function revokeCookLink(linkId: string): Promise<void> {
  check(await requireSupabase().rpc('revoke_cook_link', { p_link: linkId }));
}

export async function deleteCookLink(linkId: string): Promise<void> {
  const rows = check<unknown[]>(
    await requireSupabase().from('cook_access_links').delete().eq('id', linkId).select('id'),
  );
  if (rows.length === 0) throw denied();
}
