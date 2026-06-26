import type { CoastId, Order, UnitState } from './types';
import {
  armyNeighbors,
  fleetNeighbors,
  fleetLocationsForProvince,
  getProvince,
  unitLocId,
  baseProvince,
} from './map';

// ---------------------------------------------------------------------------
// Movement-phase adjudicator.
//
// Implements Lucas Kruijswijk's "resolve with backup rule" algorithm:
//   - each binary decision (does a move succeed? is a support cut? does a
//     convoy have a path?) is resolved recursively;
//   - cyclic dependencies are detected and resolved by trying both guesses;
//   - genuine paradoxes invoke the backup rule: circular movement succeeds,
//     convoy paradoxes are broken with the Szykman rule (convoy fails / holds).
// ---------------------------------------------------------------------------

export type OrderOutcome =
  | 'success'
  | 'fail'
  | 'bounce'
  | 'hold'
  | 'cut'
  | 'dislodged'
  | 'convoy-disrupted'
  | 'void';

export interface DislodgedUnit {
  unit: UnitState;
  attackedFrom: string; // province the successful attacker came from (illegal retreat target)
}

export interface AdjudicationResult {
  /** surviving units in their new positions (dislodged units excluded) */
  resolved: UnitState[];
  /** units that were dislodged and must retreat or disband */
  dislodged: DislodgedUnit[];
  /** provinces where a standoff occurred (illegal retreat targets this turn) */
  contested: string[];
  /** per-ordered-unit outcome, keyed by province */
  outcomes: Record<string, OrderOutcome>;
}

type SanOrder =
  | { type: 'hold'; unit: UnitState }
  | { type: 'move'; unit: UnitState; dest: string; destCoast: CoastId | null; convoyed: boolean }
  | { type: 'support'; unit: UnitState; target: string; targetDest: string; valid: boolean }
  | { type: 'convoy'; unit: UnitState; target: string; targetDest: string };

enum DState {
  UNRESOLVED,
  GUESSING,
  RESOLVED,
}

