import { clock, weekday } from '$lib/format';
import { modeNames } from '$lib/modes';
import type { Signal, WrappedSummary } from './types';

export type Page =
  | 'overview'
  | 'top'
  | 'interesting'
  | 'maps'
  | 'mappers'
  | 'mods'
  | 'rank'
  | 'casino'
  | 'commissions'
  | 'daily'
  | 'social'
  | 'staffNominator'
  | 'staffModerator';

export interface Line {
  key: string;
  params: Record<string, number | string>;
}

export type Quip = Line & { extra?: Line };

const line = (key: string, params: Line['params'] = {}): Line => ({
  key: `wrapped_quip_${key}`,
  params
});

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

// The server counts hours in UTC; the joke is about the viewer's own night. Whole hours only, since
// that's all peakHour has.
const localHour = (utcHour: number) =>
  (utcHour - Math.round(new Date().getTimezoneOffset() / 60) + 24) % 24;

function overview(s: WrappedSummary) {
  const hour = s.peakHour === null ? null : localHour(s.peakHour);
  if (hour !== null && hour <= 5) return line('overview_night', { plays: s.plays, hour });
  return line('overview_plays', { plays: s.plays });
}

function top(s: WrappedSummary) {
  const best = s.boards
    .flatMap((board) => board.topPlays.slice(0, 1))
    .reduce<WrappedSummary['boards'][number]['topPlays'][number] | undefined>(
      (top, play) => (top && top.pp >= play.pp ? top : play),
      undefined
    );
  const pp = Math.round(best?.pp ?? 0);
  if (best) {
    const at = new Date(best.time * 1000);
    const workday = at.getDay() >= 1 && at.getDay() <= 5;
    const hour = at.getHours();
    if (workday && hour >= 9 && hour < 17) {
      return line('top_work', { pp, clock: clock(best.time), day: weekday(best.time) });
    }
  }
  return line('top_default', { pp });
}

// Odd settings say the most about a play, a #1 the least, since it's usually also a top play.
const STRENGTH: Signal['kind'][] = ['ar', 'od', 'cs', 'rare', 'length', 'harder', 'first'];

// osu!'s preempt formula, extended past 0 and 10 the same way the game does.
const approachSeconds = (ar: number) =>
  Math.round(ar < 5 ? 12 + 1.2 * (5 - ar) : 12 - 1.5 * (ar - 5)) / 10;

const minutes = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function interesting(s: WrappedSummary): Quip {
  const signals = s.interesting?.signals ?? [];
  const signal = signals.toSorted((a, b) => STRENGTH.indexOf(a.kind) - STRENGTH.indexOf(b.kind))[0];
  const quip: Quip = interestingLine(signal);
  if (s.interesting?.mods.includes('FL')) {
    // The length line already says how long it was.
    quip.extra =
      signal?.kind === 'length'
        ? line('interesting_flashlight')
        : line('interesting_flashlight_length', { length: minutes(s.interesting.seconds) });
  }
  return quip;
}

function interestingLine(signal: Signal | undefined) {
  switch (signal?.kind) {
    case 'ar':
      return line(signal.value < 5 ? 'interesting_ar' : 'interesting_ar_high', {
        ar: signal.value,
        approach: approachSeconds(signal.value)
      });
    case 'od':
      return line('interesting_od', { od: signal.value });
    case 'cs':
      return line('interesting_cs', { cs: signal.value });
    case 'rare':
      return line('interesting_rare', { passes: signal.passes });
    case 'length':
      return line('interesting_length', { length: minutes(signal.seconds) });
    case 'harder':
      return line('interesting_harder', { stars: signal.stars });
    case 'first':
      return line('interesting_first');
    default:
      return line('interesting_default');
  }
}

function mappers(s: WrappedSummary) {
  const [mapper] = s.mappers;
  if (mapper) return line('mappers_default', { plays: mapper.plays });
  return line('mappers_artist', { plays: s.artists[0]?.plays ?? 0 });
}

