import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, type Index } from '../../src/lib/data';
import { EMPTY, run } from '../../src/lib/query';
import { MAIN } from '../../src/lib/views';
// Checks the data itself, so it runs on every refresh. It allows for lists that grow and for the odd gap in
// UNESCO's records, and fails on anything that would mislead a visitor.
const raw = JSON.parse(readFileSync('public/data/index.json', 'utf8')),
  full = JSON.parse(readFileSync('data/sites.json', 'utf8')).sites as any[];
const countries = raw.countries.map(([iso, name]: any, i: number) => ({ i, iso, name, n: 0 })),
  regions = raw.regions.map(([country, slug, name]: any, i: number) => ({ i, country, slug, name }));
const base = {
  source: raw.source,
  countries,
  regions,
  sites: [],
  byId: new Map(),
  totals: raw.totals,
  has: [],
} as unknown as Index;
const ix = join(base, 'w', raw.sites),
  sites = ix.sites as any[],
  file = (c: string) => JSON.parse(readFileSync(`public/data/more-${c}.json`, 'utf8')).rows;
const every = join(join(join(ix, 'g', file('g')), 'b', file('b')), 't', file('t')),
  more = JSON.parse(readFileSync('data/more.json', 'utf8'));
const regionsOf = (n: string) =>
  full.find((s) => s.name.includes(n)).regions.map((r: any) => `${r.iso}:${r.name}`);

describe('data', () => {
  it('covers the whole list once', () => {
    // A loose floor: pipeline/build.mjs compares every place with the last run.
    expect(sites.length).toBeGreaterThan(1200);
    expect(ix.byId.size).toBe(sites.length);
  });
  it.each([
    ['Taj Mahal', 'IN:Uttar Pradesh'],
    ['San Juan', 'US:Puerto Rico'],
    ['Crespi d', 'IT:Lombardy'],
    ['Mont-Saint-Michel', 'FR:Normandy'],
    ['Alhambra', 'ES:Andalusia'],
    ['Machu Picchu', 'PE:Cusco'],
    ['Great Barrier Reef', 'AU:Queensland'],
    ['Tauric Chersonese', 'UA:Sevastopol'],
    ['Chichen-Itza', 'MX:Yucatán'],
    ['Stonehenge', 'GB:South West, England'],
    ['Yosemite', 'US:California'],
  ])('%s is in %s', (n, r) => expect(regionsOf(n)).toContain(r));
  it('puts multi-part sites on a real location, not an average', () => {
    for (const s of full)
      if (s.point) expect(s.parts.some((p: any) => p.lon === s.point[0] && p.lat === s.point[1])).toBe(true);
  });
  it('has a detail file and credited photo for each site', () => {
    for (const s of full) {
      const d = JSON.parse(readFileSync(`public/data/s/${s.id}.json`, 'utf8'));
      if (d.photo) {
        expect(d.photo.licence).toBeTruthy();
        expect(d.photo.author).toBeTruthy();
      }
    }
  });
});
it('has a description for nearly every site', () =>
  expect(full.filter((s) => !s.text).length).toBeLessThan(40));