export function adjudicate(units: UnitState[], ordersInput: Record<string, Order>): AdjudicationResult {
  const unitAt = new Map<string, UnitState>();
  for (const u of units) unitAt.set(u.province, u);

  // ---- sanitize orders --------------------------------------------------
  const orders = new Map<string, SanOrder>();
  for (const u of units) orders.set(u.province, sanitize(u, ordersInput[u.province], unitAt, units, ordersInput));

  const moveSrcs: string[] = [];
  const supportSrcs: string[] = [];
  const pathSrcs: string[] = [];
  for (const [p, o] of orders) {
    if (o.type === 'move') {
      moveSrcs.push(p);
      if (o.convoyed) pathSrcs.push(p);
    } else if (o.type === 'support' && o.valid) supportSrcs.push(p);
  }

  // movers into a given province
  const moversInto = new Map<string, string[]>();
  for (const p of moveSrcs) {
    const o = orders.get(p) as Extract<SanOrder, { type: 'move' }>;
    const arr = moversInto.get(o.dest) ?? [];
    arr.push(p);
    moversInto.set(o.dest, arr);
  }

  // supports of a particular move (src->dst) / hold (target)
  function supportsForMove(src: string, dst: string): string[] {
    return supportSrcs.filter((s) => {
      const o = orders.get(s) as Extract<SanOrder, { type: 'support' }>;
      return o.target === src && o.targetDest === dst && o.targetDest !== o.target;
    });
  }
  function supportsForHold(prov: string): string[] {
    return supportSrcs.filter((s) => {
      const o = orders.get(s) as Extract<SanOrder, { type: 'support' }>;
      return o.target === prov && o.targetDest === prov;
    });
  }

  // ---- decision store + generic resolver --------------------------------
  const st = new Map<string, { state: DState; value: boolean }>();
  const dep: string[] = [];
  const get = (k: string) => {
    let d = st.get(k);
    if (!d) {
      d = { state: DState.UNRESOLVED, value: false };
      st.set(k, d);
    }
    return d;
  };

  function resolve(key: string): boolean {
    const d = get(key);
    if (d.state === DState.RESOLVED) return d.value;
    if (d.state === DState.GUESSING) {
      if (!dep.includes(key)) dep.push(key);
      return d.value;
    }
    const oldLen = dep.length;
    d.value = false;
    d.state = DState.GUESSING;
    const r1 = adjudicateKey(key);

    if (dep.length === oldLen) {
      d.state = DState.RESOLVED;
      d.value = r1;
      return r1;
    }
    if (dep[oldLen] !== key) {
      if (!dep.includes(key)) dep.push(key);
      d.value = r1;
      return r1;
    }
    // key is the entry of a cycle — try the other guess
    while (dep.length > oldLen) get(dep.pop()!).state = DState.UNRESOLVED;
    d.value = true;
    d.state = DState.GUESSING;
    const r2 = adjudicateKey(key);
    if (r1 === r2) {
      while (dep.length > oldLen) get(dep.pop()!).state = DState.UNRESOLVED;
      d.state = DState.RESOLVED;
      d.value = r1;
      return r1;
    }
    // genuine paradox / circular dependency — apply backup rule
    const cycle = dep.slice(oldLen);
    if (!cycle.includes(key)) cycle.push(key);
    while (dep.length > oldLen) get(dep.pop()!).state = DState.UNRESOLVED;
    applyBackup(cycle);
    return resolve(key);
  }

  function applyBackup(cycle: string[]) {
    const paths = cycle.filter((k) => k.startsWith('P:'));
    if (paths.length) {
      // Szykman: convoys in the paradox fail (army holds, support not cut)
      for (const k of paths) {
        const d = get(k);
        d.state = DState.RESOLVED;
        d.value = false;
      }
    } else {
      // circular movement: every move in the cycle succeeds
      for (const k of cycle.filter((c) => c.startsWith('M:'))) {
        const d = get(k);
        d.state = DState.RESOLVED;
        d.value = true;
      }
    }
  }

  // ---- decision logic ---------------------------------------------------
  function adjudicateKey(key: string): boolean {
    const [kind, prov] = splitKey(key);
    if (kind === 'M') return moveSucceeds(prov);
    if (kind === 'C') return supportCut(prov);
    return convoyHasPath(prov);
  }

  const moveOrder = (src: string) => orders.get(src) as Extract<SanOrder, { type: 'move' }>;

  function dislodged(prov: string): boolean {
    for (const src of moversInto.get(prov) ?? []) if (resolve(`M:${src}`)) return true;
    return false;
  }

  /** the unit at `dst` is in a head-to-head with a move src->dst if it moves to src, both non-convoyed */
  function headToHeadOpponent(src: string, dst: string): string | null {
    const occ = unitAt.get(dst);
    if (!occ) return null;
    const o = orders.get(dst);
    if (o?.type === 'move' && !o.convoyed && o.dest === src) {
      const m = moveOrder(src);
      if (!m.convoyed) return dst;
    }
    return null;
  }

  function supportValid(s: string): boolean {
    const o = orders.get(s) as Extract<SanOrder, { type: 'support' }>;
    if (!o.valid) return false;
    if (resolve(`C:${s}`)) return false;
    if (dislodged(o.unit.province)) return false;
    return true;
  }

  function holdStrength(prov: string): number {
    const occ = unitAt.get(prov);
    if (!occ) return 0;
    const o = orders.get(prov)!;
    if (o.type === 'move') return resolve(`M:${prov}`) ? 0 : 1;
    return 1 + supportsForHold(prov).filter(supportValid).length;
  }

  function attackStrength(src: string): number {
    const m = moveOrder(src);
    if (m.convoyed && !resolve(`P:${src}`)) return 0;
    const dst = m.dest;
    const occ = unitAt.get(dst);
    const hh = headToHeadOpponent(src, dst);
    const occVacates =
      occ && !hh && orders.get(dst)!.type === 'move' && resolve(`M:${dst}`);
    if (!occ || occVacates) {
      return 1 + supportsForMove(src, dst).filter(supportValid).length;
    }
    // occupant stays (or head-to-head)
    if (occ.power === m.unit.power) return 0; // cannot dislodge own unit
    return (
      1 +
      supportsForMove(src, dst).filter((s) => {
        const so = orders.get(s) as Extract<SanOrder, { type: 'support' }>;
        return so.unit.power !== occ.power && supportValid(s);
      }).length
    );
  }

  function defendStrength(src: string): number {
    const m = moveOrder(src);
    return 1 + supportsForMove(src, m.dest).filter(supportValid).length;
  }

  function preventStrength(src: string): number {
    const m = moveOrder(src);
    if (m.convoyed && !resolve(`P:${src}`)) return 0;
    const hh = headToHeadOpponent(src, m.dest);
    if (hh && resolve(`M:${hh}`)) return 0; // dislodged by head-to-head opponent
    return 1 + supportsForMove(src, m.dest).filter(supportValid).length;
  }

  function moveSucceeds(src: string): boolean {
    const m = moveOrder(src);
    if (m.convoyed && !resolve(`P:${src}`)) return false;
    const as = attackStrength(src);
    if (as <= 0) return false;
    const dst = m.dest;
    const hh = headToHeadOpponent(src, dst);
    if (hh) {
      if (as <= defendStrength(hh)) return false;
    } else {
      if (as <= holdStrength(dst)) return false;
    }
    for (const other of moversInto.get(dst) ?? []) {
      if (other === src) continue;
      if (as <= preventStrength(other)) return false;
    }
    return true;
  }

  function supportCut(src: string): boolean {
    const o = orders.get(src) as Extract<SanOrder, { type: 'support' }>;
    const exceptFrom = o.targetDest; // attack from the supported-into province does not cut
    for (const attacker of moversInto.get(src) ?? []) {
      if (attacker === exceptFrom) continue;
      const am = moveOrder(attacker);
      if (am.convoyed && !resolve(`P:${attacker}`)) continue;
      return true;
    }
    return false;
  }

  function convoyHasPath(src: string): boolean {
    const m = moveOrder(src);
    const fleets = new Set<string>();
    for (const u of units) {
      if (u.type !== 'F' || getProvince(u.province)?.type !== 'sea') continue;
      const o = orders.get(u.province);
      if (o?.type === 'convoy' && o.target === src && o.targetDest === m.dest) {
        if (!dislodged(u.province)) fleets.add(u.province);
      }
    }
    return convoyPathExists(src, m.dest, fleets);
  }

  // ---- run resolution ---------------------------------------------------
  for (const p of moveSrcs) resolve(`M:${p}`);
  for (const s of supportSrcs) resolve(`C:${s}`);

  // ---- assemble result --------------------------------------------------
  const outcomes: Record<string, OrderOutcome> = {};
  const movedAway = new Set<string>();
  const resolved: UnitState[] = [];

  for (const u of units) {
    const o = orders.get(u.province)!;
    if (o.type === 'move') {
      if (resolve(`M:${u.province}`)) {
        movedAway.add(u.province);
        resolved.push({ ...u, province: o.dest, coast: o.destCoast });
        outcomes[u.province] = 'success';
      } else {
        outcomes[u.province] = o.convoyed && !resolve(`P:${u.province}`) ? 'convoy-disrupted' : 'bounce';
      }
    } else if (o.type === 'support') {
      outcomes[u.province] = !o.valid ? 'void' : resolve(`C:${u.province}`) ? 'cut' : 'success';
    } else if (o.type === 'convoy') {
      outcomes[u.province] = 'success';
    } else {
      outcomes[u.province] = 'hold';
    }
  }

  // dislodged units (stayed in place but lost their province)
  const dislodgedList: DislodgedUnit[] = [];
  for (const u of units) {
    if (movedAway.has(u.province)) continue;
    let attackedFrom: string | null = null;
    for (const src of moversInto.get(u.province) ?? []) {
      if (resolve(`M:${src}`)) {
        attackedFrom = src;
        break;
      }
    }
    if (attackedFrom) {
      dislodgedList.push({ unit: u, attackedFrom });
      outcomes[u.province] = 'dislodged';
      // remove from resolved (it was not added since it didn't move)
    } else {
      resolved.push(u);
    }
  }

  // contested provinces: ≥2 attackers bounced and nobody entered
  const contested: string[] = [];
  for (const [dst, srcs] of moversInto) {
    if (srcs.length < 2) continue;
    if (srcs.some((s) => resolve(`M:${s}`))) continue;
    contested.push(dst);
  }

  return { resolved, dislodged: dislodgedList, contested, outcomes };
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function splitKey(key: string): [string, string] {
  const i = key.indexOf(':');
  return [key.slice(0, i), key.slice(i + 1)];
}

function sanitize(
  unit: UnitState,
  order: Order | undefined,
  unitAt: Map<string, UnitState>,
  units: UnitState[],
  ordersInput: Record<string, Order>,
): SanOrder {
  if (!order || order.type === 'hold') return { type: 'hold', unit };

  if (order.type === 'move') {
    if (!order.dest) return { type: 'hold', unit };
    const dest = order.dest;
    if (unit.type === 'A') {
      const adjacent = armyNeighbors(unit.province).includes(dest);
      const hasMatchingConvoy = units.some((f) => {
        if (f.type !== 'F' || getProvince(f.province)?.type !== 'sea') return false;
        const fo = ordersInput[f.province];
        return fo?.type === 'convoy' && fo.target === unit.province && fo.targetDest === dest;
      });
      const convoyed = (!adjacent || !!order.viaConvoy) && hasMatchingConvoy;
      if (!adjacent && !convoyed) return { type: 'hold', unit }; // illegal
      return { type: 'move', unit, dest, destCoast: null, convoyed };
    }
    // fleet
    const match = fleetNeighbors(unitLocId(unit)).find(
      (n) => baseProvince(n) === dest && (order.destCoast ? n.endsWith(`/${order.destCoast}`) : true),
    );
    if (!match) return { type: 'hold', unit };
    const slash = match.indexOf('/');
    const destCoast = slash === -1 ? null : (match.slice(slash + 1) as CoastId);
    return { type: 'move', unit, dest, destCoast, convoyed: false };
  }

  if (order.type === 'support') {
    const target = order.target ?? '';
    const targetDest = order.targetDest ?? target;
    const supported = unitAt.get(target);
    let valid = !!supported && target !== unit.province;
    // supporter must be able to reach the contested province
    if (valid) {
      if (unit.type === 'A') valid = armyNeighbors(unit.province).includes(targetDest);
      else valid = fleetNeighbors(unitLocId(unit)).some((n) => baseProvince(n) === targetDest);
    }
    return { type: 'support', unit, target, targetDest, valid };
  }

  // convoy
  return { type: 'convoy', unit, target: order.target ?? '', targetDest: order.targetDest ?? '' };
}

function seasAdjacentToCoast(province: string): string[] {
  const seas: string[] = [];
  for (const loc of fleetLocationsForProvince(province))
    for (const n of fleetNeighbors(loc)) if (getProvince(baseProvince(n))?.type === 'sea') seas.push(baseProvince(n));
  return seas;
}

/** Does a chain of the given convoying fleets connect army province to dest? */
function convoyPathExists(army: string, dest: string, fleets: Set<string>): boolean {
  if (fleets.size === 0) return false;
  const start = seasAdjacentToCoast(army).filter((s) => fleets.has(s));
  const seen = new Set<string>();
  const queue = [...start];
  for (const s of start) seen.add(s);
  const destSeas = new Set(seasAdjacentToCoast(dest));
  while (queue.length) {
    const cur = queue.shift()!;
    if (destSeas.has(cur)) return true;
    for (const n of fleetNeighbors(cur)) {
      const b = baseProvince(n);
      if (fleets.has(b) && !seen.has(b)) {
        seen.add(b);
        queue.push(b);
      }
    }
  }
  return false;
}
