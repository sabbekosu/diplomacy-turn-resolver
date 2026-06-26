import { useMemo, useState } from 'react';
import {
  baseProvince,
  coastOf,
  POWER_COLORS,
  POWER_LABEL,
  type CoastId,
  type DislodgedUnit,
  type Power,
  type RetreatOrder,
  type UnitState,
} from '@diplomacy/shared';
import { BoardView, type HighlightKind } from '../board/BoardView';

interface Props {
  units: UnitState[];
  ownership: Record<string, Power | null>;
  dislodged: DislodgedUnit[];
  options: Record<string, string[]>;
  retreatOrders: Record<string, RetreatOrder>;
  activePower: Power | null;
  onSetRetreat: (order: RetreatOrder) => void;
}

export function RetreatView({ units, ownership, dislodged, options, retreatOrders, activePower, onSetRetreat }: Props) {
  const mine = useMemo(
    () => dislodged.filter((d) => activePower != null && d.unit.power === activePower),
    [dislodged, activePower],
  );
  const [selected, setSelected] = useState<string | null>(mine[0]?.unit.province ?? null);

  const highlights = useMemo(() => {
    const h: Record<string, HighlightKind> = {};
    if (selected) for (const loc of options[selected] ?? []) h[baseProvince(loc)] = 'move';
    return h;
  }, [selected, options]);

  function handleClick(prov: string) {
    if (mine.some((d) => d.unit.province === prov)) return setSelected(prov);
    if (!selected) return;
    const opts = (options[selected] ?? []).filter((o) => baseProvince(o) === prov);
    if (opts.length === 1) onSetRetreat({ unit: selected, dest: prov, destCoast: coastOf(opts[0]!) });
    // multi-coast -> use the panel buttons
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <BoardView
        units={units}
        ownership={ownership}
        dislodged={dislodged.map((d) => d.unit)}
        highlights={highlights}
        selected={selected}
        onProvinceClick={handleClick}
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
          maxHeight: '42%',
          overflow: 'auto',
        }}
      >
        <strong>Retreats {activePower ? `— ${POWER_LABEL[activePower]}` : ''}</strong>
        {mine.length === 0 && <div style={{ color: 'var(--muted)', marginTop: 6 }}>None of your units were dislodged.</div>}
        {mine.map((d) => {
          const prov = d.unit.province;
          const opts = options[prov] ?? [];
          const order = retreatOrders[prov];
          return (
            <div
              key={prov}
              onClick={() => setSelected(prov)}
              style={{
                marginTop: 8,
                padding: 8,
                borderRadius: 8,
                background: selected === prov ? 'var(--panel-2)' : 'transparent',
                border: `1px solid ${selected === prov ? POWER_COLORS[d.unit.power].main : 'var(--border)'}`,
              }}
            >
              <div style={{ fontSize: 13, marginBottom: 6 }}>
                <strong>{d.unit.type} {prov}</strong> <span style={{ color: 'var(--danger)' }}>dislodged</span>
                {order && (
                  <span style={{ color: 'var(--ok)', marginLeft: 8 }}>
                    → {order.dest ? `${order.dest}${order.destCoast ? '/' + order.destCoast.toUpperCase() : ''}` : 'disband'}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {opts.map((loc) => {
                  const c = coastOf(loc) as CoastId | null;
                  const active = order?.dest === baseProvince(loc) && (order?.destCoast ?? null) === c;
                  return (
                    <RetreatBtn
                      key={loc}
                      active={active}
                      onClick={() => onSetRetreat({ unit: prov, dest: baseProvince(loc), destCoast: c })}
                    >
                      {baseProvince(loc)}
                      {c ? `(${c})` : ''}
                    </RetreatBtn>
                  );
                })}
                <RetreatBtn active={order != null && order.dest === null} danger onClick={() => onSetRetreat({ unit: prov, dest: null })}>
                  Disband
                </RetreatBtn>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RetreatBtn({
  children,
  onClick,
  active,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      style={{
        background: active ? (danger ? 'var(--danger)' : 'var(--accent)') : 'var(--panel-2)',
        color: '#fff',
        border: `1px solid ${danger ? 'var(--danger)' : 'var(--border)'}`,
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
