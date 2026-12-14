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
});