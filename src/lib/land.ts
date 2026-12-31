import { COLLS, type Coll, type Site } from './data';
/** The land around each site: height at its point, and the rise and fall within 5 km. */
export interface Land {
  ground: number;
  relief: number;
  cell: number;
  crit: string[];
  /** Places in other parts of the world with the most similar land, nearest match first. */
  like: number[];
  sheet: HTMLImageElement;
}
export interface LandSet {
  cell: number;
  per: number;
  by: Map<number, Land>;
  ground: number[];
  relief: number[];
  reasons: Record<string, number>;
}
export type Lens = '' | 'height' | 'rugged' | 'reason' | 'decade' | 'latitude';
export const LENSES: [Lens, string][] = [
  ['', 'Map'],
  ['height', 'Height'],
  ['rugged', 'Ruggedness'],
  ['reason', 'Reason'],
  ['decade', 'Decade'],
  ['latitude', 'Latitude'],
];
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
export const REASON: Record<string, string> = {
  i: 'Creative genius',
  ii: 'Exchange of ideas',
  iii: 'Witness to a culture',
  iv: 'Landmark building',
  v: 'Way of living',
  vi: 'Beliefs and events',
  vii: 'Natural beauty',
  viii: "Earth's history",
  ix: 'Living processes',
  x: 'Threatened species',
};

const once = new Map<Coll, Promise<LandSet>>();
function one(c: Coll): Promise<LandSet> {
  let p = once.get(c);
  if (p) return p;
  const sheet = new Image();
  sheet.src = `./data/land-${c}.webp`;
  p = Promise.all([
    fetch(`./data/land-${c}.json`).then((r) => {
      if (!r.ok) throw new Error('land');
      return r.json();
    }),
    sheet.decode(),
  ]).then(([j]) =>
    pack(
      j.cell,
      j.per,
      new Map(
        j.sites.map(
          ([id, ground, relief, mask, cell, like]: [number, number, number, number, number, number[]]) => [
            id,
            { ground, relief, cell, sheet, like: like ?? [], crit: ROMAN.filter((_, i) => mask & (1 << i)) },
          ],
        ),
      ),
    ),
  );
  once.set(c, p);
  p.catch(() => once.delete(c));
  return p;
}
function pack(cell: number, per: number, by: Map<number, Land>): LandSet {
  const reasons: Record<string, number> = {};
  for (const l of by.values()) for (const c of l.crit) reasons[c] = (reasons[c] ?? 0) + 1;
  const has = [...by.values()].filter((l) => l.cell >= 0),
    sort = (f: (l: Land) => number) => has.map(f).sort((a, b) => a - b);
  return { cell, per, by, ground: sort((l) => l.ground), relief: sort((l) => l.relief), reasons };
}
/** The land for one or more lists. Traditions have none. */
export async function loadLand(colls: Coll[]): Promise<LandSet> {
  const all = await Promise.all(colls.filter((c) => c !== 't').map(one));
  if (all.length === 1) return all[0];
  return pack(all[0]?.cell ?? 48, all[0]?.per ?? 36, new Map(all.flatMap((l) => [...l.by])));
}
/** Share of all sites with a smaller value, from 0 to 1. */
export const share = (sorted: number[], v: number) => {
  let i = 0;
  while (i < sorted.length && sorted[i] < v) i++;
  return i / Math.max(1, sorted.length);
};
/**
 * What stands out about a place's land within its own country, in plain sentences.
 * Only places wholly in one country are compared: the recorded point of a shared one may lie across the border.
 * A lead of under 20 m is within the error of the measurements, so it isn't called first.
 */
export function standout(site: Site, sites: Site[], land: LandSet, country: string): string[] {
  if (site.countries.length !== 1) return [];
  const peers = sites.filter(
      (s) =>
        s.coll === site.coll &&
        s.countries.length === 1 &&
        s.countries[0] === site.countries[0] &&
        (land.by.get(s.id)?.cell ?? -1) >= 0,
    ),
    n = peers.length,
    kind = site.coll === 'w' ? 'sites' : COLLS[site.coll].many;
  if (n < 4 || !peers.includes(site)) return [];
  const say = (k: 'ground' | 'relief', most: string, least: string) => {
    const all = peers.map((s) => land.by.get(s.id)![k]).sort((a, b) => b - a),
      v = land.by.get(site.id)![k];
    if (v - all[1] >= 20) return most;
    if (all[n - 2] - v >= 20) return least;
    return n >= 12 && v > all[3] ? `one of the three ${most.replace(/^the /, '')}` : '';
  };
  const high = say('ground', 'the highest', 'the lowest'),
    rough = say('relief', 'the most rugged', 'the flattest'),
    of = `of the ${n} ${kind} wholly in ${country}`;
  if (high && rough) return [`On ${high} and ${rough} land ${of}.`];
  return high || rough ? [`On ${high || rough} land ${of}.`] : [];
}
export interface Band {
  key: string;
  name: string;
  note: string;
  ids: number[];
}
const m = (v: number) => `${v.toLocaleString('en')} m`;

