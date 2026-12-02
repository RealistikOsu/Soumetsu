import { beforeEach, describe, expect, mock, test } from 'bun:test';

let results: unknown[][] = [];

mock.module('$server/db', () => ({
  db: { $queryRaw: async () => results.shift() ?? [] }
}));

const { casino, commissions, daily, longestStreak, shop, social, summariseCasino, summariseDaily } =
  await import('./extras');

beforeEach(() => {
  results = [];
});

describe('longestStreak', () => {
  test('finds the longest run of consecutive days', () => {
    expect(
      longestStreak(['2026-03-01', '2026-03-02', '2026-03-04', '2026-03-05', '2026-03-06'])
    ).toBe(3);
  });

  test('no days is no streak', () => {
    expect(longestStreak([])).toBe(0);
  });

  test('order does not matter', () => {
    expect(
      longestStreak(['2026-03-06', '2026-03-01', '2026-03-05', '2026-03-04', '2026-03-02'])
    ).toBe(3);
  });

  test('runs carry across months and years', () => {
    expect(
      longestStreak(['2026-12-30', '2026-12-31', '2027-01-01', '2026-02-28', '2026-03-01'])
    ).toBe(3);
  });

  test('a repeated day counts once', () => {
    expect(longestStreak(['2026-03-01', '2026-03-01', '2026-03-02'])).toBe(2);
  });
});

describe('summariseCasino', () => {
  const row = (game_type: string, bet_amount: number, payout: number, multiplier = 0) => ({
    game_type,
    bet_amount,
    payout,
    multiplier
  });

  test('adds up bets and net, and finds the biggest payout', () => {
    const summary = summariseCasino([
      row('mines', 100, 0),
      row('mines', 100, 250, 2.5),
      row('aviator', 50, 0)
    ]);
    expect(summary).toMatchObject({
      bet: 250,
      net: 0,
      games: 3,
      biggest: { payout: 250, multiplier: 2.5, game: 'mines' }
    });
  });

  test('net is payouts minus bets', () => {
    const summary = summariseCasino([row('mines', 100, 0), row('mines', 100, 150, 1.5)]);
    expect(summary?.net).toBe(-50);
  });

  test('games are sorted by how often they were played', () => {
    const summary = summariseCasino([
      row('aviator', 50, 0),
      row('mines', 100, 0),
      row('mines', 100, 250, 2.5)
    ]);
    expect(summary?.perGame).toEqual([
      { game: 'mines', games: 2, net: 50 },
      { game: 'aviator', games: 1, net: -50 }
    ]);
  });

  test('no winning game means no biggest payout', () => {
    expect(summariseCasino([row('mines', 100, 0)])?.biggest).toBeNull();
  });

  test('no games is null', () => {
    expect(summariseCasino([])).toBeNull();
  });
});

