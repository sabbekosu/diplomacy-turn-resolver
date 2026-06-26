import { useMemo } from 'react';
import {
  PROVINCE_LIST,
  PROVINCE_PATHS,
  IMPASSABLE_PATHS,
  LABELS,
  SUPPLY_CENTERS,
  VIEWBOX,
  POWER_COLORS,
  NEUTRAL_LAND_FILL,
  SEA_FILL,
  IMPASSABLE_FILL,
  scAnchor,
  unitAnchor,
  baseProvince,
  type Order,
  type Power,
  type ProvinceDef,
  type UnitState,
} from '@diplomacy/shared';

export type HighlightKind = 'move' | 'support' | 'convoy' | 'select';

export interface BoardViewProps {
  units: UnitState[];
  ownership: Record<string, Power | null>;
  orders?: Order[];
  selected?: string | null;
  highlights?: Record<string, HighlightKind>;
  /** provinces whose unit currently holds (draw extra ring) */
  onProvinceClick?: (province: string) => void;
  dislodged?: UnitState[];
}

const LAND_STROKE = '#7c6f54';
const SEA_STROKE = '#6f86a3';
const MAP_PATH_LAYER_TRANSFORM = 'translate(-195 -170)';
const HL_COLORS: Record<HighlightKind, string> = {
  move: '#1f6feb',
  support: '#f0a02f',
  convoy: '#2bb1c4',
  select: '#f5d020',
};

function provinceFill(p: ProvinceDef, ownership: Record<string, Power | null>): string {
  if (p.type === 'sea') return SEA_FILL;
  if (p.sc) {
    const o = ownership[p.id];
    return o ? POWER_COLORS[o].fill : NEUTRAL_LAND_FILL;
  }
  return NEUTRAL_LAND_FILL;
}

export function BoardView({
  units,
  ownership,
  orders = [],
  selected = null,
  highlights = {},
  onProvinceClick,
  dislodged = [],
}: BoardViewProps) {
  const unitByProvince = useMemo(() => {
    const m = new Map<string, UnitState>();
    for (const u of units) m.set(u.province, u);
    return m;
  }, [units]);

  const orderByUnit = useMemo(() => {
    const m = new Map<string, Order>();
    for (const o of orders) m.set(o.unit, o);
    return m;
  }, [orders]);

  return (
    <svg
      viewBox={VIEWBOX}
      preserveAspectRatio="xMidYMid meet"
      style={{ width: '100%', height: '100%', display: 'block', touchAction: 'manipulation' }}
    >
      <defs>
        <marker id="arrow-move" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#11161c" />
        </marker>
        <marker id="arrow-support" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#d23b3b" />
        </marker>
        <marker id="arrow-convoy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#1f9bb0" />
        </marker>
      </defs>

      {/* ocean backdrop */}
      <rect x="0" y="0" width="1835" height="1360" fill={SEA_FILL} />

      {/* province polygons */}
      <g transform={MAP_PATH_LAYER_TRANSFORM}>
        {PROVINCE_LIST.map((p) => {
          const d = PROVINCE_PATHS[p.id];
          if (!d) return null;
          return (
            <path
              key={p.id}
              d={d}
              fill={provinceFill(p, ownership)}
              stroke={p.type === 'sea' ? SEA_STROKE : LAND_STROKE}
              strokeWidth={1.2}
              style={{ cursor: onProvinceClick ? 'pointer' : 'default' }}
              onClick={() => onProvinceClick?.(p.id)}
            />
          );
        })}
        {Object.entries(IMPASSABLE_PATHS).map(([id, d]) => (
          <path key={id} d={d} fill={IMPASSABLE_FILL} stroke={LAND_STROKE} strokeWidth={1.2} />
        ))}
      </g>

      {/* highlights */}
      <g pointerEvents="none" transform={MAP_PATH_LAYER_TRANSFORM}>
        {Object.entries(highlights).map(([prov, kind]) => {
          const d = PROVINCE_PATHS[prov];
          if (!d) return null;
          return (
            <path
              key={`hl-${prov}`}
              d={d}
              fill={HL_COLORS[kind]}
              fillOpacity={0.28}
              stroke={HL_COLORS[kind]}
              strokeWidth={3}
            />
          );
        })}
      </g>

      {/* supply-center dots */}
      <g pointerEvents="none">
        {SUPPLY_CENTERS.map((id) => {
          const a = scAnchor(id);
          if (!a) return null;
          const o = ownership[id];
          const fill = o ? POWER_COLORS[o].main : '#fbfbf6';
          return (
            <g key={`sc-${id}`}>
              <circle cx={a.x} cy={a.y} r={9} fill={fill} stroke="#11161c" strokeWidth={2.5} />
              <circle cx={a.x} cy={a.y} r={4} fill="#11161c" fillOpacity={0.25} />
            </g>
          );
        })}
      </g>

      {/* labels */}
      <g pointerEvents="none" fontFamily="system-ui, sans-serif" fill="#2b2b2b" fontWeight={600}>
        {LABELS.map((l, i) => (
          <text key={i} x={l.x} y={l.y} fontSize={l.small ? 15 : 19} textAnchor="middle">
            {l.text}
          </text>
        ))}
      </g>

      {/* order arrows */}
      <g pointerEvents="none">
        {orders.map((o, i) => (
          <OrderArrow key={`o-${i}`} order={o} />
        ))}
      </g>

      {/* selection ring */}
      {selected && unitByProvince.has(selected) && (
        <SelectionRing province={selected} unit={unitByProvince.get(selected)!} />
      )}

      {/* units */}
      <g>
        {units.map((u) => {
          const order = orderByUnit.get(u.province);
          const holding = order?.type === 'hold';
          return (
            <UnitGlyph
              key={`${u.province}`}
              unit={u}
              holding={holding}
              onClick={() => onProvinceClick?.(u.province)}
            />
          );
        })}
        {dislodged.map((u) => (
          <UnitGlyph key={`dis-${u.province}`} unit={u} holding={false} dislodged />
        ))}
      </g>
    </svg>
  );
}

