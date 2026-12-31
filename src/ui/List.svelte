<script lang="ts">
  import { untrack } from 'svelte';
  import { store } from '../lib/store.svelte';
  import { COLLS, place, type Coll, type Site } from '../lib/data';
  import { meant, named, run, terms } from '../lib/query';
  import Glyph from './Glyph.svelte';
  let {
    onhover,
    reach = 0,
    last = null,
  }: { onhover: (s: Site | null) => void; reach?: number; last?: number | null } = $props();
  const ix = $derived(store.ix!),
    f = $derived(store.f);
  /** The same search in the lists that aren't switched on. */
  const others = $derived(
    f.q
      ? (Object.keys(COLLS) as Coll[])
          .filter((c) => !f.colls.includes(c) && ix.has.includes(c))
          .map((c) => ({ c, n: run(ix, { ...f, colls: [c] }, undefined, store.body).length }))
          .filter((x) => x.n)
      : [],
  );
  const words = $derived(terms(f.q));
  // Only the rows down to where somebody has scrolled are built; a spacer keeps the scrollbar honest.
  const ROW = 68;
  let far = $state(
    untrack(
      () =>
        // Always far enough to include the place somebody has just come back from.
        Math.max(Math.ceil(reach / ROW), reach ? store.results.findIndex((s) => s.id === last) : 0) + 40,
    ),
  );
  $effect(() => {
    const need = Math.ceil((reach + 1600) / ROW);
    if (need > untrack(() => far)) far = need + 40;
  });
  const shown = $derived(store.results.slice(0, far)),
    rest = $derived(store.results.length - shown.length);
  const maybe = $derived(f.q && !store.results.length ? meant(ix.sites, f.q) : []);
  /** The same search without the other filters, so a full world never looks empty. */
  const wide = {
    country: '',
    region: '',
    danger: false,
    cats: [],
    from: null,
    to: null,
    box: null,
    pick: undefined,
  };
  const elsewhere = $derived(
    f.q && !store.results.length ? run(ix, { ...f, ...wide }, undefined, store.body).length : 0,
  );
  const reasons = $derived(
    [
      f.region && { t: 'province', p: { region: '' } },
      f.danger && { t: 'in danger', p: { danger: false } },
      f.cats.length && { t: 'category', p: { cats: [] } },
      (f.from || f.to) && { t: 'years', p: { from: null, to: null } },
      f.box && { t: 'map area', p: { box: null } },
      f.pick?.length && { t: 'chosen list', p: { pick: undefined } },
      f.q && { t: 'search text', p: { q: '' } },
      f.country && { t: 'country', p: { country: '' } },
    ].filter(Boolean) as { t: string; p: any }[],
  );
</script>

{#if store.results.length}
  <ul>
    {#each shown as s (s.id)}
      <li>
        <button
          data-id={s.id}
          class={{ hot: store.hover === s.id }}
          onclick={() => store.open(s.id)}
          onmouseenter={() => onhover(s)}
          onmouseleave={() => onhover(null)}
          onfocus={() => onhover(s)}
          onblur={() => onhover(null)}
        >
          <span class="g"><Glyph cat={s.cat} danger={s.danger > 0} /></span>
          <span class="t">
            <span class="n">{s.name}</span><span class="small muted">
              {place(ix, s)}{#if s.parts > 1}<span class="parts">
                  {s.parts} locations
                </span>{/if}{#if f.q && store.body && !named(s, words)}<span class="parts">
                  Mentioned in its description
                </span>{/if}{#if s.danger}<span class="risk">
                  In danger{s.danger > 1 ? ` since ${s.danger}` : ''}
                </span>{/if}
            </span>
          </span>
          <span class="small muted y">{store.measure(s)}</span>
        </button>
      </li>
    {/each}
  </ul>
  {#if rest > 0}<div style="height:{rest * ROW}px"></div>{/if}
{:else if store.waiting.length || store.searching}<p class="busy muted" role="status">Searching every list</p>
{:else}
  <div class="empty">
    <h2 class="carved">
      {elsewhere
        ? `“${f.q}” isn’t in this selection`
        : f.q
          ? `No places match “${f.q}”`
          : 'No places match these filters'}
    </h2>
    {#if elsewhere}<button class="btn primary" onclick={() => store.set(wide)}>
        Search everywhere ({elsewhere.toLocaleString('en')} found)
      </button>{:else if maybe.length}<p class="muted">Did you mean one of these?</p>
      <ul class="maybe">
        {#each maybe as s}<li>
            <button class="link" onclick={() => store.open(s.id)}>{s.name}</button>
          </li>{/each}
      </ul>{:else if f.q}<p class="muted">Try a shorter word, or the name of a country.</p>{/if}
    <div>
      {#each reasons as r}<button class="btn" onclick={() => store.set(r.p)}>
          {r.t === 'search text' ? 'Clear search' : `Any ${r.t}`}
        </button>{/each}
    </div>
  </div>
{/if}
{#if others.length}<div class="also">
    <p class="muted">Also found in lists that are switched off:</p>
    {#each others as o}<button class="btn" onclick={() => store.toggle(o.c)}>
        Add {o.n.toLocaleString('en')}
        {o.n === 1 ? COLLS[o.c].one : COLLS[o.c].many}
      </button>{/each}
  </div>{/if}

<style>
  .busy {
    padding: 24px 16px;
  }
  .also {
    padding: 16px;
    display: grid;
    gap: 8px;
    justify-items: start;
  }
  li {
    content-visibility: auto;
    contain-intrinsic-size: auto 64px;
    border-bottom: 1px solid var(--rule);
  }
  .maybe li {
    border: 0;
    padding: 4px 0;
    contain-intrinsic-size: auto 30px;
  }
  .maybe .link {
    text-align: left;
  }
  button:not(.btn, .link) {
    display: grid;
    grid-template-columns: 16px 1fr auto;
    gap: 12px;
    width: 100%;
    text-align: left;
    padding: 11px 16px;
    min-height: 64px;
  }
  li button:hover,
  li .hot {
    background: var(--tint);
  }
  li button:focus-visible {
    outline-offset: -2px;
  }
  .g {
    padding-top: 3px;
  }
  .t {
    display: grid;
    gap: 2px;
    align-content: center;
  }
  .n {
    font-weight: 550;
    line-height: 1.25rem;
    text-wrap: pretty;
  }
  .y {
    padding-top: 1px;
  }
  .parts::before {
    content: '·';
    margin: 0 6px;
  }
  .risk {
    color: var(--danger);
    font-weight: 550;
  }
  .risk::before {
    content: '·';
    margin: 0 6px;
    color: var(--muted);
  }
  .empty {
    padding: var(--s6) var(--s5);
    display: grid;
    gap: var(--s3);
  }
  h2 {
    font-size: 1.375rem;
    line-height: 1.75rem;
  }
  .empty div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
