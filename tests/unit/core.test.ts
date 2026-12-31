import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { joinAll, km, wordIndex, type Index } from '../../src/lib/data';
import { EMPTY, inBox, meant, near, needs, parse, run, serialise } from '../../src/lib/query';
import { near as hazards } from '../../src/lib/hazards';
import { nation } from '../../src/lib/query';
import { gpx } from '../../src/lib/gpx';
// The code, tested on a fixed sample. The live lists have their own checks in data.test.ts.
const { index: raw, more, words } = JSON.parse(readFileSync('tests/fixtures/sample.json', 'utf8'));
const base = {
  source: raw.source,
  countries: raw.countries.map(([iso, name, counts, at]: any, i: number) => ({ i, iso, name, counts, at })),
  regions: raw.regions.map(([country, slug, name]: any, i: number) => ({ i, country, slug, name })),
  sites: [],
  byId: new Map(),
  totals: raw.totals,
  has: [],
} as unknown as Index;
const ix = joinAll(base, [['w', raw.sites]]),
  every = joinAll(ix, [
    ['g', more.g],
    ['b', more.b],
    ['t', more.t],
  ]),
  body = wordIndex(words);
const names = (f: object, b = body) => run(ix, { ...EMPTY, ...f }, undefined, b).map((s) => s.name);

