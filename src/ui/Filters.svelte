<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { CATS, type Cat } from '../lib/data';
  import { run } from '../lib/query';
  import Sort from './Sort.svelte';
  import Glyph from './Glyph.svelte';
  import TimeRuler from './TimeRuler.svelte';
  let { full = false }: { full?: boolean } = $props();
  const ix = $derived(store.ix!),
    f = $derived(store.f);
  const n = $derived.by(() => {
    const a = new Array(ix.countries.length).fill(0);
    for (const s of ix.sites) if (f.colls.includes(s.coll)) for (const c of s.countries) a[c]++;
    return a as number[];
  });
  const country = $derived(ix.countries.find((c) => c.iso === f.country));
  const regions = $derived.by(() => {
    if (!country) return [];
    const base = run(ix, f, 'region', store.body);
    const n = new Map<number, number>();
    for (const s of base) for (const r of s.regions) n.set(r, (n.get(r) ?? 0) + 1);
    return ix.regions
      .filter((r) => r.country === country.i)
      .map((r) => ({ ...r, n: n.get(r.i) ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  const cats = $derived.by(() => {
    const n = { c: 0, n: 0, m: 0 };
    for (const s of run(ix, { ...f, colls: ['w'] }, 'cats', store.body)) n[s.cat as 'c']++;
    return n;
  });
  const risk = $derived(run(ix, { ...f, colls: ['w'], danger: true }, undefined, store.body).length);
  const toggle = (c: Cat) =>
    store.set({ cats: f.cats.includes(c) ? f.cats.filter((x) => x !== c) : [...f.cats, c] });
</script>

<div class="filters">
  <div class="pair">
    <label>
      <span class="small muted">Country</span>
      <select value={f.country} onchange={(e) => store.set({ country: e.currentTarget.value })}>
        <option value="">
          All countries
        </option>{#each ix.countries.filter((c) => n[c.i] || c.iso === f.country) as c}<option value={c.iso}>
            {c.name} ({n[c.i]})
          </option>{/each}
      </select>
    </label>
    <label>
      <span class="small muted">State or province</span>
      <select
        value={f.region}
        disabled={!regions.length}
        onchange={(e) => store.set({ region: e.currentTarget.value })}
      >
        <option value="">
          {f.country ? (regions.length ? 'All' : 'None recorded') : 'Choose a country first'}
        </option>{#each regions as r}<option value={r.slug}>{r.name} ({r.n})</option>{/each}
      </select>
    </label>
  </div>
  {#if f.colls.includes('w')}<div class="cats" role="group" aria-label="World Heritage category">
      {#each Object.entries(CATS).slice(0, 3) as [k, name]}
        <button aria-pressed={f.cats.includes(k as Cat)} onclick={() => toggle(k as Cat)}>
          <Glyph cat={k as Cat} />{name}<span class="muted">{cats[k as 'c']}</span>
        </button>
      {/each}
      <button class="risk" aria-pressed={f.danger} onclick={() => store.set({ danger: !f.danger })}>
        <svg width="14" height="14" viewBox="-8 -8 16 16" aria-hidden="true">
          <circle r="6" fill="none" stroke="var(--danger)" stroke-width="2.4" />
        </svg>In danger<span class="muted">{risk}</span>
      </button>
    </div>{/if}
  {#if full}<div class="yr"><TimeRuler /></div>
    <label>
      <span class="small muted">Sort</span><Sort />
    </label>{/if}
</div>

<style>
  .yr :global(.ruler) {
    box-shadow: none;
    padding: 4px 0 0;
  }
  .filters {
    display: grid;
    gap: var(--s3);
    padding: var(--s3) var(--s4);
    border-bottom: 1px solid var(--rule);
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: var(--s2);
  }
  label {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  select {
    width: 100%;
    height: 44px;
    padding: 0 28px 0 10px;
    border: 1px solid var(--control);
    border-radius: var(--r);
    text-overflow: ellipsis;
    appearance: none;
    background: var(--surface)
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%2352605C' stroke-width='1.6'%3E%3Cpath d='M1 1l5 5 5-5'/%3E%3C/svg%3E")
      no-repeat right 10px center;
  }
  select:disabled {
    color: var(--muted);
    border-color: var(--rule);
    background-color: var(--bg);
  }
  .cats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: 0 var(--s2);
    margin: 0 -6px -6px;
  }
  .cats button {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 10px 0 6px;
    border-radius: var(--r);
    position: relative;
  }
  .cats button:hover {
    background: var(--bg);
  }
  .cats button span {
    margin-left: auto;
  }
  .cats [aria-pressed='true'] {
    background: var(--tint);
    font-weight: 600;
    box-shadow: inset 0 0 0 1.5px var(--accent);
  }
  @media (forced-colors: active) {
    .cats [aria-pressed='true'] {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
  @media (max-width: 767px) {
    select {
      font-size: 1rem;
    }
  }
</style>
