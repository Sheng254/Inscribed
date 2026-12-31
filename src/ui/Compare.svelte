<script lang="ts">
  import { untrack } from 'svelte';
  import { CATS, loadDetail, place, type Detail, type Site } from '../lib/data';
  import { loadLand, REASON, type Land } from '../lib/land';
  import { named, terms, textMatch } from '../lib/query';
  import { store } from '../lib/store.svelte';
  import { slice } from '../map/ground';
  import Glyph from './Glyph.svelte';
  import Icon from './Icon.svelte';
  // Two places drawn at one scale, so the difference on screen is the difference on the ground.
  let { a, b }: { a: Site; b: Site | null } = $props();
  interface Side {
    heights: number[] | null;
    land: Land | undefined;
    detail: Detail | null;
  }
  let box: HTMLDialogElement,
    q = $state(''),
    sides = $state.raw<Side[]>([]),
    failed = $state(false),
    copied = $state(false),
    round = $state(0),
    wide = $state(600),
    high = $state(130);
  $effect(() => {
    box.showModal();
    return () => box.close();
  });
  const both = $derived(b ? [a, b] : []);
  $effect(() => {
    const now = both;
    round;
    sides = [];
    failed = false;
    if (!now.length) return;
    let stale = false;
    Promise.all(
      now.map(async (s): Promise<Side> => {
        const [heights, land, detail] = await Promise.all([
          slice(s.lon!, s.lat!).catch(() => null),
          loadLand([s.coll]).then(
            (l) => l.by.get(s.id),
            () => undefined,
          ),
          loadDetail(s.id).catch(() => null),
        ]);
        return { heights, land, detail };
      }),
    ).then((r) => {
      if (stale) return;
      sides = r;
      failed = r.some((x) => !x.heights);
    });
    return () => (stale = true);
  });
  const COLOURS = ['var(--accent)', '#a8480f'];
  const plot = $derived.by(() => {
    if (sides.length < 2 || sides.some((s) => !s.heights)) return null;
    const lows = sides.map((s) => Math.min(...s.heights!)),
      top = Math.max(50, ...sides.map((s, i) => Math.max(...s.heights!) - lows[i])),
      step = [10, 25, 50, 100, 250, 500, 1000, 2000].find((x) => top / x <= 4) ?? 2000;
    return {
      top,
      ticks: Array.from({ length: Math.floor(top / step) }, (_, i) => (i + 1) * step),
      lines: sides.map(
        (s, i) =>
          'M' +
          s
            .heights!.map(
              (h, k) =>
                `${((k / (s.heights!.length - 1)) * 1000).toFixed(1)} ${(200 - ((h - lows[i]) / top) * 186).toFixed(1)}`,
            )
            .join('L'),
      ),
      // How far the picture is stretched, as drawn on this screen.
      stretch: Math.max(1, Math.round((10000 * high) / (wide * top * 1.075))),
    };
  });
  const m = (v: number) => `${(Math.round(v / 10) * 10).toLocaleString('en')} m`;
  const said = $derived.by(() => {
    const [x, y] = sides.map((s) => s.land);
    if (!x || !y || !b) return '';
    const [hi, lo, s, t] = x.relief >= y.relief ? [x, y, a, b] : [y, x, b, a],
      k = hi.relief / Math.max(lo.relief, 1);
    if (hi.relief - lo.relief < 20 || k < 1.05)
      return 'The land rises and falls by about the same amount at both.';
    return `The land around ${s.name} rises and falls ${k >= 10 ? 'more than 10 times' : k >= 1.95 ? `${Math.round(k)} times` : `${Math.round((k - 1) * 100)}% more`}${k >= 1.95 ? ' as much' : ''} ${k >= 1.95 ? 'as' : 'than'} the land around ${t.name}.`;
  });
  const rows = $derived.by(() => {
    if (!b || sides.length < 2) return [];
    const each = (f: (s: Site, x: Side) => string) => [f(a, sides[0]), f(b, sides[1])];
    return [
      { t: 'Height at the recorded point', v: each((_, x) => (x.land ? m(x.land.ground) : 'Not known')) },
      { t: 'Rise and fall within 5 km', v: each((_, x) => (x.land ? m(x.land.relief) : 'Not known')) },
      { t: 'Kind', v: each((s) => CATS[s.cat]) },
      { t: 'Listed', v: each((s) => String(s.year)) },
      {
        t: 'Area',
        v: each((_, x) =>
          x.detail?.ha
            ? `${(x.detail.ha / 100).toLocaleString('en', { maximumFractionDigits: x.detail.ha < 1000 ? 1 : 0 })} km²`
            : 'Not recorded',
        ),
      },
      ...(a.coll === 'w' || b.coll === 'w'
        ? [
            {
              t: 'Why it was inscribed',
              v: each((s, x) =>
                s.coll === 'w'
                  ? x.detail?.criteria.map((c) => REASON[c]).join(', ') || 'Not known'
                  : 'Not on this list',
              ),
            },
          ]
        : []),
    ];
  });
  const found = $derived.by(() => {
    const pool = store.ix!.sites.filter((s) => s.lon !== null && s.id !== a.id);
    if (q.trim()) {
      const w = terms(q),
        hit = textMatch(pool, q);
      return [...hit].sort((x, y) => +named(y, w) - +named(x, w)).slice(0, 8);
    }
    return [274, 403, 80, 120, 668, 447].flatMap((id) => pool.find((s) => s.id === id) ?? []).slice(0, 5);
  });
  const choose = (id: number) => {
    q = '';
    store.compare(id);
  };
  const close = () => untrack(() => store.compare(null));
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      /* the address bar has it too */
    }
  }