describe('summariseDaily', () => {
  const row = (over: Partial<Parameters<typeof summariseDaily>[0][number]> = {}) => ({
    challenge_date: '2026-05-01',
    best_score: 0,
    stable_score: 0,
    placement: 0,
    stable_placement: 0,
    finalised: true,
    ...over
  });

  test('a stable-only day counts as stable', () => {
    const summary = summariseDaily([row({ stable_score: 500 })]);
    expect(summary).toMatchObject({ days: 1, stable: 1, lazer: 0 });
    expect(summary?.dates).toEqual([{ date: '2026-05-01', client: 'stable' }]);
  });

  test('a day on both clients counts once as a day and once per client', () => {
    const summary = summariseDaily([row({ best_score: 900, stable_score: 800 })]);
    expect(summary).toMatchObject({ days: 1, stable: 1, lazer: 1 });
    expect(summary?.dates).toEqual([{ date: '2026-05-01', client: 'both' }]);
  });

  test('tiers only count finalised days, and the better client wins', () => {
    const summary = summariseDaily([
      row({ challenge_date: '2026-05-01', best_score: 1, placement: 2 }),
      row({
        challenge_date: '2026-05-02',
        best_score: 1,
        stable_score: 1,
        placement: 0,
        stable_placement: 1
      }),
      row({ challenge_date: '2026-05-03', best_score: 1, placement: 2, finalised: false }),
      row({ challenge_date: '2026-05-04', best_score: 1 })
    ]);
    expect(summary).toMatchObject({ days: 4, top10: 1, top50: 2 });
  });

  test('streak runs over played days, in date order', () => {
    const summary = summariseDaily([
      row({ challenge_date: '2026-05-03', best_score: 1 }),
      row({ challenge_date: '2026-05-01', best_score: 1 }),
      row({ challenge_date: '2026-05-02', stable_score: 1 })
    ]);
    expect(summary?.streak).toBe(3);
    expect(summary?.dates.map((d) => d.date)).toEqual(['2026-05-01', '2026-05-02', '2026-05-03']);
  });

  test('days without a score are ignored, and none at all is null', () => {
    expect(summariseDaily([row()])).toBeNull();
    expect(summariseDaily([])).toBeNull();
  });
});

describe('loaders', () => {
  test('casino reads the year and summarises it', async () => {
    results = [[{ game_type: 'mines', bet_amount: 10, payout: 20, multiplier: '2.00' }]];
    expect(await casino(1, 2026)).toMatchObject({ games: 1, net: 10, biggest: { multiplier: 2 } });
  });

  test('casino is null without games', async () => {
    expect(await casino(1, 2026)).toBeNull();
  });

  test('commissions sums points and finds the streak', async () => {
    results = [
      [
        { day: '2026-01-01', points: 3 },
        { day: '2026-01-02', points: 5 },
        { day: '2026-01-04', points: 4 }
      ]
    ];
    expect(await commissions(1, 2026)).toEqual({
      days: 3,
      points: 12,
      streak: 2,
      dates: ['2026-01-01', '2026-01-02', '2026-01-04']
    });
  });

  test('commissions is null without completed days', async () => {
    expect(await commissions(1, 2026)).toBeNull();
  });

  test('shop totals what was spent and keeps the order it was given', async () => {
    results = [
      [
        { name: 'Badge', price_paid: 30 },
        { name: 'Frame', price_paid: 70 }
      ]
    ];
    expect(await shop(1, 2026)).toEqual({
      spent: 100,
      items: [
        { name: 'Badge', price: 30 },
        { name: 'Frame', price: 70 }
      ]
    });
  });

  test('shop is null without purchases', async () => {
    expect(await shop(1, 2026)).toBeNull();
  });

  test('daily is null without rows', async () => {
    expect(await daily(1, 2026)).toBeNull();
  });

  test('social gathers every count', async () => {
    results = [
      [{ id: 4, name: 'Cool Clan', tag: 'CC' }],
      [{ written: 3n, received: 7n }],
      [{ op: 9 }, { op: 8 }],
      [{ changes: 1n }],
      [{ sets: 2n }]
    ];
    expect(await social(1, 2026)).toEqual({
      clan: { id: 4, name: 'Cool Clan', tag: 'CC' },
      commentsWritten: 3,
      commentsReceived: 7,
      nameChanges: 1,
      mapsUploaded: 2,
      commenters: [9, 8]
    });
  });

  test('social is null when nothing happened and there is no clan', async () => {
    results = [[], [{ written: 0n, received: 0n }], [], [{ changes: 0n }], [{ sets: 0n }]];
    expect(await social(1, 2026)).toBeNull();
  });

  test('social with only a clan is still shown', async () => {
    results = [
      [{ id: 4, name: 'Cool Clan', tag: 'CC' }],
      [{ written: 0n, received: 0n }],
      [],
      [{ changes: 0n }],
      [{ sets: 0n }]
    ];
    expect((await social(1, 2026))?.clan?.id).toBe(4);
  });
});
