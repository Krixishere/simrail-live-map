import railcarsData from './data/railcars.json';

/**
 * Real per-unit rolling stock specifications, vendored from
 * `simrail/map-v2` (AGPL-3.0) — see the "Relationship to simrail/map-v2"
 * section in the README for why this project is AGPL-3.0 as a result.
 *
 * `apiName` is the exact `family/type` string SimRail's own API uses in
 * `Vehicles[]` (before any `:brakeRegime` or `@Cargo` suffix), so it's the
 * join key back to live data — see `vehicles.ts`.
 */
export interface RailcarSpec {
  /** Matches the vendored image filename, e.g. `EN57-1796` -> `/trains/EN57-1796.webp`. */
  id: string;
  apiName: string;
  /** Steam DLC app id required to drive/see this unit in-game, if any. */
  requiredDlcId: string | null;
  railcarType: 'LOCOMOTIVE' | 'ELECTRIC_MULTIPLE_UNIT' | 'WAGON';
  typeIdentifier: string;
  designation: string;
  producer: string;
  yearsOfProduction: string;
  /** Tare weight in tonnes — without freight. */
  weight: number;
  /** Metres. */
  length: number;
  /** Metres. */
  width: number;
  /** km/h. */
  maxSpeed: number;
}

const RAILCARS = railcarsData as RailcarSpec[];

const BY_API_NAME = new Map<string, RailcarSpec>(RAILCARS.map((r) => [r.apiName, r]));
/**
 * Case-insensitive fallback: the table spells some units in lower case
 * (`Impuls/36wed-001`) while the type designation is `36WEd`, so an exact
 * match alone would silently miss them if the game's casing differs.
 */
const BY_API_NAME_LOWER = new Map<string, RailcarSpec>(
  RAILCARS.map((r) => [r.apiName.toLowerCase(), r]),
);

/**
 * Only locomotives and EMUs were photographed — none of the 42 wagon entries
 * have an image, so wagons always fall back to the generated silhouette.
 * `E6ACTa-005` has a photo but, as of this vendoring, no matching spec entry.
 */
const IDS_WITH_IMAGE = new Set([
  'E6ACTa-005',
  ...RAILCARS.filter((r) => r.railcarType !== 'WAGON').map((r) => r.id),
]);

export function lookupRailcarSpec(apiName: string): RailcarSpec | null {
  return BY_API_NAME.get(apiName) ?? BY_API_NAME_LOWER.get(apiName.toLowerCase()) ?? null;
}

export function railcarImageUrl(spec: RailcarSpec): string | null {
  return IDS_WITH_IMAGE.has(spec.id) ? `/trains/${spec.id}.webp` : null;
}

/** Steam store page for the DLC a unit requires, for the "needs DLC" badge. */
export function steamDlcUrl(dlcId: string): string {
  return `https://store.steampowered.com/app/${dlcId}`;
}
