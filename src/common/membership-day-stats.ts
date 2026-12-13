import { logDateFromInstant, todayLogDate } from './log-date.js';

function noon(isoDate: string) {
  return new Date(`${isoDate}T12:00:00`);
}

/** Calendar-day math in gym TZ (matches member billing / log dates). */
export function membershipDayStats(startsAt: Date, endsAt: Date) {
  const start = noon(logDateFromInstant(startsAt));
  const end = noon(logDateFromInstant(endsAt));
  const today = noon(todayLogDate());
  const msDay = 86_400_000;
  const daySpan = Math.floor((end.getTime() - start.getTime()) / msDay);
  const totalDays = Math.max(1, daySpan + 1);
  const remainingDays = Math.max(
    0,
    Math.round((end.getTime() - today.getTime()) / msDay),
  );
  const usedDays = Math.min(totalDays, Math.max(0, totalDays - remainingDays));
  return { totalDays, remainingDays, usedDays };
}