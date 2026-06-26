import { describe, it, expect } from 'vitest';
import { legalActionsFor, isLegalOrder, convoyDestinations } from '../legalOrders';
import { initialUnits } from '../map';
import type { UnitState } from '../types';

const A = (power: any, province: string): UnitState => ({ power, type: 'A', province, coast: null });
const F = (power: any, province: string, coast: any = null): UnitState => ({ power, type: 'F', province, coast });

describe('legal order generation', () => {
  it('army move enumerates land/coast neighbors only', () => {
    const units = [A('FRANCE', 'PAR')];
    const la = legalActionsFor(units, 'PAR')!;
    const dests = la.moves.map((m) => m.dest).sort();
    expect(dests).toEqual(['BRE', 'BUR', 'GAS', 'PIC']);
    expect(la.moves.every((m) => !m.viaConvoy)).toBe(true);
  });

  it('fleet move offers both coasts of a multi-coast destination', () => {
    const units = [F('FRANCE', 'MAO')];
    const la = legalActionsFor(units, 'MAO')!;
    const spain = la.moves.filter((m) => m.dest === 'SPA');
    expect(spain.map((m) => m.destCoast).sort()).toEqual(['nc', 'sc']);
  });

  it('fleet cannot move across a non-shared coastline (GAS->MAR)', () => {
    const units = [F('FRANCE', 'GAS')];
    expect(isLegalOrder(units, { unit: 'GAS', type: 'move', dest: 'MAR' })).toBe(false);
    expect(isLegalOrder(units, { unit: 'GAS', type: 'move', dest: 'BRE' })).toBe(true);
  });

  it('computes convoy destinations through a fleet chain', () => {
    // F ENG convoys A LON to BRE/BEL/PIC/WAL/etc.
    const units = [A('ENGLAND', 'LON'), F('ENGLAND', 'ENG')];
    const dests = convoyDestinations(units, 'LON');
    expect(dests).toEqual(expect.arrayContaining(['BRE', 'BEL', 'PIC', 'WAL']));
    // and the army's legal moves include a via-convoy option to BRE
    const la = legalActionsFor(units, 'LON')!;
    expect(la.moves.some((m) => m.dest === 'BRE' && m.viaConvoy)).toBe(true);
  });

  it('multi-fleet convoy chain extends reach', () => {
    const units = [A('ENGLAND', 'LON'), F('ENGLAND', 'NTH'), F('ENGLAND', 'NWG')];
    const dests = convoyDestinations(units, 'LON');
    expect(dests).toEqual(expect.arrayContaining(['NWY'])); // LON -NTH-NWG- NWY
  });

  it('support: a unit can support a neighbor holding', () => {
    const units = [A('GERMANY', 'MUN'), A('GERMANY', 'BER')];
    const la = legalActionsFor(units, 'MUN')!;
    // MUN can support BER holding (they are adjacent)
    expect(la.supports.some((s) => s.target === 'BER' && s.targetDest === 'BER')).toBe(true);
  });

  it('support: a unit can support a move into a province it borders', () => {
    // A MAR supports A GAS -> SPA ? MAR borders SPA, GAS borders SPA
    const units = [A('FRANCE', 'MAR'), A('FRANCE', 'GAS')];
    const la = legalActionsFor(units, 'MAR')!;
    expect(la.supports.some((s) => s.target === 'GAS' && s.targetDest === 'SPA')).toBe(true);
  });

  it('fleet in a sea can convoy an adjacent army', () => {
    const units = [A('ITALY', 'TUN'), F('ITALY', 'ION')];
    const la = legalActionsFor(units, 'ION')!;
    expect(la.convoys.some((c) => c.target === 'TUN' && c.targetDest === 'GRE')).toBe(true);
  });

  it('initial position: every unit produces only legal orders', () => {
    const units = initialUnits();
    for (const u of units) {
      const la = legalActionsFor(units, u.province)!;
      expect(la).not.toBeNull();
      for (const m of la.moves)
        expect(isLegalOrder(units, { unit: u.province, type: 'move', dest: m.dest, destCoast: m.destCoast, viaConvoy: m.viaConvoy })).toBe(true);
    }
  });
});
