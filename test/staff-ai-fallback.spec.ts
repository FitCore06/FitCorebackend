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
});