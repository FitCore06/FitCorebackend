import { describe, expect, it } from 'vitest';
import {
  looksLikeMemberAccountQuestion,
  tryMemberAccountContextReply,
} from '../src/member-ai/member-account-context-reply.js';

const ctx = {
  memberName: 'Gaurav',
  gymName: 'Gold Fit',
  planName: 'Push Pull',
  planGoal: 'strength',
  planKind: 'trainer',
  todayDayId: 'mon',
  todayLabel: 'Monday',
  restDay: false,
  sessionTitle: 'Push',
  exercises: [{ name: 'Bench press', sets: 3, reps: '8-10', restSec: 90 }],
  membershipStatus: 'active',
  membershipEnds: '2026-01-01',
  trainerName: 'Priya',
  trainerEmail: 'p@gym.test',
  trainerSpecialty: 'Strength',
  nutritionLogDate: '2025-12-14',
  dietPlanName: 'Cut',
  calorieGoal: 2200,
  caloriesConsumed: 1200,
  caloriesRemaining: 1000,
  proteinGoalG: 150,
  proteinConsumedG: 80,
  mealsChecked: 2,
  mealsTotal: 5,
  openIssuesCount: 1,
  recentIssues: [
    { subject: 'Locker key broken', status: 'open', category: 'facility' },
  ],
  pendingPaymentsCount: 1,
  pendingPaymentsInr: 1500,
  upcomingBookings: [
    { trainerName: 'Priya', startAtLabel: 'Wed 6:00 PM', status: 'confirmed' },
  ],
  checkInsCount: 7,
  lastCheckInAt: '2025-12-14',
};

describe('member account context (no per-phrase intents)', () => {
  it('detects varied account phrasing', () => {
    expect(looksLikeMemberAccountQuestion('bhai mera gym kaunsa hai')).toBe(true);
    expect(looksLikeMemberAccountQuestion('benefits of creatine')).toBe(false);
  });

  it('answers gym question without a dedicated gym intent', () => {
    const r = tryMemberAccountContextReply('which gym am I enrolled in', ctx);
    expect(r?.text).toMatch(/Gold Fit/);
  });

  it('falls back to snapshot for vague account ask', () => {
    const r = tryMemberAccountContextReply('tell me everything about my account', ctx);
    expect(r?.text).toMatch(/Gaurav/);
    expect(r?.text).toMatch(/Priya/);
    expect(r?.text).toMatch(/1200/);
  });

  it('answers member section questions for issues, bookings, and pending payments', () => {
    const issue = tryMemberAccountContextReply('what is my issue status?', ctx);
    expect(issue?.text).toMatch(/Locker key broken/i);

    const booking = tryMemberAccountContextReply('my bookings?', ctx);
    expect(booking?.text).toMatch(/Wed 6:00 PM/i);

    const section = tryMemberAccountContextReply(
      'yaha kya status hai?',
      ctx,
      '/m/billing',
    );
    expect(section?.text).toMatch(/1500/);
    expect(section?.href).toBe('/m/billing');
  });
});