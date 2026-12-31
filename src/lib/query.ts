import type { Lens } from './land';
import { type Words, COLLS, collOf, fold, type Cat, type Coll, type Index, type Site } from './data';

export const FIRST_YEAR = 1976;
export type Box = [number, number, number, number];
export interface Filters {
  colls: Coll[];
  q: string;
  country: string;
  region: string;
  cats: Cat[];
  danger: boolean;
  from: number | null;
  to: number | null;
  box: Box | null;
  /** A chosen list of places, such as the saved ones. */
  pick?: number[];
}
export interface Route {
  filters: Filters;
  site: number | null;
  view: '' | '3d';
  part: number | null;
  look: '' | 'survey' | 'imagery';
  cam?: Cam | null;
  lens?: Lens;
  /** Another place to compare this one with. */
  versus?: number | null;
}
/** lon, lat, zoom, pitch, bearing */
export type Cam = [number, number, number, number, number];
export const EMPTY: Filters = {
  colls: ['w'],
  q: '',
  country: '',
  region: '',
  cats: [],
  danger: false,
  from: null,
  to: null,
  box: null,
};

const int = (v: string | null) => (v && /^\d{1,5}$/.test(v) ? +v : null);

const chosen = (p: URLSearchParams): Coll[] => {
  const c = (p.get('in') ?? '').split(',');
  const r = (Object.keys(COLLS) as Coll[]).filter((k) => c.includes(k));
  return r.length ? r : ['w'];
};
const picked = (p: URLSearchParams) =>
  (p.get('pick') ?? '')
    .split(',')
    .slice(0, 1000)
    .flatMap((x) => int(x) ?? []);
