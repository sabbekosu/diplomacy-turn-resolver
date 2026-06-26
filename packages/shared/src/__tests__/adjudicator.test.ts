import { describe, it, expect } from 'vitest';
import { adjudicate } from '../adjudicator';
import type { Order, Power, UnitState, UnitType } from '../types';

// --- tiny DSL -------------------------------------------------------------
function U(power: Power, type: UnitType, province: string, coast: any = null): UnitState {
  return { power, type, province, coast };
}
type O = Order;
const mv = (unit: string, dest: string, viaConvoy = false): O => ({ unit, type: 'move', dest, destCoast: null, viaConvoy });
const mvc = (unit: string, dest: string, destCoast: any): O => ({ unit, type: 'move', dest, destCoast });
const hold = (unit: string): O => ({ unit, type: 'hold' });
const sup = (unit: string, target: string, targetDest = target): O => ({ unit, type: 'support', target, targetDest });
const cvy = (unit: string, target: string, targetDest: string): O => ({ unit, type: 'convoy', target, targetDest });

function run(units: UnitState[], orders: O[]) {
  const map: Record<string, O> = {};
  for (const o of orders) map[o.unit] = o;
  return adjudicate(units, map);
}
const at = (r: ReturnType<typeof run>, province: string) => r.resolved.find((u) => u.province === province);
const dislodgedAt = (r: ReturnType<typeof run>, province: string) => r.dislodged.find((d) => d.unit.province === province);

describe('adjudicator — basics', () => {
  it('moves into an empty province', () => {
    const r = run([U('FRANCE', 'A', 'PAR')], [mv('PAR', 'BUR')]);
    expect(at(r, 'BUR')).toBeTruthy();
    expect(r.outcomes['PAR']).toBe('success');
  });

  it('two units bounce into the same province', () => {
    const r = run([U('FRANCE', 'A', 'PAR'), U('GERMANY', 'A', 'MUN')], [mv('PAR', 'BUR'), mv('MUN', 'BUR')]);
    expect(at(r, 'BUR')).toBeFalsy();
    expect(at(r, 'PAR')).toBeTruthy();
    expect(at(r, 'MUN')).toBeTruthy();
    expect(r.contested).toContain('BUR');
  });

  it('support lets an attack dislodge a holding unit', () => {
    const r = run(
      [U('FRANCE', 'A', 'PAR'), U('FRANCE', 'A', 'MAR'), U('GERMANY', 'A', 'BUR')],
      [mv('PAR', 'BUR'), sup('MAR', 'PAR', 'BUR'), hold('BUR')],
    );
    expect(at(r, 'BUR')?.power).toBe('FRANCE');
    expect(dislodgedAt(r, 'BUR')?.unit.power).toBe('GERMANY');
    expect(dislodgedAt(r, 'BUR')?.attackedFrom).toBe('PAR');
  });

  it('cutting support stops the dislodge', () => {
    const r = run(
      [U('FRANCE', 'A', 'PAR'), U('FRANCE', 'A', 'MAR'), U('GERMANY', 'A', 'BUR'), U('GERMANY', 'A', 'GAS')],
      [mv('PAR', 'BUR'), sup('MAR', 'PAR', 'BUR'), hold('BUR'), mv('GAS', 'MAR')],
    );
    expect(at(r, 'BUR')?.power).toBe('GERMANY'); // not dislodged
    expect(r.outcomes['MAR']).toBe('cut');
    expect(r.outcomes['PAR']).toBe('bounce');
  });

  it('a unit cannot dislodge a unit of its own power', () => {
    const r = run(
      [U('FRANCE', 'A', 'PAR'), U('FRANCE', 'A', 'GAS'), U('FRANCE', 'A', 'BUR')],
      [mv('PAR', 'BUR'), sup('GAS', 'PAR', 'BUR'), hold('BUR')],
    );
    expect(at(r, 'BUR')?.province).toBe('BUR');
    expect(dislodgedAt(r, 'BUR')).toBeFalsy();
    expect(r.outcomes['PAR']).toBe('bounce');
  });
});

describe('adjudicator — head to head & circular', () => {
  it('head-to-head with equal strength bounces both', () => {
    const r = run([U('GERMANY', 'A', 'BER'), U('GERMANY', 'F', 'KIE')], [mv('BER', 'KIE'), mv('KIE', 'BER')]);
    // same power, equal strength: both bounce
    expect(at(r, 'BER')).toBeTruthy();
    expect(at(r, 'KIE')).toBeTruthy();
  });

  it('head-to-head with support dislodges the weaker side', () => {
    const r = run(
      [U('GERMANY', 'A', 'BER'), U('GERMANY', 'A', 'MUN'), U('RUSSIA', 'F', 'KIE')],
      [mv('BER', 'KIE'), sup('MUN', 'BER', 'KIE'), mv('KIE', 'BER')],
    );
    expect(at(r, 'KIE')?.power).toBe('GERMANY');
    expect(dislodgedAt(r, 'KIE')?.unit.power).toBe('RUSSIA');
  });

  it('three-unit circular movement all succeed', () => {
    const r = run(
      [U('AUSTRIA', 'A', 'VIE'), U('AUSTRIA', 'A', 'BUD'), U('AUSTRIA', 'A', 'GAL')],
      [mv('VIE', 'BUD'), mv('BUD', 'GAL'), mv('GAL', 'VIE')],
    );
    expect(at(r, 'BUD')?.province).toBe('BUD');
    expect(at(r, 'GAL')?.province).toBe('GAL');
    expect(at(r, 'VIE')?.province).toBe('VIE');
    expect(r.outcomes['VIE']).toBe('success');
    expect(r.outcomes['BUD']).toBe('success');
    expect(r.outcomes['GAL']).toBe('success');
  });
});

