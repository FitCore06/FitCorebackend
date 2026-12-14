import type { MemberAiMemberContext } from './member-ai-context.service.js';
import type { MemberAiChatLink } from './member-ai-fallback.js';
import {
  asksWorkoutTodayQuestion,
  isAccountNutritionQuestion,
  isMembershipAccountQuestion,
  isMyAccountNameQuestion,
  isTrainerNameQuestion,
} from './member-ai-intent.js';

const MAX_LEN = 900;

function clip(text: string): string {
  const t = text.trim();
  if (t.length <= MAX_LEN) return t;
  return `${t.slice(0, MAX_LEN - 1)}…`;
}

/** Member asking about their own app data — any phrasing, not keyword-by-keyword maintenance. */
export function looksLikeMemberAccountQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return false;

  if (
    isMyAccountNameQuestion(s) ||
    isTrainerNameQuestion(s) ||
    isMembershipAccountQuestion(s) ||
    isAccountNutritionQuestion(s) ||
    asksWorkoutTodayQuestion(s)
  ) {
    return true;
  }

  const personal =
    /\b(my|mera|meri|mine|mujhe|mera account|my account|signed in|logged in)\b/.test(
      s,
    ) || /\bwho am i\b/.test(s);
  const accountTopic =
    /\b(name|naam|gym|trainer|coach|plan|membership|billing|dues|payment|calorie|calories|protein|diet|meal|khana|workout|train|exercise|check-in|check in|qr|profile|email|status|expire|expired|active|streak|attendance)\b/.test(
      s,
    );
  const asks =
    /\b(what|which|where|who|how much|how many|kitna|kitne|kya|kaun|kaha|kis|when|kab|tell|batao|batado|show|dedo|bata)\b/.test(
      s,
    ) || s.includes('?');

  const genericCoachOnly =
    /^(how to |tips for |benefits of |best way to |ways to )/.test(s) &&
    !personal;
  if (genericCoachOnly) return false;

  if (personal) return true;
  return asks && accountTopic;
}

function hrefForAccountQuestion(q: string): string {
  if (isTrainerNameQuestion(q) || /\bcoach\b|\bmessage\b/.test(q)) {
    return '/m/messages';
  }
  if (/\b(workout|train|exercise)\b/.test(q)) return '/m/plans?tab=workout';
  if (/\b(diet|calorie|protein|meal|khana|food)\b/.test(q)) {
    return '/m/plans?tab=diet';
  }
  if (/\b(membership|billing|renew|dues|payment)\b/.test(q)) {
    return '/m/billing';
  }
  if (/\bcheck-in|check in|\bqr\b|attendance/.test(q)) return '/m/check-in';
  if (isMyAccountNameQuestion(q) || /\bprofile\b|\bemail\b/.test(q)) {
    return '/m/profile';
  }
  return '/m/home';
}

function memberAccountBriefSnapshot(ctx: MemberAiMemberContext): string {
  const trainer = ctx.trainerName
    ? `Trainer: ${ctx.trainerName}.`
    : 'Trainer: not assigned yet.';
  const membership = ctx.membershipStatus
    ? `Membership: ${ctx.membershipStatus}${ctx.membershipEnds ? ` (ends ${ctx.membershipEnds})` : ''}.`
    : 'Membership: not on file — ask your gym.';
  const today = ctx.restDay
    ? `Today (${ctx.todayLabel}): rest day on ${ctx.planName}.`
    : `Today (${ctx.todayLabel}): ${ctx.sessionTitle} — ${ctx.planName}.`;
  const diet =
    `Diet (${ctx.nutritionLogDate}): ${ctx.caloriesConsumed} / ${ctx.calorieGoal} kcal, ` +
    `protein ${ctx.proteinConsumedG} / ${ctx.proteinGoalG} g.`;
  return clip(
    [
      `${ctx.memberName} at ${ctx.gymName}.`,
      membership,
      trainer,
      today,
      diet,
    ].join('\n'),
  );
}

/** Answer from live member context without adding a new intent per phrase. */
export function tryMemberAccountContextReply(
  input: string,
  ctx: MemberAiMemberContext,
): MemberAiChatLink | null {
  const q = input.trim().toLowerCase();
  if (!looksLikeMemberAccountQuestion(q)) return null;

  const lines: string[] = [];

  if (
    (/name|naam|who am i|call me/i.test(q) || isMyAccountNameQuestion(q)) &&
    !isTrainerNameQuestion(q)
  ) {
    lines.push(`You’re signed in as ${ctx.memberName}.`);
  }
  if (
    /\bgym\b|kis gym|which gym|kaha train|enrolled|member of/.test(q) ||
    (/\bgym\b/.test(q) && /\bmy|mera|which|kis|kaha|am i\b/.test(q))
  ) {
    lines.push(`Your gym: ${ctx.gymName}.`);
  }
  if (isTrainerNameQuestion(q)) {
    lines.push(
      ctx.trainerName
        ? `Assigned trainer: ${ctx.trainerName}${ctx.trainerSpecialty ? ` (${ctx.trainerSpecialty})` : ''}.`
        : 'No trainer assigned yet — ask the gym front desk.',
    );
  } else if (/\btrainer\b|\bcoach\b/.test(q) && /\bmy|mera|kaun|who|assigned/.test(q)) {
    lines.push(
      ctx.trainerName
        ? `Assigned trainer: ${ctx.trainerName}.`
        : 'No trainer assigned yet.',
    );
  }
  if (isMembershipAccountQuestion(q) || /\bmembership\b|\bmember plan\b/.test(q)) {
    const status = ctx.membershipStatus ?? 'unknown';
    const ends = ctx.membershipEnds ? ` Ends ${ctx.membershipEnds}.` : '';
    lines.push(`Membership: ${status}.${ends}`);
  }
  if (
    asksWorkoutTodayQuestion(q) ||
    (/\b(workout|train|exercise)\b/.test(q) && /\b(today|aaj|my|mera)\b/.test(q))
  ) {
    if (ctx.restDay) {
      lines.push(
        `${ctx.todayLabel} is a rest day on ${ctx.planName} (${ctx.planGoal}).`,
      );
    } else {
      const ex = ctx.exercises
        .slice(0, 8)
        .map((e) => `${e.name} ${e.sets}×${e.reps}`)
        .join(', ');
      lines.push(
        `${ctx.todayLabel}: ${ctx.sessionTitle} (${ctx.planName}).${ex ? ` ${ex}.` : ''}`,
      );
    }
  } else if (
    /\b(workout plan|training plan|mera plan)\b/.test(q) &&
    !/\bmembership\b/.test(q)
  ) {
    lines.push(`Workout plan: ${ctx.planName} (goal: ${ctx.planGoal}).`);
  }
  if (isAccountNutritionQuestion(q) || /\b(diet|calorie|protein|meal)\b/.test(q)) {
    lines.push(
      `Diet (${ctx.nutritionLogDate}, ${ctx.dietPlanName}): ` +
        `${ctx.caloriesConsumed} / ${ctx.calorieGoal} kcal` +
        ` (${ctx.caloriesRemaining} remaining), protein ${ctx.proteinConsumedG} / ${ctx.proteinGoalG} g, ` +
        `meals ${ctx.mealsChecked}/${ctx.mealsTotal}.`,
    );
  }

  if (!lines.length) {
    return {
      text: memberAccountBriefSnapshot(ctx),
      href: '/m/home',
    };
  }

  return {
    text: clip(lines.join('\n')),
    href: hrefForAccountQuestion(q),
  };
}