import type { WebSocket } from 'ws';
import {
  getProvince,
  isLegalOrder,
  type ClientMsg,
  type Power,
  type PublicPlayer,
  type UnitState,
} from '@diplomacy/shared';
import {
  attachSocket,
  broadcast,
  commit,
  createGame,
  detachSocket,
  joinGame,
  playerOf,
  resolveToken,
  send,
  type Room,
} from './rooms';
import { handleGmMessage } from './phaseEngine';

interface Ctx {
  room?: Room;
  playerId?: string;
}

function err(ws: WebSocket, message: string) {
  send(ws, { t: 'error', message });
}

function canActAs(player: PublicPlayer, nation: Power): boolean {
  return player.isGM || player.nation === nation;
}

export function handleConnection(ws: WebSocket): void {
  const ctx: Ctx = {};

  ws.on('message', (data) => {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return err(ws, 'bad message');
    }
    try {
      route(ws, ctx, msg);
    } catch (e) {
      console.error('handler error', e);
      err(ws, 'server error');
    }
  });

  ws.on('close', () => {
    if (ctx.room && ctx.playerId) detachSocket(ctx.room, ctx.playerId, ws);
  });
}

function establish(ws: WebSocket, ctx: Ctx, room: Room, playerId: string, token: string) {
  ctx.room = room;
  ctx.playerId = playerId;
  attachSocket(room, playerId, ws);
  const p = playerOf(room, playerId)!;
  send(ws, { t: 'identity', gameId: room.state.id, code: room.state.code, token, playerId, isGM: p.isGM });
  send(ws, { t: 'state', state: room.state });
}

function route(ws: WebSocket, ctx: Ctx, msg: ClientMsg): void {
  // ---- connection establishment ----
  if (msg.t === 'create') {
    const { room, token, playerId } = createGame(msg.name);
    return establish(ws, ctx, room, playerId, token);
  }
  if (msg.t === 'join') {
    const res = joinGame(msg.code, msg.name);
    if (!res) return err(ws, 'Game not found');
    return establish(ws, ctx, res.room, res.playerId, res.token);
  }
  if (msg.t === 'reconnect') {
    const res = resolveToken(msg.token);
    if (!res || res.room.state.id !== msg.gameId) return err(ws, 'Session expired');
    return establish(ws, ctx, res.room, res.playerId, msg.token);
  }

  // ---- everything else requires an established identity ----
  const room = ctx.room;
  const playerId = ctx.playerId;
  if (!room || !playerId) return err(ws, 'Not in a game');
  const player = playerOf(room, playerId);
  if (!player) return err(ws, 'Unknown player');

  switch (msg.t) {
    case 'claim': {
      if (player.isGM) return err(ws, 'The game master does not play a nation');
      if (room.state.players.some((p) => p.id !== playerId && p.nation === msg.nation))
        return err(ws, 'That nation is already taken');
      return commit(room, (s) => {
        const me = s.players.find((p) => p.id === playerId)!;
        me.nation = msg.nation;
      });
    }
    case 'release':
      return commit(room, (s) => {
        const me = s.players.find((p) => p.id === playerId)!;
        me.nation = null;
      });

    case 'assign': {
      if (!player.isGM) return err(ws, 'GM only');
      return commit(room, (s) => {
        if (msg.nation) for (const p of s.players) if (p.nation === msg.nation) p.nation = null;
        const target = s.players.find((p) => p.id === msg.playerId);
        if (target) target.nation = msg.nation;
      });
    }

    case 'startGame': {
      if (!player.isGM) return err(ws, 'GM only');
      return commit(room, (s) => {
        if (s.status === 'lobby') {
          s.status = 'active';
          s.log.push('Game started — Spring 1901.');
        }
      });
    }

    case 'setOrder': {
      const unit = room.state.units.find((u) => u.province === msg.order.unit);
      if (!unit) return err(ws, 'No unit there');
      if (!canActAs(player, unit.power)) return err(ws, 'Not your unit');
      if (room.state.phase.kind !== 'MOVE') return err(ws, 'Not the movement phase');
      if (!isLegalOrder(room.state.units, msg.order)) return err(ws, 'Illegal order');
      return commit(room, (s) => {
        s.orders[unit.power][msg.order.unit] = msg.order;
      });
    }
    case 'clearOrder': {
      const unit = room.state.units.find((u) => u.province === msg.province);
      if (!unit) return;
      if (!canActAs(player, unit.power)) return err(ws, 'Not your unit');
      return commit(room, (s) => {
        delete s.orders[unit.power][msg.province];
      });
    }

    case 'editUnit': {
      if (!player.isGM) return err(ws, 'GM only');
      const from = msg.from ?? null;
      const moving = from ? findEditableUnit(room.state, from, !!msg.fromDislodged)?.unit : undefined;
      if (from && !moving) return err(ws, 'No unit there');
      const validation = validateManualUnit(msg.unit);
      if (validation) return err(ws, validation);
      const occupied = room.state.units.find((u) => u.province === msg.unit.province);
      if (occupied && (occupied.province !== from || msg.fromDislodged)) return err(ws, 'Destination is occupied');
      return commit(room, (s) => {
        const before = from ? findEditableUnit(s, from, !!msg.fromDislodged)?.unit ?? null : null;
        if (from && msg.fromDislodged) {
          s.dislodged = s.dislodged.filter((d) => d.unit.province !== from);
          if (s.retreatCtx) {
            s.retreatCtx.dislodged = s.retreatCtx.dislodged.filter((d) => d.unit.province !== from);
            delete s.retreatCtx.options[from];
          }
          s.units = [...s.units, msg.unit];
        } else {
          s.units = from
            ? s.units.map((u) => (u.province === from ? msg.unit : u))
            : [...s.units, msg.unit];
        }
        clearManualEditOrders(s, before, msg.unit);
        s.log.push(
          from
            ? `GM moved ${unitLabel(before ?? moving!)} to ${locLabel(msg.unit)}.`
            : `GM added ${unitLabel(msg.unit)}.`,
        );
      });
    }

    // ---- GM-only phase/timer/resolve + retreat/build orders are handled by the phase engine ----
    default:
      return handleGmMessage(ws, room, player, msg);
  }
}

