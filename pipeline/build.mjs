import { drift, flag, missing } from './guard.mjs';
import { mkdir, readFile, stat, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { prepare, contains, edgeKm, km } from './geo.mjs';
import { regionOf, OVERRIDES, PART_OVERRIDES } from './regions.mjs';
import { get } from './net.mjs';
import { credit, photos, secure } from './photos.mjs';
import { SOURCES, gather, middle } from './more.mjs';

const root = new URL('..', import.meta.url).pathname.replace(/%20/g, ' ');
const RAW = process.env.RAW_DIR ?? join(root, '.cache');
const API = 'https://data.unesco.org/api/explore/v2.1/catalog/datasets/whc001';
const FIELDS =
  'id_no,uuid,name_en,name_fr,name_es,name_zh,name_ar,name_ru,short_description_en,states_names,iso_codes,region,category,criteria_txt,danger,danger_list,date_inscribed,secondary_dates,date_end,transboundary,area_hectares,components_list,components_count,geo_point_2d';
// A fixed release, so provinces change only when somebody chooses to move to a newer one.
const NE =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces.geojson';
const COAST_KM = 30; // beyond this a point is reported as offshore, not assigned to land

await mkdir(RAW, { recursive: true });
async function cached(name, url, fixed = false) {
  const f = join(RAW, name);
  if (fixed || !process.argv.includes('--refresh'))
    try {
      return JSON.parse(await readFile(f, 'utf8'));
    } catch {}
  const t = await get(url),
    j = JSON.parse(t); // parse first: half a file must not replace a good one
  await writeFile(f, t);
  return j;
}
const [raw, ne, meta] = await Promise.all([
  cached('whc.json', `${API}/exports/json?select=${FIELDS}`),
  cached('adm1.json', NE, true),
  cached('meta.json', API),
]);
const extra = Object.fromEntries(
  await Promise.all(Object.entries(SOURCES).map(async ([k, [file, url]]) => [k, await cached(file, url)])),
);
const pics = await photos(join(RAW, 'photos.json'), process.argv.includes('--refresh')).catch((e) => {
  console.warn('photos unavailable, keeping the previous ones:', e.message);
  return null;
});

// UNESCO's open data leaves out criterion (vi) altogether; Wikidata has it. The other nine still come from UNESCO.
async function sixth() {
  const f = join(RAW, 'criteria.json');
  let j = null;
  if (!process.argv.includes('--refresh'))
    try {
      j = JSON.parse(await readFile(f, 'utf8'));
    } catch {
      /* fetch below */
    }
  if (!j) {
    const q =
        'SELECT ?id ?l WHERE { ?s wdt:P757 ?id; wdt:P2614 ?c. ?c rdfs:label ?l. FILTER(LANG(?l)="en") }',
      r = await get('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), {
        headers: { accept: 'application/json', 'user-agent': 'heritage-build/1.0' },
      });
    const m = {};
    for (const b of JSON.parse(r).results.bindings) {
      const id = parseInt(b.id.value),
        c = b.l.value.replace(/[()]/g, '');
      if (id && /^[ivx]+$/.test(c)) (m[id] ??= new Set()).add(c);
    }
    j = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v]]));
    await writeFile(f, JSON.stringify(j));
  }
  return new Set(
    Object.entries(j)
      .filter(([, v]) => v.includes('vi'))
      .map(([k]) => +k),
  );
}
let six = await sixth().catch((e) => {
  console.warn('criterion vi unavailable, keeping the previous list:', e.message);
  return null;
});
const ORDER = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];

