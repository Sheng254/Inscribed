import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { PROVIDERS } from './style';
/** Facts about the ground at a point, from fixed tiles and a fixed distance, so every screen reports the same figures. */
export interface Ground {
  relief: number | null;
  ground: number | null;
  reach: number;
  /** null when some of the tiles didn't load, since a partial count would be wrong. */
  buildings: number | null;
  water: boolean;
}
const DZ = 12,
  VZ = 14;
const at = (lon: number, lat: number, z: number): [number, number] => {
  const n = 2 ** z,
    r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n];
};
const url = (t: string, z: number, x: number, y: number) =>
  t
    .replace('{z}', `${z}`)
    .replace('{x}', `${((x % 2 ** z) + 2 ** z) % 2 ** z}`)
    .replace('{y}', `${y}`);
const get = (u: string) => fetch(u, { signal: AbortSignal.timeout(9000) });

/** Reads the height of any point, fetching each elevation tile once. */
function reader() {
  const tiles = new Map<string, Promise<{ w: number; d: Uint8ClampedArray } | null>>();
  const tile = (x: number, y: number) => {
    const k = `${x},${y}`;
    let p = tiles.get(k);
    if (!p)
      tiles.set(
        k,
        (p = get(url(PROVIDERS.dem, DZ, x, y)).then(async (r) => {
          if (r.status === 404) return null;
          if (!r.ok) throw new Error('elevation'); // no tile means open sea
          const b = await createImageBitmap(await r.blob(), {
              colorSpaceConversion: 'none',
              premultiplyAlpha: 'none',
            }),
            c = document.createElement('canvas');
          c.width = b.width;
          c.height = b.height;
          const g = c.getContext('2d', { willReadFrequently: true })!;
          g.drawImage(b, 0, 0);
          return { w: b.width, d: g.getImageData(0, 0, b.width, b.height).data };
        })),
      );
    return p;
  };
  const h = async (x: number, y: number) => {
    const t = await tile(Math.floor(x), Math.floor(y));
    if (!t) return 0;
    const i = (Math.floor((y % 1) * t.w) * t.w + Math.floor((((x % 1) + 1) % 1) * t.w)) * 4;
    return t.d[i] * 256 + t.d[i + 1] + t.d[i + 2] / 256 - 32768;
  };
  return (lon: number, lat: number) => h(...at(lon, lat, DZ));
}
/** Heights along a straight line from west to east through a point, for comparing places at one scale. */
export async function slice(lon: number, lat: number, reach = 5000, steps = 160): Promise<number[]> {
  const read = reader(),
    kx = reach / (111320 * Math.cos((lat * Math.PI) / 180));
  return Promise.all(
    Array.from({ length: steps + 1 }, (_, i) => read(lon + kx * ((2 * i) / steps - 1), lat)),
  );
}
async function heights(lon: number, lat: number, reach: number) {
  const read = reader();
  const kx = reach / (111320 * Math.cos((lat * Math.PI) / 180)),
    ky = reach / 110570,
    jobs: Promise<number>[] = [];
  for (let i = -20; i <= 20; i++)
    for (let j = -20; j <= 20; j++)
      if (i * i + j * j <= 400) jobs.push(read(lon + (kx * i) / 20, lat + (ky * j) / 20));
  const all = await Promise.all(jobs);
  return {
    relief: Math.round(Math.max(...all) - Math.min(...all)),
    ground: Math.round(await read(lon, lat)),
  };
}
async function mapped(template: string, lon: number, lat: number) {
  const [cx, cy] = at(lon, lat, VZ),
    r = 500 / ((40075016.7 * Math.cos((lat * Math.PI) / 180)) / 2 ** VZ);
  let buildings = 0,
    water = false;
  const jobs: Promise<void>[] = [];
  for (let x = Math.floor(cx - r); x <= Math.floor(cx + r); x++)
    for (let y = Math.floor(cy - r); y <= Math.floor(cy + r); y++)
      jobs.push(
        (async () => {
          const res = await get(url(template, VZ, x, y));
          if (res.status === 404) return; // nothing mapped there
          if (!res.ok) throw new Error('map tile');
          const t = new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer())));
          const b = t.layers.building;
          for (let i = 0; b && i < b.length; i++)
            for (const ring of b.feature(i).loadGeometry()) {
              let area = 0,
                sx = 0,
                sy = 0;
              for (let k = 0; k < ring.length - 1; k++) {
                area += ring[k].x * ring[k + 1].y - ring[k + 1].x * ring[k].y;
                sx += ring[k].x;
                sy += ring[k].y;
              }
              if (area <= 0) continue;
              const n = ring.length - 1,
                u = sx / n / b.feature(i).extent,
                v = sy / n / b.feature(i).extent; // outer rings; each counted only in the tile that holds its middle
              if (u >= 0 && u < 1 && v >= 0 && v < 1 && Math.hypot(x + u - cx, y + v - cy) <= r) buildings++;
            }
          const w = t.layers.water;
          if (w && x === Math.floor(cx) && y === Math.floor(cy))
            for (let i = 0; i < w.length; i++) {
              const f = w.feature(i),
                px = (cx - x) * f.extent,
                py = (cy - y) * f.extent;
              let inside = false;
              for (const g of f.loadGeometry())
                for (let a = 0, z = g.length - 1; a < g.length; z = a++)
                  if (
                    g[a].y > py !== g[z].y > py &&
                    px < ((g[z].x - g[a].x) * (py - g[a].y)) / (g[z].y - g[a].y) + g[a].x
                  )
                    inside = !inside;
              if (inside) water = true;
            }
        })(),
      );
  await Promise.all(jobs);
  return { buildings, water };
}
export async function survey(
  template: string | undefined,
  lon: number,
  lat: number,
  wide: boolean,
): Promise<Ground> {
  const reach = wide ? 5000 : 500;
  const [h, m] = await Promise.all([
    heights(lon, lat, reach).catch(() => ({ relief: null, ground: null })),
    template
      ? mapped(template, lon, lat).catch(() => ({ buildings: null, water: false }))
      : { buildings: null, water: false },
  ]);
  return { ...h, ...m, reach };
}
