/**
 * Browser-exposed environment. Supabase's current key type is the *publishable* key
 * (`sb_publishable_…`); the legacy JWT `anon` key is still accepted under its old name.
 * Both are public by design — Row Level Security is the security boundary.
 *
 * Checked by hand rather than with zod so the validation library isn't part of the first load.
 */
function urlProblem(value: unknown): string | undefined {
  if (typeof value !== 'string') return 'VITE_SUPABASE_URL must be a valid URL';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? undefined
      : 'VITE_SUPABASE_URL must be a valid URL';
  } catch {
    return 'VITE_SUPABASE_URL must be a valid URL';
  }
}

function keyProblems(value: unknown): string[] {
  if (typeof value !== 'string') return ['VITE_SUPABASE_PUBLISHABLE_KEY is missing'];
  const problems: string[] = [];
  if (value.length < 20) problems.push('VITE_SUPABASE_PUBLISHABLE_KEY looks too short');
  if (/^your-/.test(value)) problems.push('VITE_SUPABASE_PUBLISHABLE_KEY is a placeholder');
  if (value.startsWith('sb_secret_')) {
    problems.push('A Supabase SECRET key must never be used in the browser');
  }
  return problems;
}

export interface AppEnv {
  VITE_SUPABASE_URL: string;
  supabaseKey: string;
}

export type EnvResult = { ok: true; env: AppEnv } | { ok: false; problems: string[] };

/** Validate the browser-exposed environment. Never throws, so the app can show a helpful screen. */
export function parseEnv(raw: Record<string, unknown>): EnvResult {
  const url = raw.VITE_SUPABASE_URL;
  const key = raw.VITE_SUPABASE_PUBLISHABLE_KEY ?? raw.VITE_SUPABASE_ANON_KEY;
  const problems = [urlProblem(url), ...keyProblems(key)].filter((p): p is string => !!p);
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, env: { VITE_SUPABASE_URL: url as string, supabaseKey: key as string } };
}

export const envResult: EnvResult = parseEnv(import.meta.env);
