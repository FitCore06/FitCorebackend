import { describe, expect, it } from 'vitest';
import {
  athraAiFallbackReply,
  staffPreferFallbackBeforeLlm,
} from '../src/member-ai/staff-ai-fallback.js';
import type { AthraAiContext } from '../src/member-ai/athra-ai-context.types.js';
import { Role } from '../src/auth/auth.types.js';

const ownerCtx: AthraAiContext = {
  role: Role.GYM_ADMIN,
  userName: 'Admin',
  member: null,
  trainer: null,
  owner: {
    gymName: 'Gold Fit',
    gymSlug: 'gold-fit-006666',
    totalMembers: 3,
    membersActive: 1,
    membersTrial: 0,
    membersExpired: 2,
    membersFrozen: 0,
    membersUnassigned: 0,
    checkInsToday: 0,
    pendingPaymentsCount: 0,
    outstandingInr: 0,
    revenueMtdInr: 0,
    expiringMemberships7d: 0,
    roster: [
      {
        name: 'Gaurav',
        email: 'g@test.com',
        status: 'active',
        plan: 'gold',
        trainerName: null,
      },
      {
        name: 'QA Member Gold Fit',
        email: 'qa@proton.me',
        status: 'expired',
        plan: 'gold',
        trainerName: null,
      },
      {
        name: 'QA Member Auto',
        email: 'auto@proton.me',
        status: 'expired',
        plan: 'gold',
        trainerName: null,
      },
    ],
    pendingPayments: [],
    checkInsTodayNames: [],
    trainers: [
      {
        name: 'Vikram Coach',
        email: 'vikram@goldfit.in',
        specialty: 'Strength',
        floorStatus: 'on-floor',
        clientsCount: 4,
      },
      {
        name: 'Neha Sharma',
        email: 'neha@goldfit.in',
        specialty: 'Mobility',
        floorStatus: 'off',
        clientsCount: 2,
      },
    ],
    openIssuesCount: 1,
    issues: [
      {
        memberName: 'Gaurav',
        category: 'equipment',
        subject: 'Treadmill belt slipping',
        status: 'open',
        equipmentName: 'Treadmill #2',
      },
    ],
    equipment: [
      {
        name: 'Treadmill #2',
        branch: 'Main branch',
        status: 'needs-service',
        nextServiceLabel: 'Due now',
      },
    ],
    crmLeadsCount: 2,
    crmLeads: [
      {
        name: 'Rohan',
        stage: 'trial_scheduled',
        source: 'Instagram',
        nextAction: 'Call tomorrow',
      },
    ],
    trialLeadsCount: 1,
    bookings: [
      {
        memberName: 'Gaurav',
        trainerName: 'Vikram Coach',
        startAtLabel: 'Tue 7:00 AM',
        status: 'confirmed',
      },
    ],
    feedbackCount: 3,
    feedbackAvg: 4.7,
    recentFeedback: [
      {
        trainerName: 'Vikram Coach',
        memberName: 'Gaurav',
        rating: 5,
        feedbackText: 'Great form cues',
      },
    ],
    otherExpensesMtdInr: 4500,
    supplementSalesMtdInr: 3200,
    payrollPendingCount: 1,
    payrollTotalInr: 25000,
    pendingTrainerLeavesCount: 1,
  },
};

