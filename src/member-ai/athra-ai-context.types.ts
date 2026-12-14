import type { AthraAiRole } from './athra-ai-role.js';
import type { GymRosterEntry } from '../members/members-roster.js';
import type { MemberAiMemberContext } from './member-ai-context.service.js';

export type AthraAiTrainerScheduleItem = {
  timeLabel: string;
  title: string;
  blockType: string;
  durationMin: number | null;
};

export type AthraAiBookingSummary = {
  memberName: string;
  trainerName: string;
  startAtLabel: string;
  status: string;
};

export type AthraAiTrainerContext = {
  trainerName: string;
  gymName: string;
  clients: { name: string; email: string }[];
  scheduleBlocks?: AthraAiTrainerScheduleItem[];
  bookings?: AthraAiBookingSummary[];
  pendingLeaveCount?: number;
  feedbackCount?: number;
  feedbackAvg?: number | null;
};

export type AthraAiOwnerTrainerSummary = {
  name: string;
  email: string;
  specialty: string;
  floorStatus: string;
  clientsCount: number;
};

export type AthraAiOwnerIssueSummary = {
  memberName: string;
  category: string;
  subject: string;
  status: string;
  equipmentName: string | null;
};

export type AthraAiOwnerEquipmentSummary = {
  name: string;
  branch: string;
  status: string;
  nextServiceLabel: string;
};

export type AthraAiOwnerLeadSummary = {
  name: string;
  stage: string;
  source: string;
  nextAction: string;
};

export type AthraAiOwnerFeedbackSummary = {
  trainerName: string;
  memberName: string;
  rating: number;
  feedbackText: string;
};

export type AthraAiOwnerPlanSummary = {
  name: string;
  durationLabel: string;
  priceInr: number;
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
  trainers?: AthraAiOwnerTrainerSummary[];
  openIssuesCount?: number;
  issues?: AthraAiOwnerIssueSummary[];
  equipment?: AthraAiOwnerEquipmentSummary[];
  crmLeadsCount?: number;
  crmLeads?: AthraAiOwnerLeadSummary[];
  trialLeadsCount?: number;
  bookings?: AthraAiBookingSummary[];
  feedbackCount?: number;
  feedbackAvg?: number | null;
  recentFeedback?: AthraAiOwnerFeedbackSummary[];
  otherExpensesMtdInr?: number;
  supplementSalesMtdInr?: number;
  payrollPendingCount?: number;
  payrollTotalInr?: number;
  branches?: { name: string; status: string }[];
  membershipPlans?: AthraAiOwnerPlanSummary[];
  pendingTrainerLeavesCount?: number;
};

export type AthraAiContext = {
  role: AthraAiRole;
  userName: string;
  member: MemberAiMemberContext | null;
  trainer: AthraAiTrainerContext | null;
  owner: AthraAiOwnerContext | null;
};