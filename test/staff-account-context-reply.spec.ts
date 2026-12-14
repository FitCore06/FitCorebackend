import { describe, expect, it } from 'vitest';
import {
  buildOwnerAccountAnswer,
  buildTrainerAccountAnswer,
} from '../src/member-ai/staff-account-context-reply.js';

describe('staff account context', () => {
  it('owner: varied Hindi payment phrasing', () => {
    const r = buildOwnerAccountAnswer(
      'batao kitna paisa pending hai',
      {
        gymName: 'Gold Fit',
        gymSlug: 'gold',
        totalMembers: 10,
        membersActive: 5,
        membersTrial: 1,
        membersExpired: 2,
        membersFrozen: 0,
        membersUnassigned: 0,
        checkInsToday: 3,
        pendingPaymentsCount: 2,
        outstandingInr: 4000,
        revenueMtdInr: 12000,
        expiringMemberships7d: 1,
        roster: [],
        pendingPayments: [{ memberName: 'Ravi', amountInr: 2000 }],
        checkInsTodayNames: ['Ravi'],
      },
      [],
    );
    expect(r?.text).toMatch(/4000/);
    expect(r?.text).toMatch(/pending/i);
  });

  it('trainer: client list without exact keywords from old rules', () => {
    const r = buildTrainerAccountAnswer('mere kon kon member assign hain', {
      trainerName: 'Sam',
      gymName: 'Gold Fit',
      clients: [
        { name: 'Amit', email: 'a@test.com' },
        { name: 'Neha', email: 'n@test.com' },
      ],
    });
    expect(r?.text).toMatch(/Amit/);
    expect(r?.text).toMatch(/Neha/);
    expect(r?.href).toBe('/m/clients');
  });
});