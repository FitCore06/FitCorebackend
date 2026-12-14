#!/usr/bin/env node
/**
 * CLI: print normalized DATABASE_URL for Oracle .env (same rules as API boot).
 * Usage: DATABASE_URL="postgresql://..." NODE_ENV=production node scripts/normalize-database-url.mjs
 */
import { normalizeRuntimeDatabaseUrl } from '../dist/lib/normalize-database-url.js';

const raw = process.env.DATABASE_URL ?? process.argv[2];
if (!raw?.trim()) {
  process.stderr.write('missing DATABASE_URL\n');
  process.exit(1);
}
const out = normalizeRuntimeDatabaseUrl(raw) ?? raw;
process.stdout.write(out);