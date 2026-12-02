import { describe, expect, mock, test } from 'bun:test';
import type { Play } from './plays';

mock.module('$server/db', () => ({
  db: {
    beatmaps: {
      findMany: async ({ where }: { where: { beatmap_md5: { in: string[] } } }) =>
        where.beatmap_md5.in.map((md5) => ({
          beatmap_md5: md5,
          beatmap_id: 1,
          beatmapset_id: 1,
          song_name: 'Artist - Title [Hard]',
          diff_name: 'Hard',
          mode: 0,
          hit_length: 120,
          ar: 9,
          od: 8,
          cs: 4,
          difficulty_std: 5,
          difficulty_taiko: 0,
          difficulty_ctb: 0,
          difficulty_mania: 0,
          passcount: 10,
          mapper_id: 2
        }))
    },
    $queryRaw: async (query: { sql: string }) => {
      if (query.sql.includes('lazer_scores')) {
        return [
          {
            id: 9,
            beatmap_md5: 'b',
            ruleset_id: 0,
            variant: 0,
            mods: '[{"acronym":"DT"}]',
            accuracy: 0.98,
            pp: 100,
            passed: 1,
            time: 1767225600
          }
        ];
      }
      if (query.sql.includes('FROM scores\n')) {
        return [
          {
            id: 1,
            beatmap_md5: 'a',
            play_mode: 0,
            mods: 0,
            accuracy: 98,
            pp: 100,
            completed: 3,
            time: 1767225600,
            playtime: 95_500
          }
        ];
      }
      return [];
    }
  }
}));

const { loadPlays, secondsOf } = await import('./load');

const play = (mods: string[] = []): Play => ({
  ref: '0:1',
  md5: 'a',
  mode: 0,
  rx: 0,
  mods,
  accuracy: 98,
  pp: 100,
  passed: true,
  time: 0,
  seconds: 0
});

describe('secondsOf', () => {
  test('stable playtime is milliseconds', () => {
    expect(secondsOf(95_500, 120, play())).toBe(95.5);
  });

  test('no playtime falls back to the map length at the play rate', () => {
    expect(secondsOf(0, 120, play())).toBe(120);
    expect(secondsOf(0, 120, play(['DT']))).toBe(80);
  });
});

describe('loadPlays', () => {
  test('stable plays count their playtime in seconds, lazer plays the map length', async () => {
    const { plays } = await loadPlays(1, 2026);
    const byRef = Object.fromEntries(plays.map((p) => [p.ref, p.seconds]));
    expect(byRef['0:1']).toBe(95.5);
    expect(byRef['3:9']).toBe(80);
  });
});
