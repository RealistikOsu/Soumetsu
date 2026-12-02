import { describe, expect, mock, test } from 'bun:test';
import type { Play } from './plays';

mock.module('$server/db', () => ({ db: {} }));

// summary.test.ts mocks loadPlays for the whole run, so only the pure conversion is tested here.
const { secondsOf } = await import('./load');

const play = (mods: string[] = []): Play => ({
  ref: '0:1',
  md5: 'a',
  mode: 0,
  rx: 0,
  mods,
  accuracy: 98,
  pp: 100,
  passed: true,
  time: 0,
  seconds: 0
});

describe('secondsOf', () => {
  test('stable playtime is milliseconds', () => {
    expect(secondsOf(95_500, 120, play())).toBe(95.5);
  });

  test('a play left paused counts no longer than the map', () => {
    expect(secondsOf(21_279_731, 120, play())).toBe(120);
    expect(secondsOf(21_279_731, 120, play(['DT']))).toBe(80);
  });

  test('no playtime falls back to the map length at the play rate', () => {
    expect(secondsOf(0, 120, play())).toBe(120);
    expect(secondsOf(0, 120, play(['DT']))).toBe(80);
  });
});
