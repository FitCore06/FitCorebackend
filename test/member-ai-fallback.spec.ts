import { describe, expect, it } from 'vitest';
import { memberAiFallbackReply } from '../src/member-ai/member-ai-fallback.js';

describe('memberAiFallbackReply', () => {
  it('routes membership questions to billing', () => {
    const r = memberAiFallbackReply('membership renew kaise kare');
    expect(r.href).toBe('/m/billing');
    expect(r.text).toMatch(/billing/i);
  });

  it('answers protein in Hindi-ish phrasing', () => {
    const r = memberAiFallbackReply('protein kitna lena chahiye');
    expect(r.text).toMatch(/protein/i);
  });
});