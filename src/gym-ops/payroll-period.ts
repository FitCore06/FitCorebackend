/** Fixed trainer pay used by Compute payroll. Commission counts only sessions completed in that month. */
export const PAYROLL_BASE_INR = 18_000;
export const PAYROLL_SESSION_COMMISSION_INR = 450;

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export type PayrollPeriodRange = {
  start: Date;
  end: Date;
  issuedOn: string;
};

/** Inclusive start, exclusive end, in Asia/Kolkata. `issuedOn` is the last calendar day of the month. */
export function payrollPeriodRange(period: string): PayrollPeriodRange {
  const cleaned = period.trim().replace(/\s+/g, ' ');
  const iso = /^(\d{4})-(\d{2})$/.exec(cleaned);
  let year: number;
  let month: number;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]) - 1;
  } else {
    const named = /^([A-Za-z]+)\s+(\d{4})$/.exec(cleaned);
    const key = named?.[1]?.slice(0, 3).toLowerCase();
    year = Number(named?.[2]);
    month = key ? MONTHS[key] : Number.NaN;
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || month < 0 || month > 11) {
    throw new Error(`Unrecognised payroll period: ${period}`);
  }
  const start = new Date(Date.UTC(year, month, 1, -5, -30));
  const end = new Date(Date.UTC(year, month + 1, 1, -5, -30));
  const lastInstant = new Date(end.getTime() - 1);
  const issuedOn = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(lastInstant);
  return { start, end, issuedOn };
}

export function trainerNamesMatch(stored: string, current: string): boolean {
  return stored.trim().toLowerCase() === current.trim().toLowerCase();
}

export function countCompletedInPeriod(
  rows: { trainerUserId: string; completedAt: Date }[],
  start: Date,
  end: Date,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.completedAt < start || row.completedAt >= end) continue;
    counts.set(row.trainerUserId, (counts.get(row.trainerUserId) ?? 0) + 1);
  }
  return counts;
}
