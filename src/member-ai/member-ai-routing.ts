import { Role } from '../auth/auth.types.js';
import type { AthraAiContext } from './athra-ai-context.types.js';
import { looksLikeMemberAccountQuestion } from './member-account-context-reply.js';
import type { MemberAiMemberContext } from './member-ai-context.service.js';
import type { MemberAiChatLink } from './member-ai-fallback.js';
import {
  asksWorkoutTodayQuestion,
  isAccountNutritionQuestion,
  isMembershipAccountQuestion,
  isMembershipRenewHowTo,
  isMyAccountNameQuestion,
  isTodayDietIntakeQuestion,
  isTrainerNameQuestion,
} from './member-ai-intent.js';

export function isGenericMemberFallbackReply(link: MemberAiChatLink): boolean {
  const t = link.text.trim();
  return (
    t.startsWith('On "') ||
    t.startsWith('Hi — ask me') ||
    t.startsWith('Ask about workouts, diet') ||
    t.includes('1.6–2.2 g per kg body weight')
  );
}

function memberDeterministicFallbackIntent(
  q: string,
  ctx: MemberAiMemberContext | null | undefined,
): boolean {
  if (!ctx) return false;
  return (
    isMyAccountNameQuestion(q) ||
    isTrainerNameQuestion(q) ||
    asksWorkoutTodayQuestion(q) ||
    isTodayDietIntakeQuestion(q) ||
    isAccountNutritionQuestion(q) ||
    isMembershipAccountQuestion(q)
  );
}

/**
 * Member: exact DB / context answers only before LLM — not every diet tip.
 * Open coaching → LLM (with same context block) when API key is set.
 */
export function memberPreferFallbackBeforeLlm(
  qRaw: string,
  ctx: MemberAiMemberContext | null | undefined,
  link: MemberAiChatLink,
): boolean {
  if (isGenericMemberFallbackReply(link)) return false;
  const q = qRaw.trim().toLowerCase();
  if (!q) return false;

  if (memberDeterministicFallbackIntent(q, ctx)) return true;

  if (ctx && looksLikeMemberAccountQuestion(q)) return true;

  if (isMembershipRenewHowTo(q)) return true;
  if (
    /check-in|check in|attendance|\bqr\b/.test(q) ||
    (/\bbilling\b/.test(q) && /pay|due|pending|bill/.test(q))
  ) {
    return true;
  }

  return false;
}

/** Deep link for LLM replies — from user message + role, not decoupled fallback text. */
export function athraAiLlmHref(
  message: string,
  ctx: AthraAiContext | null,
): string {
  const q = message.trim().toLowerCase();
  if (!ctx) return '/m/support';

  if (ctx.role === Role.GYM_ADMIN) {
    if (/payment|dues|pending|upi|revenue|outstanding/.test(q)) {
      return '/payments';
    }
    if (/check-in|check in|attendance|floor/.test(q)) return '/attendance';
    if (/\btrainer\b|assign/.test(q)) return '/trainers';
    if (/member|roster|expired|membership/.test(q)) return '/members';
    return '/dashboard';
  }

  if (ctx.role === Role.TRAINER) {
    if (/schedule|session|booking|calendar/.test(q)) return '/m/schedule';
    if (/plan|workout|diet|template/.test(q)) return '/m/trainer-plans';
    if (/message|chat|\bdm\b/.test(q)) return '/m/messages';
    return '/m/clients';
  }

  if (isMyAccountNameQuestion(q)) return '/m/profile';
  if (isTrainerNameQuestion(q) || /message|chat|\bdm\b/.test(q)) {
    return '/m/messages';
  }
  if (asksWorkoutTodayQuestion(q) || /\b(workout|train|exercise|lifting)\b/.test(q)) {
    return '/m/plans?tab=workout';
  }
  if (
    isTodayDietIntakeQuestion(q) ||
    isAccountNutritionQuestion(q) ||
    /\b(diet|nutrition|protein|calorie|meal|macro|khana)\b/.test(q)
  ) {
    return '/m/plans?tab=diet';
  }
  if (
    isMembershipAccountQuestion(q) ||
    isMembershipRenewHowTo(q) ||
    /billing|membership|renew/.test(q)
  ) {
    return '/m/billing';
  }
  if (/check-in|check in|attendance|\bqr\b/.test(q)) return '/m/check-in';
  if (/stats|progress|graph|\bpr\b/.test(q)) return '/m/plans?tab=stats';
  return '/m/support';
}