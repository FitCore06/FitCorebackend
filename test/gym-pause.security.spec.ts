import { describe, expect, it } from 'vitest';
import {
  gymSlugFromRequest,
  isGymActive,
  isPauseExemptPath,
} from '../src/common/gym-pause.js';

describe('gym pause guards', () => {
  it('treats only active gyms as open', () => {
    expect(isGymActive('active')).toBe(true);
    expect(isGymActive('paused')).toBe(false);
    expect(isGymActive('suspended')).toBe(false);
  });

  it('keeps auth, HQ, health, and webhooks reachable while paused', () => {
    expect(isPauseExemptPath('/api/v1/auth/me')).toBe(true);
    expect(isPauseExemptPath('/api/v1/platform/gyms')).toBe(true);
    expect(isPauseExemptPath('/api/v1/health')).toBe(true);
    expect(isPauseExemptPath('/api/v1/payments/razorpay/webhook')).toBe(true);
    expect(isPauseExemptPath('/api/v1/gym-ops/plans?gymSlug=demo-gym')).toBe(false);
    expect(isPauseExemptPath('/api/v1/members')).toBe(false);
  });

  it('reads gymSlug from query, params, or body', () => {
    expect(
      gymSlugFromRequest({
        query: { gymSlug: 'Demo-Gym' },
        params: {},
        body: {},
      } as never),
    ).toBe('demo-gym');
    expect(
      gymSlugFromRequest({
        query: {},
        params: { gymSlug: 'alpha' },
        body: {},
      } as never),
    ).toBe('alpha');
    expect(
      gymSlugFromRequest({
        query: {},
        params: {},
        body: { gymSlug: 'Beta' },
      } as never),
    ).toBe('beta');
  });
});
