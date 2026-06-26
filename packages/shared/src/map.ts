import {
  PROVINCES,
  ARMY_ADJ,
  FLEET_ADJ,
  UNIT_COORDS,
  SC_COORDS,
  PROVINCE_PATHS,
  IMPASSABLE_PATHS,
  LABELS,
  START_UNITS,
  NEUTRAL_SCS,
  VIEWBOX,
} from './generated/standardMap';
import type { CoastId, Power, ProvinceDef, UnitState, UnitType, XY, LocationId } from './types';

export { VIEWBOX, PROVINCE_PATHS, IMPASSABLE_PATHS, LABELS, NEUTRAL_SCS };

export const PROVINCE_LIST = PROVINCES as ProvinceDef[];

const BY_ID = new Map<string, ProvinceDef>(PROVINCE_LIST.map((p) => [p.id, p]));

export function getProvince(id: string): ProvinceDef | undefined {
  return BY_ID.get(baseProvince(id));
}

/** Strip a coast suffix: 'STP/sc' -> 'STP'. */
export function baseProvince(loc: LocationId): string {
  const slash = loc.indexOf('/');
  return slash === -1 ? loc : loc.slice(0, slash);
}

/** Coast part of a location id, or null. */
export function coastOf(loc: LocationId): CoastId | null {
  const slash = loc.indexOf('/');
  return slash === -1 ? null : (loc.slice(slash + 1) as CoastId);
}

/** Build a location id from a province + optional coast. */
export function locId(province: string, coast: CoastId | null | undefined): LocationId {
  return coast ? `${province}/${coast}` : province;
}

/** The location id a unit occupies (coast-qualified for multi-coast fleets). */
export function unitLocId(u: UnitState): LocationId {
  return locId(u.province, u.coast);
}

export function isSupplyCenter(province: string): boolean {
  return getProvince(province)?.sc ?? false;
}

export function homePower(province: string): Power | null {
  return getProvince(province)?.home ?? null;
}

export function provinceType(province: string) {
  return getProvince(province)?.type;
}

/** Province ids an army may step to from `province` (one step, no convoy). */
export function armyNeighbors(province: string): string[] {
  return ARMY_ADJ[baseProvince(province)] ?? [];
}

/** Fleet locations reachable from a fleet location (coast-qualified). */
export function fleetNeighbors(loc: LocationId): LocationId[] {
  return FLEET_ADJ[loc] ?? [];
}

/** All fleet location ids (sea provinces, single coasts, and PROV/coast for multi-coast). */
export function fleetLocations(): LocationId[] {
  return Object.keys(FLEET_ADJ);
}

/** The valid fleet location ids for a given province (handles multi-coast). */
export function fleetLocationsForProvince(province: string): LocationId[] {
  const p = getProvince(province);
  if (!p || p.type === 'land') return [];
  if (p.coasts.length) return p.coasts.map((c) => locId(province, c));
  return [province];
}

/** Are two base provinces army-adjacent? */
export function armyAdjacent(a: string, b: string): boolean {
  return armyNeighbors(a).includes(baseProvince(b));
}

/** Can a fleet move directly between two location ids (right coastline)? */
export function fleetAdjacent(from: LocationId, to: LocationId): boolean {
  return fleetNeighbors(from).includes(to);
}

/** Is `prov` adjacent to `loc` for the purposes of a fleet/army support reaching it? */
export function adjacentForUnit(type: UnitType, fromLoc: LocationId, toProvince: string): boolean {
  if (type === 'A') return armyAdjacent(baseProvince(fromLoc), toProvince);
  // a fleet can support into any province it could move a fleet to (any coast)
  return fleetNeighbors(fromLoc).some((n) => baseProvince(n) === baseProvince(toProvince));
}

// ---- coordinates -------------------------------------------------------

export function unitAnchor(province: string, coast: CoastId | null): XY {
  return UNIT_COORDS[locId(province, coast)] ?? UNIT_COORDS[province] ?? { x: 0, y: 0 };
}

export function scAnchor(province: string): XY | undefined {
  return SC_COORDS[province];
}

// ---- starting position --------------------------------------------------

export function initialUnits(): UnitState[] {
  return (START_UNITS as { power: Power; type: UnitType; loc: string }[]).map((u) => ({
    power: u.power,
    type: u.type,
    province: baseProvince(u.loc),
    coast: coastOf(u.loc),
  }));
}

/** Initial supply-center ownership: home centers owned, neutrals unowned. */
export function initialOwnership(): Record<string, Power | null> {
  const own: Record<string, Power | null> = {};
  for (const p of PROVINCE_LIST) if (p.sc) own[p.id] = p.home ?? null;
  return own;
}

export const SUPPLY_CENTERS: string[] = PROVINCE_LIST.filter((p) => p.sc).map((p) => p.id);

/** Home supply centers of a power. */
export function homeCenters(power: Power): string[] {
  return PROVINCE_LIST.filter((p) => p.home === power).map((p) => p.id);
}

// ---- power presentation -------------------------------------------------

export interface PowerColor {
  main: string; // unit fill / strong accent
  fill: string; // province tint when owned
  text: string; // legible text on `main`
}

export const POWER_COLORS: Record<Power, PowerColor> = {
  AUSTRIA: { main: '#d05a5a', fill: '#f0cccc', text: '#ffffff' },
  ENGLAND: { main: '#8e5fd3', fill: '#ddcdf2', text: '#ffffff' },
  FRANCE: { main: '#4a82d4', fill: '#cadcf5', text: '#ffffff' },
  GERMANY: { main: '#585f66', fill: '#d2d5d8', text: '#ffffff' },
  ITALY: { main: '#46a05a', fill: '#c8e6cf', text: '#ffffff' },
  RUSSIA: { main: '#5bb6c2', fill: '#cdeaee', text: '#06303a' },
  TURKEY: { main: '#d8b43a', fill: '#f1e3b4', text: '#3a2e06' },
};

export const NEUTRAL_LAND_FILL = '#e9e2cf';
export const SEA_FILL = '#a7c7e7';
export const IMPASSABLE_FILL = '#b9b2a2';

export function powerColor(power: Power | null): PowerColor | null {
  return power ? POWER_COLORS[power] : null;
}

export const POWER_LABEL: Record<Power, string> = {
  AUSTRIA: 'Austria',
  ENGLAND: 'England',
  FRANCE: 'France',
  GERMANY: 'Germany',
  ITALY: 'Italy',
  RUSSIA: 'Russia',
  TURKEY: 'Turkey',
};
