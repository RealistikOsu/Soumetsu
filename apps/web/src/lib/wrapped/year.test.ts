import { expect, test } from 'bun:test';
import { isStale, wrappedOpen, wrappedYear, yearRange } from './year';

test('december shows this year, january to november the last', () => {
  expect(wrappedYear(new Date('2026-12-01T00:00:00Z'))).toBe(2026);
  expect(wrappedYear(new Date('2027-11-30T23:59:59Z'))).toBe(2026);
  expect(wrappedYear(new Date('2027-12-01T00:00:00Z'))).toBe(2027);
});

test('open from december to the end of february', () => {
  expect(wrappedOpen(new Date('2026-11-30T23:59:59Z'))).toBe(false);
  expect(wrappedOpen(new Date('2026-12-01T00:00:00Z'))).toBe(true);
  expect(wrappedOpen(new Date('2027-02-28T23:59:59Z'))).toBe(true);
  expect(wrappedOpen(new Date('2027-03-01T00:00:00Z'))).toBe(false);
});

test('year range is utc and end-exclusive', () => {
  expect(yearRange(2026)).toEqual({ start: 1767225600, end: 1798761600 });
});

test('stale after a day while the year runs', () => {
  const made = new Date('2026-12-05T10:00:00Z');
  expect(isStale(made, 2026, new Date('2026-12-06T09:59:59Z'))).toBe(false);
  expect(isStale(made, 2026, new Date('2026-12-06T10:00:00Z'))).toBe(true);
});

test('remade once after the year ends, then frozen', () => {
  expect(isStale(new Date('2026-12-31T20:00:00Z'), 2026, new Date('2027-01-01T00:00:01Z'))).toBe(
    true
  );
  expect(isStale(new Date('2027-01-01T00:00:01Z'), 2026, new Date('2027-06-01T00:00:00Z'))).toBe(
    false
  );
});
