// ---------------------------------------------------------------------------
// Core domain types for standard Diplomacy.
// ---------------------------------------------------------------------------

export type Power = 'AUSTRIA' | 'ENGLAND' | 'FRANCE' | 'GERMANY' | 'ITALY' | 'RUSSIA' | 'TURKEY';

export const POWERS: Power[] = ['AUSTRIA', 'ENGLAND', 'FRANCE', 'GERMANY', 'ITALY', 'RUSSIA', 'TURKEY'];

export type ProvinceType = 'land' | 'sea' | 'coast';
export type CoastId = 'nc' | 'sc' | 'ec';
export type UnitType = 'A' | 'F';

export interface ProvinceDef {
  id: string;
  name: string;
  type: ProvinceType;
  sc: boolean;
  home: Power | null;
  coasts: CoastId[];
}

export interface XY {
  x: number;
  y: number;
}

/** A unit on the board. `coast` is only meaningful for fleets on a multi-coast province. */
export interface UnitState {
  power: Power;
  type: UnitType;
  province: string; // base province id, e.g. 'STP'
  coast: CoastId | null; // e.g. 'sc' for a fleet on STP south coast
}

// ---------------------------------------------------------------------------
// Move-phase orders.
//
// A single flexible shape that mirrors the tap flow:
//   pick unit -> pick action -> (move) pick destination
//                             -> (support/convoy) pick target unit + its destination
// ---------------------------------------------------------------------------

export type OrderType = 'hold' | 'move' | 'support' | 'convoy';

export interface Order {
  /** base province of the unit being ordered */
  unit: string;
  type: OrderType;
  // move
  dest?: string; // destination base province
  destCoast?: CoastId | null;
  viaConvoy?: boolean;
  // support / convoy: the action being supported or convoyed
  target?: string; // province of the unit being supported/convoyed
  targetDest?: string; // where that unit is moving (=== target for support-to-hold)
}

// ---------------------------------------------------------------------------
// Retreat & adjustment (winter) phase orders.
// ---------------------------------------------------------------------------

export interface RetreatOrder {
  /** base province the dislodged unit is retreating from */
  unit: string;
  /** destination province, or null to disband */
  dest: string | null;
  destCoast?: CoastId | null;
}

export type BuildOrderType = 'build' | 'disband' | 'waive';

export interface BuildOrder {
  type: BuildOrderType;
  // build
  province?: string;
  unitType?: UnitType;
  coast?: CoastId | null;
  // disband
  // (province identifies the unit to remove)
}

// ---------------------------------------------------------------------------
// Phases.
// ---------------------------------------------------------------------------

export type Season = 'SPRING' | 'FALL' | 'WINTER';
export type PhaseKind = 'MOVE' | 'RETREAT' | 'BUILD';

export interface PhaseId {
  year: number; // e.g. 1901
  season: Season;
  kind: PhaseKind;
}

/** A location id is a base province ('STP') or a coast-qualified province ('STP/sc'). */
export type LocationId = string;
