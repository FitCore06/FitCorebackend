const DEFAULT_LOG_TZ = 'Asia/Kolkata';

export function logDateTimeZone(): string {
  const fromEnv = process.env.ATHRA_LOG_DATE_TZ?.trim();
  return fromEnv || DEFAULT_LOG_TZ;
}

/** Calendar date for workout/diet logs (YYYY-MM-DD) in gym-local TZ. */
function formatLogDate(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function todayLogDate(timeZone = logDateTimeZone()): string {
  return formatLogDate(new Date(), timeZone);
}

export function logDateFromInstant(
  d: Date,
  timeZone = logDateTimeZone(),
): string {
  return formatLogDate(d, timeZone);
}