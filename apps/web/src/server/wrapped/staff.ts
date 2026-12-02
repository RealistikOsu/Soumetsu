import { Prisma } from '$server/generated/client';
import { db } from '$server/db';
import { yearRange } from '$lib/wrapped/year';
import type { StaffSummary } from '$lib/wrapped/types';
import { splitSong } from './plays';

export type StaffAction =
  | 'ranked'
  | 'loved'
  | 'unranked'
  | 'restricted'
  | 'banned'
  | 'rolledBack'
  | 'commentsWiped'
  | 'renamed'
  | 'edited';

const SET_LIMIT = 48;

// Set actions end in the set id; the same verbs on a single difficulty end in "(id)" and don't count.
const prefixes: [string, StaffAction][] = [
  ['ranked the beatmap set ', 'ranked'],
  ['loved the beatmap set ', 'loved'],
  ['unranked the beatmap set ', 'unranked'],
  ['has restricted the account ', 'restricted'],
  ['has banned the account ', 'banned'],
  ['has rolled back the account ', 'rolledBack'],
  ['has removed all comments made ', 'commentsWiped'],
  ['renamed ', 'renamed'],
  ['has edited the user ', 'edited']
];

export function classifyLog(text: string): StaffAction | null {
  for (const [prefix, action] of prefixes) {
    if (text.startsWith(prefix)) return action;
  }
  return null;
}

interface LogRow {
  text: string;
  datetime: number;
}

// A set the player holds the ranking credit for: status 2 ranked, 5 loved.
interface Credit {
  setId: number;
  status: number;
  at: number;
}

function busiest(counts: Record<string, number>) {
  let best: string | null = null;
  for (const key of Object.keys(counts).sort()) {
    if (best === null || counts[key] > counts[best]) best = key;
  }
  return best;
}

// Ranked and loved come from the credits, which !map and single difficulties also write and a re-rank
// doesn't repeat. Unranking takes the credit away, so only the logs still have it.
export function summariseLogs(
  rows: LogRow[],
  credits: Credit[]
): Pick<StaffSummary, 'nominator' | 'moderator'> {
  const tally = {
    restricted: 0,
    banned: 0,
    rolledBack: 0,
    commentsWiped: 0,
    renamed: 0,
    edited: 0
  };
  const months: Record<string, number> = {};
  const setActions = credits.map((credit) => ({ setId: credit.setId, datetime: credit.at }));
  const unranked = new Set<number>();

  for (const row of rows) {
    const action = classifyLog(row.text);
    if (!action || action === 'ranked' || action === 'loved') continue;
    if (action === 'unranked') {
      const setId = Number(row.text.match(/(\d+)$/)?.[1]);
      if (!setId) continue;
      unranked.add(setId);
      setActions.push({ setId, datetime: row.datetime });
      continue;
    }
    tally[action]++;
    const month = String(new Date(row.datetime * 1000).getUTCMonth()).padStart(2, '0');
    months[month] = (months[month] ?? 0) + 1;
  }

  const perDay: Record<string, Set<number>> = {};
  for (const { setId, datetime } of setActions) {
    const day = new Date(datetime * 1000).toISOString().slice(0, 10);
    (perDay[day] ??= new Set()).add(setId);
  }
  const days = Object.fromEntries(Object.entries(perDay).map(([day, sets]) => [day, sets.size]));

  const sets = [
    ...new Set(setActions.sort((a, b) => b.datetime - a.datetime).map((action) => action.setId))
  ].slice(0, SET_LIMIT);
  const busiestDay = busiest(days);
  const busiestMonth = busiest(months);

  const countOf = (status: number) =>
    new Set(credits.filter((credit) => credit.status === status).map((credit) => credit.setId))
      .size;
  const ranked = countOf(2);
  const loved = countOf(5);
  const moderated = Object.values(tally).reduce((sum, count) => sum + count, 0);

  return {
    nominator:
      ranked + loved + unranked.size
        ? {
            ranked,
            loved,
            unranked: unranked.size,
            busiestDay: busiestDay ? { date: busiestDay, sets: days[busiestDay] } : null,
            sets,
            topMap: null
          }
        : null,
    moderator: moderated
      ? {
          restrictions: tally.restricted + tally.banned,
          rollbacks: tally.rolledBack,
          commentsWiped: tally.commentsWiped,
          renames: tally.renamed,
          edits: tally.edited,
          busiestMonth: busiestMonth === null ? null : Number(busiestMonth)
        }
      : null
  };
}

async function topMap(userId: number, year: number) {
  const { start, end } = yearRange(year);
  const [row] = await db.$queryRaw<
    {
      beatmap_id: number;
      beatmapset_id: number;
      song_name: string;
      diff_name: string;
      playcount: number;
    }[]
  >(Prisma.sql`
    SELECT b.beatmap_id, b.beatmapset_id, b.song_name, b.diff_name, b.playcount
    FROM beatmap_rankers r
    JOIN beatmaps b ON b.beatmap_id = r.beatmap_id
    WHERE r.user_id = ${userId}
      AND r.ranked_at >= ${start} AND r.ranked_at < ${end}
      AND r.status IN (2, 5)
    ORDER BY b.playcount DESC
    LIMIT 1
  `);
  if (!row) return null;

  return {
    map: {
      beatmapId: row.beatmap_id,
      setId: row.beatmapset_id,
      ...splitSong(row.song_name, row.diff_name)
    },
    plays: Number(row.playcount)
  };
}

export async function staff(userId: number, year: number): Promise<StaffSummary | null> {
  const { start, end } = yearRange(year);
  const rows = await db.$queryRaw<LogRow[]>(Prisma.sql`
    SELECT text, datetime
    FROM rap_logs
    WHERE userid = ${userId} AND datetime >= ${start} AND datetime < ${end}
  `);
  const credits = await db.$queryRaw<{ setId: number; status: number; at: number | bigint }[]>(
    Prisma.sql`
      SELECT b.beatmapset_id AS setId, r.status, MIN(r.ranked_at) AS at
      FROM beatmap_rankers r
      JOIN beatmaps b ON b.beatmap_id = r.beatmap_id
      WHERE r.user_id = ${userId} AND r.ranked_at >= ${start} AND r.ranked_at < ${end}
        AND r.status IN (2, 5)
      GROUP BY b.beatmapset_id, r.status
    `
  );

  const { nominator, moderator } = summariseLogs(
    rows.map((row) => ({ ...row, datetime: Number(row.datetime) })),
    credits.map((credit) => ({
      setId: Number(credit.setId),
      status: Number(credit.status),
      at: Number(credit.at)
    }))
  );
  if (!nominator && !moderator) return null;

  if (nominator) nominator.topMap = await topMap(userId, year);
  return { nominator, moderator };
}