let prev = null;
try {
  prev = JSON.parse(await readFile(join(root, 'data/sites.json'), 'utf8'));
} catch {
  /* first run */
}
const previous = new Map((prev?.sites ?? []).map((s) => [s.id, s]));
// A reply can be well formed and still be mostly missing. Reasons aren't withdrawn in bulk, so keep the old list then.
if (six) {
  const had = [...previous.values()].filter((s) => s.criteria.includes('vi')),
    still = had.filter((s) => six.has(s.id)).length;
  if (still < had.length * 0.97) {
    console.warn(`criterion vi came back for ${still} of ${had.length} sites, keeping the previous list`);
    six = null;
  }
}
const clean = (s) =>
  (s ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&rsquo;|&#39;/g, '’')
    .replace(/ ?\u0350 ?/g, 'ʾ') // UNESCO's stand-in for the letter in Madāʾin Ṣāliḥ
    .replace(/\s+/g, ' ')
    .trim();
const feats = ne.features.filter((f) => f.geometry).map(prepare);
const tidy = (p) => p && { ...p, author: credit(p.author), licenceUrl: secure(p.licenceUrl) };
const sovOf = new Map();
for (const f of feats)
  if (f.p.iso_a2?.length === 2 && f.p.iso_a2 !== '-1') {
    if (!sovOf.has(f.p.iso_a2)) sovOf.set(f.p.iso_a2, f.p.sov_a3);
  }
const stats = { within: 0, nearest: 0, offshore: 0, none: 0 };

function locate(lon, lat, isos) {
  const mine = (f) =>
    isos.find((i) => f.p.iso_a2 === i) ??
    isos.find((i) => f.p.sov_a3 === sovOf.get(i) && f.p.iso_a2 !== i && !sovSelf(f, i));
  for (const f of feats)
    if (contains(f, lon, lat)) {
      const i = mine(f);
      if (i) {
        stats.within++;
        return { ...regionOf(f.p, i), how: 'within' };
      }
    }
  let best = null,
    d = Infinity;
  for (const f of feats) {
    const i = mine(f);
    if (!i) continue;
    const [w, s, e, n] = f.bbox;
    if (lon < w - 5 || lon > e + 5 || lat < s - 5 || lat > n + 5) continue;
    const k = edgeKm(f, lon, lat);
    if (k < d) {
      d = k;
      best = { ...regionOf(f.p, i), how: 'nearest' };
    }
  }
  if (best && d <= COAST_KM) {
    stats.nearest++;
    return { ...best, km: Math.round(d * 10) / 10 };
  }
  stats[best ? 'offshore' : 'none']++;
  return { iso: best?.iso ?? isos[0] ?? null, name: null, how: 'offshore', km: best ? Math.round(d) : null };
}
// a polygon with its own listed ISO country must not be borrowed by its former sovereign
const allIso = new Set([...raw.flatMap((r) => r.iso_codes ?? []), ...extra.b.map((r) => r.iso2)]);
function sovSelf(f) {
  return allIso.has(f.p.iso_a2);
}

const countryName = new Map();
for (const r of raw)
  if (r.iso_codes?.length === 1 && r.states_names?.length === 1)
    countryName.set(r.iso_codes[0], clean(r.states_names[0]));
for (const r of raw)
  if (r.iso_codes?.length === r.states_names?.length)
    r.iso_codes?.forEach((i, k) => countryName.has(i) || countryName.set(i, clean(r.states_names[k])));

const sites = raw
  .map((r) => {
    const isos = r.iso_codes ?? [];
    let comps;
    try {
      comps = JSON.parse(r.components_list ?? '[]');
    } catch {
      throw new Error('bad components for ' + r.id_no);
    }
    comps = comps.filter(
      (c) =>
        Number.isFinite(c.latitude) &&
        Number.isFinite(c.longitude) &&
        Math.abs(c.latitude) <= 90 &&
        Math.abs(c.longitude) <= 180 &&
        (c.latitude || c.longitude),
    );
    comps.sort((a, b) => String(a.ref).localeCompare(String(b.ref), 'en', { numeric: true })); // UNESCO numbers the principal part first
    const parts = comps.map((c) => {
      const lon = +c.longitude.toFixed(5),
        lat = +c.latitude.toFixed(5);
      return {
        name: clean(c.name),
        ref: c.ref,
        lon,
        lat,
        at:
          (OVERRIDES[r.id_no] ?? PART_OVERRIDES[c.ref])
            ? { ...(OVERRIDES[r.id_no] ?? PART_OVERRIDES[c.ref]), how: 'reviewed' }
            : isos.length
              ? locate(lon, lat, isos)
              : null,
      };
    });
    // UNESCO's own point is an average that can land in the sea; use the real component closest to the middle.
    let point = null;
    if (parts.length) {
      let v = [0, 0, 0];
      for (const p of parts) {
        const a = (p.lat * Math.PI) / 180,
          b = (p.lon * Math.PI) / 180;
        v = [v[0] + Math.cos(a) * Math.cos(b), v[1] + Math.cos(a) * Math.sin(b), v[2] + Math.sin(a)];
      }
      const lon = (Math.atan2(v[1], v[0]) * 180) / Math.PI,
        lat = (Math.atan2(v[2], Math.hypot(v[0], v[1])) * 180) / Math.PI;
      const m = parts.reduce((a, p) => (km(lon, lat, p.lon, p.lat) < km(lon, lat, a.lon, a.lat) ? p : a));
      point = [m.lon, m.lat];
    }
    const regions = [
      ...new Map(
        parts
          .filter((p) => p.at?.name)
          .map((p) => [`${p.at.iso}:${p.at.name}`, { iso: p.at.iso, name: p.at.name }]),
      ).values(),
    ];
    const dy = flag(r.danger, `danger for ${r.id_no}`)
      ? +(r.danger_list?.match(/(\d{4})(?!.*\d{4})/)?.[1] ?? 0) || 1
      : 0;
    const year = +String(r.date_inscribed).slice(0, 4);
    return {
      id: +r.id_no,
      name: clean(r.name_en),
      names: {
        fr: clean(r.name_fr),
        es: clean(r.name_es),
        zh: clean(r.name_zh),
        ar: clean(r.name_ar),
        ru: clean(r.name_ru),
      },
      text: clean(r.short_description_en),
      states: (r.states_names ?? []).map(clean),
      isos,
      world: r.region,
      cat: { Cultural: 'c', Natural: 'n', Mixed: 'm' }[r.category],
      criteria: [
        ...new Set([
          ...[...(r.criteria_txt ?? '').matchAll(/\(([ivx]+)\)/g)].map((m) => m[1]),
          ...((six ? six.has(+r.id_no) : previous.get(+r.id_no)?.criteria?.includes('vi')) ? ['vi'] : []),
        ]),
      ].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)),
      year,
      danger: dy,
      ha: r.area_hectares > 0 ? r.area_hectares : null,
      cross: flag(r.transboundary, `transboundary for ${r.id_no}`),
      parts,
      point,
      regions,
      photo: tidy((pics ? pics[r.id_no] : previous.get(+r.id_no)?.photo) ?? null),
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

// ---- invariants: fail rather than publish bad data
const must = (ok, msg) => {
  if (!ok) {
    console.error('ABORT', msg);
    process.exit(1);
  }
};
must(new Set(sites.map((s) => s.id)).size === sites.length, 'duplicate ids');
must(
  sites.every((s) => s.name && s.cat && s.year >= 1978 && s.year <= new Date().getFullYear() + 1),
  'missing name, category or year',
);
must(sites.filter((s) => !s.point).length <= 6, 'too many sites without a location');
if (prev && !process.argv.includes('--accept-removals')) {
  const gone = missing(sites, prev.sites);
  must(
    !gone.length,
    `${gone.length} sites are no longer in UNESCO's data: ${gone
      .map((s) => s.name)
      .slice(0, 5)
      .join('; ')}. If UNESCO really removed them, run the refresh again with "accept removals" ticked.`,
  );
  const odd = drift(sites, prev.sites);
  must(
    !odd.length,
    `UNESCO's data changed more than usual (${odd.join('; ')}). If that is right, run the refresh again with "accept removals" ticked.`,
  );
  const n = (l) => l.filter((s) => s.photo).length;
  must(n(sites) >= n(prev.sites) * 0.9, 'too many photos disappeared');
}

// ---- the other lists
let ids = {},
  before = null;
try {
  ids = JSON.parse(await readFile(join(root, 'data/ids.json'), 'utf8'));
  before = JSON.parse(await readFile(join(root, 'data/more.json'), 'utf8'));
} catch {
  /* first run */
}
const more = gather(extra, ids, locate, new Set(sites.map((s) => s.id)));
for (const [k, least] of [
  ['g', 230],
  ['b', 750],
  ['t', 850],
]) {
  must(
    more[k].length >=
      Math.max(least, process.argv.includes('--accept-removals') ? 0 : (before?.[k].length ?? 0) * 0.98),
    `list ${k} shrank to ${more[k].length}`,
  );
  const odd = process.argv.includes('--accept-removals') ? [] : drift(more[k], before?.[k]);
  must(!odd.length, `list ${k} changed more than usual: ${odd.join('; ')}`);
  must(new Set(more[k].map((s) => s.id)).size === more[k].length, `duplicate ids in ${k}`);
  must(
    more[k].every(
      (s) =>
        s.id > 20000 &&
        s.id < 99999 &&
        s.name &&
        s.isos.length &&
        s.year >= 1976 &&
        s.year <= new Date().getFullYear() + 1,
    ),
    `bad record in ${k}`,
  );
}
// Reserves that UNESCO marks as withdrawn may go. Anything else that disappears needs somebody to look.
if (before && !process.argv.includes('--accept-removals')) {
  const now = [...more.g, ...more.b, ...more.t],
    left = new Set(extra.b.filter((r) => +r.withdrawal > 0).map((r) => ids.b[r.mab_id])),
    was = [...before.g, ...before.b, ...before.t],
    gone = missing(now, was),
    odd = missing(now, was, left);
  if (gone.length) console.log('no longer listed:', gone.map((s) => s.name).join('; '));
  must(
    !odd.length,
    `${odd.length} geoparks, reserves or traditions are no longer in UNESCO's data: ${odd
      .map((s) => s.name)
      .slice(0, 5)
      .join('; ')}. If UNESCO really removed them, run the refresh again with "accept removals" ticked.`,
  );
}
must(more.g.concat(more.b).filter((s) => !s.point).length <= 10, 'too many places without a location');
const english = new Intl.DisplayNames(['en'], { type: 'region' });
for (const r of extra.b) if (!countryName.has(r.iso2)) countryName.set(r.iso2, clean(r.country_title_en));
for (const s of [...more.g, ...more.t])
  for (const i of s.isos) if (!countryName.has(i)) countryName.set(i, english.of(i));

const iso = [...countryName.keys()].sort((a, b) => countryName.get(a).localeCompare(countryName.get(b)));
const regionKeys = [
  ...new Set([...sites, ...more.g, ...more.b].flatMap((s) => s.regions.map((r) => `${r.iso}:${r.name}`))),
].sort();
const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const ci = new Map(iso.map((k, i) => [k, i])),
  ri = new Map(regionKeys.map((k, i) => [k, i]));
const source = {
  modified: meta?.metas?.default?.modified ?? meta?.metas?.default?.data_processed ?? null,
  checked: (await stat(join(RAW, 'whc.json'))).mtime.toISOString().slice(0, 10),
};
const stamp = createHash('sha256')
  .update(iso.join() + regionKeys.join())
  .digest('hex')
  .slice(0, 10);
const index = {
  v: 1,
  stamp,
  source,
  countries: iso.map((k) => {
    const n = (l) => l.filter((s) => s.isos.includes(k)).length;
    return [k, countryName.get(k), [n(sites), n(more.g), n(more.b), n(more.t)], middle(feats, k)];
  }),
  totals: [sites.length, more.g.length, more.b.length, more.t.length],
  regions: regionKeys.map((k) => {
    const j = k.indexOf(':');
    return [ci.get(k.slice(0, j)), slug(k.slice(j + 1)), k.slice(j + 1)];
  }),
  sites: sites.map(row),
};
function row(s) {
  return [
    s.id,
    s.name,
    s.isos.map((i) => ci.get(i)),
    s.regions.map((r) => ri.get(`${r.iso}:${r.name}`)),
    s.cat,
    s.year,
    s.danger ?? 0,
    s.point ? +s.point[0].toFixed(4) : null,
    s.point ? +s.point[1].toFixed(4) : null,
    s.parts?.length ?? (s.point ? 1 : 0),
    ...(s.topics?.length ? [s.topics.join(' ')] : []),
  ];
}
for (const f of [
  's',
  'index.json',
  'regional.json',
  'more-g.json',
  'more-b.json',
  'more-t.json',
  'words.json',
])
  await rm(join(root, 'public/data', f), { recursive: true, force: true }); // the land pictures have their own step
await mkdir(join(root, 'public/data/s'), { recursive: true });
await writeFile(join(root, 'public/data/index.json'), JSON.stringify(index));
// For sites in several provinces: one real location inside each, so a province's results sit in that province.
await writeFile(
  join(root, 'public/data/regional.json'),
  JSON.stringify({
    stamp,
    at: Object.fromEntries(
      sites
        .filter((s) => s.regions.length > 1)
        .map((s) => [
          s.id,
          s.regions.map((r) => {
            const p = s.parts.find((x) => x.at?.iso === r.iso && x.at?.name === r.name);
            return [ri.get(`${r.iso}:${r.name}`), +p.lon.toFixed(3), +p.lat.toFixed(3)];
          }),
        ]),
    ),
  }),
);
const customs = new Map();
for (const t of more.t) for (const i of t.linked) customs.set(i, [...(customs.get(i) ?? []), [t.id, t.name]]);
const title = new Map(sites.map((s) => [s.id, s.name]));
for (const k of ['g', 'b', 't'])
  await writeFile(
    join(root, `public/data/more-${k}.json`),
    JSON.stringify({ stamp: index.stamp, rows: more[k].map(row) }),
  );
// Search looks inside descriptions too: which places use each word. Words used nearly everywhere are left out; words used once are often the most telling (Everest).
const fold = (x) =>
    x
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’'‘`]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .toLowerCase()
      .trim(),
  dull = new Set(
    'the and for with from that which this are was were its their has have had been into also they between most more over other than such these those not but one two by of in on at to as is it an a or be where who while during can will some many each both through under about after before'.split(
      ' ',
    ),
  );
const seen = new Map(),
  all = [...sites, ...Object.values(more).flat()].sort((a, b) => a.id - b.id);
all.forEach((s, i) => {
  for (const w of new Set(fold(s.text).split(' ')))
    if (w.length > 2 && !/\d/.test(w) && !dull.has(w)) (seen.get(w) ?? seen.set(w, []).get(w)).push(i);
});
const kept = [...seen].filter(([, l]) => l.length < all.length / 5).sort(([a], [b]) => (a < b ? -1 : 1));
await writeFile(
  join(root, 'public/data/words.json'),
  JSON.stringify({
    ids: all.map((s) => s.id),
    words: kept.map(([w]) => w).join(' '),
    at: kept.map(([, l]) => l.map((n, k) => (k ? n - l[k - 1] : n).toString(36)).join(' ')).join(','),
  }),
);
await Promise.all(
  Object.values(more)
    .flat()
    .map(
      ({
        id,
        text,
        ha,
        sections,
        people,
        zones,
        url,
        web,
        kind,
        topics,
        linked,
        video,
        point,
        at,
        isos,
        with: others,
      }) =>
        writeFile(
          join(root, `public/data/s/${id}.json`),
          JSON.stringify({
            text,
            states: isos.map((i) => countryName.get(i)),
            names: {},
            criteria: [],
            ha: ha ?? null,
            photo: null,
            parts: point
              ? [
                  [
                    ...point,
                    '',
                    at?.name ?? null,
                    at?.how === 'nearest' ? at.km : at?.how === 'offshore' ? -1 : 0,
                  ],
                ]
              : [],
            sections,
            people,
            zones,
            url,
            web,
            kind,
            topics,
            video,
            others: others?.map(([i, c]) => [i, countryName.get(c)]),
            linked: linked?.map((i) => [i, title.get(i)]),
          }),
        ),
    ),
);
await Promise.all(
  sites.map((s) =>
    writeFile(
      join(root, `public/data/s/${s.id}.json`),
      JSON.stringify({
        text: s.text,
        names: s.names,
        states: s.states,
        criteria: s.criteria,
        ha: s.ha,
        photo: s.photo,
        linked: customs.get(s.id),
        parts: s.parts.map((p) => [
          p.lon,
          p.lat,
          p.name,
          p.at?.name ?? null,
          p.at?.how === 'nearest' ? p.at.km : p.at?.how === 'offshore' ? -1 : 0,
        ]),
      }),
    ),
  ),
);
await writeFile(join(root, 'data/ids.json'), JSON.stringify(ids));
await writeFile(join(root, 'data/more.json'), JSON.stringify(more));
await writeFile(join(root, 'data/sites.json'), JSON.stringify({ source, sites }));
console.log({
  geoparks: more.g.length,
  reserves: more.b.length,
  traditions: more.t.length,
  noMiddle: iso.filter((k) => !middle(feats, k)),
  noPlace: [...more.g, ...more.b].filter((s) => !s.regions.length).map((s) => `${s.name} ${s.isos}`),
  linked: customs.size,
  sites: sites.length,
  countries: iso.length,
  regions: regionKeys.length,
  parts: sites.reduce((n, s) => n + s.parts.length, 0),
  photos: sites.filter((s) => s.photo).length,
  noPoint: sites.filter((s) => !s.point).map((s) => s.name),
  ...stats,
  source,
});
