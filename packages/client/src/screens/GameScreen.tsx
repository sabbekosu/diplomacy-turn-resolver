import { useState } from 'react';
import {
  phaseLabel,
  POWERS,
  POWER_COLORS,
  POWER_LABEL,
  type GameState,
  type MovementReview,
  type Order,
  type Power,
} from '@diplomacy/shared';
import { BoardView } from '../board/BoardView';
import { useGame, type Identity } from '../net/game';
import { OrderEntryBoard } from '../game/OrderEntryBoard';
import { OrdersPanel } from '../game/OrdersPanel';
import { RetreatView } from '../game/RetreatView';
import { BuildView } from '../game/BuildView';
import { TimerBar } from '../game/TimerBar';
import { GmControls } from '../game/GmControls';
import { Button } from '../ui/kit';

type ReviewMode = 'successful' | 'all';

export function GameScreen({ state, identity }: { state: GameState; identity: Identity }) {
  const { send } = useGame();
  const me = state.players.find((p) => p.id === identity.playerId);
  const isGM = !!me?.isGM;
  const [focus, setFocus] = useState<Power | null>(me?.nation ?? null);
  const activePower: Power | null = isGM ? focus : (me?.nation ?? null);
  const orders = activePower ? state.orders[activePower] ?? {} : {};
  const submitted = activePower ? state.submitted[activePower] : false;
  const isMove = state.phase.kind === 'MOVE';
  const canSubmit = activePower && isMove && state.movePhaseStarted;
  const [showLog, setShowLog] = useState(false);
  const [reviewMode, setReviewMode] = useState<ReviewMode | null>(null);
  const movementReview = state.lastMovementReview ?? null;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <header
        style={{
          padding: '6px 10px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <strong>{phaseLabel(state)}</strong>
        <TimerBar timer={state.timer} />
        <span style={{ color: 'var(--muted)', fontSize: 12 }}>Code {state.code}</span>
        <button
          onClick={() => setShowLog((v) => !v)}
          style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--muted)', borderRadius: 8, padding: '4px 8px', fontSize: 12 }}
        >
          History
        </button>
        <button
          disabled={!movementReview}
          onClick={() => setReviewMode('successful')}
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            color: movementReview ? 'var(--muted)' : '#58606a',
            borderRadius: 8,
            padding: '4px 8px',
            fontSize: 12,
            cursor: movementReview ? 'pointer' : 'not-allowed',
          }}
        >
          Successful moves
        </button>
        <button
          disabled={!movementReview}
          onClick={() => setReviewMode('all')}
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            color: movementReview ? 'var(--muted)' : '#58606a',
            borderRadius: 8,
            padding: '4px 8px',
            fontSize: 12,
            cursor: movementReview ? 'pointer' : 'not-allowed',
          }}
        >
          All orders
        </button>
        <div style={{ flex: 1 }} />
        {isGM ? (
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--accent)' }}>GM viewing</span>
            <select
              value={focus ?? ''}
              onChange={(e) => setFocus((e.target.value || null) as Power | null)}
              style={{ background: 'var(--panel-2)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 8, padding: 6 }}
            >
              <option value="">All (referee)</option>
              {POWERS.map((n) => (
                <option key={n} value={n}>
                  {POWER_LABEL[n]}
                </option>
              ))}
            </select>
          </label>
        ) : activePower ? (
          <span style={{ background: POWER_COLORS[activePower].main, color: '#fff', borderRadius: 8, padding: '4px 10px', fontWeight: 700, fontSize: 13 }}>
            {POWER_LABEL[activePower]}
          </span>
        ) : (
          <span style={{ color: 'var(--muted)', fontSize: 13 }}>Spectator</span>
        )}
      </header>

      <div style={{ flex: 1, minHeight: 0, position: 'relative', background: '#0b1016' }}>
        {isMove ? (
          <OrderEntryBoard
            units={state.units}
            ownership={state.ownership}
            orders={orders}
            dislodged={state.dislodged.map((d) => d.unit)}
            activePower={activePower}
            readOnly={!activePower}
            onSetOrder={(order) => send({ t: 'setOrder', order })}
            onClearOrder={(province) => send({ t: 'clearOrder', province })}
          />
        ) : state.phase.kind === 'RETREAT' && state.retreatCtx ? (
          <RetreatView
            units={state.units}
            ownership={state.ownership}
            dislodged={state.retreatCtx.dislodged}
            options={state.retreatCtx.options}
            retreatOrders={activePower ? state.retreatOrders[activePower] ?? {} : {}}
            activePower={activePower}
            onSetRetreat={(order) => send({ t: 'setRetreat', order })}
          />
        ) : state.phase.kind === 'BUILD' && state.adjustCtx ? (
          <BuildView
            units={state.units}
            ownership={state.ownership}
            adjustCtx={state.adjustCtx}
            activePower={activePower}
            buildOrders={activePower ? state.buildOrders[activePower] ?? [] : []}
            onSetBuilds={(orders) => activePower && send({ t: 'setBuilds', orders, nation: activePower })}
          />
        ) : null}

        {isMove && activePower && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              width: 240,
              maxWidth: '46vw',
              maxHeight: 'calc(100% - 90px)',
              overflow: 'auto',
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 8,
            }}
          >
            <strong style={{ fontSize: 13 }}>{POWER_LABEL[activePower]} orders</strong>
            <div style={{ marginTop: 6 }}>
              <OrdersPanel power={activePower} units={state.units} orders={orders} onClear={isMove ? (p) => send({ t: 'clearOrder', province: p }) : undefined} />
            </div>
          </div>
        )}

        {showLog && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 8,
              width: 280,
              maxWidth: '60vw',
              maxHeight: 'calc(100% - 90px)',
              overflow: 'auto',
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 10,
              fontSize: 13,
            }}
          >
            <strong>History</strong>
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {[...state.log].reverse().map((line, i) => (
                <div key={i} style={{ color: 'var(--muted)' }}>
                  {line}
                </div>
              ))}
              {state.log.length === 0 && <span style={{ color: 'var(--muted)' }}>No events yet.</span>}
            </div>
          </div>
        )}

        {state.winner && (
          <div style={{ position: 'absolute', top: 12, left: 12, background: POWER_COLORS[state.winner].main, color: '#fff', padding: '10px 16px', borderRadius: 12, fontWeight: 800 }}>
            🏆 {POWER_LABEL[state.winner]} wins!
          </div>
        )}

        {movementReview && reviewMode && (
          <MovementReviewOverlay
            review={movementReview}
            mode={reviewMode}
            onClose={() => setReviewMode(null)}
          />
        )}
      </div>

      {/* bottom bar */}
      <div style={{ borderTop: '1px solid var(--border)', padding: 8, background: 'var(--panel)' }}>
        {isGM ? (
          <GmControls state={state} send={send} />
        ) : activePower && isMove ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {submitted ? (
              <>
                <span style={{ color: 'var(--ok)', fontWeight: 700 }}>✓ Submitted</span>
                <Button variant="ghost" onClick={() => send({ t: 'unsubmit', nation: activePower })}>
                  Unsubmit
                </Button>
              </>
            ) : (
              <>
                <Button variant="ok" disabled={!canSubmit} onClick={() => send({ t: 'submit', nation: activePower })}>
                  Submit orders
                </Button>
                {!canSubmit && <span style={{ color: 'var(--muted)', fontSize: 13 }}>You can submit once the move timer starts.</span>}
              </>
            )}
          </div>
        ) : (
          <div style={{ color: 'var(--muted)', fontSize: 13 }}>
            {state.phase.kind === 'RETREAT'
              ? activePower
                ? 'Choose retreats for any dislodged units on the board.'
                : 'Retreat phase.'
              : state.phase.kind === 'BUILD'
                ? activePower
                  ? 'Set your builds or disbands on the board.'
                  : 'Adjustment phase.'
                : 'Spectating.'}
          </div>
        )}
      </div>
    </div>
  );
}

