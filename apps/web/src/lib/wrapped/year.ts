export const FIRST_YEAR = 2026;

const DAY_MS = 24 * 60 * 60 * 1000;

// December already belongs to the new year's recap; before that the last full year is shown.
export function wrappedYear(now: Date): number {
  return now.getUTCMonth() === 11 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

export function wrappedOpen(now: Date): boolean {
  const month = now.getUTCMonth();
  return month === 11 || month <= 1;
}

export function yearRange(year: number): { start: number; end: number } {
  return {
    start: Date.UTC(year, 0, 1) / 1000,
    end: Date.UTC(year + 1, 0, 1) / 1000
  };
}

export function isStale(generatedAt: Date, year: number, now: Date): boolean {
  const end = yearRange(year).end * 1000;
  if (now.getTime() < end) return now.getTime() - generatedAt.getTime() >= DAY_MS;
  return generatedAt.getTime() < end;
}

// Statistics captures are stamped in milliseconds.
export const inYear = (ms: number, year: number) => new Date(ms).getUTCFullYear() === year;
