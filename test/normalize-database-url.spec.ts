import { afterEach, describe, expect, it } from 'vitest';
import {
  applyRuntimeDatabaseUrlNormalization,
  normalizeRuntimeDatabaseUrl,
} from '../src/lib/normalize-database-url.js';

describe('normalizeRuntimeDatabaseUrl', () => {
  it('adds pgbouncer=true for Supabase pooler on 6543', () => {
    const raw =
      'postgresql://postgres.ref:secret@aws-1-ap-southeast-2.pooler.supabase.com:6543/postgres?schema=public';
    const out = normalizeRuntimeDatabaseUrl(raw)!;
    const url = new URL(out);
    expect(url.searchParams.get('pgbouncer')).toBe('true');
    expect(url.port).toBe('6543');
  });

  it('rewrites Supabase pooler session port 5432 to 6543', () => {
    const raw =
      'postgresql://postgres.ref:secret@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres';
    const url = new URL(normalizeRuntimeDatabaseUrl(raw)!);
    expect(url.port).toBe('6543');
    expect(url.searchParams.get('pgbouncer')).toBe('true');
  });

  it('leaves localhost unchanged', () => {
    const raw = 'postgresql://fitcore:fitcore@localhost:5432/fitcore';
    expect(normalizeRuntimeDatabaseUrl(raw)).toBe(raw);
  });
});

describe('applyRuntimeDatabaseUrlNormalization', () => {
  const rawPooler =
    'postgresql://postgres.ref:secret@aws-1-ap-southeast-2.pooler.supabase.com:6543/postgres';

  afterEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.NODE_ENV;
  });

  it('does not mutate DATABASE_URL when NODE_ENV is not production', () => {
    process.env.NODE_ENV = 'development';
    process.env.DATABASE_URL = rawPooler;
    applyRuntimeDatabaseUrlNormalization();
    expect(process.env.DATABASE_URL).toBe(rawPooler);
  });

  it('normalizes DATABASE_URL in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = rawPooler;
    applyRuntimeDatabaseUrlNormalization();
    expect(process.env.DATABASE_URL).toContain('pgbouncer=true');
  });
});