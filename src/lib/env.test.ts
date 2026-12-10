import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const URL = 'https://example.supabase.co';

describe('parseEnv', () => {
  it('accepts a publishable key', () => {
    const result = parseEnv({
      VITE_SUPABASE_URL: URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuv',
    });
    expect(result).toEqual({
      ok: true,
      env: { VITE_SUPABASE_URL: URL, supabaseKey: 'sb_publishable_abcdefghijklmnopqrstuv' },
    });
  });

  it('still accepts the legacy anon key name', () => {
    const result = parseEnv({
      VITE_SUPABASE_URL: URL,
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example',
    });
    expect(result.ok).toBe(true);
  });

  it('reports missing values and placeholders instead of throwing', () => {
    expect(parseEnv({}).ok).toBe(false);
    const placeholder = parseEnv({
      VITE_SUPABASE_URL: URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'your-publishable-key',
    });
    expect(placeholder.ok).toBe(false);
  });

  it('refuses a secret key in the browser', () => {
    const result = parseEnv({
      VITE_SUPABASE_URL: URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abcdefghijklmnopqrstuvwxyz',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.join(' ')).toMatch(/SECRET key/);
  });
});
