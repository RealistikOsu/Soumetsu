import { Prisma } from '$server/generated/client';
import { db } from '$server/db';
import { modAcronyms } from '$lib/mods';
import { stableRate } from '$server/mods';
import type { WrappedMap } from '$lib/wrapped/types';
import { yearRange } from '$lib/wrapped/year';
import { DEFAULT_RATE, splitSong, type Play } from './plays';

export type MapRecord = WrappedMap & {
  mapperId: number;
  hitLength: number;
  ar: number;
  od: number;
  cs: number;
  stars: number;
  passcount: number;
  ranked: number;
};

export const STABLE_TABLES = ['scores', 'scores_relax', 'scores_ap'];
const CHUNK = 1000;

interface StableRow {
  id: bigint | number;
  beatmap_md5: string;
  play_mode: number;
  mods: number;
  accuracy: number;
  pp: number;
  completed: number;
  time: number;
  playtime: number;
  mods_json: string | null;
}

interface LazerRow {
  id: bigint | number;
  beatmap_md5: string;
  ruleset_id: number;
  variant: number;
  mods: string | { acronym: string; settings?: Record<string, unknown> }[] | null;
  accuracy: number;
  pp: number;
  passed: number | boolean;
  time: bigint | number | string;
}

// Plays are built before their maps are known, so seconds and ranked wait for them.
type Loaded = Omit<Play, 'ranked'> & { playtime: number };

// Stable stores the client's elapsed time in milliseconds, pauses included, so a play left paused can claim hours.
// It's capped at the map's length; lazer stores none, so its plays use the length outright.
export function secondsOf(
  playtime: number,
  hitLength: number,
  play: Pick<Play, 'mods' | 'settings'>
) {
  const length = hitLength / rateOf(play);
  if (playtime <= 0) return length;
  return length > 0 ? Math.min(playtime / 1000, length) : playtime / 1000;
}

export async function loadMaps(md5s: string[]) {
  const unique = [...new Set(md5s)];
  const maps: Record<string, MapRecord> = {};
  for (let at = 0; at < unique.length; at += CHUNK) {
    const rows = await db.beatmaps.findMany({
      where: { beatmap_md5: { in: unique.slice(at, at + CHUNK) } },
      select: {
        beatmap_md5: true,
        beatmap_id: true,
        beatmapset_id: true,
        song_name: true,
        diff_name: true,
        mode: true,
        hit_length: true,
        ar: true,
        od: true,
        cs: true,
        difficulty_std: true,
        difficulty_taiko: true,
        difficulty_ctb: true,
        difficulty_mania: true,
        passcount: true,
        mapper_id: true,
        ranked: true
      }
    });
    for (const row of rows) {
      const stars = [
        row.difficulty_std,
        row.difficulty_taiko,
        row.difficulty_ctb,
        row.difficulty_mania
      ][row.mode];
      maps[row.beatmap_md5] = {
        beatmapId: row.beatmap_id,
        setId: row.beatmapset_id,
        ...splitSong(row.song_name, row.diff_name),
        mapperId: row.mapper_id,
        hitLength: row.hit_length,
        ar: row.ar,
        od: row.od,
        cs: row.cs,
        stars: stars ?? 0,
        passcount: row.passcount,
        ranked: row.ranked
      };
    }
  }
  return maps;
}

// Stable's best plays count ranked maps only; lazer's count approved ones too.
export const givesPp = (rx: number, status: number) => status === 2 || (rx >= 3 && status === 3);

export function rateOf(play: Pick<Play, 'mods' | 'settings'>) {
  const rated = play.mods.find((acronym) => acronym in DEFAULT_RATE);
  if (!rated) return 1;
  const custom = play.settings?.[rated]?.speed_change;
  return typeof custom === 'number' && custom > 0 ? custom : DEFAULT_RATE[rated];
}

