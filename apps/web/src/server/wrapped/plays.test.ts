import { describe, expect, test } from 'bun:test';
import type { WrappedMap } from '$lib/wrapped/types';
import {
  modeCounts,
  playsByBoard,
  shownMods,
  splitSong,
  summariseBoard,
  weightedAccuracy,
  type Play
} from './plays';

const map = (id: number, artist = 'xi', setId = id): WrappedMap => ({
  beatmapId: id,
  setId,
  artist,
  title: `Song ${id}`,
  version: 'Hard'
});

const maps: Record<string, WrappedMap> = { a: map(1), b: map(2, 'Camellia', 20) };

let next = 0;
const play = (over: Partial<Play> = {}): Play => ({
  ref: `0:${next++}`,
  md5: 'a',
  mode: 0,
  rx: 0,
  mods: [],
  accuracy: 95,
  pp: 100,
  passed: true,
  time: 0,
  seconds: 60,
  ranked: true,
  ...over
});

describe('splitSong', () => {
  test('splits artist, title and version', () => {
    expect(splitSong('xi - Ascension to Heaven [Final Moment]', 'Final Moment')).toEqual({
      artist: 'xi',
      title: 'Ascension to Heaven',
      version: 'Final Moment'
    });
  });

  test('a missing diff name comes from the song name', () => {
    expect(splitSong('KikuoHana - Nobore! Susume! Takai Tou [Collapse]', '')).toEqual({
      artist: 'KikuoHana',
      title: 'Nobore! Susume! Takai Tou',
      version: 'Collapse'
    });
  });

  test('a name without a separator has no artist', () => {
    expect(splitSong('Untitled [Easy]', 'Easy').artist).toBe('');
  });
});

// Most cases play one board, so its numbers stand in for the summary, the way the pages read them.
const summarise = (plays: Play[], known: Record<string, WrappedMap>) => {
  const boards = playsByBoard(plays).map((board) => summariseBoard(board, known));
  return { ...boards[0], boards, modes: modeCounts(plays) };
};

