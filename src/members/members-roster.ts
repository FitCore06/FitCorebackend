import { Role } from '../auth/auth.types.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { GymMemberDto } from './members.types.js';

const STATUS_VALUES = ['active', 'trial', 'frozen', 'expired'] as const;

function normalizeStatus(
  raw: string | undefined,
): GymMemberDto['status'] {
  if (raw && (STATUS_VALUES as readonly string[]).includes(raw)) {
    return raw as GymMemberDto['status'];
  }
  return 'unassigned';
}

type MembershipRow = {
  status: string;
  endsAt: Date;
  plan: { name: string };
};

type AssignmentRow = {
  planLabel: string;
  membershipStatus: string;
  trainer: { name: string };
};

export type GymRosterTally = {
  totalMembers: number;
  active: number;
  trial: number;
  frozen: number;
  expired: number;
  unassigned: number;
};

export function rosterPlanAndStatus(
  gymMembership: MembershipRow | null | undefined,
  assignment: AssignmentRow | null | undefined,
): Pick<GymMemberDto, 'plan' | 'status' | 'trainerName'> {
  const now = new Date();
  const plan =
    gymMembership?.plan.name ?? assignment?.planLabel ?? '—';
  let status: GymMemberDto['status'];
  if (gymMembership) {
    const expired =
      gymMembership.endsAt < now && gymMembership.status !== 'frozen';
    status = normalizeStatus(
      expired ? 'expired' : gymMembership.status,
    );
  } else if (assignment) {
    status = normalizeStatus(assignment.membershipStatus);
  } else {
    status = 'unassigned';
  }
  return {
    plan,
    status,
    trainerName: assignment?.trainer.name ?? null,
  };
}

export function emptyGymRosterTally(): GymRosterTally {
  return {
    totalMembers: 0,
    active: 0,
    trial: 0,
    frozen: 0,
    expired: 0,
    unassigned: 0,
  };
}

export function tallyGymRosterStatuses(
  memberUserIds: string[],
  membershipByMember: Map<string, MembershipRow>,
  assignmentByMember: Map<string, AssignmentRow>,
): GymRosterTally {
  const tally = emptyGymRosterTally();
  tally.totalMembers = memberUserIds.length;
  for (const userId of memberUserIds) {
    const roster = rosterPlanAndStatus(
      membershipByMember.get(userId),
      assignmentByMember.get(userId),
    );
    tally[roster.status] += 1;
  }
  return tally;
}

/** Same plan/status rules as Members list — for owner AI and dashboard-style counts. */
export async function gymRosterTally(
  prisma: PrismaService,
  gymId: string,
): Promise<GymRosterTally> {
  const roles = await prisma.userTenantRole.findMany({
    where: { gymId, role: Role.MEMBER },
    select: { userId: true },
  });
  const memberIds = roles.map((r) => r.userId);
  if (!memberIds.length) return emptyGymRosterTally();

  const [assignments, membershipRows] = await Promise.all([
    prisma.memberTrainerAssignment.findMany({
      where: { gymId, active: true },
      include: { trainer: true },
    }),
    prisma.memberMembership.findMany({
      where: { gymId, memberUserId: { in: memberIds } },
      include: { plan: true },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  const assignmentByMember = new Map(
    assignments.map((a) => [a.memberUserId, a]),
  );
  const membershipByMember = new Map<string, (typeof membershipRows)[number]>();
  for (const row of membershipRows) {
    if (!membershipByMember.has(row.memberUserId)) {
      membershipByMember.set(row.memberUserId, row);
    }
  }

  return tallyGymRosterStatuses(
    memberIds,
    membershipByMember,
    assignmentByMember,
  );
}