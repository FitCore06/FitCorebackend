import { tryMemberAccountContextReply } from './member-account-context-reply.js';
import { safeAppHref } from './safe-app-href.js';
import type { MemberAiMemberContext } from './member-ai-context.service.js';
import {
  asksWorkoutTodayQuestion,
  isAccountNutritionQuestion,
  isMembershipAccountQuestion,
  isMembershipRenewHowTo,
  isMyAccountNameQuestion,
  isTodayDietIntakeQuestion,
  isTrainerNameQuestion,
} from './member-ai-intent.js';

export type MemberAiChatLink = {
  text: string;
  href?: string;
};

export type MemberAiChatSource = 'llm' | 'fallback';

export type MemberAiChatResult = MemberAiChatLink & {
  source: MemberAiChatSource;
};

/** Same envelope for fallback and LLM — future `MemberAiChatLink` fields always forward. */
export function memberAiChatResult(
  link: MemberAiChatLink,
  source: MemberAiChatSource,
): MemberAiChatResult {
  return { ...link, href: safeAppHref(link.href), source };
}

const MAX_FALLBACK_LEN = 900;

function clip(text: string): string {
  const t = text.trim();
  if (t.length <= MAX_FALLBACK_LEN) return t;
  return `${t.slice(0, MAX_FALLBACK_LEN - 1)}…`;
}

function myNameAnswer(ctx: MemberAiMemberContext): MemberAiChatLink {
  return {
    text: clip(
      `You’re signed in as ${ctx.memberName} at ${ctx.gymName}. Your photo and details are on Profile.`,
    ),
    href: '/m/profile',
  };
}

function trainerAnswer(ctx: MemberAiMemberContext): MemberAiChatLink {
  const { memberName, gymName, trainerName, trainerSpecialty } = ctx;
  if (trainerName) {
    const extra = trainerSpecialty ? ` (${trainerSpecialty})` : '';
    return {
      text: clip(
        `${memberName}, your assigned trainer at ${gymName} is **${trainerName}**${extra}. ` +
          'Open Trainer chat to message them about form, plan changes, or sessions.',
      ).replace(/\*\*/g, ''),
      href: '/m/messages',
    };
  }
  return {
    text: clip(
      `${memberName}, no trainer is assigned to you at ${gymName} yet. Ask the gym owner or front desk to assign one. Until then, use your workout plan in the app or Support.`,
    ),
    href: '/m/support',
  };
}

function membershipStatusAnswer(ctx: MemberAiMemberContext): MemberAiChatLink {
  const status = ctx.membershipStatus ?? 'unknown';
  const ends = ctx.membershipEnds;
  const endsLine = ends ? ` It ends on ${ends}.` : '';
  const checkIn =
    status === 'active' || status === 'trial'
      ? ' QR check-in is available when your gym rules allow.'
      : ' Renew under Billing to restore QR check-in.';
  return {
    text: clip(
      `${ctx.memberName}, your membership at ${ctx.gymName} is **${status}**.${endsLine}${checkIn}`,
    ).replace(/\*\*/g, ''),
    href: status === 'active' || status === 'trial' ? '/m/check-in' : '/m/billing',
  };
}

function dietIntakeToday(ctx: MemberAiMemberContext): MemberAiChatLink {
  const over = ctx.caloriesRemaining < 0;
  const remaining = Math.abs(ctx.caloriesRemaining);
  const line = over
    ? `You are ${remaining} kcal over your ${ctx.calorieGoal} kcal target for ${ctx.nutritionLogDate}.`
    : `You have about ${remaining} kcal left today (${ctx.caloriesConsumed} eaten of ${ctx.calorieGoal} kcal goal).`;
  return {
    text: clip(
      `${line}\n\n` +
        `Protein: ${ctx.proteinConsumedG} g of ${ctx.proteinGoalG} g goal. ` +
        `Meals ticked: ${ctx.mealsChecked} / ${ctx.mealsTotal} on plan “${ctx.dietPlanName}”. ` +
        'Log extra food under Fitness → Diet if anything is missing.',
    ),
    href: '/m/plans?tab=diet',
  };
}

