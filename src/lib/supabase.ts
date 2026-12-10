import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { envResult } from './env';

export type Db = SupabaseClient<Database>;

/**
 * The Supabase browser client, or `null` when the environment is not configured.
 * Only the URL and publishable key are used in the browser; Row Level Security is the
 * security boundary.
 */
export const supabase: Db | null = envResult.ok
  ? createClient<Database>(envResult.env.VITE_SUPABASE_URL, envResult.env.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export function requireSupabase(): Db {
  if (!supabase) throw new Error('Supabase is not configured. See .env.example.');
  return supabase;
}
