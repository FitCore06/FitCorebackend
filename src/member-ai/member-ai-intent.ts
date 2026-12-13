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