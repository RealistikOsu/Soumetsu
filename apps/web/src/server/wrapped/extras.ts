import { Prisma } from '$server/generated/client';
import { db } from '$server/db';
import { yearRange } from '$lib/wrapped/year';
import type {
  CasinoSummary,
  CommissionSummary,
  DailySummary,
  ShopSummary,
  SocialSummary
} from '$lib/wrapped/types';

const DAY_SECONDS = 86400;
const UPLOADED_SET_ID = 1_000_000_000;
const COMMENTER_LIMIT = 60;

export function longestStreak(days: string[]) {
  const numbers = [...new Set(days.map((day) => Date.parse(day) / 1000 / DAY_SECONDS))].sort(
    (a, b) => a - b
  );
  let longest = 0;
  let run = 0;
  numbers.forEach((day, i) => {
    run = i > 0 && day - numbers[i - 1] === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return longest;
}

interface CasinoRow {
  game_type: string;
  bet_amount: number;
  payout: number;
  multiplier: number;
}

export function summariseCasino(rows: CasinoRow[]): CasinoSummary | null {
  if (!rows.length) return null;

  let bet = 0;
  let paid = 0;
  let biggest: CasinoSummary['biggest'] = null;
  const games: Record<string, { games: number; net: number }> = {};
  for (const row of rows) {
    bet += row.bet_amount;
    paid += row.payout;
    const game = (games[row.game_type] ??= { games: 0, net: 0 });
    game.games++;
    game.net += row.payout - row.bet_amount;
    if (row.payout > 0 && (!biggest || row.payout > biggest.payout)) {
      biggest = { payout: row.payout, multiplier: row.multiplier, game: row.game_type };
    }
  }

  const perGame = Object.entries(games)
    .map(([game, stats]) => ({ game, ...stats }))
    .sort((a, b) => b.games - a.games || a.game.localeCompare(b.game));
  return { bet, net: paid - bet, games: rows.length, biggest, perGame };
}

interface DailyRow {
  challenge_date: string;
  best_score: number;
  stable_score: number;
  placement: number;
  stable_placement: number;
  finalised: boolean;
}

export function summariseDaily(rows: DailyRow[]): DailySummary | null {
  const played = rows
    .filter((row) => row.best_score > 0 || row.stable_score > 0)
    .sort((a, b) => a.challenge_date.localeCompare(b.challenge_date));
  if (!played.length) return null;

  let top10 = 0;
  let top50 = 0;
  let stable = 0;
  let lazer = 0;
  const dates: DailySummary['dates'] = [];
  for (const row of played) {
    const onStable = row.stable_score > 0;
    const onLazer = row.best_score > 0;
    if (onStable) stable++;
    if (onLazer) lazer++;
    dates.push({
      date: row.challenge_date,
      client: onStable && onLazer ? 'both' : onStable ? 'stable' : 'lazer'
    });

    if (!row.finalised) continue;
    const tier = Math.max(row.placement, row.stable_placement);
    if (tier >= 2) top10++;
    if (tier >= 1) top50++;
  }

  return {
    days: played.length,
    streak: longestStreak(played.map((row) => row.challenge_date)),
    top10,
    top50,
    stable,
    lazer,
    dates
  };
}

export async function casino(userId: number, year: number) {
  const { start, end } = yearRange(year);
  const rows = await db.$queryRaw<
    (Omit<CasinoRow, 'multiplier'> & { multiplier: Prisma.Decimal | number | string })[]
  >(Prisma.sql`
    SELECT game_type, bet_amount, payout, multiplier
    FROM casino_game_history
    WHERE user_id = ${userId}
      AND played_at >= FROM_UNIXTIME(${start}) AND played_at < FROM_UNIXTIME(${end})
  `);
  return summariseCasino(rows.map((row) => ({ ...row, multiplier: Number(row.multiplier) })));
}

// DATE columns are compared as plain dates so the server's time zone can't shift them.
function dateBounds(year: number) {
  return { from: `${year}-01-01`, to: `${year + 1}-01-01` };
}

export async function commissions(userId: number, year: number): Promise<CommissionSummary | null> {
  const { from, to } = dateBounds(year);
  const rows = await db.$queryRaw<{ day: string; points: number }[]>(Prisma.sql`
    SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day, points
    FROM commission_days
    WHERE user_id = ${userId} AND completed_at IS NOT NULL AND day >= ${from} AND day < ${to}
    ORDER BY day
  `);
  if (!rows.length) return null;

  const dates = rows.map((row) => row.day);
  return {
    days: rows.length,
    points: rows.reduce((sum, row) => sum + Number(row.points), 0),
    streak: longestStreak(dates),
    dates
  };
}

export async function shop(userId: number, year: number): Promise<ShopSummary | null> {
  const { start, end } = yearRange(year);
  const rows = await db.$queryRaw<{ name: string; price_paid: number }[]>(Prisma.sql`
    SELECT si.name AS name, sp.price_paid AS price_paid
    FROM shop_purchases sp
    JOIN shop_items si ON si.id = sp.item_id
    WHERE sp.user_id = ${userId}
      AND sp.bought_at >= FROM_UNIXTIME(${start}) AND sp.bought_at < FROM_UNIXTIME(${end})
    ORDER BY sp.bought_at DESC
  `);
  if (!rows.length) return null;

  const items = rows.map((row) => ({ name: row.name, price: Number(row.price_paid) }));
  return { spent: items.reduce((sum, item) => sum + item.price, 0), items };
}

export async function daily(userId: number, year: number) {
  const { from, to } = dateBounds(year);
  const rows = await db.$queryRaw<
    (Omit<DailyRow, 'best_score' | 'stable_score' | 'finalised'> & {
      best_score: bigint | number;
      stable_score: bigint | number;
      finalised: boolean | number;
    })[]
  >(Prisma.sql`
    SELECT DATE_FORMAT(challenge_date, '%Y-%m-%d') AS challenge_date,
      best_score, stable_score, placement, stable_placement, finalised
    FROM lazer_daily_challenge_days
    WHERE user_id = ${userId} AND challenge_date >= ${from} AND challenge_date < ${to}
  `);
  return summariseDaily(
    rows.map((row) => ({
      ...row,
      best_score: Number(row.best_score),
      stable_score: Number(row.stable_score),
      finalised: Boolean(row.finalised)
    }))
  );
}

export async function social(userId: number, year: number): Promise<SocialSummary | null> {
  const { start, end } = yearRange(year);
  const [clans, comments, commenters, names, maps] = await Promise.all([
    db.$queryRaw<{ id: number; name: string; tag: string }[]>(Prisma.sql`
      SELECT c.id AS id, c.name AS name, c.tag AS tag
      FROM user_clans uc
      JOIN clans c ON c.id = uc.clan
      WHERE uc.user = ${userId}
      LIMIT 1
    `),
    // comment_date is text, so the range can't use an index; the profile side narrows by prof first.
    db.$queryRaw<{ written: bigint | number; received: bigint | number }[]>(Prisma.sql`
      SELECT
        (SELECT COUNT(*) FROM user_comments
          WHERE op = ${userId}
            AND CAST(comment_date AS UNSIGNED) >= ${start} AND CAST(comment_date AS UNSIGNED) < ${end}
        ) AS written,
        (SELECT COUNT(*) FROM user_comments
          WHERE prof = ${userId} AND op <> ${userId}
            AND CAST(comment_date AS UNSIGNED) >= ${start} AND CAST(comment_date AS UNSIGNED) < ${end}
        ) AS received
    `),
    db.$queryRaw<{ op: number }[]>(Prisma.sql`
      SELECT op
      FROM user_comments
      WHERE prof = ${userId} AND op <> ${userId}
        AND CAST(comment_date AS UNSIGNED) >= ${start} AND CAST(comment_date AS UNSIGNED) < ${end}
      GROUP BY op
      ORDER BY MAX(CAST(comment_date AS UNSIGNED)) DESC
      LIMIT ${COMMENTER_LIMIT}
    `),
    db.$queryRaw<{ changes: bigint | number }[]>(Prisma.sql`
      SELECT COUNT(*) AS changes
      FROM user_name_history
      WHERE user_id = ${userId} AND replaced_at >= ${start} AND replaced_at < ${end}
    `),
    db.$queryRaw<{ sets: bigint | number }[]>(Prisma.sql`
      SELECT COUNT(DISTINCT beatmapset_id) AS sets
      FROM beatmaps
      WHERE beatmapset_id >= ${UPLOADED_SET_ID} AND mapper_id = ${userId}
        AND latest_update >= ${start} AND latest_update < ${end}
    `)
  ]);

  const summary: SocialSummary = {
    clan: clans[0] ?? null,
    commentsWritten: Number(comments[0]?.written ?? 0),
    commentsReceived: Number(comments[0]?.received ?? 0),
    nameChanges: Number(names[0]?.changes ?? 0),
    mapsUploaded: Number(maps[0]?.sets ?? 0),
    commenters: commenters.map((row) => row.op)
  };
  const empty =
    !summary.clan &&
    !summary.commentsWritten &&
    !summary.commentsReceived &&
    !summary.nameChanges &&
    !summary.mapsUploaded;
  return empty ? null : summary;
}
