import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { Prisma } from '$server/generated/client';
import { Failure } from '$server/respond';
import type { Play } from './plays';

type Row = {
  user_id: number;
  year: number;
  share_key: string;
  data: unknown;
  pick: string | null;
  generated_at: Date;
};

const PUBLIC = 1;

let owner: { id: number; username: string; privileges: bigint } | null = null;
let row: Row | null = null;
let builds = 0;
let creates: Row[] = [];
let upserts: { create: Row; update: Partial<Row> }[] = [];
let updates: Partial<Row>[] = [];
let createFails = false;
let passFound = true;
let rawQueries: { sql: string; values: unknown[] }[] = [];
let picks: (string | null)[] = [];

const play = (ref: string, pp: number, passed = true, md5 = 'a'): Play => ({
  ref,
  md5,
  mode: 0,
  rx: 0,
  mods: [],
  accuracy: 99,
  pp,
  passed,
  time: 1_780_000_000,
  seconds: 100
});
let plays: Play[] = [];

mock.module('$server/admin/console', () => ({ record: async () => {} }));
mock.module('$server/db', () => ({
  db: {
    users: { findUnique: async () => owner },
    wrapped_summaries: {
      findUnique: async () => row,
      create: async ({ data }: { data: Row }) => {
        if (createFails) {
          row = { ...data, share_key: 'winner' };
          throw new Prisma.PrismaClientKnownRequestError('duplicate', {
            code: 'P2002',
            clientVersion: 'test'
          });
        }
        creates.push(data);
        return data;
      },
      upsert: async (args: { create: Row; update: Partial<Row> }) => {
        upserts.push(args);
        return { ...row!, ...args.update };
      },
      update: async ({ data }: { data: Partial<Row> }) => {
        updates.push(data);
        return { ...row!, ...data };
      }
    },
    $queryRaw: async (query: { sql: string; values: unknown[] }) => {
      rawQueries.push(query);
      return passFound ? [{ id: 1n }] : [];
    }
  }
}));

const map = { beatmapId: 1, setId: 2, artist: 'A', title: 'T', version: 'V' };
const realLoad = await import('./load');
mock.module('./load', () => ({
  ...realLoad,
  loadPlays: async () => {
    builds++;
    return {
      plays,
      maps: {
        a: { ...map, mapperId: 3, hitLength: 60, ar: 9, od: 8, cs: 4, stars: 5, passcount: 9 }
      }
    };
  },
  firstPlacesSet: async () => 4
}));
const realInteresting = await import('./interesting');
mock.module('./interesting', () => ({
  ...realInteresting,
  pickInteresting: async (_: number, __: Play[], ___: unknown, pick: string | null) => {
    picks.push(pick);
    return pick ? { ref: pick, picked: true } : null;
  }
}));
const realMappers = await import('./mappers');
mock.module('./mappers', () => ({ ...realMappers, favouriteMappers: async () => [] }));
const realDedication = await import('./dedication');
mock.module('./dedication', () => ({ ...realDedication, dedication: async () => 12 }));
const realExtras = await import('./extras');
mock.module('./extras', () => ({
  ...realExtras,
  casino: async () => null,
  commissions: async () => null,
  shop: async () => null,
  daily: async () => null,
  social: async () => null
}));
const realStaff = await import('./staff');
mock.module('./staff', () => ({ ...realStaff, staff: async () => null }));

const { buildSummary, canView, setPick, wrappedFor, wrappedPlays } = await import('./summary');

const now = new Date('2026-12-10T00:00:00Z');
const stored = (generatedAt: Date, extra: Partial<Row> = {}): Row => ({
  user_id: 1,
  year: 2026,
  share_key: 'key',
  data: { year: 2026, interesting: null },
  pick: null,
  generated_at: generatedAt,
  ...extra
});

