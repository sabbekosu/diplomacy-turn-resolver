import type { BuildOrder, Order, PhaseId, Power, RetreatOrder, UnitState } from './types';
import type { DislodgedUnit } from './adjudicator';

// ---------------------------------------------------------------------------
// Shared game state (server-authoritative; broadcast to every client).
// Player auth tokens are NEVER part of this object.
// ---------------------------------------------------------------------------

export type GameStatus = 'lobby' | 'active' | 'finished';

export interface PublicPlayer {
  id: string;
  name: string;
  nation: Power | null;
  isGM: boolean;
  connected: boolean;
}

export type TimerKind = 'none' | 'negotiation' | 'writing';

export interface TimerState {
  kind: TimerKind;
  endsAt: number | null; // epoch ms while running
  remaining: number | null; // ms left while paused
  running: boolean;
}

export interface RetreatContext {
  dislodged: DislodgedUnit[];
  /** province -> legal retreat location ids (province or PROV/coast); empty => must disband */
  options: Record<string, string[]>;
}

export interface AdjustContext {
  /** nation -> number of builds (positive) or disbands (negative, as a negative count) */
  delta: Record<string, number>;
  /** nation -> home centers available to build on */
  buildable: Record<string, string[]>;
}

export interface MovementReview {
  phase: PhaseId;
  units: UnitState[];
  ownership: Record<string, Power | null>;
  orders: Record<string, Record<string, Order>>;
  successfulMoves: Order[];
}

export interface GameState {
  id: string;
  code: string;
  status: GameStatus;
  phase: PhaseId;
  units: UnitState[];
  dislodged: DislodgedUnit[];
  ownership: Record<string, Power | null>;
  /** drafted orders, publicly readable: nation -> province -> order */
  orders: Record<string, Record<string, Order>>;
  retreatOrders: Record<string, Record<string, RetreatOrder>>;
  buildOrders: Record<string, BuildOrder[]>;
  submitted: Record<string, boolean>;
  players: PublicPlayer[];
  timer: TimerState;
  movePhaseStarted: boolean; // move-writing has begun -> submitting allowed
  winner: Power | null;
  retreatCtx: RetreatContext | null;
  adjustCtx: AdjustContext | null;
  lastMovementReview: MovementReview | null;
  log: string[];
}

// ---------------------------------------------------------------------------
// Client -> Server
// ---------------------------------------------------------------------------

export type ClientMsg =
  | { t: 'create'; name: string }
  | { t: 'join'; code: string; name: string }
  | { t: 'reconnect'; gameId: string; token: string }
  | { t: 'claim'; nation: Power }
  | { t: 'release' }
  | { t: 'setOrder'; order: Order }
  | { t: 'clearOrder'; province: string }
  | { t: 'setRetreat'; order: RetreatOrder }
  | { t: 'setBuilds'; orders: BuildOrder[]; nation?: Power }
  | { t: 'submit'; nation?: Power }
  | { t: 'unsubmit'; nation?: Power }
  // GM controls
  | { t: 'startGame' }
  | { t: 'assign'; playerId: string; nation: Power | null }
  | { t: 'takeover'; nation: Power | null } // GM acts as a nation (null = referee)
  | { t: 'startTimer'; kind: 'negotiation' | 'writing'; seconds: number; nextSeconds?: number }
  | { t: 'pauseTimer' }
  | { t: 'resumeTimer' }
  | { t: 'addTime'; seconds: number }
  | { t: 'skipTimer' }
  | { t: 'resolve' }
  | { t: 'editUnit'; from: string | null; fromDislodged?: boolean; unit: UnitState }
  | { t: 'setUnitOwner'; province: string; order: Order | null }; // GM override of a nation's order

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

export type ServerMsg =
  | { t: 'identity'; gameId: string; code: string; token: string; playerId: string; isGM: boolean }
  | { t: 'state'; state: GameState }
  | { t: 'error'; message: string };
