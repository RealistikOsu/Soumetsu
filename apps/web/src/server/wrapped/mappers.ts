import { db } from '$server/db';
import { config } from '$server/config';
import type { MapperAvatar, WrappedBoard } from '$lib/wrapped/types';
import type { MapRecord } from './load';
import type { Play } from './plays';

type SetPlays = {
  setId: number;
  plays: number;
  bestPp: number;
  creator: string;
  avatar: MapperAvatar | null;
};

const UPLOADED_SETS = 1_000_000_000;
const TOP_SETS = 40;
const CONCURRENT = 4;

export function groupMappers(sets: SetPlays[]): WrappedBoard['mappers'] {
  const byCreator: Record<
    string,
    {
      plays: number;
      bestPp: number;
      maps: number;
      cover: number;
      coverPlays: number;
      avatar: MapperAvatar | null;
    }
  > = {};
  for (const set of sets) {
    if (!set.creator) continue;
    const entry = (byCreator[set.creator] ??= {
      plays: 0,
      bestPp: 0,
      maps: 0,
      cover: 0,
      coverPlays: 0,
      avatar: null
    });
    entry.plays += set.plays;
    entry.bestPp = Math.max(entry.bestPp, set.bestPp);
    entry.maps++;
    entry.avatar ??= set.avatar;
    if (set.plays > entry.coverPlays) {
      entry.cover = set.setId;
      entry.coverPlays = set.plays;
    }
  }
  return Object.entries(byCreator)
    .map(([name, { plays, bestPp, maps, cover, avatar }]) => ({
      name,
      plays,
      bestPp,
      maps,
      cover,
      avatar
    }))
    .sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name))
    .slice(0, 5);
}

async function mirrorCreator(setId: number) {
  try {
    const response = await fetch(`${config.mirrorUrl}/api/v2/beatmapsets/${setId}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { creator?: unknown; user_id?: unknown };
    if (typeof body.creator !== 'string') return null;
    const id = typeof body.user_id === 'number' && body.user_id > 0 ? body.user_id : null;
    return { name: body.creator, id };
  } catch {
    return null;
  }
}

export function playsPerSet(plays: Play[], maps: Record<string, MapRecord>) {
  const perSet: Record<number, { plays: number; bestPp: number; mapperId: number }> = {};
  for (const play of plays) {
    const map = maps[play.md5];
    if (!map) continue;
    const entry = (perSet[map.setId] ??= { plays: 0, bestPp: 0, mapperId: map.mapperId });
    entry.plays++;
    if (play.passed) entry.bestPp = Math.max(entry.bestPp, play.pp);
  }
  return Object.entries(perSet)
    .map(([setId, entry]) => ({ setId: Number(setId), ...entry }))
    .sort((a, b) => b.plays - a.plays)
    .slice(0, TOP_SETS);
}

// One list per board; a set several boards played is only looked up once.
export async function favouriteMappers(boards: Play[][], maps: Record<string, MapRecord>) {
  const tops = boards.map((plays) => playsPerSet(plays, maps));
  const all = [...new Map(tops.flat().map((set) => [set.setId, set])).values()];

  const uploaded = all.filter((set) => set.setId >= UPLOADED_SETS);
  const users = uploaded.length
    ? await db.users.findMany({
        where: { id: { in: uploaded.map((set) => set.mapperId) } },
        select: { id: true, username: true }
      })
    : [];
  const usernames: Record<number, string> = {};
  for (const user of users) usernames[user.id] = user.username;

  const creators: Record<number, { name: string; id: number | null }> = {};
  const mirrored = all.filter((set) => set.setId < UPLOADED_SETS);
  let next = 0;
  const worker = async () => {
    while (next < mirrored.length) {
      const set = mirrored[next++];
      const creator = await mirrorCreator(set.setId);
      if (creator) creators[set.setId] = creator;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENT, mirrored.length) }, worker));

  return tops.map((top) =>
    groupMappers(
      top.map((set) => {
        if (set.setId >= UPLOADED_SETS) {
          const name = usernames[set.mapperId] ?? '';
          return { ...set, creator: name, avatar: name ? { osu: false, id: set.mapperId } : null };
        }
        const creator = creators[set.setId];
        return {
          ...set,
          creator: creator?.name ?? '',
          avatar: creator?.id ? { osu: true, id: creator.id } : null
        };
      })
    )
  );
}
