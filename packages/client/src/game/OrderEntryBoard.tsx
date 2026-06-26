import { useMemo, useState } from 'react';
import {
  legalActionsFor,
  getProvince,
  POWER_LABEL,
  type CoastId,
  type LegalActions,
  type Order,
  type Power,
  type UnitState,
} from '@diplomacy/shared';
import { BoardView, type HighlightKind } from '../board/BoardView';

type Interaction =
  | { step: 'idle' }
  | { step: 'unit'; unit: string }
  | { step: 'move'; unit: string }
  | { step: 'move-coast'; unit: string; dest: string }
  | { step: 'support-target'; unit: string }
  | { step: 'support-dest'; unit: string; target: string }
  | { step: 'convoy-target'; unit: string }
  | { step: 'convoy-dest'; unit: string; target: string };

interface Props {
  units: UnitState[];
  ownership: Record<string, Power | null>;
  orders: Record<string, Order>;
  activePower: Power | null;
  readOnly?: boolean;
  dislodged?: UnitState[];
  seedSelect?: string; // dev: pre-select a unit in "move" step
  onSetOrder: (order: Order) => void;
  onClearOrder: (province: string) => void;
}

export function OrderEntryBoard({
  units,
  ownership,
  orders,
  activePower,
  readOnly = false,
  dislodged = [],
  seedSelect,
  onSetOrder,
  onClearOrder,
}: Props) {
  const [sel, setSel] = useState<Interaction>(
    seedSelect ? { step: 'move', unit: seedSelect } : { step: 'idle' },
  );

  const unitByProvince = useMemo(() => {
    const m = new Map<string, UnitState>();
    for (const u of units) m.set(u.province, u);
    return m;
  }, [units]);

  const selUnit = 'unit' in sel ? sel.unit : null;
  const la: LegalActions | null = useMemo(
    () => (selUnit ? legalActionsFor(units, selUnit) : null),
    [units, selUnit],
  );

  const ownsUnit = (province: string) =>
    !readOnly && activePower != null && unitByProvince.get(province)?.power === activePower;

  function reset() {
    setSel({ step: 'idle' });
  }

  function handleProvinceClick(prov: string) {
    if (readOnly) return;

    switch (sel.step) {
      case 'idle':
      case 'unit': {
        if (ownsUnit(prov)) setSel({ step: 'unit', unit: prov });
        else reset();
        return;
      }
      case 'move': {
        if (ownsUnit(prov) && prov !== sel.unit) return setSel({ step: 'unit', unit: prov });
        const opts = (la?.moves ?? []).filter((m) => m.dest === prov);
        if (opts.length === 0) return;
        if (opts.length === 1) {
          const m = opts[0]!;
          onSetOrder({ unit: sel.unit, type: 'move', dest: m.dest, destCoast: m.destCoast, viaConvoy: m.viaConvoy });
          return reset();
        }
        return setSel({ step: 'move-coast', unit: sel.unit, dest: prov });
      }
      case 'support-target': {
        const opts = (la?.supports ?? []).filter((s) => s.target === prov);
        if (opts.length === 0) {
          if (ownsUnit(prov)) setSel({ step: 'unit', unit: prov });
          return;
        }
        if (opts.length === 1) {
          onSetOrder({ unit: sel.unit, type: 'support', target: prov, targetDest: opts[0]!.targetDest });
          return reset();
        }
        return setSel({ step: 'support-dest', unit: sel.unit, target: prov });
      }
      case 'support-dest': {
        const opts = (la?.supports ?? []).filter((s) => s.target === sel.target);
        const match = opts.find((s) => s.targetDest === prov);
        if (match) {
          onSetOrder({ unit: sel.unit, type: 'support', target: sel.target, targetDest: match.targetDest });
          return reset();
        }
        return;
      }
      case 'convoy-target': {
        const opts = (la?.convoys ?? []).filter((c) => c.target === prov);
        if (opts.length === 0) return;
        return setSel({ step: 'convoy-dest', unit: sel.unit, target: prov });
      }
      case 'convoy-dest': {
        const opts = (la?.convoys ?? []).filter((c) => c.target === sel.target);
        const match = opts.find((c) => c.targetDest === prov);
        if (match) {
          onSetOrder({ unit: sel.unit, type: 'convoy', target: sel.target, targetDest: match.targetDest });
          return reset();
        }
        return;
      }
    }
  }

  const highlights = useMemo(() => computeHighlights(sel, la), [sel, la]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <BoardView
        units={units}
        ownership={ownership}
        orders={Object.values(orders)}
        selected={selUnit}
        highlights={highlights}
        dislodged={dislodged}
        onProvinceClick={handleProvinceClick}
      />
      {!readOnly && (
        <ActionPanel
          sel={sel}
          la={la}
          unit={selUnit ? unitByProvince.get(selUnit) ?? null : null}
          hasOrder={selUnit ? !!orders[selUnit] : false}
          activePower={activePower}
          onAction={(action) => onPanelAction(action)}
        />
      )}
    </div>
  );

  function onPanelAction(action: PanelAction) {
    switch (action.kind) {
      case 'hold':
        if (selUnit) onSetOrder({ unit: selUnit, type: 'hold' });
        return reset();
      case 'move':
        if (selUnit) setSel({ step: 'move', unit: selUnit });
        return;
      case 'support':
        if (selUnit) setSel({ step: 'support-target', unit: selUnit });
        return;
      case 'convoy':
        if (selUnit) setSel({ step: 'convoy-target', unit: selUnit });
        return;
      case 'clear':
        if (selUnit) onClearOrder(selUnit);
        return reset();
      case 'cancel':
        return reset();
      case 'coast': {
        if (sel.step === 'move-coast') {
          const m = (la?.moves ?? []).find((mm) => mm.dest === sel.dest && mm.destCoast === action.coast);
          if (m) onSetOrder({ unit: sel.unit, type: 'move', dest: m.dest, destCoast: m.destCoast, viaConvoy: m.viaConvoy });
        }
        return reset();
      }
    }
  }
}