function workoutTodayFromPlan(ctx: MemberAiMemberContext): MemberAiChatLink {
  if (ctx.restDay) {
    return {
      text: clip(
        `${ctx.memberName}, ${ctx.todayLabel} is a rest day on your plan (${ctx.planName}). ` +
          'Recovery still counts: 20–30 min easy walk, mobility, sleep. ' +
          'Skip heavy lifting today — you will come back stronger.',
      ),
      href: '/m/plans?tab=workout',
    };
  }
  const lines = ctx.exercises.map(
    (e) => `• ${e.name}: ${e.sets} sets × ${e.reps}`,
  );
  const block =
    lines.length > 0
      ? lines.join('\n')
      : '• Follow the exercises shown in your Workout tab today.';
  return {
    text: clip(
      `${ctx.todayLabel} — ${ctx.sessionTitle} (${ctx.planName}, goal: ${ctx.planGoal}).\n\n` +
        `${block}\n\n` +
        'Warm up 5–8 min. Log each set in the app so Stats update. Leave 1–2 reps in reserve on compounds unless your trainer says otherwise.',
    ),
    href: '/m/plans?tab=workout',
  };
}

/** Rule-based answers when LLM is off or fails. English + common Hinglish keywords. */
export function memberAiFallbackReply(
  input: string,
  ctx?: MemberAiMemberContext | null,
  section?: string,
): MemberAiChatLink {
  const q = input.trim().toLowerCase();
  if (!q) {
    return {
      text: 'Ask about workouts, diet, membership, check-in, sleep, or soreness. I am not a doctor — see a clinician for pain or medical issues.',
    };
  }

  const has = (...words: string[]) => words.some((w) => q.includes(w));

  if (isMyAccountNameQuestion(q)) {
    if (ctx) return myNameAnswer(ctx);
    return {
      text: 'Your name is on Profile in the app.',
      href: '/m/profile',
    };
  }
  if (isTrainerNameQuestion(q)) {
    if (ctx) return trainerAnswer(ctx);
    return {
      text: 'Your trainer’s name is on Home and Profile when the gym has assigned you one. You can message them from Trainer chat.',
      href: '/m/messages',
    };
  }
  if (asksWorkoutTodayQuestion(q)) {
    if (ctx) return workoutTodayFromPlan(ctx);
    return {
      text: 'Open Fitness → Workout for today’s plan, live session, and set logs. Log each set so Stats and your trainer can track progress.',
      href: '/m/plans?tab=workout',
    };
  }
  if (isTodayDietIntakeQuestion(q)) {
    if (ctx) return dietIntakeToday(ctx);
    return {
      text: 'Open Fitness → Diet to see today’s calorie goal, meal ticks, and food log.',
      href: '/m/plans?tab=diet',
    };
  }
  if (isMembershipAccountQuestion(q)) {
    if (ctx) return membershipStatusAnswer(ctx);
    return {
      text: 'Your membership status is on Billing and Profile. Active membership is required for QR check-in.',
      href: '/m/billing',
    };
  }
  if (isMembershipRenewHowTo(q)) {
    return {
      text: 'Renew under Billing: pay at the gym or submit UPI proof. Your owner marks it paid to activate. Active membership is needed for QR check-in.',
      href: '/m/billing',
    };
  }
  if (isAccountNutritionQuestion(q)) {
    if (ctx) return dietIntakeToday(ctx);
    return {
      text: 'Open Fitness → Diet to see today’s calorie goal, meal ticks, and food log.',
      href: '/m/plans?tab=diet',
    };
  }
  if (has('diet', 'nutrition', 'meal', 'protein', 'calorie', 'khana', 'food', 'macro')) {
    if (has('protein', 'protein kitna', 'kitna protein') && !ctx) {
      return {
        text: 'Protein ballpark: roughly 1.6–2.2 g per kg body weight per day if you lift regularly (adjust for preference and doctor advice). Hit it across meals; use Diet tab to stay consistent.',
        href: '/m/plans?tab=diet',
      };
    }
    if (has('protein', 'protein kitna', 'kitna protein') && ctx) {
      return dietIntakeToday(ctx);
    }
    return {
      text: 'Meal plan and daily ticks are under Fitness → Diet. Pair a small calorie deficit with enough protein and steps for sustainable fat loss.',
      href: '/m/plans?tab=diet',
    };
  }
  if (has('check', 'qr', 'attendance', 'check-in', 'check in')) {
    return {
      text: 'Gym check-in uses your QR on Check-in (active membership required). If blocked, finish onboarding and ask the owner to activate your plan.',
      href: '/m/check-in',
    };
  }
  if (has('fat', 'cut', 'lose weight', 'weight loss', 'motapa', 'slim', 'deficit')) {
    return {
      text: 'Sustainable fat loss: moderate calorie deficit, high protein, 7k–10k steps, and 3–4 training days. Log food in Diet and workouts in Workout. Progress is weekly averages, not one day.',
      href: '/m/plans?tab=diet',
    };
  }
  if (has('bulk', 'gain muscle', 'muscle gain', 'mass', 'skinny')) {
    return {
      text: 'Muscle gain: slight calorie surplus, protein each meal, progressive overload in Workout (add reps or weight over weeks), and sleep 7–8h. Track lifts under Stats.',
      href: '/m/plans?tab=workout',
    };
  }
  if (has('sore', 'doms', 'pain', 'dard', 'injury', 'injured')) {
    if (has('injury', 'injured', 'sharp pain', 'doctor')) {
      return {
        text: 'Sharp pain, swelling, or numbness needs a real clinician — rest that area and avoid loading it. For normal next-day soreness (DOMS), light movement, sleep, and hydration help.',
        href: '/m/support',
      };
    }
    return {
      text: 'Mild muscle soreness 24–48h after training is common. Walk, hydrate, sleep, and train other muscles. If pain is sharp or joint-specific, stop and get medical advice.',
    };
  }
  if (has('sleep', 'neend', 'rest', 'recovery')) {
    return {
      text: 'Aim 7–9 hours sleep. Same bedtime, dark room, no heavy meals right before bed. Recovery days still count — light walks and mobility are fine.',
    };
  }
  if (has('water', 'hydration', 'pani', 'dehydrat')) {
    return {
      text: 'Drink steadily through the day (often ~2–3 L for active adults; more in heat). Pale urine is a simple check. Sip during workouts.',
    };
  }
  if (has('creatine', 'supplement', 'whey', 'pre workout')) {
    return {
      text: 'Creatine monohydrate (~3–5 g daily) has strong evidence for strength. Protein powder is optional if food protein is low. Skip flashy fat burners; food and steps matter more. Ask your doctor if you have kidney issues.',
    };
  }
  if (has('cardio', 'running', 'steps', 'walking', 'treadmill')) {
    return {
      text: 'Cardio helps heart health and fat loss: daily steps plus 2–3 sessions of 20–30 min moderate effort. Pair with weights so you keep muscle.',
    };
  }
  if (has('reddit', 'community', 'forum')) {
    return {
      text: 'For coaching tailored to your gym, use the orange AI chat bubble or message your assigned trainer.',
      href: '/m/messages',
    };
  }
  if (has('message', 'dm') || (has('coach') && !isTrainerNameQuestion(q))) {
    if (ctx?.trainerName) {
      return {
        text: `Message ${ctx.trainerName} in Trainer chat. They see your logged workouts when you use the app.`,
        href: '/m/messages',
      };
    }
    return {
      text: 'Chat with your assigned trainer from Trainer chat on Home or Profile.',
      href: '/m/messages',
    };
  }
  if (has('stats', 'progress', 'graph', 'lift', 'pr', 'personal record')) {
    return {
      text: 'Stats shows body weight trends and lift history from logged sessions. Log sets in Workout with exercise names so charts populate.',
      href: '/m/plans?tab=stats',
    };
  }
  if (has('hi', 'hello', 'namaste', 'hey', 'help')) {
    return {
      text: 'Hi — ask me training, diet, membership, or recovery questions. I guide you inside Athra; serious medical issues need a doctor.',
    };
  }

  if (ctx) {
    const accountReply = tryMemberAccountContextReply(input, ctx, section);
    if (accountReply) return accountReply;
  }

  return {
    text: clip(
      `On “${input.trim().slice(0, 80)}”: I am Athra’s fitness guide (not medical advice). ` +
        'For app tasks use Workout, Diet, Billing, or Check-in. ' +
        'For deeper coaching, message your trainer. Rephrase with words like workout, diet, renew, or soreness for a sharper answer.',
    ),
    href: '/m/support',
  };
}