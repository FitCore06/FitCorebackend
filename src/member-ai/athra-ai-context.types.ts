import type { AthraAiRole } from './athra-ai-role.js';
import type { MemberAiMemberContext } from './member-ai-context.service.js';

export type AthraAiTrainerContext = {
  trainerName: string;
  gymName: string;
  clients: { name: string; email: string }[];
};

export type AthraAiOwnerContext = {
  gymName: string;
  gymSlug: string;
  activeMembers: number;
  checkInsToday: number;
  pendingPaymentsCount: number;
  outstandingInr: number;
  revenueMtdInr: number;
  expiringMemberships7d: number;
};

export type AthraAiContext = {
  role: AthraAiRole;
  userName: string;
  member: MemberAiMemberContext | null;
  trainer: AthraAiTrainerContext | null;
  owner: AthraAiOwnerContext | null;
};