// Regenerates packages/shared/src/generated/standardMap.ts from the canonical
// jDip standard map graph + SVG coordinates.
//
//   node packages/shared/scripts/regenerate-map.mjs
//
// The province adjacency graph is factual data about the standard board and is
// re-encoded here. Rendering geometry (polygons, unit/SC coordinates, labels)
// is derived from the jDip standard map SVG (GPL — see ATTRIBUTION.md). The
// dpjudge .map format encodes army-vs-fleet borders by letter case: a LOWERCASE
// neighbour is an army-only land border (no shared coastline), UPPERCASE is
// fleet-navigable.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAP_URL = 'https://raw.githubusercontent.com/diplomacy/diplomacy/master/diplomacy/maps/standard.map';
const SVG_URL = 'https://raw.githubusercontent.com/diplomacy/diplomacy/master/diplomacy/maps/svg/standard.svg';
const OUT = fileURLToPath(new URL('../src/generated/standardMap.ts', import.meta.url));

const SVG_ALIAS = { gol: 'LYO', mid: 'MAO', nat: 'NAO', nrg: 'NWG', tyn: 'TYS' };
const aliasToId = (raw) => SVG_ALIAS[raw.toLowerCase()] ?? raw.toUpperCase();
const normLoc = (tok) => {
  const [base, coast] = tok.split('/');
  return coast ? `${base.toUpperCase()}/${coast.toLowerCase()}` : base.toUpperCase();
};
const baseOf = (loc) => loc.split('/')[0];

const mapTxt = await (await fetch(MAP_URL)).text();
const svgTxt = await (await fetch(SVG_URL)).text();
const lines = mapTxt.split(/\r?\n/);

const POWERS = [];
const homeOf = {};
const startUnits = [];
const neutralScs = [];
let curPower = null;
for (const line of lines) {
  const head = line.match(/^([A-Z]+)\s+\(([A-Z]+)\)\s+(.+)$/);
  if (head) {
    curPower = head[1];
    POWERS.push(curPower);
    for (const c of head[3].trim().split(/\s+/)) homeOf[c.toUpperCase()] = curPower;
    continue;
  }
  const unit = line.match(/^([AF])\s+(\S+)\s*$/);
  if (unit && curPower) { startUnits.push({ power: curPower, type: unit[1], loc: normLoc(unit[2]) }); continue; }
  const un = line.match(/^UNOWNED\s+(.+)$/);
  if (un) for (const c of un[1].trim().split(/\s+/)) neutralScs.push(c.toUpperCase());
}

const names = {};
for (const line of lines) {
  const m = line.match(/^(.+?)\s*=\s*(.+)$/);
  if (!m) continue;
  const first = m[2].trim().split(/\s+/)[0];
  if (!/^[a-z]{2,4}$/.test(first)) continue;
  names[aliasToId(first)] = m[1].trim();
}

const TYPE = { WATER: 'sea', LAND: 'land', COAST: 'coast', SHUT: 'impassable' };
const typeOf = {};
const coastsOf = {};
const adjLine = {};
for (const line of lines) {
  const m = line.match(/^(WATER|LAND|COAST|SHUT)\s+(\S+)\s+ABUTS\s+(.*)$/);
  if (!m) continue;
  const tokens = m[3].trim().split(/\s+/).filter(Boolean);
  const base = m[2].toUpperCase().split('/')[0];
  const coast = m[2].includes('/') ? m[2].split('/')[1].toLowerCase() : null;
  if (coast) { (coastsOf[base] ??= new Set()).add(coast); adjLine[`${base}/${coast}`] = { tokens }; }
  else { typeOf[base] = TYPE[m[1]]; adjLine[base] = { tokens }; }
}
const isPlayable = (id) => typeOf[id] && typeOf[id] !== 'impassable';

const provinces = [];
for (const id of Object.keys(typeOf).sort()) {
  if (typeOf[id] === 'impassable') continue;
  provinces.push({
    id, name: names[id] ?? id, type: typeOf[id],
    sc: !!homeOf[id] || neutralScs.includes(id),
    home: homeOf[id] ?? null,
    coasts: coastsOf[id] ? [...coastsOf[id]].sort() : [],
  });
}

const ARMY_ADJ = {};
for (const p of provinces) {
  if (p.type === 'sea') continue;
  const set = new Set();
  for (const tok of adjLine[p.id].tokens) {
    const nb = tok.toUpperCase().split('/')[0];
    if (nb !== p.id && isPlayable(nb) && (typeOf[nb] === 'land' || typeOf[nb] === 'coast')) set.add(nb);
  }
  ARMY_ADJ[p.id] = [...set].sort();
}

