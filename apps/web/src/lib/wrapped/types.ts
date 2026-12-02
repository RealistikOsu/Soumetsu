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

export interface WrappedBoard {
  mode: number;
  rx: number;
  plays: number;
  // Weighted like the profile's: each map's best pass, by pp, 0.95 per place.
  accuracy: number;
  topPlays: WrappedPlay[];
}

export interface WrappedSummary {
  year: number;
  plays: number;
  seconds: number;
  dedication: number | null;
  peakHour: number | null;
  boards: WrappedBoard[];
  modes: [number, number, number, number];
  mods: { combo: string; plays: number }[];
  firstPlaces: number;
  interesting: InterestingPlay | null;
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
  casino: CasinoSummary | null;
  commissions: CommissionSummary | null;
  shop: ShopSummary | null;
  daily: DailySummary | null;
  social: SocialSummary | null;
  staff: StaffSummary | null;
}
