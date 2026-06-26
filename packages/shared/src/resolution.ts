import { adjudicate, type DislodgedUnit } from './adjudicator';
import {
  armyNeighbors,
  fleetNeighbors,
  unitLocId,
  getProvince,
  baseProvince,
  coastOf,
  locId,
  SUPPLY_CENTERS,
  homeCenters,
} from './map';
import { POWERS, type Order, type Power, type UnitState } from './types';
import type { GameState, AdjustContext, RetreatContext } from './protocol';
import { emptyPerNation } from './gameEngine';

const clone = <T>(v: T): T =>
  typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));

function mergedOrders(state: GameState): Record<string, Order> {
  const m: Record<string, Order> = {};
  for (const nation of POWERS) for (const [prov, o] of Object.entries(state.orders[nation])) m[prov] = o;
  return m;
}

/** Reset per-phase scratch state when entering a new phase. */
function enterPhase(state: GameState): void {
  state.orders = emptyPerNation(() => ({}));
  state.retreatOrders = emptyPerNation(() => ({}));
  state.buildOrders = emptyPerNation(() => []);
  state.submitted = emptyPerNation(() => false);
  state.timer = { kind: 'none', endsAt: null, remaining: null, running: false };
  state.movePhaseStarted = false;
}

// ---------------------------------------------------------------------------
// Movement resolution
// ---------------------------------------------------------------------------

export function resolveMovement(state: GameState): GameState {
  const next = clone(state);
  const orders = mergedOrders(state);
  const result = adjudicate(state.units, orders);
  next.lastMovementReview = {
    phase: { ...state.phase },
    units: clone(state.units),
    ownership: clone(state.ownership),
    orders: clone(state.orders),
    successfulMoves: Object.values(orders).filter((order) => order.type === 'move' && result.outcomes[order.unit] === 'success'),
  };
  next.units = result.resolved;
  next.dislodged = result.dislodged;
  next.log.push(`${seasonWord(state)} ${state.phase.year} movement resolved.`);

  if (result.dislodged.length > 0) {
    enterPhase(next);
    next.phase = { ...next.phase, kind: 'RETREAT' };
    next.retreatCtx = buildRetreatContext(next.units, result.dislodged, result.contested);
    next.dislodged = result.dislodged;
    return next;
  }
  return advanceAfterCombat(next);
}

// ---------------------------------------------------------------------------
// Retreat resolution
// ---------------------------------------------------------------------------

export function buildRetreatContext(
  survivors: UnitState[],
  dislodged: DislodgedUnit[],
  contested: string[],
): RetreatContext {
  const occupied = new Set(survivors.map((u) => u.province));
  const contestedSet = new Set(contested);
  const options: Record<string, string[]> = {};
  for (const d of dislodged) {
    const u = d.unit;
    const locs: string[] =
      u.type === 'A'
        ? armyNeighbors(u.province).map((p) => p)
        : fleetNeighbors(unitLocId(u));
    options[u.province] = locs.filter((loc) => {
      const base = baseProvince(loc);
      if (occupied.has(base)) return false;
      if (base === d.attackedFrom) return false;
      if (contestedSet.has(base)) return false;
      return true;
    });
  }
  return { dislodged, options };
}

export function resolveRetreats(state: GameState): GameState {
  const next = clone(state);
  const ctx = state.retreatCtx;
  const retreats = new Map<string, { unit: UnitState; dest: string; coast: any }>();
  if (ctx) {
    for (const d of ctx.dislodged) {
      const order = state.retreatOrders[d.unit.power]?.[d.unit.province];
      const opts = ctx.options[d.unit.province] ?? [];
      if (order && order.dest && opts.some((o) => baseProvince(o) === order.dest)) {
        const chosen =
          opts.find((o) => baseProvince(o) === order.dest && (order.destCoast ? coastOf(o) === order.destCoast : true)) ??
          opts.find((o) => baseProvince(o) === order.dest)!;
        retreats.set(d.unit.province, { unit: d.unit, dest: baseProvince(chosen), coast: coastOf(chosen) });
      }
      // else: disband (no entry)
    }
    // conflicts: two units retreating to the same province both disband
    const destCount = new Map<string, number>();
    for (const r of retreats.values()) destCount.set(r.dest, (destCount.get(r.dest) ?? 0) + 1);
    for (const [from, r] of [...retreats]) if ((destCount.get(r.dest) ?? 0) > 1) retreats.delete(from);
    for (const r of retreats.values()) next.units.push({ ...r.unit, province: r.dest, coast: r.coast });
  }
  next.dislodged = [];
  next.retreatCtx = null;
  next.log.push(`${seasonWord(state)} ${state.phase.year} retreats resolved.`);
  return advanceAfterCombat(next);
}

