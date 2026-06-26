import type { CoastId, Order, RetreatOrder, BuildOrder, UnitState } from './types';

function coastSuffix(coast: CoastId | null | undefined): string {
  return coast ? `/${coast.toUpperCase()}` : '';
}

/** "A" or "F" for the unit currently at `province`, if known. */
function typeAt(units: UnitState[] | undefined, province: string): string {
  const u = units?.find((x) => x.province === province);
  return u ? u.type : '';
}

function withType(units: UnitState[] | undefined, province: string, coast?: CoastId | null): string {
  const t = typeAt(units, province);
  return `${t ? t + ' ' : ''}${province}${coastSuffix(coast)}`.trim();
}

/** Standard Diplomacy notation, e.g. "A PAR - BUR", "F MAO S A SPA - POR". */
export function formatOrder(order: Order, units?: UnitState[]): string {
  const self = withType(units, order.unit);
  switch (order.type) {
    case 'hold':
      return `${self} H`;
    case 'move': {
      const via = order.viaConvoy ? ' (via convoy)' : '';
      return `${self} - ${order.dest}${coastSuffix(order.destCoast)}${via}`;
    }
    case 'support': {
      const tgt = withType(units, order.target ?? '');
      if (order.target === order.targetDest) return `${self} S ${tgt}`;
      return `${self} S ${tgt} - ${order.targetDest}`;
    }
    case 'convoy': {
      const tgt = withType(units, order.target ?? '');
      return `${self} C ${tgt} - ${order.targetDest}`;
    }
  }
}

export function formatRetreat(order: RetreatOrder, units?: UnitState[]): string {
  const self = withType(units, order.unit);
  if (!order.dest) return `${self} disbands`;
  return `${self} R ${order.dest}${coastSuffix(order.destCoast)}`;
}

export function formatBuild(order: BuildOrder): string {
  if (order.type === 'waive') return 'Waive build';
  if (order.type === 'build') {
    return `Build ${order.unitType} ${order.province}${coastSuffix(order.coast)}`;
  }
  return `Disband ${order.province}`;
}
