import { randomBytes } from 'node:crypto';
import { Prisma } from '$server/generated/client';
import { db } from '$server/db';
import { Failure } from '$server/respond';
import { isPublic } from '$lib/auth/privileges';
import type { InterestingPlay, WrappedPlay, WrappedSummary } from '$lib/wrapped/types';
import { FIRST_YEAR, isStale, wrappedYear, yearRange } from '$lib/wrapped/year';
import { dedication } from './dedication';
import { casino, commissions, daily, shop, social } from './extras';
import { pickInteresting } from './interesting';
import { firstPlacesSet, loadPlays, STABLE_TABLES } from './load';
import { favouriteMappers } from './mappers';
import { summarisePlays } from './plays';
import { staff } from './staff';

const PICK_LIST = 50;
const REF = /^([0-5]):(\d{1,20})$/;

type Row = NonNullable<Awaited<ReturnType<typeof findRow>>>;

const notFound = () => new Failure(404, 'wrapped.not_found');

const asJson = (summary: WrappedSummary) => summary as unknown as Prisma.InputJsonValue;

export async function buildSummary(
  userId: number,
  year: number,
  pick: string | null
): Promise<WrappedSummary> {
  const { plays, maps } = await loadPlays(userId, year);
  const summary = summarisePlays(plays, maps);
  const [interesting, firstPlaces, mappers, topPercent, ...extras] = await Promise.all([
    pickInteresting(userId, plays, maps, pick),
    firstPlacesSet(userId, year),
    favouriteMappers(plays, maps),
    dedication(year, summary.plays),
    casino(userId, year),
    commissions(userId, year),
    shop(userId, year),
    daily(userId, year),
    social(userId, year),
    staff(userId, year)
  ]);
  const [casinoSummary, commissionSummary, shopSummary, dailySummary, socialSummary, staffSummary] =
    extras;
  return {
    year,
    ...summary,
    dedication: topPercent,
    firstPlaces,
    interesting,
    mappers,
    casino: casinoSummary,
    commissions: commissionSummary,
    shop: shopSummary,
    daily: dailySummary,
    social: socialSummary,
    staff: staffSummary
  };
}

export function canView(input: {
  viewerId: number | null;
  ownerId: number;
  ownerPublic: boolean;
  share: string | null;
  shareKey: string | null;
}) {
  if (input.viewerId === input.ownerId) return true;
  return input.ownerPublic && input.shareKey !== null && input.share === input.shareKey;
}

function checkYear(year: number, now: Date) {
  if (year < FIRST_YEAR || year > wrappedYear(now)) throw notFound();
}

function findRow(userId: number, year: number) {
  return db.wrapped_summaries.findUnique({ where: { user_id_year: { user_id: userId, year } } });
}

async function createRow(userId: number, year: number, now: Date): Promise<Row> {
  const summary = await buildSummary(userId, year, null);
  try {
    return await db.wrapped_summaries.create({
      data: {
        user_id: userId,
        year,
        share_key: randomBytes(16).toString('hex'),
        data: asJson(summary),
        pick: null,
        generated_at: now
      }
    });
  } catch (error) {
    // Two first visits raced; the unique key lets one win and this one reads what it wrote.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return (await findRow(userId, year))!;
    }
    throw error;
  }
}

async function rowFor(userId: number, year: number, now: Date) {
  return (await findRow(userId, year)) ?? (await createRow(userId, year, now));
}

export async function wrappedFor(
  userId: number,
  year: number,
  viewer: number | null,
  share: string | null,
  now = new Date()
): Promise<{
  summary: WrappedSummary;
  share: string | null;
  user: { id: number; username: string };
}> {
  checkYear(year, now);
  const owner = await db.users.findUnique({
    where: { id: userId },
    select: { id: true, username: true, privileges: true }
  });
  if (!owner) throw notFound();
  const isOwner = viewer === userId;

  let row = await findRow(userId, year);
  if (!row) {
    // Only the owner's own visit creates a snapshot, so a share link can't make one.
    if (!isOwner) throw notFound();
    row = await createRow(userId, year, now);
  } else {
    const visible = canView({
      viewerId: viewer,
      ownerId: userId,
      ownerPublic: isPublic(Number(owner.privileges)),
      share,
      shareKey: row.share_key
    });
    if (!visible) throw notFound();
    if (isStale(row.generated_at, year, now)) {
      const summary = asJson(await buildSummary(userId, year, row.pick));
      row = await db.wrapped_summaries.upsert({
        where: { user_id_year: { user_id: userId, year } },
        create: {
          user_id: userId,
          year,
          share_key: row.share_key,
          data: summary,
          pick: row.pick,
          generated_at: now
        },
        update: { data: summary, generated_at: now }
      });
    }
  }

  return {
    summary: row.data as unknown as WrappedSummary,
    share: isOwner ? row.share_key : null,
    user: { id: owner.id, username: owner.username }
  };
}

async function isOwnPass(userId: number, year: number, ref: string) {
  const match = REF.exec(ref);
  if (!match) return false;
  const rx = Number(match[1]);
  const id = BigInt(match[2]);
  const { start, end } = yearRange(year);
  const rows =
    rx <= 2
      ? await db.$queryRaw<{ id: bigint }[]>(Prisma.sql`
          SELECT id FROM ${Prisma.raw(STABLE_TABLES[rx])}
          WHERE id = ${id} AND userid = ${userId} AND completed >= 2
            AND time >= ${start} AND time < ${end}
          LIMIT 1
        `)
      : await db.$queryRaw<{ id: bigint }[]>(Prisma.sql`
          SELECT id FROM lazer_scores
          WHERE id = ${id} AND user_id = ${userId} AND variant = ${rx - 3} AND passed = 1
            AND ended_at >= FROM_UNIXTIME(${start}) AND ended_at < FROM_UNIXTIME(${end})
          LIMIT 1
        `);
  return rows.length > 0;
}

export async function setPick(
  userId: number,
  year: number,
  ref: string | null,
  now = new Date()
): Promise<InterestingPlay | null> {
  checkYear(year, now);
  if (ref !== null && !(await isOwnPass(userId, year, ref))) {
    throw new Failure(400, 'wrapped.invalid_pick');
  }
  const row = await rowFor(userId, year, now);
  const { plays, maps } = await loadPlays(userId, year);
  const interesting = await pickInteresting(userId, plays, maps, ref);
  const summary = { ...(row.data as unknown as WrappedSummary), interesting };
  await db.wrapped_summaries.update({
    where: { user_id_year: { user_id: userId, year } },
    data: { pick: ref, data: asJson(summary) }
  });
  return interesting;
}

export async function wrappedPlays(userId: number, year: number, now = new Date()) {
  checkYear(year, now);
  await rowFor(userId, year, now);
  const { plays, maps } = await loadPlays(userId, year);
  return plays
    .filter((play) => play.passed && maps[play.md5])
    .sort((a, b) => b.pp - a.pp)
    .slice(0, PICK_LIST)
    .map((play): WrappedPlay => {
      const { beatmapId, setId, artist, title, version } = maps[play.md5];
      return {
        ref: play.ref,
        map: { beatmapId, setId, artist, title, version },
        mode: play.mode,
        rx: play.rx,
        mods: play.mods,
        pp: play.pp,
        accuracy: play.accuracy,
        time: play.time
      };
    });
}
