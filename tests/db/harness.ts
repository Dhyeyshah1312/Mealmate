import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const ROOT = join(import.meta.dirname, '..', '..');
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');
const SHIM = join(import.meta.dirname, 'supabase-shim.sql');

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

export interface TestDb {
  db: PGlite;
  /** Run as the given signed-in user (role `authenticated`, JWT sub = userId) inside a transaction. */
  asUser<T>(userId: string, fn: (tx: Transaction) => Promise<T>): Promise<T>;
  /** Run as the anonymous role (no JWT). */
  asAnon<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>;
  /** Create an auth user directly (as superuser) and return its id. */
  createUser(email: string, meta?: Record<string, unknown>): Promise<string>;
  close(): Promise<void>;
}

async function runAs<T>(
  db: PGlite,
  role: 'authenticated' | 'anon',
  claims: Record<string, unknown>,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}

/** Fresh in-memory database with the Supabase shim and every migration applied in order. */
export async function createTestDb(): Promise<TestDb> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync(SHIM, 'utf8'));
  for (const file of migrationFiles()) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
    }
  }
  return {
    db,
    asUser: (userId, fn) => runAs(db, 'authenticated', { sub: userId, role: 'authenticated' }, fn),
    asAnon: (fn) => runAs(db, 'anon', { role: 'anon' }, fn),
    async createUser(email, meta = {}) {
      const { rows } = await db.query<{ id: string }>(
        'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
        [email, JSON.stringify(meta)],
      );
      return rows[0]!.id;
    },
    close: () => db.close(),
  };
}

/** Assert that a promise rejects with a Postgres error whose message matches. */
export async function expectPgError(promise: Promise<unknown>, match: RegExp): Promise<void> {
  try {
    await promise;
  } catch (error) {
    const message = (error as Error).message;
    if (!match.test(message)) {
      throw new Error(`Expected error matching ${match}, got: ${message}`, { cause: error });
    }
    return;
  }
  throw new Error(`Expected error matching ${match}, but the statement succeeded`);
}
