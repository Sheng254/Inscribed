<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { COLLS, place, type Site } from '../lib/data';
  import { bands, finding, loadLand, type Band, type LandSet } from '../lib/land';
  import { store } from '../lib/store.svelte';
  let {
    from,
    onopen,
    onlist,
  }: {
    from: (s: Site) => [number, number] | null;
    onopen: (id: number) => void;
    onlist: (ids: number[]) => void;
  } = $props();
  let box: HTMLElement,
    cv: HTMLCanvasElement,
    land = $state.raw<LandSet | null>(null),
    failed = $state(false),
    w = $state(0),
    h = $state(0),
    full = $state(0),
    tip = $state.raw<{ s: Site; x: number; y: number; h: number } | null>(null),
    find = $state<HTMLElement>();
  interface Tile {
    id: number;
    key: string;
    x: number;
    y: number;
    w: number;
    fx: number;
    fy: number;
    fw: number;
    tx: number;
    ty: number;
    tw: number;
    d: number;
  }
  let tiles: Tile[] = [],
    heads = $state.raw<{ b: Band; y: number; h: number }[]>([]),
    raf = 0,
    start = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
    dpr = Math.min(devicePixelRatio, 2);
  const sites = $derived(store.results.filter((s) => s.coll !== 't')),
    kinds = $derived(store.f.colls.filter((c) => c !== 't').join(''));
  const groups = $derived(land ? bands(store.lens, sites, land) : []),
    says = $derived(land ? finding(store.lens, sites, land) : '');
  const unplaced = $derived(land ? sites.filter((s) => !((land!.by.get(s.id)?.cell ?? -1) >= 0)).length : 0);
  const narrow = $derived(w < 700),
    label = $derived(narrow ? 0 : 158);
  const load = () => {
    failed = false;
    const k = kinds;
    if (!k) return;
    loadLand([...k] as any).then(
      (l) => k === kinds && (land = l),
      () => (failed = true),
    );
  };
  $effect(() => {
    kinds;
    untrack(load);
  });
  onMount(() => {
    const ro = new ResizeObserver(() => {
      w = box.clientWidth;
      h = box.clientHeight;
    });
    ro.observe(box);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  });

  /** Rows as tall as they need to be: the largest tile size at which every group fits. */
  function lay(B: Band[], W: number, H: number) {
    const top = 70 + (find?.offsetHeight ?? 50) + 14,
      foot = innerWidth < 768 ? Math.max(150, H * 0.5) : 56;
    const gap = narrow ? 24 : 10,
      wide = W - label - 32,
      fit = (tw: number) => {
        const th = tw,
          n = Math.max(1, Math.floor(wide / tw));
        return B.reduce((a, b) => a + Math.max(Math.ceil(b.ids.length / n) * th, narrow ? th : 40) + gap, 0);
      };
    let tw = 96;
    // Never smaller than a pointer or fingertip can hit; a tall wall scrolls instead.
    const least = matchMedia('(pointer: coarse)').matches ? 24 : 9;
    while (tw > least && fit(tw) > H - top - foot) tw -= 0.25;
    // Fill the row exactly, so the wall lines up with the page on both sides.
    if (tw < 96) tw = wide / Math.max(1, Math.floor(wide / tw));
    const th = tw,
      n = Math.max(1, Math.round(wide / tw)),
      out: { id: number; key: string; x: number; y: number }[] = [],
      hs: { b: Band; y: number; h: number }[] = [];
    let y = top + (narrow ? 18 : 6);
    for (const b of B) {
      const hh = Math.max(Math.ceil(b.ids.length / n) * th, narrow ? th : 40);
      hs.push({ b, y, h: hh });
      b.ids.forEach((id, i) =>
        out.push({ id, key: `${id}`, x: 16 + label + (i % n) * tw, y: y + Math.floor(i / n) * th }),
      );
      y += hh + gap;
    }
    return { out, hs, tw, tall: Math.max(H, Math.ceil(y + foot - gap)) };
  }
  $effect(() => {
    const B = groups,
      W = w,
      H = h;
    if (!land || !W || !H || !kinds) {
      tiles = [];
      heads = [];
      paint();
      return;
    }
    const { out, hs, tw, tall } = lay(B, W, H);
    full = tall;
    heads = hs;
    tip = null;
    const old = new Map<string, Tile[]>(),
      any = new Map<number, Tile>();
    for (const t of tiles) {
      const l = old.get(t.key);
      if (l) l.push(t);
      else old.set(t.key, [t]);
      if (!any.has(t.id)) any.set(t.id, t);
    }
    const first = !tiles.length;
    tiles = out.map((o, i) => {
      const was = old.get(o.key)?.shift(),
        site = store.ix!.byId.get(o.id)!,
        p = was ? null : first ? untrack(() => from(site)) : null,
        sib = any.get(o.id);
      const [fx, fy, fw] = was
        ? [was.x, was.y, was.w]
        : p
          ? [p[0], p[1], 5]
          : sib
            ? [sib.x, sib.y, sib.w]
            : [o.x + tw / 2, o.y + tw / 2, 0];
      return {
        id: o.id,
        key: o.key,
        x: fx,
        y: fy,
        w: fw,
        fx,
        fy,
        fw,
        tx: o.x,
        ty: o.y,
        tw,
        d: (i / Math.max(1, out.length)) * 320,
      };
    });
    start = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(step);
  });
  const lit = $derived(store.hover ?? store.site);
  $effect(() => {
    lit;
    if (land && !raf) paint();
  });
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  function step(now: number) {
    let on = false;
    for (const t of tiles) {
      const k = calm ? 1 : Math.max(0, Math.min(1, (now - start - t.d) / 780));
      if (k < 1) on = true;
      const e = ease(k);
      t.x = t.fx + (t.tx - t.fx) * e;
      t.y = t.fy + (t.ty - t.fy) * e;
      t.w = t.fw + (t.tw - t.fw) * e;
    }
    paint();
    raf = on ? requestAnimationFrame(step) : 0;
  }
  function paint() {
    if (!cv || !land) return;
    const { per, cell, by } = land;
    const g = cv.getContext('2d')!;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(full * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(full * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, full);
    g.imageSmoothingQuality = 'high';
    const pick = untrack(() => lit);
    for (const t of tiles) {
      const l = by.get(t.id),
        i = l?.cell ?? -1,
        q = t.w > 14 ? t.w - 1 : t.w - 0.5;
      if (q < 0.5) continue;
      g.globalAlpha = pick !== null && t.id !== pick ? 0.45 : 1;
      if (i < 0) {
        g.fillStyle = '#C6CECB';
        g.fillRect(t.x, t.y, q, q);
      } else g.drawImage(l!.sheet, (i % per) * cell, Math.floor(i / per) * cell, cell, cell, t.x, t.y, q, q);
    }
    g.globalAlpha = 1;
    for (const t of tiles)
      if (t.id === pick) {
        g.lineWidth = 5;
        g.strokeStyle = '#fff';
        g.strokeRect(t.x - 1, t.y - 1, t.w + 1, t.w + 1);
        g.lineWidth = 2.5;
        g.strokeStyle = '#0B655D';
        g.strokeRect(t.x - 1, t.y - 1, t.w + 1, t.w + 1);
      }
  }
  function hit(e: PointerEvent | MouseEvent) {
    const r = cv.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    return tiles.find((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.w) ?? null;
  }
  function move(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const t = hit(e),
      s = t && store.ix!.byId.get(t.id);
    store.hover = s ? s.id : null;
    tip = s && t ? { s, x: Math.max(130, Math.min(w - 130, t.x + t.w / 2)), y: t.y, h: t.w } : null;
  }
  const m = (v: number) => `${(Math.round(v / 10) * 10).toLocaleString('en')} m`;
</script>

<!-- Focusable, so the arrow keys can scroll it. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class={['lens', { narrow }]}
  bind:this={box}
  role="region"
  aria-label="Places by their land"
  tabindex="0"
>
  <p class="find" bind:this={find}>
    {says}{#if says && unplaced}<span class="small muted gone">
        {unplaced}
        {unplaced === 1 ? 'has' : 'have'} no recorded point, so {unplaced === 1 ? 'it isn’t' : 'they aren’t'} drawn.
      </span>{/if}
  </p>
  {#if failed}<div class="mid">
      <p>The terrain figures didn't load.</p>
      <button class="btn" onclick={load}>Try again</button>
    </div>{:else if !kinds}<p class="mid">
      Living traditions belong to countries, not to a spot, so there is no land to draw. Add another
      collection to compare places.
    </p>{:else if !land}<p class="mid" role="status">Drawing the land</p>{:else if !groups.length}<p
      class="mid"
    >
      {store.lens === 'reason' && sites.length
        ? 'Only World Heritage sites are listed for these ten reasons. Add World Heritage to see them.'
        : 'No places match these filters.'}
    </p>{/if}
  <canvas
    bind:this={cv}
    style="width:{w}px;height:{full}px"
    aria-hidden="true"
    onpointermove={move}
    onpointerleave={() => {
      store.hover = null;
      tip = null;
    }}
    onclick={(e) => {
      const t = hit(e);
      if (!t) return;
      onopen(t.id);
      // The place's page covers the lower half of a phone; keep the chosen square above it.
      if (innerWidth < 768) box.scrollTo({ top: t.y - 130, behavior: calm ? 'auto' : 'smooth' });
    }}
  ></canvas>
  <ul class="heads" aria-label="Groups">
    {#each heads as { b, y, h: hh } (b.key)}<li
        style="top:{narrow ? y - 20 : y}px;{narrow ? '' : `height:${hh}px`}"
      >
        <button onclick={() => onlist(b.ids)} disabled={!b.ids.length} title="List these places">
          <strong>{b.name}</strong>
          <span class="small muted">{b.ids.length.toLocaleString('en')}{b.note ? `, ${b.note}` : ''}</span>
        </button>
      </li>{/each}
  </ul>
  <p class="key small muted" style="top:{full - (innerWidth < 768 ? Math.max(140, h * 0.5 - 10) : 46)}px">
    Each square is 10 km of real land around the recorded point.<span class="ramp" aria-hidden="true"
    ></span>Colour is height: sea level to 5,500 m.
  </p>
  {#if tip && land}<div
      class={['tip', { under: tip.y < 330 }]}
      aria-hidden="true"
      style="left:{tip.x}px;top:{tip.y < 330 ? tip.y + tip.h + 10 : tip.y - 10}px"
    >
      {#if (land.by.get(tip.s.id)?.cell ?? -1) >= 0}<img
          src="./data/land/{tip.s.id}.webp"
          alt=""
          width="236"
          height="150"
        />{/if}<strong>{tip.s.name}</strong><span class="small muted">
        {tip.s.coll === 'w' ? '' : `${COLLS[tip.s.coll].one.replace(/^./, (c) => c.toUpperCase())}, `}{place(
          store.ix!,
          tip.s,
        )}, {tip.s.year}
      </span>{#if (land.by.get(tip.s.id)?.cell ?? -1) >= 0}<span class="small">
          About {m(land.by.get(tip.s.id)!.ground)} above sea level. Land varies by {m(
            land.by.get(tip.s.id)!.relief,
          )} within 5 km.
        </span>{/if}
    </div>{/if}
</div>

<style>
  .lens {
    position: absolute;
    inset: 0;
    background: var(--bg);
    z-index: 4;
    overflow: hidden auto;
    animation: in 0.35s;
  }
  @keyframes in {
    from {
      opacity: 0;
    }
  }
  .find {
    position: absolute;
    z-index: 1;
    left: 16px;
    right: 16px;
    top: 70px;
    font-size: 1.125rem;
    line-height: 1.4;
    font-weight: 500;
    text-wrap: balance;
    max-width: 62ch;
  }
  .narrow .heads li {
    width: auto;
    right: 16px;
    border: 0;
    padding: 0;
  }
  .narrow .heads strong {
    display: inline;
    font-size: 0.875rem;
  }
  canvas {
    display: block;
  }
  .lens > canvas {
    position: absolute;
    top: 0;
    left: 0;
    cursor: pointer;
  }
  .heads li {
    position: absolute;
    left: 16px;
    width: 146px;
    pointer-events: none;
    border-top: 1px solid var(--rule);
    padding-top: 3px;
  }
  .heads button {
    pointer-events: auto;
    text-align: left;
    min-height: 24px;
  }
  .heads button:hover strong {
    text-decoration: underline;
  }
  .gone {
    display: block;
    font-weight: 400;
  }
  .lens:focus-visible {
    outline-offset: -3px;
  }
  .heads strong {
    font-weight: 600;
    display: block;
    line-height: 1.3;
  }
  .key {
    position: absolute;
    left: 16px;
    right: 16px;
    pointer-events: none;
  }
  .mid {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 12px;
    pointer-events: none;
  }
  .mid .btn {
    pointer-events: auto;
  }
  p.mid {
    max-width: 44ch;
    margin: auto;
    text-align: center;
  }
  .tip {
    position: absolute;
    z-index: 7;
    width: 260px;
    transform: translate(-50%, -100%);
    background: var(--surface);
    box-shadow: var(--float);
    border-radius: var(--r2);
    padding: 10px 12px;
    display: grid;
    gap: 1px;
    pointer-events: none;
  }
  .tip.under {
    transform: translate(-50%, 0);
  }
  .tip img {
    width: 236px;
    height: 150px;
    object-fit: cover;
    border-radius: 3px;
    background: var(--land);
  }
  .ramp {
    display: inline-block;
    width: 120px;
    height: 9px;
    margin: 0 8px 0 14px;
    border-radius: 2px;
    forced-color-adjust: none;
    background: linear-gradient(
      90deg,
      #96b596,
      #b0c59d 8%,
      #d1d0a0 18%,
      #ddc184 30%,
      #c99b65 45%,
      #a77452 60%,
      #926c60 74%,
      #c4bab8 87%,
      #fafafa
    );
    border: 1px solid var(--rule);
  }
  .tip strong {
    font-weight: 600;
    line-height: 1.3;
    margin-top: 4px;
  }
  @media (max-width: 767px) {
    .find {
      font-size: 0.9375rem;
      top: 62px;
    }
    .key {
      font-size: 0.75rem;
      line-height: 1.3;
    }
  }
</style>
