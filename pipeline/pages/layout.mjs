// What every static page shares: safe text, the document around it, and structured data for search engines.
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The start of a text, cut at a word, for a description in search results. */
export function brief(text, max = 155) {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/[\s,;:]+\S*$/, '') + '…';
}
export const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const metres = (v) => `${(Math.round(v / 10) * 10).toLocaleString('en')} m`;

/** Structured data. "<" is escaped so that no text can close the script element. */
export const jsonld = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

/**
 * Builds pages for a site published at `url` (empty when unknown, as in a local build).
 * `trail` is the way here from the home page: [[name, path], ...], ending with the page itself.
 */
export function layout({ url, checked }) {
  const full = (path) => `${url}/${path}`;
  return ({ path, title, description, trail = [], image, body, data = [], root, index = true }) => {
    const up = root ?? '../'.repeat(path.split('/').length - 1),
      steps = [['Inscribed', ''], ...trail],
      crumbs = trail.length
        ? `<nav aria-label="You are here"><ol class="crumbs small">${steps
            .map(([name, to], i) =>
              i === steps.length - 1
                ? `<li aria-current="page">${esc(name)}</li>`
                : `<li><a href="${up}${to}">${esc(name)}</a></li>`,
            )
            .join('')}</ol></nav>`
        : '',
      picture = image ?? (url ? full('share.jpg') : '');
    if (url && trail.length)
      data.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: steps.map(([name, to], i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name,
          item: full(to),
        })),
      });
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${index ? '<meta name="robots" content="max-image-preview:large">' : '<meta name="robots" content="noindex">'}
<meta property="og:site_name" content="Inscribed">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${picture ? `<meta property="og:image" content="${esc(picture)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
${url && index ? `<link rel="canonical" href="${full(path)}">\n<meta property="og:url" content="${full(path)}">` : ''}
<link rel="icon" href="${up}icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${up}touch.png">
<link rel="stylesheet" href="${up}page.css">
${data.map(jsonld).join('\n')}
</head>
<body>
<nav aria-label="Site"><a class="brand" href="${up}">Inscribed</a><a href="${up}">Map</a><a href="${up}sites/">Countries</a><a href="${up}lists/">Lists</a></nav>
<main>
${crumbs}
${body}
<p class="small quiet">Site data © UNESCO, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, checked ${esc(checked)}. Provinces are worked out from coordinates, and heights are measured from open elevation data. Independent project, not affiliated with or endorsed by UNESCO.</p>
</main>
</body>
</html>
`;
  };
}
