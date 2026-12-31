// UNESCO's other lists: Global Geoparks (g), Biosphere Reserves (b) and Living traditions (t).
const HUB = 'https://data.unesco.org/api/explore/v2.1/catalog/datasets';
export const SOURCES = {
  g: ['geoparks.json', `${HUB}/eg0001/exports/json`],
  b: ['mab.json', `${HUB}/mab001/exports/json`],
  t: ['ich.json', `${HUB}/ich001/exports/json`],
};
const ENT = {
  quot: '"',
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  ccedil: 'ç',
};
export const plain = (s) => {
  let x = String(s ?? '');
  for (let i = 0; i < 2; i++)
    x = x.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) =>
      e[0] === '#'
        ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1))
        : (ENT[e] ?? m),
    );
  return x
    .replace(/<\/?(p|br|div|li|ul|ol)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};
const json = (v, d) => {
  try {
    return typeof v === 'string' ? JSON.parse(v) : (v ?? d);
  } catch {
    return d;
  }
};
const codes = (v) => (Array.isArray(v) ? v : [v]).flatMap((x) => String(x ?? '').match(/[A-Z]{2}/g) ?? []);
const num = (v) => (+v > 0 ? +v : null),
  web = (v) => (/^https?:\/\//.test(v ?? '') ? v : null);

/** Numbers for links. Once given they are never reused, so shared links keep working. */
export function number(ids, coll, keys) {
  const base = { g: 20000, b: 30000 }[coll],
    m = (ids[coll] ??= {});
  let top = Math.max(base, ...Object.values(m));
  for (const k of [...keys].sort()) m[k] ??= ++top;
  return m;
}

export function gather(raw, ids, locate, known) {
  const spot = (r) => {
    const c = json(r.coordinates, null);
    return c && Number.isFinite(c.lat) && Number.isFinite(c.lon) && (c.lat || c.lon)
      ? [+c.lon.toFixed(5), +c.lat.toFixed(5)]
      : null;
  };
  const place = (o, point, isos) => {
    const at = point && isos.length ? locate(point[0], point[1], isos) : null;
    return { ...o, isos, point, at, regions: at?.name ? [{ iso: at.iso, name: at.name }] : [] };
  };
  const gi = number(
      ids,
      'g',
      raw.g.map((r) => r.ugg_id),
    ),
    bi = number(
      ids,
      'b',
      raw.b.map((r) => r.mab_id),
    );
  const g = raw.g.map((r) =>
    place(
      {
        id: gi[r.ugg_id],
        cat: 'g',
        name: plain(r.title_en).replace(/\s*UNESCO Global Geopark\s*$/i, ''),
        year: +String(r.date).slice(0, 4),
        ha: num(r.area_total),
        text: plain(r.introduction_en),
        sections: [
          ['The geology', plain(r.description)],
          ['The people', plain(r.sustaining_local_communities_description)],
        ].filter((x) => x[1]),
        people: num(r.population),
        url: web(r.url),
        web: web(r.website),
      },
      spot(r),
      codes(r.countries),
    ),
  );
  const same = new Map();
  // Shared reserves link to their other half, unless that half has been withdrawn.
  for (const r of raw.b)
    if (r.tbr === 'true' && !(+r.withdrawal > 0)) same.set(r.title_en, [...(same.get(r.title_en) ?? []), r]);
  const b = raw.b
    .filter((r) => !(+r.withdrawal > 0))
    .map((r) => {
      const z = ['core', 'buffer', 'transition'].map(
        (k) => (+r[`area_${k}_terrestrial`] || 0) + (+r[`area_${k}_marine`] || 0),
      );
      return place(
        {
          id: bi[r.mab_id],
          cat: 'b',
          name: plain(r.title_en),
          year: +String(r.date).slice(0, 4),
          ha: num(r.area_total),
          text: plain(r.introduction_en),
          sections: [
            ['Wildlife and landscape', plain(r.ecological_characteristics_en)],
            ['The people', plain(r.socio_economic_characteristics_en)],
          ].filter((x) => x[1]),
          people: num(r.population_total),
          zones: z[0] && z[1] + z[2] ? z : null,
          with: (same.get(r.title_en) ?? [])
            .filter((x) => x !== r)
            .map((x) => [bi[x.mab_id], codes(x.iso2)[0]]),
          url: web(r.url),
          web: web(r.website),
        },
        spot(r),
        codes(r.iso2),
      );
    });
  const t = raw.t.map((r) => ({
    id: 40000 + +r.ich_public_ref,
    cat: 't',
    name: plain(r.title_en),
    year: +String(r.inscription_year).slice(0, 4),
    text: plain(r.description_en),
    isos: codes(r.countries),
    point: null,
    regions: [],
    kind: r.type_acronym,
    topics: [
      ...new Set(
        [...(json(r.concepts_primary_names, []) ?? []), ...(json(r.concepts_secondary_names, []) ?? [])].map(
          (x) => plain(x).replace(/"/g, ''),
        ),
      ),
    ].slice(0, 8),
    linked: (json(r.whc_sites, []) ?? [])
      .map((x) => +(x.url?.match(/list\/(\d+)/)?.[1] ?? 0))
      .filter((i) => known.has(i)),
    video:
      (json(r.videos, []) ?? []).sort((a, b) => (b.language === 'en') - (a.language === 'en'))[0]
        ?.youtube_videoID ?? null,
    url: web(r.http_url_en),
  }));
  return { g, b, t };
}
/** A point in the middle of where a country's provinces are, for lists that name only a country. */
export function middle(feats, iso) {
  const p = feats
    .filter((f) => f.p.iso_a2 === iso)
    .map((f) => ({
      lon: +f.p.longitude,
      lat: +f.p.latitude,
      w: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]) * Math.cos((+f.p.latitude * Math.PI) / 180),
    }))
    .filter((q) => Number.isFinite(q.lon) && Number.isFinite(q.lat));
  if (!p.length) return null;
  const cost = (a) =>
    p.reduce(
      (s, q) => s + Math.min(q.w, 60) * Math.hypot(((q.lon - a.lon + 540) % 360) - 180, q.lat - a.lat),
      0,
    );
  const m = p.reduce((a, q) => (cost(q) < cost(a) ? q : a));
  return [+m.lon.toFixed(2), +m.lat.toFixed(2)];
}
