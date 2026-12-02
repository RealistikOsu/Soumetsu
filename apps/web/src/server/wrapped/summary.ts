import { randomBytes } from 'node:crypto';
import { Prisma } from '$server/generated/client';
import { db } from '$server/db';
import { Failure } from '$server/respond';
import { isPublic } from '$lib/auth/privileges';
import type { InterestingPlay, WrappedMap, WrappedPlay, WrappedSummary } from '$lib/wrapped/types';
import { FIRST_YEAR, isStale, wrappedYear } from '$lib/wrapped/year';
import { dedication } from './dedication';
import { casino, commissions, daily, shop, social } from './extras';
import { pickInteresting } from './interesting';
import { firstPlacesSet, loadPlays, type MapRecord } from './load';
import { favouriteMappers } from './mappers';
import { modeCounts, playsByBoard, shownMods, summariseBoard, type Play } from './plays';
import { staff } from './staff';

const PICK_LIST = 50;

type Row = NonNullable<Awaited<ReturnType<typeof findRow>>>;

const notFound = () => new Failure(404, 'wrapped.not_found');

const asJson = (summary: WrappedSummary) => summary as unknown as Prisma.InputJsonValue;

const wrappedMap = ({ beatmapId, setId, artist, title, version }: MapRecord): WrappedMap => ({
  beatmapId,
  setId,
  artist,
  title,
  version
});

export async function buildSummary(
  userId: number,
  year: number,
  pick: string | null
): Promise<WrappedSummary> {
  const { plays, maps } = await loadPlays(userId, year);
  // The stored JSON only needs what the page shows, not the extra fields loading kept.
  const plain = Object.fromEntries(
    Object.entries(maps).map(([md5, map]) => [md5, wrappedMap(map)])
  );
  const groups = playsByBoard(plays);
  const [interesting, firstPlaces, mappers, topPercent, ...extras] = await Promise.all([
    pickInteresting(userId, plays, maps, pick),
    firstPlacesSet(userId, year),
    favouriteMappers(
      groups.map((group) => group.plays),
      maps
    ),
    dedication(year, plays.length),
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
    plays: plays.length,
    dedication: topPercent,
    boards: groups.map((group, i) => ({ ...summariseBoard(group, plain), mappers: mappers[i] })),
    modes: modeCounts(plays),
    firstPlaces,
    interesting,
    casino: casinoSummary,
    commissions: commissionSummary,
    shop: shopSummary,
    daily: dailySummary,
    social: socialSummary,
    staff: staffSummary
  };
}

// Anyone can see a public player's recap once it exists; a restricted one is only theirs.
export const canView = (input: {
  viewerId: number | null;
  ownerId: number;
  ownerPublic: boolean;
}) => input.viewerId === input.ownerId || input.ownerPublic;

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
    // Two first visits raced; the unique key lets one win and this one reads the row the other request wrote.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return (await findRow(userId, year))!;
    }
    throw error;
  }
}

// One write per recap at a time: concurrent owner visits share the build in flight, and a pick waits for it
// rather than saving over what it wrote.
const inflight = new Map<string, Promise<Row>>();

function track(key: string, write: Promise<Row>) {
  inflight.set(key, write);
  write
    .finally(() => {
      if (inflight.get(key) === write) inflight.delete(key);
    })
    .catch(() => {});
  return write;
}

function shared(userId: number, year: number, build: () => Promise<Row>) {
  const key = `${userId}:${year}`;
  return inflight.get(key) ?? track(key, build());
}

async function queued(userId: number, year: number, write: () => Promise<Row>) {
  const key = `${userId}:${year}`;
  for (let running = inflight.get(key); running; running = inflight.get(key)) {
    await running.catch(() => {});
  }
  return track(key, write());
}

async function rowFor(userId: number, year: number, now: Date) {
  return (
    (await findRow(userId, year)) ??
    (await shared(userId, year, () => createRow(userId, year, now)))
  );
}

