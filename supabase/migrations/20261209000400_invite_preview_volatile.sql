-- M6 follow-up: invite_preview calls mm_find_invite (VOLATILE), so it must not be
-- declared STABLE (flagged by `supabase db lint`). Behaviour is unchanged.
alter function public.invite_preview(text) volatile;
