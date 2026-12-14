import { Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentsService } from '../assignments/assignments.service.js';
import type { AuthUserPayload } from '../auth/auth.types.js';
import { Role } from '../auth/auth.types.js';
import { todayLogDate } from '../common/log-date.js';
import { FitnessService } from '../fitness/fitness.service.js';
import type {
  DietTemplateDto,
  WeeklyWorkoutPlanDto,
  WorkoutExerciseDto,
} from '../fitness/fitness.types.js';
import { NutritionHistoryService } from '../nutrition/nutrition-history.service.js';
import { loadGymRoster } from '../members/members-roster.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { primaryAthraAiRole, roleBinding } from './athra-ai-role.js';
import type {
  AthraAiContext,
  AthraAiOwnerContext,
  AthraAiTrainerContext,
} from './athra-ai-context.types.js';

export type MemberAiMemberContext = {
  memberName: string;
  gymName: string;
  planName: string;
  planGoal: string;
  planKind: string;
  todayDayId: string;
  todayLabel: string;
  restDay: boolean;
  sessionTitle: string;
  exercises: { name: string; sets: number; reps: string; restSec: number }[];
  membershipStatus: string | null;
  membershipEnds: string | null;
  trainerName: string | null;
  trainerEmail: string | null;
  trainerSpecialty: string | null;
  nutritionLogDate: string;
  dietPlanName: string;
  calorieGoal: number;
  caloriesConsumed: number;
  caloriesRemaining: number;
  proteinGoalG: number;
  proteinConsumedG: number;
  mealsChecked: number;
  mealsTotal: number;
  openIssuesCount?: number;
  recentIssues?: { subject: string; status: string; category: string }[];
  pendingPaymentsCount?: number;
  pendingPaymentsInr?: number;
  upcomingBookings?: { trainerName: string; startAtLabel: string; status: string }[];
  checkInsCount?: number;
  lastCheckInAt?: string | null;
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function mealChecklistMacros(plan: DietTemplateDto, doneIds: Set<string>) {
  let calories = 0;
  let proteinG = 0;
  let mealCount = 0;
  for (const meal of plan.meals ?? []) {
    if (!doneIds.has(meal.id)) continue;
    mealCount += 1;
    calories += meal.calories;
    proteinG += meal.proteinG;
  }
  return { calories, proteinG, mealCount };
}

const DAY_LABELS: Record<string, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const MEMBER_TZ = 'Asia/Kolkata';

const LONG_WEEKDAY_TO_DAY_ID: Record<string, string> = {
  sunday: 'sun',
  monday: 'mon',
  tuesday: 'tue',
  wednesday: 'wed',
  thursday: 'thu',
  friday: 'fri',
  saturday: 'sat',
};

/** Weekday id for workout plans; always derived in IST (Asia/Kolkata). */
function todayDayIdForMember(now = new Date()): string {
  const shortKey = new Intl.DateTimeFormat('en-US', {
    timeZone: MEMBER_TZ,
    weekday: 'short',
  })
    .format(now)
    .slice(0, 3)
    .toLowerCase();
  if (shortKey in DAY_LABELS) return shortKey;

  const longWeekday = new Intl.DateTimeFormat('en-US', {
    timeZone: MEMBER_TZ,
    weekday: 'long',
  })
    .format(now)
    .toLowerCase();
  return LONG_WEEKDAY_TO_DAY_ID[longWeekday] ?? 'mon';
}

function emptyWeeklyWorkoutPlan(): WeeklyWorkoutPlanDto {
  return {
    id: 'none',
    name: 'No workout plan',
    goal: 'General fitness',
    days: [],
    updatedAt: new Date().toISOString(),
    source: 'default',
  };
}

function summarizeExercises(exercises: WorkoutExerciseDto[], max = 12) {
  return exercises
    .filter((e) => e.name.trim().length > 0)
    .slice(0, max)
    .map((e) => ({
      name: e.name.trim(),
      sets: e.sets,
      reps: e.reps,
      restSec: e.restSec,
    }));
}

@Injectable()
export class MemberAiContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fitness: FitnessService,
    private readonly assignments: AssignmentsService,
    private readonly nutritionHistory: NutritionHistoryService,
  ) {}

  async forUser(user: AuthUserPayload): Promise<AthraAiContext | null> {
    const role = primaryAthraAiRole(user);
    if (!role) return null;
    const bind = roleBinding(user, role);
    const userName = user.name?.trim() || 'User';

  if (role === Role.MEMBER) {
      const member = await this.buildMemberContext(user);
      return {
        role,
        userName,
        member,
        trainer: null,
        owner: null,
      };
    }
    if (role === Role.TRAINER) {
      const trainer = await this.buildTrainerContext(user, bind?.gymId, bind?.gymName);
      return { role, userName, member: null, trainer, owner: null };
    }
    const owner = await this.buildOwnerContext(user, bind?.gymId, bind?.gymSlug);
    return {
      role,
      userName,
      member: null,
      trainer: null,
      owner,
    };
  }

  toFullPromptBlock(ctx: AthraAiContext, section?: string): string {
    const sectionHeader = section?.trim() ? `Current app section: ${section.trim()}` : '';
    if (ctx.role === Role.MEMBER && ctx.member) {
      const base = this.toPromptBlock(ctx.member);
      return sectionHeader ? `${sectionHeader}\n${base}` : base;
    }
    if (ctx.role === Role.TRAINER && ctx.trainer) {
      const t = ctx.trainer;
      const names = t.clients
        .slice(0, 20)
        .map((c) => `- ${c.name} (${c.email})`)
        .join('\n');
      const schedule = (t.scheduleBlocks ?? [])
        .slice(0, 15)
        .map((b) => `- ${b.timeLabel}: ${b.title} (${b.blockType})`)
        .join('\n');
      const bookings = (t.bookings ?? [])
        .slice(0, 15)
        .map((b) => `- ${b.memberName} @ ${b.startAtLabel} (${b.status})`)
        .join('\n');
      return [
        ...(sectionHeader ? [sectionHeader] : []),
        `Trainer: ${t.trainerName}`,
        `Gym: ${t.gymName}`,
        `Assigned members (${t.clients.length}):`,
        names || '- none',
        schedule ? `Schedule blocks:\n${schedule}` : 'Schedule blocks: none',
        bookings ? `Session bookings:\n${bookings}` : 'Session bookings: none',
        `Pending leave requests: ${t.pendingLeaveCount ?? 0}`,
        `Member feedback: ${t.feedbackCount ?? 0} reviews${t.feedbackAvg != null ? ` (avg ${t.feedbackAvg}★)` : ''}`,
        'Answer using this live account data. App areas: /m/clients, /m/schedule, /m/trainer-plans, /m/messages.',
      ].join('\n');
    }
    if (ctx.role === Role.GYM_ADMIN && ctx.owner) {
      const o = ctx.owner;
      const trainers = o.trainers ?? [];
      const issues = o.issues ?? [];
      const equipment = o.equipment ?? [];
      const crmLeads = o.crmLeads ?? [];
      const bookings = o.bookings ?? [];
      const feedback = o.recentFeedback ?? [];
      const branches = o.branches ?? [];
      const plans = o.membershipPlans ?? [];
      return [
        ...(sectionHeader ? [sectionHeader] : []),
        `Gym owner: ${ctx.userName}`,
        `Gym: ${o.gymName} (${o.gymSlug})`,
        `Trainers (${trainers.length}): ${
          trainers.length
            ? trainers
                .map(
                  (tr) =>
                    `${tr.name} (${tr.specialty}, ${tr.floorStatus}, ${tr.clientsCount} clients)`,
                )
                .join('; ')
            : 'none'
        }`,
        `Member accounts: ${o.totalMembers} (active: ${o.membersActive}, trial: ${o.membersTrial}, expired: ${o.membersExpired}, frozen: ${o.membersFrozen}, unassigned: ${o.membersUnassigned})`,
        `Check-ins today: ${o.checkInsToday}${o.checkInsTodayNames.length ? ` (${o.checkInsTodayNames.join(', ')})` : ''}`,
        `Pending payments: ${o.pendingPaymentsCount} (₹${o.outstandingInr} outstanding)`,
        `Revenue MTD: ₹${o.revenueMtdInr}; Supplement sales MTD: ₹${o.supplementSalesMtdInr ?? 0}; Other expenses MTD: ₹${o.otherExpensesMtdInr ?? 0}`,
        `Payroll runs: ${o.payrollPendingCount ?? 0} pending (total ₹${o.payrollTotalInr ?? 0})`,
        `Memberships expiring in 7 days: ${o.expiringMemberships7d}`,
        `Open member issues: ${o.openIssuesCount ?? 0}${
          issues.length
            ? `\n${issues
                .slice(0, 12)
                .map(
                  (i) =>
                    `- [${i.status}] ${i.memberName}: ${i.subject} (${i.category}${i.equipmentName ? `, ${i.equipmentName}` : ''})`,
                )
                .join('\n')}`
            : ''
        }`,
        `Equipment (${equipment.length}): ${
          equipment.length
            ? equipment
                .slice(0, 15)
                .map((e) => `${e.name} [${e.status}, ${e.branch}]`)
                .join('; ')
            : 'none'
        }`,
        `CRM leads (${o.crmLeadsCount ?? 0}), Trial leads (${o.trialLeadsCount ?? 0})${
          crmLeads.length
            ? `: ${crmLeads
                .slice(0, 10)
                .map((l) => `${l.name} (${l.stage})`)
                .join('; ')}`
            : ''
        }`,
        `Bookings (${bookings.length}): ${
          bookings.length
            ? bookings
                .slice(0, 10)
                .map((b) => `${b.memberName} w/ ${b.trainerName} @ ${b.startAtLabel} (${b.status})`)
                .join('; ')
            : 'none'
        }`,
        `Trainer feedback: ${o.feedbackCount ?? 0} reviews${o.feedbackAvg != null ? ` (avg ${o.feedbackAvg}★)` : ''}${
          feedback.length
            ? ` — latest: ${feedback
                .slice(0, 5)
                .map((f) => `${f.trainerName} ${f.rating}★ by ${f.memberName}`)
                .join('; ')}`
            : ''
        }`,
        `Trainer leave requests pending: ${o.pendingTrainerLeavesCount ?? 0}`,
        `Branches (${branches.length}): ${branches.map((b) => `${b.name} (${b.status})`).join(', ') || 'none'}`,
        `Membership plans (${plans.length}): ${plans.map((p) => `${p.name} ₹${p.priceInr}/${p.durationLabel}`).join(', ') || 'none'}`,
        o.pendingPayments.length
          ? `Pending payments:\n${o.pendingPayments
              .slice(0, 15)
              .map((p) => `- ${p.memberName}: ₹${p.amountInr}`)
              .join('\n')}`
          : 'Pending payments: none',
        o.roster.length
          ? `Member roster (quote exact names/status/plan):\n${o.roster
              .slice(0, 40)
              .map(
                (m) =>
                  `- ${m.name} | ${m.status} | plan ${m.plan}${m.trainerName ? ` | trainer ${m.trainerName}` : ''}`,
              )
              .join('\n')}`
          : 'Member roster: empty',
        'Answer strictly for the user’s specific question and current section using exact figures/names above.',
      ].join('\n');
    }
    return '';
  }

  private async buildTrainerContext(
    user: AuthUserPayload,
    gymId: string | undefined,
    gymName: string | undefined,
  ): Promise<AthraAiTrainerContext> {
    const clients = await this.assignments.listTrainerClients(user);
    if (!gymId) {
      return {
        trainerName: user.name?.trim() || 'Trainer',
        gymName: gymName ?? 'Gym',
        clients,
      };
    }

    const [scheduleBlocks, bookings, pendingLeaveCount, feedbackRows, feedbackAgg] =
      await Promise.all([
        this.prisma.trainerScheduleBlock.findMany({
          where: { gymId, trainerUserId: user.id },
          orderBy: { sortOrder: 'asc' },
          take: 20,
          select: { timeLabel: true, title: true, blockType: true, durationMin: true },
        }),
        this.prisma.sessionBooking.findMany({
          where: { gymId, trainerUserId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 15,
          include: { member: { select: { name: true } } },
        }),
        this.prisma.trainerLeaveRequest.count({
          where: { gymId, trainerUserId: user.id, status: 'pending' },
        }),
        this.prisma.trainerFeedback.count({
          where: { gymId, trainerUserId: user.id },
        }),
        this.prisma.trainerFeedback.aggregate({
          where: { gymId, trainerUserId: user.id },
          _avg: { rating: true },
        }),
      ]);

    return {
      trainerName: user.name?.trim() || 'Trainer',
      gymName: gymName ?? 'Gym',
      clients,
      scheduleBlocks,
      bookings: bookings.map((b) => ({
        memberName: b.member.name,
        trainerName: user.name?.trim() || 'Trainer',
        startAtLabel: b.startAtLabel,
        status: b.status,
      })),
      pendingLeaveCount,
      feedbackCount: feedbackRows,
      feedbackAvg:
        feedbackAgg._avg.rating != null
          ? Number(feedbackAgg._avg.rating.toFixed(1))
          : null,
    };
  }

  private async buildOwnerContext(
    user: AuthUserPayload,
    gymId: string | undefined,
    gymSlug: string | undefined,
  ): Promise<AthraAiOwnerContext | null> {
    if (!gymId || !gymSlug) return null;
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const horizon7 = new Date(today);
    horizon7.setUTCDate(horizon7.getUTCDate() + 7);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

    const [
      rosterSnap,
      checkInsTodayRows,
      pending,
      pendingCount,
      paidMtd,
      expiringMemberships7d,
      tenant,
      pendingRows,
      trainerRoles,
      trainerProfiles,
      trainerClientCounts,
      openIssuesCount,
      issueRows,
      equipmentRows,
      crmLeadsCount,
      crmLeadRows,
      trialLeadsCount,
      bookingRows,
      feedbackAgg,
      feedbackCount,
      feedbackRows,
      expensesMtd,
      supplementsMtd,
      payrollRuns,
      branches,
      membershipPlans,
      pendingTrainerLeavesCount,
    ] = await Promise.all([
      loadGymRoster(this.prisma, gymId),
      this.prisma.memberCheckIn.findMany({
        where: { gymId, checkInAt: { gte: today } },
        include: { member: { select: { name: true } } },
        orderBy: { checkInAt: 'desc' },
        take: 30,
      }),
      this.prisma.gymPayment.aggregate({
        where: { gymId, status: 'pending' },
        _sum: { amountInr: true },
      }),
      this.prisma.gymPayment.count({
        where: { gymId, status: 'pending' },
      }),
      this.prisma.gymPayment.aggregate({
        where: {
          gymId,
          status: 'paid',
          createdAt: { gte: monthStart },
        },
        _sum: { amountInr: true },
      }),
      this.prisma.memberMembership.count({
        where: {
          gymId,
          status: { in: ['active', 'trial'] },
          endsAt: { gte: today, lte: horizon7 },
        },
      }),
      this.prisma.tenant.findUnique({ where: { id: gymId }, select: { name: true } }),
      this.prisma.gymPayment.findMany({
        where: { gymId, status: 'pending' },
        include: { member: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.userTenantRole.findMany({
        where: { gymId, role: Role.TRAINER },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      this.prisma.trainerProfile.findMany({
        where: { gymId },
        select: { userId: true, specialty: true, floorStatus: true },
      }),
      this.prisma.memberTrainerAssignment.groupBy({
        by: ['trainerUserId'],
        where: { gymId, active: true },
        _count: { _all: true },
      }),
      this.prisma.memberIssue.count({
        where: { gymId, status: 'open' },
      }),
      this.prisma.memberIssue.findMany({
        where: { gymId },
        include: { member: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      this.prisma.gymEquipment.findMany({
        where: { gymId },
        select: { name: true, branch: true, status: true, nextServiceLabel: true },
        take: 30,
      }),
      this.prisma.crmLead.count({ where: { gymId } }),
      this.prisma.crmLead.findMany({
        where: { gymId },
        select: { name: true, stage: true, source: true, nextAction: true },
        orderBy: { updatedAt: 'desc' },
        take: 15,
      }),
      this.prisma.trialLead.count({ where: { gymId } }),
      this.prisma.sessionBooking.findMany({
        where: { gymId },
        include: {
          member: { select: { name: true } },
          trainer: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      this.prisma.trainerFeedback.aggregate({
        where: { gymId },
        _avg: { rating: true },
      }),
      this.prisma.trainerFeedback.count({ where: { gymId } }),
      this.prisma.trainerFeedback.findMany({
        where: { gymId },
        include: {
          member: { select: { name: true } },
          trainer: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.gymOtherExpense.aggregate({
        where: { gymId, paidAt: { gte: monthStart } },
        _sum: { amountInr: true },
      }),
      this.prisma.gymSupplementSale.aggregate({
        where: { gymId, createdAt: { gte: monthStart } },
        _sum: { amountInr: true },
      }),
      this.prisma.trainerPayrollRun.findMany({
        where: { gymId },
        select: { baseInr: true, commissionInr: true, status: true },
      }),
      this.prisma.branch.findMany({
        where: { gymId },
        select: { name: true, status: true },
      }),
      this.prisma.gymMembershipPlan.findMany({
        where: { gymId },
        select: { name: true, durationLabel: true, priceInr: true },
      }),
      this.prisma.trainerLeaveRequest.count({
        where: { gymId, status: 'pending' },
      }),
    ]);

    const profileByTrainer = new Map(trainerProfiles.map((p) => [p.userId, p]));
    const clientsByTrainer = new Map(
      trainerClientCounts.map((c) => [c.trainerUserId, c._count._all]),
    );
    const trainers = trainerRoles.map((r) => {
      const p = profileByTrainer.get(r.userId);
      return {
        name: r.user.name,
        email: r.user.email,
        specialty: p?.specialty ?? 'General fitness',
        floorStatus: p?.floorStatus ?? 'off',
        clientsCount: clientsByTrainer.get(r.userId) ?? 0,
      };
    });

    const payrollPendingCount = payrollRuns.filter(
      (p) => p.status.toLowerCase() !== 'paid',
    ).length;
    const payrollTotalInr = payrollRuns.reduce(
      (sum, p) => sum + p.baseInr + p.commissionInr,
      0,
    );

    const roster = rosterSnap.tally;
    const checkInNames: string[] = [];
    const seenCheckInNames = new Set<string>();
    for (const row of checkInsTodayRows) {
      const name = row.member.name;
      if (seenCheckInNames.has(name)) continue;
      seenCheckInNames.add(name);
      checkInNames.push(name);
    }

    return {
      gymName: tenant?.name ?? 'Gym',
      gymSlug,
      totalMembers: roster.totalMembers,
      membersActive: roster.active,
      membersTrial: roster.trial,
      membersExpired: roster.expired,
      membersFrozen: roster.frozen,
      membersUnassigned: roster.unassigned,
      checkInsToday: checkInsTodayRows.length,
      pendingPaymentsCount: pendingCount,
      outstandingInr: pending._sum.amountInr ?? 0,
      revenueMtdInr: paidMtd._sum.amountInr ?? 0,
      expiringMemberships7d,
      roster: rosterSnap.members,
      pendingPayments: pendingRows.map((p) => ({
        memberName: p.member.name,
        amountInr: p.amountInr,
      })),
      checkInsTodayNames: checkInNames,
      trainers,
      openIssuesCount,
      issues: issueRows.map((i) => ({
        memberName: i.member.name,
        category: i.category,
        subject: i.subject,
        status: i.status,
        equipmentName: i.equipmentName,
      })),
      equipment: equipmentRows,
      crmLeadsCount,
      crmLeads: crmLeadRows,
      trialLeadsCount,
      bookings: bookingRows.map((b) => ({
        memberName: b.member.name,
        trainerName: b.trainer.name,
        startAtLabel: b.startAtLabel,
        status: b.status,
      })),
      feedbackCount,
      feedbackAvg:
        feedbackAgg._avg.rating != null
          ? Number(feedbackAgg._avg.rating.toFixed(1))
          : null,
      recentFeedback: feedbackRows.map((f) => ({
        trainerName: f.trainer.name,
        memberName: f.member.name,
        rating: f.rating,
        feedbackText: f.feedbackText,
      })),
      otherExpensesMtdInr: expensesMtd._sum.amountInr ?? 0,
      supplementSalesMtdInr: supplementsMtd._sum.amountInr ?? 0,
      payrollPendingCount,
      payrollTotalInr,
      branches,
      membershipPlans,
      pendingTrainerLeavesCount,
    };
  }

  private async buildMemberContext(
    user: AuthUserPayload,
  ): Promise<MemberAiMemberContext | null> {
    const memberRole = user.roles.find((r) => r.role === Role.MEMBER);
    if (!memberRole) return null;
    return this.memberContextForRole(user, memberRole.gymId, memberRole.gymName);
  }

  private async memberContextForRole(
    user: AuthUserPayload,
    gymId: string,
    gymName: string,
  ): Promise<MemberAiMemberContext | null> {
    let plan: WeeklyWorkoutPlanDto;
    let kind: 'trainer' | 'member' | 'default';
    try {
      const resolved = await this.fitness.myWorkoutPlan(user);
      const raw = resolved.plan;
      plan = {
        ...emptyWeeklyWorkoutPlan(),
        ...(raw ?? {}),
        days: Array.isArray(raw?.days) ? raw.days : [],
      };
      kind = resolved.kind;
    } catch (error) {
      if (error instanceof NotFoundException) {
        plan = emptyWeeklyWorkoutPlan();
        kind = 'default';
      } else {
        throw error;
      }
    }
    const assignment = await this.assignments.getMyAssignment(user);

    const logDate = todayLogDate();
    const [dietPlan, doneMealIds, foodSummary] = await Promise.all([
      this.fitness.myDietPlan(user).catch(() => null),
      this.fitness.listDietMealLogs(user, logDate).catch(() => [] as string[]),
      this.nutritionHistory
        .dailySummary(user, logDate)
        .catch(() => ({
          logDate,
          entryCount: 0,
          calories: 0,
          proteinG: 0,
          carbsG: 0,
          fatG: 0,
        })),
    ]);
    const doneSet = new Set(doneMealIds);
    const mealMacros = dietPlan
      ? mealChecklistMacros(dietPlan, doneSet)
      : { calories: 0, proteinG: 0, mealCount: 0 };
    const caloriesConsumed = round1(foodSummary.calories + mealMacros.calories);
    const proteinConsumedG = round1(foodSummary.proteinG + mealMacros.proteinG);
    const calorieGoal = dietPlan?.dailyCalories ?? 2200;
    const proteinGoalG = dietPlan?.proteinG ?? 150;
    const caloriesRemaining = round1(calorieGoal - caloriesConsumed);

    const todayDayId = todayDayIdForMember();
    const planDays = plan.days;
    const today =
      planDays.find((d) => d.dayId === todayDayId) ??
      planDays[0] ?? {
        dayId: todayDayId,
        restDay: true,
        title: 'Rest',
        exercises: [],
      };

    const [membership, recentIssues, pendingPayments, upcomingBookings, checkInsCount, lastCheckIn] =
      await Promise.all([
        this.prisma.memberMembership.findFirst({
          where: { gymId, memberUserId: user.id },
          orderBy: { updatedAt: 'desc' },
          select: { status: true, endsAt: true },
        }),
        this.prisma.memberIssue.findMany({
          where: { gymId, memberUserId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { subject: true, status: true, category: true },
        }),
        this.prisma.gymPayment.aggregate({
          where: { gymId, memberUserId: user.id, status: 'pending' },
          _count: { _all: true },
          _sum: { amountInr: true },
        }),
        this.prisma.sessionBooking.findMany({
          where: { gymId, memberUserId: user.id, status: { not: 'cancelled' } },
          include: { trainer: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
        this.prisma.memberCheckIn.count({
          where: { gymId, memberUserId: user.id },
        }),
        this.prisma.memberCheckIn.findFirst({
          where: { gymId, memberUserId: user.id },
          orderBy: { checkInAt: 'desc' },
          select: { checkInAt: true },
        }),
      ]);

    const openIssuesCount = recentIssues.filter((i) => i.status === 'open').length;

    return {
      memberName: user.name?.trim() || 'Member',
      gymName,
      planName: plan.name,
      planGoal: plan.goal,
      planKind: kind,
      todayDayId,
      todayLabel: DAY_LABELS[todayDayId] ?? todayDayId,
      restDay: today.restDay,
      sessionTitle: today.title,
      exercises: today.restDay ? [] : summarizeExercises(today.exercises),
      membershipStatus: membership?.status ?? null,
      membershipEnds: membership?.endsAt
        ? membership.endsAt.toISOString().slice(0, 10)
        : null,
      trainerName: assignment?.trainer.name?.trim() ?? null,
      trainerEmail: assignment?.trainer.email?.trim() ?? null,
      trainerSpecialty: assignment?.trainer.specialty?.trim() ?? null,
      nutritionLogDate: logDate,
      dietPlanName: dietPlan?.name ?? 'Diet plan',
      calorieGoal,
      caloriesConsumed,
      caloriesRemaining,
      proteinGoalG,
      proteinConsumedG,
      mealsChecked: mealMacros.mealCount,
      mealsTotal: dietPlan?.meals?.length ?? 0,
      openIssuesCount,
      recentIssues,
      pendingPaymentsCount: pendingPayments._count._all,
      pendingPaymentsInr: pendingPayments._sum.amountInr ?? 0,
      upcomingBookings: upcomingBookings.map((b) => ({
        trainerName: b.trainer.name,
        startAtLabel: b.startAtLabel,
        status: b.status,
      })),
      checkInsCount,
      lastCheckInAt: lastCheckIn?.checkInAt
        ? lastCheckIn.checkInAt.toISOString().slice(0, 10)
        : null,
    };
  }

  toPromptBlock(ctx: MemberAiMemberContext): string {
    const lines = [
      `Member: ${ctx.memberName}`,
      `Gym: ${ctx.gymName}`,
      `Workout plan: ${ctx.planName} (goal: ${ctx.planGoal}, source: ${ctx.planKind})`,
      `Today (${ctx.todayLabel}, IST): ${ctx.restDay ? 'scheduled rest day' : ctx.sessionTitle}`,
    ];
    if (ctx.trainerName) {
      lines.push(
        `Assigned trainer: ${ctx.trainerName}${ctx.trainerSpecialty ? ` — ${ctx.trainerSpecialty}` : ''}`,
      );
    } else {
      lines.push('Assigned trainer: none');
    }
    if (!ctx.restDay && ctx.exercises.length) {
      lines.push('Today’s prescribed exercises:');
      for (const e of ctx.exercises) {
        lines.push(
          `- ${e.name}: ${e.sets} sets × ${e.reps}, rest ${e.restSec}s`,
        );
      }
    }
    if (ctx.membershipStatus) {
      lines.push(
        `Membership: ${ctx.membershipStatus}${ctx.membershipEnds ? `, ends ${ctx.membershipEnds}` : ''}`,
      );
    }
    lines.push(
      `Nutrition (${ctx.nutritionLogDate}, plan: ${ctx.dietPlanName}): ` +
        `${ctx.caloriesConsumed} / ${ctx.calorieGoal} kcal consumed, ` +
        `${ctx.caloriesRemaining} kcal remaining; ` +
        `protein ${ctx.proteinConsumedG} / ${ctx.proteinGoalG} g; ` +
        `meals checked ${ctx.mealsChecked} / ${ctx.mealsTotal}`,
    );
    if ((ctx.pendingPaymentsCount ?? 0) > 0) {
      lines.push(
        `Pending payments: ${ctx.pendingPaymentsCount} (₹${ctx.pendingPaymentsInr ?? 0})`,
      );
    }
    if ((ctx.recentIssues?.length ?? 0) > 0) {
      lines.push(
        `Reported issues (${ctx.openIssuesCount ?? 0} open): ${ctx.recentIssues!
          .map((i) => `${i.subject} [${i.status}]`)
          .join('; ')}`,
      );
    }
    if ((ctx.upcomingBookings?.length ?? 0) > 0) {
      lines.push(
        `Bookings: ${ctx.upcomingBookings!
          .map((b) => `${b.trainerName} @ ${b.startAtLabel} (${b.status})`)
          .join('; ')}`,
      );
    }
    if ((ctx.checkInsCount ?? 0) > 0) {
      lines.push(
        `Check-ins: ${ctx.checkInsCount} total${ctx.lastCheckInAt ? ` (latest ${ctx.lastCheckInAt})` : ''}`,
      );
    }
    lines.push(
      'Use this data when they ask what to train today. If rest day, suggest light mobility/steps, not heavy lifting.',
    );
    return lines.join('\n');
  }
}