import type { WebSocket } from 'ws';
import {
  isLegalOrder,
  resolveMovement,
  resolveRetreats,
  resolveAdjustments,
  baseProvince,
  type ClientMsg,
  type Power,
  type PublicPlayer,
} from '@diplomacy/shared';
import { broadcast, clearRoomTimer, commit, replaceState, send, type Room } from './rooms';

export function handleGmMessage(ws: WebSocket, room: Room, player: PublicPlayer, msg: ClientMsg): void {
  switch (msg.t) {
    // ---- submission (players + GM) ----
    case 'submit':
    case 'unsubmit': {
      const nation = msg.nation ?? player.nation ?? null;
      if (!nation) return send(ws, { t: 'error', message: 'No nation to submit for' });
      if (!player.isGM && player.nation !== nation) return send(ws, { t: 'error', message: 'Not your nation' });
      if (msg.t === 'submit' && room.state.phase.kind === 'MOVE' && !room.state.movePhaseStarted)
        return send(ws, { t: 'error', message: 'You can submit once the move timer has started' });
      return commit(room, (s) => {
        s.submitted[nation] = msg.t === 'submit';
      });
    }

    // ---- retreat orders (players + GM) ----
    case 'setRetreat': {
      if (room.state.phase.kind !== 'RETREAT') return send(ws, { t: 'error', message: 'Not the retreat phase' });
      const d = room.state.retreatCtx?.dislodged.find((x) => x.unit.province === msg.order.unit);
      if (!d) return send(ws, { t: 'error', message: 'No dislodged unit there' });
      if (!canActAs(player, d.unit.power)) return send(ws, { t: 'error', message: 'Not your unit' });
      const opts = room.state.retreatCtx?.options[msg.order.unit] ?? [];
      if (msg.order.dest && !opts.some((o) => baseProvince(o) === msg.order.dest))
        return send(ws, { t: 'error', message: 'Illegal retreat' });
      return commit(room, (s) => {
        s.retreatOrders[d.unit.power][msg.order.unit] = msg.order;
      });
    }

    // ---- build / disband orders (players + GM) ----
    case 'setBuilds': {
      if (room.state.phase.kind !== 'BUILD') return send(ws, { t: 'error', message: 'Not the adjustment phase' });
      const nation = msg.nation ?? player.nation ?? null;
      if (!nation) return send(ws, { t: 'error', message: 'No nation' });
      if (!canActAs(player, nation)) return send(ws, { t: 'error', message: 'Not your nation' });
      return commit(room, (s) => {
        s.buildOrders[nation] = msg.orders;
      });
    }

    // ---- GM order override ----
    case 'setUnitOwner': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      const unit = room.state.units.find((u) => u.province === msg.province);
      if (!unit) return;
      if (msg.order && room.state.phase.kind === 'MOVE' && !isLegalOrder(room.state.units, msg.order))
        return send(ws, { t: 'error', message: 'Illegal order' });
      return commit(room, (s) => {
        if (msg.order) s.orders[unit.power][msg.province] = msg.order;
        else delete s.orders[unit.power][msg.province];
      });
    }

    // ---- GM: nation reassignment during play ----
    case 'assign': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      return commit(room, (s) => {
        if (msg.nation) for (const p of s.players) if (p.nation === msg.nation) p.nation = null;
        const target = s.players.find((p) => p.id === msg.playerId);
        if (target) target.nation = msg.nation;
      });
    }

    // ---- GM: timers ----
    case 'startTimer': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      return startTimer(room, msg.kind, msg.seconds, msg.nextSeconds);
    }
    case 'pauseTimer': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      clearRoomTimer(room);
      return commit(room, (s) => {
        if (s.timer.running && s.timer.endsAt) {
          s.timer.remaining = Math.max(0, s.timer.endsAt - Date.now());
          s.timer.endsAt = null;
          s.timer.running = false;
        }
      });
    }
    case 'resumeTimer': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      if (!room.state.timer.remaining) return;
      const secs = room.state.timer.remaining / 1000;
      return startTimer(room, room.state.timer.kind === 'none' ? 'writing' : room.state.timer.kind, secs, room.timerNext);
    }
    case 'addTime': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      return commit(room, (s) => {
        if (s.timer.running && s.timer.endsAt) s.timer.endsAt += msg.seconds * 1000;
        else if (s.timer.remaining != null) s.timer.remaining += msg.seconds * 1000;
      });
    }
    case 'skipTimer': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      return expireTimer(room);
    }

    // ---- GM: resolve the current phase ----
    case 'resolve': {
      if (!player.isGM) return send(ws, { t: 'error', message: 'GM only' });
      return resolveCurrentPhase(room);
    }

    default:
      return send(ws, { t: 'error', message: 'Unknown action' });
  }
}

function canActAs(player: PublicPlayer, nation: Power): boolean {
  return player.isGM || player.nation === nation;
}

// ---------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------

function startTimer(room: Room, kind: 'negotiation' | 'writing', seconds: number, nextSeconds?: number): void {
  clearRoomTimer(room);
  room.timerNext = kind === 'negotiation' ? nextSeconds : undefined;
  const endsAt = Date.now() + seconds * 1000;
  commit(room, (s) => {
    s.timer = { kind, endsAt, remaining: null, running: true };
    if (kind === 'writing') s.movePhaseStarted = true;
  });
  room.timer = setTimeout(() => expireTimer(room), Math.max(0, seconds * 1000));
}

function expireTimer(room: Room): void {
  clearRoomTimer(room);
  const kind = room.state.timer.kind;
  const next = room.timerNext;
  room.timerNext = undefined;
  if (kind === 'negotiation' && next && next > 0) {
    // auto-chain into the move-writing timer
    return startTimer(room, 'writing', next);
  }
  // writing (or un-chained negotiation) just stops; GM resolves manually
  commit(room, (s) => {
    s.timer = { kind, endsAt: null, remaining: 0, running: false };
  });
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

function resolveCurrentPhase(room: Room): void {
  clearRoomTimer(room);
  room.timerNext = undefined;
  const kind = room.state.phase.kind;
  const next =
    kind === 'MOVE'
      ? resolveMovement(room.state)
      : kind === 'RETREAT'
        ? resolveRetreats(room.state)
        : resolveAdjustments(room.state);
  replaceState(room, next);
  void broadcast;
}
