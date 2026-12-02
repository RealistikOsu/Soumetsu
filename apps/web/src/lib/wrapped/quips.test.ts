import { afterAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { quipFor, type Page, type Quip } from './quips';
import type { InterestingPlay, Signal, WrappedPlay, WrappedSummary } from './types';

// Times are shown in the viewer's zone, so pin it; the Tokyo test switches it on purpose. Test files
// share a process, so the zone goes back afterwards.
const startZone = process.env.TZ;
process.env.TZ = 'UTC';
afterAll(() => {
  if (startZone === undefined) delete process.env.TZ;
  else process.env.TZ = startZone;
});

function inZone<T>(zone: string, run: () => T) {
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    process.env.TZ = 'UTC';
  }
}

const map = { beatmapId: 1, setId: 1, artist: 'a', title: 't', version: 'v' };

const play = (pp: number, time: number): WrappedPlay => ({
  ref: 's1',
  map,
  mode: 0,
  rx: 0,
  mods: [],
  pp,
  accuracy: 98,
  time
});

const interesting = (signals: Signal[], mods: string[] = []): InterestingPlay => ({
  ...play(300, 0),
  mods,
  seconds: 245,
  signals,
  picked: false
});

// 2026-03-12 is a Thursday.
const THURSDAY_1441 = Date.UTC(2026, 2, 12, 14, 41) / 1000;
const THURSDAY_1700 = Date.UTC(2026, 2, 12, 17, 0) / 1000;
const SATURDAY_1200 = Date.UTC(2026, 2, 14, 12, 0) / 1000;

function summary(over: Partial<WrappedSummary> = {}): WrappedSummary {
  return {
    year: 2026,
    plays: 4212,
    seconds: 219_600,
    accuracy: 97.84,
    dedication: 4,
    peakHour: 20,
    boards: [{ mode: 0, rx: 0, plays: 4212 }],
    modes: [4212, 0, 0, 0],
    mods: [{ combo: 'HDDT', plays: 1600 }],
    firstPlaces: 37,
    topPlays: [play(588, SATURDAY_1200)],
    interesting: null,
    mostPlayed: [{ map, plays: 96, bestAccuracy: 99 }],
    mappers: [{ name: 'm', plays: 412, bestPp: 540, maps: 14, cover: 1, avatar: null }],
    artists: [{ name: 'a', plays: 300, bestPp: 500, cover: 1 }],
    casino: { bet: 48_310, net: -6925, games: 1284, biggest: null, perGame: [] },
    commissions: { days: 58, points: 3480, streak: 12, dates: [] },
    shop: { spent: 9500, items: [] },
    daily: { days: 41, streak: 3, top10: 9, top50: 28, stable: 33, lazer: 8, dates: [] },
    social: {
      clan: null,
      commentsWritten: 0,
      commentsReceived: 0,
      nameChanges: 0,
      mapsUploaded: 0,
      commenters: []
    },
    staff: {
      nominator: {
        ranked: 58,
        loved: 21,
        unranked: 4,
        busiestDay: null,
        sets: [],
        topMap: null
      },
      moderator: {
        restrictions: 64,
        rollbacks: 9,
        commentsWiped: 17,
        renames: 41,
        edits: 133,
        busiestMonth: 3
      }
    },
    ...over
  };
}

const social = (over: Partial<NonNullable<WrappedSummary['social']>>) =>
  summary({ social: { ...summary().social!, ...over } });

describe('overview', () => {
  test('a peak hour between midnight and 5am gets the night line', () => {
    expect(quipFor('overview', summary({ peakHour: 3 }))).toEqual({
      key: 'wrapped_quip_overview_night',
      params: { plays: 4212, hour: 3 }
    });
    expect(quipFor('overview', summary({ peakHour: 0 })).key).toBe('wrapped_quip_overview_night');
  });

  test('otherwise it is about the play count', () => {
    expect(quipFor('overview', summary({ peakHour: 6 }))).toEqual({
      key: 'wrapped_quip_overview_plays',
      params: { plays: 4212 }
    });
    expect(quipFor('overview', summary({ peakHour: null })).key).toBe(
      'wrapped_quip_overview_plays'
    );
  });
});

