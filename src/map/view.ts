import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as GLMap, LngLatLike } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import mlcontour from 'maplibre-contour';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PROVIDERS, surveyStyle } from './style';
interface Shot {
  zoom: number;
  pitch: number;
  bearing: number;
}
import type { Detail, Part, Site } from '../lib/data';
import type { MainView } from '../lib/views';
import type { Box, Cam } from '../lib/query';

maplibregl.setWorkerUrl(workerUrl);
export interface Readout {
  altitude: number;
  ground: number | null;
  lat: number;
  lon: number;
  zoom: number;
  bearing: number;
  mpp: number;
}
import { survey, type Ground } from './ground';
export type { Ground };
interface Handlers {
  select(id: number): void;
  hover(id: number | null, x?: number, y?: number): void;
  country(iso: string | null, chosen: boolean, x?: number, y?: number): void;
  phase(p: Phase): void;
  readout(r: Readout): void;
  panned(b: Box): void;
  tileError(): void;
  ready(): void;
  look(l: Look): void;
}
const COLORS = { c: '#9A4B0B', n: '#3F6B1F', m: '#74407A', g: '#1D5C9E', b: '#7D6500' };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
export type Phase = 'flying' | 'loading' | 'ready';
export interface Section {
  a: [number, number];
  b: [number, number];
  metres: number;
  heights: number[];
  pin: number | null;
}
export type Look = 'survey' | 'imagery';

function mark(cat: keyof typeof COLORS, danger: boolean): ImageData {
  const s = 48,
    k = document.createElement('canvas');
  k.width = k.height = s;
  const g = k.getContext('2d')!;
  g.translate(s / 2, s / 2);
  const shape = (r: number) => {
    g.beginPath();
    if (cat === 'c') g.rect(-r * 0.88, -r * 0.88, r * 1.76, r * 1.76);
    else if (cat === 'n') g.arc(0, 0, r, 0, 7);
    else if (cat === 'g') {
      g.moveTo(0, -r * 1.15);
      g.lineTo(r * 1.2, r * 0.95);
      g.lineTo(-r * 1.2, r * 0.95);
      g.closePath();
    } else if (cat === 'b') {
      g.arc(0, r * 0.65, r * 1.25, Math.PI, 0);
      g.closePath();
    } else {
      g.moveTo(0, -r * 1.25);
      g.lineTo(r * 1.25, 0);
      g.lineTo(0, r * 1.25);
      g.lineTo(-r * 1.25, 0);
      g.closePath();
    }
  };
  if (danger) {
    shape(17);
    g.fillStyle = '#fff';
    g.fill();
    g.lineWidth = 3.5;
    g.strokeStyle = '#B3261E';
    g.stroke();
  }
  shape(danger ? 9.5 : 12);
  g.fillStyle = COLORS[cat];
  g.fill();
  if (!danger) {
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.stroke();
  }
  return g.getImageData(0, 0, s, s);
}

export class MapView {
  map: GLMap;
  private loaded = false;
  private queue: (() => void)[] = [];
  private before: {
    center: LngLatLike;
    zoom: number;
    pitch: number;
    bearing: number;
    padding: maplibregl.PaddingOptions;
  } | null = null;
  private pad = { top: 0, bottom: 0, left: 0, right: 0 };
  /** Map tiles that failed in a row; one that loads clears it. */
  private failures = 0;
  private warned = false;
  private relief = false;
  private placed = false;
  private token = 0;
  look: Look = 'survey';
  down = false;

