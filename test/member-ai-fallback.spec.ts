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
    });
    expect(r.text).toMatch(/Bench press/i);
    expect(r.text).toMatch(/Monday/i);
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
    });
    expect(r.text).toMatch(/Priya Trainer/i);
    expect(r.text).not.toMatch(/rest day/i);
  });
});