type PanelAction =
  | { kind: 'hold' }
  | { kind: 'move' }
  | { kind: 'support' }
  | { kind: 'convoy' }
  | { kind: 'clear' }
  | { kind: 'cancel' }
  | { kind: 'coast'; coast: CoastId };

function computeHighlights(sel: Interaction, la: LegalActions | null): Record<string, HighlightKind> {
  const h: Record<string, HighlightKind> = {};
  if (!la) return h;
  switch (sel.step) {
    case 'move':
      for (const m of la.moves) h[m.dest] = 'move';
      break;
    case 'support-target':
      for (const s of la.supports) h[s.target] = 'support';
      break;
    case 'support-dest':
      for (const s of la.supports.filter((x) => x.target === sel.target)) h[s.targetDest] = 'support';
      break;
    case 'convoy-target':
      for (const c of la.convoys) h[c.target] = 'convoy';
      break;
    case 'convoy-dest':
      for (const c of la.convoys.filter((x) => x.target === sel.target)) h[c.targetDest] = 'convoy';
      break;
  }
  return h;
}

function ActionPanel({
  sel,
  la,
  unit,
  hasOrder,
  activePower,
  onAction,
}: {
  sel: Interaction;
  la: LegalActions | null;
  unit: UnitState | null;
  hasOrder: boolean;
  activePower: Power | null;
  onAction: (a: PanelAction) => void;
}) {
  if (sel.step === 'idle') {
    return (
      <Hint>
        {activePower
          ? `Tap one of your ${POWER_LABEL[activePower]} units to give it an order.`
          : 'Select a power to start ordering.'}
      </Hint>
    );
  }

  const unitLabel = unit ? `${unit.type} ${unit.province}` : '';

  if (sel.step === 'unit') {
    return (
      <Panel title={unitLabel}>
        <Btn onClick={() => onAction({ kind: 'hold' })}>Hold</Btn>
        {!!la?.moves.length && <Btn onClick={() => onAction({ kind: 'move' })}>Move</Btn>}
        {!!la?.supports.length && <Btn onClick={() => onAction({ kind: 'support' })}>Support</Btn>}
        {!!la?.convoys.length && <Btn onClick={() => onAction({ kind: 'convoy' })}>Convoy</Btn>}
        {hasOrder && (
          <Btn onClick={() => onAction({ kind: 'clear' })} variant="danger">
            Clear order
          </Btn>
        )}
        <Btn onClick={() => onAction({ kind: 'cancel' })} variant="ghost">
          Done
        </Btn>
      </Panel>
    );
  }

  if (sel.step === 'move-coast') {
    const coasts = (la?.moves ?? []).filter((m) => m.dest === sel.dest);
    return (
      <Panel title={`Move to ${sel.dest} — choose coast`}>
        {coasts.map((m) => (
          <Btn key={m.destCoast} onClick={() => onAction({ kind: 'coast', coast: m.destCoast as CoastId })}>
            {m.destCoast === 'nc' ? 'North coast' : m.destCoast === 'sc' ? 'South coast' : 'East coast'}
          </Btn>
        ))}
        <Btn onClick={() => onAction({ kind: 'cancel' })} variant="ghost">
          Cancel
        </Btn>
      </Panel>
    );
  }

  const hints: Record<string, string> = {
    move: 'Tap a highlighted province to move there.',
    'support-target': 'Tap the unit you want to support.',
    'support-dest': 'Tap where the supported unit moves (or tap it again to support a hold).',
    'convoy-target': 'Tap the army you want to convoy.',
    'convoy-dest': 'Tap the destination for the convoyed army.',
  };
  return (
    <Panel title={`${unitLabel}`}>
      <span style={{ color: 'var(--muted)', alignSelf: 'center', flex: 1 }}>{hints[sel.step]}</span>
      <Btn onClick={() => onAction({ kind: 'cancel' })} variant="ghost">
        Cancel
      </Btn>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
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
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
        boxShadow: '0 6px 24px rgba(0,0,0,0.4)',
      }}
    >
      <strong style={{ marginRight: 6 }}>{title}</strong>
      {children}
    </div>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 8,
        right: 8,
        bottom: 8,
        background: 'var(--panel)',
        border: '1px solid var(--border)',
        borderRadius: 12,
        padding: '10px 14px',
        color: 'var(--muted)',
        textAlign: 'center',
      }}
    >
      {children}
    </div>
  );
}

function Btn({
  children,
  onClick,
  variant = 'primary',
}: {
  children: React.ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'danger' | 'ghost';
}) {
  const bg = variant === 'primary' ? 'var(--accent)' : variant === 'danger' ? 'var(--danger)' : 'transparent';
  const border = variant === 'ghost' ? '1px solid var(--border)' : 'none';
  return (
    <button
      onClick={onClick}
      style={{
        background: bg,
        color: variant === 'ghost' ? 'var(--text)' : '#fff',
        border,
        borderRadius: 10,
        padding: '10px 14px',
        fontWeight: 600,
        minHeight: 42,
      }}
    >
      {children}
    </button>
  );
}

// silence unused import in some build configs
void getProvince;