describe('search', () => {
  it('finds by accent-free name, country and typo', () => {
    expect(names({ q: 'chichen itza' })).toHaveLength(1);
    expect(names({ q: 'macchu pichu' }).length + names({ q: 'machu pichu' }).length).toBeGreaterThan(0);
    expect(names({ q: 'yosemitte' })).toContain('Yosemite National Park');
  });
  it.each([
    ['Angkor Wat', 668],
    ['Everest', 120],
    ['Pyramids of Giza', 86],
    ['the taj mahal', 252],
  ])('knows the famous name %s', (q, id) =>
    expect(run(ix, { ...EMPTY, q }, undefined, body).map((s) => s.id)).toContain(id),
  );
  it('suggests something for a word it cannot find', () => {
    expect(
      names({ q: 'stonehnege' }).join() +
        meant(ix.sites, 'stonhege')
          .map((s) => s.name)
          .join(),
    ).toMatch(/Stonehenge/);
    expect(meant(ix.sites, 'qqqqqqqq')).toEqual([]);
  });
  it('finds places by what their descriptions say', () => {
    expect(run(ix, { ...EMPTY, q: 'volcanic' }, undefined, body).length).toBeGreaterThan(2);
  });
  it('a country name means that country', () => {
    const pe = ix.countries.find((c) => c.iso === 'PE')!.i;
    expect(names({ q: 'peru' })).toEqual(ix.sites.filter((s) => s.countries.includes(pe)).map((s) => s.name));
  });
  it('does not turn food into wood', () =>
    expect(names({ q: 'food' }).some((n) => /wood/i.test(n))).toBe(false));
  it('combines filters', () => {
    const r = run(ix, { ...EMPTY, country: 'IT', region: 'lombardy', to: 1985 });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((s) => s.year <= 1985)).toBe(true);
  });
  it('knows one typo from two', () => {
    expect(near('petra', 'petar')).toBe(true);
    expect(near('petra', 'patro')).toBe(false);
  });
});
describe('links', () => {
  it('round-trips every filter', () => {
    const route = {
      filters: {
        colls: ['w' as const, 't' as const],
        q: 'old town',
        country: 'IT',
        region: 'lombardy',
        cats: ['c' as const, 'm' as const],
        danger: true,
        from: 1990,
        to: 2010,
        box: [1, 2, 3, 4] as any,
      },
      site: 1133,
      view: '3d' as const,
      part: 7,
      look: 'imagery' as const,
    };
    expect(parse(serialise(route), ix)).toEqual({ route, ignored: [] });
  });
  it('keeps a small map area exact', () => {
    const box = [12.49211, 41.88954, 12.49433, 41.89121] as [number, number, number, number];
    const link = serialise({ filters: { ...EMPTY, box }, site: null, view: '', part: null, look: '' });
    expect(parse(link, ix).route.filters.box).toEqual(box);
  });
  it('survives nonsense and says what it dropped', () => {
    const r = parse('?country=ZZ&region=x&site=999999&from=abc&to=1200&box=1,2&type=q&view=3d', ix);
    expect(r.route).toEqual({ filters: EMPTY, site: null, view: '', part: null, look: '' });
    expect(r.ignored).toContain('country');
    expect(r.ignored).toContain('site');
  });
});
describe('chosen lists and main views', () => {
  it('keeps a chosen list in the link and drops places that are gone', () => {
    const { route } = parse('?pick=274,252,19999', ix);
    expect(route.filters.pick).toEqual([274, 252]);
    expect(serialise(route)).toBe('?pick=274,252');
    expect(run(ix, route.filters)).toHaveLength(2);
    expect(needs('?pick=274,40001')).toEqual(['w', 't']);
  });
  it('old story links still open the place', () => {
    const { route } = parse('?site=274&view=3d&story=2', ix);
    expect(serialise(route)).toBe('?site=274&view=3d');
  });
  it('compares two different places that have a location', () => {
    const r = parse('?site=274&with=403', every).route;
    expect(r.versus).toBe(403);
    expect(serialise(r)).toBe('?site=274&with=403');
    expect(needs('?site=274&with=30001')).toEqual(['w', 'b']);
    for (const bad of ['site=274&with=274', 'site=274&with=19999', 'with=274'])
      expect(parse('?' + bad, every).route.versus, bad).toBeUndefined();
  });
  it('writes a file of places that map apps can read', () => {
    const t = gpx(ix.sites.filter((s) => s.id === 252 || s.id === 86));
    expect(t.match(/<wpt lat="[-\d.]+" lon="[-\d.]+">/g)).toHaveLength(2);
    expect(gpx([{ ...ix.sites[0], lon: 1, lat: 2, name: 'A & <B>' }])).toContain('A &amp; &lt;B&gt;');
  });
  it('knows countries by their everyday names', () => {
    const name = (q: string) => nation(ix, q)?.name;
    expect(name('uk')).toMatch(/^United Kingdom/);
    expect(name('usa')).toMatch(/^United States/);
    expect(name('turkey')).toBe('Türkiye');
    for (const q of ['', 'ukr', 'pyramids']) expect(name(q), q).toBeUndefined();
  });
  it('part 0 is UNESCO’s own point', () => {
    expect(parse('?site=274&view=3d&part=0', ix).route.part).toBe(0);
  });
});
describe('lists together', () => {
  it('adds several in one step', () => {
    expect(every.byId.size).toBe(raw.sites.length + more.g.length + more.b.length + more.t.length);
    expect(every.has).toEqual(['w', 'g', 'b', 't']);
  });
  it('keeps World Heritage alone unless asked', () => {
    expect(run(every, EMPTY).length).toBe(raw.sites.length);
  });
  it('category filters touch only World Heritage', () => {
    const r = run(every, { ...EMPTY, colls: ['w', 'g'], cats: ['n'] });
    expect(r.filter((s) => s.coll === 'g').length).toBe(more.g.length);
    expect(r.filter((s) => s.coll === 'w').every((s) => s.cat === 'n')).toBe(true);
  });
  it('knows which lists a link needs', () => {
    expect(needs('?in=g,t&site=30005')).toEqual(['g', 't', 'b']);
    expect(needs('')).toEqual(['w']);
    expect(needs('?in=zz')).toEqual(['w']);
  });
  it('finds traditions by theme', () => {
    expect(run(every, { ...EMPTY, colls: ['t'], q: 'dance' }).length).toBeGreaterThan(5);
  });
});
describe('geometry', () => {
  it('measures and crosses the date line', () => {
    expect(km(0, 0, 0, 1)).toBeCloseTo(111.2, 0);
    expect(inBox([170, -20, -170, 20], 179, 0)).toBe(true);
    expect(inBox([170, -20, -170, 20], 0, 0)).toBe(false);
  });
  it('shows only recent, close, linked hazards', () => {
    const f = (o: object, c = [10, 10]) => ({
      geometry: { coordinates: c },
      properties: {
        eventtype: 'EQ',
        alertlevel: 'Orange',
        todate: '2026-12-26T08:00:00',
        url: { report: 'https://www.gdacs.org/report.aspx?x=1' },
        ...o,
      },
    });
    const now = Date.parse('2026-12-30T00:00:00Z');
    expect(
      hazards(
        [
          f({}),
          f({ eventtype: 'DR' }),
          f({ todate: '2026-11-01T00:00:00' }),
          f({}, [40, 40]),
          f({ url: { report: 'javascript:alert(1)' } }),
        ],
        10,
        11,
        now,
      ),
    ).toHaveLength(1);
  });
});
