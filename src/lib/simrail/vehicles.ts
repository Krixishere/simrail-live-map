/**
 * Vehicle identification.
 *
 * The `Vehicles` array arrives as opaque asset paths. The wiki only ever shows
 * the simple EMU form, but live servers use a much richer grammar — this parser
 * is written against 1138 distinct strings sampled from de1/en1/pl1/cz1:
 *
 *   family / type [_ uicNumber] [: brakeRegime [: loadWeight]] [@ Cargo]
 *
 *   EN57/EN57-1316                                    passenger EMU
 *   EN57/EN71-002                                     family ≠ type, so read the type
 *   412W/412W_33565300177-6:P:48@Coal                 open wagon, 48 t of coal
 *   629Z/629Z_31514960133-0:P:0                       same wagon type, empty (0 t)
 *   441V/441V_31516635283-3:P:52@Coal                 self-discharging hopper
 *   629Z/629Z_31514960133-0:P:76@RandomContainer2x40  container flat
 *   406Ra/406Ra_34517981215-0:P:42@Ethanol            tank wagon
 *   412W/412W_v4_364-9 Variant:P:41@Ballast           skin variant
 *   163_035-9:P                                       loco, no family segment
 *
 * The segment after the colon is the wagon's brake regime — `G`/`P`/`R`
 * (towarowy/pośredni/szybki — goods/passenger/rapid), a real PKP freight
 * setting, not a meaningless flag. When a second colon segment follows, it is
 * the load weight in tonnes: an empty wagon reads `:P:0`, the same wagon
 * loaded with coal reads `:P:48@Coal`. This fell out of testing against live
 * data — the same wagon UIC-style number recurs across a train with different
 * weights and cargo, which only makes sense if that trailing number is a
 * per-instance load, not a fixed property of the wagon.
 *
 * Vehicle photographs and real specs (producer, tare weight, length, max
 * speed): SimRail's own API publishes none of this. `data/railcars.json` is
 * vendored from `simrail/map-v2` (AGPL-3.0) for exactly this — see the
 * "Relationship to simrail/map-v2" section in the README. Its photos cover
 * locomotives and EMUs only (110 of 151 entries); a few wagon types get a
 * freely licensed photo from `wagonPhotos.ts` instead. Anything not in the
 * table still falls back to the heuristics below.
 */

import {
  lookupRailcarSpec,
  lookupRailcarSpecByType,
  railcarImageUrl,
  type RailcarSpec,
} from './railcarSpecs';
import { wagonPhoto, type VehiclePhotoCredit } from './wagonPhotos';

export type VehicleCategory =
  | 'emu'
  | 'electric-loco'
  | 'diesel-loco'
  | 'passenger-car'
  | 'open-wagon' // węglarka / gondola
  | 'hopper' // samowyładowczy
  | 'flat-wagon' // platforma / container flat
  | 'tank-wagon' // cysterna
  | 'freight-car'
  | 'unknown';

export type CargoKind =
  | 'coal'
  | 'ballast'
  | 'sand'
  | 'wood'
  | 'petrol'
  | 'ethanol'
  | 'gas'
  | 'containers'
  | 'other';

export interface Cargo {
  kind: CargoKind;
  /** e.g. `2x40` for a container load, when the asset encodes it. */
  detail: string | null;
}

/** Polish freight brake regime: towarowy / pośredni / szybki (goods/passenger/rapid). */
export type BrakeRegime = 'G' | 'P' | 'R';

export interface VehicleInfo {
  /** Original string — stable React key. */
  raw: string;
  /** Type designation, e.g. `EN57`, `412W`, `163`. */
  typeCode: string;
  /** Readable name shown in the UI. */
  model: string;
  /** Road or UIC number when present. */
  number: string | null;
  category: VehicleCategory;
  cargo: Cargo | null;
  brakeRegime: BrakeRegime | null;
  /** Load weight in tonnes. `0` for an empty wagon, `null` when not encoded. */
  loadWeight: number | null;
  /** True for anything that pulls or drives itself. */
  isTraction: boolean;
  /** Real specs from the vendored railcar table, when this exact unit is in it. */
  spec: RailcarSpec | null;
  /**
   * True when `spec` is this exact unit; false when it was matched by type
   * only (another wagon or coach of the same series).
   */
  specExact: boolean;
  /** Real-world type designation, e.g. `Eaos` for a `412W`, when known. */
  designation: string | null;
  /**
   * `/trains/{id}.webp` for the ~110 locomotives/EMUs with a photo, or
   * `/wagons/{type}.webp` for wagon types with a freely licensed photo.
   */
  imageUrl: string | null;
  /** Author and licence of `imageUrl`, when the photo needs attribution. */
  imageCredit: VehiclePhotoCredit | null;
}