it('lists the principal part first', () => {
  expect(full.find((s) => s.id === 540).parts[0].name).toMatch(/Historic Centre/);
});
describe('province names', () => {
  it('never repeat the country name', () => {
    const c = new Map(raw.countries);
    const bad = new Set(
      full.flatMap((s) =>
        s.regions.filter((r: any) => r.name === c.get(r.iso)).map((r: any) => `${r.iso}:${r.name}`),
      ),
    );
    expect([...bad]).toEqual(['LU:Luxembourg']);
  });
  it('are readable', () => {
    expect(regions.filter((r: any) => /paḷāta|Departament|\(Region/.test(r.name))).toEqual([]);
  });
});

import { bands, finding, standout, type LandSet } from '../../src/lib/land';
const lj = JSON.parse(readFileSync('public/data/land-w.json', 'utf8')),
  R = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
const land = {
  by: new Map(
    lj.sites.map(([id, ground, relief, mask, cell, like]: any[]) => [
      id,
      { ground, relief, cell, like, crit: R.filter((_, i) => mask & (1 << i)) },
    ]),
  ),
} as unknown as LandSet;
describe('the land and the reasons', () => {
  it('covers every site that has coordinates', () => {
    const none = sites.filter((s: any) => s.lon !== null && !((land.by.get(s.id)?.cell ?? -1) >= 0));
    expect(none.length).toBeLessThanOrEqual(5);
  });
  it('gives every site at least one reason', () => {
    expect(full.filter((s) => !s.criteria.length).length).toBeLessThanOrEqual(5);
    expect(full.find((s) => s.id === 775).criteria).toEqual(['vi']);
  });
  it('puts each site in one group, except by reason', () => {
    for (const l of ['height', 'rugged', 'latitude', 'decade'] as const) {
      const ids = bands(l, sites, land).flatMap((b) => b.ids);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBeGreaterThanOrEqual(sites.length - 10);
    }
    expect(bands('reason', sites, land).flatMap((b) => b.ids).length).toBe(
      full.reduce((n, s) => n + s.criteria.length, 0),
    );
  });
  it('measures known places sensibly', () => {
    const g = (id: number) => land.by.get(id)!;
    expect(g(91).ground).toBeLessThan(120);
    expect(g(273).ground).toBeGreaterThan(3200);
    expect(g(394).ground).toBeLessThan(15);
    expect(g(403).relief).toBeGreaterThan(1000);
    expect(finding('height', sites, land)).toMatch(/^Half of these sites stand below/);
  });
});

describe('the other lists', () => {
  it('loads each list whole, with its own numbers', () => {
    expect(every.sites.length).toBe(raw.totals.reduce((a: number, b: number) => a + b));
    expect(every.byId.size).toBe(every.sites.length);
    for (const c of ['g', 'b', 't'] as const)
      expect(run(every, { ...EMPTY, colls: [c] }).length).toBe(more[c].length);
  });
  it('counts per country match the lists', () => {
    const jp = raw.countries.find((c: any) => c[0] === 'JP')[2];
    (['w', 'g', 'b', 't'] as const).forEach((c, i) =>
      expect(run(every, { ...EMPTY, colls: [c], country: 'JP' }).length).toBe(jp[i]),
    );
  });
  it('never invents a spot for a tradition, and always has one for a place', () => {
    expect(more.t.every((t: any) => !t.point && t.isos.length)).toBe(true);
    expect([...more.g, ...more.b].filter((p: any) => !p.point).length).toBeLessThanOrEqual(10);
  });
  it('has clean text', () => {
    const all = [...more.g, ...more.b, ...more.t];
    expect(all.filter((s) => s.text.length < 40).length).toBeLessThanOrEqual(10);
    for (const s of all) {
      expect(s.name + s.text + (s.sections ?? []).join(), s.name).not.toMatch(/&\w+;|<\w+/);
    }
  });
  it('measured the land at every geopark and reserve', () => {
    for (const c of ['g', 'b']) {
      const j = JSON.parse(readFileSync(`public/data/land-${c}.json`, 'utf8'));
      expect(j.sites.length).toBe(more[c].length);
      expect(j.sites.filter((r: number[]) => r[4] < 0).length).toBeLessThanOrEqual(10);
    }
  });
  it('puts country markers inside sensible bounds', () => {
    for (const [iso, , , at] of raw.countries) expect(at, iso).toHaveLength(2);
    const us = raw.countries.find((c: any) => c[0] === 'US')[3];
    expect(us[0]).toBeGreaterThan(-125);
    expect(us[0]).toBeLessThan(-70);
  });
});
describe('measurements', () => {
  it('has no false spikes where they were found', () => {
    const g = JSON.parse(readFileSync('public/data/land-g.json', 'utf8')).sites;
    expect(g.find((r: number[]) => r[0] === 20092)[2]).toBeLessThan(900);
    expect(land.by.get(451)!.relief).toBeLessThan(400);
    expect(land.by.get(672)!.relief).toBeLessThan(400);
    const book = JSON.parse(readFileSync('data/repairs.json', 'utf8'));
    expect(book.replaced.every((r: any) => r.left < 250)).toBe(true);
  });
  it('keeps real mountains', () => {
    for (const id of [120, 403, 1037]) expect(land.by.get(id)!.relief).toBeGreaterThan(1000);
  });
});
describe('what stands out, and similar land', () => {
  const w = ix.sites.filter((s) => s.coll === 'w');
  it('similar places are listed, elsewhere, and never the place itself', () => {
    let some = 0;
    for (const s of w) {
      const like = land.by.get(s.id)!.like;
      if (like.length) some++;
      expect(new Set(like).size).toBe(like.length);
      for (const id of like) {
        const o = ix.byId.get(id)!;
        expect(
          o.countries.some((c) => s.countries.includes(c)),
          `${s.name} and ${o.name}`,
        ).toBe(false);
      }
    }
    expect(some).toBeGreaterThan(w.length * 0.9);
  });
  it('a great volcano is matched with another', () => {
    // Kilimanjaro with Fuji, Teide, Sumatra or Kamchatka
    expect(land.by.get(403)!.like.some((id) => [1418, 1258, 1167, 765].includes(id))).toBe(true);
  });
  it('a claim to be first is true of every other site in the country', () => {
    let claims = 0;
    for (const s of w) {
      const t = standout(s, ix.sites, land, 'X').join();
      if (!/the highest/.test(t)) continue;
      claims++;
      for (const o of w)
        if (o !== s && o.countries.length === 1 && o.countries[0] === s.countries[0])
          expect(land.by.get(o.id)!.ground).toBeLessThan(land.by.get(s.id)!.ground);
    }
    expect(claims).toBeGreaterThan(20);
  });
});
describe('chosen views and photos', () => {
  it('point at places that are still listed', () => {
    for (const id of Object.keys(MAIN).map(Number)) expect(ix.byId.has(id), String(id)).toBe(true);
  });
  it('licence links are secure', () => {
    for (const s of full) if (s.photo?.licenceUrl) expect(s.photo.licenceUrl).toMatch(/^https:/);
  });
});
