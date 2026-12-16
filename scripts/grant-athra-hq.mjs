#!/usr/bin/env node
/**
 * Grant ATHRA_HQ to an existing user. Usage:
 *   node scripts/grant-athra-hq.mjs hq@example.com
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error('Usage: node scripts/grant-athra-hq.mjs <email>');
    process.exit(1);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`No user with email ${email}`);
    process.exit(1);
  }

  await prisma.platformUser.upsert({
    where: { userId: user.id },
    create: { userId: user.id, role: 'ATHRA_HQ' },
    update: { role: 'ATHRA_HQ' },
  });

  console.log(JSON.stringify({ ok: true, email, role: 'ATHRA_HQ' }, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