function SelectionRing({ province, unit }: { province: string; unit: UnitState }) {
  const a = unitAnchor(province, unit.coast);
  return <circle cx={a.x} cy={a.y} r={26} fill="none" stroke={HL_COLORS.select} strokeWidth={4} pointerEvents="none" />;
}

function UnitGlyph({
  unit,
  holding,
  onClick,
  dislodged = false,
}: {
  unit: UnitState;
  holding: boolean;
  onClick?: () => void;
  dislodged?: boolean;
}) {
  const base = unitAnchor(unit.province, unit.coast);
  // offset dislodged units so they don't sit under the unit that took their province
  const a = dislodged ? { x: base.x + 20, y: base.y + 18 } : base;
  const c = POWER_COLORS[unit.power];
  const stroke = dislodged ? '#d23b3b' : '#11161c';
  const cursor = onClick ? 'pointer' : 'default';
  return (
    <g onClick={onClick} style={{ cursor }} opacity={dislodged ? 0.85 : 1}>
      {holding && (
        <UnitShape type={unit.type} x={a.x} y={a.y} fill="none" stroke="#11161c" strokeWidth={2} grow={7} />
      )}
      <UnitShape type={unit.type} x={a.x} y={a.y} fill={c.main} stroke={stroke} strokeWidth={2.5} />
      <text
        x={a.x}
        y={a.y + 5}
        textAnchor="middle"
        fontSize={16}
        fontWeight={700}
        fill={c.text}
        pointerEvents="none"
        fontFamily="system-ui, sans-serif"
      >
        {unit.type}
      </text>
    </g>
  );
}

function UnitShape({
  type,
  x,
  y,
  fill,
  stroke,
  strokeWidth,
  grow = 0,
}: {
  type: 'A' | 'F';
  x: number;
  y: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  grow?: number;
}) {
  if (type === 'A') {
    return <circle cx={x} cy={y} r={16 + grow} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  const w = 40 + grow * 2;
  const h = 26 + grow * 2;
  return (
    <rect
      x={x - w / 2}
      y={y - h / 2}
      width={w}
      height={h}
      rx={8}
      ry={8}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  );
}

function OrderArrow({ order }: { order: Order }) {
  if (order.type === 'hold') return null;
  const from = unitAnchor(order.unit, null);

  if (order.type === 'move' && order.dest) {
    const to = unitAnchor(order.dest, order.destCoast ?? null);
    return <Arrow from={from} to={to} color="#11161c" marker="arrow-move" dashed={order.viaConvoy} />;
  }
  if (order.type === 'support' && order.target) {
    // support-move -> point at the contested destination; support-hold -> at the unit
    const aimProv = order.targetDest && order.targetDest !== order.target ? order.targetDest : order.target;
    const to = unitAnchor(baseProvince(aimProv), null);
    return <Arrow from={from} to={to} color="#d23b3b" marker="arrow-support" />;
  }
  if (order.type === 'convoy' && order.targetDest) {
    const to = unitAnchor(baseProvince(order.targetDest), null);
    return <Arrow from={from} to={to} color="#1f9bb0" marker="arrow-convoy" dashed />;
  }
  return null;
}

function Arrow({
  from,
  to,
  color,
  marker,
  dashed = false,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  color: string;
  marker: string;
  dashed?: boolean;
}) {
  // shorten the segment so the head sits at the edge of the target glyph
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const pad = 22;
  const x2 = to.x - (dx / len) * pad;
  const y2 = to.y - (dy / len) * pad;
  const x1 = from.x + (dx / len) * 18;
  const y1 = from.y + (dy / len) * 18;
  return (
    <line
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      stroke={color}
      strokeWidth={5}
      strokeLinecap="round"
      strokeDasharray={dashed ? '10 8' : undefined}
      markerEnd={`url(#${marker})`}
    />
  );
}
