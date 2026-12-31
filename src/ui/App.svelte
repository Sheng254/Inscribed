<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { store } from '../lib/store.svelte';
  import { place, loadDetail, type Detail } from '../lib/data';
  import type { Box } from '../lib/query';
  import type { Ground, Look, MapView, Phase, Readout } from '../map/view';
  import { download, gpx } from '../lib/gpx';
  import { saved } from '../lib/saved.svelte';
  import { MAIN } from '../lib/views';
  import Lens from './Lens.svelte';
  import { LENSES } from '../lib/land';
  import Collections from './Collections.svelte';
  import { EMPTY } from '../lib/query';
  import About from './About.svelte';
  import Compare from './Compare.svelte';
  import Sort from './Sort.svelte';
  import Start from './Start.svelte';
  import Search from './Search.svelte';
  import Filters from './Filters.svelte';
  import List from './List.svelte';
  import SiteDetail from './SiteDetail.svelte';
  import TimeRuler from './TimeRuler.svelte';
  import Descent from './Descent.svelte';
  import Icon from './Icon.svelte';

  let el: HTMLElement,
    panel = $state<HTMLElement>(),
    search: Search,
    view = $state.raw<MapView | null>(null),
    webgl = $state(true),
    read = $state.raw<Readout | null>(null),
    ground = $state.raw<Ground | null>(null),
    look = $state<Look>('survey');
  let panned = $state.raw<Box | null>(null),
    tiles = $state(true),
    sheet = $state<'peek' | 'half' | 'full'>('half'),
    narrow = $state(false),
    short = $state(false),
    showFilters = $state(false),
    about = $state<About>(),
    phase = $state<Phase>('flying'),
    tip = $state.raw<{ title: string; sub: string; x: number; y: number } | null>(null),
    detail = $state.raw<Detail | null>(null),
    scroll = $state(0),
    last = $state<number | null>(null),
    dragY: number | null = null,
    retry = $state(0),
    playing = $state<number | null>(null);
  // Large screens show the map at once, so fetch it alongside the list; phones show the list first.
  const mapCode = () => import('../map/view');
  if (matchMedia('(min-width: 768px)').matches) mapCode().catch(() => {});
  const flying = $derived(store.view === '3d');
  const nActive = $derived(
    [
      store.f.country,
      store.f.region,
      store.f.cats.length,
      store.f.danger,
      store.f.from || store.f.to,
      store.f.box,
      store.f.pick?.length,
    ].filter(Boolean).length,
  );
  const country = $derived(store.ix?.countries.find((c) => c.iso === store.f.country)),
    region = $derived(store.ix?.regions.find((r) => r.country === country?.i && r.slug === store.f.region));
  /** The title written for search engines, kept whenever nothing is chosen. */
  const home = document.title;
  const summary = $derived(
    store.mine
      ? `${store.results.length} saved ${store.results.length === 1 ? 'place' : 'places'}`
      : `${store.count(store.results, store.active)}${region ? ` in ${region.name}` : ''}${country ? `${region ? ',' : ' in'} ${country.name}` : ''}`,
  );

  onMount(() => {
    const mq = matchMedia('(max-width: 767px)');
    const set = () => (narrow = mq.matches);
    set();
    mq.addEventListener('change', set);
    const low = matchMedia('(max-height: 520px)'),
      setLow = () => (short = low.matches);
    setLow();
    low.addEventListener('change', setLow);
    store.start();
    const k = document.createElement('canvas');
    webgl = !!k.getContext('webgl2');
    // On a phone the list paints first; the map's code is large and can follow.
    const calm = () =>
      new Promise<void>((r) =>
        narrow && !location.search.includes('view=')
          ? (window.requestIdleCallback ?? setTimeout)(() => r(), { timeout: 1200 } as any)
          : r(),
      );
    if (webgl)
      calm()
        .then(mapCode)
        .then(
          ({ MapView }) => {
            try {
              view = new MapView(
                el,
                {
                  select: (id) => {
                    store.open(id);
                    if (narrow) sheet = 'half';
                  },
                  hover: (id, x = 0, y = 0) => {
                    store.hover = id;
                    const s = id === null ? null : store.ix?.byId.get(id);
                    tip = s ? { title: s.name, sub: `${place(store.ix!, s)}, ${s.year}`, x, y } : null;
                  },
                  country: (iso, chosen, x = 0, y = 0) => {
                    const c = iso ? bubbles.find((b) => b.iso === iso) : null;
                    if (chosen && iso) {
                      store.set({ country: iso });
                      return;
                    }
                    if (c && store.hover === null)
                      tip = {
                        title: c.name,
                        sub: `${c.n} living ${c.n === 1 ? 'tradition' : 'traditions'}`,
                        x,
                        y,
                      };
                    else if (store.hover === null) tip = null;
                  },
                  phase: (p) => (phase = p),
                  readout: (r) => (read = r),
                  panned: (b) => {
                    if ((view?.map.getZoom() ?? 0) > 3) panned = b;
                  },
                  tileError: () => (tiles = false),
                  ready: () => {},
                  look: (l) => (look = l),
                },
                bottomPad(),
              );
              const ro = new ResizeObserver(() => view?.resize());
              ro.observe(el);
              (el as any).mapView = view;
            } catch {
              webgl = false;
            }
          },
          () => (webgl = false),
        );
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).matches('input, select, textarea');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        search.focus();
      } else if (e.key === 'Escape' && !about?.showing() && store.versus === null) {
        if (store.view) back();
        else if (store.site !== null && !typing) closeSite();
      }
    };
    addEventListener('popstate', () => about?.close());
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  const bottomPad = () => (matchMedia('(max-width: 767px)').matches ? Math.round(innerHeight * 0.44) : 60);
  const back = () => {
    store.look('');
    tick().then(() => panel?.querySelector<HTMLElement>('.go .fly')?.focus({ preventScroll: true }));
  };
  // A link can ask for a view this site or browser can't show; fall back to the site itself.
  $effect(() => {
    const s = store.selected;
    if (!store.view || !store.ix) return;
    if (!s || !webgl || s.lon === null) store.look('');
  });
  $effect(() => {
    document.title = store.selected
      ? `${store.selected.name} · Inscribed`
      : store.active && store.ix
        ? `${summary} · Inscribed`
        : home;
  });
  // Lowering the sheet puts the filters away, so the button always opens them.
  $effect(() => {
    if (narrow && sheet !== 'full') showFilters = false;
  });
  $effect(() => {
    if (narrow && store.lens && store.ix && untrack(() => store.site === null)) sheet = 'peek';
  });
  function closeSite() {
    const id = store.site,
      to = scroll;
    last = id;
    store.open(null);
    requestAnimationFrame(() => {
      panel?.querySelector('.list')?.scrollTo(0, to);
      if (short) panel?.scrollTo(0, to);
      const row = panel?.querySelector<HTMLElement>(`[data-id="${id}"]`);
      row?.focus({ preventScroll: true });
      // Rows differ a little in height, so a long list can come back slightly shifted; make sure the row is in view.
      const seen = () => {
        const r = row?.getBoundingClientRect(),
          p = panel!.getBoundingClientRect();
        if (r && (r.top < p.top + 40 || r.bottom > p.bottom)) row!.scrollIntoView({ block: 'center' });
      };
      if (to) {
        seen();
        requestAnimationFrame(seen);
      }
    });
  }
  /** Traditions on the map: one counted marker per country, or just the countries of the one being read. */
  const bubbles = $derived.by(() => {
    const ix = store.ix;
    if (!ix) return [];
    const one = store.selected?.coll === 't' ? store.selected : null,
      n = new Map<number, number>();
    if (one) for (const c of one.countries) n.set(c, 1);
    else if (!store.selected)
      for (const s of store.results)
        if (s.coll === 't')
          for (const c of s.countries) if (!country || c === country.i) n.set(c, (n.get(c) ?? 0) + 1);
    return [...n].map(([c, k]) => ({
      iso: ix.countries[c].iso,
      name: ix.countries[c].name,
      at: ix.countries[c].at,
      n: k,
      label: one ? '' : String(k),
    }));
  });
  $effect(() => {
    const b = bubbles;
    view?.bubbles(b, store.f.colls.length > 1 && !store.selected);
    if (view && store.selected?.coll === 't') view.around(b.map((x) => x.at));
  });
  // results -> map
  let lastKey = '',
    lastQ = '',
    follow = 0;
  $effect(() => {
    const r = store.results;
    if (!view) return;
    view.padding({ bottom: bottomPad() });
    view.show(playing === null ? r : r.filter((s) => s.year <= playing!), (s) => store.spot(s));
    const { q, box, ...rest } = store.f,
      key = JSON.stringify([rest, !!Object.keys(store.regional).length]);
    panned = null;
    // Follow a search once typing pauses, so the map shows what the list shows.
    if (q !== lastQ) {
      lastQ = q;
      clearTimeout(follow);
      follow = setTimeout(() => {
        if (!view || view.down || store.site !== null || store.f.box) return;
        const now = store.results;
        if (!store.active) view.world();
        else if (now.some((s) => s.lon !== null)) view.fit(now, (s) => store.spot(s));
        else if (now.length) view.around(bubbles.map((x) => x.at));
      }, 550) as unknown as number;
    }
    if (key !== lastKey && !store.site && r.length) {
      if (lastKey || store.active)
        store.active && !box
          ? r.some((s) => s.lon !== null)
            ? view.fit(r, (s) => store.spot(s))
            : view.around(untrack(() => bubbles).map((x) => x.at))
          : !box && view.world();
      lastKey = key;
    }
  });
  // selection -> map
  $effect(() => {
    const v = view,
      s = store.selected;
    if (!v) return;
    if (!s) return v.select(null);
    if (untrack(() => store.view)) return;
    v.select(s);
    loadDetail(s.id).then(
      (d) => {
        if (store.site === s.id && !store.view) v.select(s, d.parts);
      },
      () => {},
    );
  });
  $effect(() => {
    if (view && !store.selected)
      view.hover(store.hover !== null ? (store.ix?.byId.get(store.hover) ?? null) : null);
  });
  $effect(() => {
    store.site;
    detail = null;
  });
  // descent
  $effect(() => {
    const v = view,
      s = store.selected,
      on = store.view === '3d';
    if (!v) return;
    if (!on || !s) {
      if (!v.down) v.ascend();
      else {
        v.ascend();
        if (s)
          loadDetail(s.id).then(
            (d) => store.site === s.id && !v.down && v.select(s, d.parts, false),
            () => {},
          );
      }
      ground = null;
      return;
    }
    ground = null;
    const i = store.part,
      want = untrack(() => store.lookAs);
    retry;
    const cam = store.cam;
    store.cam = null;
    loadDetail(s.id)
      .catch(() => null)
      .then((d: Detail | null) => {
        if (store.view !== '3d' || store.site !== s.id) return null;
        detail = d;
        // null is the first view of a place: a chosen one if there is one, or else its first part.
        const main = i === null ? (MAIN[s.id] ?? null) : null,
          p = d && d.parts.length > 1 && !main && i !== 0 ? d.parts[(i ?? 1) - 1] : null;
        return v.descend(s, d, p ? { lon: p[0], lat: p[1], name: p[2] } : undefined, want, cam, main);
      })
      .then((g) => {
        if (g) ground = g;
      });
  });
  /** The sheet follows the finger, then settles at the nearest of its three heights. */
  function drag(e: PointerEvent) {
    if (dragY === null || !panel) return;
    const room = (panel.parentElement as HTMLElement).clientHeight;
    held = Math.max(104, Math.min(room - 52, base - (e.clientY - dragY)));
  }
  let held = $state<number | null>(null),
    base = 0,
    dragged = false;
  const next = { peek: 'half', half: 'full', full: 'peek' } as const;
  function drop(e: PointerEvent) {
    if (dragY === null) return;
    const d = e.clientY - dragY,
      room = (panel?.parentElement as HTMLElement).clientHeight,
      h = held;
    dragY = null;
    held = null;
    // A tap is handled when its click arrives: moving the sheet sooner would slide something else under the finger.
    dragged = Math.abs(d) >= 12 && h !== null;
    if (dragged && h !== null) {
      const stops = [
        ['peek', 104],
        ['half', room / 2],
        ['full', room - 52],
      ] as const;
      // A short flick still moves one stop in its direction.
      const from = stops.findIndex(([k]) => k === sheet),
        near = stops.reduce((a, b) => (Math.abs(b[1] - h) < Math.abs(a[1] - h) ? b : a)),
        to = stops.indexOf(near);
      sheet = stops[to === from ? Math.max(0, Math.min(2, from + (d < 0 ? 1 : -1))) : to][0];
    }
  }
  const cancel = () => {
    dragY = null;
    held = null;
  };
