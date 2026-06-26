import { useEffect, useMemo, useState } from 'react';
import {
  POWERS,
  POWER_COLORS,
  POWER_LABEL,
  PROVINCE_LIST,
  type ClientMsg,
  type CoastId,
  type GameState,
  type Power,
  type UnitState,
  type UnitType,
} from '@diplomacy/shared';
import { Button } from '../ui/kit';

export function GmControls({ state, send }: { state: GameState; send: (m: ClientMsg) => void }) {
  const [negMin, setNegMin] = useState(10);
  const [writeMin, setWriteMin] = useState(5);
  const [confirm, setConfirm] = useState(false);
  const [showEdit, setShowEdit] = useState(false);

  // reset confirm whenever the phase changes
  const phaseKey = `${state.phase.year}-${state.phase.season}-${state.phase.kind}`;
  useEffect(() => setConfirm(false), [phaseKey]);

  const isMove = state.phase.kind === 'MOVE';
  const t = state.timer;
  const claimed = POWERS.filter((p) => state.players.some((pl) => pl.nation === p));
  const submittedCount = claimed.filter((p) => state.submitted[p]).length;

  const resolveLabel =
    state.phase.kind === 'MOVE' ? 'Resolve movement' : state.phase.kind === 'RETREAT' ? 'Resolve retreats' : 'Resolve builds';

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
      {isMove && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Num label="Nego (min)" value={negMin} onChange={setNegMin} />
          <Num label="Write (min)" value={writeMin} onChange={setWriteMin} />
          <Button
            onClick={() => send({ t: 'startTimer', kind: 'negotiation', seconds: negMin * 60, nextSeconds: writeMin * 60 })}
            style={{ padding: '8px 12px', minHeight: 0 }}
          >
            ▶ Start round
          </Button>
          <Button
            variant="ghost"
            onClick={() => send({ t: 'startTimer', kind: 'writing', seconds: writeMin * 60 })}
            style={{ padding: '8px 12px', minHeight: 0 }}
          >
            Writing only
          </Button>
        </div>
      )}

      {t.kind !== 'none' && (
        <div style={{ display: 'flex', gap: 6 }}>
          {t.running ? (
            <Button variant="ghost" onClick={() => send({ t: 'pauseTimer' })} style={miniBtn}>
              ⏸ Pause
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => send({ t: 'resumeTimer' })} style={miniBtn}>
              ▶ Resume
            </Button>
          )}
          <Button variant="ghost" onClick={() => send({ t: 'addTime', seconds: 60 })} style={miniBtn}>
            +1:00
          </Button>
          <Button variant="ghost" onClick={() => send({ t: 'skipTimer' })} style={miniBtn}>
            ⏭ Skip
          </Button>
        </div>
      )}

      <div style={{ display: 'flex', gap: 3, alignItems: 'center' }} title="submission status">
        {claimed.map((p) => (
          <span
            key={p}
            title={p}
            style={{
              width: 14,
              height: 14,
              borderRadius: 4,
              background: state.submitted[p] ? POWER_COLORS[p].main : 'transparent',
              border: `2px solid ${POWER_COLORS[p].main}`,
            }}
          />
        ))}
        <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 4 }}>
          {submittedCount}/{claimed.length} in
        </span>
      </div>

      <div style={{ flex: 1 }} />

      <Button variant="ghost" onClick={() => setShowEdit((v) => !v)} style={miniBtn}>
        Edit units
      </Button>

      {confirm ? (
        <div style={{ display: 'flex', gap: 6 }}>
          <Button variant="danger" onClick={() => { send({ t: 'resolve' }); setConfirm(false); }}>
            Confirm — {resolveLabel}
          </Button>
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button variant="ok" onClick={() => setConfirm(true)}>
          {resolveLabel} ▸
        </Button>
      )}

      {showEdit && <UnitEditor state={state} send={send} />}
    </div>
  );
}

const miniBtn = { padding: '8px 10px', minHeight: 0 } as const;
const selectStyle = {
  background: 'var(--panel-2)',
  color: 'var(--text)',
  border: '1px solid var(--border)',
  borderRadius: 6,
  padding: 6,
  minHeight: 32,
} as const;

