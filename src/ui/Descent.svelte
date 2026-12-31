<script lang="ts">
  import { onMount } from 'svelte';
  import type { Detail, Site } from '../lib/data';
  import type { Ground, Look, MapView, Phase, Readout, Section } from '../map/view';
  import { store } from '../lib/store.svelte';
  import { MAIN } from '../lib/views';
  import Icon from './Icon.svelte';
  import Profile from './Profile.svelte';
  let {
    site,
    view,
    read,
    ground,
    look,
    detail,
    phase,
    part,
    onpart,
    onlook,
    onexit,
    onretry,
  }: {
    onretry: () => void;
    phase: Phase;
    detail: Detail | null;
    part: number | null;
    onpart: (i: number | null) => void;
    site: Site;
    view: MapView;
    read: Readout | null;
    ground: Ground | null;
    look: Look;
    onlook: (l: Look) => void;
    onexit: () => void;
  } = $props();
  let exit: HTMLButtonElement;
  onMount(() => exit.focus({ preventScroll: true }));
  // altitude tape: log scale from 100 m to 20,000 km
  const LO = 2,
    HI = 7.3,
    marks: [number, string][] = [
      [1e7, '10,000 km'],
      [1e6, '1,000 km'],
      [4e5, 'Space station'],
      [1e5, '100 km'],
      [1.1e4, 'Airliner'],
      [1e3, '1 km'],
      [1e2, '100 m'],
    ];
  const y = (m: number) => 100 - ((Math.log10(Math.max(100, m)) - LO) / (HI - LO)) * 100;
  const dist = (m: number) =>
    m >= 1e4
      ? `${Math.round(m / 1000).toLocaleString('en')} km`
      : m >= 1000
        ? `${(m / 1000).toFixed(1)} km`
        : `${Math.round(m / 10) * 10} m`;
  const bar = $derived.by(() => {
    if (!read) return null;
    const raw = read.mpp * 120,
      p = 10 ** Math.floor(Math.log10(raw)),
      v = raw / p >= 5 ? 5 * p : raw / p >= 2 ? 2 * p : p;
    return { w: v / read.mpp, t: v >= 1000 ? `${(v / 1000).toLocaleString('en')} km` : `${v} m` };
  });
  let cut = $state.raw<Section | null>(null),
    copied = $state(false);
  const section = () => {
    if (cut) {
      view.section(null);
      cut = null;
    } else view.section((s) => (cut = s));
  };
  $effect(() => {
    if (phase === 'flying') cut = null;
  });
  const main = $derived(MAIN[site.id]);
  /** Every view of this place: the chosen one first, then UNESCO's point or each recorded part. */
  const spots = $derived.by(() => {
    const all = detail?.parts ?? [],
      parts =
        all.length > 1 ? all.map((p, i) => ({ v: i + 1, t: `Part ${i + 1} of ${all.length}: ${p[2]}` })) : [];
    return main
      ? [{ v: -1, t: main.name }, ...(parts.length ? parts : [{ v: 0, t: 'UNESCO’s recorded point' }])]
      : parts;
  });
  const at = $derived(part ?? (main ? -1 : 1)),
    show = (v: number) => onpart(v < 0 ? null : v),
    hop = (d: number) => {
      const i = spots.findIndex((x) => x.v === at);
      show(spots[(i + d + spots.length) % spots.length].v);
    };
  async function copy() {
    try {
      await navigator.clipboard.writeText(store.link(view.cam()));
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      /* the address bar still has it */
    }
  }
  const says = $derived(
    phase === 'flying'
      ? 'Descending'
      : phase === 'loading' || !ground
        ? look === 'imagery'
          ? 'Loading satellite imagery'
          : 'Loading ground detail'
        : ground
          ? [
              ground.reach >= 1000 || (at < 0 && main?.bare)
                ? ''
                : ground.buildings === null
                  ? 'building count didn’t load'
                  : ground.buildings
                    ? `${ground.buildings.toLocaleString('en')} mapped ${ground.buildings === 1 ? 'building' : 'buildings'}`
                    : '',
              ground.relief === null
                ? 'elevation didn’t load'
                : ground.water && ground.relief <= 5
                  ? 'water at the recorded point'
                  : ground.relief > 5
                    ? `${ground.relief.toLocaleString('en')} m of relief within ${ground.reach >= 1000 ? `${ground.reach / 1000} km` : `${ground.reach} m`}`
                    : 'level ground',
            ]
              .filter(Boolean)
              .join(', ')
              .replace(/^./, (c) => c.toUpperCase())
          : 'Descending',
  );
