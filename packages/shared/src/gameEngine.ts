import { POWERS, type Power } from './types';
import { initialOwnership, initialUnits } from './map';
import type { GameState } from './protocol';

export function emptyPerNation<T>(value: () => T): Record<string, T> {
  const o: Record<string, T> = {};
  for (const p of POWERS) o[p] = value();
  return o;
}

export function createInitialGameState(id: string, code: string): GameState {
  return {
    id,
    code,
    status: 'lobby',
    phase: { year: 1901, season: 'SPRING', kind: 'MOVE' },
    units: initialUnits(),
    dislodged: [],
    ownership: initialOwnership(),
    orders: emptyPerNation(() => ({})),
    retreatOrders: emptyPerNation(() => ({})),
    buildOrders: emptyPerNation(() => []),
    submitted: emptyPerNation(() => false),
    players: [],
    timer: { kind: 'none', endsAt: null, remaining: null, running: false },
    movePhaseStarted: false,
    winner: null,
    retreatCtx: null,
    adjustCtx: null,
    lastMovementReview: null,
    log: [],
  };
}

/** Units belonging to a power. */
export function unitsOf(state: GameState, power: Power) {
  return state.units.filter((u) => u.power === power);
}

/** Supply centers currently owned by a power. */
export function centersOf(state: GameState, power: Power): string[] {
  return Object.entries(state.ownership)
    .filter(([, owner]) => owner === power)
    .map(([prov]) => prov);
}

export function phaseLabel(state: GameState): string {
  const { year, season, kind } = state.phase;
  const s = season.charAt(0) + season.slice(1).toLowerCase();
  const k = kind === 'MOVE' ? 'Movement' : kind === 'RETREAT' ? 'Retreats' : 'Adjustments';
  return `${s} ${year} — ${k}`;
}