function findEditableUnit(state: Room['state'], province: string, dislodged: boolean): { unit: UnitState } | null {
  if (dislodged) {
    const d = state.dislodged.find((x) => x.unit.province === province) ?? state.retreatCtx?.dislodged.find((x) => x.unit.province === province);
    return d ? { unit: d.unit } : null;
  }
  const unit = state.units.find((u) => u.province === province);
  return unit ? { unit } : null;
}

function validateManualUnit(unit: UnitState): string | null {
  const province = getProvince(unit.province);
  if (!province) return 'Unknown province';
  if (unit.type === 'A') {
    if (province.type === 'sea') return 'Armies cannot occupy sea provinces';
    if (unit.coast) return 'Armies cannot have a coast';
    return null;
  }
  if (province.type === 'land') return 'Fleets cannot occupy landlocked provinces';
  if (province.coasts.length > 0 && !unit.coast) return 'Choose a coast for that fleet';
  if (unit.coast && !province.coasts.includes(unit.coast)) return 'Invalid coast for that province';
  if (province.coasts.length === 0 && unit.coast) return 'That province does not use coast selection';
  return null;
}

function clearManualEditOrders(state: Room['state'], before: UnitState | null, after: UnitState): void {
  const touched = new Set<Power>();
  if (before) {
    delete state.orders[before.power]?.[before.province];
    delete state.retreatOrders[before.power]?.[before.province];
    state.buildOrders[before.power] = (state.buildOrders[before.power] ?? []).filter(
      (order) => order.province !== before.province,
    );
    touched.add(before.power);
  }
  delete state.orders[after.power]?.[after.province];
  delete state.retreatOrders[after.power]?.[after.province];
  state.buildOrders[after.power] = (state.buildOrders[after.power] ?? []).filter(
    (order) => order.province !== after.province,
  );
  touched.add(after.power);
  if (state.phase.kind === 'MOVE') {
    for (const power of touched) state.submitted[power] = false;
  }
}

function unitLabel(unit: UnitState): string {
  return `${unit.power} ${unit.type} ${locLabel(unit)}`;
}

function locLabel(unit: UnitState): string {
  return unit.coast ? `${unit.province}/${unit.coast}` : unit.province;
}

export { broadcast };