/** The lists a link needs before it can be read. */
export function needs(search: string): Coll[] {
  const p = new URLSearchParams(search),
    id = int(p.get('site')),
    other = int(p.get('with'));
  return [
    ...new Set([
      ...chosen(p),
      ...(id !== null ? [collOf(id)] : []),
      ...(other !== null ? [collOf(other)] : []),
      ...picked(p).map(collOf),
    ]),
  ];
}
/** Unknown or malformed values are dropped and named, so a bad link still opens something useful. */
export function parse(search: string, ix: Index): { route: Route; ignored: string[] } {
  const p = new URLSearchParams(search),
    ignored: string[] = [];
  const f: Filters = { ...EMPTY, colls: chosen(p), q: (p.get('q') ?? '').slice(0, 80) };
  const c = ix.countries.find((x) => x.iso === (p.get('country') ?? '').toUpperCase());
  if (c) f.country = c.iso;
  else if (p.get('country')) ignored.push('country');
  if (p.get('region')) {
    const r = c && ix.regions.find((x) => x.country === c.i && x.slug === p.get('region'));
    if (r) f.region = r.slug;
    else ignored.push('province');
  }
  f.cats = [...new Set((p.get('type') ?? '').split(','))].filter(
    (x): x is Cat => x === 'c' || x === 'n' || x === 'm',
  );
  f.danger = p.get('danger') === '1';
  const from = int(p.get('from')),
    to = int(p.get('to'));
  if (from && from >= FIRST_YEAR) f.from = from;
  else if (p.get('from')) ignored.push('years');
  if (to && to >= (f.from ?? FIRST_YEAR)) f.to = to;
  else if (p.get('to') && !ignored.includes('years')) ignored.push('years');
  const b = p.get('box')?.split(',').map(Number);
  if (b?.length === 4 && b.every(Number.isFinite) && b[1] < b[3]) f.box = b as Box;
  else if (b) ignored.push('area');
  const pick = picked(p).filter((i) => ix.byId.has(i));
  if (pick.length) f.pick = pick;
  else if (p.get('pick')) ignored.push('list');
  const id = int(p.get('site')),
    site = id !== null && ix.byId.has(id) ? id : null;
  if (p.get('site') && site === null) ignored.push('site');
  const other = int(p.get('with')),
    versus =
      site !== null &&
      other !== null &&
      other !== site &&
      ix.byId.get(site)!.lon !== null &&
      ix.byId.get(other)?.lon != null
        ? other
        : null;
  if (p.get('with') && versus === null) ignored.push('comparison');
  const v = p.get('view');
  if (v && v !== '3d') ignored.push('view');
  const view = site !== null && v === '3d' ? v : '',
    part = int(p.get('part')),
    look = p.get('look');
  const ok = view === '3d' && part !== null && part >= 0 && part <= ix.byId.get(site!)!.parts;
  const k = p.get('cam')?.split(',').map(Number),
    cam =
      view === '3d' &&
      k?.length === 5 &&
      k.every(Number.isFinite) &&
      Math.abs(k[0]) <= 180 &&
      Math.abs(k[1]) <= 85 &&
      k[2] >= 3 &&
      k[2] <= 20 &&
      k[3] >= 0 &&
      k[3] <= 80
        ? (k as Cam)
        : null;
  const by = p.get('by') as Lens,
    lens = ['height', 'rugged', 'reason', 'decade', 'latitude'].includes(by) ? by : '';
  return {
    route: {
      ...(cam ? { cam } : {}),
      ...(lens ? { lens } : {}),
      ...(versus ? { versus } : {}),
      filters: f,
      site,
      view,
      part: ok ? part : null,
      look: view === '3d' && (look === 'survey' || look === 'imagery') ? look : '',
    },
    ignored,
  };
}
export function serialise({ filters: f, site, view, part, look, cam, lens, versus }: Route): string {
  const p = new URLSearchParams();
  if (f.colls.join() !== 'w') p.set('in', f.colls.join(','));
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.country) p.set('country', f.country);
  if (f.region) p.set('region', f.region);
  if (f.cats.length) p.set('type', f.cats.join(','));
  if (f.danger) p.set('danger', '1');
  if (f.from) p.set('from', String(f.from));
  if (f.to) p.set('to', String(f.to));
  if (f.box) p.set('box', f.box.map((n) => +n.toFixed(5)).join(','));
  if (f.pick?.length) p.set('pick', f.pick.join(','));
  if (lens) p.set('by', lens);
  if (site !== null) p.set('site', String(site));
  if (site !== null && versus) p.set('with', String(versus));
  if (site !== null && view) p.set('view', view);
  if (view === '3d' && part !== null) p.set('part', String(part));
  if (view === '3d' && look) p.set('look', look);
  if (view === '3d' && cam)
    p.set(
      'cam',
      [cam[0].toFixed(5), cam[1].toFixed(5), cam[2].toFixed(2), cam[3].toFixed(0), cam[4].toFixed(0)].join(
        ',',
      ),
    );
  const s = p.toString().replace(/%2C/g, ',');
  return s ? `?${s}` : '';
}
/** True when words are equal, allowing one typo (insert, delete, replace or swap). */
export function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i),
    y = b.slice(i);
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}
/** What places are called at home, for the names UNESCO gives only in English. */
const LOCAL: Record<string, string> = {
  bayern: 'bavaria',
  koln: 'cologne',
  koeln: 'cologne',
  sachsen: 'saxony',
  hessen: 'hesse',
  thuringen: 'thuringia',
  munchen: 'munich',
  wien: 'vienna',
  praha: 'prague',
  firenze: 'florence',
  venezia: 'venice',
  napoli: 'naples',
  roma: 'rome',
  toscana: 'tuscany',
  lombardia: 'lombardy',
  piemonte: 'piedmont',
  sicilia: 'sicily',
  sardegna: 'sardinia',
  genova: 'genoa',
  sevilla: 'seville',
  andalucia: 'andalusia',
  cataluna: 'catalonia',
  catalunya: 'catalonia',
  bretagne: 'brittany',
  normandie: 'normandy',
  lisboa: 'lisbon',
  warszawa: 'warsaw',
  krakow: 'cracow',
  kobenhavn: 'copenhagen',
  athina: 'athens',
  moskva: 'moscow',
  beijing: 'peking',
  deutschland: 'germany',
  espana: 'spain',
  italia: 'italy',
  osterreich: 'austria',
  schweiz: 'switzerland',
  suisse: 'switzerland',
  polska: 'poland',
  nippon: 'japan',
  brasil: 'brazil',
  turkey: 'turkiye',
  burma: 'myanmar',
  holland: 'netherlands',
  st: 'saint',
  uk: 'united kingdom',
  usa: 'united states',
};
/** Everyday country names, where UNESCO's formal one starts differently. */
const NATIONS: Record<string, string> = {
  'south korea': 'republic of korea',
  'north korea': 'democratic people s republic of korea',
  britain: 'united kingdom',
  'great britain': 'united kingdom',
  america: 'united states',
  russia: 'russian federation',
  vietnam: 'viet nam',
  laos: 'lao people s democratic republic',
  syria: 'syrian arab republic',
  moldova: 'republic of moldova',
  tanzania: 'united republic of tanzania',
  'ivory coast': 'cote d ivoire',
  'cape verde': 'cabo verde',
  'czech republic': 'czechia',
  palestine: 'state of palestine',
};
/** The one country a whole search names, under its formal, everyday or local name. */
export function nation(ix: Index, q: string) {
  const said = fold(q),
    full = NATIONS[said] ?? LOCAL[said] ?? said;
  if (!said) return undefined;
  return (
    ix.countries.find((c) => fold(c.name) === said) ??
    ix.countries.find((c) => fold(c.name) === full || (full !== said && fold(c.name).startsWith(full + ' ')))
  );
}
/** The English name for a local one, once enough of it is typed. */
export function local(q: string): string {
  const w = fold(q);
  return LOCAL[w] ?? (w.length >= 4 ? (Object.entries(LOCAL).find(([k]) => k.startsWith(w))?.[1] ?? '') : '');
}
/** Words that say nothing about a place on their own. */
const SMALL = new Set(['the', 'of', 'and', 'in', 'at', 'on', 'de', 'la', 'le', 'du', 'des', 'to', 'a', 'an']);
/** The words of a search that carry meaning, unless there are no others. */
export function terms(q: string): string[] {
  const all = fold(q).split(' ').filter(Boolean),
    big = all.filter((w) => !SMALL.has(w));
  return big.length ? big : all;
}
export const named = (s: Site, words: string[]) =>
  words.every((w) => {
    const l = local(w);
    return s.key.includes(' ' + w) || (!!l && s.key.includes(' ' + l));
  });

