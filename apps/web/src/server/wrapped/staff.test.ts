import { beforeEach, describe, expect, mock, test } from 'bun:test';

let results: unknown[][] = [];

mock.module('$server/db', () => ({
  db: { $queryRaw: async () => results.shift() ?? [] }
}));

const { classifyLog, staff, summariseLogs } = await import('./staff');

beforeEach(() => {
  results = [];
});

describe('classifyLog', () => {
  test('set actions', () => {
    expect(classifyLog('ranked the beatmap set 12345')).toBe('ranked');
    expect(classifyLog('loved the beatmap set 1')).toBe('loved');
    expect(classifyLog('unranked the beatmap set 1')).toBe('unranked');
  });

  test('difficulty actions are not sets', () => {
    expect(classifyLog('ranked the beatmap Foo [Hard] (5)')).toBeNull();
    expect(classifyLog('unranked the beatmap Foo [Hard] (5)')).toBeNull();
  });

  test('restrictions and bans', () => {
    expect(classifyLog('has restricted the account x (1)')).toBe('restricted');
    expect(classifyLog('has unrestricted the account x (1)')).toBeNull();
    expect(classifyLog('has banned the account x (1)')).toBe('banned');
    expect(classifyLog('has unbanned the account x (1)')).toBeNull();
  });

  test('moderation actions', () => {
    expect(classifyLog('has rolled back the account x (1) by 3 days')).toBe('rolledBack');
    expect(classifyLog('has removed all comments made by x (1)')).toBe('commentsWiped');
    expect(classifyLog("has removed all comments made on x's profile (1)")).toBe('commentsWiped');
    expect(classifyLog("renamed a (1) to 'b'")).toBe('renamed');
    expect(classifyLog('has edited the user x (1)')).toBe('edited');
  });

  test('anything else is ignored', () => {
    expect(classifyLog('updated the shop settings')).toBeNull();
  });
});

describe('summariseLogs', () => {
  const at = (iso: string) => Date.parse(iso) / 1000;

  test('no logs gives no roles', () => {
    expect(summariseLogs([], [])).toEqual({ nominator: null, moderator: null });
  });

  test('ranked and loved come from the credits, unranked from the logs', () => {
    const { nominator, moderator } = summariseLogs(
      [
        { text: 'ranked the beatmap set 99', datetime: at('2026-03-01T10:00:00Z') },
        { text: 'ranked the beatmap set 99', datetime: at('2026-03-02T10:00:00Z') },
        { text: 'unranked the beatmap set 20', datetime: at('2026-04-01T00:00:00Z') },
        { text: 'unranked the beatmap set 20', datetime: at('2026-04-02T00:00:00Z') }
      ],
      [
        { setId: 10, status: 2, at: at('2026-03-01T10:00:00Z') },
        { setId: 11, status: 2, at: at('2026-03-05T23:30:00Z') },
        { setId: 12, status: 5, at: at('2026-03-05T01:00:00Z') }
      ]
    );
    expect(moderator).toBeNull();
    expect(nominator).toMatchObject({
      ranked: 2,
      loved: 1,
      unranked: 1,
      busiestDay: { date: '2026-03-05', sets: 2 },
      sets: [20, 11, 12, 10],
      topMap: null
    });
  });

  test('caps the set list at 48', () => {
    const credits = Array.from({ length: 60 }, (_, i) => ({
      setId: i + 1,
      status: 2,
      at: 1_800_000_000 + i
    }));
    const { nominator } = summariseLogs([], credits);
    expect(nominator?.ranked).toBe(60);
    expect(nominator?.sets).toHaveLength(48);
    expect(nominator?.sets[0]).toBe(60);
  });

  test('tallies moderator actions and busiest month', () => {
    const { nominator, moderator } = summariseLogs(
      [
        { text: 'has restricted the account x (1)', datetime: at('2026-06-01T00:00:00Z') },
        { text: 'has banned the account y (2)', datetime: at('2026-06-30T23:59:59Z') },
        {
          text: 'has rolled back the account x (1) by 3 days',
          datetime: at('2026-02-01T00:00:00Z')
        },
        { text: 'has removed all comments made by x (1)', datetime: at('2026-02-03T00:00:00Z') },
        { text: "renamed a (1) to 'b'", datetime: at('2026-09-03T00:00:00Z') },
        { text: 'has edited the user x (1)', datetime: at('2026-09-04T00:00:00Z') },
        { text: 'has edited the user z (3)', datetime: at('2026-09-05T00:00:00Z') }
      ],
      []
    );
    expect(nominator).toBeNull();
    expect(moderator).toEqual({
      restrictions: 2,
      rollbacks: 1,
      commentsWiped: 1,
      renames: 1,
      edits: 2,
      busiestMonth: 8
    });
  });
});

describe('staff', () => {
  test('null when the year has no staff actions', async () => {
    results = [[{ text: 'updated the shop settings', datetime: 1_800_000_000 }], []];
    expect(await staff(1, 2026)).toBeNull();
  });

  test('adds the most played map the player ranked', async () => {
    results = [
      [],
      [{ setId: 77, status: 2, at: Date.parse('2026-05-05T00:00:00Z') / 1000 }],
      [
        {
          beatmap_id: 700,
          beatmapset_id: 77,
          song_name: 'Artist - Song [Insane]',
          diff_name: 'Insane',
          playcount: 321
        }
      ]
    ];
    const result = await staff(1, 2026);
    expect(result?.moderator).toBeNull();
    expect(result?.nominator?.topMap).toEqual({
      map: { beatmapId: 700, setId: 77, artist: 'Artist', title: 'Song', version: 'Insane' },
      plays: 321
    });
  });

  test('a moderator with no ranking keeps topMap out of it', async () => {
    results = [[{ text: 'has banned the account x (1)', datetime: 1_800_000_000 }], []];
    const result = await staff(1, 2026);
    expect(result?.nominator).toBeNull();
    expect(result?.moderator?.restrictions).toBe(1);
  });
});
