import { describe, expect, it } from 'vitest';
import { athraAiFallbackReply } from '../src/member-ai/staff-ai-fallback.js';
import type { AthraAiContext } from '../src/member-ai/athra-ai-context.types.js';
import { Role } from '../src/auth/auth.types.js';

const ownerCtx: AthraAiContext = {
  role: Role.GYM_ADMIN,
  userName: 'Admin',
  member: null,
  trainer: null,
  owner: {
    gymName: 'Gold Fit',
    gymSlug: 'gold-fit-006666',
    totalMembers: 3,
    membersActive: 1,
    membersTrial: 0,
    membersExpired: 2,
    membersFrozen: 0,
    membersUnassigned: 0,
    checkInsToday: 0,
    pendingPaymentsCount: 0,
    outstandingInr: 0,
    revenueMtdInr: 0,
    expiringMemberships7d: 0,
    roster: [
      {
        name: 'Gaurav',
        email: 'g@test.com',
        status: 'active',
        plan: 'gold',
        trainerName: null,
      },
      {
        name: 'QA Member Gold Fit',
        email: 'qa@proton.me',
        status: 'expired',
        plan: 'gold',
        trainerName: null,
      },
      {
        name: 'QA Member Auto',
        email: 'auto@proton.me',
        status: 'expired',
        plan: 'gold',
        trainerName: null,
      },
    ],
    pendingPayments: [],
    checkInsTodayNames: [],
  },
};

describe('athraAiFallbackReply owner', () => {
  it('counts expired memberships separately from active roster', () => {
    const r = athraAiFallbackReply(
      'how many members have plan got expired?',
      ownerCtx,
    );
    expect(r.text).toMatch(/expired plan: 2/i);
    expect(r.text).not.toMatch(/Active members: 3/i);
    expect(r.href).toBe('/members');
  });

  it('reports active roster when asked', () => {
    const r = athraAiFallbackReply('How many active members?', ownerCtx);
    expect(r.text).toMatch(/1 active/i);
    expect(r.text).toMatch(/3/);
  });

  it('lists member names when asked', () => {
    const r = athraAiFallbackReply('can you tell the name of members?', ownerCtx);
    expect(r.text).toMatch(/Gaurav/i);
    expect(r.text).toMatch(/QA Member Gold Fit/i);
    expect(r.text).not.toMatch(/member accounts —/i);
  });

  it('lists expired names after follow-up using chat history', () => {
    const history = [
      {
        role: 'user' as const,
        text: 'how many members have membership got expired?',
      },
      {
        role: 'assistant' as const,
        text: 'Members with expired plan: 2',
      },
    ];
    const r = athraAiFallbackReply('tell me their names', ownerCtx, history);
    expect(r.text).toMatch(/QA Member Gold Fit/i);
    expect(r.text).toMatch(/QA Member Auto/i);
    expect(r.text).not.toMatch(/Gaurav/i);
  });
});