import { describe, expect, it } from 'vitest';
import {
  isGenericMemberFallbackReply,
  memberPreferFallbackBeforeLlm,
} from '../src/member-ai/member-ai-routing.js';

describe('memberPreferFallbackBeforeLlm', () => {
  it('sends generic catch-all template to LLM', () => {
    const link = {
      text: 'On "random": I am Athra\'s fitness guide…',
      href: '/m/support',
    };
    expect(isGenericMemberFallbackReply(link)).toBe(true);
    expect(memberPreferFallbackBeforeLlm('random thing', null, link)).toBe(
      false,
    );
  });

  it('prefers non-generic app guidance fallback over LLM', () => {
    const link = {
      text: 'Gym check-in uses your QR on Check-in (active membership required).',
      href: '/m/check-in',
    };
    expect(memberPreferFallbackBeforeLlm('tell me about gyms in general', null, link)).toBe(
      true,
    );
  });
});