  constructor(
    el: HTMLElement,
    private on: Handlers,
    bottom = 0,
  ) {
    this.pad.bottom = bottom;
    const dem = new mlcontour.DemSource({
      url: PROVIDERS.dem,
      encoding: 'terrarium',
      maxzoom: 12,
      worker: true,
      cacheSize: 60,
    });
    dem.setupMaplibre(maplibregl as any);
    const contours = dem.contourProtocolUrl({
      thresholds: { 9: [200, 1000], 11: [100, 500], 12: [50, 250], 13: [20, 100], 15: [10, 50] },
      elevationKey: 'ele',
      levelKey: 'level',
      contourLayer: 'contours',
    });
    this.map = new maplibregl.Map({
      container: el,
      style: surveyStyle(contours),
      center: [18, 28],
      zoom: this.worldZoom(el),
      maxPitch: 80,
      attributionControl: { compact: true, customAttribution: [] },
      dragRotate: true,
      canvasContextAttributes: { antialias: devicePixelRatio < 1.5 },
      pixelRatio: Math.min(devicePixelRatio, 1.5),
      fadeDuration: 150,
      keyboard: true,
    });
    this.map.setPadding(this.pad);
    this.map.getCanvas().setAttribute('aria-label', 'Map of the places in the list.');
    const m = this.map;
    m.once('style.load', () => {
      for (const c of ['c', 'n', 'm', 'g', 'b'] as const)
        for (const d of [false, true]) m.addImage(`${c}${d ? '!' : ''}`, mark(c, d), { pixelRatio: 2 });
      m.addSource('sites', { type: 'geojson', data: EMPTY, promoteId: 'id' });
      m.addSource('parts', { type: 'geojson', data: EMPTY });
      m.addSource('ties', { type: 'geojson', data: EMPTY });
      m.addSource('focus', { type: 'geojson', data: EMPTY });
      m.addLayer({
        id: 'ties',
        type: 'line',
        source: 'ties',
        paint: { 'line-color': '#0B655D', 'line-width': 1.1, 'line-opacity': 0.75 },
      });
      m.addLayer({
        id: 'site-label',
        type: 'symbol',
        source: 'sites',
        minzoom: 5.5,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11.5,
          'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
          'text-radial-offset': 1.25,
          'text-max-width': 11,
        },
        paint: { 'text-color': '#17211F', 'text-halo-color': '#F3F5F4', 'text-halo-width': 1.6 },
      });
      m.addSource('trad', { type: 'geojson', data: EMPTY, promoteId: 'iso' });
      m.addLayer({
        id: 'trad',
        type: 'circle',
        source: 'trad',
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1.5,
            ['interpolate', ['linear'], ['sqrt', ['get', 'n']], 1, 4.5, 7, 11],
            4,
            ['interpolate', ['linear'], ['sqrt', ['get', 'n']], 1, 9, 7, 19],
          ],
          'circle-color': ['case', ['get', 'quiet'], '#fff', '#A3305F'],
          'circle-opacity': ['case', ['get', 'quiet'], 0.85, 1],
          'circle-stroke-color': ['case', ['get', 'quiet'], '#A3305F', '#fff'],
          'circle-stroke-width': 1.5,
        },
      });
      m.addLayer({
        id: 'trad-n',
        type: 'symbol',
        source: 'trad',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 1.5, 9, 4, 12],
          'text-padding': 0,
        },
        paint: { 'text-color': ['case', ['get', 'quiet'], '#8A2550', '#fff'] },
      });
      m.addLayer({
        id: 'sites',
        type: 'symbol',
        source: 'sites',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.3, 3, 0.46, 6, 0.8, 10, 1],
          'icon-allow-overlap': true,
          'icon-padding': 0,
          'symbol-sort-key': ['get', 'order'],
        },
        paint: { 'icon-opacity': 1 },
      });
      m.addSource('section', { type: 'geojson', data: EMPTY });
      m.addLayer({
        id: 'section-edge',
        type: 'line',
        source: 'section',
        paint: { 'line-color': '#fff', 'line-width': 9 },
      });
      m.addLayer({
        id: 'section',
        type: 'line',
        source: 'section',
        paint: { 'line-color': '#0B655D', 'line-width': 5 },
      });
      m.addLayer({
        id: 'part-label',
        type: 'symbol',
        source: 'parts',
        filter: ['get', 'on'],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': [0, 1],
          'text-anchor': 'top',
          'text-max-width': 14,
        },
        paint: { 'text-color': '#17211F', 'text-halo-color': '#F3F5F4', 'text-halo-width': 1.8 },
      });
      m.addLayer({
        id: 'parts',
        type: 'circle',
        source: 'parts',
        paint: {
          'circle-radius': ['case', ['get', 'on'], 7, 4],
          'circle-color': '#0B655D',
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 1.5,
          'circle-pitch-alignment': 'viewport',
        },
      });
      m.addLayer({
        id: 'focus',
        type: 'circle',
        source: 'focus',
        paint: {
          'circle-radius': 15,
          'circle-color': 'rgba(0,0,0,0)',
          'circle-stroke-color': '#0B655D',
          'circle-stroke-width': 2.5,
        },
      });
      this.loaded = true;
      this.queue.splice(0).forEach((f) => f());
      this.on.ready();
      if (el.clientWidth < 768)
        m.once('idle', () => {
          el.querySelector('details.maplibregl-ctrl-attrib')?.removeAttribute('open');
          el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
        });
      this.emit();
    });
    // The numbers don't need to change sixty times a second.
    let last = 0;
    m.on('move', () => {
      const n = performance.now();
      if (n - last > 90) {
        last = n;
        this.emit();
      }
    });
    m.on('moveend', () => this.emit());
    m.on('move', () => this.flip());
    m.on('moveend', (e: any) => {
      if (e.originalEvent && !this.down) this.on.panned(this.box());
    });
    m.on('sourcedata', (e: any) => {
      if (e.tile?.state !== 'loaded') return;
      if (e.sourceId === 'ground') this.relief = true;
      if (e.sourceId === 'v') this.failures = 0;
    });
    m.on('error', (e: any) => {
      if (e.sourceId !== 'v' || (this.failures += e.tile ? 1 : 4) < 4 || this.warned) return;
      this.warned = true;
      this.on.tileError();
    });
    m.on('mousemove', (e) => {
      if (this.down) return;
      const s = this.pick(e.point),
        t = s.length ? null : this.bubble(e.point);
      m.getCanvas().style.cursor = s.length || t ? 'pointer' : '';
      this.on.hover(s[0]?.id ?? null, e.point.x, e.point.y);
      this.on.country(t, false, e.point.x, e.point.y);
    });
    m.on('mouseout', () => {
      this.on.hover(null);
      this.on.country(null, false);
    });
    m.on('click', (e) => {
      if (this.down) return;
      const s = this.pick(e.point);
      if (!s.length) {
        const t = this.bubble(e.point);
        if (t) this.on.country(t, true);
        return;
      }
      // Several sites under one fingertip: move closer instead of guessing.
      if (s.length > 1 && s[1].d - s[0].d < 7 && m.getZoom() < 9)
        return this.go({ center: e.lngLat, zoom: Math.min(m.getZoom() + 2.5, 10) }, 900);
      this.on.select(s[0].id);
    });
  }
  private worldZoom(el: HTMLElement) {
    return Math.max(
      0.6,
      Math.log2(Math.min(el.clientWidth * 1.05, el.clientHeight - this.pad.bottom * 0.7) / 150),
    );
  }
  private when(f: () => void) {
    this.loaded ? f() : this.queue.push(f);
  }
  private pick(p: { x: number; y: number }) {
    if (!this.map.getLayer('sites')) return [];
    return this.map
      .queryRenderedFeatures(
        [
          [p.x - 14, p.y - 14],
          [p.x + 14, p.y + 14],
        ],
        { layers: ['sites'] },
      )
      .map((f) => {
        const q = this.map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
        return { id: f.id as number, d: Math.hypot(q.x - p.x, q.y - p.y) };
      })
      .sort((a, b) => a.d - b.d);
  }
  private bubble(p: { x: number; y: number }): string | null {
    return this.map.getLayer('trad')
      ? ((this.map.queryRenderedFeatures([p.x, p.y], { layers: ['trad'] })[0]?.properties.iso as string) ??
          null)
      : null;
  }
  private go(o: maplibregl.EaseToOptions, ms: number) {
    reduced()
      ? this.map.jumpTo({ ...o, padding: this.pad })
      : this.map.easeTo({ ...o, padding: this.pad, duration: ms });
  }
  private mpp() {
    return (
      (40075016.7 * Math.cos((this.map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** this.map.getZoom())
    );
  }
  private emit() {
    const m = this.map,
      c = m.getCenter(),
      h = m.getContainer().clientHeight,
      mpp = this.mpp();
    const altitude =
      (h / 2 / Math.tan(((36.87 / 2) * Math.PI) / 180)) * mpp * Math.cos((m.getPitch() * Math.PI) / 180);
    this.on.readout({
      altitude,
      ground: this.down && this.relief ? m.queryTerrainElevation(c) : null,
      lat: c.lat,
      lon: c.lng,
      zoom: m.getZoom(),
      bearing: m.getBearing(),
      mpp,
    });
  }
  box(): Box {
    const b = this.map.getBounds(),
      w = b.getWest(),
      e = b.getEast(),
      wrap = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
    return e - w >= 360
      ? [-180, b.getSouth(), 180, b.getNorth()]
      : [wrap(w), b.getSouth(), wrap(e), b.getNorth()];
  }
  padding(p: Partial<typeof this.pad>) {
    this.pad = { ...this.pad, ...p };
  }
  private narrow() {
    return this.map.getContainer().clientWidth < 768;
  }

  show(sites: Site[], spot: (s: Site) => [number, number] | null) {
    this.when(() =>
      (this.map.getSource('sites') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: sites
          .filter((s) => s.lon !== null)
          .map((s) => ({
            type: 'Feature',
            id: s.id,
            geometry: { type: 'Point', coordinates: spot(s)! },
            properties: {
              id: s.id,
              name: s.name,
              icon: s.cat + (s.danger ? '!' : ''),
              order: s.danger ? 2 : s.cat === 'c' ? 0 : 1,
            },
          })),
      }),
    );
  }
  /** Traditions belong to countries, not to a spot, so each country gets one counted marker. */
  bubbles(list: { iso: string; at: [number, number]; n: number; label: string }[], quiet = false) {
    this.when(() =>
      (this.map.getSource('trad') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: list.map(({ iso, at, n, label }) => ({
          type: 'Feature',
          properties: { iso, n, label, quiet },
          geometry: { type: 'Point', coordinates: at },
        })),
      }),
    );
  }
  around(pts: [number, number][]) {
    if (pts.length) this.when(() => !this.down && this.frame(pts, 4.2));
  }
  fit(sites: Site[], spot: (s: Site) => [number, number] | null) {
    this.when(() => {
      const pts = sites.map(spot).filter((p) => p !== null);
      if (!pts.length) return;
      this.frame(pts, 7.5);
    });
  }
  private frame(pts: [number, number][], maxZoom: number) {
    // choose the shorter way round the date line
    const lons = pts.map((p) => p[0]),
      shifted = lons.map((l) => (l < 0 ? l + 360 : l));
    const span = (a: number[]) => Math.max(...a) - Math.min(...a);
    const use = span(shifted) < span(lons) ? shifted : lons;
    if (span(use) > 150) return this.world(use.reduce((a, b) => a + b, 0) / use.length);
    const lats = pts.map((p) => p[1]);
    // the camera's own padding already accounts for the bottom sheet, so only margins are added here
    const n = this.narrow();
    this.map.setPadding(this.pad);
    this.map.fitBounds(
      [
        [Math.min(...use), Math.min(...lats)],
        [Math.max(...use), Math.max(...lats)],
      ],
      {
        padding: n
          ? { top: 36, bottom: 28, left: 28, right: 28 }
          : { top: 80, bottom: 118, left: 60, right: 80 },
        maxZoom,
        duration: reduced() ? 0 : 750,
        pitch: 0,
        bearing: 0,
      },
    );
  }
  world(lon = 18) {
    this.when(() =>
      this.go(
        { center: [lon, 24], zoom: this.worldZoom(this.map.getContainer()), pitch: 0, bearing: 0 },
        1200,
      ),
    );
  }
  hover(s: Site | null) {
    this.when(() =>
      (this.map.getSource('focus') as GeoJSONSource).setData(
        s && s.lon !== null ? ({ type: 'Point', coordinates: [s.lon, s.lat!] } as any) : EMPTY,
      ),
    );
  }

  /** Dim everything else and tie every part of a multi-part site together. */
  select(s: Site | null, parts: Part[] = [], move = true) {
    this.when(() => {
      const m = this.map;
      const multi = parts.length > 1;
      m.setPaintProperty(
        'sites',
        'icon-opacity',
        s ? ['case', ['==', ['id'], s.id], multi ? 0 : 1, 0.28] : 1,
      );
      m.setPaintProperty('site-label', 'text-opacity', s ? ['case', ['==', ['id'], s.id], 1, 0] : 1);
      this.part(multi ? parts : [], -1);
      const hub = s && s.lon !== null ? [s.lon, s.lat!] : null;
      (m.getSource('ties') as GeoJSONSource).setData(
        multi && hub && parts.length <= 12
          ? {
              type: 'FeatureCollection',
              features: parts.map((p) => {
                let x = p[0];
                if (x - hub[0] > 180) x -= 360;
                else if (hub[0] - x > 180) x += 360;
                return {
                  type: 'Feature',
                  properties: {},
                  geometry: { type: 'LineString', coordinates: arc(hub as [number, number], [x, p[1]]) },
                };
              }),
            }
          : EMPTY,
      );
      this.hover(multi ? null : s);
      if (s) this.placed = true;
      if (s) this.warm();
      if (!move || !s || this.down) return;
      if (multi)
        this.frame(
          parts.map((p) => [p[0], p[1]]),
          11,
        );
      else if (hub) this.go({ center: hub as [number, number], zoom: Math.max(m.getZoom(), 5.5) }, 1000);
    });
  }
  part(parts: Part[], on: number) {
    this.when(() =>
      (this.map.getSource('parts') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: parts.map((p, i) => ({
          type: 'Feature',
          properties: { on: i === on, name: p[2] },
          geometry: { type: 'Point', coordinates: [p[0], p[1]] },
        })),
      }),
    );
  }
  centre(lon: number, lat: number) {
    this.go({ center: [lon, lat], zoom: Math.max(this.map.getZoom(), 12) }, 1200);
  }

  private depth = new Map<string, Promise<number>>();
  private deepest(kind: 'dem' | 'imagery', lon: number, lat: number) {
    const k = `${kind}${lon.toFixed(3)},${lat.toFixed(3)}`;
    let p = this.depth.get(k);
    if (!p) {
      p = this.probe(kind, lon, lat);
      this.depth.set(k, p);
      // A network failure says nothing about the place, so ask again next time.
      p.catch(() => this.depth.delete(k));
    }
    return p;
  }
  /** How bright the ground is here, from the same tile, so pale desert isn't shown as white. */
  private async expose(res: Response) {
    try {
      const b = await createImageBitmap(await res.blob()),
        k = document.createElement('canvas');
      k.width = k.height = 16;
      const g = k.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(b, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data;
      let t = 0;
      for (let i = 0; i < d.length; i += 4) t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      return t / (d.length / 4) / 255;
    } catch {
      return 0.4;
    }
  }
  private light = new Map<string, number>();
  private async probe(kind: 'dem' | 'imagery', lon: number, lat: number) {
    for (const z of [15, 13]) {
      const n = 2 ** z,
        x = Math.floor(((lon + 180) / 360) * n),
        r = (lat * Math.PI) / 180,
        y = Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n);
      const res = await fetch(
        PROVIDERS[kind].replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)),
        { signal: AbortSignal.timeout(12000) },
      );
      if (res.ok) {
        if (kind === 'imagery') this.light.set(`${lon.toFixed(3)},${lat.toFixed(3)}`, await this.expose(res));
        return z;
      }
    }
    return 12;
  }
  shot(s: Site, d: Detail | null): Shot {
    const h = this.map.getContainer().clientHeight,
      lat = (s.lat! * Math.PI) / 180,
      single = s.parts <= 1;
    const side = single && d?.ha ? Math.sqrt(d.ha * 1e4) : s.cat === 'c' ? 700 : s.parts > 1 ? 4500 : 9000;
    const mpp = Math.max(side, 380) / (h * 0.5),
      zoom = Math.log2((40075016.7 * Math.cos(lat)) / (512 * mpp));
    return s.cat === 'c'
      ? { zoom: Math.max(13.4, Math.min(16.2, zoom)), pitch: 60, bearing: 340 }
      : { zoom: Math.max(10.4, Math.min(13.4, zoom)), pitch: 70, bearing: 20 };
  }
  setLook(l: Look) {
    if (this.look !== l && this.down && !this.map.isMoving()) {
      this.on.phase('loading');
      this.map.once('idle', () => this.down && this.on.phase('ready'));
    }
    this.look = l;
    this.on.look(l);
    const m = this.map,
      on = this.down && l === 'imagery';
    m.setLayoutProperty('imagery', 'visibility', on ? 'visible' : 'none');
    m.setPaintProperty('contour', 'line-color', on ? '#FFFFFF' : '#7F7362');
    m.setFilter(
      'contour',
      on ? ['all', ['==', ['get', 'level'], 1], ['>', ['get', 'ele'], 0]] : ['>', ['get', 'ele'], 0],
    );
    m.setPaintProperty(
      'contour',
      'line-opacity',
      on ? 0.34 : ['interpolate', ['linear'], ['zoom'], 9, 0, 10.5, 0.5],
    );
    for (const [id, ink] of [
      ['peak', '#5A5044'],
      ['town', '#52605C'],
      ['sea-label', '#4C7079'],
      ['state', '#6C7A75'],
    ]) {
      m.setPaintProperty(id, 'text-color', on ? '#FFFFFF' : ink);
      m.setPaintProperty(
        id,
        'text-halo-color',
        on ? 'rgba(12,20,18,.8)' : id === 'sea-label' ? '#B7CCD0' : '#ECEFEA',
      );
    }
    for (const id of ['road', 'road-edge', 'river', 'shore', 'path', 'contour-label'])
      m.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible');
  }
  /** Place names only around the pin; the far distance would otherwise fill with villages. */
  private near(c: [number, number] | null, zoom = 0) {
    const m = this.map;
    if (!this.names) this.names = { town: m.getFilter('town'), peak: m.getFilter('peak') };
    const r = c
      ? ((40075016.7 * Math.cos((c[1] * Math.PI) / 180)) / (512 * 2 ** zoom)) *
        m.getContainer().clientHeight *
        0.4
      : 0;
    for (const id of ['town', 'peak'] as const)
      m.setFilter(
        id,
        c
          ? (['all', this.names[id], ['<', ['distance', { type: 'Point', coordinates: c }], r]] as any)
          : (this.names[id] as any),
      );
  }
  private warmed = false;
  /** Compile the terrain shaders while the map is still, so the first descent doesn't stop to do it. */
  private warm() {
    if (this.warmed) return;
    const m = this.map;
    m.once('idle', () =>
      setTimeout(() => {
        if (this.warmed || this.down || m.isMoving()) return;
        this.warmed = true;
        m.setTerrain({ source: 'ground', exaggeration: 0.001 });
        let n = 0;
        const step = () => {
          if (this.down) return;
          if (++n < 3) {
            m.once('render', step);
            m.triggerRepaint();
          } else m.setTerrain(null);
        };
        m.once('render', step);
        m.triggerRepaint();
      }, 250),
    );
  }
  private names: { town: any; peak: any } | null = null;
  cam(): Cam {
    const m = this.map,
      c = m.getCenter();
    return [c.lng, c.lat, m.getZoom(), m.getPitch(), m.getBearing()];
  }
  private stake: maplibregl.Marker | null = null;
  private plant(c: [number, number] | null, label = '') {
    this.stake?.remove();
    this.stake = null;
    if (!c) return;
    const e = document.createElement('div');
    e.className = 'stake';
    const t = document.createElement('span');
    t.textContent = label;
    e.append(t);
    e.setAttribute('aria-hidden', 'true');
    this.stake = new maplibregl.Marker({ element: e, anchor: 'bottom', opacityWhenCovered: '0.85' })
      .setLngLat(c)
      .addTo(this.map);
  }
  /** Keep the pin's name on the screen when the pin stands near the right edge. */
  private flip() {
    if (!this.stake) return;
    const e = this.stake.getElement(),
      x = this.map.project(this.stake.getLngLat()).x;
    const w = (e.firstElementChild as HTMLElement).offsetWidth,
      all = this.map.getContainer().clientWidth;
    // On a narrow screen the label may fit on neither side; then it sits across the pin.
    e.classList.toggle('flip', x + w > all - 8 && x - w > 8);
    e.classList.toggle('mid', x + w > all - 8 && x - w <= 8);
  }
  /** Phones are taller than wide, so the same view needs a step back. */
  /** Room for the cards and buttons that sit over the picture, so the pin lands in what is left. */
  private room(cutting = false) {
    const c = this.map.getContainer(),
      low = c.clientHeight <= 520,
      small = c.clientWidth < 768;
    return {
      top: low || (small && cutting) ? 70 : small ? 190 : 0,
      left: 0,
      right: low && cutting ? c.clientWidth * 0.46 : 0,
      bottom: cutting && !low && small ? 300 : 0,
    };
  }
  private back() {
    const c = this.map.getContainer();
    return c.clientWidth < 600 ? 0.7 : c.clientHeight < 480 ? 0.5 : 0;
  }
  /** Terrain and imagery at the finest level that exists here. */
  private lay3d(c: [number, number], dz: number, iz: number) {
    const m = this.map;
    m.setTerrain(null);
    m.removeSource('ground');
    m.addSource('ground', {
      type: 'raster-dem',
      tiles: [PROVIDERS.dem],
      encoding: 'terrarium',
      tileSize: 512,
      maxzoom: dz,
    });
    m.setTerrain({ source: 'ground', exaggeration: 1 });
    (m.getSource('img') as any).maxzoom = iz;
    // Imagery is only convincing while it is close to its native resolution.
    const lum = this.light.get(`${c[0].toFixed(3)},${c[1].toFixed(3)}`) ?? 0.4,
      hot = Math.max(0, Math.min(1, (lum - 0.45) / 0.3));
    m.setPaintProperty('imagery', 'raster-brightness-max', 1 - 0.2 * hot);
    m.setPaintProperty('imagery', 'raster-brightness-min', 0.1 * (1 - hot));
    m.setPaintProperty('imagery', 'raster-contrast', -0.06 + 0.24 * hot);
  }
  /** One continuous move from wherever the map is to the ground at the site. */
  async descend(
    s: Site,
    d: Detail | null,
    at?: { lon: number; lat: number; name: string },
    want: '' | Look = '',
    from: Cam | null = null,
    main: MainView | null = null,
  ): Promise<Ground | null> {
    if (s.lon === null) return null;
    const run = ++this.token,
      m = this.map;
    await new Promise<void>((r) => this.when(r));
    if (run !== this.token) return null;
    if (!this.down)
      this.before = {
        center: m.getCenter(),
        zoom: m.getZoom(),
        pitch: m.getPitch(),
        bearing: m.getBearing(),
        padding: { ...this.pad },
      };
    // Opened from a link: come back up to the site, not to the whole globe.
    const linked = !this.placed;
    if (!this.placed && this.before) this.before = { ...this.before, center: [s.lon, s.lat!], zoom: 5.5 };
    this.placed = true;
    this.relief = false;
    this.down = true;
    this.on.phase('flying');
    this.section(null);
    const shot = main
        ? { zoom: main.cam[2] - this.back(), pitch: main.cam[3], bearing: main.cam[4] }
        : at
          ? this.shot({ ...s, id: -1, parts: 2 }, d)
          : this.shot(s, d),
      c: [number, number] = main ? [main.cam[0], main.cam[1]] : at ? [at.lon, at.lat] : [s.lon, s.lat!];
    this.plant(c, main?.name || at?.name || s.name);
    const deepest = Promise.all([
      this.deepest('dem', c[0], c[1]).catch(() => 12),
      this.deepest('imagery', c[0], c[1]).catch(() => 12),
    ]);
    // On a slow connection, set off with what is always there and sharpen after landing.
    const known = await Promise.race([deepest, new Promise<null>((r) => setTimeout(() => r(null), 500))]);
    if (run !== this.token) return null;
    const [dz, iz] = known ?? [12, 12];
    this.lay3d(c, dz, iz);
    m.setLayoutProperty('building-3d', 'visibility', main?.bare ? 'none' : 'visible');
    this.near(c, shot.zoom);
    this.setLook(
      want ||
        main?.look ||
        (shot.zoom - iz <= 2 && (s.cat !== 'c' || iz >= 15 || shot.zoom < 14.5) ? 'imagery' : 'survey'),
    );
    m.setLayoutProperty('sites', 'visibility', 'none');
    m.setLayoutProperty('site-label', 'visibility', 'none');
    m.setLayoutProperty('focus', 'visibility', 'none');
    m.setLayoutProperty('trad', 'visibility', 'none');
    m.setLayoutProperty('trad-n', 'visibility', 'none');
    m.setLayoutProperty('ties', 'visibility', 'none');
    m.setLayoutProperty('parts', 'visibility', 'none');
    // Contours are drawn on this device; leave them until the camera lands.
    for (const id of ['contour', 'contour-label']) m.setLayoutProperty(id, 'visibility', 'none');
    const cam = {
      center: from ? ([from[0], from[1]] as [number, number]) : c,
      zoom: from?.[2] ?? shot.zoom,
      pitch: from?.[3] ?? shot.pitch,
      bearing: from?.[4] ?? shot.bearing,
      padding: this.room(),
    };
    // A shared link starts above the place; only a choice made on the globe earns the whole flight.
    if (linked && !reduced()) m.jumpTo({ ...cam, zoom: cam.zoom - 3.5, pitch: 20 });
    if (reduced()) m.jumpTo(cam);
    else
      m.flyTo({
        ...cam,
        duration: linked ? 1600 : Math.min(3200, 1500 + 160 * Math.max(0, cam.zoom - m.getZoom())),
        curve: 1.35,
        essential: true,
      });
    this.fine = iz;
    const facts = survey((m.getSource('v') as any)?.tiles?.[0], c[0], c[1], s.cat !== 'c' && s.cat !== 'm');
    await this.settled();
    if (!known) {
      const [d2, i2] = await deepest;
      if (run !== this.token) return null;
      if (d2 > dz || i2 > iz) {
        this.lay3d(c, Math.max(d2, dz), Math.max(i2, iz));
        this.fine = Math.max(i2, iz);
        await this.settled();
      }
    }
    const g = await facts;
    if (run !== this.token) return null;
    this.on.phase('ready');
    return g;
  }
  /** Ready when everything has drawn, or a few seconds after landing if only the far distance is still loading. */
  private settled() {
    return new Promise<void>((r) => {
      const m = this.map,
        t0 = performance.now();
      let landed = 0,
        idle = false;
      const mark = () => (idle = true);
      const land = () => {
        if (!this.down) return;
        this.on.phase('loading');
        m.setLayoutProperty('contour', 'visibility', 'visible');
        if (this.look === 'survey') m.setLayoutProperty('contour-label', 'visibility', 'visible');
      };
      const tick = setInterval(() => {
        const now = performance.now();
        if (!landed && !m.isMoving()) {
          landed = now;
          land();
          m.once('idle', mark);
        }
        if (idle || (landed && now - landed > 3000 && this.relief) || now - t0 > 16000) {
          clearInterval(tick);
          m.off('idle', mark);
          r();
        }
      }, 120);
    });
  }
  ascend() {
    this.token++;
    if (!this.down) return;
    const m = this.map;
    this.down = false;
    this.plant(null);
    this.section(null);
    m.stop();
    this.near(null);
    this.setLook('survey');
    m.setLayoutProperty('contour', 'visibility', 'visible');
    m.setLayoutProperty('building-3d', 'visibility', 'visible');
    m.setTerrain(null);
    for (const id of ['sites', 'site-label', 'focus', 'ties', 'parts', 'trad', 'trad-n'])
      m.setLayoutProperty(id, 'visibility', 'visible');
    const b = this.before;
    this.before = null;
    if (!b) return;
    if (reduced()) m.jumpTo(b);
    else m.flyTo({ ...b, duration: 1500, curve: 1.3 });
  }
  private ends: maplibregl.Marker[] = [];
  private onsection: ((s: Section) => void) | null = null;
  /** Cut a measured section across the current view. Both ends can be dragged. */
  section(done: ((s: Section) => void) | null) {
    this.ends.splice(0).forEach((e) => e.remove());
    this.onsection = done;
    const m = this.map;
    const low = m.getContainer().clientHeight <= 520;
    if ((this.narrow() || low) && this.down) m.jumpTo({ padding: this.room(!!done) });
    if (!done) {
      (m.getSource('section') as GeoJSONSource | undefined)?.setData(EMPTY);
      return;
    }
    // On a phone held sideways the chart takes the right half.
    const w = m.getContainer().clientWidth * (low ? 0.54 : 1),
      h = m.getContainer().clientHeight,
      n = this.narrow();
    // Run the line through the pin when it is on screen, so the section is of the place itself.
    const p = this.stake ? m.project(this.stake.getLngLat()) : null,
      on = p && p.x > w * 0.25 && p.x < w * 0.75 && p.y > h * 0.25 && p.y < h * 0.7,
      cx = on ? p.x : w / 2,
      cy = on ? p.y : h / 2,
      reach = w * (n ? 0.27 : 0.26);
    this.through = !!on;
    [
      [cx - reach, 'A'],
      [cx + reach, 'B'],
    ].forEach(([x, t]) => {
      const e = document.createElement('div');
      e.className = 'end';
      e.textContent = t as string;
      const k = new maplibregl.Marker({ element: e, draggable: true, opacityWhenCovered: '1' })
        .setLngLat(this.lay(cx, cy, x as number))
        .addTo(m);
      k.on('drag', () => this.cut());
      this.ends.push(k);
      this.steer(e, k);
    });
    this.clear();
    this.cut();
  }
  private through = false;
  fine = 15;
  /** Pull both ends in along the line until they are clear of the panels. */
  private clear() {
    const m = this.map,
      low = m.getContainer().clientHeight <= 520,
      w = m.getContainer().clientWidth * (low ? 0.54 : 1),
      h = m.getContainer().clientHeight,
      foot = h - (low ? 80 : this.narrow() ? 362 : 275),
      ok = (e: maplibregl.Marker) => {
        const p = m.project(e.getLngLat());
        return p.x > 20 && p.x < w - 20 && p.y > (low ? 90 : 76) && p.y < foot;
      };
    for (let i = 0; i < 14 && !this.ends.every(ok); i++) {
      const [a, b] = this.ends.map((e) => e.getLngLat()),
        x = (a.lng + b.lng) / 2,
        y = (a.lat + b.lat) / 2;
      [a, b].forEach((v, k) => this.ends[k].setLngLat([x + (v.lng - x) * 0.88, y + (v.lat - y) * 0.88]));
    }
  }
  /** Ground under a screen point, mirrored through the pin so both ends stay in line with it. */
  private lay(cx: number, cy: number, x: number): [number, number] {
    const m = this.map,
      s = this.through ? this.stake!.getLngLat() : m.unproject([cx, cy]),
      r = Math.abs(x - cx),
      a = m.unproject([cx - r, cy]),
      b = m.unproject([cx + r, cy]);
    const dx = (b.lng - a.lng) / 2,
      dy = (b.lat - a.lat) / 2,
      k = x < cx ? -1 : 1;
    return [s.lng + k * dx, s.lat + k * dy];
  }
  /** Arrow keys move an end across the screen, for people who can't drag. */
  private steer(el: HTMLElement, k: maplibregl.Marker) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `Section end ${el.textContent}. Arrow keys move it.`);
    el.addEventListener('keydown', (e) => {
      const d = (
        { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] } as Record<
          string,
          number[]
        >
      )[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      const p = this.map.project(k.getLngLat());
      k.setLngLat(this.map.unproject([p.x + d[0], p.y + d[1]]));
      this.cut();
    });
  }
  cut(step = 0) {
    if (this.ends.length < 2 || !this.onsection) return;
    const m = this.map;
    if (step) {
      const [p, q] = this.ends.map((e) => e.getLngLat()),
        cx = (p.lng + q.lng) / 2,
        cy = (p.lat + q.lat) / 2,
        k = Math.cos((cy * Math.PI) / 180),
        r = (-step * Math.PI) / 180;
      [p, q].forEach((v, i) => {
        const x = (v.lng - cx) * k,
          y = v.lat - cy;
        this.ends[i].setLngLat([
          cx + (x * Math.cos(r) - y * Math.sin(r)) / k,
          cy + x * Math.sin(r) + y * Math.cos(r),
        ]);
      });
    }
    if (step) this.clear();
    const [a, b] = this.ends.map((e) => e.getLngLat().toArray() as [number, number]),
      heights: number[] = [],
      line: [number, number][] = [];
    for (let i = 0; i <= 160; i++) {
      const c: [number, number] = [a[0] + ((b[0] - a[0]) * i) / 160, a[1] + ((b[1] - a[1]) * i) / 160];
      line.push(c);
      heights.push(m.queryTerrainElevation(c) ?? 0);
    }
    (m.getSource('section') as GeoJSONSource).setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: line },
    });
    /** How far along the line a spot is, if it lies close to it. */
    const along = (lng: number, lat: number, tolerance: number) => {
      const kx = Math.cos((lat * Math.PI) / 180),
        ux = (b[0] - a[0]) * kx,
        uy = b[1] - a[1],
        vx = (lng - a[0]) * kx,
        vy = lat - a[1],
        q = ux * ux + uy * uy,
        t = q ? (ux * vx + uy * vy) / q : -1,
        off = Math.abs(ux * vy - uy * vx) / (q || 1);
      return t > 0 && t < 1 && off < tolerance ? t : null;
    };
    const s = this.stake?.getLngLat(),
      pin = s ? along(s.lng, s.lat, 0.03) : null;
    this.onsection({
      a,
      b,
      pin,
      metres: new maplibregl.LngLat(...a).distanceTo(new maplibregl.LngLat(...b)),
      heights,
    });
  }
  turn(deg: number) {
    this.map.easeTo({ bearing: this.map.getBearing() + deg, duration: reduced() ? 0 : 450 });
  }
  tilt(deg: number) {
    this.map.easeTo({
      pitch: Math.max(0, Math.min(80, this.map.getPitch() + deg)),
      duration: reduced() ? 0 : 350,
    });
  }
  zoom(d: number) {
    this.map.easeTo({ zoom: this.map.getZoom() + d, duration: reduced() ? 0 : 300 });
  }
  circle() {
    // A long turn is exactly what reduced motion asks to avoid; step a quarter round instead.
    if (reduced()) return this.turn(90);
    const b = this.map.getBearing();
    this.map.easeTo({ bearing: b + 179.9, duration: 11000, easing: (t) => t });
    this.map.once('moveend', () => {
      if (this.down && Math.abs(((this.map.getBearing() - b + 540) % 360) - 180) > 178)
        this.map.easeTo({ bearing: b + 359.9, duration: 11000, easing: (t) => t });
    });
  }
  resize() {
    this.map.resize();
  }
  destroy() {
    this.map.remove();
  }
}
/** Great-circle points, so ties follow the globe. */
function arc(a: [number, number], b: [number, number]): [number, number][] {
  const r = Math.PI / 180,
    v = ([x, y]: number[]) => [
      Math.cos(y * r) * Math.cos(x * r),
      Math.cos(y * r) * Math.sin(x * r),
      Math.sin(y * r),
    ];
  const p = v(a),
    q = v(b),
    w = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]));
  if (w < 0.02) return [a, b];
  const n = Math.ceil(w / 0.05),
    out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = Math.sin((1 - t) * w) / Math.sin(w),
      u = Math.sin(t * w) / Math.sin(w),
      c = p.map((k, j) => k * s + q[j] * u);
    let x = Math.atan2(c[1], c[0]) / r;
    const prev = out.at(-1)?.[0] ?? a[0];
    while (x - prev > 180) x -= 360;
    while (prev - x > 180) x += 360;
    out.push([x, Math.asin(c[2]) / r]);
  }
  return out;
}
