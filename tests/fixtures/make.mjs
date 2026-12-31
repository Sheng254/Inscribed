// Cuts a small sample out of today's data, so tests of the code keep passing when UNESCO's lists change.
// Run by hand, only when the shape of the data changes: node tests/fixtures/make.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const read = (f) => JSON.parse(readFileSync(new URL(`../../public/data/${f}.json`, import.meta.url), 'utf8')),
  index = read('index'),
  whole = new Set(['IT', 'PE', 'NP', 'EG', 'KH'].map((c) => index.countries.findIndex((x) => x[0] === c))),
  always = new Set([252, 274, 483, 308, 1133, 326, 91, 80, 83, 202, 455, 1040, 154, 373, 403, 709, 775, 540]),
  some = (rows, n) =>
    rows.filter((r, i) => always.has(r[0]) || r[2].some((c) => whole.has(c)) || i % n === 0),
  sites = some(index.sites, 9),
  more = Object.fromEntries(['g', 'b', 't'].map((k) => [k, some(read(`more-${k}`).rows, 12)])),
  ids = [...sites, ...Object.values(more).flat()].map((r) => r[0]).sort((a, b) => a - b),
  slot = new Map(ids.map((id, i) => [id, i])),
  w = read('words'),
  lists = w.at.split(','),
  words = [],
  at = [];
w.words.split(' ').forEach((word, i) => {
  let n = 0;
  const l = lists[i].split(' ').flatMap((d) => slot.get(w.ids[(n += parseInt(d, 36))]) ?? []);
  if (l.length) {
    words.push(word);
    at.push(l.map((x, k) => (k ? x - l[k - 1] : x).toString(36)).join(' '));
  }
});
writeFileSync(
  new URL('sample.json', import.meta.url),
  JSON.stringify({
    index: { ...index, sites },
    more,
    words: { ids, words: words.join(' '), at: at.join(',') },
  }),
);
console.log(
  sites.length,
  Object.values(more).map((l) => l.length),
  words.length,
);
