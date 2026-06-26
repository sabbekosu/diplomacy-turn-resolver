import type { CoastId, Order, UnitState, UnitType } from './types';
import {
  armyNeighbors,
  fleetNeighbors,
  fleetLocationsForProvince,
  getProvince,
  baseProvince,
  unitLocId,
} from './map';

export interface MoveAction {
  dest: string;
  destCoast: CoastId | null;
  viaConvoy: boolean;
}
export interface SupportAction {
  target: string; // supported unit's province
  targetDest: string; // where it goes (=== target for support-hold)
}
export interface ConvoyAction {
  target: string; // army being convoyed
  targetDest: string;
}

export interface LegalActions {
  unit: string;
  type: UnitType;
  canHold: boolean;
  moves: MoveAction[];
  supports: SupportAction[];
  convoys: ConvoyAction[];
}

function unitsByProvince(units: UnitState[]): Map<string, UnitState> {
  const m = new Map<string, UnitState>();
  for (const u of units) m.set(u.province, u);
  return m;
}

/** Sea provinces currently occupied by a fleet (potential convoyers). */
function occupiedConvoySeas(units: UnitState[]): Set<string> {
  const s = new Set<string>();
  for (const u of units) {
    if (u.type === 'F' && getProvince(u.province)?.type === 'sea') s.add(u.province);
  }
  return s;
}

/** BFS over occupied seas (sea-to-sea fleet adjacency) starting from a seed set. */
function reachableSeas(seed: Iterable<string>, occupied: Set<string>): Set<string> {
  const comp = new Set<string>();
  const queue: string[] = [];
  for (const s of seed) if (occupied.has(s)) { comp.add(s); queue.push(s); }
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of fleetNeighbors(cur)) {
      const base = baseProvince(n);
      if (getProvince(base)?.type === 'sea' && occupied.has(base) && !comp.has(base)) {
        comp.add(base);
        queue.push(base);
      }
    }
  }
  return comp;
}

/** Seas directly adjacent to a coastal province (entry points for a convoy). */
function seasAdjacentToCoast(province: string): string[] {
  const seas: string[] = [];
  for (const loc of fleetLocationsForProvince(province)) {
    for (const n of fleetNeighbors(loc)) {
      const base = baseProvince(n);
      if (getProvince(base)?.type === 'sea') seas.push(base);
    }
  }
  return seas;
}

/** Coastal provinces an army at `province` could reach by convoy given current fleets. */
export function convoyDestinations(units: UnitState[], province: string): string[] {
  if (getProvince(province)?.type !== 'coast') return [];
  const occupied = occupiedConvoySeas(units);
  const comp = reachableSeas(seasAdjacentToCoast(province), occupied);
  const dests = new Set<string>();
  for (const sea of comp) {
    for (const n of fleetNeighbors(sea)) {
      const base = baseProvince(n);
      if (base !== province && getProvince(base)?.type === 'coast') dests.add(base);
    }
  }
  return [...dests];
}

/** Can a unit currently move (directly, ignoring coast) into province `p`? Used for support enumeration. */
function canReachProvince(units: UnitState[], u: UnitState, p: string): boolean {
  if (u.province === p) return false;
  if (u.type === 'A') {
    if (armyNeighbors(u.province).includes(p)) return true;
    return convoyDestinations(units, u.province).includes(p);
  }
  return fleetNeighbors(unitLocId(u)).some((n) => baseProvince(n) === p);
}

/** Provinces a unit can support into (i.e. could move a unit of its type to, ignoring coast). */
function supportReach(u: UnitState): string[] {
  if (u.type === 'A') return armyNeighbors(u.province);
  const set = new Set<string>();
  for (const n of fleetNeighbors(unitLocId(u))) set.add(baseProvince(n));
  return [...set];
}

export function legalActionsFor(units: UnitState[], province: string): LegalActions | null {
  const byProv = unitsByProvince(units);
  const u = byProv.get(province);
  if (!u) return null;

  const moves: MoveAction[] = [];
  const directDests = new Set<string>();

  if (u.type === 'A') {
    for (const dest of armyNeighbors(province)) {
      moves.push({ dest, destCoast: null, viaConvoy: false });
      directDests.add(dest);
    }
    for (const dest of convoyDestinations(units, province)) {
      if (!directDests.has(dest)) moves.push({ dest, destCoast: null, viaConvoy: true });
    }
  } else {
    for (const loc of fleetNeighbors(unitLocId(u))) {
      moves.push({ dest: baseProvince(loc), destCoast: coastPart(loc), viaConvoy: false });
    }
  }

  // supports
  const supports: SupportAction[] = [];
  const reach = supportReach(u);
  for (const p of reach) {
    // support hold of a unit sitting in p
    const occ = byProv.get(p);
    if (occ && p !== province) supports.push({ target: p, targetDest: p });
    // support a move into p by some other unit
    for (const w of units) {
      if (w.province === province || w.province === p) continue;
      if (canReachProvince(units, w, p)) supports.push({ target: w.province, targetDest: p });
    }
  }

  // convoys (fleets in a sea province only)
  const convoys: ConvoyAction[] = [];
  if (u.type === 'F' && getProvince(province)?.type === 'sea') {
    const occupied = occupiedConvoySeas(units);
    const comp = reachableSeas([province], occupied);
    const coastalAdj = new Set<string>();
    for (const sea of comp)
      for (const n of fleetNeighbors(sea)) {
        const base = baseProvince(n);
        if (getProvince(base)?.type === 'coast') coastalAdj.add(base);
      }
    for (const w of units) {
      if (w.type !== 'A') continue;
      if (!coastalAdj.has(w.province)) continue;
      for (const dest of coastalAdj) {
        if (dest !== w.province) convoys.push({ target: w.province, targetDest: dest });
      }
    }
  }

  return { unit: province, type: u.type, canHold: true, moves, supports, convoys };
}

function coastPart(loc: string): CoastId | null {
  const slash = loc.indexOf('/');
  return slash === -1 ? null : (loc.slice(slash + 1) as CoastId);
}

function sameMove(a: MoveAction, dest: string, coast: CoastId | null, via: boolean): boolean {
  return a.dest === dest && (a.destCoast ?? null) === (coast ?? null) && a.viaConvoy === via;
}

/** Validate that an order is legal in the given board state. */
export function isLegalOrder(units: UnitState[], order: Order): boolean {
  if (order.type === 'hold') return unitsByProvince(units).has(order.unit);
  const legal = legalActionsFor(units, order.unit);
  if (!legal) return false;
  if (order.type === 'move') {
    if (!order.dest) return false;
    return legal.moves.some((m) => sameMove(m, order.dest!, order.destCoast ?? null, !!order.viaConvoy));
  }
  if (order.type === 'support') {
    return legal.supports.some((s) => s.target === order.target && s.targetDest === order.targetDest);
  }
  if (order.type === 'convoy') {
    return legal.convoys.some((c) => c.target === order.target && c.targetDest === order.targetDest);
  }
  return false;
}