// Stable keeps a custom speed (HT at 0.85x) in the mod list rather than in the mod bits.
export function stableMods(bits: number, playbackRate: number) {
  const mods = modAcronyms(bits);
  const rated = mods.find((acronym) => acronym in DEFAULT_RATE);
  if (!rated || !playbackRate || Math.abs(playbackRate - DEFAULT_RATE[rated]) < 0.001)
    return { mods };
  return { mods, settings: { [rated]: { speed_change: playbackRate } } };
}

function lazerMods(raw: LazerRow['mods']) {
  const list = typeof raw === 'string' ? JSON.parse(raw) : (raw ?? []);
  const mods: string[] = [];
  const settings: Record<string, Record<string, unknown>> = {};
  for (const mod of list as { acronym: string; settings?: Record<string, unknown> }[]) {
    mods.push(mod.acronym);
    if (mod.settings) settings[mod.acronym] = mod.settings;
  }
  return { mods, settings };
}

async function stablePlays(userId: number, start: number, end: number) {
  const perTable = await Promise.all(
    STABLE_TABLES.map(async (table, rx) => {
      const rows = await db.$queryRaw<StableRow[]>(Prisma.sql`
        SELECT id, beatmap_md5, play_mode, mods, accuracy, pp, completed, time, playtime,
          CAST(mods_json AS CHAR) AS mods_json
        FROM ${Prisma.raw(table)}
        WHERE userid = ${userId} AND time >= ${start} AND time < ${end}
      `);
      return rows.map((row): Loaded => ({
        ref: `${rx}:${row.id}`,
        md5: row.beatmap_md5,
        mode: Number(row.play_mode),
        rx,
        ...stableMods(Number(row.mods), stableRate(Number(row.mods), row.mods_json)),
        accuracy: Number(row.accuracy),
        pp: Number(row.pp),
        passed: Number(row.completed) >= 2,
        time: Number(row.time),
        seconds: 0,
        playtime: Number(row.playtime)
      }));
    })
  );
  return perTable.flat();
}

async function lazerPlays(userId: number, start: number, end: number) {
  const rows = await db.$queryRaw<LazerRow[]>(Prisma.sql`
    SELECT id, beatmap_md5, ruleset_id, variant, mods, accuracy, pp, passed,
      UNIX_TIMESTAMP(ended_at) AS time
    FROM lazer_scores
    WHERE user_id = ${userId} AND ended_at >= FROM_UNIXTIME(${start})
      AND ended_at < FROM_UNIXTIME(${end})
  `);
  return rows.map((row): Loaded => {
    const { mods, settings } = lazerMods(row.mods);
    const rx = 3 + Number(row.variant);
    return {
      ref: `${rx}:${row.id}`,
      md5: row.beatmap_md5,
      mode: Number(row.ruleset_id),
      rx,
      mods,
      settings,
      accuracy: Number(row.accuracy) * 100,
      pp: Number(row.pp),
      passed: Boolean(Number(row.passed)),
      time: Math.floor(Number(row.time)),
      seconds: 0,
      playtime: 0
    };
  });
}

export async function loadPlays(
  userId: number,
  year: number
): Promise<{ plays: Play[]; maps: Record<string, MapRecord> }> {
  const { start, end } = yearRange(year);
  const [stable, lazer] = await Promise.all([
    stablePlays(userId, start, end),
    lazerPlays(userId, start, end)
  ]);
  const loaded = [...stable, ...lazer];
  const maps = await loadMaps(loaded.map((play) => play.md5));

  const plays = loaded.map(({ playtime, ...play }): Play => {
    const map = maps[play.md5];
    return {
      ...play,
      seconds: secondsOf(playtime, map?.hitLength ?? 0, play),
      ranked: map ? givesPp(play.rx, map.ranked) : false
    };
  });
  return { plays, maps };
}

export async function firstPlacesSet(userId: number, year: number) {
  const { start, end } = yearRange(year);
  const [row] = await db.$queryRaw<{ total: bigint | number }[]>(Prisma.sql`
    SELECT COUNT(*) AS total FROM first_places
    WHERE user_id = ${userId} AND timestamp >= ${start} AND timestamp < ${end}
  `);
  return Number(row?.total ?? 0);
}
