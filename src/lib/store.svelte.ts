import { tick } from 'svelte';
import { saved } from './saved.svelte';
import {
  COLLS,
  collOf,
  joinAll,
  km,
  loadIndex,
  loadMore,
  loadWords,
  type Coll,
  type Index,
  type Site,
  type Words,
} from './data';
import type { Lens } from './land';
import {
  EMPTY,
  named,
  needs,
  parse,
  run,
  serialise,
  terms,
  type Cam,
  type Filters,
  type Route,
} from './query';

export type Sort = 'name' | 'new' | 'old' | 'high' | 'near';
class Store {
  ix = $state.raw<Index | null>(null);
  error = $state(false);
  notice = $state('');
  f = $state<Filters>({ ...EMPTY });
  site = $state<number | null>(null);
  view = $state<'' | '3d'>('');
  /** null is the first view of a place, 0 is UNESCO's own point, and 1 up are its parts. */
  part = $state<number | null>(null);
  versus = $state<number | null>(null);
  lookAs = $state<'' | 'survey' | 'imagery'>('');
  /** A viewpoint carried by a shared link; used once, then forgotten. */
  cam: Cam | null = null;
  lens = $state<Lens>('');
  regional = $state.raw<Record<string, [number, number, number][]>>({});
  sort = $state<Sort>('name');
  /** Height at each place, and where the visitor is; both only once a sort needs them. */
  private heights = $state.raw<Map<number, number> | null>(null);
  private here = $state.raw<[number, number] | null>(null);
  private sorting = 0;
  async arrange(sort: Sort) {
    // Heights and a location can take seconds; a later choice must not be undone by an earlier one.
    const run = ++this.sorting;
    try {
      if (sort === 'high' && !this.heights) {
        const all = await Promise.all(
          ['w', 'g', 'b'].map(async (c) => {
            const r = await fetch(`./data/land-${c}.json`);
            if (!r.ok) throw new Error('land');
            return (await r.json()).sites as number[][];
          }),
        );
        this.heights = new Map(all.flat().flatMap((r) => (r[4] < 0 ? [] : [[r[0], r[1]]])));
      }
      if (sort === 'near' && !this.here)
        this.here = await new Promise<[number, number]>((yes, no) =>
          navigator.geolocation.getCurrentPosition((p) => yes([p.coords.longitude, p.coords.latitude]), no, {
            timeout: 15000,
            maximumAge: 6e5,
          }),
        );
      if (run === this.sorting) this.sort = sort;
    } catch {
      if (run !== this.sorting) return;
      this.notice =
        sort === 'near'
          ? "Your location isn't available, so places can't be sorted by distance. You can choose a country instead."
          : "The heights didn't load. Check your connection and try again.";
      const was = this.sort;
      // Let the menu show the refused choice for a moment, so putting it back is noticed.
      this.sort = sort;
      await tick();
      this.sort = was;
    }
  }
  /** What the current order is about, shown beside each place. */
  measure(s: Site): string {
    if (this.sort === 'high') {
      const h = this.heights?.get(s.id);
      return h === undefined ? '' : `${(Math.round(h / 10) * 10).toLocaleString('en')} m`;
    }
    if (this.sort === 'near' && this.here && s.lon !== null)
      return `${Math.round(km(...this.here, s.lon, s.lat!)).toLocaleString('en')} km`;
    return String(s.year);
  }
  hover = $state<number | null>(null);

