import type { Prisma, PrismaClient } from '@prisma/client';

export type PrismaDb = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;

export async function applyRlsContext(
  client: PrismaDb,
  input: { bypass: 'on' | 'off'; userId?: string },
): Promise<void> {
  const userId = input.userId ?? '';
  // is_local=true — required with Supabase/Neon *transaction* pooler (port 6543).
  await client.$executeRaw`SELECT set_config('app.bypass_rls', ${input.bypass}, true)`;
  await client.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
}

export async function withRlsBypass<T>(
  prisma: PrismaClient,
  fn: (tx: PrismaDb) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await applyRlsContext(tx, { bypass: 'on' });
    return fn(tx);
  });
}

export type PrismaTransaction = Prisma.TransactionClient;