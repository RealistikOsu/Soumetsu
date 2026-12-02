import { Prisma } from '$server/generated/client';
import { db } from '$server/db';
import { difficultyOf } from '$server/pp';
import type { InterestingPlay, Signal } from '$lib/wrapped/types';
import { rateOf, STABLE_TABLES, type MapRecord } from './load';
import { shownMods, type Play } from './plays';

const USUAL_PLAYS = 50;
const USUAL_MINIMUM = 5;
const CANDIDATES = 200;
const COUNTED = 30;
const LONG = 300;
const RARE = 10;
const HARDER = 1;
// Low AR only stands out on maps too hard for it to be a beginner's default.
const LOW_AR = 5;
const LOW_AR_STARS = 5;

const round = (value: number) => Math.round(value * 100) / 100;
// DT pushes AR10 to 11 and OD past 10 on ordinary maps, so only going beyond that counts.
const HIGHEST = { ar: 11, od: Infinity, cs: 10 };
const beyond = (kind: keyof typeof HIGHEST, value: number) =>
  value < 0 ? -value : value - HIGHEST[kind];

// The service doesn't report CS, so it's worked out here the way stable does it.
export function effectiveCs(
  cs: number,
  mods: string[],
  settings?: Record<string, Record<string, unknown>>
) {
  const adjusted = settings?.DA?.circle_size;
  if (mods.includes('DA') && typeof adjusted === 'number') return adjusted;
  if (mods.includes('HR')) return Math.min(cs * 1.3, 10);
  if (mods.includes('EZ')) return cs * 0.5;
  return cs;
}

// The map's ar, od and stars are expected to already have the play's mods applied.
export function signalsFor(
  play: Play,
  map: MapRecord,
  usualStars: number,
  passes: number,
  holdsFirst: boolean
): Signal[] {
  const signals: Signal[] = [];
  const lowAr = map.ar < LOW_AR && map.stars >= LOW_AR_STARS;
  if (beyond('ar', map.ar) > 0 || lowAr) signals.push({ kind: 'ar', value: round(map.ar) });
  if (beyond('od', map.od) > 0) signals.push({ kind: 'od', value: round(map.od) });
  // CS only means circle size in standard and catch.
  if (play.mode === 0 || play.mode === 2) {
    const cs = effectiveCs(map.cs, play.mods, play.settings);
    if (beyond('cs', cs) > 0) signals.push({ kind: 'cs', value: round(cs) });
  }
  const seconds = Math.round(map.hitLength / rateOf(play));
  if (seconds >= LONG) signals.push({ kind: 'length', seconds });
  if (passes <= RARE) signals.push({ kind: 'rare', passes });
  const harder = map.stars - usualStars;
  if (harder >= HARDER) signals.push({ kind: 'harder', stars: round(harder) });
  if (holdsFirst) signals.push({ kind: 'first' });
  return signals;
}

function weight(signal: Signal) {
  switch (signal.kind) {
    case 'ar':
      if (signal.value >= 0 && signal.value < LOW_AR) return (3 * (LOW_AR - signal.value)) / LOW_AR;
      return 3 + beyond('ar', signal.value);
    case 'od':
    case 'cs':
      return 3 + beyond(signal.kind, signal.value);
    case 'length':
      return Math.min(4, Math.max(0, (signal.seconds - LONG) / 60));
    case 'rare':
      return signal.passes <= 3 ? 4 : 2;
    case 'harder':
      return 2 * signal.stars;
    case 'first':
      return 1;
  }
}