/** Traction classes, matched longest-prefix-first. */
const TRACTION_RULES: { prefix: string; category: VehicleCategory }[] = [
  { prefix: 'EN', category: 'emu' },
  { prefix: 'ED', category: 'emu' },
  { prefix: 'EP', category: 'electric-loco' },
  { prefix: 'ET', category: 'electric-loco' },
  { prefix: 'EU', category: 'electric-loco' },
  { prefix: 'E6', category: 'electric-loco' },
  { prefix: 'E18', category: 'electric-loco' },
  // Newag Impuls EMU (`Impuls/36wed-001`) — digits first, so no letter prefix.
  { prefix: '36WE', category: 'emu' },
  // Steam (`Ty2/Ty2-70`): no steam silhouette exists, and the diesel one is
  // the closest no-pantograph body.
  { prefix: 'TY', category: 'diesel-loco' },
  { prefix: 'SM', category: 'diesel-loco' },
  { prefix: 'SU', category: 'diesel-loco' },
  { prefix: 'ST', category: 'diesel-loco' },
  { prefix: 'SP', category: 'diesel-loco' },
];

/**
 * Polish freight wagon letter classes. The trailing letters of the type code
 * identify the body, e.g. `412W` is an open wagon, `406Ra` a tank.
 */
const WAGON_SUFFIX_RULES: { suffix: string; category: VehicleCategory }[] = [
  { suffix: 'Ra', category: 'tank-wagon' },
  { suffix: 'R', category: 'tank-wagon' },
  { suffix: 'W', category: 'open-wagon' },
  { suffix: 'V', category: 'hopper' },
  { suffix: 'Z', category: 'flat-wagon' },
  { suffix: 'S', category: 'flat-wagon' },
  { suffix: 'K', category: 'open-wagon' },
  { suffix: 'X', category: 'freight-car' },
];

const MODEL_NAMES: Record<string, string> = {
  EN57: 'EN57 „Kibel”',
  EN71: 'EN71',
  EN76: 'EN76 Elf',
  EN96: 'EN96 Elf',
  ED250: 'ED250 Pendolino',
  EP07: 'EP07',
  EP08: 'EP08',
  EP09: 'EP09',
  ET22: 'ET22 „Byk”',
  ET41: 'ET41',
  EU07: 'EU07',
  E186: 'E186 Traxx',
  EU43: 'EU43 Traxx',
  '36WED': '36WEd Impuls',
  TY2: 'Ty2',
  E6ACT: 'E6ACT Dragon',
  SM42: 'SM42 „Tamara”',
  SU45: 'SU45',
  SU46: 'SU46',
  ST44: 'ST44 „Gagarin”',
  // Czech classes seen on cz1/de1.
  '163': 'ČD 163',
  '363': 'ČD 363',
  '371': 'ČD 371',
};

function parseCargo(token: string | undefined): Cargo | null {
  if (!token) return null;

  // `RandomContainer2x40`, `GasContainer3x20`, `RandomContainerAll`, `Coal`…
  const containerMatch = /^(Random|Gas)Container(.*)$/i.exec(token);
  if (containerMatch) {
    const detail = containerMatch[2] && containerMatch[2] !== 'All' ? containerMatch[2] : null;
    return {
      kind: containerMatch[1]?.toLowerCase() === 'gas' ? 'gas' : 'containers',
      detail: detail ? detail.replace(/x/i, '×') : null,
    };
  }

  const simple: Record<string, CargoKind> = {
    coal: 'coal',
    ballast: 'ballast',
    sand: 'sand',
    woodlogs: 'wood',
    petrol: 'petrol',
    ethanol: 'ethanol',
  };

  return { kind: simple[token.toLowerCase()] ?? 'other', detail: null };
}

function isBrakeRegime(value: string | undefined): value is BrakeRegime {
  return value === 'G' || value === 'P' || value === 'R';
}

