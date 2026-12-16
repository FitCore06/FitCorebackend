import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { HqGuard } from '../src/platform/hq.guard.js';
import type { AuthUserPayload } from '../src/auth/auth.types.js';

function ctx(user?: AuthUserPayload) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as never;
}

describe('Athra HQ guard', () => {
  const guard = new HqGuard();

  it('allows ATHRA_HQ', () => {
    expect(
      guard.canActivate(
        ctx({
          id: 'hq',
          email: 'hq@athra.test',
          name: 'HQ',
          platformRole: 'ATHRA_HQ',
          roles: [],
        }),
      ),
    ).toBe(true);
  });

  it('blocks missing user', () => {
    expect(() => guard.canActivate(ctx())).toThrow(ForbiddenException);
  });

  it('blocks members and trainers', () => {
    for (const role of ['MEMBER', 'TRAINER'] as const) {
      expect(() =>
        guard.canActivate(
          ctx({
            id: role,
            email: `${role.toLowerCase()}@gym.test`,
            name: role,
            platformRole: null,
            roles: [
              {
                gymId: 'g',
                gymSlug: 'demo-gym',
                gymName: 'Demo',
                role,
              },
            ],
          }),
        ),
      ).toThrow(ForbiddenException);
    }
  });

  it('blocks gym owners', () => {
    expect(() =>
      guard.canActivate(
        ctx({
          id: 'owner',
          email: 'owner@gym.test',
          name: 'Owner',
          platformRole: null,
          roles: [
            {
              gymId: 'g',
              gymSlug: 'demo-gym',
              gymName: 'Demo',
              role: 'GYM_ADMIN',
            },
          ],
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