export function scoreSignals(signals: Signal[], pp: number) {
  return signals.reduce((sum, signal) => sum + weight(signal), pp / 1000);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function firstPlaces(userId: number, plays: Play[]) {
  const stable = plays.filter((play) => play.rx <= 2);
  if (!stable.length) return new Set<string>();
  const ids = stable.map((play) => BigInt(play.ref.split(':')[1]));
  const rows = await db.$queryRaw<{ score_id: bigint | number; relax: number }[]>(Prisma.sql`
    SELECT score_id, relax FROM first_places
    WHERE user_id = ${userId} AND score_id IN (${Prisma.join(ids)})
  `);
  return new Set(rows.map((row) => `${Number(row.relax)}:${row.score_id}`));
}

async function passCount(play: Play, map: MapRecord) {
  const [row] =
    play.rx <= 2
      ? await db.$queryRaw<{ total: bigint | number }[]>(Prisma.sql`
          SELECT COUNT(*) AS total FROM ${Prisma.raw(STABLE_TABLES[play.rx])}
          WHERE beatmap_md5 = ${play.md5} AND play_mode = ${play.mode} AND completed >= 2
        `)
      : await db.$queryRaw<{ total: bigint | number }[]>(Prisma.sql`
          SELECT COUNT(*) AS total FROM lazer_scores
          WHERE beatmap_id = ${map.beatmapId} AND ruleset_id = ${play.mode}
            AND variant = ${play.rx - 3} AND passed = 1
        `);
  return Number(row?.total ?? 0);
}

export async function pickInteresting(
  userId: number,
  plays: Play[],
  maps: Record<string, MapRecord>,
  pick: string | null
): Promise<InterestingPlay | null> {
  const byPp = plays.filter((play) => play.passed && maps[play.md5]).sort((a, b) => b.pp - a.pp);
  if (!byPp.length) return null;

  const picked = byPp.find((play) => play.ref === pick) ?? null;
  const candidates = byPp.slice(0, CANDIDATES);
  if (picked && !candidates.includes(picked)) candidates.push(picked);

  const combos = await db.beatmaps.findMany({
    where: { beatmap_md5: { in: [...new Set(candidates.map((play) => play.md5))] } },
    select: { beatmap_md5: true, max_combo: true }
  });
  const maxCombo = Object.fromEntries(combos.map((row) => [row.beatmap_md5, row.max_combo]));

  const difficulties = await difficultyOf(
    candidates.map((play) => ({
      beatmapId: maps[play.md5].beatmapId,
      mode: play.mode,
      mods: play.mods,
      settings: play.settings,
      lazer: play.rx >= 3,
      maxCombo: maxCombo[play.md5] ?? 0
    }))
  );
  // Where the service failed, the map's own values stand in, which keeps AR and OD inside the range.
  const modded = candidates.map((play, i) => ({ ...maps[play.md5], ...difficulties[i] }));

  // Relax and autopilot stars run lower, so each board is compared with itself.
  const boardStars: Record<string, number[]> = {};
  candidates.forEach((play, i) => {
    const stars = (boardStars[`${play.mode}:${play.rx}`] ??= []);
    if (stars.length < USUAL_PLAYS) stars.push(modded[i].stars);
  });
  const usualOf = (play: Play) => {
    const stars = boardStars[`${play.mode}:${play.rx}`];
    return stars.length < USUAL_MINIMUM ? Infinity : median(stars);
  };
  const firsts = await firstPlaces(userId, candidates);
  const scored = candidates.map((play, i) => {
    const holdsFirst = firsts.has(play.ref);
    const signals = signalsFor(play, modded[i], usualOf(play), Infinity, holdsFirst);
    return { play, map: modded[i], holdsFirst, signals, score: scoreSignals(signals, play.pp) };
  });

  const counted = [...scored].sort((a, b) => b.score - a.score).slice(0, COUNTED);
  const pickedEntry = scored.find((entry) => entry.play === picked);
  if (pickedEntry && !counted.includes(pickedEntry)) counted.push(pickedEntry);
  await Promise.all(
    counted.map(async (entry) => {
      const passes = await passCount(entry.play, entry.map);
      entry.signals = signalsFor(
        entry.play,
        entry.map,
        usualOf(entry.play),
        passes,
        entry.holdsFirst
      );
      entry.score = scoreSignals(entry.signals, entry.play.pp);
    })
  );

  const best =
    pickedEntry ?? counted.reduce((top, entry) => (entry.score > top.score ? entry : top));
  const { play, signals } = best;
  const { beatmapId, setId, artist, title, version } = maps[play.md5];
  return {
    ref: play.ref,
    map: { beatmapId, setId, artist, title, version },
    mode: play.mode,
    rx: play.rx,
    mods: shownMods(play),
    pp: play.pp,
    accuracy: play.accuracy,
    time: play.time,
    seconds: Math.round(maps[play.md5].hitLength / rateOf(play)),
    signals,
    picked: Boolean(pickedEntry)
  };
}
