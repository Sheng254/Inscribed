// Which sites have open sea within 5 km, so land below sea level isn't painted as water.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { prepare, contains } from './geo.mjs';
const root = new URL('..', import.meta.url).pathname.replace(/%20/g, ' '),
  RAW = process.env.RAW_DIR ?? join(root, '.cache');
const feats = JSON.parse(await readFile(join(RAW, 'adm1.json'), 'utf8'))
    .features.filter((f) => f.geometry)
    .map(prepare),
  more = JSON.parse(await readFile(join(root, 'data/more.json'), 'utf8')),
  sites = [...JSON.parse(await readFile(join(root, 'data/sites.json'), 'utf8')).sites, ...more.g, ...more.b];
const land = (lon, lat) =>
  feats.some(
    (f) =>
      lon >= f.bbox[0] && lon <= f.bbox[2] && lat >= f.bbox[1] && lat <= f.bbox[3] && contains(f, lon, lat),
  );
const sea = sites
  .filter(
    (s) =>
      s.point &&
      [-1, -0.5, 0, 0.5, 1].some((i) =>
        [-1, -0.5, 0, 0.5, 1].some(
          (j) =>
            !land(
              s.point[0] + (i * 5) / (111.32 * Math.cos((s.point[1] * Math.PI) / 180)),
              s.point[1] + (j * 5) / 110.57,
            ),
        ),
      ),
  )
  .map((s) => s.id);
await writeFile(join(root, 'data/coast.json'), JSON.stringify(sea));
console.log('near the sea', sea.length);