describe('adjudicator — convoys', () => {
  it('convoys an army across one sea', () => {
    const r = run([U('ENGLAND', 'A', 'LON'), U('ENGLAND', 'F', 'NTH')], [mv('LON', 'BEL', true), cvy('NTH', 'LON', 'BEL')]);
    expect(at(r, 'BEL')?.power).toBe('ENGLAND');
    expect(r.outcomes['LON']).toBe('success');
  });

  it('a disrupted convoy fails (convoying fleet dislodged)', () => {
    const r = run(
      [
        U('ENGLAND', 'A', 'LON'),
        U('ENGLAND', 'F', 'NTH'),
        U('GERMANY', 'F', 'HOL'),
        U('GERMANY', 'F', 'HEL'),
      ],
      [mv('LON', 'BEL', true), cvy('NTH', 'LON', 'BEL'), mv('HOL', 'NTH'), sup('HEL', 'HOL', 'NTH')],
    );
    expect(at(r, 'BEL')).toBeFalsy();
    expect(dislodgedAt(r, 'NTH')?.unit.power).toBe('ENGLAND');
    expect(r.outcomes['LON']).toBe('convoy-disrupted');
  });

  it('multi-fleet convoy chain', () => {
    const r = run(
      [U('ENGLAND', 'A', 'LON'), U('ENGLAND', 'F', 'NTH'), U('ENGLAND', 'F', 'NWG')],
      [mv('LON', 'NWY', true), cvy('NTH', 'LON', 'NWY'), cvy('NWG', 'LON', 'NWY')],
    );
    expect(at(r, 'NWY')?.power).toBe('ENGLAND');
  });
});

describe('adjudicator — convoy paradoxes (Szykman)', () => {
  it('6.F.16 Pandin\'s Paradox: convoyer survives via beleaguered garrison', () => {
    const r = run(
      [
        U('ENGLAND', 'F', 'LON'),
        U('ENGLAND', 'F', 'WAL'),
        U('FRANCE', 'A', 'BRE'),
        U('FRANCE', 'F', 'ENG'),
        U('GERMANY', 'F', 'NTH'),
        U('GERMANY', 'F', 'BEL'),
      ],
      [
        sup('LON', 'WAL', 'ENG'),
        mv('WAL', 'ENG'),
        mv('BRE', 'LON', true),
        cvy('ENG', 'BRE', 'LON'),
        sup('NTH', 'BEL', 'ENG'),
        mv('BEL', 'ENG'),
      ],
    );
    // Szykman: convoy fails, nothing moves, the convoying fleet is NOT dislodged
    expect(at(r, 'ENG')?.power).toBe('FRANCE');
    expect(dislodgedAt(r, 'ENG')).toBeFalsy();
    expect(at(r, 'BRE')?.power).toBe('FRANCE');
    expect(r.outcomes['BRE']).toBe('convoy-disrupted');
    expect(r.outcomes['WAL']).toBe('bounce');
    expect(r.outcomes['BEL']).toBe('bounce');
  });

  it('6.F.15 paradox core resolves but an unrelated convoy still succeeds', () => {
    const r = run(
      [
        U('ENGLAND', 'F', 'LON'),
        U('ENGLAND', 'F', 'WAL'),
        U('FRANCE', 'A', 'BRE'),
        U('FRANCE', 'F', 'ENG'),
        U('ITALY', 'F', 'IRI'),
        U('ITALY', 'F', 'MAO'),
        U('ITALY', 'A', 'NAF'),
      ],
      [
        sup('LON', 'WAL', 'ENG'),
        mv('WAL', 'ENG'),
        mv('BRE', 'LON', true),
        cvy('ENG', 'BRE', 'LON'),
        cvy('IRI', 'NAF', 'WAL'),
        cvy('MAO', 'NAF', 'WAL'),
        mv('NAF', 'WAL', true),
      ],
    );
    expect(at(r, 'ENG')?.power).toBe('ENGLAND'); // F Wales took the channel
    expect(dislodgedAt(r, 'ENG')?.unit.power).toBe('FRANCE'); // French convoyer dislodged
    expect(r.outcomes['BRE']).toBe('convoy-disrupted');
    expect(at(r, 'WAL')?.power).toBe('ITALY'); // unrelated convoy unaffected
    expect(r.outcomes['NAF']).toBe('success');
  });
});

describe('adjudicator — beleaguered garrison', () => {
  it('two equal attacks bounce and the defender survives', () => {
    const r = run(
      [
        U('RUSSIA', 'F', 'NTH'),
        U('ENGLAND', 'F', 'NWG'),
        U('ENGLAND', 'F', 'EDI'),
        U('GERMANY', 'F', 'HEL'),
        U('GERMANY', 'F', 'HOL'),
      ],
      [hold('NTH'), mv('NWG', 'NTH'), sup('EDI', 'NWG', 'NTH'), mv('HEL', 'NTH'), sup('HOL', 'HEL', 'NTH')],
    );
    expect(at(r, 'NTH')?.power).toBe('RUSSIA'); // survives
    expect(dislodgedAt(r, 'NTH')).toBeFalsy();
    expect(r.contested).toContain('NTH');
  });
});
