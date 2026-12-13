import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  logDateFromInstant,
  todayLogDate,
} from '../src/common/log-date.js';

describe('log-date', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('formats today in Asia/Kolkata', () => {
    vi.stubEnv('ATHRA_LOG_DATE_TZ', 'Asia/Kolkata');
    const iso = todayLogDate();
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('maps instant to calendar date in timezone', () => {
    const d = new Date('2025-06-15T20:30:00.000Z');
    expect(logDateFromInstant(d, 'Asia/Kolkata')).toBe('2025-06-16');
  });
});