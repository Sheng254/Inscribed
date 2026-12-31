<script lang="ts">
  import { untrack } from 'svelte';
  import { store } from '../lib/store.svelte';
  import { EMPTY, FIRST_YEAR, run } from '../lib/query';
  const ix = $derived(store.ix!),
    last = $derived(Math.max(...ix.sites.map((s) => s.year)));
  const count = (sites: { year: number }[]) => {
    const a = new Array(last - FIRST_YEAR + 1).fill(0);
    for (const s of sites) a[s.year - FIRST_YEAR]++;
    return a as number[];
  };
  const all = $derived(count(run(ix, { ...EMPTY, colls: store.f.colls }))),
    some = $derived(count(run(ix, store.f, 'years', store.body))),
    // A narrow selection gets its own scale; otherwise its bars would be slivers.
    few = $derived(some.reduce((a, b) => a + b, 0) < all.reduce((a, b) => a + b, 0) * 0.5),
    top = $derived(Math.max(1, ...(few ? some : all)));
  let { onplay }: { onplay?: (year: number | null) => void } = $props();
  let year = $state<number | null>(null),
    timer = 0;
  function stop() {
    clearInterval(timer);
    timer = 0;
    if (year === null) return;
    year = null;
    onplay?.(null);
  }
  function play() {
    if (year !== null) return stop();
    year = from;
    onplay?.(year);
    timer = setInterval(() => {
      if (year! >= to) return stop();
      year!++;
      onplay?.(year);
    }, 230) as unknown as number;
  }
  // Any new filter, or leaving the map, ends the playback and puts every pin back.
  $effect(() => {
    store.f;
    return () => untrack(stop);
  });
  /** One year from its bar; the same bar again shows every year. */
  function pickYear(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(),
      y = FIRST_YEAR + Math.floor(((e.clientX - r.left) / r.width) * (last - FIRST_YEAR + 1)),
      same = from === y && to === y;
    store.set({ from: same ? null : y, to: same ? null : y });
  }
  const sofar = $derived(
    year === null
      ? 0
      : some.reduce((a, v, i) => a + (i + FIRST_YEAR >= from && i + FIRST_YEAR <= year! ? v : 0), 0),
  );
  let from = $state(FIRST_YEAR),
    to = $state(9999);
  $effect(() => {
    from = store.f.from ?? FIRST_YEAR;
    to = store.f.to ?? last;
  });
  const n = $derived(
    some.reduce((a, v, i) => a + (i + FIRST_YEAR >= from && i + FIRST_YEAR <= to ? v : 0), 0),
  );
  let keys = false;
  const commit = () =>
    store.set({ from: from === FIRST_YEAR ? null : from, to: to === last ? null : to }, keys);
  const pct = (y: number) => ((y - FIRST_YEAR + 0.5) / (last - FIRST_YEAR + 1)) * 100;
  function page(e: KeyboardEvent, which: 'a' | 'b') {
    keys = e.key !== 'Tab';
    const d = e.key === 'PageUp' ? 10 : e.key === 'PageDown' ? -10 : 0;
    if (!d) return;
    e.preventDefault();
    if (which === 'a') from = Math.max(FIRST_YEAR, Math.min(to, from + d));
    else to = Math.min(last, Math.max(from, to + d));
    commit();
  }
</script>

<section class="ruler" aria-label="Year added">
  <p class="small">
    <strong>
      {year !== null
        ? year
        : from === FIRST_YEAR && to === last
          ? 'Every year'
          : from === to
            ? from
            : `${from} to ${to}`}
    </strong>
    <span class="muted">
      {year !== null ? `${sofar.toLocaleString('en')} so far` : `${n.toLocaleString('en')} added`}
    </span>
    {#if store.f.from || store.f.to}<button
        class="link small"
        onclick={() => store.set({ from: null, to: null })}
      >
        Reset
      </button>{/if}
    {#if onplay}<button class="link small" onclick={play}>
        {year !== null ? 'Stop' : 'Play the years'}
      </button>{/if}
  </p>
  <div class="plot">
    <!-- A shortcut for the pointer; the two sliders below do the same from the keyboard. -->
    <div class="bars" aria-hidden="true" onclick={pickYear}>
      {#each all as v, i}<i
          class={{ off: i + FIRST_YEAR < from || i + FIRST_YEAR > (year ?? to) }}
          style="--t:{few ? 0 : (v / top) * 100}%;--v:{some[i] ? `max(4px, ${(some[i] / top) * 100}%)` : 0}"
        ></i>{/each}
    </div>
    <input
      type="range"
      min={FIRST_YEAR}
      max={last}
      bind:value={from}
      oninput={() => (from = Math.min(from, to))}
      onchange={commit}
      onpointerdown={() => (keys = false)}
      onkeydown={(e) => page(e, 'a')}
      aria-label="From year"
    />
    <input
      type="range"
      min={FIRST_YEAR}
      max={last}
      bind:value={to}
      oninput={() => (to = Math.max(from, to))}
      onchange={commit}
      onpointerdown={() => (keys = false)}
      onkeydown={(e) => page(e, 'b')}
      aria-label="To year"
    />
  </div>
  <div class="ticks small muted" aria-hidden="true">
    {#each [1980, 1990, 2000, 2010, 2020] as y}<span style="left:{pct(y)}%">{y}</span>{/each}
  </div>
</section>

<style>
  .ruler {
    background: var(--surface);
    border-radius: var(--r2);
    box-shadow: var(--float);
    padding: 10px 16px 6px;
  }
  p {
    display: flex;
    gap: 10px;
    align-items: baseline;
    min-height: 24px;
  }
  p button:first-of-type {
    margin-left: auto;
  }
  strong {
    font-weight: 600;
  }
  .plot {
    position: relative;
    height: 56px;
  }
  .bars {
    cursor: pointer;
    position: absolute;
    inset: 0 0 14px;
    display: flex;
    align-items: flex-end;
    gap: 2px;
    border-bottom: 1px solid var(--ink);
  }
  i {
    flex: 1;
    height: 100%;
    position: relative;
  }
  i::before,
  i::after {
    content: '';
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    height: var(--t);
    background: var(--rule);
    transition: height var(--panel) var(--ease);
  }
  i::after {
    height: var(--v);
    background: var(--accent);
  }
  i.off::after {
    background: #a9bbb7;
  }
  input {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: 28px;
    margin: 0;
    z-index: 1;
    appearance: none;
    background: none;
    pointer-events: none;
  }
  input::-webkit-slider-thumb {
    appearance: none;
    pointer-events: auto;
    width: 14px;
    height: 24px;
    border: 2px solid var(--accent);
    border-radius: 3px;
    background: var(--surface);
    cursor: ew-resize;
  }
  input::-moz-range-thumb {
    pointer-events: auto;
    width: 10px;
    height: 20px;
    border: 2px solid var(--accent);
    border-radius: 3px;
    background: var(--surface);
  }
  input:focus-visible {
    outline: none;
  }
  input:focus-visible::-moz-range-thumb {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  input:focus-visible::-webkit-slider-thumb {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (forced-colors: active) {
    i::before {
      border-top: 1px solid GrayText;
    }
    i::after {
      background: Highlight;
      forced-color-adjust: none;
    }
  }
  .ruler {
    container-type: inline-size;
  }
  /* Large text leaves room for every other year only. */
  @container (max-width: 17rem) {
    .ticks span:nth-child(even) {
      display: none;
    }
  }
  .ticks {
    position: relative;
    height: 1.3125rem;
  }
  .ticks span {
    position: absolute;
    transform: translateX(-50%);
  }
</style>