</script>

<div class={['top', { cutting: !!cut }]}>
  <button class="btn" bind:this={exit} aria-label="Back to map" onclick={onexit}>
    <Icon n="back" size={18} /> <span>Back<span class="wide">&nbsp;to map</span></span>
  </button>
  <div class="who">
    <h2 class="carved">{site.name}</h2>
    <p class="small">
      {says}{#if phase === 'ready' && ground?.relief === null}
        <button class="link small" onclick={onretry}>Try again</button>{/if}
    </p>
    <p class="small muted">
      {at < 0
        ? main?.fine
          ? 'Pin: a view chosen by Inscribed. This shows the setting; the monument itself is too small for the terrain data'
          : 'Pin: a view chosen by Inscribed'
        : 'Pin: UNESCO’s recorded point'}{#if detail?.ha && detail.ha >= 100}. The site covers {(
          detail.ha / 100
        ).toLocaleString('en', { maximumFractionDigits: 0 })} km² in all; its boundary isn’t in the open data{/if}
    </p>
    {#if look === 'imagery' && phase === 'ready' && read && read.zoom - view.fine > 1.2}<p
        class="small muted"
      >
        Satellite imagery is coarse at this distance. Survey is sharper here.
      </p>{/if}
    {#if spots.length > 1}<div class="hop">
        <button class="icon-btn" aria-label="Previous part" onclick={() => hop(-1)}>
          <span class="flip"><Icon n="chev" size={18} /></span>
        </button><select
          class="small"
          aria-label="Part of the site"
          value={at}
          onchange={(e) => show(+e.currentTarget.value)}
        >
          {#each spots as p}<option value={p.v}>{p.t}</option>{/each}
        </select><button class="icon-btn" aria-label="Next part" onclick={() => hop(1)}>
          <Icon n="chev" size={18} />
        </button>
      </div>{/if}
  </div>
  <button class="btn" aria-label={copied ? 'Link copied' : 'Copy link'} onclick={copy}>
    <Icon n={copied ? 'check' : 'link'} size={18} />
    <span class="cp">{copied ? 'Link copied' : 'Copy link'}</span>
  </button>
  <div class="seg" role="group" aria-label="Ground style">
    <button aria-pressed={look === 'survey'} onclick={() => onlook('survey')}>Survey</button><button
      aria-pressed={look === 'imagery'}
      onclick={() => onlook('imagery')}
    >
      Satellite
    </button>
  </div>
</div>
{#if read}<div class={['tape', { landed: phase !== 'flying' }]} aria-hidden="true">
    {#each marks as [m, t]}<span class="m" style="top:{y(m)}%">{t}</span>{/each}<span
      class="now"
      style="top:{y(read.altitude)}%"
    >
      {dist(read.altitude)}
    </span>
  </div>{/if}
<div class="ctl" role="group" aria-label="Camera">
  <button class="icon-btn" aria-label="Rotate left" title="Rotate left" onclick={() => view.turn(30)}>
    <Icon n="left" />
  </button><button
    class="icon-btn"
    aria-label="Rotate right"
    title="Rotate right"
    onclick={() => view.turn(-30)}
  >
    <Icon n="right" />
  </button>
  <button class="icon-btn" aria-label="Look more level" title="Look more level" onclick={() => view.tilt(12)}>
    <Icon n="tiltup" />
  </button><button
    class="icon-btn"
    aria-label="Look more downward"
    title="Look more downward"
    onclick={() => view.tilt(-12)}
  >
    <Icon n="tiltdown" />
  </button>
  <button class="icon-btn" aria-label="Move closer" title="Move closer" onclick={() => view.zoom(0.7)}>
    <Icon n="plus" />
  </button><button class="icon-btn" aria-label="Move away" title="Move away" onclick={() => view.zoom(-0.7)}>
    <Icon n="minus" />
  </button>
  <button class="round" onclick={() => view.circle()}>Circle</button><button
    class="round"
    aria-pressed={!!cut}
    disabled={phase === 'flying' || !ground || ground.relief === null}
    onclick={section}
  >
    {cut ? 'Close section' : 'Cut a section'}
  </button>
</div>
{#if cut}<figure class="cut">
    <figcaption class="small">
      <strong>Section A to B</strong><button class="link" onclick={() => view.cut(15)}>Turn 15°</button>
    </figcaption>
    <Profile {cut} />
    <p class="small muted">Drag A or B on the ground. Heights are stretched to fit.</p>
  </figure>{/if}
{#if read && !cut}<p class="read small">
    {#if bar}<span class="bar" style="width:{bar.w}px">{bar.t}</span>{/if}<span>
      {Math.abs(read.lat).toFixed(4)}° {read.lat < 0 ? 'S' : 'N'}, {Math.abs(read.lon).toFixed(4)}° {read.lon <
      0
        ? 'W'
        : 'E'}
    </span>{#if ground && ground.ground !== null}<span>
        Ground {ground.ground.toLocaleString('en')} m
      </span>{/if}
  </p>{/if}
<p class="sr" role="status">
  {ground
    ? `${site.name}. ${says}. ${ground.ground === null ? '' : `Ground level ${ground.ground} metres.`}`
    : ''}
</p>

<style>
  .top {
    position: absolute;
    z-index: 5;
    top: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    gap: 12px;
    align-items: flex-start;
    pointer-events: none;
  }
  .top > * {
    pointer-events: auto;
    box-shadow: var(--float);
  }
  .top > .btn {
    flex: none;
    white-space: nowrap;
  }
  .who {
    min-width: 0;
    background: var(--surface);
    border-radius: var(--r2);
    padding: 9px 16px 10px;
    max-width: 520px;
  }
  h2 {
    font-size: 1.25rem;
    line-height: 1.5625rem;
  }
  .tape .m {
    transition: opacity 0.5s;
  }
  .landed .m {
    opacity: 0 !important;
  }
  .round[aria-pressed='true'] {
    background: var(--tint);
    font-weight: 600;
  }
  .round:disabled {
    color: var(--muted);
  }
  .cut {
    position: absolute;
    z-index: 5;
    left: 50%;
    bottom: 104px;
    transform: translateX(-50%);
    width: min(680px, calc(100% - 24px));
    background: var(--surface);
    border-radius: var(--r2);
    box-shadow: var(--float);
    padding: 10px 16px;
  }
  .cut figcaption {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
  }
  .cut .link {
    margin-left: auto;
  }
  .hop select {
    flex: 1;
    min-width: 0;
    width: 100%;
    max-width: 360px;
    height: 44px;
    border: 0;
    background: none;
    text-overflow: ellipsis;
  }
  .hop {
    display: flex;
    align-items: center;
    margin: 4px -12px -6px;
  }
  .flip {
    transform: scaleX(-1);
  }
  .seg {
    margin-left: auto;
    background: var(--surface);
    border-radius: var(--r);
    display: flex;
    padding: 2px;
  }
  .seg button {
    min-height: 40px;
    padding: 0 14px;
    border-radius: 3px;
  }
  .seg [aria-pressed='true'] {
    background: var(--ink);
    color: #fff;
  }
  @media (forced-colors: active) {
    .seg [aria-pressed='true'] {
      outline: 2px solid Highlight;
      outline-offset: -3px;
    }
  }
  .tape {
    position: absolute;
    z-index: 4;
    right: 20px;
    top: 92px;
    bottom: 120px;
    width: 10px;
    border-right: 1.5px solid var(--ink);
    background: repeating-linear-gradient(to bottom, var(--ink) 0 1px, transparent 1px 10%) right / 6px 100%
      no-repeat;
  }
  .tape span {
    position: absolute;
    right: 16px;
    transform: translateY(-50%);
    white-space: nowrap;
    font-size: 0.8125rem;
    line-height: 1.125rem;
  }
  .m {
    background: rgb(255 255 255 / 0.82);
    padding: 0 5px;
    border-radius: 2px;
    color: var(--muted);
  }
  .now {
    background: var(--accent);
    color: #fff;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 3px;
    z-index: 1;
  }
  .ctl {
    position: absolute;
    z-index: 5;
    left: 50%;
    bottom: 44px;
    transform: translateX(-50%);
    display: flex;
    background: var(--surface);
    border-radius: var(--r2);
    box-shadow: var(--float);
    padding: 2px;
  }
  .round {
    padding: 0 14px;
    border-left: 1px solid var(--rule);
    white-space: nowrap;
  }
  .round:not([aria-pressed='true']):not(:disabled):hover {
    background: var(--tint);
  }
  .read {
    position: absolute;
    z-index: 4;
    left: 16px;
    bottom: 28px;
    display: grid;
    gap: 4px;
    background: rgb(255 255 255 / 0.88);
    padding: 6px 10px;
    border-radius: var(--r);
  }
  .bar {
    border: solid var(--ink);
    border-width: 0 1.5px 1.5px;
    text-align: center;
    min-width: 40px;
  }
  @media (max-width: 767px) {
    .cp,
    .wide {
      display: none;
    }
    .hop select {
      font-size: 1rem;
      max-width: none;
    }
    .cut {
      bottom: 100px;
    }
    .tape {
      right: 12px;
    }
    .tape .m {
      font-size: 0.75rem;
      opacity: 0.85;
    }
    .tape .m:nth-of-type(2),
    .tape .m:nth-of-type(3) {
      display: none;
    }
    .ctl {
      bottom: 44px;
    }
  }
  @media (max-width: 1023px) {
    .top {
      flex-wrap: wrap;
      gap: 8px;
    }
    .who {
      order: 3;
      flex-basis: 100%;
      max-width: none;
    }
    .read {
      bottom: 106px;
      left: 12px;
    }
    .tape {
      top: 150px;
      bottom: 150px;
    }
    .round {
      font-size: 0.8125rem;
      padding: 0 10px;
    }
  }
  @media (max-width: 767px) {
    .ctl {
      flex-wrap: wrap;
      justify-content: center;
      width: 278px;
      bottom: calc(44px + env(safe-area-inset-bottom));
    }
    .round {
      flex: 1;
      min-height: 44px;
      border: 0;
      border-top: 1px solid var(--rule);
    }
    .read {
      bottom: 146px !important;
    }
    .cut {
      bottom: 142px !important;
    }
    .tape {
      bottom: 210px !important;
    }
  }
  /* On small screens the card gives way to the ground. */
  @media (max-width: 767px) and (max-height: 700px) {
    .who p,
    .tape,
    .read {
      display: none;
    }
    h2 {
      font-size: 1.0625rem;
      line-height: 1.3125rem;
    }
  }
  @media (max-height: 420px) and (max-width: 500px) {
    .who {
      display: none;
    }
  }
  /* While a section is open on a small screen, the line on the ground matters more than the title. */
  @media (max-width: 767px), (max-height: 520px) {
    .cutting .who,
    .cutting .seg,
    .cutting ~ .tape {
      display: none;
    }
  }
  @media (max-height: 520px) {
    .cut {
      left: auto;
      right: 8px;
      bottom: 8px !important;
      width: 44%;
      transform: none;
    }
    .cutting ~ .ctl {
      left: calc(27% + 4px);
      bottom: 36px;
    }
    .cutting ~ .ctl .icon-btn {
      display: none;
    }
    .tape,
    .read,
    .who p {
      display: none;
    }
  }
</style>
