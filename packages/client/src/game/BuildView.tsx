import { useMemo } from 'react';
import {
  getProvince,
  POWER_LABEL,
  type AdjustContext,
  type BuildOrder,
  type CoastId,
  type Power,
  type UnitState,
} from '@diplomacy/shared';
import { BoardView, type HighlightKind } from '../board/BoardView';

interface Props {
  units: UnitState[];
  ownership: Record<string, Power | null>;
  adjustCtx: AdjustContext;
  activePower: Power | null;
  buildOrders: BuildOrder[];
  onSetBuilds: (orders: BuildOrder[]) => void;
}

export function BuildView({ units, ownership, adjustCtx, activePower, buildOrders, onSetBuilds }: Props) {
  const delta = activePower ? adjustCtx.delta[activePower] : 0;
  const buildable = activePower ? adjustCtx.buildable[activePower] ?? [] : [];
  const allowed = Math.min(Math.max(0, delta), buildable.length);
  const myUnits = useMemo(() => units.filter((u) => u.power === activePower), [units, activePower]);

  const builds = buildOrders.filter((o) => o.type === 'build');
  const disbands = buildOrders
    .filter((o) => o.type === 'disband')
    .map((o) => o.province)
    .filter((p): p is string => !!p);

  const highlights = useMemo(() => {
    const h: Record<string, HighlightKind> = {};
    if (delta > 0) for (const c of buildable) h[c] = 'select';
    if (delta < 0) for (const p of disbands) h[p] = 'support';
    return h;
  }, [delta, buildable, disbands]);

  function setBuildAt(center: string, unitType: 'A' | 'F' | null, coast: CoastId | null) {
    let next = builds.filter((b) => b.province !== center);
    if (unitType) {
      if (next.length >= allowed) return; // cap
      next = [...next, { type: 'build', province: center, unitType, coast }];
    }
    onSetBuilds(next);
  }
  function toggleDisband(prov: string) {
    if (disbands.includes(prov)) onSetBuilds(disbands.filter((p) => p !== prov).map((p) => ({ type: 'disband', province: p })));
    else if (disbands.length < -delta) onSetBuilds([...disbands, prov].map((p) => ({ type: 'disband', province: p })));
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <BoardView
        units={units}
        ownership={ownership}
        highlights={highlights}
        onProvinceClick={(p) => {
          if (delta < 0 && myUnits.some((u) => u.province === p)) toggleDisband(p);
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 8,
          right: 8,
          bottom: 8,
          background: 'var(--panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 10,
          maxHeight: '46%',
          overflow: 'auto',
        }}
      >
        <strong>
          Winter adjustments {activePower ? `— ${POWER_LABEL[activePower]}` : ''}
        </strong>

        {!activePower && <div style={{ color: 'var(--muted)', marginTop: 6 }}>Select a nation to manage builds.</div>}

        {activePower && delta === 0 && <div style={{ color: 'var(--muted)', marginTop: 6 }}>No adjustments needed.</div>}

        {activePower && delta > 0 && (
          <div style={{ marginTop: 6 }}>
            <div style={{ color: 'var(--muted)', fontSize: 13 }}>
              Build up to {allowed} unit{allowed === 1 ? '' : 's'} on a vacant home center ({builds.length}/{allowed} chosen).
              {buildable.length < delta && ' Not enough open home centers for all builds.'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              {buildable.map((center) => (
                <BuildRow
                  key={center}
                  center={center}
                  current={builds.find((b) => b.province === center)}
                  onSet={setBuildAt}
                />
              ))}
            </div>
          </div>
        )}

        {activePower && delta < 0 && (
          <div style={{ marginTop: 6 }}>
            <div style={{ color: 'var(--muted)', fontSize: 13 }}>
              Remove {-delta} unit{-delta === 1 ? '' : 's'} ({disbands.length}/{-delta} chosen). Tap a unit on the map or below.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {myUnits.map((u) => {
                const on = disbands.includes(u.province);
                return (
                  <button
                    key={u.province}
                    onClick={() => toggleDisband(u.province)}
                    style={{
                      background: on ? 'var(--danger)' : 'var(--panel-2)',
                      color: '#fff',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '6px 10px',
                      minHeight: 36,
                      fontWeight: 600,
                    }}
                  >
                    {u.type} {u.province}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BuildRow({
  center,
  current,
  onSet,
}: {
  center: string;
  current: BuildOrder | undefined;
  onSet: (center: string, unitType: 'A' | 'F' | null, coast: CoastId | null) => void;
}) {
  const prov = getProvince(center);
  const canFleet = prov?.type === 'coast';
  const coasts = prov?.coasts ?? [];
  const sel = current?.unitType ?? null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <strong style={{ width: 48 }}>{center}</strong>
      <Toggle on={sel === 'A'} onClick={() => onSet(center, sel === 'A' ? null : 'A', null)}>
        Army
      </Toggle>
      {canFleet && coasts.length === 0 && (
        <Toggle on={sel === 'F'} onClick={() => onSet(center, sel === 'F' ? null : 'F', null)}>
          Fleet
        </Toggle>
      )}
      {canFleet &&
        coasts.map((c) => (
          <Toggle
            key={c}
            on={sel === 'F' && current?.coast === c}
            onClick={() => onSet(center, sel === 'F' && current?.coast === c ? null : 'F', c)}
          >
            Fleet ({c})
          </Toggle>
        ))}
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: on ? 'var(--accent)' : 'var(--panel-2)',
        color: '#fff',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '6px 10px',
        minHeight: 36,
        fontWeight: 600,
      }}
    >
      {children}
    </button>
  );
}