export function bands(lens: Lens, sites: Site[], land: LandSet): Band[] {
  const get = (s: Site) => land.by.get(s.id),
    known = sites.filter((s) => (get(s)?.cell ?? -1) >= 0);
  const cut = (edges: [number, string, string][], v: (s: Site) => number) => {
    const a = [...known].sort((x, y) => v(y) - v(x));
    return edges.map(([lo, name, note], i) => ({
      key: name,
      name,
      note,
      ids: a.filter((s) => v(s) >= lo && (i === 0 || v(s) < edges[i - 1][0])).map((s) => s.id),
    }));
  };
  let out: Band[] = [];
  if (lens === 'height')
    out = cut(
      [
        [3000, 'Above 3,000 m', ''],
        [2000, '2,000 to 3,000 m', ''],
        [1000, '1,000 to 2,000 m', ''],
        [500, '500 to 1,000 m', ''],
        [200, '200 to 500 m', ''],
        [50, '50 to 200 m', ''],
        [-1e4, 'Below 50 m', ''],
      ],
      (s) => get(s)!.ground,
    );
  if (lens === 'rugged')
    out = cut(
      [
        [2000, 'Towering', 'over 2,000 m'],
        [1000, 'Mountainous', '1,000 to 2,000 m'],
        [500, 'Steep', '500 to 1,000 m'],
        [200, 'Hilly', '200 to 500 m'],
        [75, 'Rolling', '75 to 200 m'],
        [-1, 'Flat', 'under 75 m'],
      ],
      (s) => get(s)!.relief,
    );
  if (lens === 'latitude')
    out = cut(
      [
        [66.5, 'Arctic', 'above 66.5° N'],
        [50, 'Cool north', '50 to 66.5° N'],
        [35, 'Mild north', '35 to 50° N'],
        [23.4, 'Warm north', '23.4 to 35° N'],
        [0, 'Northern tropics', '0 to 23.4° N'],
        [-23.4, 'Southern tropics', '0 to 23.4° S'],
        [-90, 'Far south', 'below 23.4° S'],
      ],
      (s) => s.lat!,
    );
  if (lens === 'decade') {
    const a = [...sites].sort((x, y) => x.year - y.year);
    for (let y = 1970; y <= 2020; y += 10)
      out.push({
        key: `${y}`,
        name: `${y}s`,
        note: y === 1970 ? `from ${a[0]?.year}` : y === 2020 ? 'so far' : '',
        ids: a.filter((s) => s.year >= y && s.year < y + 10).map((s) => s.id),
      });
  }
  if (lens === 'reason')
    out = ROMAN.map((c) => ({
      key: c,
      name: REASON[c],
      note: `criterion ${c}`,
      ids: sites.filter((s) => get(s)?.crit.includes(c)).map((s) => s.id),
    }));
  return out.filter((b) => b.ids.length);
}
/** One true sentence about what is on screen, worked out from the sites shown. */
export function finding(lens: Lens, sites: Site[], land: LandSet): string {
  const known = sites.filter((s) => (land.by.get(s.id)?.cell ?? -1) >= 0);
  if (!known.length) return '';
  const top = (f: (s: Site) => number) => known.reduce((a, b) => (f(b) > f(a) ? b : a)),
    mid = (f: (s: Site) => number) => known.map(f).sort((a, b) => a - b)[Math.floor(known.length / 2)],
    ten = (v: number) => Math.round(v / 10) * 10;
  const kinds = new Set(sites.map((s) => s.coll)),
    these = kinds.size === 1 ? (kinds.has('w') ? 'sites' : COLLS[[...kinds][0]].many) : 'places',
    it = kinds.size === 1 ? (kinds.has('w') ? 'site' : COLLS[[...kinds][0]].one) : 'place';
  const G = (s: Site) => land.by.get(s.id)!.ground,
    R = (s: Site) => land.by.get(s.id)!.relief,
    B = bands(lens, sites, land),
    big = B.reduce((a, b) => (b.ids.length > a.ids.length ? b : a), B[0]);
  if (known.length === 1) return '';
  if (lens === 'height') {
    const h = top(G);
    return `Half of these ${these} stand below ${m(ten(mid(G)))}. The highest recorded point is ${h.name}, at about ${m(ten(G(h)))}.`;
  }
  if (lens === 'rugged') {
    const h = top(R);
    return `Within 5 km, the land at the typical ${it} rises and falls ${m(ten(mid(R)))}. At ${h.name} it is about ${m(ten(R(h)))}.`;
  }
  if (!big) return '';
  if (lens === 'reason')
    return `“${big.name}” is the most common reason, met by ${big.ids.length.toLocaleString('en')} World Heritage sites. Most meet more than one, so they appear more than once.`;
  if (lens === 'decade')
    return `The ${big.name} added the most: ${big.ids.length.toLocaleString('en')} of the ${sites.length.toLocaleString('en')} ${these} shown.`;
  const south = known.filter((s) => s.lat! < 0).length;
  return `${south.toLocaleString('en')} of ${known.length.toLocaleString('en')} lie south of the equator (${Math.round((south / known.length) * 100)}%).`;
}
