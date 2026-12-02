import { wrappedOpen, wrappedYear } from './year';

// The year to advertise right now, or null outside the Wrapped season.
export function wrappedSeason(): number | null {
  const now = new Date();
  return wrappedOpen(now) ? wrappedYear(now) : null;
}
