import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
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
let picks: (string | null)[] = [];
let gate: Promise<void> | null = null;
let topPercent: number | null = 12;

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
  seconds: 100,
  ranked: true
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
        row = { ...row!, ...args.update };
        return row;
      },
      update: async ({ data }: { data: Partial<Row> }) => {
        updates.push(data);
        return { ...row!, ...data };
      }
    }
  }
}));

const map = { beatmapId: 1, setId: 2, artist: 'A', title: 'T', version: 'V' };
const realLoad = await import('./load');
mock.module('./load', () => ({
  ...realLoad,
  loadPlays: async () => {
    builds++;
    if (gate) await gate;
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
mock.module('./mappers', () => ({
  ...realMappers,
  favouriteMappers: async (boards: unknown[]) => boards.map(() => [])
}));
const realDedication = await import('./dedication');
mock.module('./dedication', () => ({ ...realDedication, dedication: async () => topPercent }));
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

const { buildSummary, canView, hasWrapped, setPick, wrappedFor, wrappedPlays } =
  await import('./summary');

// Module mocks last for the whole run, so the real modules go back for the files that test them.
afterAll(() => {
  mock.module('./load', () => ({ ...realLoad }));
  mock.module('./interesting', () => ({ ...realInteresting }));
  mock.module('./mappers', () => ({ ...realMappers }));
  mock.module('./dedication', () => ({ ...realDedication }));
  mock.module('./extras', () => ({ ...realExtras }));
  mock.module('./staff', () => ({ ...realStaff }));
});

const now = new Date('2026-12-10T00:00:00Z');
const stored = (generatedAt: Date, extra: Partial<Row> = {}): Row => ({
  user_id: 1,
  year: 2026,
  share_key: 'key',
  data: { year: 2026, boards: [], interesting: null },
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
  picks = [];
  plays = [play('0:1', 100)];
  gate = null;
  topPercent = 12;
});

// Holds every loadPlays until the returned release is called.
function hold() {
  let release = () => {};
  gate = new Promise((resolve) => {
    release = () => {
      gate = null;
      resolve();
    };
  });
  return release;
}

describe('canView', () => {
  test('owner always sees theirs', () => {
    expect(canView({ viewerId: 5, ownerId: 5, ownerPublic: false })).toBe(true);
  });

  test('anyone sees a public player, nobody else a restricted one', () => {
    expect(canView({ viewerId: 9, ownerId: 5, ownerPublic: true })).toBe(true);
    expect(canView({ viewerId: null, ownerId: 5, ownerPublic: true })).toBe(true);
    expect(canView({ viewerId: 9, ownerId: 5, ownerPublic: false })).toBe(false);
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

  test('stores only the shown map fields', async () => {
    const summary = await buildSummary(1, 2026, null);
    expect(summary.boards[0].topPlays[0].map).toEqual(map);
    expect(summary.boards[0].mostPlayed[0].map).toEqual(map);
    expect(summary.boards[0].mappers).toEqual([]);
  });
});

describe('wrappedFor', () => {
  test('rejects years outside the window', async () => {
    for (const year of [2027, 2025]) {
      const error = await rejection(wrappedFor(1, year, 1, now));
      expect(error).toBeInstanceOf(Failure);
      expect((error as Failure).status).toBe(404);
      expect((error as Failure).code).toBe('wrapped.not_found');
    }
    expect(builds).toBe(0);
  });

  test('unknown owner 404s', async () => {
    owner = null;
    const error = (await rejection(wrappedFor(1, 2026, 1, now))) as Failure;
    expect(error.code).toBe('wrapped.not_found');
    expect(builds).toBe(0);
  });

  test('stranger never triggers a build', async () => {
    const error = (await rejection(wrappedFor(1, 2026, 2, now))) as Failure;
    expect(error.status).toBe(404);
    expect(builds).toBe(0);
    expect(creates).toEqual([]);
  });

  test('owner builds the first snapshot', async () => {
    const result = await wrappedFor(1, 2026, 1, now);
    expect(builds).toBe(1);
    expect(creates).toHaveLength(1);
    expect(creates[0].share_key).toMatch(/^[0-9a-f]{32}$/);
    expect(creates[0].generated_at).toEqual(now);
    expect(result.owner).toBe(true);
    expect(result.user).toEqual({ id: 1, username: 'aochi' });
    expect(result.summary.plays).toBe(1);
  });

  test('a lost race reads the winning row', async () => {
    createFails = true;
    const result = await wrappedFor(1, 2026, 1, now);
    expect(result.summary).toBeDefined();
    expect(creates).toEqual([]);
  });

  test('reuses a fresh row, rebuilds a stale one', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    const fresh = await wrappedFor(1, 2026, 1, now);
    expect(builds).toBe(0);
    expect(upserts).toEqual([]);
    expect(fresh.summary).toEqual(row.data as never);

    row = stored(new Date('2026-12-08T00:00:00Z'), { pick: '0:1' });
    const rebuilt = await wrappedFor(1, 2026, 1, now);
    expect(builds).toBe(1);
    expect(upserts).toHaveLength(1);
    expect(upserts[0].create.share_key).toBe('key');
    expect(upserts[0].update.share_key).toBeUndefined();
    expect(upserts[0].update.generated_at).toEqual(now);
    expect(picks).toEqual(['0:1']);
    expect(rebuilt.summary.plays).toBe(1);
  });

  test('visitors get the summary, not as its owner', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    const result = await wrappedFor(1, 2026, 2, now);
    expect(result.owner).toBe(false);
    expect(result.summary).toEqual(row.data as never);
  });

  test('a summary from before top plays were per board is rebuilt for anyone', async () => {
    row = stored(new Date('2026-12-09T23:00:00Z'), {
      data: { year: 2026, boards: [{ mode: 0, rx: 0, plays: 1 }], interesting: null }
    });
    await wrappedFor(1, 2026, null, now);
    expect(builds).toBe(1);
  });

  test('a visitor gets a stale row as stored, without a rebuild', async () => {
    row = stored(new Date('2026-12-08T00:00:00Z'));
    const result = await wrappedFor(1, 2026, 2, now);
    expect(builds).toBe(0);
    expect(upserts).toEqual([]);
    expect(result.summary).toEqual(row.data as never);
  });

  test('concurrent first visits share one build', async () => {
    const [a, b] = await Promise.all([wrappedFor(1, 2026, 1, now), wrappedFor(1, 2026, 1, now)]);
    expect(builds).toBe(1);
    expect(creates).toHaveLength(1);
    expect(a.summary).toEqual(b.summary);
  });

  test('concurrent stale visits share one rebuild', async () => {
    row = stored(new Date('2026-12-08T00:00:00Z'));
    await Promise.all([wrappedFor(1, 2026, 1, now), wrappedFor(1, 2026, 1, now)]);
    expect(builds).toBe(1);
    expect(upserts).toHaveLength(1);
  });

  test('a missing dedication is rebuilt for the owner, even after the year', async () => {
    const later = new Date('2027-01-05T00:00:00Z');
    const failed = { year: 2026, plays: 5, boards: [], dedication: null, interesting: null };
    row = stored(new Date('2027-01-02T00:00:00Z'), { data: failed });
    await wrappedFor(1, 2026, 2, later);
    expect(builds).toBe(0);

    const result = await wrappedFor(1, 2026, 1, later);
    expect(builds).toBe(1);
    expect(upserts).toHaveLength(1);
    expect(result.summary.dedication).toBe(12);
  });

  test('no plays means no dedication and no rebuild', async () => {
    const later = new Date('2027-01-05T00:00:00Z');
    const empty = { year: 2026, plays: 0, boards: [], dedication: null, interesting: null };
    row = stored(new Date('2027-01-02T00:00:00Z'), { data: empty });
    await wrappedFor(1, 2026, 1, later);
    expect(builds).toBe(0);
  });

  test('a restricted owner is hidden from others', async () => {
    owner = { id: 1, username: 'aochi', privileges: 0n };
    row = stored(new Date('2026-12-09T12:00:00Z'));
    const error = (await rejection(wrappedFor(1, 2026, null, now))) as Failure;
    expect(error.code).toBe('wrapped.not_found');
    expect((await wrappedFor(1, 2026, 1, now)).owner).toBe(true);
  });
});

describe('hasWrapped', () => {
  test('only once the owner has opened theirs, and never for a restricted one', async () => {
    expect(await hasWrapped(1, 2026, 2, now)).toBe(false);
    row = stored(new Date('2026-12-09T12:00:00Z'));
    expect(await hasWrapped(1, 2026, 2, now)).toBe(true);
    expect(builds).toBe(0);
    owner = { id: 1, username: 'aochi', privileges: 0n };
    expect(await hasWrapped(1, 2026, 2, now)).toBe(false);
    expect(await hasWrapped(1, 2026, 1, now)).toBe(true);
  });
});

describe('setPick', () => {
  test('rejects refs that are not a passed play of theirs with a known map', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'));
    plays = [play('0:1', 100), play('0:2', 200, false), play('0:3', 300, true, 'unknown')];
    for (const ref of ['nope', '0:9', '0:2', '0:3']) {
      const error = (await rejection(setPick(1, 2026, ref, now))) as Failure;
      expect(error.status).toBe(400);
      expect(error.code).toBe('wrapped.invalid_pick');
    }
    expect(updates).toEqual([]);
    expect(picks).toEqual([]);
  });

  test('stores the pick and rebuilds only the interesting play', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'), {
      data: { year: 2026, plays: 77, boards: [], interesting: null }
    });
    const interesting = await setPick(1, 2026, '0:1', now);
    expect(interesting).toEqual({ ref: '0:1', picked: true } as never);
    expect(updates).toHaveLength(1);
    expect(updates[0].pick).toBe('0:1');
    expect(updates[0].data).toEqual({
      year: 2026,
      plays: 77,
      boards: [],
      interesting: { ref: '0:1', picked: true }
    });
  });

  test('null clears the pick', async () => {
    row = stored(new Date('2026-12-09T12:00:00Z'), { pick: '0:1' });
    expect(await setPick(1, 2026, null, now)).toBeNull();
    expect(updates[0].pick).toBeNull();
  });

  test('waits for a rebuild in flight instead of saving over it', async () => {
    row = stored(new Date('2026-12-08T00:00:00Z'), {
      data: { year: 2026, plays: 77, boards: [], interesting: null }
    });
    const release = hold();
    const viewing = wrappedFor(1, 2026, 1, now);
    await Bun.sleep(1);
    const picking = setPick(1, 2026, '0:1', now);
    release();
    await Promise.all([viewing, picking]);
    expect(upserts).toHaveLength(1);
    expect(updates).toHaveLength(1);
    expect((updates[0].data as { plays: number }).plays).toBe(1);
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
    const best = await wrappedPlays(1, 2026, '', now);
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

  test('the pick list searches song names', async () => {
    plays = [play('0:1', 100), play('0:2', 300)];
    expect(await wrappedPlays(1, 2026, '  t   v ', now)).toHaveLength(2);
    expect(await wrappedPlays(1, 2026, 'heat abnormal', now)).toEqual([]);
  });

  test('rejects years outside the window', async () => {
    const error = (await rejection(wrappedPlays(1, 2027, '', now))) as Failure;
    expect(error.status).toBe(404);
  });
});
