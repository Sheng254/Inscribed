import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

/** The only places the page may talk to. Anything else, including injected scripts, is refused by the browser. */
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org https://tiles.openfreemap.org https://tiles.mapterhorn.com",
  "connect-src 'self' blob: data: https://tiles.openfreemap.org https://tiles.mapterhorn.com https://www.gdacs.org",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Fills in what depends on the data or on where the site is published. */
function head(): Plugin {
  let building = false;
  return {
    name: 'inscribed-head',
    config: (_, { command }) => void (building = command === 'build'),
    transformIndexHtml(html) {
      const { totals } = JSON.parse(readFileSync('public/data/index.json', 'utf8')),
        url = process.env.SITE_URL?.replace(/\/$/, '');
      return {
        html: html.replaceAll('%TOTAL%', totals[0].toLocaleString('en')),
        tags: [
          // Not in development, where Vite injects scripts of its own.
          ...(building
            ? [
                {
                  tag: 'meta',
                  attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
                  injectTo: 'head-prepend' as const,
                },
              ]
            : []),
          // Both need a full address, known only when publishing.
          ...(url
            ? [
                {
                  tag: 'script',
                  attrs: { type: 'application/ld+json' },
                  children: JSON.stringify({
                    '@context': 'https://schema.org',
                    '@type': 'WebSite',
                    name: 'Inscribed',
                    url: `${url}/`,
                    description: 'UNESCO World Heritage Sites on real 3D terrain, by country and province.',
                  }),
                },
                { tag: 'link', attrs: { rel: 'canonical', href: `${url}/` } },
                { tag: 'meta', attrs: { property: 'og:url', content: `${url}/` } },
                { tag: 'meta', attrs: { property: 'og:image', content: `${url}/share.jpg` } },
                {
                  tag: 'meta',
                  attrs: { property: 'og:image:alt', content: 'Machu Picchu on its ridge, in 3D' },
                },
              ]
            : []),
        ],
      };
    },
  };
}

// Relative base: the same build works at a domain root and under a GitHub Pages project path.
export default defineConfig({
  base: './',
  plugins: [svelte(), head()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