</script>

<dialog
  bind:this={box}
  aria-labelledby="cmp"
  oncancel={(e) => {
    e.preventDefault();
    close();
  }}
>
  <div class="in">
    <header>
      <!-- svelte-ignore a11y_autofocus -->
      <h2 id="cmp" class="carved" tabindex="-1" autofocus>
        {b ? 'Two places at one scale' : `Compare ${a.name} with`}
      </h2>
      <button class="icon-btn" aria-label="Close" onclick={close}><Icon n="x" /></button>
    </header>
    {#if !b}
      <label class="small" for="cq">Find a place</label>
      <input id="cq" type="search" bind:value={q} placeholder="Place or country" autocomplete="off" />
      {#if !q.trim()}<p class="small muted">Or try one of these</p>{/if}
      <ul class="pick" aria-label="Places to compare with">
        {#each found as s (s.id)}<li>
            <button onclick={() => choose(s.id)}>
              <Glyph cat={s.cat} danger={s.danger > 0} /><span>
                {s.name}<br /><span class="small muted">{place(store.ix!, s)}</span>
              </span>
            </button>
          </li>{:else}<li class="muted">No place found. Try a shorter word.</li>{/each}
      </ul>
    {:else}
      {#if said}<p class="said">{said}</p>{/if}
      <div class="pair">
        {#each both as s, i (s.id)}<section>
            <h3><i class="dot" style="background:{COLOURS[i]}"></i>{s.name}</h3>
            <p class="small muted">{place(store.ix!, s)}</p>
            <img
              src="./data/land/{s.id}.webp"
              alt="Shaded relief of the 10 km around {s.name}"
              width="240"
              height="240"
            />
          </section>{/each}
      </div>
      {#if plot}
        <h3>The same slice through both</h3>
        <div class="plot" bind:clientWidth={wide} bind:clientHeight={high}>
          <svg
            viewBox="0 0 1000 200"
            preserveAspectRatio="none"
            role="img"
            aria-label={`Heights from west to east over 10 km. ${both.map((s, i) => `${s.name}: from ${m(Math.min(...sides[i].heights!))} to ${m(Math.max(...sides[i].heights!))}`).join('. ')}`}
          >
            {#each plot.ticks as t}<line
                x1="0"
                x2="1000"
                y1={200 - (t / plot.top) * 186}
                y2={200 - (t / plot.top) * 186}
              />{/each}
            {#each plot.lines as d, i}<path
                {d}
                stroke={COLOURS[i]}
                stroke-dasharray={i ? '7 4' : undefined}
              />{/each}
          </svg>
          {#each plot.ticks as t}<span class="small" style="bottom:{(t / plot.top) * 93}%">
              {t.toLocaleString('en')} m
            </span>{/each}
        </div>
        <p class="small muted ends"><span>West</span><span>10 km</span><span>East</span></p>
        <p class="small muted">
          Each line starts from its own lowest ground, so only the shape is compared.{plot.stretch > 1
            ? ` Heights are stretched about ${plot.stretch} times, equally for both.`
            : ''} It crosses the point UNESCO records.
        </p>
      {:else if failed}<p>
          The elevation didn’t load. <button class="link" onclick={() => round++}>Try again</button>
        </p>{:else}<p class="muted" role="status">Measuring both places</p>{/if}
      {#if rows.length}<table>
          <thead>
            <tr>
              <th><span class="sr">Fact</span></th>{#each both as s}<th scope="col">{s.name}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each rows as r}<tr>
                <th scope="row">{r.t}</th>
                {#each r.v as v}<td>{v}</td>{/each}
              </tr>{/each}
          </tbody>
        </table>{/if}
      <p class="acts">
        <button class="btn" onclick={copy}>
          <Icon n={copied ? 'check' : 'link'} size={18} />
          {copied ? 'Link copied' : 'Copy link'}
        </button>
        <button class="btn" onclick={() => store.compare(0)}>Choose another</button>
        <button class="btn" onclick={() => store.open(b!.id)}>Open {b.name}</button>
      </p>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    border: 0;
    border-radius: var(--r2);
    padding: 0;
    width: min(760px, calc(100vw - 24px));
    max-height: 92dvh;
    box-shadow: var(--float);
    color: var(--ink);
  }
  dialog::backdrop {
    background: rgb(23 33 31 / 0.45);
  }
  .in {
    padding: 16px 24px 24px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: start;
    gap: 12px;
  }
  h2 {
    font-size: 1.5rem;
    line-height: 1.9rem;
    padding-top: 6px;
  }
  h2:focus {
    outline: none;
  }
  h3 {
    font-size: 0.9375rem;
    line-height: 1.3rem;
    font-weight: 600;
  }
  .said {
    font-size: 1.125rem;
    line-height: 1.6rem;
  }
  input {
    min-height: 44px;
    border: 1px solid var(--control);
    border-radius: var(--r);
    padding: 0 12px;
    font: inherit;
    background: var(--surface);
    color: inherit;
  }
  .pick button {
    display: grid;
    grid-template-columns: 16px 1fr;
    gap: 12px;
    width: 100%;
    min-height: 52px;
    padding: 8px 4px;
    text-align: left;
    border-bottom: 1px solid var(--rule);
  }
  .pick button:hover {
    background: var(--tint);
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .pair section {
    display: grid;
    grid-template-rows: subgrid;
    grid-row: span 3;
    gap: 2px;
  }
  .pair img {
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-radius: var(--r);
    margin-top: 6px;
  }
  .dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    margin-right: 7px;
  }
  .plot {
    position: relative;
    height: clamp(120px, 20vw, 136px);
    border-bottom: 1px solid var(--ink);
    margin-right: 4rem;
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  svg line {
    stroke: var(--rule);
    vector-effect: non-scaling-stroke;
  }
  svg path {
    fill: none;
    stroke-width: 2.25;
    vector-effect: non-scaling-stroke;
  }
  .plot span {
    position: absolute;
    left: calc(100% + 6px);
    white-space: nowrap;
    transform: translateY(50%);
    color: var(--muted);
  }
  .ends {
    margin-right: 4rem;
    display: flex;
    justify-content: space-between;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    table-layout: fixed;
    overflow-wrap: break-word;
  }
  th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 9px 10px 9px 0;
    border-bottom: 1px solid var(--rule);
    font-weight: 400;
  }
  thead th {
    font-weight: 600;
  }
  tbody th {
    color: var(--muted);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  @media (max-width: 767px) {
    .in {
      padding: 12px 16px calc(16px + env(safe-area-inset-bottom));
    }
    th,
    td {
      font-size: 0.875rem;
    }
  }
</style>
