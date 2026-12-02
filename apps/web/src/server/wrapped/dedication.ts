import { Prisma } from '$server/generated/client';
import { db } from '$server/db';
import { redis } from '$server/redis';
import { yearRange } from '$lib/wrapped/year';

const TABLES = ['scores', 'scores_relax', 'scores_ap'];
const TTL = 86400;
const POLL_MS = 500;
const POLL_LIMIT_MS = 60_000;

interface CountRow {
  userId: number;
  plays: bigint | number;
}

// Ties share the best rank among them.
export function topPercent(counts: number[], plays: number) {
  const busier = counts.length - counts.filter((count) => count <= plays).length;
  return Math.ceil((100 * (busier + 1)) / counts.length);
}

async function countPlays(year: number) {
  const { start, end } = yearRange(year);
  // One scan at a time, since each one reads a whole year of a score table.
  const rows: CountRow[][] = [];
  for (const table of TABLES) {
    rows.push(
      await db.$queryRaw<CountRow[]>(Prisma.sql`
        SELECT s.userid AS userId, COUNT(*) AS plays
        FROM ${Prisma.raw(table)} s
        JOIN users u ON u.id = s.userid
        WHERE s.time >= ${start} AND s.time < ${end} AND u.privileges & 1
        GROUP BY s.userid
      `)
    );
  }
  rows.push(
    await db.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT s.user_id AS userId, COUNT(*) AS plays
      FROM lazer_scores s
      JOIN users u ON u.id = s.user_id
      WHERE s.ended_at >= FROM_UNIXTIME(${start}) AND s.ended_at < FROM_UNIXTIME(${end})
        AND u.privileges & 1
      GROUP BY s.user_id
    `)
  );

  const perUser: Record<number, number> = {};
  for (const row of rows.flat()) {
    perUser[row.userId] = (perUser[row.userId] ?? 0) + Number(row.plays);
  }
  return Object.values(perUser).sort((a, b) => a - b);
}

async function waitForCounts(key: string) {
  for (let waited = 0; waited < POLL_LIMIT_MS; waited += POLL_MS) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const cached = await redis.get(key);
    if (cached) return JSON.parse(cached) as number[];
  }
  return null;
}

async function loadCounts(year: number) {
  const key = `wrapped:${year}:counts`;
  const cached = await redis.get(key);
  if (cached) return JSON.parse(cached) as number[];

  const lockKey = `wrapped:${year}:lock`;
  if ((await redis.set(lockKey, '1', 'EX', 300, 'NX')) !== 'OK') return waitForCounts(key);

  try {
    // Another process may have finished between our cache miss and taking the lock.
    const fresh = await redis.get(key);
    if (fresh) return JSON.parse(fresh) as number[];

    const counts = await countPlays(year);
    await redis.set(key, JSON.stringify(counts), 'EX', TTL);
    return counts;
  } finally {
    await redis.del(lockKey);
  }
}

// One count per year per process, however many requests land while it runs.
const inflight = new Map<number, Promise<number[] | null>>();

export async function dedication(year: number, plays: number) {
  if (plays === 0) return null;

  let pending = inflight.get(year);
  if (!pending) {
    pending = loadCounts(year)
      .catch((error) => {
        console.error('wrapped: counting plays failed', error);
        return null;
      })
      .finally(() => inflight.delete(year));
    inflight.set(year, pending);
  }

  const counts = await pending;
  if (!counts?.length) return null;
  return topPercent(counts, plays);
}