describe('top', () => {
  test('a best play set during weekday working hours gets the work line', () => {
    const quip = quipFor('top', summary({ topPlays: [play(588.4, THURSDAY_1441)] }));
    expect(quip).toEqual({
      key: 'wrapped_quip_top_work',
      params: { pp: 588, clock: '14:41', day: 'Thursday' }
    });
  });

  test('after 5pm or at the weekend it is the default', () => {
    expect(quipFor('top', summary({ topPlays: [play(588, THURSDAY_1700)] }))).toEqual({
      key: 'wrapped_quip_top_default',
      params: { pp: 588 }
    });
    expect(quipFor('top', summary()).key).toBe('wrapped_quip_top_default');
  });

  test('only the best play counts', () => {
    const plays = [play(600, SATURDAY_1200), play(500, THURSDAY_1441)];
    expect(quipFor('top', summary({ topPlays: plays })).key).toBe('wrapped_quip_top_default');
  });
});

describe("in the viewer's zone", () => {
  test('the peak hour moves by the whole-hour offset', () => {
    // 20:00 UTC is 5am in Tokyo, 3am UTC is noon there.
    inZone('Asia/Tokyo', () => {
      expect(quipFor('overview', summary({ peakHour: 20 }))).toEqual({
        key: 'wrapped_quip_overview_night',
        params: { plays: 4212, hour: 5 }
      });
      expect(quipFor('overview', summary({ peakHour: 3 })).key).toBe('wrapped_quip_overview_plays');
    });
  });

  test('working hours, clock and weekday are local', () => {
    const thursdayOneAm = Date.UTC(2026, 2, 12, 1, 0) / 1000;
    inZone('Asia/Tokyo', () => {
      expect(quipFor('top', summary({ topPlays: [play(588, thursdayOneAm)] }))).toEqual({
        key: 'wrapped_quip_top_work',
        params: { pp: 588, clock: '10:00', day: 'Thursday' }
      });
      // 14:41 UTC is 23:41 in Tokyo.
      expect(quipFor('top', summary({ topPlays: [play(588, THURSDAY_1441)] })).key).toBe(
        'wrapped_quip_top_default'
      );
    });
  });
});

describe('interesting', () => {
  const pick = (signals: Signal[]) =>
    quipFor('interesting', summary({ interesting: interesting(signals) }));

  test('odd difficulty settings beat every other signal', () => {
    const all: Signal[] = [
      { kind: 'first' },
      { kind: 'harder', stars: 2.1 },
      { kind: 'length', seconds: 252 },
      { kind: 'rare', passes: 3 },
      { kind: 'ar', value: -5 }
    ];
    expect(pick(all)).toEqual({
      key: 'wrapped_quip_interesting_ar',
      params: { ar: -5, approach: 2.4 }
    });
  });

  test('ar above 11 has its own line', () => {
    expect(pick([{ kind: 'ar', value: 11.67 }])).toEqual({
      key: 'wrapped_quip_interesting_ar_high',
      params: { ar: 11.67, approach: 0.2 }
    });
  });

  test('od and cs', () => {
    expect(pick([{ kind: 'od', value: -2.5 }])).toEqual({
      key: 'wrapped_quip_interesting_od',
      params: { od: -2.5 }
    });
    expect(pick([{ kind: 'cs', value: 10.4 }])).toEqual({
      key: 'wrapped_quip_interesting_cs',
      params: { cs: 10.4 }
    });
  });

  test('then rare, length, harder and first, in that order', () => {
    expect(
      pick([
        { kind: 'length', seconds: 252 },
        { kind: 'rare', passes: 3 }
      ])
    ).toEqual({
      key: 'wrapped_quip_interesting_rare',
      params: { passes: 3 }
    });
    expect(
      pick([
        { kind: 'harder', stars: 2.1 },
        { kind: 'length', seconds: 252 }
      ])
    ).toEqual({
      key: 'wrapped_quip_interesting_length',
      params: { length: '4:12' }
    });
    expect(pick([{ kind: 'first' }, { kind: 'harder', stars: 2.1 }])).toEqual({
      key: 'wrapped_quip_interesting_harder',
      params: { stars: 2.1 }
    });
    expect(pick([{ kind: 'first' }])).toEqual({
      key: 'wrapped_quip_interesting_first',
      params: {}
    });
  });

  test('length pads the seconds', () => {
    expect(pick([{ kind: 'length', seconds: 605 }]).params).toEqual({ length: '10:05' });
  });

  test('no signals, or no play, is the default', () => {
    expect(pick([]).key).toBe('wrapped_quip_interesting_default');
    expect(quipFor('interesting', summary()).key).toBe('wrapped_quip_interesting_default');
  });

  test('Flashlight adds a line with the length', () => {
    const quip = quipFor(
      'interesting',
      summary({
        interesting: interesting([{ kind: 'ar', value: -2.65 }], ['EZ', 'FL', 'HT(0.85x)'])
      })
    );
    expect(quip.extra).toEqual({
      key: 'wrapped_quip_interesting_flashlight_length',
      params: { length: '4:05' }
    });
  });

  test('Flashlight on a long map leaves the length to the main line', () => {
    const quip = quipFor(
      'interesting',
      summary({ interesting: interesting([{ kind: 'length', seconds: 420 }], ['FL']) })
    );
    expect(quip.extra).toEqual({ key: 'wrapped_quip_interesting_flashlight', params: {} });
  });
});

