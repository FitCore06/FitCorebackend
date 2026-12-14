import { describe, expect, it } from 'vitest';
import {
  memberAiChatResult,
  memberAiFallbackReply,
  type MemberAiChatLink,
} from '../src/member-ai/member-ai-fallback.js';

describe('memberAiChatResult', () => {
  it('spreads all link fields for llm and fallback', () => {
    const link = { text: 'ok', href: '/m/support', extra: true } as MemberAiChatLink & {
      extra: boolean;
    };
    expect(memberAiChatResult(link, 'llm')).toEqual({
      text: 'ok',
      href: '/m/support',
      extra: true,
      source: 'llm',
    });
    expect(memberAiChatResult(link, 'fallback').source).toBe('fallback');
  });
});

describe('memberAiFallbackReply', () => {
  it('answers what is my name from member context', () => {
    const r = memberAiFallbackReply('what is my name', {
      memberName: 'Gaurav',
      gymName: 'Gold Fit',
      planName: 'Plan',
      planGoal: 'demo',
      planKind: 'member',
      todayDayId: 'mon',
      todayLabel: 'Monday',
      restDay: true,
      sessionTitle: 'Rest',
      exercises: [],
      membershipStatus: 'active',
      membershipEnds: null,
      trainerName: null,
      trainerEmail: null,
      trainerSpecialty: null,
      nutritionLogDate: '2025-12-14',
      dietPlanName: 'Plan',
      calorieGoal: 2200,
      caloriesConsumed: 0,
      caloriesRemaining: 2200,
      proteinGoalG: 150,
      proteinConsumedG: 0,
      mealsChecked: 0,
      mealsTotal: 4,
    });
    expect(r.text).toMatch(/Gaurav/i);
    expect(r.text).toMatch(/Gold Fit/i);
    expect(r.href).toBe('/m/profile');
    expect(r.text).not.toMatch(/^On "/);
  });

  it('routes membership questions to billing', () => {
    const r = memberAiFallbackReply('membership renew kaise kare');
    expect(r.href).toBe('/m/billing');
    expect(r.text).toMatch(/billing/i);
  });

  it('answers generic protein guidance without account context', () => {
    const r = memberAiFallbackReply('good protein sources for vegetarians');
    expect(r.text).toMatch(/1\.6–2\.2 g per kg/i);
  });

  it('routes personal nutrition questions to Diet without context', () => {
    const r = memberAiFallbackReply('mera protein kitna hai');
    expect(r.href).toBe('/m/plans?tab=diet');
    expect(r.text).toMatch(/Fitness → Diet/i);
    expect(r.text).not.toMatch(/1\.6–2\.2 g per kg/i);
  });

  it('uses diet plan protein when account context exists', () => {
    const r = memberAiFallbackReply('mera protein kitna hai', {
      memberName: 'QA',
      gymName: 'Gold Fit',
      planName: 'Plan',
      planGoal: 'demo',
      planKind: 'member',
      todayDayId: 'mon',
      todayLabel: 'Monday',
      restDay: true,
      sessionTitle: 'Rest',
      exercises: [],
      membershipStatus: 'active',
      membershipEnds: null,
      trainerName: null,
      trainerEmail: null,
      trainerSpecialty: null,
      nutritionLogDate: '2025-12-13',
      dietPlanName: 'Cut plan',
      calorieGoal: 2000,
      caloriesConsumed: 800,
      caloriesRemaining: 1200,
      proteinGoalG: 150,
      proteinConsumedG: 40,
      mealsChecked: 2,
      mealsTotal: 5,
    });
    expect(r.text).toMatch(/150/);
    expect(r.text).toMatch(/40/);
    expect(r.text).not.toMatch(/1\.6–2\.2 g per kg/i);
  });

  it('reads membership status from context', () => {
    const r = memberAiFallbackReply('meri membership active hai kya?', {
      memberName: 'QA',
      gymName: 'Gold Fit',
      planName: 'Plan',
      planGoal: 'demo',
      planKind: 'member',
      todayDayId: 'mon',
      todayLabel: 'Monday',
      restDay: true,
      sessionTitle: 'Rest',
      exercises: [],
      membershipStatus: 'expired',
      membershipEnds: '2025-11-01',
      trainerName: null,
      trainerEmail: null,
      trainerSpecialty: null,
      nutritionLogDate: '2025-12-13',
      dietPlanName: 'Plan',
      calorieGoal: 2200,
      caloriesConsumed: 0,
      caloriesRemaining: 2200,
      proteinGoalG: 150,
      proteinConsumedG: 0,
      mealsChecked: 0,
      mealsTotal: 4,
    });
    expect(r.text).toMatch(/expired/i);
    expect(r.text).toMatch(/2025-11-01/);
    expect(r.href).toBe('/m/billing');
  });

  it('uses weekly plan for train today when context provided', () => {
    const r = memberAiFallbackReply('What should I train today?', {
      memberName: 'QA',
      gymName: 'Gold Fit',
      planName: 'Push Pull',
      planGoal: 'hypertrophy',
      planKind: 'trainer',
      todayDayId: 'mon',
      todayLabel: 'Monday',
      restDay: false,
      sessionTitle: 'Push day',
      exercises: [
        { name: 'Bench press', sets: 3, reps: '8-10', restSec: 90 },
      ],
      membershipStatus: 'active',
      membershipEnds: null,
      trainerName: 'Sam Coach',
      trainerEmail: 'sam@gym.test',
      trainerSpecialty: 'Strength',
      nutritionLogDate: '2025-12-13',
      dietPlanName: 'Plan',
      calorieGoal: 2200,
      caloriesConsumed: 0,
      caloriesRemaining: 2200,
      proteinGoalG: 150,
      proteinConsumedG: 0,
      mealsChecked: 0,
      mealsTotal: 4,
    });
    expect(r.text).toMatch(/Bench press/i);
    expect(r.text).toMatch(/Monday/i);
  });

  it('answers calories left from diet context', () => {
    const r = memberAiFallbackReply('how much calories left on my today diet?', {
      memberName: 'QA',
      gymName: 'Gold Fit',
      planName: 'QA demo week',
      planGoal: 'demo',
      planKind: 'member',
      todayDayId: 'sun',
      todayLabel: 'Sunday',
      restDay: true,
      sessionTitle: 'Rest',
      exercises: [],
      membershipStatus: 'active',
      membershipEnds: null,
      trainerName: null,
      trainerEmail: null,
      trainerSpecialty: null,
      nutritionLogDate: '2025-12-13',
      dietPlanName: 'Cut plan',
      calorieGoal: 2000,
      caloriesConsumed: 1450,
      caloriesRemaining: 550,
      proteinGoalG: 150,
      proteinConsumedG: 95,
      mealsChecked: 3,
      mealsTotal: 5,
    });
    expect(r.text).toMatch(/550/);
    expect(r.text).toMatch(/1450/);
  });

  it('does not answer workout when user asks for trainer name', () => {
    const r = memberAiFallbackReply('who is my trainner?', {
      memberName: 'QA',
      gymName: 'Gold Fit',
      planName: 'QA demo week',
      planGoal: 'demo',
      planKind: 'member',
      todayDayId: 'sun',
      todayLabel: 'Sunday',
      restDay: true,
      sessionTitle: 'Rest',
      exercises: [],
      membershipStatus: 'active',
      membershipEnds: null,
      trainerName: 'Priya Trainer',
      trainerEmail: 'priya@gym.test',
      trainerSpecialty: null,
      nutritionLogDate: '2025-12-13',
      dietPlanName: 'Plan',
      calorieGoal: 2200,
      caloriesConsumed: 0,
      caloriesRemaining: 2200,
      proteinGoalG: 150,
      proteinConsumedG: 0,
      mealsChecked: 0,
      mealsTotal: 4,
    });
    expect(r.text).toMatch(/Priya Trainer/i);
    expect(r.text).not.toMatch(/rest day/i);
  });

  it('personalizes missing-trainer answer with member context', () => {
    const r = memberAiFallbackReply('who is my trainer', {
      memberName: 'QA',
      gymName: 'Gold Fit',
      planName: 'Plan',
      planGoal: 'demo',
      planKind: 'member',
      todayDayId: 'mon',
      todayLabel: 'Monday',
      restDay: true,
      sessionTitle: 'Rest',
      exercises: [],
      membershipStatus: 'active',
      membershipEnds: null,
      trainerName: null,
      trainerEmail: null,
      trainerSpecialty: null,
    });
    expect(r.text).toMatch(/^QA,/);
    expect(r.text).toMatch(/Gold Fit/);
    expect(r.href).toBe('/m/support');
  });
});