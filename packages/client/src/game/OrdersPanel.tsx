import { formatOrder, POWER_COLORS, type Order, type Power, type UnitState } from '@diplomacy/shared';

interface Props {
  power: Power;
  units: UnitState[];
  orders: Record<string, Order>;
  onClear?: (province: string) => void;
}

export function OrdersPanel({ power, units, orders, onClear }: Props) {
  const mine = units.filter((u) => u.power === power);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {mine.map((u) => {
        const o = orders[u.province];
        return (
          <div
            key={u.province}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 8px',
              borderRadius: 8,
              background: 'var(--panel-2)',
              borderLeft: `4px solid ${POWER_COLORS[power].main}`,
            }}
          >
            <code style={{ flex: 1, fontSize: 13 }}>
              {o ? formatOrder(o, units) : `${u.type} ${u.province} H`}
              {!o && <span style={{ color: 'var(--muted)' }}> (default)</span>}
            </code>
            {o && onClear && (
              <button
                onClick={() => onClear(u.province)}
                style={{
                  background: 'transparent',
                  color: 'var(--muted)',
                  border: 'none',
                  fontSize: 16,
                  lineHeight: 1,
                }}
                aria-label="clear order"
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      {mine.length === 0 && <span style={{ color: 'var(--muted)' }}>No units.</span>}
    </div>
  );
}