describe('summariseBoard', () => {
  test('counts every play and its time', () => {
    const summary = summarise([play(), play(), play({ passed: false })], maps);
    expect(summary.plays).toBe(3);
    expect(summary.seconds).toBe(180);
  });

  test('top plays are passed only, pp desc, capped at 10', () => {
    const many: Record<string, WrappedMap> = {};
    const plays = Array.from({ length: 12 }, (_, i) => {
      many[`m${i}`] = map(i);
      return play({ md5: `m${i}`, pp: 100 + i });
    });
    plays.push(play({ md5: 'm0', pp: 999, passed: false }));
    const [{ topPlays }] = summarise(plays, many).boards;
    expect(topPlays).toHaveLength(10);
    expect(topPlays[0].pp).toBe(111);
    expect(topPlays.some((p) => p.pp === 999)).toBe(false);
  });

  test('a map shows once, with its best pass', () => {
    const [{ topPlays }] = summarise(
      [play({ pp: 300 }), play({ pp: 500 }), play({ md5: 'b', pp: 400 })],
      maps
    ).boards;
    expect(topPlays.map((p) => p.pp)).toEqual([500, 400]);
  });

  test('top plays and accuracy are per board', () => {
    const { boards } = summarise(
      [play({ rx: 1, pp: 700, accuracy: 96 }), play({ rx: 1 }), play({ rx: 0, pp: 200 })],
      maps
    );
    expect(boards.map((b) => [b.rx, b.topPlays.map((p) => p.pp)])).toEqual([
      [1, [700]],
      [0, [200]]
    ]);
    expect(boards[0].accuracy).toBe(96);
  });

  test('plays on maps that give no pp stay out of top plays', () => {
    const [{ topPlays }] = summarise(
      [play({ pp: 900, ranked: false }), play({ md5: 'b', pp: 100 })],
      maps
    ).boards;
    expect(topPlays.map((p) => p.pp)).toEqual([100]);
  });

  test('missing maps count in totals only', () => {
    const summary = summarise([play({ md5: 'x' }), play({ md5: 'x' })], maps);
    expect(summary.plays).toBe(2);
    expect(summary.boards[0].topPlays).toEqual([]);
    expect(summary.mostPlayed).toEqual([]);
    expect(summary.artists).toEqual([]);
  });

  test('boards sorted by plays and modes counted', () => {
    const summary = summarise(
      [
        play({ mode: 0, rx: 0 }),
        play({ mode: 0, rx: 1 }),
        play({ mode: 0, rx: 1 }),
        play({ mode: 0, rx: 1 }),
        play({ mode: 3, rx: 0 })
      ],
      maps
    );
    expect(summary.boards.map(({ mode, rx, plays }) => ({ mode, rx, plays }))[0]).toEqual({
      mode: 0,
      rx: 1,
      plays: 3
    });
    expect(summary.modes).toEqual([4, 0, 0, 1]);
  });

  test('mod combos sorted, empty means no mods', () => {
    const summary = summarise(
      [
        play({ mods: ['HD', 'DT'] }),
        play({ mods: ['DT', 'HD'] }),
        play({ mods: [] }),
        play({ mods: ['ZZ', 'DT'] })
      ],
      maps
    );
    expect(summary.mods[0]).toEqual({ combo: 'HDDT', plays: 2 });
    expect(summary.mods.map((m) => m.combo)).toContain('');
    expect(summary.mods.map((m) => m.combo)).toContain('DTZZ');
  });

  test('keeps the five most used combos', () => {
    const plays = ['HD', 'HR', 'DT', 'FL', 'EZ', 'NF'].map((mod) => play({ mods: [mod] }));
    expect(summarise(plays, maps).mods).toHaveLength(5);
  });

  test('peak hour in utc', () => {
    const at = (hour: number) => Date.UTC(2026, 4, 1, hour, 30) / 1000;
    const summary = summarise(
      [play({ time: at(3) }), play({ time: at(3) + 60 }), play({ time: at(14) })],
      maps
    );
    expect(summary.peakHour).toBe(3);
  });

  test('no plays means no boards', () => {
    expect(summarise([], maps).boards).toEqual([]);
  });

  test('most played sorts by plays then best accuracy', () => {
    const summary = summarise(
      [
        play({ md5: 'a', accuracy: 90 }),
        play({ md5: 'b', accuracy: 99 }),
        play({ md5: 'b', accuracy: 80 }),
        play({ md5: 'a', accuracy: 97 })
      ],
      maps
    );
    expect(summary.mostPlayed.map((m) => m.map.beatmapId)).toEqual([2, 1]);
    expect(summary.mostPlayed[0]).toMatchObject({ plays: 2, bestAccuracy: 99 });
  });

  test('artists group plays, skip empty names, cover the most played map and take pp from passes', () => {
    const grouped: Record<string, WrappedMap> = {
      a: map(1, 'xi', 10),
      b: map(2, 'xi', 20),
      c: map(3, '', 30)
    };
    const summary = summarise(
      [
        play({ md5: 'a', pp: 50 }),
        play({ md5: 'b', pp: 200 }),
        play({ md5: 'b', pp: 120 }),
        play({ md5: 'b', pp: 900, passed: false }),
        play({ md5: 'c' })
      ],
      grouped
    );
    expect(summary.artists).toEqual([{ name: 'xi', plays: 4, bestPp: 200, cover: 20 }]);
  });
});

describe('shownMods', () => {
  test('a custom speed shows next to its mod', () => {
    expect(shownMods({ mods: ['EZ', 'HT'], settings: { HT: { speed_change: 0.85 } } })).toEqual([
      'EZ',
      'HT(0.85x)'
    ]);
  });

  test('default speeds show as the plain mod', () => {
    expect(shownMods({ mods: ['DT'], settings: { DT: { speed_change: 1.5 } } })).toEqual(['DT']);
    expect(shownMods({ mods: ['HD', 'NC'] })).toEqual(['HD', 'NC']);
  });

  test('DA shows the values it set', () => {
    expect(shownMods({ mods: ['DA'], settings: { DA: { approach_rate: 0 } } })).toEqual([
      'DA(AR0)'
    ]);
  });
});

describe('weightedAccuracy', () => {
  test('higher pp plays weigh more, 0.95 per place', () => {
    const accuracy = weightedAccuracy([play({ accuracy: 100 }), play({ accuracy: 90 })]);
    expect(accuracy).toBeCloseTo((100 + 90 * 0.95) / 1.95);
  });

  test('no passes is 0', () => {
    expect(weightedAccuracy([])).toBe(0);
  });
});
