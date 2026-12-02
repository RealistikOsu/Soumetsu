export interface WrappedMap {
  beatmapId: number;
  setId: number;
  artist: string;
  title: string;
  version: string;
}

export interface WrappedPlay {
  ref: string;
  map: WrappedMap;
  mode: number;
  rx: number;
  mods: string[];
  pp: number;
  accuracy: number;
  time: number;
}

export type Signal =
  | { kind: 'ar' | 'od' | 'cs'; value: number }
  | { kind: 'length'; seconds: number }
  | { kind: 'rare'; passes: number }
  | { kind: 'harder'; stars: number }
  | { kind: 'first' };

// Mirror sets are mapped by osu! players, uploaded sets by players here.
export interface MapperAvatar {
  osu: boolean;
  id: number;
}

export interface InterestingPlay extends WrappedPlay {
  seconds: number;
  signals: Signal[];
  picked: boolean;
}

export interface CasinoSummary {
  bet: number;
  net: number;
  games: number;
  biggest: { payout: number; multiplier: number; game: string } | null;
  perGame: { game: string; games: number; net: number }[];
}

export interface CommissionSummary {
  days: number;
  points: number;
  streak: number;
  dates: string[];
}

export interface ShopSummary {
  spent: number;
  items: { name: string; price: number }[];
}

export interface DailySummary {
  days: number;
  streak: number;
  top10: number;
  top50: number;
  stable: number;
  lazer: number;
  dates: { date: string; client: 'stable' | 'lazer' | 'both' }[];
}

export interface SocialSummary {
  clan: { id: number; name: string; tag: string } | null;
  commentsWritten: number;
  commentsReceived: number;
  nameChanges: number;
  mapsUploaded: number;
  commenters: number[];
}

export interface StaffSummary {
  nominator: {
    ranked: number;
    loved: number;
    unranked: number;
    busiestDay: { date: string; sets: number } | null;
    sets: number[];
    topMap: { map: WrappedMap; plays: number } | null;
  } | null;
  moderator: {
    restrictions: number;
    rollbacks: number;
    commentsWiped: number;
    renames: number;
    edits: number;
    busiestMonth: number | null;
  } | null;
}

// Everything worked out from plays is per board, so Vanilla, Relax and Autopilot don't mix.
export interface WrappedBoard {
  mode: number;
  rx: number;
  plays: number;
  seconds: number;
  // Weighted like the profile's: each map's best pass, by pp, 0.95 per place.
  accuracy: number;
  peakHour: number | null;
  mods: { combo: string; plays: number }[];
  topPlays: WrappedPlay[];
  mostPlayed: { map: WrappedMap; plays: number; bestAccuracy: number }[];
  mappers: {
    name: string;
    plays: number;
    bestPp: number;
    maps: number;
    cover: number;
    avatar: MapperAvatar | null;
  }[];
  artists: { name: string; plays: number; bestPp: number; cover: number }[];
}

export interface WrappedSummary {
  year: number;
  // Every board's plays together, which is what dedication ranks.
  plays: number;
  dedication: number | null;
  boards: WrappedBoard[];
  modes: [number, number, number, number];
  firstPlaces: number;
  interesting: InterestingPlay | null;
  casino: CasinoSummary | null;
  commissions: CommissionSummary | null;
  shop: ShopSummary | null;
  daily: DailySummary | null;
  social: SocialSummary | null;
  staff: StaffSummary | null;
}

// The pages read one board's numbers in place of the year's.
export type WrappedView = WrappedSummary & WrappedBoard;

export const EMPTY_BOARD: WrappedBoard = {
  mode: 0,
  rx: 0,
  plays: 0,
  seconds: 0,
  accuracy: 0,
  peakHour: null,
  mods: [],
  topPlays: [],
  mostPlayed: [],
  mappers: [],
  artists: []
};

export const viewOf = (summary: WrappedSummary, board: number): WrappedView => ({
  ...summary,
  ...(summary.boards[board] ?? EMPTY_BOARD)
});
