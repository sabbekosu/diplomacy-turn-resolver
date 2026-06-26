import { describe, it, expect } from 'vitest';
import {
  PROVINCE_LIST,
  SUPPLY_CENTERS,
  armyNeighbors,
  fleetNeighbors,
  fleetLocations,
  initialUnits,
  unitAnchor,
  getProvince,
  fleetAdjacent,
  armyAdjacent,
} from '../map';

describe('standard map data', () => {
  it('has 75 provinces and 34 supply centers', () => {
    expect(PROVINCE_LIST.length).toBe(75);
    expect(SUPPLY_CENTERS.length).toBe(34);
  });

  it('has the correct province type breakdown', () => {
    const seas = PROVINCE_LIST.filter((p) => p.type === 'sea').length;
    const coasts = PROVINCE_LIST.filter((p) => p.type === 'coast').length;
    const land = PROVINCE_LIST.filter((p) => p.type === 'land').length;
    expect(seas).toBe(19);
    expect(coasts).toBe(42);
    expect(land).toBe(14);
  });

  it('detects the three multi-coast provinces', () => {
    const multi = PROVINCE_LIST.filter((p) => p.coasts.length).map((p) => p.id).sort();
    expect(multi).toEqual(['BUL', 'SPA', 'STP']);
  });

  it('army adjacency is symmetric', () => {
    for (const p of PROVINCE_LIST) {
      for (const n of armyNeighbors(p.id)) {
        expect(armyNeighbors(n), `${p.id}->${n}`).toContain(p.id);
      }
    }
  });

  it('fleet adjacency is symmetric', () => {
    for (const loc of fleetLocations()) {
      for (const n of fleetNeighbors(loc)) {
        expect(fleetNeighbors(n), `${loc}->${n}`).toContain(loc);
      }
    }
  });

  it('enforces the coastline rule (no fleet GAS<->MAR, PIE<->VEN)', () => {
    expect(fleetAdjacent('GAS', 'MAR')).toBe(false);
    expect(fleetAdjacent('MAR', 'GAS')).toBe(false);
    expect(fleetAdjacent('PIE', 'VEN')).toBe(false);
    // but armies can use those land borders
    expect(armyAdjacent('GAS', 'MAR')).toBe(true);
    expect(armyAdjacent('PIE', 'VEN')).toBe(true);
  });

  it('models the Kiel and Constantinople canals for fleets', () => {
    expect(fleetNeighbors('KIE')).toEqual(expect.arrayContaining(['BAL', 'HEL']));
    expect(fleetNeighbors('CON')).toEqual(expect.arrayContaining(['BLA', 'AEG']));
  });

  it('starts with 22 units in legal positions with coordinates', () => {
    const units = initialUnits();
    expect(units.length).toBe(22);
    for (const u of units) {
      const prov = getProvince(u.province);
      expect(prov, u.province).toBeDefined();
      const a = unitAnchor(u.province, u.coast);
      expect(a.x, `${u.province} x`).toBeGreaterThan(0);
      expect(a.y, `${u.province} y`).toBeGreaterThan(0);
      // fleets cannot start on landlocked provinces; armies cannot start on sea
      if (u.type === 'F') expect(prov!.type).not.toBe('land');
      if (u.type === 'A') expect(prov!.type).not.toBe('sea');
    }
  });

  it('Russia starts with 4 units, everyone else 3', () => {
    const units = initialUnits();
    const counts: Record<string, number> = {};
    for (const u of units) counts[u.power] = (counts[u.power] ?? 0) + 1;
    expect(counts.RUSSIA).toBe(4);
    for (const p of ['AUSTRIA', 'ENGLAND', 'FRANCE', 'GERMANY', 'ITALY', 'TURKEY']) {
      expect(counts[p]).toBe(3);
    }
  });
});
