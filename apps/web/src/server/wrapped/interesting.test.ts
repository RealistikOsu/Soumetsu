import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import type { Signal } from '$lib/wrapped/types';
import type { MapRecord } from './load';
import type { Play } from './plays';

let passes: Record<string, number> = {};
let firsts: { score_id: bigint; relax: number }[] = [];
let rawQueries: string[] = [];

mock.module('$server/db', () => ({
  db: {
    beatmaps: {
      findMany: async ({ where }: { where: { beatmap_md5: { in: string[] } } }) =>
        where.beatmap_md5.in.map((md5) => ({ beatmap_md5: md5, max_combo: 500 }))
    },
    $queryRaw: async (query: { sql: string; values: unknown[] }) => {
      rawQueries.push(query.sql);
      if (query.sql.includes('first_places')) return firsts;
      const key = String(query.values[0]);
      return [{ total: BigInt(passes[key] ?? 1000) }];
    }
  }
}));

const { difficultyOf } = await import('../pp');
const { effectiveCs, pickInteresting, scoreSignals, signalsFor } = await import('./interesting');

type Item = { beatmap_id: number; mods: number; lazer_mods: unknown; max_combo: number };
type Difficulty = { stars: number; ar: number; od: number };

const realFetch = globalThis.fetch;
let bodies: Item[][] = [];
let difficulty: Record<number, Difficulty> = {};
let failFetch = false;

