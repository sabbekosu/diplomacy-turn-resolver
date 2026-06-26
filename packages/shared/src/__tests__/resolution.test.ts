import { describe, it, expect } from 'vitest';
import { createInitialGameState } from '../gameEngine';
import {
  resolveMovement,
  resolveRetreats,
  resolveAdjustments,
  adjustmentContext,
  checkWinner,
} from '../resolution';
import type { GameState } from '../protocol';
import type { Order, Power, UnitState } from '../types';

function active(units: UnitState[], phase: GameState['phase']): GameState {
  const s = createInitialGameState('g', 'CODE');
  s.status = 'active';
  s.units = units;
  s.phase = phase;
  return s;
}
const U = (power: Power, type: 'A' | 'F', province: string): UnitState => ({ power, type, province, coast: null });
function setOrder(s: GameState, o: Order) {
  const power = s.units.find((u) => u.province === o.unit)!.power;
  s.orders[power][o.unit] = o;
}

describe('phase machine', () => {
  it('advances Spring move -> Fall move with no dislodgements', () => {
    const s = active([U('FRANCE', 'A', 'PAR')], { year: 1901, season: 'SPRING', kind: 'MOVE' });
    setOrder(s, { unit: 'PAR', type: 'move', dest: 'BUR', destCoast: null, viaConvoy: false });
    const next = resolveMovement(s);
    expect(next.phase).toEqual({ year: 1901, season: 'FALL', kind: 'MOVE' });
    expect(next.units.find((u) => u.province === 'BUR')).toBeTruthy();
    expect(next.dislodged).toHaveLength(0);
  });

  it('records the previous movement orders and successful moves for review', () => {
    const s = active(
      [U('FRANCE', 'A', 'PAR'), U('FRANCE', 'A', 'MAR'), U('GERMANY', 'A', 'MUN')],
      { year: 1901, season: 'SPRING', kind: 'MOVE' },
    );
    setOrder(s, { unit: 'PAR', type: 'move', dest: 'BUR', destCoast: null, viaConvoy: false });
    setOrder(s, { unit: 'MAR', type: 'support', target: 'PAR', targetDest: 'BUR' });
    setOrder(s, { unit: 'MUN', type: 'move', dest: 'BUR', destCoast: null, viaConvoy: false });

    const next = resolveMovement(s);

    expect(next.lastMovementReview?.phase).toEqual({ year: 1901, season: 'SPRING', kind: 'MOVE' });
    expect(next.lastMovementReview?.units.map((u) => u.province).sort()).toEqual(['MAR', 'MUN', 'PAR']);
    expect(next.lastMovementReview?.orders['FRANCE']['PAR']).toEqual(s.orders['FRANCE']['PAR']);
    expect(next.lastMovementReview?.orders['GERMANY']['MUN']).toEqual(s.orders['GERMANY']['MUN']);
    expect(next.lastMovementReview?.successfulMoves).toEqual([
      { unit: 'PAR', type: 'move', dest: 'BUR', destCoast: null, viaConvoy: false },
    ]);
  });

  it('enters a Retreat phase when a unit is dislodged, then resolves it', () => {
    const s = active(
      [U('FRANCE', 'A', 'PAR'), U('FRANCE', 'A', 'MAR'), U('GERMANY', 'A', 'BUR')],
      { year: 1901, season: 'SPRING', kind: 'MOVE' },
    );
    setOrder(s, { unit: 'PAR', type: 'move', dest: 'BUR', destCoast: null, viaConvoy: false });
    setOrder(s, { unit: 'MAR', type: 'support', target: 'PAR', targetDest: 'BUR' });
    setOrder(s, { unit: 'BUR', type: 'hold' });

    const r = resolveMovement(s);
    expect(r.phase.kind).toBe('RETREAT');
    expect(r.retreatCtx).toBeTruthy();
    const opts = r.retreatCtx!.options['BUR'];
    expect(opts).not.toContain('PAR'); // can't retreat where the attack came from
    expect(opts).toEqual(expect.arrayContaining(['MUN', 'RUH', 'BEL']));

    // German retreats BUR -> MUN
    r.retreatOrders['GERMANY']['BUR'] = { unit: 'BUR', dest: 'MUN' };
    const after = resolveRetreats(r);
    expect(after.units.find((u) => u.province === 'MUN' && u.power === 'GERMANY')).toBeTruthy();
    expect(after.phase).toEqual({ year: 1901, season: 'FALL', kind: 'MOVE' });
    expect(after.dislodged).toHaveLength(0);
  });

  it('a dislodged unit with no orders disbands', () => {
    const s = active(
      [U('FRANCE', 'A', 'PAR'), U('FRANCE', 'A', 'MAR'), U('GERMANY', 'A', 'BUR')],
      { year: 1901, season: 'SPRING', kind: 'MOVE' },
    );
    setOrder(s, { unit: 'PAR', type: 'move', dest: 'BUR', destCoast: null, viaConvoy: false });
    setOrder(s, { unit: 'MAR', type: 'support', target: 'PAR', targetDest: 'BUR' });
    const r = resolveMovement(s);
    const after = resolveRetreats(r); // no retreat order -> disband
    expect(after.units.some((u) => u.power === 'GERMANY')).toBe(false);
  });

  it('after Fall, recomputes ownership and enters Winter with the right build count', () => {
    const s = active([U('FRANCE', 'A', 'PAR')], { year: 1901, season: 'FALL', kind: 'MOVE' });
    // France owns 4 centers but has 1 unit -> +3, buildable = vacant owned home centers
    s.ownership = { ...s.ownership, PAR: 'FRANCE', BRE: 'FRANCE', MAR: 'FRANCE', SPA: 'FRANCE' };
    const next = resolveMovement(s); // all hold
    expect(next.phase).toEqual({ year: 1901, season: 'WINTER', kind: 'BUILD' });
    expect(next.adjustCtx!.delta['FRANCE']).toBe(3);
    // home centers BRE & MAR are vacant+owned -> buildable; PAR occupied; SPA isn't a home center
    expect(next.adjustCtx!.buildable['FRANCE'].sort()).toEqual(['BRE', 'MAR']);

    next.buildOrders['FRANCE'] = [
      { type: 'build', province: 'BRE', unitType: 'F', coast: null },
      { type: 'build', province: 'MAR', unitType: 'A', coast: null },
    ];
    const spring = resolveAdjustments(next);
    expect(spring.phase).toEqual({ year: 1902, season: 'SPRING', kind: 'MOVE' });
    expect(spring.units.filter((u) => u.power === 'FRANCE')).toHaveLength(3);
    expect(spring.units.find((u) => u.province === 'BRE' && u.type === 'F')).toBeTruthy();
  });

  it('forces disbands via civil disorder when a power has too many units', () => {
    const s = active([U('FRANCE', 'A', 'PAR'), U('FRANCE', 'A', 'MAR'), U('FRANCE', 'A', 'BUR')], {
      year: 1901,
      season: 'WINTER',
      kind: 'BUILD',
    });
    // owns only 1 center, 3 units -> must disband 2
    s.ownership = {};
    for (const k of Object.keys(createInitialGameState('x', 'Y').ownership)) s.ownership[k] = null;
    s.ownership['PAR'] = 'FRANCE';
    const ctx = adjustmentContext(s);
    expect(ctx.delta['FRANCE']).toBe(-2);
    const next = resolveAdjustments(s); // no disband orders -> civil disorder removes 2
    expect(next.units.filter((u) => u.power === 'FRANCE')).toHaveLength(1);
  });

  it('detects an 18-center victory', () => {
    const s = active([], { year: 1905, season: 'FALL', kind: 'MOVE' });
    const owners = Object.keys(s.ownership);
    for (let i = 0; i < owners.length; i++) s.ownership[owners[i]!] = i < 18 ? 'GERMANY' : null;
    expect(checkWinner(s)).toBe('GERMANY');
  });
});
