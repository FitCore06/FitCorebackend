/** Signed-in user’s own name (not trainer / member roster names). */
export function isMyAccountNameQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s || isTrainerNameQuestion(s)) return false;
  if (
    /\bmy name\b/.test(s) ||
    /\bwhat(?:'s| is) my name\b/.test(s) ||
    /\bwho am i\b/.test(s)
  ) {
    return true;
  }
  if (/mera naam|mera name|naam kya hai|name kya hai/.test(s)) return true;
  if (/\b(name|naam)\b/.test(s) && /\b(my|mera|meri|mine)\b/.test(s)) {
    if (/\btrain/.test(s)) return false;
    return (
      /\b(what|who|kya|kaun|tell|batao|batado)\b/.test(s) || s.includes('?')
    );
  }
  return false;
}

/** Avoid matching “trainer” / “trainner” as “train”. */
export function isTrainerNameQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return false;
  if (/\btrain\W*er\b/.test(s) || /\btrainner\b/.test(s)) return true;
  if (/\bcoach\b/.test(s) && /who|name|kaun|naam|mera|my/.test(s)) return true;
  return /(who is my|mera trainer|my trainer|trainer ka naam|trainer name|assigned trainer)/i.test(
    s,
  );
}

export function asksWorkoutTodayQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s || isTrainerNameQuestion(s)) return false;
  if (
    /what should i train|train today|workout today|gym today|aaj kya|aaj ka workout|kya karna|aaj train/.test(
      s,
    )
  ) {
    return true;
  }
  if (/\b(workout|exercise|lifting)\b/.test(s) && /\b(today|aaj)\b/.test(s)) {
    return true;
  }
  if (/\brest day\b/.test(s) && /\b(today|aaj)\b/.test(s)) return true;
  return false;
}

/** Today’s intake / calories remaining (not generic diet tips). */
export function isTodayDietIntakeQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return false;
  const aboutIntake =
    /calorie|calories|kcal|macro|protein/.test(s) &&
    /left|remaining|how much|kitne|consumed|intake|bacha|bacch/.test(s);
  const explicitToday =
    /today|aaj|my diet/.test(s) || aboutIntake;
  return aboutIntake && explicitToday;
}

/** Personal plan / today’s diet numbers — not generic fitness tips. */
export function isAccountNutritionQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return false;
  if (isTodayDietIntakeQuestion(s)) return true;
  if (!/protein|calorie|calories|kcal|macro|diet|meal|khana|food/.test(s)) {
    return false;
  }
  return /my|mera|meri|mine|plan|goal|target|aaj|today|kitna|how much|left|remaining|bacha|consumed|intake/.test(
    s,
  );
}

export function isMembershipRenewHowTo(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return false;
  if (/renew|renewal|kaise|how to|upi|billing|pay/.test(s)) {
    return /membership|member|plan/.test(s);
  }
  return /membership renew|renew membership|plan renew|membership khatam/.test(s);
}

/** Status / expiry on this member’s account (not “how do I renew”). */
export function isMembershipAccountQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s || isMembershipRenewHowTo(s)) return false;
  if (!/membership|member plan|my plan|mera plan|meri membership/.test(s)) {
    return false;
  }
  return /status|active|expire|expired|valid|kab|when|ends|khatam|khatm|date|kitne din/.test(
    s,
  );
}