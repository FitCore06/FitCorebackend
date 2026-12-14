import type { AthraAiRole } from './athra-ai-role.js';
import type { GymRosterEntry } from '../members/members-roster.js';
import type { MemberAiMemberContext } from './member-ai-context.service.js';

export type AthraAiTrainerContext = {
  trainerName: string;
  gymName: string;
  clients: { name: string; email: string }[];
};

export type AthraAiOwnerContext = {
  gymName: string;
  gymSlug: string;
  /** Member accounts at this gym (same as Members table row count). */
  totalMembers: number;
  /** Roster status — matches Members filters. */
  membersActive: number;
  membersTrial: number;
  membersExpired: number;
  membersFrozen: number;
  membersUnassigned: number;
  checkInsToday: number;
  pendingPaymentsCount: number;
  outstandingInr: number;
  revenueMtdInr: number;
  expiringMemberships7d: number;
  roster: GymRosterEntry[];
  pendingPayments: { memberName: string; amountInr: number }[];
  /** Unique members who checked in today; most recent check-in first. */
  checkInsTodayNames: string[];
};

export type AthraAiContext = {
  role: AthraAiRole;
  userName: string;
  member: MemberAiMemberContext | null;
  trainer: AthraAiTrainerContext | null;
  owner: AthraAiOwnerContext | null;
};