import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
// @ts-expect-error plain JavaScript
import { get } from '../../pipeline/net.mjs';
// @ts-expect-error plain JavaScript
import { gather } from '../../pipeline/more.mjs';
// @ts-expect-error plain JavaScript
import { drift, flag, missing } from '../../pipeline/guard.mjs';
// @ts-expect-error plain JavaScript
import { secure } from '../../pipeline/photos.mjs';
// How the data step behaves when the services it depends on do not.
let server: Server, base: string;
const asked: Record<string, number> = {};
beforeAll(async () => {
  server = createServer((q, r) => {
    const n = (asked[q.url!] = (asked[q.url!] ?? 0) + 1);
    if (q.url === '/busy') r.writeHead(n < 3 ? 503 : 200).end('ok');
    else if (q.url === '/gone') r.writeHead(404).end();
    else if (q.url === '/stall') {
      r.writeHead(200);
      r.write('half');
      if (n > 1) r.end(' and the rest');
    } else if (q.url === '/slow') {
      r.writeHead(200);
      let k = 0;
      const t = setInterval(() => (k++ < 6 ? r.write('x') : (clearInterval(t), r.end())), 60);
    }
  });
  await new Promise<void>((k) => server.listen(0, k));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.closeAllConnections());
const quick = { pause: 5, stall: 150 };
it('tries again when a server is busy', async () => expect(await get(base + '/busy', quick)).toBe('ok'));
it('does not repeat a clear refusal', async () => {
  await expect(get(base + '/gone', quick)).rejects.toThrow('404');
  expect(asked['/gone']).toBe(1);
});
it('never returns half a file', async () =>
  expect(await get(base + '/stall', quick)).toBe('half and the rest'));
it('lets a slow but steady download finish', async () =>
  expect(await get(base + '/slow', { ...quick, tries: 1 })).toBe('xxxxxx'));
it('a withdrawn reserve goes, and its other half stops linking to it', () => {
  const half = (mab_id: string, withdrawal: number) => ({
    mab_id,
    withdrawal,
    tbr: 'true',
    title_en: 'Shared',
    iso2: 'IT',
    date: '1990',
    coordinates: { lat: 46, lon: 13 },
  });
  const run = (w: number) =>
    gather({ g: [], t: [], b: [half('A', 0), half('B', w)] }, {}, () => null, new Set()).b;
  expect(run(0).map((x: any) => x.with.length)).toEqual([1, 1]);
  expect(run(2024).map((x: any) => x.with)).toEqual([[]]);
});
it('keeps only secure licence links', () => {
  expect(secure('http://creativecommons.org/x')).toBe('https://creativecommons.org/x');
  expect(secure('javascript:alert(1)')).toBeNull();
});

const list = (over: (i: number) => object = () => ({})) =>
  Array.from({ length: 200 }, (_, i) => ({
    id: i + 1,
    ha: 10,
    text: 'words',
    point: [i / 10, 20],
    parts: [1, 2],
    isos: ['FR'],
    regions: [1],
    criteria: ['i'],
    danger: i < 20 ? 1990 : 0,
    ...over(i),
  }));
it('accepts only true and false for yes and no', () => {
  expect([flag('true', 'x'), flag('False', 'x'), flag(true, 'x')]).toEqual([true, false, true]);
  for (const v of [null, undefined, '', 'yes', 1]) expect(() => flag(v, 'danger')).toThrow('danger');
});
it('lets an ordinary refresh through', () => {
  expect(drift(list(), list())).toEqual([]);
  expect(
    drift(
      list((i) => (i < 3 ? { danger: 0, ha: null } : {})),
      list(),
    ),
  ).toEqual([]);
  expect(drift(list(), undefined)).toEqual([]);
});
it.each([
  ['in danger', () => ({ danger: 0 })],
  ['in danger', () => ({ danger: 1 })],
  ['with an area', () => ({ ha: null })],
  ['with a description', () => ({ text: '' })],
  ['with a point', () => ({ point: null })],
  ['locations', () => ({ parts: [1] })],
  ['countries', () => ({ isos: [] })],
  ['provinces', () => ({ regions: [] })],
  ['reasons', () => ({ criteria: [] })],
  ['moved', (i: number) => ({ point: [20, i / 10] })],
])('stops when a whole field goes wrong: %s', (what, over) =>
  expect(drift(list(over), list()).join()).toContain(what),
);
it('names what has disappeared, except what was withdrawn', () => {
  const now = list().slice(2);
  expect(missing(now, list()).map((s: { id: number }) => s.id)).toEqual([1, 2]);
  expect(missing(now, list(), new Set([1])).map((s: { id: number }) => s.id)).toEqual([2]);
});