  results = $derived.by<Site[]>(() => {
    if (!this.ix) return [];
    let r = run(this.ix, this.f, undefined, this.body);
    // Places named for the search come before places that only mention it.
    const words = terms(this.f.q);
    if (words.length && this.sort === 'name')
      r = [...r.filter((s) => named(s, words)), ...r.filter((s) => !named(s, words))];
    if (this.sort === 'name') return r;
    if (this.sort === 'high' || this.sort === 'near') {
      const here = this.here,
        v = (s: Site) =>
          this.sort === 'high'
            ? -(this.heights?.get(s.id) ?? -1e5)
            : here && s.lon !== null
              ? km(...here, s.lon, s.lat!)
              : 1e6;
      return r
        .map((s) => ({ s, v: v(s) }))
        .sort((a, b) => a.v - b.v)
        .map((x) => x.s);
    }
    const d = this.sort === 'new' ? -1 : 1;
    return [...r].sort((a, b) => d * (a.year - b.year) || a.name.localeCompare(b.name));
  });
  /** Lists that were asked for but haven't arrived. */
  waiting = $derived(this.ix ? this.f.colls.filter((c) => !this.ix!.has.includes(c)) : []);
  /** What the shown things are called, in the right number. */
  count(sites: Site[], short = false) {
    const say = (n: number, a: string, b: string) => `${n.toLocaleString('en')} ${n === 1 ? a : b}`,
      c = this.f.colls;
    if (c.length === 1)
      return short && c[0] === 'w'
        ? say(sites.length, 'site', 'sites')
        : say(sites.length, COLLS[c[0]].one, COLLS[c[0]].many);
    const t = sites.filter((s) => s.coll === 't').length,
      p = say(sites.length - t, 'place', 'places');
    if (t && t === sites.length) return say(t, 'tradition', 'traditions');
    return c.includes('t') && t ? `${p} and ${say(t, 'tradition', 'traditions')}` : p;
  }
  /** Showing exactly what has been saved in this browser. */
  mine = $derived(
    !!this.f.pick?.length &&
      this.f.pick.length === saved.ids.length &&
      this.f.pick.every((i) => saved.ids.includes(i)),
  );
  showSaved() {
    this.lens = '';
    this.set({ ...EMPTY, pick: [...saved.ids], colls: [...new Set(saved.ids.map(collOf))] });
  }
  selected = $derived(this.ix && this.site !== null ? (this.ix.byId.get(this.site) ?? null) : null);
  active = $derived(
    !!(
      this.f.q ||
      this.f.country ||
      this.f.cats.length ||
      this.f.danger ||
      this.f.from ||
      this.f.to ||
      this.f.box ||
      this.f.pick?.length
    ),
  );

