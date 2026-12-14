import type { MemberAiMemberContext } from './member-ai-context.service.js';
import type { MemberAiChatLink } from './member-ai-fallback.js';
import {
  asksWorkoutTodayQuestion,
  isAccountNutritionQuestion,
  isMembershipAccountQuestion,
  isMembershipRenewHowTo,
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

/** Use live DB fallback before LLM so answers match this login. */
export function memberPreferFallbackBeforeLlm(
  qRaw: string,
  ctx: MemberAiMemberContext | null | undefined,
  link: MemberAiChatLink,
): boolean {
  if (isGenericMemberFallbackReply(link)) return false;
  const q = qRaw.trim().toLowerCase();
  if (!q) return false;

  if (ctx) {
    if (isTrainerNameQuestion(q)) return true;
    if (asksWorkoutTodayQuestion(q)) return true;
    if (isTodayDietIntakeQuestion(q) || isAccountNutritionQuestion(q)) {
      return true;
    }
    if (isMembershipAccountQuestion(q)) return true;
  }

  if (isMembershipRenewHowTo(q)) return true;
  if (
    /check-in|check in|attendance|\bqr\b/.test(q) ||
    (/\bbilling\b/.test(q) && /pay|due|pending|bill/.test(q))
  ) {
    return true;
  }

  return !isGenericMemberFallbackReply(link);
}