<script lang="ts">
  import { COLLS, place, type Site } from '../lib/data';
  import { loadLand, share, standout, type LandSet } from '../lib/land';
  import { store } from '../lib/store.svelte';
  let { site, ha = null }: { site: Site; ha?: number | null } = $props();
  let set = $state.raw<LandSet | null>(null);
  $effect(() => {
    const c = site.coll;
    loadLand([c]).then(
      (l) => c === site.coll && (set = l),
      () => {},
    );
  });
  const all = $derived(`all ${site.coll === 'w' ? 'sites' : COLLS[site.coll].many}`),
    big = $derived(site.coll !== 'w');
  const l = $derived(set?.by.get(site.id)),
    round = (v: number) => `${(Math.round(v / 10) * 10).toLocaleString('en')} m`;
  /** Plain words for where a value falls among all the sites. */
  const rank = (p: number, more: string, less: string) =>
    p >= 0.995
      ? `${more} than almost all the others`
      : p >= 0.5
        ? `${more} than ${Math.round(p * 100)}% of ${all}`
        : p < 0.005
          ? `among the ${less === 'lower' ? 'lowest' : 'gentlest'} of all`
          : `${less} than ${Math.round((1 - p) * 100)}% of ${all}`;
  const first = $derived(
    set ? standout(site, store.ix!.sites, set, store.ix!.countries[site.countries[0]]?.name ?? '') : [],
  );
  const like = $derived((l?.like ?? []).flatMap((id) => store.ix!.byId.get(id) ?? []));
  const rows = $derived(
    l && set
      ? [
          {
            t: 'Height',
            v: round(l.ground),
            p: share(set.ground, l.ground),
            say: rank(share(set.ground, l.ground), 'higher', 'lower'),
            k: 'height' as const,
            a: 'Lowest',
            z: 'Highest',
          },
          {
            t: 'Rise and fall within 5 km',
            v: round(l.relief),
            p: share(set.relief, l.relief),
            say: rank(share(set.relief, l.relief), 'more rugged', 'gentler'),
            k: 'rugged' as const,
            a: 'Flattest',
            z: 'Most rugged',
          },
        ]
      : [],
  );
</script>

{#if l && l.cell >= 0}<section>
    <h2>The land here</h2>
    {#each first as t}<p class="first">{t}</p>{/each}
    <p class="small muted">
      The 10 km around the point UNESCO records.{#if big && ha && ha > 20000}
        The whole {COLLS[site.coll].one} covers {Math.round(ha / 100).toLocaleString('en')} km².{/if}
    </p>
    <div class="pic">
      <img
        src="./data/land/{site.id}.webp"
        alt="Shaded relief of the 10 km around {site.name}"
        width="240"
        height="240"
        loading="lazy"
      /><i aria-hidden="true"></i><span class="small">10 km across</span>
    </div>
    {#each rows as r}<div class="row">
        <p><span>{r.t}</span><strong>about {r.v}</strong></p>
        <div class="bar" aria-hidden="true"><i style="left:{r.p * 100}%"></i></div>
        <p class="ends small muted" aria-hidden="true"><span>{r.a}</span><span>{r.z}</span></p>
        <p class="small">
          {r.say.replace(/^./, (c) => c.toUpperCase())}.
          <button class="link" onclick={() => store.look2(r.k)}>
            Compare {r.k === 'height' ? 'its height' : 'its ruggedness'}
          </button>
        </p>
      </div>{/each}
  </section>
  {#if like.length}<section>
      <h2>Similar land, far away</h2>
      <p class="small muted">
        Matched on height, slopes and shape, in other countries. Choose one to compare.
      </p>
      <ul class="like">
        {#each like as s (s.id)}<li>
            <button onclick={() => store.compare(s.id)}>
              <img src="./data/land/{s.id}.webp" alt="" width="240" height="240" loading="lazy" />
              <span class="n">{s.name}</span><span class="small muted">{place(store.ix!, s)}</span>
            </button>
          </li>{/each}
      </ul>
    </section>{/if}{/if}

<style>
  section {
    padding: var(--s4) var(--s4) 0;
  }
  h2 {
    font-size: 0.9375rem;
    line-height: 1.45;
    font-weight: 600;
    border-top: 1px solid var(--rule);
    padding-top: var(--s3);
    margin-bottom: 8px;
  }
  .pic {
    position: relative;
    height: 200px;
    border-radius: var(--r);
    overflow: hidden;
    background: var(--land);
  }
  .pic img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .pic i {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 14px;
    height: 14px;
    margin: -7px;
    border: 2.5px solid #fff;
    border-radius: 50%;
    box-shadow:
      0 0 0 2px var(--accent),
      inset 0 0 0 2px var(--accent);
  }
  .pic span {
    position: absolute;
    left: 8px;
    bottom: 8px;
    background: rgb(255 255 255 / 0.9);
    padding: 1px 7px;
    border-radius: 3px;
  }
  .first {
    font-size: 1.0625rem;
    line-height: 1.45rem;
    font-weight: 500;
    margin-bottom: 6px;
    text-wrap: pretty;
  }
  .like {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 6.2rem), 1fr));
    gap: 10px;
    margin-top: 10px;
  }
  .like button {
    display: grid;
    gap: 2px;
    align-content: start;
    width: 100%;
    height: 100%;
    text-align: left;
  }
  .like img {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
    object-fit: cover;
    border-radius: var(--r);
    margin-bottom: 4px;
  }
  .like .n {
    font-size: 0.875rem;
    line-height: 1.2rem;
    font-weight: 600;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .like button:hover .n {
    text-decoration: underline;
  }
  .row {
    padding-top: 14px;
  }
  .row p:first-child {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  strong {
    font-weight: 600;
  }
  .bar {
    position: relative;
    height: 6px;
    margin: 8px 0 3px;
    border-radius: 3px;
    background: linear-gradient(90deg, #b0c59d, #ddc184 45%, #a77452 80%, #926c60);
  }
  .bar i {
    position: absolute;
    top: -5px;
    width: 4px;
    height: 16px;
    margin-left: -2px;
    background: var(--ink);
    border: 1px solid #fff;
    border-radius: 2px;
    box-sizing: content-box;
  }
  .ends {
    display: flex;
    justify-content: space-between;
  }
</style>