  async start() {
    this.error = false;
    try {
      this.ix = await loadIndex();
    } catch {
      this.error = true;
      return;
    }
    await this.read(true);
    addEventListener('popstate', () => this.read(false));
  }
  private asking = new Map<Coll, Promise<any[][]>>();
  /** Fetches lists the first time somebody wants them, and adds those that arrive together in one step. */
  async need(colls: Coll[]) {
    const want = colls.filter((c) => !this.ix!.has.includes(c));
    if (!want.length) return;
    const got = await Promise.allSettled(
      want.map((c) => {
        let p = this.asking.get(c);
        if (!p) {
          p = loadMore(c, this.ix!.stamp);
          this.asking.set(c, p);
          p.catch(() => this.asking.delete(c));
        }
        return p;
      }),
    );
    const add = got.flatMap((r, i): [Coll, any[][]][] =>
      r.status === 'fulfilled' && !this.ix!.has.includes(want[i]) ? [[want[i], r.value]] : [],
    );
    if (add.length) this.ix = joinAll(this.ix!, add);
    if (got.some((r) => r.status === 'rejected')) throw new Error('a list did not load');
  }
  /** Counts deliberate moves, so an answer that arrives late can't undo a newer one. */
  private moves = 0;
  /** Words from every description, fetched the first time somebody searches. */
  body = $state.raw<Words | null>(null);
  searching = $state(false);
  private deep: Promise<void> | null = null;
  prepare() {
    const lists = this.need(Object.keys(COLLS) as Coll[]).catch(() => {});
    this.deep ??= loadWords().then(
      (m) => {
        this.body = m;
      },
      () => {
        this.deep = null;
      },
    );
    return Promise.all([lists, this.deep]);
  }
  private seek() {
    if (!this.f.q || (this.body && this.ix!.has.length === 4)) return;
    this.searching = true;
    this.prepare().finally(() => (this.searching = false));
  }
  private missed(colls: Coll[]) {
    const lost = colls.filter((c) => !this.ix!.has.includes(c));
    this.notice = `The ${lost.map((c) => COLLS[c].many).join(' and ')} didn't load. Reload the page and try again.`;
    const keep = this.f.colls.filter((c) => !lost.includes(c));
    this.f = { ...this.f, colls: keep.length ? keep : ['w'] };
    this.write(true);
  }
  toggle(c: Coll) {
    const on = this.f.colls,
      next = (Object.keys(COLLS) as Coll[]).filter((k) => (k === c ? !on.includes(c) : on.includes(k)));
    if (!next.length) this.notice = 'At least one collection stays on. Choose another one first.';
    else this.set({ colls: next, ...(c === 'w' && !next.includes('w') ? { cats: [], danger: false } : {}) });
  }
  private async read(first: boolean) {
    const move = ++this.moves,
      at = location.search,
      want = needs(at);
    let failed = false;
    try {
      await this.need(want);
    } catch {
      failed = true;
    }
    if (move !== this.moves) return;
    const { route, ignored } = parse(location.search, this.ix!);
    this.f = route.filters;
    this.site = route.site;
    this.view = route.view;
    this.part = route.part;
    this.versus = route.versus ?? null;
    this.lookAs = route.look;
    this.cam = route.cam ?? null;
    this.lens = route.lens ?? '';
    this.places();
    this.seek();
    if (failed) return this.missed(want);
    if (first && ignored.length) {
      this.notice = `Part of that link wasn't recognised (${ignored.join(', ')}), so it was left out.`;
      this.write(true);
    }
  }
  private write(replace: boolean, over = replace && !!history.state?.over) {
    const route: Route = {
      filters: this.f,
      site: this.site,
      view: this.view,
      part: this.part,
      look: this.lookAs,
      lens: this.lens,
      versus: this.versus,
    };
    const url = location.pathname + serialise(route);
    if (url === location.pathname + location.search) return;
    history[replace ? 'replaceState' : 'pushState']({ over }, '', url);
  }
  /** Typing replaces history; every deliberate choice pushes, so Back undoes it. */
  set(patch: Partial<Filters>, typing = false) {
    if ('country' in patch && patch.country !== this.f.country && !('region' in patch)) patch.region = '';
    this.moves++;
    // Typing replaces its own history step, but leaving an open place is a step of its own.
    const leaving = this.site !== null;
    this.f = { ...this.f, ...patch };
    this.site = null;
    this.view = '';
    this.part = null;
    this.versus = null;
    this.lookAs = '';
    this.places();
    this.write(typing && !leaving);
    this.seek();
    if (this.waiting.length) {
      const w = [...this.waiting];
      this.need(w).catch(() => this.missed(w));
    }
  }
  clear() {
    this.set({ ...EMPTY, pick: undefined, colls: this.f.colls });
  }
  open(id: number | null) {
    if (id !== null && !this.ix!.byId.has(id)) {
      const c = collOf(id),
        move = ++this.moves;
      this.need([c]).then(
        () => move === this.moves && this.ix!.byId.has(id) && this.open(id),
        () => (this.notice = "That page didn't load. Check your connection and try again."),
      );
      return;
    }
    this.moves++;
    const c = id === null ? null : collOf(id);
    if (c && !this.f.colls.includes(c))
      this.f = {
        ...this.f,
        colls: (Object.keys(COLLS) as Coll[]).filter((k) => k === c || this.f.colls.includes(k)),
      };
    this.site = id;
    this.view = '';
    this.part = null;
    this.versus = null;
    this.lookAs = '';
    this.write(false);
  }
  /** Entering 3D adds one step to history; leaving takes it away again, so Back never drops you back in. */
  look(view: '' | '3d', part: number | null = null) {
    if (this.view === view && this.part === part) return;
    const inside = !!this.view,
      over = !!history.state?.over;
    this.view = view;
    this.part = part;
    this.versus = null;
    if (!view) this.lookAs = '';
    if (!view && over) history.back();
    else this.write(inside, view ? !inside || over : false);
  }
  /** Compares the open place with another one; 0 means it is still being chosen. */
  compare(id: number | null) {
    const inside = !!this.versus;
    this.versus = id;
    this.write(inside || !id);
  }
  look2(lens: Lens) {
    if (this.lens === lens) return;
    this.lens = lens;
    this.write(false);
  }
  link(cam: Cam) {
    return (
      location.origin +
      location.pathname +
      serialise({
        filters: { ...EMPTY },
        site: this.site,
        view: this.view,
        part: this.part,
        look: this.lookAs,
        cam,
      })
    );
  }
  ground(look: 'survey' | 'imagery') {
    this.lookAs = look;
    this.write(true);
  }
  private asked = false;
  /** Locations by province are only needed once somebody filters by place. */
  private places() {
    if (!this.f.country || this.asked) return;
    this.asked = true;
    fetch('./data/regional.json')
      .then((r) => r.json())
      .then(
        (j) => {
          // From another release of the data, province numbers would point at the wrong provinces.
          if (j.stamp === this.ix?.stamp) this.regional = j.at;
        },
        () => (this.asked = false),
      );
  }
  /** Where a site should be drawn, given the country or province being looked at. */
  spot(s: Site): [number, number] | null {
    const c = this.f.country && this.ix!.countries.find((x) => x.iso === this.f.country),
      all = this.regional[s.id];
    if (c && all) {
      const r = this.ix!.regions;
      const hit = all.find(([i]) => r[i].country === c.i && (!this.f.region || r[i].slug === this.f.region));
      if (hit) return [hit[1], hit[2]];
    }
    return s.lon === null ? null : [s.lon, s.lat!];
  }
}
export const store = new Store();
