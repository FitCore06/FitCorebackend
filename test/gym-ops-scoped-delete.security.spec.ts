import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role, type AuthUserPayload } from '../src/auth/auth.types.js';
import { GymOpsService } from '../src/gym-ops/gym-ops.service.js';

const ownerA: AuthUserPayload = {
  id: 'owner-a',
  email: 'owner-a@example.test',
  name: 'Owner A',
  roles: [{ gymId: 'gym-a', gymSlug: 'gym-a', gymName: 'Gym A', role: Role.GYM_ADMIN }],
};

describe('gym-ops scoped delete + trial/CRM sync', () => {
  const prisma = {
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    tenant: { findUnique: vi.fn() },
    trialLead: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    crmLead: {
      create: vi.fn(),
      createMany: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    gymOtherExpense: {
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
    },
    gymReportExport: {
      createMany: vi.fn(),
      findMany: vi.fn(),
    },
  };

  let service: GymOpsService;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops));
    prisma.tenant.findUnique.mockResolvedValue({ id: 'gym-a', slug: 'gym-a', name: 'Gym A' });
    service = new GymOpsService(prisma as never, { get: vi.fn() } as never, {} as never);
  });

  it('writes the same source on trial and CRM when source is blank', async () => {
    prisma.trialLead.create.mockResolvedValue({ id: 'trial-1', source: 'Walk-in demo' });
    prisma.crmLead.create.mockResolvedValue({ id: 'crm-1', source: 'Walk-in demo' });

    await service.createTrial(ownerA, 'gym-a', { name: 'Walk-in', phone: '9876500016', source: '  ' });

    expect(prisma.trialLead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ source: 'Walk-in demo', phone: '9876500016' }),
      }),
    );
    expect(prisma.crmLead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ source: 'Walk-in demo', phone: '9876500016' }),
      }),
    );
  });

  it('deletes trial and matching CRM only inside the gym', async () => {
    prisma.trialLead.findFirst.mockResolvedValue({
      id: 'trial-b',
      gymId: 'gym-a',
      phone: '9876500016',
    });
    prisma.trialLead.deleteMany.mockResolvedValue({ count: 1 });
    prisma.crmLead.deleteMany.mockResolvedValue({ count: 1 });

    await service.deleteTrial(ownerA, 'gym-a', 'trial-b');

    expect(prisma.trialLead.deleteMany).toHaveBeenCalledWith({
      where: { id: 'trial-b', gymId: 'gym-a' },
    });
    expect(prisma.crmLead.deleteMany).toHaveBeenCalledWith({
      where: { gymId: 'gym-a', phone: '9876500016' },
    });
  });

  it('does not delete a trial from another gym', async () => {
    prisma.trialLead.findFirst.mockResolvedValue(null);
    await expect(service.deleteTrial(ownerA, 'gym-a', 'other-gym-trial')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.trialLead.deleteMany).not.toHaveBeenCalled();
  });

  it('deletes CRM and matching trial only inside the gym', async () => {
    prisma.crmLead.findFirst.mockResolvedValue({ id: 'crm-1', phone: '9876500016' });
    prisma.crmLead.deleteMany.mockResolvedValue({ count: 1 });
    prisma.trialLead.deleteMany.mockResolvedValue({ count: 1 });

    await service.deleteCrmLead(ownerA, 'gym-a', 'crm-1');

    expect(prisma.crmLead.deleteMany).toHaveBeenCalledWith({
      where: { id: 'crm-1', gymId: 'gym-a' },
    });
    expect(prisma.trialLead.deleteMany).toHaveBeenCalledWith({
      where: { gymId: 'gym-a', phone: '9876500016' },
    });
  });

  it('deletes other expenses with gymId in the where clause', async () => {
    prisma.gymOtherExpense.findFirst.mockResolvedValue({ id: 'exp-1' });
    prisma.gymOtherExpense.deleteMany.mockResolvedValue({ count: 1 });

    await service.deleteOtherExpense(ownerA, 'gym-a', 'exp-1');

    expect(prisma.gymOtherExpense.deleteMany).toHaveBeenCalledWith({
      where: { id: 'exp-1', gymId: 'gym-a' },
    });
  });

  it('skips ingest when trial phone is null', async () => {
    prisma.trialLead.findMany.mockResolvedValue([{ name: 'No phone', phone: null, source: 'Walk-in' }]);
    prisma.crmLead.findMany.mockResolvedValue([]);

    await service.crm(ownerA, 'gym-a');

    expect(prisma.crmLead.createMany).not.toHaveBeenCalled();
  });

  it('seeds report catalog with skipDuplicates', async () => {
    prisma.gymReportExport.createMany.mockResolvedValue({ count: 0 });
    prisma.gymReportExport.findMany.mockResolvedValue([]);

    await service.reports(ownerA, 'gym-a');

    expect(prisma.gymReportExport.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
  });
});
