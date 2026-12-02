import { describe, expect, test } from 'bun:test';
import type { MapRecord } from './load';
import { groupMappers, playsPerSet } from './mappers';
import type { Play } from './plays';

describe('groupMappers', () => {
  test('merges sets by creator', () => {
    const [mapper] = groupMappers([
      { setId: 1, plays: 4, bestPp: 120, creator: 'Sotarks', avatar: null },
      { setId: 2, plays: 9, bestPp: 90, creator: 'Sotarks', avatar: { osu: true, id: 4452992 } },
      { setId: 3, plays: 2, bestPp: 300, creator: 'Sotarks', avatar: null }
    ]);
    expect(mapper).toEqual({
      name: 'Sotarks',
      plays: 15,
      bestPp: 300,
      maps: 3,
      cover: 2,
      avatar: { osu: true, id: 4452992 }
    });
  });

  test('sorts by plays and keeps five', () => {
    const sets = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((creator, i) => ({
      setId: i + 1,
      plays: i + 1,
      bestPp: 10,
      creator,
      avatar: null
    }));
    const mappers = groupMappers(sets);
    expect(mappers.map((m) => m.name)).toEqual(['g', 'f', 'e', 'd', 'c']);
  });

  test('drops sets with no creator', () => {
    const mappers = groupMappers([
      { setId: 1, plays: 50, bestPp: 10, creator: '', avatar: null },
      { setId: 2, plays: 1, bestPp: 10, creator: 'xi', avatar: null }
    ]);
    expect(mappers.map((m) => m.name)).toEqual(['xi']);
  });
});

describe('playsPerSet', () => {
  const map = { beatmapId: 1, setId: 5, mapperId: 7 } as MapRecord;
  const play = (pp: number, passed: boolean, md5 = 'a'): Play => ({
    ref: `0:${pp}`,
    md5,
    mode: 0,
    rx: 0,
    mods: [],
    accuracy: 95,
    pp,
    passed,
    time: 0,
    seconds: 60,
    ranked: true
  });

  test('counts every play but takes best pp from passes', () => {
    const sets = playsPerSet([play(120, true), play(400, false), play(900, true, 'gone')], {
      a: map
    });
    expect(sets).toEqual([{ setId: 5, plays: 2, bestPp: 120, mapperId: 7 }]);
  });
});