describe('mods', () => {
  const boards = [
    { mode: 0, rx: 1, plays: 2000 },
    { mode: 0, rx: 4, plays: 611 },
    { mode: 0, rx: 0, plays: 1601 }
  ];

  test('more than half relax (stable and lazer) gets the relax line', () => {
    expect(quipFor('mods', summary({ boards }))).toEqual({
      key: 'wrapped_quip_mods_relax',
      params: { share: 62 }
    });
  });

  test('more than half autopilot (stable and lazer) gets the autopilot line', () => {
    const ap = [
      { mode: 0, rx: 2, plays: 300 },
      { mode: 0, rx: 5, plays: 100 },
      { mode: 0, rx: 0, plays: 100 }
    ];
    expect(quipFor('mods', summary({ boards: ap, plays: 500 }))).toEqual({
      key: 'wrapped_quip_mods_autopilot',
      params: { share: 80 }
    });
  });

  test('exactly half is not more than half', () => {
    const even = [
      { mode: 0, rx: 1, plays: 50 },
      { mode: 0, rx: 0, plays: 50 }
    ];
    expect(quipFor('mods', summary({ boards: even, plays: 100 })).key).toBe(
      'wrapped_quip_mods_default'
    );
  });

  test('otherwise the favourite combo and its share', () => {
    expect(quipFor('mods', summary())).toEqual({
      key: 'wrapped_quip_mods_default',
      params: { combo: 'HDDT', share: 38 }
    });
  });

  test('a nomod favourite has its own line', () => {
    expect(quipFor('mods', summary({ mods: [{ combo: '', plays: 2106 }] }))).toEqual({
      key: 'wrapped_quip_mods_nomod',
      params: { share: 50 }
    });
  });

  test('a mode barely touched gets a second line', () => {
    const quip = quipFor('mods', summary({ plays: 4212, modes: [4209, 0, 0, 3] }));
    expect(quip.extra).toEqual({
      key: 'wrapped_quip_mods_tried',
      params: { mode: 'Mania', plays: 3 }
    });
  });

  test('no second line for one mode, or for a mode played a fair bit', () => {
    expect(quipFor('mods', summary()).extra).toBeUndefined();
    expect(quipFor('mods', summary({ plays: 100, modes: [80, 20, 0, 0] })).extra).toBeUndefined();
  });
});

describe('rank', () => {
  test('climbing gets the places', () => {
    expect(quipFor('rank', summary(), { rankFrom: 842, rankTo: 96 })).toEqual({
      key: 'wrapped_quip_rank_up',
      params: { places: 746 }
    });
  });

  test('falling, staying put or no history is the default', () => {
    expect(quipFor('rank', summary(), { rankFrom: 96, rankTo: 842 }).key).toBe(
      'wrapped_quip_rank_default'
    );
    expect(quipFor('rank', summary(), { rankFrom: 96, rankTo: 96 }).key).toBe(
      'wrapped_quip_rank_default'
    );
    expect(quipFor('rank', summary()).key).toBe('wrapped_quip_rank_default');
    expect(quipFor('rank', summary(), { rankTo: 96 }).key).toBe('wrapped_quip_rank_default');
  });
});

