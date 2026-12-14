/**
 * Supabase transaction pooler (:6543) needs `pgbouncer=true` or Prisma INSERTs
 * (login refresh token) return 500. Apply at process start and in deploy .env.
 */
export function normalizeRuntimeDatabaseUrl(
  raw: string | undefined,
): string | undefined {
  if (!raw?.trim()) return raw;

  let databaseUrl: URL;
  try {
    databaseUrl = new URL(raw);
  } catch {
    return raw;
  }

  const host = databaseUrl.hostname.toLowerCase();
  const isSupabasePooler =
    host.endsWith('.pooler.supabase.com') ||
    host.endsWith('.pooler.supabase.co');

  if (isSupabasePooler) {
    if (databaseUrl.port === '5432' || databaseUrl.port === '') {
      databaseUrl.port = '6543';
    }
    const port = databaseUrl.port || '6543';
    if (port === '6543') {
      databaseUrl.searchParams.set('pgbouncer', 'true');
    }
    if (!databaseUrl.searchParams.has('connection_limit')) {
      databaseUrl.searchParams.set('connection_limit', '10');
    }
    if (!databaseUrl.searchParams.has('pool_timeout')) {
      databaseUrl.searchParams.set('pool_timeout', '30');
    }
    return databaseUrl.toString();
  }

  if (host.endsWith('.neon.tech')) {
    if (!databaseUrl.searchParams.has('connection_limit')) {
      databaseUrl.searchParams.set('connection_limit', '5');
    }
    if (!databaseUrl.searchParams.has('pool_timeout')) {
      databaseUrl.searchParams.set('pool_timeout', '30');
    }
    if (!databaseUrl.searchParams.has('sslmode')) {
      databaseUrl.searchParams.set('sslmode', 'require');
    }
    return databaseUrl.toString();
  }

  return raw;
}

/** Mutates `process.env.DATABASE_URL` — production only (Oracle / hosted API). */
export function applyRuntimeDatabaseUrlNormalization(): void {
  if (process.env.NODE_ENV !== 'production' || !process.env.DATABASE_URL) {
    return;
  }
  const normalized = normalizeRuntimeDatabaseUrl(process.env.DATABASE_URL);
  if (normalized && normalized !== process.env.DATABASE_URL) {
    process.env.DATABASE_URL = normalized;
  }
}