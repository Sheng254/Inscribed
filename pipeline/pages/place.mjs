// The page of one site, geopark, reserve or tradition.
import { brief, esc, metres, plural } from './layout.mjs';
import { CATEGORY, KIND } from './world.mjs';

const area = (ha) => `${(ha / 100).toLocaleString('en', { maximumFractionDigits: ha < 1000 ? 2 : 0 })} km²`;
const section = (title, body) => (body ? `<h2>${esc(title)}</h2>${body}` : '');
const share = (values, v) => values.filter((x) => x < v).length / values.length;

/** Where and what it is, then the start of UNESCO's own words. */
function description(s, w) {
  return brief(
    `${KIND[s.list].one} in ${w.where(s)}, ${s.list === 't' ? 'listed' : 'since'} ${s.year}. ${s.text}`,
  );
}
function facts(s) {
  const rows = [
    ['List', s.list === 'w' ? `${KIND.w.one}, ${CATEGORY[s.cat].toLowerCase()}` : KIND[s.list].one],
    [s.list === 'w' ? 'Inscribed' : 'Listed', s.year],
    s.ha && ['Area', area(s.ha)],
    s.parts?.length > 1 && ['Locations', s.parts.length.toLocaleString('en')],
    s.land && ['Height above the sea', `about ${metres(s.land.ground)}`],
    s.land && ['Rise and fall within 5 km', metres(s.land.relief)],
    s.point && ['Coordinates', `${s.point[1].toFixed(4)}, ${s.point[0].toFixed(4)}`],
  ].filter(Boolean);
  return `<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}
function land(s, w, up, scale) {
  if (!s.land) return '';
  const all = KIND[s.list].many,
    percent = (values, v) => Math.round(share(values, v) * 100),
    higher = percent(scale[s.list].ground, s.land.ground),
    rougher = percent(scale[s.list].relief, s.land.relief);
  return section(
    'The land around it',
    `<div class="land"><img src="${up}data/land/${s.id}.webp" width="240" height="240" loading="lazy" alt="Shaded relief map of the 10 km around ${esc(s.name)}"><p>The recorded point stands at about ${metres(s.land.ground)}, higher than ${higher}% of ${all}. Within 5 km the ground rises and falls ${metres(s.land.relief)}, more than at ${rougher}% of them. The picture shows 10 km of measured terrain.</p></div>`,
  );
}
function similar(s, w, up) {
  const like = (s.land?.like ?? []).map((id) => w.byId.get(id)).filter(Boolean);
  if (!like.length) return '';
  return section(
    'Similar land in other countries',
    `<ul class="cards">${like
      .map(
        (o) =>
          `<li><a href="${up}${o.path}"><img src="${up}data/land/${o.id}.webp" width="240" height="240" loading="lazy" alt="">${esc(o.name)}</a><br><span class="small quiet">${esc(w.where(o))}</span></li>`,
      )
      .join('')}</ul>`,
  );
}
const photo = (p, name) =>
  p
    ? `<img class="photo" src="${esc(p.src)}" width="${p.w}" height="${p.h}" alt="${esc(name)}" fetchpriority="high"><p class="small quiet">Photo: <a href="${esc(p.page)}">${esc(p.author)}</a>, ${p.licenceUrl ? `<a href="${esc(p.licenceUrl)}">${esc(p.licence)}</a>` : esc(p.licence)}</p>`
    : '';
const links = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;

function structured(s) {
  const official = s.list === 'w' ? `https://whc.unesco.org/en/list/${s.id}` : s.url;
  return {
    '@context': 'https://schema.org',
    '@type': s.list === 't' ? 'CreativeWork' : s.list === 'w' ? 'TouristAttraction' : 'Place',
    name: s.name,
    description: s.text,
    ...(s.point && {
      geo: {
        '@type': 'GeoCoordinates',
        latitude: s.point[1],
        longitude: s.point[0],
        ...(s.land && { elevation: `${Math.round(s.land.ground / 10) * 10} m` }),
      },
    }),
    ...(s.photo && {
      image: {
        '@type': 'ImageObject',
        contentUrl: s.photo.src,
        creditText: s.photo.author,
        creator: { '@type': 'Person', name: s.photo.author.replace(/^©\s*(\d{4}\s+)?/, '') },
        ...(s.photo.licenceUrl && { license: s.photo.licenceUrl }),
        acquireLicensePage: s.photo.page,
      },
    }),
    ...(official && { sameAs: official }),
  };
}
/** @param scale for each list, the heights and ruggedness of all its places */
export function placePage(s, w, scale, reasons) {
  const up = '../../',
    where = w.where(s),
    home = s.isos[0] && [w.names.get(s.isos[0]), `countries/${s.isos[0].toLowerCase()}/`],
    official = s.list === 'w' ? `https://whc.unesco.org/en/list/${s.id}` : s.url,
    linked = (s.linked ?? []).map((id) => w.byId.get(id)).filter(Boolean),
    near = w.nearest(s);
  const body = [
    `<h1>${esc(s.name)}</h1><p class="quiet">${KIND[s.list].one} in ${esc(where)}</p>`,
    s.danger
      ? `<p class="danger"><strong>On the List of World Heritage in Danger</strong>${s.danger > 1 ? ` since ${s.danger}` : ''}</p>`
      : '',
    photo(s.photo, s.name),
    `<p>${esc(s.text || 'UNESCO’s open data has no description for this place yet.')}</p>`,
    s.point || s.list === 't'
      ? `<a class="go" href="${up}?${s.list === 'w' ? '' : `in=${s.list}&amp;`}site=${s.id}">${s.point ? 'See it on the 3D map' : 'See it on the map'}</a>`
      : '',
    section('Facts', facts(s)),
    s.criteria?.length
      ? section(
          'Why it was inscribed',
          `<dl class="reasons">${s.criteria.map((c) => `<div><dt>${c}</dt><dd>${esc(reasons[c])}</dd></div>`).join('')}</dl>`,
        )
      : '',
    land(s, w, up, scale),
    ...(s.sections ?? []).map(([title, text]) => section(title, `<p>${esc(text)}</p>`)),
    similar(s, w, up),
    near.length
      ? section(
          'World Heritage Sites nearby',
          links(
            near.map(
              ({ site, km }) =>
                `<a href="${up}${site.path}">${esc(site.name)}</a> <span class="small quiet">${esc(w.where(site))}, ${plural(Math.max(1, Math.round(km)), 'km', 'km')}</span>`,
            ),
          ),
        )
      : '',
    linked.length
      ? section(
          'World Heritage Sites that may be related',
          links(linked.map((o) => `<a href="${up}${o.path}">${esc(o.name)}</a>`)),
        )
      : '',
    s.parts?.length > 1
      ? section(
          `All ${s.parts.length} locations`,
          `<ul class="small">${s.parts
            .map(
              (p) =>
                `<li>${esc(p.name || s.name)} <span class="quiet">${esc([p.at?.name, `${p.lat}, ${p.lon}`].filter(Boolean).join(', '))}</span></li>`,
            )
            .join('')}</ul>`,
        )
      : '',
    section(
      'More',
      links([
        ...s.isos.map(
          (i) => `<a href="${up}countries/${i.toLowerCase()}/">Everything in ${esc(w.names.get(i))}</a>`,
        ),
        ...(official ? [`<a href="${esc(official)}">Official UNESCO page</a>`] : []),
      ]),
    ),
  ].join('\n');
  const country = s.isos.length === 1 ? `, ${w.names.get(s.isos[0])}` : '';
  return {
    path: s.path,
    title: `${s.name}${country}: ${KIND[s.list].one}${s.point ? ', map and 3D terrain' : ''}`,
    description: description(s, w),
    trail: [['Countries', 'sites/'], ...(home ? [home] : []), [s.name, s.path]],
    image: s.photo?.src,
    data: [structured(s)],
    body,
  };
}
