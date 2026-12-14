import { describe, expect, it } from 'vitest';
import { Role } from '../src/auth/auth.types.js';
import type { AthraAiContext } from '../src/member-ai/athra-ai-context.types.js';
import { athraAiLlmHref } from '../src/member-ai/member-ai-routing.js';

const memberCtx: AthraAiContext = {
  role: Role.MEMBER,
  userName: 'QA',
  member: null,
  trainer: null,
  owner: null,
};

describe('athraAiLlmHref', () => {
  it('maps member protein questions to Diet tab', () => {
    expect(athraAiLlmHref('how do I hit my protein goal?', memberCtx)).toBe(
      '/m/plans?tab=diet',
    );
  });

  it('maps owner payment questions to Payments', () => {
    const ownerCtx: AthraAiContext = {
      role: Role.GYM_ADMIN,
      userName: 'Admin',
      member: null,
      trainer: null,
      owner: null,
    };
    expect(athraAiLlmHref('who has pending UPI dues?', ownerCtx)).toBe(
      '/payments',
    );
  });

  it('does not reuse unrelated fallback paths for generic member coaching', () => {
    expect(athraAiLlmHref('tips for better sleep', memberCtx)).toBe('/m/support');
  });
});