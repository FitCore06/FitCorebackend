import { describe, expect, it } from 'vitest';
import { safeAppHref } from '../src/member-ai/safe-app-href.js';

describe('safeAppHref', () => {
  it('keeps in-app paths', () => {
    expect(safeAppHref('/m/plans?tab=diet')).toBe('/m/plans?tab=diet');
    expect(safeAppHref('/dashboard')).toBe('/dashboard');
  });

  it('drops off-site and protocol URLs', () => {
    expect(safeAppHref('https://evil.example')).toBeUndefined();
    expect(safeAppHref('//evil.example')).toBeUndefined();
    expect(safeAppHref('javascript:alert(1)')).toBeUndefined();
  });
});