describe('casino', () => {
  const casino = (net: number, perGame: { game: string; games: number; net: number }[] = []) =>
    summary({ casino: { bet: 1000, net, games: 10, biggest: null, perGame } });

  test('down, up or even', () => {
    expect(quipFor('casino', casino(-6925))).toEqual({
      key: 'wrapped_quip_casino_lost',
      params: { coins: 6925 }
    });
    expect(quipFor('casino', casino(1870))).toEqual({
      key: 'wrapped_quip_casino_won',
      params: { coins: 1870 }
    });
    expect(quipFor('casino', casino(0))).toEqual({ key: 'wrapped_quip_casino_even', params: {} });
  });

  test('losing at mines gets a second line', () => {
    const games = [
      { game: 'mines', games: 612, net: -3110 },
      { game: 'aviator', games: 301, net: 1870 }
    ];
    expect(quipFor('casino', casino(-1240, games)).extra).toEqual({
      key: 'wrapped_quip_casino_mines',
      params: { games: 612 }
    });
    const won = [{ game: 'mines', games: 40, net: 200 }];
    expect(quipFor('casino', casino(200, won)).extra).toBeUndefined();
  });
});

describe('daily', () => {
  test('a week or longer streak', () => {
    const daily = { ...summary().daily!, streak: 14 };
    expect(quipFor('daily', summary({ daily }))).toEqual({
      key: 'wrapped_quip_daily_streak',
      params: { days: 14 }
    });
  });

  test('otherwise days cleared', () => {
    expect(quipFor('daily', summary())).toEqual({
      key: 'wrapped_quip_daily_default',
      params: { days: 41 }
    });
  });
});

describe('social', () => {
  test('name changes come first', () => {
    expect(quipFor('social', social({ nameChanges: 2, commentsWritten: 71 }))).toEqual({
      key: 'wrapped_quip_social_names',
      params: { count: 2 }
    });
  });

  test('then comments written, then the default', () => {
    expect(quipFor('social', social({ commentsWritten: 71 }))).toEqual({
      key: 'wrapped_quip_social_comments',
      params: { count: 71 }
    });
    expect(quipFor('social', summary())).toEqual({
      key: 'wrapped_quip_social_default',
      params: {}
    });
  });

  test('a busy profile gets a second line', () => {
    expect(quipFor('social', social({ nameChanges: 2, commentsReceived: 104 })).extra).toEqual({
      key: 'wrapped_quip_social_profile',
      params: { count: 104 }
    });
    expect(quipFor('social', social({ commentsReceived: 9 })).extra).toBeUndefined();
  });
});

describe('pages with one line', () => {
  test('most played maps', () => {
    expect(quipFor('maps', summary())).toEqual({
      key: 'wrapped_quip_maps_default',
      params: { plays: 96 }
    });
  });

  test('mappers, or artists when there are no mappers', () => {
    expect(quipFor('mappers', summary())).toEqual({
      key: 'wrapped_quip_mappers_default',
      params: { plays: 412 }
    });
    expect(quipFor('mappers', summary({ mappers: [] }))).toEqual({
      key: 'wrapped_quip_mappers_artist',
      params: { plays: 300 }
    });
  });

  test('commissions, or the shop when no commissions were done', () => {
    expect(quipFor('commissions', summary())).toEqual({
      key: 'wrapped_quip_commissions_default',
      params: { days: 58 }
    });
    expect(quipFor('commissions', summary({ commissions: null }))).toEqual({
      key: 'wrapped_quip_commissions_shop',
      params: { coins: 9500 }
    });
  });

  test('nominator: ranked, then loved, then unranked', () => {
    const nominator = summary().staff!.nominator!;
    const staff = (over: Partial<typeof nominator>) =>
      summary({ staff: { nominator: { ...nominator, ...over }, moderator: null } });
    expect(quipFor('staffNominator', staff({}))).toEqual({
      key: 'wrapped_quip_staff_nominator_default',
      params: { sets: 58 }
    });
    expect(quipFor('staffNominator', staff({ ranked: 0 }))).toEqual({
      key: 'wrapped_quip_staff_nominator_loved',
      params: { sets: 21 }
    });
    expect(quipFor('staffNominator', staff({ ranked: 0, loved: 0 }))).toEqual({
      key: 'wrapped_quip_staff_nominator_unranked',
      params: { sets: 4 }
    });
  });

  test('moderator: restrictions, or a quiet year', () => {
    const moderator = summary().staff!.moderator!;
    expect(quipFor('staffModerator', summary())).toEqual({
      key: 'wrapped_quip_staff_moderator_default',
      params: { count: 64 }
    });
    const quiet = summary({
      staff: { nominator: null, moderator: { ...moderator, restrictions: 0 } }
    });
    expect(quipFor('staffModerator', quiet)).toEqual({
      key: 'wrapped_quip_staff_moderator_quiet',
      params: {}
    });
  });
});

