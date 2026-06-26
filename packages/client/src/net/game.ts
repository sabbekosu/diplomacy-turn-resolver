import { create } from 'zustand';
import type { ClientMsg, GameState, Power, PublicPlayer, ServerMsg } from '@diplomacy/shared';

export interface Identity {
  gameId: string;
  code: string;
  token: string;
  playerId: string;
  isGM: boolean;
}

interface GameStore {
  connected: boolean;
  identity: Identity | null;
  state: GameState | null;
  error: string | null;
  send: (msg: ClientMsg) => void;
  clearError: () => void;
  leave: () => void;
}

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
const SESSION_KEY = 'diplomacy.session';

function loadSession(): { gameId: string; token: string } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function saveSession(gameId: string, token: string) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ gameId, token }));
}
function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export const useGame = create<GameStore>((set) => ({
  connected: false,
  identity: null,
  state: null,
  error: null,
  send: (msg) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  },
  clearError: () => set({ error: null }),
  leave: () => {
    clearSession();
    set({ identity: null, state: null, error: null });
  },
}));

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${proto}://${location.host}/ws`);

  socket.onopen = () => {
    useGame.setState({ connected: true });
    const s = loadSession();
    if (s) socket!.send(JSON.stringify({ t: 'reconnect', gameId: s.gameId, token: s.token }));
  };
  socket.onclose = () => {
    useGame.setState({ connected: false });
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 1000);
  };
  socket.onmessage = (e) => {
    let msg: ServerMsg;
    try {
      msg = JSON.parse(e.data.toString());
    } catch {
      return;
    }
    if (msg.t === 'identity') {
      saveSession(msg.gameId, msg.token);
      useGame.setState({
        identity: {
          gameId: msg.gameId,
          code: msg.code,
          token: msg.token,
          playerId: msg.playerId,
          isGM: msg.isGM,
        },
      });
    } else if (msg.t === 'state') {
      useGame.setState({ state: msg.state });
    } else if (msg.t === 'error') {
      if (msg.message === 'Session expired') {
        clearSession();
        useGame.setState({ identity: null, state: null });
      }
      useGame.setState({ error: msg.message });
    }
  };
}

connect();

// ---- selectors -----------------------------------------------------------

export function mePlayer(): PublicPlayer | null {
  const { identity, state } = useGame.getState();
  if (!identity || !state) return null;
  return state.players.find((p) => p.id === identity.playerId) ?? null;
}

export function myNation(): Power | null {
  return mePlayer()?.nation ?? null;
}