// ---------------------------------------------------------------------------
// Phase transitions
// ---------------------------------------------------------------------------

function advanceAfterCombat(state: GameState): GameState {
  const season = state.phase.season;
  if (season === 'SPRING') {
    enterPhase(state);
    state.phase = { year: state.phase.year, season: 'FALL', kind: 'MOVE' };
    return state;
  }
  // FALL just finished -> update ownership, check victory, maybe winter
  recomputeOwnership(state);
  const winner = checkWinner(state);
  if (winner) {
    state.winner = winner;
    state.status = 'finished';
    state.log.push(`${winner} controls 18+ supply centers and wins the game!`);
    enterPhase(state);
    return state;
  }
  const adjust = adjustmentContext(state);
  const needsWinter = POWERS.some((p) => adjust.delta[p] < 0 || (adjust.delta[p] > 0 && adjust.buildable[p].length > 0));
  enterPhase(state);
  if (needsWinter) {
    state.phase = { year: state.phase.year, season: 'WINTER', kind: 'BUILD' };
    state.adjustCtx = adjust;
  } else {
    state.phase = { year: state.phase.year + 1, season: 'SPRING', kind: 'MOVE' };
    state.adjustCtx = null;
  }
  return state;
}

/** Standard rule: a power gains an SC by occupying it; unoccupied SCs keep their owner. */
export function recomputeOwnership(state: GameState): void {
  for (const sc of SUPPLY_CENTERS) {
    const occupant = state.units.find((u) => u.province === sc);
    if (occupant) state.ownership[sc] = occupant.power;
  }
}

export function checkWinner(state: GameState): Power | null {
  for (const p of POWERS) {
    const count = Object.values(state.ownership).filter((o) => o === p).length;
    if (count >= 18) return p;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Winter adjustments
// ---------------------------------------------------------------------------

export function adjustmentContext(state: GameState): AdjustContext {
  const delta: Record<string, number> = {};
  const buildable: Record<string, string[]> = {};
  const occupied = new Set(state.units.map((u) => u.province));
  for (const p of POWERS) {
    const centers = Object.values(state.ownership).filter((o) => o === p).length;
    const units = state.units.filter((u) => u.power === p).length;
    delta[p] = centers - units;
    buildable[p] = homeCenters(p).filter((c) => state.ownership[c] === p && !occupied.has(c));
  }
  return { delta, buildable };
}

export function resolveAdjustments(state: GameState): GameState {
  const next = clone(state);
  const ctx = adjustmentContext(next);
  for (const power of POWERS) {
    const delta = ctx.delta[power];
    const orders = next.buildOrders[power] ?? [];
    if (delta > 0) {
      // builds (cap at allowance and buildable home centers)
      const allowed = Math.min(delta, ctx.buildable[power].length);
      let built = 0;
      const used = new Set<string>();
      for (const o of orders) {
        if (o.type !== 'build' || !o.province) continue;
        if (built >= allowed) break;
        if (!ctx.buildable[power].includes(o.province) || used.has(o.province)) continue;
        used.add(o.province);
        next.units.push({ power, type: o.unitType ?? 'A', province: o.province, coast: o.coast ?? null });
        built++;
      }
    } else if (delta < 0) {
      // disbands
      const need = -delta;
      const toDisband = new Set<string>();
      for (const o of orders) {
        if (o.type === 'disband' && o.province && toDisband.size < need) toDisband.add(o.province);
      }
      // civil disorder: auto-complete if the player under-specified
      if (toDisband.size < need) {
        for (const u of autoDisbandOrder(next, power)) {
          if (toDisband.size >= need) break;
          toDisband.add(u);
        }
      }
      next.units = next.units.filter((u) => !(u.power === power && toDisband.has(u.province)));
    }
  }
  next.adjustCtx = null;
  next.log.push(`Winter ${state.phase.year} adjustments resolved.`);
  enterPhase(next);
  next.phase = { year: state.phase.year + 1, season: 'SPRING', kind: 'MOVE' };
  return next;
}

/** Deterministic civil-disorder removal order: units farthest (by name) — simple, stable. */
function autoDisbandOrder(state: GameState, power: Power): string[] {
  return state.units
    .filter((u) => u.power === power)
    .map((u) => u.province)
    .sort();
}

function seasonWord(state: GameState): string {
  const s = state.phase.season;
  return s.charAt(0) + s.slice(1).toLowerCase();
}

void locId;
void getProvince;