describe('athraAiFallbackReply owner', () => {
  it('counts expired memberships separately from active roster', () => {
    const r = athraAiFallbackReply(
      'how many members have plan got expired?',
      ownerCtx,
    );
    expect(r.text).toMatch(/expired plan: 2/i);
    expect(r.text).not.toMatch(/Active members: 3/i);
    expect(r.href).toBe('/members');
  });

  it('reports active roster when asked', () => {
    const r = athraAiFallbackReply('How many active members?', ownerCtx);
    expect(r.text).toMatch(/1 active/i);
    expect(r.text).toMatch(/3/);
  });

  it('lists member names when asked', () => {
    const r = athraAiFallbackReply('can you tell the name of members?', ownerCtx);
    expect(r.text).toMatch(/Gaurav/i);
    expect(r.text).toMatch(/QA Member Gold Fit/i);
    expect(r.text).not.toMatch(/member accounts —/i);
  });

  it('lists expired names after follow-up using chat history', () => {
    const history = [
      {
        role: 'user' as const,
        text: 'how many members have membership got expired?',
      },
      {
        role: 'assistant' as const,
        text: 'Members with expired plan: 2',
      },
    ];
    const r = athraAiFallbackReply('tell me their names', ownerCtx, history);
    expect(r.text).toMatch(/QA Member Gold Fit/i);
    expect(r.text).toMatch(/QA Member Auto/i);
    expect(r.text).not.toMatch(/Gaurav/i);
  });

  it('answers trainer count and names for Hinglish phrasing including typo', () => {
    const r = athraAiFallbackReply(
      'mere gym me kitne trainner hai?',
      ownerCtx,
      [],
      '/member-issues',
    );
    expect(r.text).toMatch(/2 trainer\(s\)/i);
    expect(r.text).toMatch(/Vikram Coach/i);
    expect(r.text).toMatch(/Neha Sharma/i);
    expect(r.href).toBe('/trainers');
    expect(r.text).not.toMatch(/member accounts —/i);
  });

  it('answers section-specific questions for issues, equipment, crm, bookings, and finance', () => {
    const issues = athraAiFallbackReply('any open member issues?', ownerCtx);
    expect(issues.text).toMatch(/Treadmill belt slipping/i);
    expect(issues.href).toBe('/member-issues');

    const eq = athraAiFallbackReply('equipment status?', ownerCtx);
    expect(eq.text).toMatch(/Treadmill #2/i);
    expect(eq.href).toBe('/equipment');

    const crm = athraAiFallbackReply('how many CRM leads?', ownerCtx);
    expect(crm.text).toMatch(/2 CRM lead/i);
    expect(crm.text).toMatch(/Rohan/i);
    expect(crm.href).toBe('/crm');

    const bookings = athraAiFallbackReply('show bookings', ownerCtx);
    expect(bookings.text).toMatch(/Vikram Coach/i);
    expect(bookings.href).toBe('/bookings');

    const expenses = athraAiFallbackReply('other expenses this month?', ownerCtx);
    expect(expenses.text).toMatch(/4500/);
    expect(expenses.href).toBe('/other-expenses');
  });

  it('uses current section context for vague questions like status or details', () => {
    const r = athraAiFallbackReply(
      'yaha kya status hai?',
      ownerCtx,
      [],
      '/member-issues',
    );
    expect(r.text).toMatch(/Member issues at Gold Fit/i);
    expect(r.text).toMatch(/Treadmill belt slipping/i);
    expect(r.href).toBe('/member-issues');
  });

  it('does not block LLM with generic owner snapshot unless summary is requested', () => {
    const snapshot = athraAiFallbackReply('my gym random question', ownerCtx);
    expect(
      staffPreferFallbackBeforeLlm(ownerCtx, snapshot, 'my gym random question'),
    ).toBe(false);

    const summary = athraAiFallbackReply('Dashboard summary', ownerCtx);
    expect(
      staffPreferFallbackBeforeLlm(ownerCtx, summary, 'Dashboard summary'),
    ).toBe(true);
  });

  it('answers trainer schedule, bookings, and feedback from trainer context', () => {
    const trainerCtx: AthraAiContext = {
      role: Role.TRAINER,
      userName: 'Vikram Coach',
      member: null,
      owner: null,
      trainer: {
        trainerName: 'Vikram Coach',
        gymName: 'Gold Fit',
        clients: [{ name: 'Gaurav', email: 'g@test.com' }],
        scheduleBlocks: [
          {
            timeLabel: '7:00 AM',
            title: 'Strength Floor',
            blockType: 'floor',
            durationMin: 60,
          },
        ],
        bookings: [
          {
            memberName: 'Gaurav',
            trainerName: 'Vikram Coach',
            startAtLabel: 'Tue 7:00 AM',
            status: 'confirmed',
          },
        ],
        pendingLeaveCount: 1,
        feedbackCount: 3,
        feedbackAvg: 4.8,
      },
    };

    const sched = athraAiFallbackReply('what is my schedule?', trainerCtx);
    expect(sched.text).toMatch(/Strength Floor/i);
    expect(sched.href).toBe('/m/schedule');

    const fb = athraAiFallbackReply('my feedback rating?', trainerCtx);
    expect(fb.text).toMatch(/4\.8/);
    expect(fb.href).toBe('/m/trainer-feedback');
  });
});