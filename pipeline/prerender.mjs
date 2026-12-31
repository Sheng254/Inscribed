// Writes a plain page for every place, country, province and list. They need no JavaScript, so they load at once,
// print well, and can be read by search engines.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { esc, layout } from './pages/layout.mjs';
import {
  countriesPage,
  countryPage,
  provincePage,
  provinces,
  topicPage,
  topics,
  topicsPage,
} from './pages/lists.mjs';
import { placePage } from './pages/place.mjs';
import { world } from './pages/world.mjs';

const root = decodeURIComponent(new URL('..', import.meta.url).pathname),
  dist = join(root, 'dist'),
  url = process.env.SITE_URL?.replace(/\/$/, '') ?? '',
  base = process.env.BASE_PATH ?? '/';
const json = async (path) => JSON.parse(await readFile(join(root, path), 'utf8'));
const [{ sites, source }, more, index, reasons, ...land] = await Promise.all([
  json('data/sites.json'),
  json('data/more.json'),
  json('public/data/index.json'),
  json('src/lib/criteria.json'),
  ...['w', 'g', 'b'].map((list) => json(`public/data/land-${list}.json`)),
]);
const w = world({ sites, more, countries: index.countries, land: land.flatMap((l) => l.sites) }),
  sorted = (list, what) =>
    w
      .of(list)
      .filter((s) => s.land)
      .map((s) => s.land[what]),
  scale = Object.fromEntries(
    ['w', 'g', 'b'].map((l) => [l, { ground: sorted(l, 'ground'), relief: sorted(l, 'relief') }]),
  ),
  slugs = new Map(
    index.regions.map(([country, slug, name]) => [`${index.countries[country][0]}:${name}`, slug]),
  ),
  regions = provinces(w, slugs),
  subjects = topics(w);

const render = layout({ url, checked: source.checked });
const pages = [
  countriesPage(index.countries, w),
  topicsPage(subjects),
  ...subjects.map((t) => topicPage(t, url)),
  ...index.countries.map(([iso]) => countryPage(iso, w, regions, url)),
  ...regions.map((p) => provincePage(p, w, url)),
  ...w.all.map((s) => placePage(s, w, scale, reasons)),
];
async function save(page) {
  await mkdir(join(dist, page.path), { recursive: true });
  await writeFile(join(dist, page.path, 'index.html'), render(page));
}
for (let i = 0; i < pages.length; i += 64) await Promise.all(pages.slice(i, i + 64).map(save));

const font = (await readdir(join(dist, 'assets'))).find((f) => /^commissioner-latin-flar.*woff2$/.test(f)),
  css = await readFile(join(root, 'pipeline/pages/page.css'), 'utf8');
await writeFile(join(dist, 'page.css'), css.replace('FONT', `assets/${font}`).replace(/\s*\n\s*/g, ''));
await writeFile(
  join(dist, '404.html'),
  render({
    path: '404.html',
    root: base,
    index: false,
    title: 'Page not found',
    description: 'This page does not exist.',
    body: `<h1>That page isn’t here</h1><p>The address may be mistyped, or the site may have moved.</p><a class="go" href="${esc(base)}">Search every site</a><p><a href="${esc(base)}sites/">Browse by country</a></p>`,
  }),
);
await writeFile(join(dist, '.nojekyll'), '');
if (url) {
  const urls = ['', ...pages.map((p) => p.path)].map((p) => `<url><loc>${url}/${p}</loc></url>`).join('\n');
  await writeFile(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  );
  await writeFile(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${url}/sitemap.xml\n`);
}
console.log('pages', pages.length + 1);