/** `"48"` -> 48. Guards against a malformed or missing segment. */
function parseLoadWeight(token: string | undefined): number | null {
  if (!token) return null;
  const digits = token.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

export function parseVehicle(raw: string): VehicleInfo {
  // 1. Cargo lives after '@'.
  const [beforeCargo = raw, cargoToken] = raw.split('@');
  const cargo = parseCargo(cargoToken);

  // 2. Brake regime and load weight live after ':' — see the module note above.
  const colonParts = beforeCargo.split(':');
  const main = (colonParts[0] ?? beforeCargo).trim();
  const brakeRegime = isBrakeRegime(colonParts[1]) ? colonParts[1] : null;
  const loadWeight = colonParts.length >= 3 ? parseLoadWeight(colonParts[2]) : null;

  // 3. The family segment is redundant when a type follows it.
  const segments = main.split('/');
  const typePart = (segments.length > 1 ? segments.slice(1).join('/') : segments[0]) ?? main;

  // 4. Separate the type code from the road/UIC number.
  //    "412W_33565300177-6" -> 412W + 33565300177-6
  //    "EN57-1316"          -> EN57 + 1316
  //    "412W_v4_364-9 Variant" -> 412W + 364-9
  let typeCode: string;
  let number: string | null;

  const underscore = typePart.indexOf('_');
  if (underscore > 0) {
    typeCode = typePart.slice(0, underscore);
    const tail = typePart.slice(underscore + 1).replace(/\s*Variant\s*$/i, '');
    // Skin variants add a `v4_` segment before the real number.
    number = tail.replace(/^v\d+_/i, '') || null;
  } else {
    const dash = typePart.lastIndexOf('-');
    if (dash > 0) {
      typeCode = typePart.slice(0, dash);
      number = typePart.slice(dash + 1) || null;
    } else {
      typeCode = typePart;
      number = null;
    }
  }

  typeCode = typeCode.trim();
  const upper = typeCode.toUpperCase();

  // 5. Category: traction prefixes first, then wagon body letters.
  const traction = [...TRACTION_RULES]
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .find((r) => upper.startsWith(r.prefix));

  let category: VehicleCategory;
  if (traction) {
    category = traction.category;
  } else if (/^\d{3}$/.test(typeCode)) {
    // Bare three-digit class — Czech/Slovak numbering, e.g. 163, 363, 371.
    category = 'electric-loco';
  } else {
    const wagon = WAGON_SUFFIX_RULES.find((r) => typeCode.endsWith(r.suffix));
    category = wagon?.category ?? (cargo ? 'freight-car' : 'passenger-car');
  }

  // 6. Real specs, when this exact unit is in the vendored table. `main` is
  // the live `family/type` string, which is exactly how the table keys it.
  const exactSpec = lookupRailcarSpec(main);
  const spec = exactSpec ?? lookupRailcarSpecByType(typeCode);
  const photo = wagonPhoto(typeCode);
  // A traction unit's photo shows that exact unit; a different unit of the
  // same class is close enough to show too (same body, other number).
  const imageUrl = (spec ? railcarImageUrl(spec) : null) ?? photo?.src ?? null;
  const imageCredit = imageUrl && imageUrl === photo?.src ? photo.credit : null;

  // The table knows for certain what kind of unit this is — trust it over the
  // name heuristics above whenever they disagree on traction vs. trailer, so
  // a new class that doesn't match any prefix still reads as a locomotive.
  if (spec?.railcarType === 'ELECTRIC_MULTIPLE_UNIT' && category !== 'emu') {
    category = 'emu';
  } else if (
    spec?.railcarType === 'LOCOMOTIVE' &&
    category !== 'electric-loco' &&
    category !== 'diesel-loco'
  ) {
    category = 'electric-loco';
  }

  const isTraction =
    category === 'emu' || category === 'electric-loco' || category === 'diesel-loco';

  return {
    raw,
    typeCode,
    model: MODEL_NAMES[upper] ?? typeCode,
    number,
    category,
    cargo,
    brakeRegime,
    loadWeight,
    isTraction,
    spec,
    specExact: exactSpec !== null,
    designation: spec ? designationName(spec.designation) : null,
    imageUrl,
    imageCredit,
  };
}

/**
 * The table spells some UIC letter codes in capitals (`EAOS`, `SGS`, `UACS`);
 * they are written `Eaos`, `Sgs`, `Uacs`. Mixed-case codes stay as they are.
 */
function designationName(designation: string): string | null {
  const d = designation.trim();
  if (!d) return null;
  if (d === d.toUpperCase() && /^[A-Z]{3,}$/.test(d)) return d[0] + d.slice(1).toLowerCase();
  return d;
}

export function parseConsist(vehicles: string[]): VehicleInfo[] {
  return vehicles.map(parseVehicle);
}

/** The unit that defines the train's identity — first traction vehicle. */
export function leadVehicle(vehicles: string[]): VehicleInfo | null {
  const consist = parseConsist(vehicles);
  return consist.find((v) => v.isTraction) ?? consist[0] ?? null;
}

export const CATEGORY_COLORS: Record<VehicleCategory, string> = {
  emu: '#38bdf8',
  'electric-loco': '#a78bfa',
  'diesel-loco': '#fb923c',
  'passenger-car': '#94a3b8',
  'open-wagon': '#78716c',
  hopper: '#a8a29e',
  'flat-wagon': '#64748b',
  'tank-wagon': '#0ea5e9',
  'freight-car': '#78716c',
  unknown: '#71717a',
};
