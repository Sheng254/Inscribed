import { km } from './data';
export interface Hazard {
  kind: string;
  name: string;
  level: string;
  date: string;
  km: number;
  url: string;
}
const KIND: Record<string, [string, number]> = {
  EQ: ['Earthquake', 200],
  TC: ['Tropical cyclone', 400],
  VO: ['Volcanic activity', 100],
};
let feed: Promise<any[]> | null = null;
/** Point-like events only. Droughts and floods are published as one point for a whole region, so distance would mislead. */
export async function hazardsNear(lon: number, lat: number, now = Date.now()): Promise<Hazard[]> {
  feed ??= fetch(
    'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;VO&alertlevel=Orange;Red',
    { signal: AbortSignal.timeout(9000) },
  ).then(async (r) => {
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()).features ?? [];
  });
  try {
    return near(await feed, lon, lat, now);
  } catch (e) {
    feed = null;
    throw e;
  }
}
export function near(features: any[], lon: number, lat: number, now: number): Hazard[] {
  return features
    .flatMap((f) => {
      const p = f.properties,
        k = KIND[p?.eventtype],
        c = f.geometry?.coordinates;
      if (!k || typeof c?.[0] !== 'number') return [];
      const age = (now - Date.parse(p.todate + (/[zZ]$/.test(p.todate) ? '' : 'Z'))) / 864e5,
        d = km(lon, lat, c[0], c[1]);
      if (!(age < 14) || d > k[1] || !/^https:\/\/www\.gdacs\.org\//.test(p.url?.report ?? '')) return [];
      return [
        {
          kind: k[0],
          name: String(p.name ?? ''),
          level: String(p.alertlevel).toLowerCase(),
          date: p.todate.slice(0, 10),
          km: Math.round(d),
          url: p.url.report,
        },
      ];
    })
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);
}
