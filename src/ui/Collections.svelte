<script lang="ts">
  import { COLLS, type Coll } from '../lib/data';
  import { run } from '../lib/query';
  import { store } from '../lib/store.svelte';
  import Glyph from './Glyph.svelte';
  const ix = $derived(store.ix!),
    on = $derived(store.f.colls),
    country = $derived(ix.countries.find((c) => c.iso === store.f.country));
  const only = $derived(
    !store.f.q && !store.f.region && !store.f.from && !store.f.to && !store.f.box && !store.f.pick?.length,
  );
  /** Counts follow the filters. A list that isn't loaded yet can only say its total, or its total in a country. */
  $effect(() => {
    // Counts under a filter need the lists themselves. They are small, so fetch them once the page is calm.
    if (only || ix.has.length === 4) return;
    const t = setTimeout(() => store.need(Object.keys(COLLS) as Coll[]).catch(() => {}), 600);
    return () => clearTimeout(t);
  });
  const n = $derived(
    (Object.keys(COLLS) as Coll[]).map((c, i) =>
      ix.has.includes(c)
        ? run(ix, { ...store.f, colls: [c] }, undefined, store.body).length
        : only
          ? country
            ? country.counts[i]
            : ix.totals[i]
          : null,
    ),
  );
</script>

<div class="colls" role="group" aria-label="Collections">
  {#each Object.entries(COLLS) as [k, c], i}
    <button aria-pressed={on.includes(k as Coll)} onclick={() => store.toggle(k as Coll)}>
      <i class="box" aria-hidden="true"></i><Glyph
        cat={k === 'w' ? 'c' : (k as Coll as 'g')}
      />{c.short}{#if n[i] !== null}<span class="muted">
          {n[i]!.toLocaleString('en')}
        </span>{/if}
    </button>
  {/each}
</div>

<style>
  .colls {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 10px 16px 0;
  }
  button {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 44px;
    padding: 0 8px 0 7px;
    white-space: nowrap;
    border: 1px solid var(--rule);
    border-radius: var(--r);
    text-align: left;
    line-height: 1.15rem;
  }
  /* A tick box: more than one list can be on. */
  .box {
    flex: none;
    width: 16px;
    height: 16px;
    border: 1.5px solid var(--muted);
    border-radius: 3px;
    background: var(--surface);
  }
  [aria-pressed='true'] .box {
    border-color: var(--accent);
    background: var(--accent)
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 6.2 5 8.6l4.6-5' fill='none' stroke='%23fff' stroke-width='1.8'/%3E%3C/svg%3E")
      center / 12px no-repeat;
  }
  button:hover {
    background: var(--bg);
  }
  span {
    margin-left: auto;
  }
  [aria-pressed='true'] {
    background: var(--tint);
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 600;
  }
  [aria-pressed='true'] span {
    font-weight: 400;
  }
  @media (max-width: 767px), (max-height: 520px) {
    .colls {
      display: flex;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 10px 16px;
      border-bottom: 1px solid var(--rule);
      flex: none;
    }
    button {
      flex: none;
      white-space: nowrap;
    }
  }
  @media (forced-colors: active) {
    [aria-pressed='true'] .box {
      forced-color-adjust: none;
      border-color: Highlight;
      background-color: Highlight;
    }
    [aria-pressed='true'] {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
</style>