const spelt = new WeakMap<Site[], Map<string, Site[]>>();
/** Every different word in the names, with the places that use it. */
function vocabulary(sites: Site[]) {
  let v = spelt.get(sites);
  if (!v) {
    v = new Map();
    for (const s of sites)
      for (const w of new Set(s.key.split(' ')))
        if (w) {
          const l = v.get(w);
          if (l) l.push(s);
          else v.set(w, [s]);
        }
    spelt.set(sites, v);
  }
  return v;
}
/** Places whose names contain every word, allowing one typo in each. */
function forgiving(sites: Site[], words: string[]): Site[] {
  let left: Set<Site> | null = null;
  for (const w of words) {
    const hit = new Set<Site>();
    for (const [k, l] of vocabulary(sites))
      if (k.startsWith(w) || near(w, k) || near(w, k.slice(0, w.length)))
        for (const s of l) if (!left || left.has(s)) hit.add(s);
    left = hit;
    if (!left.size) return [];
  }
  return left ? sites.filter((s) => left.has(s)) : [];
}
export function textMatch(sites: Site[], q: string, body: Words | null = null): Site[] {
  const words = terms(q);
  if (!words.length) return sites;
  const alt = words.map((w) => local(w));
  const hit = sites.filter((s) =>
    words.every(
      (w, i) => s.key.includes(' ' + w) || body?.(w).has(s.id) || (alt[i] && s.key.includes(' ' + alt[i])),
    ),
  );
  return hit.length ? hit : forgiving(sites, words);
}
/** How many single-letter changes turn one word into another, giving up past two. */
function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** Places somebody may have meant when nothing matched. */
export function meant(sites: Site[], q: string, max = 3): Site[] {
  const words = terms(q).filter((w) => w.length > 3),
    score = new Map<Site, number>();
  for (const w of words)
    for (const [k, l] of vocabulary(sites)) {
      if (k.length < 4 || l.length > 20) continue;
      const d = apart(w, k);
      if (d <= 2) for (const s of l) score.set(s, Math.max(score.get(s) ?? 0, 3 - d));
    }
  // When some places fit the other words too, the rest are only noise.
  const all = terms(q),
    fits = (s: Site) => all.filter((w) => named(s, [w])).length,
    best = Math.max(0, ...[...score.keys()].map(fits));
  return [...score]
    .filter(([s]) => fits(s) === best)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([s]) => s);
}
/** The same search is asked by the list, the map, the counts and the timeline; answer it once. */
let last: { ix: Index; q: string; body: Words | null; by: Map<string, Site[]> } | null = null;
function searched(ix: Index, q: string, colls: Coll[], body: Words | null): Site[] {
  if (last?.ix !== ix || last.q !== q || last.body !== body) last = { ix, q, body, by: new Map() };
  const k = colls.join();
  let hit = last.by.get(k);
  if (!hit) {
    const pool = ix.sites.filter((s) => colls.includes(s.coll)),
      // A country's own name means that country, not every page that mentions it.
      land = nation(ix, q)?.i;
    hit = land !== undefined ? pool.filter((s) => s.countries.includes(land)) : textMatch(pool, q, body);
    last.by.set(k, hit);
  }
  return hit;
}
export function inBox([w, s, e, n]: Box, lon: number, lat: number) {
  return lat >= s && lat <= n && (w <= e ? lon >= w && lon <= e : lon >= w || lon <= e);
}
export function run(
  ix: Index,
  f: Filters,
  skip?: 'years' | 'cats' | 'region' | 'danger',
  body: Words | null = null,
): Site[] {
  const c = f.country ? ix.countries.find((x) => x.iso === f.country)?.i : undefined;
  const r =
    f.region && skip !== 'region'
      ? ix.regions.find((x) => x.country === c && x.slug === f.region)?.i
      : undefined;
  return searched(ix, f.q, f.colls, body).filter(
    (s) =>
      (c === undefined || s.countries.includes(c)) &&
      (r === undefined || s.regions.includes(r)) &&
      (skip === 'cats' || s.coll !== 'w' || !f.cats.length || f.cats.includes(s.cat)) &&
      (skip === 'danger' || s.coll !== 'w' || !f.danger || s.danger > 0) &&
      (skip === 'years' || ((!f.from || s.year >= f.from) && (!f.to || s.year <= f.to))) &&
      (!f.pick?.length || f.pick.includes(s.id)) &&
      (!f.box || (s.lon !== null && inBox(f.box, s.lon, s.lat!))),
  );
}
