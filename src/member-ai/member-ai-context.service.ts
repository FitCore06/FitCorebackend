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
      const clients = await this.assignments.listTrainerClients(user);
      const trainer: AthraAiTrainerContext = {
        trainerName: userName,
        gymName: bind?.gymName ?? 'Gym',
        clients,
      };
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

  toFullPromptBlock(ctx: AthraAiContext): string {
    if (ctx.role === Role.MEMBER && ctx.member) {
      return this.toPromptBlock(ctx.member);
    }
    if (ctx.role === Role.TRAINER && ctx.trainer) {
      const t = ctx.trainer;
      const names = t.clients
        .slice(0, 20)
        .map((c) => `- ${c.name} (${c.email})`)
        .join('\n');
      return [
        `Trainer: ${t.trainerName}`,
        `Gym: ${t.gymName}`,
        `Assigned members (${t.clients.length}):`,
        names || '- none',
        'Answer using this roster. App areas: /m/clients, /m/schedule, /m/trainer-plans, /m/messages.',
      ].join('\n');
    }
    if (ctx.role === Role.GYM_ADMIN && ctx.owner) {
      const o = ctx.owner;
      return [
        `Gym owner: ${ctx.userName}`,
        `Gym: ${o.gymName} (${o.gymSlug})`,
        `Member accounts: ${o.totalMembers}`,
        `Roster — active: ${o.membersActive}, trial: ${o.membersTrial}, expired: ${o.membersExpired}, frozen: ${o.membersFrozen}, unassigned: ${o.membersUnassigned}`,
        `Check-ins today: ${o.checkInsToday}`,
        `Pending payments: ${o.pendingPaymentsCount} (₹${o.outstandingInr} outstanding)`,
        `Revenue MTD: ₹${o.revenueMtdInr}`,
        `Memberships expiring in 7 days: ${o.expiringMemberships7d}`,
        o.pendingPayments.length
          ? `Pending payments:\n${o.pendingPayments
              .slice(0, 15)
              .map((p) => `- ${p.memberName}: ₹${p.amountInr}`)
              .join('\n')}`
          : 'Pending payments: none',
        o.checkInsTodayNames.length
          ? `Check-ins today (names): ${o.checkInsTodayNames.join(', ')}`
          : 'Check-ins today: none yet',
        o.roster.length
          ? `Member roster (quote exact names/status/plan):\n${o.roster
              .slice(0, 40)
              .map(
                (m) =>
                  `- ${m.name} | ${m.status} | plan ${m.plan}${m.trainerName ? ` | trainer ${m.trainerName}` : ''}`,
              )
              .join('\n')}`
          : 'Member roster: empty',
        'When user asks for names, list from roster above — do not give only counts.',
        'App areas: /dashboard, /members, /payments, /trainers, /notifications.',
      ].join('\n');
    }
    return '';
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
      this.prisma.tenant.findUnique({ where: { id: gymId } }),
      this.prisma.gymPayment.findMany({
        where: { gymId, status: 'pending' },
        include: { member: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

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

    const membership = await this.prisma.memberMembership.findFirst({
      where: { gymId, memberUserId: user.id },
      orderBy: { updatedAt: 'desc' },
      select: { status: true, endsAt: true },
    });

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
    lines.push(
      'Use this data when they ask what to train today. If rest day, suggest light mobility/steps, not heavy lifting.',
    );
    return lines.join('\n');
  }
}