function MovementReviewOverlay({
  review,
  mode,
  onClose,
}: {
  review: MovementReview;
  mode: ReviewMode;
  onClose: () => void;
}) {
  const orders = mode === 'successful' ? review.successfulMoves : allReviewOrders(review);
  const arrowCount = orders.filter((order) => order.type !== 'hold').length;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 20,
        background: '#0b1016',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        style={{
          padding: '8px 10px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--panel)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <strong style={{ fontSize: 14 }}>
          {mode === 'successful' ? 'Successful moves' : 'All previous orders'}
        </strong>
        <span style={{ color: 'var(--muted)', fontSize: 12 }}>
          {formatReviewPhase(review)}
        </span>
        <span style={{ color: 'var(--muted)', fontSize: 12 }}>
          {arrowCount} arrow{arrowCount === 1 ? '' : 's'}
        </span>
        <div style={{ flex: 1 }} />
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            color: 'var(--text)',
            borderRadius: 8,
            padding: '6px 10px',
            fontSize: 13,
          }}
        >
          Close
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <BoardView
          units={review.units}
          ownership={review.ownership}
          orders={orders}
          dislodged={[]}
        />
      </div>
    </div>
  );
}

function allReviewOrders(review: MovementReview): Order[] {
  return Object.values(review.orders).flatMap((ordersByProvince) => Object.values(ordersByProvince));
}

function formatReviewPhase(review: MovementReview): string {
  const season = review.phase.season.charAt(0) + review.phase.season.slice(1).toLowerCase();
  return `${season} ${review.phase.year}`;
}