</script>

<a class="skip" href="#results">Skip to the list</a><a class="skip" href="#stage">
  Skip to the map and views
</a>
<div class={['app', { flying: !!store.view }]}>
  <header>
    <a
      class="brand carved"
      href="./"
      onclick={(e) => {
        e.preventDefault();
        store.set({ ...EMPTY });
      }}
    >
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M5 26h22M8 21h16M11 16h10M14 11h4" stroke="var(--accent)" stroke-width="2.6" />
      </svg>Inscribed
    </a>
    <Search bind:this={search} />
    {#if saved.ids.length}<button
        class="about kept"
        aria-label={`Saved places (${saved.ids.length})`}
        onclick={() => {
          store.showSaved();
          if (narrow) sheet = 'half';
        }}
      >
        <Icon n="mark" size={18} />{saved.ids.length}
      </button>{/if}
    <button class="about" onclick={() => about?.show()}>About</button>
  </header>
  <main>
    <section
      class={['panel', sheet, { held: held !== null }]}
      style={held === null ? '' : `height:${held}px`}
      id="results"
      tabindex="-1"
      bind:this={panel}
      onscroll={(e) => {
        if (short && !store.selected) scroll = e.currentTarget.scrollTop;
      }}
      aria-label="Sites"
    >
      {#if narrow}<button
          class="grab"
          aria-label={sheet === 'full' ? 'Collapse the list' : 'Expand the list'}
          onpointerdown={(e) => {
            dragged = false;
            dragY = e.clientY;
            base = panel!.clientHeight;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onpointermove={drag}
          onpointerup={drop}
          onpointercancel={cancel}
          onclick={(e) => {
            e.stopPropagation();
            if (!dragged) sheet = next[sheet];
            dragged = false;
          }}
        >
          <i></i>
        </button>{/if}
      {#if store.error}<div class="fail">
          <h2 class="carved">The list didn't load</h2>
          <p>
            Check your connection and try again, or use <a href="https://whc.unesco.org/en/list/">
              UNESCO's official list
            </a>.
          </p>
          <button class="btn primary" onclick={() => store.start()}>Try again</button>
        </div>
      {:else if !store.ix}<div class="sk" role="status" aria-label="Loading sites">
          {#each Array(9) as _}<i></i>{/each}
        </div>
      {:else if store.selected}<SiteDetail
          site={store.selected}
          {webgl}
          onback={closeSite}
          onpart={(d, i) => view?.part(d.parts, i)}
          ongoto={(lon, lat) => {
            if (narrow) sheet = 'peek';
            view?.centre(lon, lat);
          }}
        />
      {:else}
        <div class="sum">
          <h1>
            {summary}{#if store.waiting.length}<span class="small muted">&nbsp; Loading more</span>{/if}
          </h1>
          {#if narrow || short}<button
              class="btn mini"
              aria-expanded={showFilters}
              onclick={() => {
                showFilters = !showFilters;
                if (showFilters && narrow) sheet = 'full';
              }}
            >
              <Icon n="filter" size={18} /> Filters{nActive ? ` (${nActive})` : ''}
            </button>
          {:else}<label class="small muted">
              Sort <Sort />
            </label>{/if}
        </div>
        {#if !store.active && !short}<p class="lead muted">
            Explore UNESCO’s places and living traditions, on real terrain.
          </p>{/if}
        <Collections />
        <p class="sr" role="status">{store.waiting.length ? 'Loading' : summary}</p>
        {#if (!narrow && !short) || showFilters}<Filters full={narrow || short} />{/if}
        {#if store.active}<div class="act small">
            {#if store.f.box}<span>Within the area you chose</span>{/if}{#if store.f.region}<span
                class="muted"
              >
                With a recorded location in {region?.name}
              </span>{/if}{#if store.f.pick?.length}<button
                class="link"
                onclick={() => download('inscribed-places.gpx', gpx(store.results))}
              >
                Download for a map app (GPX)
              </button>{/if}<button class="link" onclick={() => store.clear()}>Clear all</button>
          </div>{/if}
        <div
          class="list"
          onscroll={(e) => {
            if (!short) scroll = e.currentTarget.scrollTop;
          }}
        >
          {#if !store.active && store.sort === 'name' && store.f.colls.join() === 'w'}<Start />{/if}
          <List
            reach={scroll}
            {last}
            onhover={(s) => {
              store.hover = s?.id ?? null;
            }}
          />
          <p class="foot small">
            <a href="./sites/">All countries</a> · <a href="./lists/">Highest, newest and in danger</a>
          </p>
          <p class="foot small muted">
            Data: UNESCO, CC BY-SA 4.0, checked {store.ix.source.checked}. Independent project, not affiliated
            with or endorsed by UNESCO.
          </p>
        </div>
      {/if}
    </section>
    <section class="stage" id="stage" tabindex="-1" aria-label="Map">
      <div class="map" bind:this={el}></div>
      {#if !webgl}<div class="nogl">
          <h2 class="carved">The map can't run here</h2>
          <p>
            This browser has WebGL turned off. The list has every site, with the same filters and details.
          </p>
        </div>{/if}
      {#if store.notice || !tiles}<div class="note" role="status">
          <p>
            {store.notice || "The map background didn't load. Sites and filters still work."}{#if !tiles}
              <button class="link" onclick={() => location.reload()}>Try again</button>{/if}
          </p>
          <button
            class="icon-btn"
            aria-label="Dismiss"
            onclick={() => {
              store.notice = '';
              tiles = true;
            }}
          >
            <Icon n="x" size={18} />
          </button>
        </div>{/if}
      {#if store.ix && !store.view}
        <div class="lenses" role="group" aria-label="Arrange the sites by">
          {#each LENSES as [k, t]}<button
              aria-pressed={store.lens === k}
              onclick={() => {
                store.look2(k);
                if (narrow) sheet = 'peek';
              }}
            >
              {t}
            </button>{/each}
        </div>
        {#if store.lens}<Lens
            from={(s) => {
              if (!view || s.lon === null) return null;
              const p = view.map.project([s.lon, s.lat!]);
              return [p.x, p.y];
            }}
            onopen={(id) => {
              store.open(id);
              if (narrow) sheet = 'half';
            }}
            onlist={(ids) => {
              store.set({ pick: ids });
              if (narrow) sheet = 'half';
            }}
          />{/if}
        {#if panned && !store.selected && !store.lens && store.f.colls.join() !== 't'}<button
            class="btn area"
            onclick={() => {
              store.set({ box: panned, country: '', region: '' });
            }}
          >
            Show only places in this area
          </button>{/if}
        {#if tip && !narrow && !store.lens}<div
            class="tip"
            aria-hidden="true"
            style="left:{tip.x}px;top:{tip.y}px"
          >
            <strong>{tip.title}</strong><span class="small muted">{tip.sub}</span>
          </div>{/if}
        {#if view && !narrow && !store.lens}<div class="zoom">
            <button class="icon-btn" aria-label="Zoom in" onclick={() => view!.zoom(1)}>
              <Icon n="plus" />
            </button><button class="icon-btn" aria-label="Zoom out" onclick={() => view!.zoom(-1)}>
              <Icon n="minus" />
            </button><button class="icon-btn" aria-label="Show the whole world" onclick={() => view!.world()}>
              <Icon n="globe" />
            </button>
          </div>{/if}
        {#if !narrow && !store.selected && !store.lens}<div class="time">
            <TimeRuler onplay={(y) => (playing = y)} />
          </div>{/if}
      {/if}
      {#if flying && store.selected && view}<Descent
          site={store.selected}
          {view}
          {read}
          {ground}
          {look}
          {detail}
          {phase}
          part={store.part}
          onpart={(i) => store.look('3d', i)}
          onlook={(l) => {
            view!.setLook(l);
            store.ground(l);
          }}
          onexit={back}
          onretry={() => retry++}
        />{/if}
    </section>
  </main>
</div>
{#if store.selected && store.versus !== null && store.selected.lon !== null}<Compare
    a={store.selected}
    b={store.versus ? (store.ix?.byId.get(store.versus) ?? null) : null}
  />{/if}
<About bind:this={about} />

<style>
  .skip {
    position: absolute;
    z-index: 99;
    left: 8px;
    top: 0;
    translate: 0 -110%;
    background: var(--ink);
    color: #fff;
    padding: 12px 16px;
  }
  .skip:focus {
    top: 8px;
    translate: none;
  }
  .app {
    height: 100dvh;
    display: grid;
    grid-template-rows: 60px 1fr;
  }
  header {
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 0 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--rule);
    z-index: 12;
    position: relative;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 1.375rem;
    color: var(--ink);
    text-decoration: none;
    min-height: 44px;
  }
  .brand {
    width: 364px;
  }
  .about {
    margin-left: auto;
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--r);
  }
  .about:hover {
    background: var(--tint);
  }
  main {
    position: relative;
    min-height: 0;
    display: grid;
    grid-template-columns: 400px 1fr;
  }
  .panel {
    background: var(--surface);
    border-right: 1px solid var(--rule);
    min-height: 0;
    display: flex;
    flex-direction: column;
    z-index: 6;
    overflow: hidden auto;
  }
  .stage {
    position: relative;
    overflow: hidden;
    background: var(--bg);
  }
  .map {
    position: absolute;
    inset: 0;
  }
  .sum,
  .lead,
  .act {
    flex: none;
  }
  .sum {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 12px 16px 0;
    min-height: 48px;
  }
  .panel:focus {
    outline: none;
  }
  .panel:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  h1 {
    font-size: 1.0625rem;
    line-height: 1.5rem;
    font-weight: 600;
  }
  .sum label {
    white-space: nowrap;
    flex: none;
  }
  .mini {
    min-height: 44px;
    padding: 0 12px;
  }
  .lead {
    padding: 0 16px;
    line-height: 1.3rem;
  }
  .stage:focus {
    outline: none;
  }
  .act {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--rule);
  }
  .act .link:last-child {
    margin-left: auto;
  }
  .list {
    overflow: auto;
    flex: 1 0 14rem;
    min-height: 0;
    height: 0;
  }
  .foot {
    padding: 16px;
  }
  .sk {
    padding: 16px;
    display: grid;
    gap: 12px;
  }
  .sk i {
    height: 52px;
    background:
      linear-gradient(var(--land) 0 0) 28px 8px / 70% 12px no-repeat,
      linear-gradient(var(--land) 0 0) 28px 30px / 40% 10px no-repeat;
  }
  .fail {
    padding: 32px 24px;
    display: grid;
    gap: 12px;
    justify-items: start;
  }
  .fail h2,
  .nogl h2 {
    font-size: 1.375rem;
    line-height: 1.75rem;
  }
  .nogl {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 8px;
    text-align: center;
    padding: 32px;
    background: var(--land);
  }
  .nogl p {
    max-width: 42ch;
  }
  .note {
    position: absolute;
    z-index: 8;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    background: var(--surface);
    box-shadow: var(--float);
    border-radius: var(--r2);
    padding-left: 16px;
    width: max-content;
    max-width: calc(100% - 24px);
  }
  .tip {
    position: absolute;
    z-index: 7;
    pointer-events: none;
    transform: translate(-50%, calc(-100% - 16px));
    background: var(--surface);
    box-shadow: var(--float);
    border-radius: var(--r);
    padding: 7px 12px 8px;
    display: grid;
    width: max-content;
    max-width: 260px;
  }
  .tip strong {
    font-weight: 600;
    line-height: 1.1875rem;
  }
  .lenses {
    position: absolute;
    z-index: 6;
    left: 16px;
    top: 14px;
    max-width: calc(100% - 96px);
    overflow-x: auto;
    scrollbar-width: none;
    /* A shadow at either end shows when there is more to scroll to. */
    background:
      linear-gradient(90deg, var(--surface) 40%, transparent) left / 28px 100% no-repeat local,
      linear-gradient(-90deg, var(--surface) 40%, transparent) right / 28px 100% no-repeat local,
      linear-gradient(90deg, rgb(23 33 31 / 0.22), transparent) left / 12px 100% no-repeat scroll,
      linear-gradient(-90deg, rgb(23 33 31 / 0.22), transparent) right / 12px 100% no-repeat scroll,
      var(--surface);
    display: flex;
    border-radius: var(--r2);
    box-shadow: var(--float);
    padding: 2px;
  }
  .kept {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .kept + .about {
    margin-left: 0;
  }
  .lenses button {
    flex: none;
    min-height: 40px;
    padding: 0 14px;
    border-radius: 6px;
  }
  .lenses button:not([aria-pressed='true']):hover {
    background: var(--tint);
  }
  .lenses [aria-pressed='true'] {
    background: var(--ink);
    color: #fff;
  }
  @media (forced-colors: active) {
    .lenses [aria-pressed='true'] {
      outline: 2px solid Highlight;
      outline-offset: -3px;
    }
  }
  .area {
    position: absolute;
    z-index: 5;
    top: 70px;
    left: 50%;
    transform: translateX(-50%);
    box-shadow: var(--float);
    border-color: transparent;
  }
  .zoom {
    position: absolute;
    z-index: 5;
    right: 16px;
    top: 16px;
    display: grid;
    background: var(--surface);
    border-radius: var(--r2);
    box-shadow: var(--float);
  }
  .time {
    position: absolute;
    z-index: 5;
    left: 20px;
    right: 20px;
    bottom: calc(1.125rem + 16px);
    max-width: 760px;
    margin: 0 auto;
  }
  .app.flying {
    grid-template-rows: 1fr;
  }
  .flying > header {
    display: none;
  }
  .flying main {
    grid-template-columns: 0 1fr;
  }
  .flying .panel {
    visibility: hidden;
  }
  :global(.maplibregl-ctrl-attrib) {
    font: 0.75rem/1.125rem var(--ui) !important;
  }
  :global(.maplibregl-canvas:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }
  @media (min-width: 768px) and (max-width: 1023px) {
    main {
      grid-template-columns: 340px 1fr;
    }
    .brand {
      width: auto;
    }
  }
  @media (max-height: 520px) {
    .list {
      flex: none;
      height: auto;
      overflow: visible;
    }
    .time {
      display: none;
    }
  }
  @media (min-width: 768px) and (max-width: 1023px) {
    .lenses {
      max-width: calc(100% - 32px);
    }
    .zoom {
      top: 72px;
    }
    .lenses button {
      padding: 0 7px;
      font-size: 0.8125rem;
    }
  }
  @media (max-width: 767px) {
    header {
      gap: 8px;
      padding: 0 8px;
    }
    .brand {
      width: auto;
      font-size: 0;
      gap: 0;
      padding: 0 4px;
    }
    .about {
      padding: 0 8px;
    }
    main,
    .flying main {
      display: block;
    }
    .stage {
      position: absolute;
      inset: 0;
    }
    .panel {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 50%;
      border: 0;
      border-radius: 12px 12px 0 0;
      box-shadow: 0 -4px 24px rgb(23 33 31 / 0.18);
      transition: height var(--panel) var(--ease);
    }
    .panel.held {
      transition: none;
    }
    .panel.peek {
      height: 104px;
      overflow: hidden;
    }
    .panel.full {
      height: calc(100% - 52px);
    }
    .panel {
      padding-bottom: env(safe-area-inset-bottom);
    }
    .grab {
      height: 28px;
      display: grid;
      place-items: center;
      touch-action: none;
      flex: none;
    }
    .grab i {
      width: 40px;
      height: 4px;
      border-radius: 2px;
      background: var(--control);
    }
    .sum {
      padding-top: 0;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--rule);
    }
    .lenses {
      left: 0;
      right: 0;
      max-width: none;
      top: 0;
      border-radius: 0;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .lenses button {
      min-height: 44px;
      padding: 0 7px;
      font-size: 0.8125rem;
      flex: 1 0 auto;
    }
    .area {
      top: 60px;
    }
  }
</style>
