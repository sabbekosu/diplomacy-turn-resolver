import type { WebSocket } from 'ws';
import { customAlphabet } from 'nanoid';
import {
  createInitialGameState,
  type GameState,
  type Power,
  type PublicPlayer,
  type ServerMsg,
} from '@diplomacy/shared';
import { loadAllGames, persistGame, persistToken, lookupToken } from './db';

const newId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 12);
const newToken = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', 24);
const newCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 4);

export interface Room {
  state: GameState;
  sockets: Map<string, Set<WebSocket>>; // playerId -> sockets
  timer?: ReturnType<typeof setTimeout>;
  timerNext?: number; // queued writing-timer seconds for negotiation auto-chain
}

const rooms = new Map<string, Room>();
const codeIndex = new Map<string, string>(); // code -> gameId

export function initRooms(): void {
  for (const state of loadAllGames()) {
    // everyone starts disconnected after a restart
    for (const p of state.players) p.connected = false;
    rooms.set(state.id, { state, sockets: new Map() });
    codeIndex.set(state.code, state.id);
  }
  console.log(`[rooms] loaded ${rooms.size} game(s) from disk`);
}

export function getRoom(gameId: string): Room | undefined {
  return rooms.get(gameId);
}

export function findByCode(code: string): Room | undefined {
  const id = codeIndex.get(code.toUpperCase());
  return id ? rooms.get(id) : undefined;
}

export function send(ws: WebSocket, msg: ServerMsg): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

export function broadcast(room: Room): void {
  const msg: ServerMsg = { t: 'state', state: room.state };
  const data = JSON.stringify(msg);
  for (const set of room.sockets.values()) for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(data);
}

/** Apply a mutation, persist, and broadcast. */
export function commit(room: Room, mutate: (s: GameState) => void): void {
  mutate(room.state);
  persistGame(room.state);
  broadcast(room);
}

/** Replace the whole game state (used after resolution), persist, and broadcast. */
export function replaceState(room: Room, next: GameState): void {
  room.state = next;
  persistGame(next);
  broadcast(room);
}

export function clearRoomTimer(room: Room): void {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = undefined;
  }
}

export function createGame(name: string): { room: Room; token: string; playerId: string } {
  const id = newId();
  let code = newCode();
  while (codeIndex.has(code)) code = newCode();
  const state = createInitialGameState(id, code);
  const playerId = newId();
  const player: PublicPlayer = { id: playerId, name: name || 'GM', nation: null, isGM: true, connected: false };
  state.players.push(player);
  const room: Room = { state, sockets: new Map() };
  rooms.set(id, room);
  codeIndex.set(code, id);
  const token = newToken();
  persistToken(token, id, playerId);
  persistGame(state);
  return { room, token, playerId };
}

export function joinGame(code: string, name: string): { room: Room; token: string; playerId: string } | null {
  const room = findByCode(code);
  if (!room) return null;
  const playerId = newId();
  const player: PublicPlayer = { id: playerId, name: name || 'Player', nation: null, isGM: false, connected: false };
  const token = newToken();
  persistToken(token, room.state.id, playerId);
  commit(room, (s) => s.players.push(player));
  return { room, token, playerId };
}

export function resolveToken(token: string): { room: Room; playerId: string } | null {
  const rec = lookupToken(token);
  if (!rec) return null;
  const room = rooms.get(rec.gameId);
  if (!room) return null;
  if (!room.state.players.some((p) => p.id === rec.playerId)) return null;
  return { room, playerId: rec.playerId };
}

export function attachSocket(room: Room, playerId: string, ws: WebSocket): void {
  let set = room.sockets.get(playerId);
  if (!set) {
    set = new Set();
    room.sockets.set(playerId, set);
  }
  set.add(ws);
  setConnected(room, playerId, true);
}

export function detachSocket(room: Room, playerId: string, ws: WebSocket): void {
  const set = room.sockets.get(playerId);
  set?.delete(ws);
  if (!set || set.size === 0) setConnected(room, playerId, false);
}

function setConnected(room: Room, playerId: string, connected: boolean): void {
  const p = room.state.players.find((x) => x.id === playerId);
  if (p && p.connected !== connected) commit(room, () => (p.connected = connected));
}

export function playerOf(room: Room, playerId: string): PublicPlayer | undefined {
  return room.state.players.find((p) => p.id === playerId);
}

/** The nation a player may currently act as: their claimed nation, or (for the GM) the nation they're filling in for. */
export function actingNation(room: Room, playerId: string, gmTakeover: Map<string, Power | null>): Power | null {
  const p = playerOf(room, playerId);
  if (!p) return null;
  if (p.isGM) return gmTakeover.get(playerId) ?? null;
  return p.nation;
}