const FLEET_ADJ = {};
const fleetLocs = [];
for (const p of provinces) {
  if (p.type === 'sea') fleetLocs.push(p.id);
  else if (p.type === 'coast') p.coasts.length ? p.coasts.forEach((c) => fleetLocs.push(`${p.id}/${c}`)) : fleetLocs.push(p.id);
}
for (const loc of fleetLocs) {
  const set = new Set();
  for (const tok of adjLine[loc].tokens) {
    if (tok !== tok.toUpperCase()) continue; // lowercase = army-only border
    const nb = tok.toUpperCase().split('/')[0];
    if (isPlayable(nb) && (typeOf[nb] === 'sea' || typeOf[nb] === 'coast')) {
      const norm = normLoc(tok);
      if (baseOf(norm) !== baseOf(loc)) set.add(norm);
    }
  }
  FLEET_ADJ[loc] = [...set].sort();
}

const UNIT_COORDS = {};
const provRe = /<jdipNS:PROVINCE name="([a-z-]+)">([\s\S]*?)<\/jdipNS:PROVINCE>/g;
for (let pm; (pm = provRe.exec(svgTxt)); ) {
  const um = pm[2].match(/<jdipNS:UNIT x="([\d.]+)" y="([\d.]+)"/);
  if (!um) continue;
  const loc = pm[1].includes('-')
    ? `${aliasToId(pm[1].split('-')[0])}/${pm[1].split('-')[1]}`
    : aliasToId(pm[1]);
  UNIT_COORDS[loc] = { x: +um[1], y: +um[2] };
}

const SC_COORDS = {};
for (let sm, re = /<use\b([^>]*\bid="sc_[A-Z]+"[^>]*)>/g; (sm = re.exec(svgTxt)); ) {
  const a = sm[1];
  SC_COORDS[a.match(/id="sc_([A-Z]+)"/)[1]] = { x: +a.match(/\bx="([\d.]+)"/)[1] + 10, y: +a.match(/\by="([\d.]+)"/)[1] + 10 };
}

const PROVINCE_PATHS = {};
const IMPASSABLE_PATHS = {};
for (let am, re = /<path\b([^>]*)>/g; (am = re.exec(svgTxt)); ) {
  const idm = am[1].match(/id="_([a-z-]+)"/);
  const dm = am[1].match(/\bd="([^"]+)"/);
  if (!idm || !dm) continue;
  const id = aliasToId(idm[1]);
  if (id === 'SWI') IMPASSABLE_PATHS[id] = dm[1];
  else PROVINCE_PATHS[id] = dm[1];
}

const LABELS = [];
const lb = svgTxt.match(/<g class="labeltext24" id="BriefLabelLayer">([\s\S]*?)<\/g>/);
if (lb) for (let tm, re = /<text\b([^>]*)>([^<]+)<\/text>/g; (tm = re.exec(lb[1])); )
  LABELS.push({ text: tm[2].trim(), x: +tm[1].match(/\bx="([\d.]+)"/)[1], y: +tm[1].match(/\by="([\d.]+)"/)[1], small: /labeltext18/.test(tm[1]) });

const vb = svgTxt.match(/viewBox="([^"]+)"/)[1];
const j = (v) => JSON.stringify(v);
const ts = `// AUTO-GENERATED by scripts/regenerate-map.mjs. Do not edit by hand.
/* eslint-disable */
export const VIEWBOX = ${j(vb)};
export const POWERS = ${j(POWERS)} as const;
export const PROVINCES = ${j(provinces)};
export const ARMY_ADJ: Record<string, string[]> = ${j(ARMY_ADJ)};
export const FLEET_ADJ: Record<string, string[]> = ${j(FLEET_ADJ)};
export const UNIT_COORDS: Record<string, { x: number; y: number }> = ${j(UNIT_COORDS)};
export const SC_COORDS: Record<string, { x: number; y: number }> = ${j(SC_COORDS)};
export const PROVINCE_PATHS: Record<string, string> = ${j(PROVINCE_PATHS)};
export const IMPASSABLE_PATHS: Record<string, string> = ${j(IMPASSABLE_PATHS)};
export const LABELS: { text: string; x: number; y: number; small: boolean }[] = ${j(LABELS)};
export const START_UNITS = ${j(startUnits)};
export const NEUTRAL_SCS = ${j(neutralScs)};
`;
fs.writeFileSync(OUT, ts);
console.log(`wrote ${OUT}: ${provinces.length} provinces, ${provinces.filter((p) => p.sc).length} SCs, ${Object.keys(FLEET_ADJ).length} fleet locations`);
