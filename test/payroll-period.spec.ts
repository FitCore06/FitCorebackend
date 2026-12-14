import { describe, expect, it } from 'vitest';
import {
  countCompletedInPeriod,
  PAYROLL_BASE_INR,
  PAYROLL_SESSION_COMMISSION_INR,
  payrollPeriodRange,
  trainerNamesMatch,
} from '../src/gym-ops/payroll-period.js';

describe('payroll period', () => {
  it('parses Dec 2026 as an IST month ending 2026-12-31', () => {
    const range = payrollPeriodRange('Dec 2026');
    expect(range.issuedOn).toBe('2026-12-31');
    expect(range.start.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-31T18:30:00.000Z');
  });

  it('parses YYYY-MM', () => {
    expect(payrollPeriodRange('2026-01').issuedOn).toBe('2026-01-31');
  });

  it('rejects a junk period', () => {
    expect(() => payrollPeriodRange('this month')).toThrow(/Unrecognised payroll period/);
  });

  it('counts only completions inside the month', () => {
    const range = payrollPeriodRange('Dec 2026');
    const counts = countCompletedInPeriod(
      [
        { trainerUserId: 't1', completedAt: new Date('2026-12-02T10:00:00+05:30') },
        { trainerUserId: 't1', completedAt: new Date('2026-11-30T10:00:00+05:30') },
        { trainerUserId: 't2', completedAt: new Date('2026-12-31T23:00:00+05:30') },
        { trainerUserId: 't2', completedAt: new Date('2027-01-01T00:30:00+05:30') },
      ],
      range.start,
      range.end,
    );
    expect(counts.get('t1')).toBe(1);
    expect(counts.get('t2')).toBe(1);
    expect(1 * PAYROLL_SESSION_COMMISSION_INR + PAYROLL_BASE_INR).toBe(18450);
  });

  it('matches trainer names ignoring case and surrounding space', () => {
    expect(trainerNamesMatch(' Amit ', 'amit')).toBe(true);
    expect(trainerNamesMatch('Amit', 'Anita')).toBe(false);
  });
});