beforeEach(() => {
  passes = {};
  firsts = [];
  rawQueries = [];
  bodies = [];
  difficulty = {};
  failFetch = false;
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    if (failFetch) throw new Error('down');
    const items = JSON.parse(init.body) as Item[];
    bodies.push(items);
    const results = items.map((item) => ({
      ...(difficulty[item.beatmap_id] ?? { stars: 5, ar: 9, od: 8 }),
      pp: 100,
      max_combo: item.max_combo
    }));
    return new Response(JSON.stringify(results));
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

function mapOf(id: number, extra: Partial<MapRecord> = {}): MapRecord {
  return {
    beatmapId: id,
    setId: id,
    artist: 'a',
    title: 't',
    version: 'v',
    mapperId: 1,
    hitLength: 120,
    ar: 9,
    od: 8,
    cs: 4,
    stars: 5,
    passcount: 1000,
    ranked: 2,
    ...extra
  };
}

function playOf(id: number, extra: Partial<Play> = {}): Play {
  return {
    ref: `0:${id}`,
    md5: `md5-${id}`,
    mode: 0,
    rx: 0,
    mods: [],
    accuracy: 98,
    pp: 100,
    passed: true,
    time: 1_780_000_000,
    seconds: 120,
    ranked: true,
    ...extra
  };
}

describe('effectiveCs', () => {
  test('HR multiplies and caps', () => {
    expect(effectiveCs(4, ['HR'])).toBeCloseTo(5.2);
    expect(effectiveCs(8, ['HR'])).toBe(10);
  });

  test('EZ halves', () => {
    expect(effectiveCs(4, ['EZ'])).toBe(2);
  });

  test('rate mods leave it alone', () => {
    expect(effectiveCs(4, ['DT'])).toBe(4);
  });

  test('difficulty adjust sets it outright', () => {
    expect(effectiveCs(4, ['DA'], { DA: { circle_size: 1 } })).toBe(1);
  });
});

describe('difficultyOf', () => {
  const item = (id: number, mods: string[] = []) => ({
    beatmapId: id,
    mode: 0,
    mods,
    lazer: false,
    maxCombo: 500
  });

  test('batches by 100 and keeps order', async () => {
    const items = Array.from({ length: 250 }, (_, i) => item(i + 1));
    difficulty[2] = { stars: 6.5, ar: 10.33, od: 9.1 };
    const results = await difficultyOf(items);
    expect(bodies.map((body) => body.length)).toEqual([100, 100, 50]);
    expect(results).toHaveLength(250);
    expect(results[1]).toEqual({ stars: 6.5, ar: 10.33, od: 9.1 });
  });

  test('sends legacy bits and the lazer list', async () => {
    await difficultyOf([
      { ...item(1, ['HD', 'DT']), settings: { DT: { speed_change: 1.3 } }, lazer: true }
    ]);
    expect(bodies[0][0].mods).toBe(72);
    expect(bodies[0][0].lazer_mods).toStrictEqual([
      { acronym: 'HD' },
      { acronym: 'DT', settings: { speed_change: 1.3 } }
    ]);
    expect(bodies[0][0].max_combo).toBe(500);
  });

  test('a failed item is null', async () => {
    difficulty[1] = { stars: 0, ar: 0, od: 0 };
    expect(await difficultyOf([item(1), item(2)])).toEqual([null, { stars: 5, ar: 9, od: 8 }]);
  });

  test('a failed request is null for its items', async () => {
    failFetch = true;
    expect(await difficultyOf([item(1)])).toEqual([null]);
  });
});

describe('signalsFor', () => {
  test('AR below 0', () => {
    expect(signalsFor(playOf(1), mapOf(1, { ar: -5 }), 5, 1000, false)).toEqual([
      { kind: 'ar', value: -5 }
    ]);
  });

  test('low AR on a hard map', () => {
    expect(signalsFor(playOf(1), mapOf(1, { ar: 0, stars: 8.5 }), 8.5, 1000, false)).toEqual([
      { kind: 'ar', value: 0 }
    ]);
  });

  test('low AR on an easy map is ordinary', () => {
    expect(signalsFor(playOf(1), mapOf(1, { ar: 4, stars: 2 }), 2, 1000, false)).toEqual([]);
  });

  test('AR above 11', () => {
    expect(signalsFor(playOf(1), mapOf(1, { ar: 11.333333 }), 5, 1000, false)).toEqual([
      { kind: 'ar', value: 11.33 }
    ]);
  });

  test('DT on AR10 and OD10 is ordinary', () => {
    const map = mapOf(1, { ar: 11, od: 11.08 });
    expect(signalsFor(playOf(1, { mods: ['DT'] }), map, 5, 1000, false)).toEqual([]);
  });

  test('OD below 0', () => {
    expect(signalsFor(playOf(1), mapOf(1, { od: -2.5 }), 5, 1000, false)).toEqual([
      { kind: 'od', value: -2.5 }
    ]);
  });

  test('length counts the rate', () => {
    expect(
      signalsFor(playOf(1, { mods: ['HT'] }), mapOf(1, { hitLength: 252 }), 5, 1000, false)
    ).toEqual([{ kind: 'length', seconds: 336 }]);
  });

  test('few passes', () => {
    expect(signalsFor(playOf(1), mapOf(1), 5, 3, false)).toEqual([{ kind: 'rare', passes: 3 }]);
  });

  test('far harder than usual', () => {
    expect(signalsFor(playOf(1), mapOf(1, { stars: 7.1 }), 5, 1000, false)).toEqual([
      { kind: 'harder', stars: 2.1 }
    ]);
  });

  test('holding first', () => {
    expect(signalsFor(playOf(1), mapOf(1), 5, 1000, true)).toEqual([{ kind: 'first' }]);
  });

  test('nothing special', () => {
    expect(signalsFor(playOf(1), mapOf(1), 5, 1000, false)).toEqual([]);
  });
});

describe('scoreSignals', () => {
  test('odd plays beat raw pp', () => {
    const odd: Signal[] = [
      { kind: 'ar', value: -5 },
      { kind: 'length', seconds: 336 },
      { kind: 'rare', passes: 3 }
    ];
    expect(scoreSignals(odd, 150)).toBeGreaterThan(scoreSignals([], 600));
  });

  test('the lower the AR, the more it counts', () => {
    expect(scoreSignals([{ kind: 'ar', value: 4 }], 0)).toBeCloseTo(0.6);
    expect(scoreSignals([{ kind: 'ar', value: 0 }], 0)).toBe(3);
    expect(scoreSignals([{ kind: 'ar', value: -2 }], 0)).toBe(5);
  });

  test('AR is measured from 11', () => {
    expect(scoreSignals([{ kind: 'ar', value: 12 }], 0)).toBe(4);
  });

  test('without signals the highest pp wins', () => {
    expect(scoreSignals([], 600)).toBeGreaterThan(scoreSignals([], 500));
  });
});

describe('pickInteresting', () => {
  const maps = { 'md5-1': mapOf(1), 'md5-2': mapOf(2), 'md5-3': mapOf(3) };
  const plays = [
    playOf(1, { pp: 600 }),
    playOf(2, { pp: 200 }),
    playOf(3, { pp: 300, passed: false })
  ];

  test('no passes gives nothing', async () => {
    expect(await pickInteresting(1, [playOf(1, { passed: false })], maps, null)).toBeNull();
  });

  test('the service AR makes a play stand out', async () => {
    difficulty[2] = { stars: 5, ar: -5, od: 8 };
    const play = await pickInteresting(1, plays, maps, null);
    expect(play?.ref).toBe('0:2');
    expect(play?.picked).toBe(false);
    expect(play?.signals).toEqual([{ kind: 'ar', value: -5 }]);
    expect(play?.map).toEqual({ beatmapId: 2, setId: 2, artist: 'a', title: 't', version: 'v' });
  });

  test('few passes and first places count', async () => {
    passes['md5-2'] = 2;
    firsts = [{ score_id: 2n, relax: 0 }];
    const play = await pickInteresting(1, plays, maps, null);
    expect(play?.ref).toBe('0:2');
    expect(play?.signals).toEqual([{ kind: 'rare', passes: 2 }, { kind: 'first' }]);
  });

  test('a first place on another board is not this play', async () => {
    firsts = [{ score_id: 2n, relax: 1 }];
    const play = await pickInteresting(1, plays, maps, null);
    expect(play?.ref).toBe('0:1');
    expect(play?.signals).toEqual([]);
  });

  test('the owner pick wins', async () => {
    difficulty[1] = { stars: 5, ar: -5, od: 8 };
    const play = await pickInteresting(1, plays, maps, '0:2');
    expect(play?.ref).toBe('0:2');
    expect(play?.picked).toBe(true);
  });

  test('a pick from outside this year is ignored', async () => {
    const play = await pickInteresting(1, plays, maps, '0:99');
    expect(play?.ref).toBe('0:1');
    expect(play?.picked).toBe(false);
  });

  test('a failed play cannot be picked', async () => {
    const play = await pickInteresting(1, plays, maps, '0:3');
    expect(play?.ref).toBe('0:1');
  });

  const board = (rx: number, stars: number[], firstId: number) =>
    stars.map((value, i) => {
      const id = firstId + i;
      difficulty[id] = { stars: value, ar: 9, od: 8 };
      return playOf(id, { ref: `${rx}:${id}`, rx, pp: 1000 - id });
    });
  const mapsFor = (plays: Play[]) =>
    Object.fromEntries(plays.map((play) => [play.md5, mapOf(Number(play.md5.slice(4)))]));

  test('usual is the median of the same board', async () => {
    const many = board(0, [4, 5, 5, 5, 6.5], 1);
    const play = await pickInteresting(1, many, mapsFor(many), null);
    expect(play?.ref).toBe('0:5');
    expect(play?.signals).toEqual([{ kind: 'harder', stars: 1.5 }]);
  });

  test("relax's lower stars don't make vanilla look harder", async () => {
    const many = [...board(1, Array(10).fill(3), 1), ...board(0, [5, 5, 5, 5, 5], 11)];
    const play = await pickInteresting(1, many, mapsFor(many), null);
    expect(play?.signals).toEqual([]);
  });

  test('a board with too few plays has no usual', async () => {
    const many = [...board(1, Array(10).fill(3), 1), ...board(0, [7], 11)];
    const play = await pickInteresting(1, many, mapsFor(many), null);
    expect(play?.signals).toEqual([]);
  });
});
