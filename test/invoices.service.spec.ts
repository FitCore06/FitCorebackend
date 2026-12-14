import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { Role, type AuthUserPayload } from '../src/auth/auth.types.js';
import { InvoicesService } from '../src/invoices/invoices.service.js';

const tenant = {
  id: 'gym-1',
  slug: 'demo-gym',
  name: 'Demo Fitness',
  billingLegalName: 'Demo Fitness Pvt Ltd',
  billingAddressLine: '12 MG Road',
  billingGstin: '23AAAAA0000A1Z5',
  invoicePrefix: 'ATH',
  directoryProfile: { addressLine: null, area: 'Vijay Nagar', city: 'Indore', state: 'MP' },
};

const owner: AuthUserPayload = {
  id: 'owner-1',
  email: 'owner@example.test',
  name: 'Owner',
  roles: [{ gymId: 'gym-1', gymSlug: 'demo-gym', gymName: 'Demo', role: Role.GYM_ADMIN }],
};

const member: AuthUserPayload = {
  id: 'member-1',
  email: 'member@example.test',
  name: 'Riya',
  roles: [{ gymId: 'gym-1', gymSlug: 'demo-gym', gymName: 'Demo', role: Role.MEMBER }],
};

const trainer: AuthUserPayload = {
  id: 'trainer-1',
  email: 'trainer@example.test',
  name: 'Amit',
  roles: [{ gymId: 'gym-1', gymSlug: 'demo-gym', gymName: 'Demo', role: Role.TRAINER }],
};

function payment(status: string, refundedAmountInr: number) {
  return {
    id: 'pay-1',
    gymId: 'gym-1',
    status,
    title: 'Monthly plan',
    amountInr: 1500,
    refundedAmountInr,
    method: 'upi',
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-10T00:00:00Z'),
    memberUserId: 'member-1',
    member: { name: 'Riya', email: 'riya@example.test' },
    tenant,
    membershipPlan: { name: 'Monthly' },
  };
}

const fake = {
  tenant: { findUnique: async () => tenant },
  gymPayment: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      if (where.id === 'pay-paid') return payment('paid', 200);
      if (where.id === 'pay-refunded') return { ...payment('refunded', 1500), id: 'pay-refunded' };
      if (where.id === 'pay-pending') return { ...payment('pending', 0), id: 'pay-pending' };
      return null;
    },
  },
  gymSupplementSale: {
    findUnique: async () => ({
      id: 'sale-1',
      gymId: 'gym-1',
      billNumber: 'SUP-DEMO-ABC',
      amountInr: 6,
      paymentMethod: 'cash',
      notes: null,
      createdAt: new Date('2026-12-10T00:00:00Z'),
      memberUserId: 'member-1',
      member: { name: 'Riya', email: 'riya@example.test' },
      tenant,
      lineItems: [{ productName: 'QA Whey Probe', quantity: 2, unitPriceInr: 3 }],
    }),
  },
  gymOtherExpense: { findUnique: async () => null },
  trainerPayrollRun: {
    findUnique: async () => ({
      id: 'run-1',
      gymId: 'gym-1',
      trainerName: 'Amit',
      period: 'Dec 2026',
      baseInr: 18000,
      commissionInr: 450,
      status: 'draft',
      tenant,
    }),
  },
};

const svc = new InvoicesService(fake as never);

describe('invoice documents', () => {
  it('nets a partial refund into the payment total', async () => {
    const file = await svc.download(owner, 'demo-gym', 'payment', 'pay-paid', 'html');
    expect(file.textBody).toContain('Refund: INR -200');
    expect(file.textBody).toContain('Total: INR 1300');
    expect(file.textBody).toContain('Date: 2026-12-01');
    expect(file.content).toContain('Monthly plan');
  });

  it('still builds a PDF after a full refund', async () => {
    const file = await svc.download(member, 'demo-gym', 'payment', 'pay-refunded', 'pdf');
    const buf = Buffer.from(file.content, 'base64');
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(file.textBody).toContain('Total: INR 0');
  });

  it('refuses a pending payment', async () => {
    await expect(svc.download(owner, 'demo-gym', 'payment', 'pay-pending', 'html')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('prints the supplement product name, quantity, and line total', async () => {
    const file = await svc.download(owner, 'demo-gym', 'supplement', 'sale-1', 'html');
    expect(file.content).toContain('QA Whey Probe');
    expect(file.content).toContain('× 2');
    expect(file.content).toContain('3 INR each');
    expect(file.textBody).toContain('QA Whey Probe x 2: INR 6');
    expect(file.textBody).toContain('Total: INR 6');
  });

  it('lets the named trainer download their payslip dated to the period', async () => {
    const file = await svc.download(trainer, 'demo-gym', 'payroll', 'run-1', 'html');
    expect(file.content).toContain('Amit');
    expect(file.textBody).toContain('Date: 2026-12-31');
    expect(file.textBody).toContain('Total: INR 18450');
  });

  it('blocks a different trainer', async () => {
    const other: AuthUserPayload = { ...trainer, id: 'trainer-2', name: 'Neha' };
    await expect(svc.download(other, 'demo-gym', 'payroll', 'run-1', 'html')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