function UnitEditor({ state, send }: { state: GameState; send: (m: ClientMsg) => void }) {
  const [mode, setMode] = useState<'add' | 'move'>('move');
  const pieceOptions = useMemo(
    () => [
      ...state.units.map((unit) => ({ key: `unit:${unit.province}`, unit, dislodged: false })),
      ...state.dislodged.map((d) => ({ key: `dislodged:${d.unit.province}`, unit: d.unit, dislodged: true })),
    ],
    [state.units, state.dislodged],
  );
  const [fromKey, setFromKey] = useState(pieceOptions[0]?.key ?? '');
  const [power, setPower] = useState<Power>('AUSTRIA');
  const [type, setType] = useState<UnitType>('A');
  const selectedPiece = pieceOptions.find((option) => option.key === fromKey) ?? null;
  const activeUnit = selectedPiece?.unit ?? null;
  const from = activeUnit?.province ?? '';
  const fromDislodged = !!selectedPiece?.dislodged;
  const unitType = mode === 'move' ? activeUnit?.type ?? 'A' : type;
  const unitPower = mode === 'move' ? activeUnit?.power ?? power : power;
  const occupied = useMemo(() => new Set(state.units.map((u) => u.province)), [state.units]);
  const destinations = useMemo(
    () =>
      PROVINCE_LIST.filter((p) => {
        if (occupied.has(p.id) && (fromDislodged || p.id !== from)) return false;
        if (unitType === 'A') return p.type !== 'sea';
        return p.type !== 'land';
      }),
    [from, fromDislodged, occupied, unitType],
  );
  const [province, setProvince] = useState(destinations[0]?.id ?? '');
  const provinceDef = destinations.find((p) => p.id === province) ?? destinations[0] ?? null;
  const needsCoast = unitType === 'F' && !!provinceDef?.coasts.length;
  const [coast, setCoast] = useState<CoastId | ''>('');

  useEffect(() => {
    if (mode === 'move' && activeUnit && !fromDislodged) setProvince(activeUnit.province);
  }, [mode, activeUnit?.province, fromDislodged]);

  useEffect(() => {
    if (!pieceOptions.some((option) => option.key === fromKey)) setFromKey(pieceOptions[0]?.key ?? '');
  }, [fromKey, pieceOptions]);

  useEffect(() => {
    if (!provinceDef) return;
    if (unitType === 'A' || provinceDef.coasts.length === 0) setCoast('');
    else if (!coast || !provinceDef.coasts.includes(coast)) setCoast(provinceDef.coasts[0] ?? '');
  }, [coast, provinceDef, unitType]);

  useEffect(() => {
    if (!destinations.some((p) => p.id === province)) setProvince(destinations[0]?.id ?? '');
  }, [destinations, province]);

  const canApply = !!provinceDef && (mode === 'add' || !!activeUnit) && (!needsCoast || !!coast);
  const apply = () => {
    if (!canApply) return;
    const unit: UnitState = {
      power: unitPower,
      type: unitType,
      province: provinceDef!.id,
      coast: needsCoast ? (coast as CoastId) : null,
    };
    send({ t: 'editUnit', from: mode === 'move' ? from : null, fromDislodged: mode === 'move' ? fromDislodged : undefined, unit });
  };

  return (
    <div
      style={{
        flexBasis: '100%',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'end',
        paddingTop: 6,
        borderTop: '1px solid var(--border)',
      }}
    >
      <Field label="Action">
        <select value={mode} onChange={(e) => setMode(e.target.value as 'add' | 'move')} style={selectStyle}>
          <option value="move">Move existing</option>
          <option value="add">Add new</option>
        </select>
      </Field>

      {mode === 'move' ? (
        <Field label="Piece">
          <select value={fromKey} onChange={(e) => setFromKey(e.target.value)} style={{ ...selectStyle, minWidth: 180 }}>
            {pieceOptions.map(({ key, unit, dislodged }) => (
              <option key={key} value={key}>
                {POWER_LABEL[unit.power]} {unit.type} {unit.coast ? `${unit.province}/${unit.coast}` : unit.province}
                {dislodged ? ' (dislodged)' : ''}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <>
          <Field label="Power">
            <select value={power} onChange={(e) => setPower(e.target.value as Power)} style={selectStyle}>
              {POWERS.map((p) => (
                <option key={p} value={p}>
                  {POWER_LABEL[p]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Type">
            <select value={type} onChange={(e) => setType(e.target.value as UnitType)} style={selectStyle}>
              <option value="A">Army</option>
              <option value="F">Fleet</option>
            </select>
          </Field>
        </>
      )}

      <Field label="Destination">
        <select value={province} onChange={(e) => setProvince(e.target.value)} style={{ ...selectStyle, minWidth: 140 }}>
          {destinations.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id} - {p.name}
            </option>
          ))}
        </select>
      </Field>

      {needsCoast && provinceDef && (
        <Field label="Coast">
          <select value={coast} onChange={(e) => setCoast(e.target.value as CoastId)} style={selectStyle}>
            {provinceDef.coasts.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Button variant="danger" disabled={!canApply} onClick={apply} style={miniBtn}>
        Apply edit
      </Button>
      <span style={{ color: 'var(--muted)', fontSize: 12 }}>
        Clears the edited piece's current order.
      </span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 2 }}>
      {label}
      {children}
    </label>
  );
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <label style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', flexDirection: 'column' }}>
      {label}
      <input
        type="number"
        min={1}
        value={value}
        onChange={(e) => onChange(Math.max(1, Number(e.target.value) || 1))}
        style={{ width: 56, background: 'var(--panel-2)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 6, padding: 4 }}
      />
    </label>
  );
}
