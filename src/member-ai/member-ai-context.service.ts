import { Injectable } from '@nestjs/common';
import type { AuthUserPayload } from '../auth/auth.types.js';
import { Role } from '../auth/auth.types.js';
import { MemberWeeklyPlanService } from '../fitness/member-weekly-plan.service.js';
import type { WorkoutExerciseDto } from '../fitness/fitness.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type MemberAiMemberContext = {
  memberName: string;
  gymName: string;
  planName: string;
  planGoal: string;
  todayDayId: string;
  todayLabel: string;
  restDay: boolean;
  sessionTitle: string;
  exercises: { name: string; sets: number; reps: string }[];
  membershipStatus: string | null;
  membershipEnds: string | null;
};

const DAY_LABELS: Record<string, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

function todayDayIdIst(): string {
  const wd = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(new Date());
  const key = wd.slice(0, 3).toLowerCase();
  if (key in DAY_LABELS) return key;
  return 'mon';
}

function summarizeExercises(exercises: WorkoutExerciseDto[], max = 6) {
  return exercises.slice(0, max).map((e) => ({
    name: e.name,
    sets: e.sets,
    reps: e.reps,
  }));
}

@Injectable()
export class MemberAiContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly weeklyPlans: MemberWeeklyPlanService,
  ) {}

  async forMember(user: AuthUserPayload): Promise<MemberAiMemberContext | null> {
    const memberRole = user.roles.find((r) => r.role === Role.MEMBER);
    if (!memberRole) return null;

    const plan = await this.weeklyPlans.resolveWeeklyPlanForMember(
      memberRole.gymId,
      user.id,
      user.email,
    );

    const todayDayId = todayDayIdIst();
    const today =
      plan.days.find((d) => d.dayId === todayDayId) ??
      plan.days[0] ?? {
        dayId: todayDayId,
        restDay: true,
        title: 'Rest',
        exercises: [],
      };

    const membership = await this.prisma.memberMembership.findFirst({
      where: { gymId: memberRole.gymId, memberUserId: user.id },
      orderBy: { updatedAt: 'desc' },
      select: { status: true, endsAt: true },
    });

    return {
      memberName: user.name?.trim() || 'Member',
      gymName: memberRole.gymName,
      planName: plan.name,
      planGoal: plan.goal,
      todayDayId,
      todayLabel: DAY_LABELS[todayDayId] ?? todayDayId,
      restDay: today.restDay,
      sessionTitle: today.title,
      exercises: today.restDay ? [] : summarizeExercises(today.exercises),
      membershipStatus: membership?.status ?? null,
      membershipEnds: membership?.endsAt
        ? membership.endsAt.toISOString().slice(0, 10)
        : null,
    };
  }

  toPromptBlock(ctx: MemberAiMemberContext): string {
    const lines = [
      `Member: ${ctx.memberName}`,
      `Gym: ${ctx.gymName}`,
      `Workout plan: ${ctx.planName} (goal: ${ctx.planGoal})`,
      `Today (${ctx.todayLabel}, IST): ${ctx.restDay ? 'scheduled rest day' : ctx.sessionTitle}`,
    ];
    if (!ctx.restDay && ctx.exercises.length) {
      lines.push('Today’s prescribed exercises:');
      for (const e of ctx.exercises) {
        lines.push(`- ${e.name}: ${e.sets} sets × ${e.reps}`);
      }
    }
    if (ctx.membershipStatus) {
      lines.push(
        `Membership: ${ctx.membershipStatus}${ctx.membershipEnds ? `, ends ${ctx.membershipEnds}` : ''}`,
      );
    }
    lines.push(
      'Use this data when they ask what to train today. If rest day, suggest light mobility/steps, not heavy lifting.',
    );
    return lines.join('\n');
  }
}