async function rebuildRow(userId: number, year: number, row: Row, now: Date) {
  const summary = asJson(await buildSummary(userId, year, row.pick));
  return db.wrapped_summaries.upsert({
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

// Summaries from before everything was split by board can't be shown, whoever is looking.
const outdated = (row: Row) =>
  (row.data as unknown as WrappedSummary).boards.some((board) => !board.mostPlayed);

// A dedication count that failed would otherwise stay missing for good once the year is over.
function needsRebuild(row: Row, year: number, now: Date) {
  const data = row.data as unknown as WrappedSummary;
  return isStale(row.generated_at, year, now) || (data.dedication === null && data.plays > 0);
}

export async function wrappedFor(
  userId: number,
  year: number,
  viewer: number | null,
  now = new Date()
): Promise<{
  summary: WrappedSummary;
  owner: boolean;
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
    // Only the owner's own visit creates a snapshot, so a visitor can't start a build.
    if (!isOwner) throw notFound();
    row = await shared(userId, year, () => createRow(userId, year, now));
  } else {
    const visible = canView({
      viewerId: viewer,
      ownerId: userId,
      ownerPublic: isPublic(Number(owner.privileges))
    });
    if (!visible) throw notFound();
    // Only the owner pays for a routine rebuild; visitors get the stored copy.
    if ((isOwner && needsRebuild(row, year, now)) || outdated(row)) {
      const stale = row;
      row = await shared(userId, year, () => rebuildRow(userId, year, stale, now));
    }
  }

  return {
    summary: row.data as unknown as WrappedSummary,
    owner: isOwner,
    user: { id: owner.id, username: owner.username }
  };
}

// Whether a profile can link to the player's recap without building one.
export async function hasWrapped(
  userId: number,
  year: number,
  viewer: number | null,
  now = new Date()
) {
  checkYear(year, now);
  const [owner, row] = await Promise.all([
    db.users.findUnique({ where: { id: userId }, select: { privileges: true } }),
    findRow(userId, year)
  ]);
  if (!owner || !row) return false;
  return canView({
    viewerId: viewer,
    ownerId: userId,
    ownerPublic: isPublic(Number(owner.privileges))
  });
}

export async function setPick(
  userId: number,
  year: number,
  ref: string | null,
  now = new Date()
): Promise<InterestingPlay | null> {
  checkYear(year, now);
  const { plays, maps } = await loadPlays(userId, year);
  if (ref !== null && !plays.some((play) => play.ref === ref && play.passed && maps[play.md5])) {
    throw new Failure(400, 'wrapped.invalid_pick');
  }
  let interesting: InterestingPlay | null = null;
  await queued(userId, year, async () => {
    // The row is read inside the queue, so a rebuild that just finished isn't saved over.
    const row = (await findRow(userId, year)) ?? (await createRow(userId, year, now));
    interesting = await pickInteresting(userId, plays, maps, ref);
    const summary = { ...(row.data as unknown as WrappedSummary), interesting };
    return db.wrapped_summaries.update({
      where: { user_id_year: { user_id: userId, year } },
      data: { pick: ref, data: asJson(summary) }
    });
  });
  return interesting;
}

export async function wrappedPlays(userId: number, year: number, term = '', now = new Date()) {
  checkYear(year, now);
  await rowFor(userId, year, now);
  const { plays, maps } = await loadPlays(userId, year);
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (play: Play) => {
    const { artist, title, version } = maps[play.md5];
    const text = `${artist} ${title} ${version} ${play.mods.join(' ')}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return plays
    .filter((play) => play.passed && maps[play.md5] && matches(play))
    .sort((a, b) => b.pp - a.pp)
    .slice(0, PICK_LIST)
    .map((play): WrappedPlay => ({
      ref: play.ref,
      map: wrappedMap(maps[play.md5]),
      mode: play.mode,
      rx: play.rx,
      mods: shownMods(play),
      pp: play.pp,
      accuracy: play.accuracy,
      time: play.time
    }));
}
