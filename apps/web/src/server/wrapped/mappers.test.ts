import { describe, expect, mock, test } from 'bun:test';
import type { MapRecord } from './load';
import type { Play } from './plays';

mock.module('$server/db', () => ({
  db: {
    users: {
      findMany: async ({ where }: { where: { id: { in: number[] } } }) =>
        where.id.in.map((id) => ({ id, username: `mapper${id}` }))
    }
  }
}));

const { favouriteMappers, groupMappers } = await import('./mappers');

describe('groupMappers', () => {
  test('merges sets by creator', () => {
    const [mapper] = groupMappers([
      { setId: 1, plays: 4, bestPp: 120, creator: 'Sotarks' },
      { setId: 2, plays: 9, bestPp: 90, creator: 'Sotarks' },
      { setId: 3, plays: 2, bestPp: 300, creator: 'Sotarks' }
    ]);
    expect(mapper).toEqual({ name: 'Sotarks', plays: 15, bestPp: 300, maps: 3, cover: 2 });
  });

  test('sorts by plays and keeps five', () => {
    const sets = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((creator, i) => ({
      setId: i + 1,
      plays: i + 1,
      bestPp: 10,
      creator
    }));
    const mappers = groupMappers(sets);
    expect(mappers.map((m) => m.name)).toEqual(['g', 'f', 'e', 'd', 'c']);
  });

  test('drops sets with no creator', () => {
    const mappers = groupMappers([
      { setId: 1, plays: 50, bestPp: 10, creator: '' },
      { setId: 2, plays: 1, bestPp: 10, creator: 'xi' }
    ]);
    expect(mappers.map((m) => m.name)).toEqual(['xi']);
  });
});

describe('favouriteMappers', () => {
  const uploaded = 1_000_000_001;
  const map = { beatmapId: 1, setId: uploaded, mapperId: 7 } as MapRecord;
  const play = (pp: number, passed: boolean): Play => ({
    ref: `0:${pp}`,
    md5: 'a',
    mode: 0,
    rx: 0,
    mods: [],
    accuracy: 95,
    pp,
    passed,
    time: 0,
    seconds: 60
  });

  test('counts every play but takes best pp from passes', async () => {
    const mappers = await favouriteMappers([play(120, true), play(400, false)], { a: map });
    expect(mappers).toEqual([{ name: 'mapper7', plays: 2, bestPp: 120, maps: 1, cover: uploaded }]);
  });
});
