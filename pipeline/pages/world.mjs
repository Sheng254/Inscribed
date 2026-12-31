// Every place in one shape, whichever list it is on, with what is known about its land and its neighbours.
export const KIND = {
  w: { one: 'World Heritage Site', many: 'World Heritage Sites' },
  g: { one: 'UNESCO Global Geopark', many: 'Global Geoparks' },
  b: { one: 'Biosphere Reserve', many: 'Biosphere Reserves' },
  t: { one: 'Living tradition', many: 'Living traditions' },
};
export const CATEGORY = { c: 'Cultural', n: 'Natural', m: 'Mixed' };

const radians = Math.PI / 180;
export function distance([lon1, lat1], [lon2, lat2]) {
  const h =
    Math.sin(((lat2 - lat1) * radians) / 2) ** 2 +
    Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(((lon2 - lon1) * radians) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
/** @param land rows of public/data/land-*.json: [id, ground, relief, reasons, cell, similar places] */
export function world({ sites, more, countries, land }) {
  const measured = new Map(
    land
      .filter((r) => r[4] >= 0)
      .map(([id, ground, relief, , , like]) => [id, { ground, relief, like: like ?? [] }]),
  );
  const names = new Map(countries);
  const all = [
    ...sites.map((s) => ({ ...s, list: 'w' })),
    ...['g', 'b', 't'].flatMap((list) => more[list].map((s) => ({ ...s, list }))),
  ].map((s) => ({ ...s, path: `sites/${s.id}/`, land: measured.get(s.id) ?? null }));
  const byId = new Map(all.map((s) => [s.id, s])),
    placed = all.filter((s) => s.list === 'w' && s.point);
  return {
    all,
    byId,
    names,
    of: (list) => all.filter((s) => s.list === list),
    /** "Cusco, Peru", or every country for a shared place. */
    where(s) {
      const c = s.isos.map((i) => names.get(i)),
        r = s.regions;
      return c.length === 1 && r.length === 1 && r[0].name !== c[0]
        ? `${r[0].name}, ${c[0]}`
        : c.join(', ') || 'Listed without a state';
    },
    /** The closest World Heritage Sites, with the distance in kilometres. */
    nearest(s, count = 5) {
      if (!s.point) return [];
      return placed
        .filter((o) => o.id !== s.id)
        .map((o) => ({ site: o, km: distance(s.point, o.point) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, count);
    },
  };
}