async function rejection(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

beforeEach(() => {
  owner = { id: 1, username: 'aochi', privileges: BigInt(PUBLIC) };
  row = null;
  builds = 0;
  creates = [];
  upserts = [];
  updates = [];
  createFails = false;
  passFound = true;
  rawQueries = [];
  picks = [];
  plays = [play('0:1', 100)];
});

describe('canView', () => {
  const base = { viewerId: 9, ownerId: 5, ownerPublic: true, share: 'k', shareKey: 'k' };

  test('owner always sees theirs', () => {
    expect(
      canView({ viewerId: 5, ownerId: 5, ownerPublic: false, share: null, shareKey: 'k' })
    ).toBe(true);
  });

  test('stranger cases all 404', () => {
    expect(canView({ ...base, share: 'nope' })).toBe(false);
    expect(canView({ ...base, share: null })).toBe(false);
    expect(canView({ ...base, ownerPublic: false })).toBe(false);
    expect(canView({ ...base, share: null, shareKey: null })).toBe(false);
    expect(canView({ ...base, viewerId: null, share: null, shareKey: null })).toBe(false);
    expect(canView(base)).toBe(true);
    expect(canView({ ...base, viewerId: null })).toBe(true);
  });
});

describe('buildSummary', () => {
  test('fills every section and passes the pick through', async () => {
    const summary = await buildSummary(1, 2026, '0:1');
    expect(summary.year).toBe(2026);
    expect(summary.plays).toBe(1);
    expect(summary.firstPlaces).toBe(4);
    expect(summary.dedication).toBe(12);
    expect(summary.interesting?.ref).toBe('0:1');
    expect(summary.staff).toBeNull();
    expect(picks).toEqual(['0:1']);
  });
});

describe('wrappedFor', () => {
  test('rejects years outside the window', async () => {
    for (const year of [2027, 2025]) {
      const error = await rejection(wrappedFor(1, year, 1, null, now));
      expect(error).toBeInstanceOf(Failure);
      expect((error as Failure).status).toBe(404);
      expect((error as Failure).code).toBe('wrapped.not_found');
    }
    expect(builds).toBe(0);
  });

  test('unknown owner 404s', async () => {
    owner = null;
    const error = (await rejection(wrappedFor(1, 2026, 1, null, now))) as Failure;
    expect(error.code).toBe('wrapped.not_found');
    expect(builds).toBe(0);
  });

  test('stranger never triggers a build', async () => {
    const error = (await rejection(wrappedFor(1, 2026, 2, 'key', now))) as Failure;
    expect(error.status).toBe(404);
    expect(builds).toBe(0);
    expect(creates).toEqual([]);
  });

  test('owner builds the first snapshot and gets the share key', async () => {
    const result = await wrappedFor(1, 2026, 1, null, now);
    expect(builds).toBe(1);
    expect(creates).toHaveLength(1);
    expect(creates[0].share_key).toMatch(/^[0-9a-f]{32}$/);
    expect(creates[0].generated_at).toEqual(now);
    expect(result.share).toBe(creates[0].share_key);
    expect(result.user).toEqual({ id: 1, username: 'aochi' });
    expect(result.summary.plays).toBe(1);
  });

  test('a lost race reads the winning row', async () => {
    createFails = true;
    const result = await wrappedFor(1, 2026, 1, null, now);
    expect(result.share).toBe('winner');
  });

  test('reuses a fresh row, rebuilds a stale one', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    const fresh = await wrappedFor(1, 2026, 1, null, now);
    expect(builds).toBe(0);
    expect(upserts).toEqual([]);
    expect(fresh.summary).toEqual(row.data as never);

    row = stored(new Date('2026-12-08T00:00:00Z'), { pick: '0:1' });
    const rebuilt = await wrappedFor(1, 2026, 1, null, now);
    expect(builds).toBe(1);
    expect(upserts).toHaveLength(1);
    expect(upserts[0].create.share_key).toBe('key');
    expect(upserts[0].update.share_key).toBeUndefined();
    expect(upserts[0].update.generated_at).toEqual(now);
    expect(picks).toEqual(['0:1']);
    expect(rebuilt.share).toBe('key');
    expect(rebuilt.summary.plays).toBe(1);
  });

  test('strangers get the summary with the right key but never the key itself', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    const result = await wrappedFor(1, 2026, 2, 'key', now);
    expect(result.share).toBeNull();
    expect(result.summary).toEqual(row.data as never);
  });

  test('a restricted owner is hidden even with the key', async () => {
    owner = { id: 1, username: 'aochi', privileges: 0n };
    row = stored(new Date('2026-12-09T12:00:00Z'));
    const error = (await rejection(wrappedFor(1, 2026, null, 'key', now))) as Failure;
    expect(error.code).toBe('wrapped.not_found');
    expect((await wrappedFor(1, 2026, 1, null, now)).share).toBe('key');
  });
});

describe('setPick', () => {
  test('rejects refs that are malformed or not a pass of theirs', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    for (const ref of ['nope', '6:1', '0:', '0:1x']) {
      const error = (await rejection(setPick(1, 2026, ref, now))) as Failure;
      expect(error.status).toBe(400);
      expect(error.code).toBe('wrapped.invalid_pick');
    }
    expect(rawQueries).toEqual([]);

    passFound = false;
    const error = (await rejection(setPick(1, 2026, '0:1', now))) as Failure;
    expect(error.code).toBe('wrapped.invalid_pick');
    expect(updates).toEqual([]);
  });

  test('checks the right table for the board', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    await setPick(1, 2026, '2:7', now);
    expect(rawQueries[0].sql).toContain('scores_ap');
    expect(rawQueries[0].sql).toContain('completed >= 2');
    await setPick(1, 2026, '4:7', now);
    expect(rawQueries[1].sql).toContain('lazer_scores');
    expect(rawQueries[1].values).toContain(1);
  });

  test('stores the pick and rebuilds only the interesting play', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'), {
      data: { year: 2026, plays: 77, interesting: null }
    });
    const interesting = await setPick(1, 2026, '0:1', now);
    expect(interesting).toEqual({ ref: '0:1', picked: true } as never);
    expect(updates).toHaveLength(1);
    expect(updates[0].pick).toBe('0:1');
    expect(updates[0].data).toEqual({
      year: 2026,
      plays: 77,
      interesting: { ref: '0:1', picked: true }
    });
  });

  test('null clears the pick without a lookup', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'), { pick: '0:1' });
    expect(await setPick(1, 2026, null, now)).toBeNull();
    expect(rawQueries).toEqual([]);
    expect(updates[0].pick).toBeNull();
  });

  test('builds the snapshot first when there is none', async () => {
    await setPick(1, 2026, '0:1', now);
    expect(creates).toHaveLength(1);
    expect(updates[0].pick).toBe('0:1');
  });
});

describe('wrappedPlays', () => {
  test('best passes with known maps, by pp', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    plays = [
      play('0:1', 100),
      play('0:2', 300),
      play('0:3', 500, false),
      play('0:4', 900, true, 'unknown'),
      ...Array.from({ length: 60 }, (_, i) => play(`1:${i}`, i))
    ];
    const best = await wrappedPlays(1, 2026, now);
    expect(best).toHaveLength(50);
    expect(best[0]).toEqual({
      ref: '0:2',
      map,
      mode: 0,
      rx: 0,
      mods: [],
      pp: 300,
      accuracy: 99,
      time: 1_780_000_000
    });
    expect(best[1].ref).toBe('0:1');
  });

  test('rejects years outside the window', async () => {
    const error = (await rejection(wrappedPlays(1, 2027, now))) as Failure;
    expect(error.status).toBe(404);
  });
});
