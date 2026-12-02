import { describe, expect, mock, test } from 'bun:test';
import type { Play } from './plays';

mock.module('$server/db', () => ({ db: {} }));

// summary.test.ts mocks loadPlays for the whole run, so only the pure conversion is tested here.
const { givesPp, rateOf, secondsOf, stableMods } = await import('./load');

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
  seconds: 0,
  ranked: true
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

describe('stableMods', () => {
  test('a custom speed in playback_rate becomes the rate mod setting', () => {
    expect(stableMods(256, 0.85)).toEqual({
      mods: ['HT'],
      settings: { HT: { speed_change: 0.85 } }
    });
  });

  test('the default speed adds nothing', () => {
    expect(stableMods(256, 0.75)).toEqual({ mods: ['HT'] });
    expect(stableMods(8, 1)).toEqual({ mods: ['HD'] });
  });

  test('the custom speed is the play rate', () => {
    expect(rateOf({ ...play(['HT']), ...stableMods(256, 0.85) })).toBe(0.85);
  });
});

describe('givesPp', () => {
  test('stable counts ranked maps only', () => {
    expect(givesPp(1, 2)).toBe(true);
    expect(givesPp(1, 3)).toBe(false);
    expect(givesPp(0, 5)).toBe(false);
  });

  test('lazer counts approved maps too, loved still not', () => {
    expect(givesPp(3, 3)).toBe(true);
    expect(givesPp(4, 5)).toBe(false);
  });
});