describe('messages', () => {
  const load = (locale: string) =>
    JSON.parse(
      readFileSync(resolve(import.meta.dir, `../../../messages/${locale}/wrapped.json`), 'utf8')
    ) as Record<string, unknown>;

  // Every branch above, so the set of keys reached is every key quipFor can return.
  const cases: [Page, WrappedSummary, { rankFrom?: number; rankTo?: number }?][] = [
    ['overview', summary({ peakHour: 3 })],
    ['overview', summary()],
    ['top', summary({ topPlays: [play(588, THURSDAY_1441)] })],
    ['top', summary()],
    ...(
      [
        [{ kind: 'ar', value: -5 }],
        [{ kind: 'ar', value: 12 }],
        [{ kind: 'od', value: -1 }],
        [{ kind: 'cs', value: 11 }],
        [{ kind: 'rare', passes: 3 }],
        [{ kind: 'length', seconds: 300 }],
        [{ kind: 'harder', stars: 1.5 }],
        [{ kind: 'first' }],
        []
      ] as Signal[][]
    ).map((signals): [Page, WrappedSummary] => [
      'interesting',
      summary({ interesting: interesting(signals) })
    ]),
    ['interesting', summary({ interesting: interesting([], ['FL']) })],
    [
      'interesting',
      summary({ interesting: interesting([{ kind: 'length', seconds: 300 }], ['FL']) })
    ],
    ['maps', summary()],
    ['mappers', summary()],
    ['mappers', summary({ mappers: [] })],
    [
      'mods',
      summary({ boards: [{ mode: 0, rx: 1, plays: 10 }], modes: [399, 1, 0, 0], plays: 400 })
    ],
    ['mods', summary()],
    ['mods', summary({ boards: [{ mode: 0, rx: 2, plays: 10 }] })],
    ['mods', summary({ mods: [{ combo: '', plays: 10 }] })],
    ['rank', summary(), { rankFrom: 10, rankTo: 5 }],
    ['rank', summary()],
    [
      'casino',
      summary({ casino: { ...summary().casino!, perGame: [{ game: 'mines', games: 5, net: -5 }] } })
    ],
    ['casino', summary({ casino: { ...summary().casino!, net: 5 } })],
    ['casino', summary({ casino: { ...summary().casino!, net: 0 } })],
    ['commissions', summary()],
    ['commissions', summary({ commissions: null })],
    ['daily', summary({ daily: { ...summary().daily!, streak: 7 } })],
    ['daily', summary()],
    ['social', social({ nameChanges: 1, commentsReceived: 10 })],
    ['social', social({ commentsWritten: 1 })],
    ['social', summary()],
    ['staffNominator', summary()],
    [
      'staffNominator',
      summary({
        staff: { nominator: { ...summary().staff!.nominator!, ranked: 0 }, moderator: null }
      })
    ],
    [
      'staffNominator',
      summary({
        staff: {
          nominator: { ...summary().staff!.nominator!, ranked: 0, loved: 0 },
          moderator: null
        }
      })
    ],
    ['staffModerator', summary()],
    [
      'staffModerator',
      summary({
        staff: { nominator: null, moderator: { ...summary().staff!.moderator!, restrictions: 0 } }
      })
    ]
  ];

  const lines = cases.flatMap(([page, data, rank]) => {
    const quip: Quip = quipFor(page, data, rank);
    return quip.extra ? [quip, quip.extra] : [quip];
  });

  test('every quip in en is reachable, and every key returned exists', () => {
    const reached = [...new Set(lines.map((line) => line.key))].sort();
    const written = Object.keys(load('en'))
      .filter((key) => key.startsWith('wrapped_quip_'))
      .sort();
    expect(reached).toEqual(written);
  });

  // A message missing a param would print "undefined" in that language only.
  const inputsOf = (message: unknown): string[] => {
    if (typeof message === 'string') return [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const [variant] = message as { declarations: string[] }[];
    return variant.declarations
      .filter((declaration) => declaration.startsWith('input '))
      .map((declaration) => declaration.slice('input '.length));
  };

  for (const locale of ['en', 'ru', 'pl', 'hu']) {
    test(`${locale}: every quip's inputs are in its params`, () => {
      const messages = load(locale);
      for (const line of lines) {
        expect(messages[line.key]).toBeDefined();
        for (const input of inputsOf(messages[line.key])) {
          expect({ key: line.key, input, given: input in line.params }).toEqual({
            key: line.key,
            input,
            given: true
          });
        }
      }
    });
  }
});
