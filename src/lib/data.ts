import criteria from './criteria.json';
import { ALSO } from './names';
/** World Heritage is split by category; the other lists have one marker each. */
export type Cat = 'c' | 'n' | 'm' | 'g' | 'b' | 't';
export type Coll = 'w' | 'g' | 'b' | 't';
export const COLLS: Record<Coll, { short: string; one: string; many: string; since: string }> = {
  w: {
    short: 'World Heritage',
    one: 'World Heritage site',
    many: 'World Heritage sites',
    since: 'Inscribed',
  },
  g: { short: 'Geoparks', one: 'geopark', many: 'geoparks', since: 'UNESCO geopark since' },
  b: { short: 'Biosphere', one: 'biosphere reserve', many: 'biosphere reserves', since: 'Reserve since' },
  t: { short: 'Traditions', one: 'living tradition', many: 'living traditions', since: 'Listed' },
};
/** Which list a link's number belongs to. */
export const collOf = (id: number): Coll => (id >= 40000 ? 't' : id >= 30000 ? 'b' : id >= 20000 ? 'g' : 'w');
export interface Site {
  id: number;
  coll: Coll;
  name: string;
  countries: number[];
  regions: number[];
  cat: Cat;
  year: number;
  danger: number;
  lon: number | null;
  lat: number | null;
  parts: number;
  /** Everything a search by name looks at, folded, each word after a space. */
  key: string;
  order: string;
}
export interface Country {
  i: number;
  iso: string;
  name: string;
  counts: number[];
  at: [number, number];
}
export interface Region {
  i: number;
  country: number;
  slug: string;
  name: string;
}
export interface Index {
  source: { modified: string | null; checked: string };
  countries: Country[];
  regions: Region[];
  sites: Site[];
  byId: Map<number, Site>;
  totals: number[];
  has: Coll[];
  stamp?: string;
}
export interface Photo {
  src: string;
  w: number;
  h: number;
  author: string;
  licence: string;
  licenceUrl: string | null;
  page: string;
}
/** lon, lat, name, province, km offshore (0 inside, -1 offshore) */
export type Part = [number, number, string, string | null, number];
export interface Detail {
  text: string;
  names: Record<string, string>;
  states: string[];
  criteria: string[];
  ha: number | null;
  photo: Photo | null;
  parts: Part[];
  sections?: [string, string][];
  people?: number | null;
  zones?: number[] | null;
  url?: string;
  web?: string | null;
  kind?: string;
  topics?: string[];
  video?: string | null;
  others?: [number, string][];
  linked?: [number, string][];
}

export const CATS: Record<Cat, string> = {
  c: 'Cultural',
  n: 'Natural',
  m: 'Mixed',
  g: 'Global Geopark',
  b: 'Biosphere Reserve',
  t: 'Living tradition',
};
/** UNESCO's ten reasons for listing, in short. The static pages use the same words. */
export const CRITERIA: Record<string, string> = criteria;
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'‘`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .toLowerCase()
    .trim();

export async function loadIndex(): Promise<Index> {
  const r = await fetch('./data/index.json');
  if (!r.ok) throw new Error(`index ${r.status}`);
  const d = await r.json();
  const countries: Country[] = d.countries.map(([iso, name, counts, at]: any[], i: number) => ({
    i,
    iso,
    name,
    counts,
    at,
  }));
  const regions: Region[] = d.regions.map(([country, slug, name]: [number, string, string], i: number) => ({
    i,
    country,
    slug,
    name,
  }));
  const ix: Index = {
    source: d.source,
    countries,
    regions,
    sites: [],
    byId: new Map(),
    totals: d.totals,
    has: [],
    stamp: d.stamp,
  };
  return join(ix, 'w', d.sites);
}
/** A new index with one more list in it. */
export const join = (ix: Index, coll: Coll, rows: any[][]): Index => joinAll(ix, [[coll, rows]]);
/** Adds several lists in one step, so everything that depends on the index updates once. */
export function joinAll(ix: Index, lists: [Coll, any[][]][]): Index {
  const add = lists.flatMap(([coll, rows]) => rows.map((row) => read(ix, coll, row)));
  if (!lists.length) return ix;
  const sites = [...ix.sites, ...add].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
  return {
    ...ix,
    sites,
    byId: new Map(sites.map((s) => [s.id, s])),
    has: [...ix.has, ...lists.map(([c]) => c)],
  };
}
function read(ix: Index, coll: Coll, row: any[]): Site {
  const [id, name, cs, rs, cat, year, danger, lon, lat, parts, topics = ''] = row;
  return {
    coll,
    order: fold(name).replace(/^(?=\d)/, '~'),
    id,
    name,
    countries: cs,
    regions: rs,
    cat,
    year,
    danger,
    lon,
    lat,
    parts,
    key:
      ' ' +
      fold(
        [
          name,
          ALSO[id] ?? '',
          ...cs.map((c: number) => ix.countries[c].name),
          ...rs.map((x: number) => ix.regions[x].name),
          topics,
        ].join(' '),
      ),
  };
}
/** One of the other lists, still as rows; joinAll adds it. */
export async function loadMore(coll: Coll, stamp?: string): Promise<any[][]> {
  const r = await fetch(`./data/more-${coll}.json`);
  if (!r.ok) throw new Error(`${coll} ${r.status}`);
  const j = await r.json();
  if (stamp && j.stamp !== stamp) throw new Error('the lists were updated');
  return j.rows;
}
/** Which places have a word starting this way in their description. */
export type Words = (start: string) => Set<number>;
export function wordIndex(j: { ids: number[]; words: string; at: string }): Words {
  const words = j.words.split(' '),
    at = j.at.split(','),
    known = new Map<string, Set<number>>();
  return (start) => {
    let hit = known.get(start);
    if (hit) return hit;
    hit = new Set<number>();
    known.set(start, hit);
    let lo = 0,
      hi = words.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (words[m] < start) lo = m + 1;
      else hi = m;
    }
    // Short words must match whole ("wat", not every word that starts with it).
    const fits = (w?: string) =>
      start.length > 3 ? !!w?.startsWith(start) : start.length === 3 && w === start;
    for (; fits(words[lo]); lo++) {
      let n = 0;
      for (const d of at[lo].split(' ')) hit.add(j.ids[(n += parseInt(d, 36))]);
    }
    return hit;
  };
}
export async function loadWords(): Promise<Words> {
  const r = await fetch('./data/words.json');
  if (!r.ok) throw new Error('words');
  return wordIndex(await r.json());
}
const details = new Map<number, Promise<Detail>>();
export function loadDetail(id: number): Promise<Detail> {
  let p = details.get(id);
  if (!p) {
    p = fetch(`./data/s/${id}.json`).then((r) => {
      if (!r.ok) throw new Error(`site ${r.status}`);
      return r.json();
    });
    p.catch(() => details.delete(id));
    details.set(id, p);
  }
  return p;
}
export function place(ix: Index, s: Site, max = 2): string {
  const cs = s.countries.map((c) => ix.countries[c].name);
  if (!cs.length) return 'Listed without a state';
  if (cs.length > max) return `${cs.slice(0, max).join(', ')} and ${cs.length - max} more`;
  if (cs.length === 1 && s.regions.length === 1 && ix.regions[s.regions[0]].name !== cs[0])
    return `${ix.regions[s.regions[0]].name}, ${cs[0]}`;
  return cs.join(', ');
}
export function km(aLon: number, aLat: number, bLon: number, bLat: number) {
  const r = Math.PI / 180,
    h =
      Math.sin(((bLat - aLat) * r) / 2) ** 2 +
      Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