function mods(s: WrappedSummary): Quip {
  const total = s.boards.reduce((sum, board) => sum + board.plays, 0);
  // Stable boards are rx 0..2, lazer repeats them as 3..5.
  const playsOn = (rx: number) =>
    s.boards.filter((board) => board.rx % 3 === rx).reduce((sum, board) => sum + board.plays, 0);
  const relax = playsOn(1);
  const autopilot = playsOn(2);
  const [favourite] = s.mods;
  const quip: Quip =
    relax * 2 > total
      ? line('mods_relax', { share: percent(relax, total) })
      : autopilot * 2 > total
        ? line('mods_autopilot', { share: percent(autopilot, total) })
        : favourite?.combo
          ? line('mods_default', {
              combo: favourite.combo,
              share: percent(favourite.plays, s.plays)
            })
          : line('mods_nomod', { share: percent(favourite?.plays ?? 0, s.plays) });

  const played = s.modes.map((plays, mode) => ({ mode, plays })).filter((m) => m.plays > 0);
  const least = played.toSorted((a, b) => a.plays - b.plays)[0];
  const modeTotal = played.reduce((sum, m) => sum + m.plays, 0);
  if (played.length > 1 && least.plays / modeTotal < 0.05) {
    quip.extra = line('mods_tried', { mode: modeNames[least.mode], plays: least.plays });
  }
  return quip;
}

function rank(rankFrom?: number, rankTo?: number) {
  if (rankFrom !== undefined && rankTo !== undefined && rankFrom > rankTo) {
    return line('rank_up', { places: rankFrom - rankTo });
  }
  return line('rank_default');
}

function casino(s: WrappedSummary): Quip {
  const net = s.casino?.net ?? 0;
  const quip: Quip =
    net < 0
      ? line('casino_lost', { coins: -net })
      : net > 0
        ? line('casino_won', { coins: net })
        : line('casino_even');
  const mines = s.casino?.perGame.find((game) => game.game === 'mines');
  if (mines && mines.net < 0) quip.extra = line('casino_mines', { games: mines.games });
  return quip;
}

function commissions(s: WrappedSummary) {
  if (s.commissions?.days) return line('commissions_default', { days: s.commissions.days });
  return line('commissions_shop', { coins: s.shop?.spent ?? 0 });
}

function daily(s: WrappedSummary) {
  const { days = 0, streak = 0 } = s.daily ?? {};
  if (streak >= 7) return line('daily_streak', { days: streak });
  return line('daily_default', { days });
}

function social(s: WrappedSummary): Quip {
  const { nameChanges = 0, commentsWritten = 0, commentsReceived = 0 } = s.social ?? {};
  const quip: Quip =
    nameChanges > 0
      ? line('social_names', { count: nameChanges })
      : commentsWritten > 0
        ? line('social_comments', { count: commentsWritten })
        : line('social_default');
  if (commentsReceived >= 10) quip.extra = line('social_profile', { count: commentsReceived });
  return quip;
}

function nominator(s: WrappedSummary) {
  const { ranked = 0, loved = 0, unranked = 0 } = s.staff?.nominator ?? {};
  if (ranked > 0) return line('staff_nominator_default', { sets: ranked });
  if (loved > 0) return line('staff_nominator_loved', { sets: loved });
  return line('staff_nominator_unranked', { sets: unranked });
}

function moderator(s: WrappedSummary) {
  const restrictions = s.staff?.moderator?.restrictions ?? 0;
  if (restrictions > 0) return line('staff_moderator_default', { count: restrictions });
  return line('staff_moderator_quiet');
}

// The funny line under a page's numbers. The first rule that matches wins; the component renders
// m[key](params), and extra as a smaller second line.
export function quipFor(
  page: Page,
  s: WrappedSummary,
  ranks: { rankFrom?: number; rankTo?: number } = {}
): Quip {
  switch (page) {
    case 'overview':
      return overview(s);
    case 'top':
      return top(s);
    case 'interesting':
      return interesting(s);
    case 'maps':
      return line('maps_default', { plays: s.mostPlayed[0]?.plays ?? 0 });
    case 'mappers':
      return mappers(s);
    case 'mods':
      return mods(s);
    case 'rank':
      return rank(ranks.rankFrom, ranks.rankTo);
    case 'casino':
      return casino(s);
    case 'commissions':
      return commissions(s);
    case 'daily':
      return daily(s);
    case 'social':
      return social(s);
    case 'staffNominator':
      return nominator(s);
    case 'staffModerator':
      return moderator(s);
  }
}
