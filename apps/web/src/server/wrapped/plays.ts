import { STABLE_MODS } from '$lib/mods';
import type { WrappedMap, WrappedPlay, WrappedSummary } from '$lib/wrapped/types';

export interface Play {
  ref: string;
  md5: string;
  mode: number;
  rx: number;
  mods: string[];
  settings?: Record<string, Record<string, unknown>>;
  accuracy: number;
  pp: number;
  passed: boolean;
  time: number;
  seconds: number;
  // Whether the map gives pp on this board, the way the profile's best plays count it.
  ranked: boolean;
}

type PlaySummary = Pick<
  WrappedSummary,
  | 'plays'
  | 'seconds'
  | 'accuracy'
  | 'peakHour'
  | 'boards'
  | 'modes'
  | 'mods'
  | 'topPlays'
  | 'mostPlayed'
  | 'artists'
>;

export const DEFAULT_RATE: Record<string, number> = { DT: 1.5, NC: 1.5, HT: 0.75, DC: 0.75 };

// The label players know a custom speed by: HT(0.85x).
export function shownMods(play: Pick<Play, 'mods' | 'settings'>) {
  return play.mods.map((acronym) => {
    const rate = play.settings?.[acronym]?.speed_change;
    const custom =
      typeof rate === 'number' &&
      acronym in DEFAULT_RATE &&
      Math.abs(rate - DEFAULT_RATE[acronym]) >= 0.001;
    return custom ? `${acronym}(${rate}x)` : acronym;
  });
}

export function splitSong(songName: string, diffName: string) {
  let name = songName;
  let version = diffName;
  const suffix = ` [${diffName}]`;
  if (diffName && songName.endsWith(suffix)) {
    name = songName.slice(0, -suffix.length);
  } else if (!diffName && songName.endsWith(']')) {
    // Some maps have no diff_name, so the version is only in the song name.
    const open = songName.lastIndexOf(' [');
    if (open !== -1) {
      name = songName.slice(0, open);
      version = songName.slice(open + 2, -1);
    }
  }
  const at = name.indexOf(' - ');
  return {
    artist: at === -1 ? '' : name.slice(0, at),
    title: at === -1 ? name : name.slice(at + 3),
    version
  };
}

function comboOf(mods: string[]) {
  const order = (acronym: string) => {
    const at = STABLE_MODS.indexOf(acronym);
    return at === -1 ? STABLE_MODS.length : at;
  };
  return [...mods].sort((a, b) => order(a) - order(b) || a.localeCompare(b)).join('');
}

function mostCommon<K>(counts: Map<K, number>, limit: number) {
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

export function summarisePlays(plays: Play[], maps: Record<string, WrappedMap>): PlaySummary {
  const passed = plays.filter((p) => p.passed);
  const known = plays.filter((p) => maps[p.md5]);

  const boards = new Map<string, { mode: number; rx: number; plays: number }>();
  const modes: [number, number, number, number] = [0, 0, 0, 0];
  const combos = new Map<string, number>();
  const hours = new Map<number, number>();
  let seconds = 0;
  for (const p of plays) {
    seconds += p.seconds;
    const board = boards.get(`${p.mode}:${p.rx}`) ?? { mode: p.mode, rx: p.rx, plays: 0 };
    board.plays++;
    boards.set(`${p.mode}:${p.rx}`, board);
    if (p.mode >= 0 && p.mode <= 3) modes[p.mode]++;
    const combo = comboOf(p.mods);
    combos.set(combo, (combos.get(combo) ?? 0) + 1);
    const hour = new Date(p.time * 1000).getUTCHours();
    hours.set(hour, (hours.get(hour) ?? 0) + 1);
  }

  const topPlays: WrappedPlay[] = known
    .filter((p) => p.passed && p.ranked)
    .sort((a, b) => b.pp - a.pp)
    .slice(0, 10)
    .map((p) => ({
      ref: p.ref,
      map: maps[p.md5],
      mode: p.mode,
      rx: p.rx,
      mods: shownMods(p),
      pp: p.pp,
      accuracy: p.accuracy,
      time: p.time
    }));

  const perMap = new Map<string, { plays: number; bestAccuracy: number }>();
  for (const p of known) {
    const entry = perMap.get(p.md5) ?? { plays: 0, bestAccuracy: 0 };
    entry.plays++;
    if (p.passed) entry.bestAccuracy = Math.max(entry.bestAccuracy, p.accuracy);
    perMap.set(p.md5, entry);
  }
  const mostPlayed = [...perMap]
    .map(([md5, entry]) => ({ map: maps[md5], ...entry }))
    .sort((a, b) => b.plays - a.plays || b.bestAccuracy - a.bestAccuracy)
    .slice(0, 10);

  const perArtist = new Map<
    string,
    { plays: number; bestPp: number; cover: number; coverPlays: number }
  >();
  for (const [md5, { plays: mapPlays }] of perMap) {
    const map = maps[md5];
    if (!map.artist) continue;
    const entry = perArtist.get(map.artist) ?? { plays: 0, bestPp: 0, cover: 0, coverPlays: 0 };
    entry.plays += mapPlays;
    if (mapPlays > entry.coverPlays) {
      entry.cover = map.setId;
      entry.coverPlays = mapPlays;
    }
    perArtist.set(map.artist, entry);
  }
  for (const p of known) {
    const entry = perArtist.get(maps[p.md5].artist);
    // Failed plays carry pp too, but only a pass earns it.
    if (entry && p.passed) entry.bestPp = Math.max(entry.bestPp, p.pp);
  }
  const artists = [...perArtist]
    .map(([name, { plays: count, bestPp, cover }]) => ({ name, plays: count, bestPp, cover }))
    .sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name))
    .slice(0, 5);

  const peak = [...hours].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];

  return {
    plays: plays.length,
    seconds,
    accuracy: passed.length ? passed.reduce((sum, p) => sum + p.accuracy, 0) / passed.length : 0,
    peakHour: peak ? peak[0] : null,
    boards: [...boards.values()].sort((a, b) => b.plays - a.plays),
    modes,
    mods: mostCommon(combos, 5).map(([combo, count]) => ({ combo, plays: count })),
    topPlays,
    mostPlayed,
    artists
  };
}
