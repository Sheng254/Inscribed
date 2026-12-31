<div align="center">

<img src="public/icon.svg" width="72" alt="">

# Inscribed

**An interactive 3D map of UNESCO’s World Heritage Sites, on the real land they stand on.**

World Heritage · Global Geoparks · Biosphere Reserves · Living traditions

### [Open the live map →](https://sheng254.github.io/Inscribed/)

[Features](#features) · [Run it](#run-it) · [How it works](#how-it-works) · [Data](#data-and-credits)

<a href="https://sheng254.github.io/Inscribed/"><img src=".github/media/map.webp" alt="World map of UNESCO World Heritage Sites on a globe, with search, country and province filters, and a timeline" width="100%"></a>

</div>

Most World Heritage maps show you a dot. Inscribed takes you down to the ground: the ridge, the gorge or the plain that made a place what it is. As of January 2027 it covers 1,273 World Heritage Sites, 241 geoparks, 797 biosphere reserves and 903 living traditions, and runs entirely in the browser.

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src=".github/media/terrain.webp" alt="3D terrain view of the fortress of Masada, with contours and paths">
<h3><a href="https://sheng254.github.io/Inscribed/?site=1040&view=3d">Descend to any site in 3D</a></h3>
One continuous move from the globe to measured terrain. Switch between survey and satellite, circle the site, or cut a section through the land.
</td>
<td width="50%" valign="top">
<img src=".github/media/land.webp" alt="World Heritage Sites sorted by height, each drawn as a 10 km square of real terrain">
<h3><a href="https://sheng254.github.io/Inscribed/?by=height">See the whole list as land</a></h3>
Every site drawn as 10 km of its own terrain, sorted by height, ruggedness, latitude, decade or the reason it was listed.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src=".github/media/compare.webp" alt="Kilimanjaro and Mount Fuji compared side by side, with elevation profiles at the same scale">
<h3><a href="https://sheng254.github.io/Inscribed/?site=403&with=1418">Compare any two places</a></h3>
Kilimanjaro beside Mount Fuji: relief, elevation profile and facts, at one scale, with a link you can share.
</td>
<td width="50%" valign="top">
<h3>And also</h3>
<ul>
<li><b>Similar land elsewhere.</b> Each place leads to others in the world with the same height, slopes and shape.</li>
<li><b>Country and province filters.</b> 6,397 locations matched to the province they stand in.</li>
<li><b>Forgiving search.</b> Typos, local names and everyday names all work.</li>
<li><b>Saved places and GPX export</b> for hiking and map apps.</li>
<li><b>Links that remember</b> the filters, the place and the camera.</li>
<li><b>Accessible.</b> Full keyboard use, with automated accessibility checks on the main screens.</li>
<li><b>Private.</b> No account, no cookies, no tracking.</li>
</ul>
</td>
</tr>
</table>

Prefer a list? Browse [every country](https://sheng254.github.io/Inscribed/sites/), the [100 highest sites](https://sheng254.github.io/Inscribed/lists/highest/) or the [sites in danger](https://sheng254.github.io/Inscribed/lists/in-danger/).

## Run it

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
npm install
npm run dev
```

The data is included, so there is nothing else to download and no API key to set up.

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the site and its 4,000 static pages into `dist/` |
| `npm test` | Unit tests, including checks on the data itself |
| `npm run e2e` | Browser tests: phones, keyboard, accessibility and failures (needs Chrome and a build) |
| `npm run lint` and `npm run check` | Style and types |
| `npm run data` | Rebuilds the site data; add `-- --refresh` to download it again |
| `npm run land` | Measures and paints the land; needs Python and `pipeline/requirements.txt` |

## How it works

There is no server. A pipeline turns open data into small static files, and the browser does the rest.

```mermaid
flowchart LR
  A[UNESCO open data] --> P[Pipeline]
  B[Province borders] --> P
  C[Elevation tiles] --> P
  D[Wikimedia photos] --> P
  P --> F[Static data files]
  F --> G[Interactive map]
  F --> H[A page for every place]
```

| Part | Where |
| --- | --- |
| Data: download, match to provinces, check | `pipeline/build.mjs`, `regions.mjs`, `guard.mjs` |
| Land: measure, repair, paint, find similar places | `pipeline/*.py` |
| Static pages for places, countries, provinces and lists | `pipeline/pages/` |
| Filters, search and shareable links | `src/lib/query.ts` |
| Map style, 3D descent and sections | `src/map/` |
| Interface | `src/ui/` |

**Built with** Svelte 5, TypeScript, Vite and MapLibre GL.

### Data that keeps itself up to date

A GitHub Actions workflow refreshes the data every week. It compares the result with the previous one and stops if a list shrinks, a field empties or places move, so a bad download never replaces a good site. When it stops, it opens an issue that explains why.

### How accurate is it?

- Heights are measured at the point UNESCO records, and rounded. Large sites reach higher and lower than that point.
- Provinces are worked out from coordinates. Reviewed exceptions are in `pipeline/regions.mjs`.
- Buildings come from OpenStreetMap, so detail varies from place to place.
- UNESCO's open data has no site boundaries, so none are drawn.

## Deploy your own

1. Push the project to a GitHub repository.
2. Open **Settings > Pages** and set the source to **GitHub Actions**.
3. Run the **Deploy** workflow, or push to `main`.

Every push is tested before it goes live. If UNESCO really has removed a place, run **Refresh data** by hand with **accept removals** ticked.

## Data and credits

| Source | Used for | Licence |
| --- | --- | --- |
| [UNESCO](https://data.unesco.org/) | All four lists | CC BY-SA 4.0 |
| [Natural Earth](https://www.naturalearthdata.com/) | Borders and provinces | Public domain |
| [Wikimedia Commons](https://commons.wikimedia.org/) | Photos, each credited where shown | Various open licences |
| [Mapterhorn](https://mapterhorn.com/) | Terrain and imagery | See the source |
| [OpenFreeMap](https://openfreemap.org/), OpenMapTiles, [OpenStreetMap](https://www.openstreetmap.org/copyright) | Map and buildings | ODbL |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS | Measured heights | See the source |
| [Wikidata](https://www.wikidata.org/) | Criterion vi | CC0 |
| [GDACS](https://www.gdacs.org/) | Hazard alerts | See the source |

The typeface is Commissioner (SIL OFL) and the icons are Lucide (ISC).

## Licence

The code is under the [MIT licence](LICENSE). The data in `data/` and `public/data/` is not: it comes from UNESCO and is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), so credit UNESCO and keep the same licence if you reuse it.

Inscribed is an independent project. It is not affiliated with or endorsed by UNESCO.
