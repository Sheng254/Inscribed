// Openly licensed photos only: Wikidata (World Heritage ID -> image), then per-file licence from Commons.
import { get } from './net.mjs';
import { readFile, writeFile } from 'node:fs/promises';
const UA = { 'User-Agent': 'heritage-explorer-build/0.1 (static site data build)' };
const OPEN = /^(cc0|cc[- ]by([- ]sa)?[- ]\d|public domain|pd|attribution$|no restrictions)/i;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (h = '') =>
  h
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** Commons credits sometimes start with the file's own name. */
export const credit = (h) =>
  strip(h)
    .replace(/^\S+\.(jpe?g|png|tiff?|svg)\s*:?\s*/i, '')
    .replace(/^(photo(graph)?( taken)? by|author:?|own work by)\s+/i, '')
    .slice(0, 90)
    .trim() || 'Unknown author';
/** Links to licences are https or nothing. */
export const secure = (u) => {
  const s = String(u ?? '').replace(/^http:/, 'https:');
  return s.startsWith('https://') ? s : null;
};
export async function photos(cache, refresh = false) {
  if (!refresh)
    try {
      return JSON.parse(await readFile(cache, 'utf8'));
    } catch {}
  const q = 'SELECT ?id ?img WHERE { ?s wdt:P757 ?id; wdt:P18 ?img. }';
  const found = await get('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), {
    headers: UA,
  });
  const byId = new Map();
  for (const b of JSON.parse(found).results.bindings) {
    const id = b.id.value.match(/^(\d+)(bis|ter|quater|rev)*$/i)?.[1];
    if (id && !byId.has(id))
      byId.set(id, 'File:' + decodeURIComponent(b.img.value.split('/').pop()).replace(/_/g, ' '));
  }
  const files = [...new Set(byId.values())],
    info = new Map(),
    batches = [];
  for (let i = 0; i < files.length; i += 50) batches.push(files.slice(i, i + 50));
  for (const b of batches) {
    const u =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=960&iiextmetadatafilter=Artist|LicenseShortName|LicenseUrl&titles=' +
      encodeURIComponent(b.join('|'));
    const j = JSON.parse(await get(u, { headers: UA, tries: 6, pause: 15_000 }));
    const norm = new Map((j.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const p of Object.values(j.query.pages)) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const m = ii.extmetadata ?? {},
        licence = strip(m.LicenseShortName?.value);
      if (!OPEN.test(licence)) continue;
      info.set(norm.get(p.title) ?? p.title, {
        src: ii.thumburl,
        w: ii.thumbwidth,
        h: ii.thumbheight,
        author: credit(m.Artist?.value),
        licence,
        licenceUrl: secure(m.LicenseUrl?.value),
        page: ii.descriptionurl,
      });
    }
    await wait(2500); // one polite request at a time
  }
  const out = {};
  for (const [id, f] of byId) if (info.has(f)) out[id] = info.get(f);
  await writeFile(cache, JSON.stringify(out));
  return out;
}
