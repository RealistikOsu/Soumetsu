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

function busiest(counts: Record<string, number>) {
  let best: string | null = null;
  for (const key of Object.keys(counts).sort()) {
    if (best === null || counts[key] > counts[best]) best = key;
  }
  return best;
}

export function summariseLogs(rows: LogRow[]): Pick<StaffSummary, 'nominator' | 'moderator'> {
  const tally: Record<StaffAction, number> = {
    ranked: 0,
    loved: 0,
    unranked: 0,
    restricted: 0,
    banned: 0,
    rolledBack: 0,
    commentsWiped: 0,
    renamed: 0,
    edited: 0
  };
  const days: Record<string, number> = {};
  const months: Record<string, number> = {};
  const setActions: { setId: number; datetime: number }[] = [];

  for (const row of rows) {
    const action = classifyLog(row.text);
    if (!action) continue;
    tally[action]++;

    const date = new Date(row.datetime * 1000);
    if (action === 'ranked' || action === 'loved' || action === 'unranked') {
      const setId = Number(row.text.match(/(\d+)$/)?.[1]);
      if (!setId) continue;
      setActions.push({ setId, datetime: row.datetime });
      const day = date.toISOString().slice(0, 10);
      days[day] = (days[day] ?? 0) + 1;
    } else {
      const month = String(date.getUTCMonth()).padStart(2, '0');
      months[month] = (months[month] ?? 0) + 1;
    }
  }

  const sets = [
    ...new Set(setActions.sort((a, b) => b.datetime - a.datetime).map((action) => action.setId))
  ].slice(0, SET_LIMIT);
  const busiestDay = busiest(days);
  const busiestMonth = busiest(months);

  const nominated = tally.ranked + tally.loved + tally.unranked;
  const moderated =
    tally.restricted +
    tally.banned +
    tally.rolledBack +
    tally.commentsWiped +
    tally.renamed +
    tally.edited;

  return {
    nominator: nominated
      ? {
          ranked: tally.ranked,
          loved: tally.loved,
          unranked: tally.unranked,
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

  const { nominator, moderator } = summariseLogs(
    rows.map((row) => ({ ...row, datetime: Number(row.datetime) }))
  );
  if (!nominator && !moderator) return null;

  if (nominator) nominator.topMap = await topMap(userId, year);
  return { nominator, moderator };
}
