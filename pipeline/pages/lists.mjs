// Pages that gather places: by country, by province, and by what people look for.
import { esc, metres, plural } from './layout.mjs';
import { CATEGORY, KIND } from './world.mjs';

const byName = (a, b) => a.name.localeCompare(b.name, 'en');
const row = (s, up, note) =>
  `<li><a href="${up}${s.path}">${esc(s.name)}</a> <span class="small quiet">${esc(note)}</span></li>`;
const group = (title, places, up, note, link) =>
  places.length
    ? `<h2>${link ? `<a href="${up}${link}">${esc(title)}</a>` : esc(title)}</h2><ul>${places.map((s) => row(s, up, note(s))).join('')}</ul>`
    : '';
const itemList = (places, url) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  numberOfItems: places.length,
  itemListElement: places
    .slice(0, 100)
    .map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, url: `${url}/${s.path}` })),
});
const kindAndYear = (s) => (s.list === 'w' ? `${CATEGORY[s.cat]}, ${s.year}` : String(s.year));
const tally = (places) =>
  Object.entries(KIND)
    .map(([k, { one, many }]) => [places.filter((s) => s.list === k).length, one, many])
    .filter(([n]) => n)
    .map(([n, one, many]) => plural(n, one, many))
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');

/** Provinces with at least two places get a page; a single place already has its own. */
export function provinces(w, slugs) {
  const found = new Map();
  for (const s of w.all)
    for (const r of s.regions) {
      const slug = slugs.get(`${r.iso}:${r.name}`),
        key = `${r.iso}/${slug}`;
      if (!slug || r.name === w.names.get(r.iso)) continue;
      if (!found.has(key))
        found.set(key, {
          iso: r.iso,
          slug,
          name: r.name,
          path: `countries/${r.iso.toLowerCase()}/${slug}/`,
          places: [],
        });
      const { places } = found.get(key);
      if (!places.includes(s)) places.push(s);
    }
  return [...found.values()].filter((p) => p.places.length >= 2);
}
export function provincePage(p, w, url) {
  const up = '../../../',
    country = w.names.get(p.iso),
    title = `UNESCO sites in ${p.name}, ${country}`;
  return {
    path: p.path,
    title: `${title}: map and list`,
    description: `${tally(p.places)} in ${p.name}, ${country}. See each one on a map and on real 3D terrain, with facts, photos and why it was listed.`,
    trail: [
      ['Countries', 'sites/'],
      [country, `countries/${p.iso.toLowerCase()}/`],
      [p.name, p.path],
    ],
    data: url ? [itemList(p.places, url)] : [],
    body: `<h1>${esc(title)}</h1><p class="quiet">${esc(tally(p.places))}. A place with several locations can appear in more than one province.</p>
<a class="go" href="${up}?in=w,g,b,t&amp;country=${p.iso}&amp;region=${p.slug}">See them on the map</a>
${Object.entries(KIND)
  .map(([k, { many }]) => group(many, p.places.filter((s) => s.list === k).sort(byName), up, kindAndYear))
  .join('')}`,
  };
}
export function countryPage(iso, w, regions, url) {
  const up = '../../',
    country = w.names.get(iso),
    path = `countries/${iso.toLowerCase()}/`,
    here = w.all.filter((s) => s.isos.includes(iso)),
    heritage = here.filter((s) => s.list === 'w'),
    pages = new Map(regions.filter((r) => r.iso === iso).map((r) => [r.name, r.path])),
    areas = new Map();
  for (const s of heritage) {
    const names = s.regions.filter((r) => r.iso === iso).map((r) => r.name);
    for (const n of names.length ? names : ['Offshore or no province recorded'])
      areas.set(n, [...(areas.get(n) ?? []), s]);
  }
  const top = heritage
    .filter((s) => s.land && s.isos.length === 1)
    .sort((a, b) => b.land.ground - a.land.ground);
  return {
    path,
    title: `World Heritage Sites in ${country}: map, list and living traditions`,
    description: `${tally(here)} in ${country}, by province. See each one on a map and on real 3D terrain.`,
    trail: [
      ['Countries', 'sites/'],
      [country, path],
    ],
    data: url && heritage.length ? [itemList(heritage, url)] : [],
    body: `<h1>UNESCO places in ${esc(country)}</h1><p class="quiet">${esc(tally(here))}.${top.length > 2 ? ` The highest World Heritage Site wholly in ${esc(country)} is <a href="${up}${top[0].path}">${esc(top[0].name)}</a>, recorded at about ${metres(top[0].land.ground)}.` : ''}</p>
<a class="go" href="${up}?in=w,g,b,t&amp;country=${iso}">See them on the map</a>
${[...areas]
  .sort((a, b) => a[0].localeCompare(b[0], 'en'))
  .map(([name, places]) => group(name, places, up, kindAndYear, pages.get(name)))
  .join('')}
${['g', 'b', 't']
  .map((k) => group(KIND[k].many, here.filter((s) => s.list === k).sort(byName), up, kindAndYear))
  .join('')}`,
  };
}
export function countriesPage(countries, w) {
  return {
    path: 'sites/',
    title: 'World Heritage Sites by country: the full UNESCO list',
    description: `All ${plural(w.of('w').length, 'World Heritage Site', 'World Heritage Sites')}, with geoparks, biosphere reserves and living traditions, in ${countries.length} countries and territories.`,
    trail: [['Countries', 'sites/']],
    body: `<h1>UNESCO places by country</h1><p class="quiet">${w.all.length.toLocaleString('en')} entries in four lists, across ${countries.length} countries and territories</p><ul class="cols">${countries
      .map(
        ([iso, name, counts]) =>
          `<li><a href="../countries/${iso.toLowerCase()}/">${esc(name)}</a> <span class="small quiet">${counts.reduce((a, b) => a + b)}</span></li>`,
      )
      .join('')}</ul>`,
  };
}
/** The questions people ask most, each answered from the data. */
export function topics(w) {
  const sites = w.of('w'),
    onLand = sites.filter((s) => s.land),
    latest = Math.max(...sites.map((s) => s.year)),
    by = (f) => (a, b) => f(b) - f(a) || byName(a, b);
  const topic = (slug, title, intro, places, note) => ({ slug, title, intro, places, note });
  return [
    topic(
      'highest',
      'The 100 highest World Heritage Sites',
      'Ranked by the height of the point UNESCO records for each site, measured from open elevation data. Large sites reach higher and lower than that one point.',
      [...onLand].sort(by((s) => s.land.ground)).slice(0, 100),
      (s) => metres(s.land.ground),
    ),
    topic(
      'most-rugged',
      'The 100 most rugged World Heritage Sites',
      'Ranked by how far the land rises and falls within 5 km of the point UNESCO records.',
      [...onLand].sort(by((s) => s.land.relief)).slice(0, 100),
      (s) => metres(s.land.relief),
    ),
    topic(
      'in-danger',
      'World Heritage in Danger: the full list',
      'Sites that UNESCO’s World Heritage Committee lists as threatened, the longest listed first.',
      sites.filter((s) => s.danger).sort((a, b) => a.danger - b.danger || byName(a, b)),
      (s) => (s.danger > 1 ? `since ${s.danger}` : ''),
    ),
    topic(
      `new-${latest}`,
      `New World Heritage Sites in ${latest}`,
      `Every site added to the World Heritage List in ${latest}.`,
      sites.filter((s) => s.year === latest).sort(byName),
      (s) => w.where(s),
    ),
    topic(
      'first',
      'The first World Heritage Sites',
      'The sites inscribed in 1978, the first year of the list.',
      sites.filter((s) => s.year === 1978).sort(byName),
      (s) => w.where(s),
    ),
    topic(
      'natural',
      'Natural World Heritage Sites',
      'Every site listed for its nature: landscapes, geology, ecosystems and species.',
      sites.filter((s) => s.cat === 'n').sort(byName),
      (s) => w.where(s),
    ),
    topic(
      'mixed',
      'Mixed World Heritage Sites',
      'The few sites listed for both nature and culture.',
      sites.filter((s) => s.cat === 'm').sort(byName),
      (s) => w.where(s),
    ),
    topic(
      'across-borders',
      'World Heritage Sites shared by several countries',
      'Sites that cross a border or have locations in more than one country.',
      sites.filter((s) => s.isos.length > 1).sort(byName),
      (s) => w.where(s),
    ),
  ].filter((t) => t.places.length);
}
export function topicPage(t, url) {
  const path = `lists/${t.slug}/`;
  return {
    path,
    title: t.title,
    description: `${t.intro} ${plural(t.places.length, 'site', 'sites')}, each with a map and 3D terrain.`,
    trail: [
      ['Lists', 'lists/'],
      [t.title, path],
    ],
    data: url ? [itemList(t.places, url)] : [],
    body: `<h1>${esc(t.title)}</h1><p>${esc(t.intro)}</p><ol class="list">${t.places
      .map(
        (s) =>
          `<li><a href="../../${s.path}">${esc(s.name)}</a><span class="small quiet">${esc(t.note(s))}</span></li>`,
      )
      .join('')}</ol>`,
  };
}
export const topicsPage = (all) => ({
  path: 'lists/',
  title: 'World Heritage lists: highest, newest, in danger and more',
  description:
    'World Heritage Sites gathered by height, ruggedness, danger, year, nature and shared borders.',
  trail: [['Lists', 'lists/']],
  body: `<h1>World Heritage lists</h1><ul>${all.map((t) => `<li><a href="${t.slug}/">${esc(t.title)}</a><br><span class="small quiet">${esc(t.intro)}</span></li>`).join('')}</ul>`,
});
