import { describe, expect, test } from 'bun:test';
import { groupMappers } from './mappers';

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
