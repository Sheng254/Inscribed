<script lang="ts">
  import type { Section } from '../map/view';
  let { cut }: { cut: Section } = $props();
  const p = $derived.by(() => {
    const h = cut.heights,
      lo = Math.min(...h),
      hi = Math.max(...h),
      span = Math.max(hi - lo, 10),
      up = (v: number) => 96 - ((v - lo) / span) * 78;
    return {
      lo: Math.round(lo),
      hi: Math.round(hi),
      d: 'M' + h.map((v, i) => `${((i / (h.length - 1)) * 1000).toFixed(1)} ${up(v).toFixed(1)}`).join('L'),
    };
  });
  const long = $derived(
    cut.metres >= 1000 ? `${(cut.metres / 1000).toFixed(1)} km` : `${Math.round(cut.metres / 10) * 10} m`,
  );
  const n = (v: number) => v.toLocaleString('en');
</script>

<div class="plot">
  {#if cut.pin !== null}<span class="pin" style="left:{cut.pin * 100}%"><i>Pin</i></span>{/if}
  <svg
    viewBox="0 0 1000 100"
    preserveAspectRatio="none"
    role="img"
    aria-label={`Elevation from A to B over ${long}, lowest ${p.lo} metres, highest ${p.hi} metres`}
  >
    <path d="{p.d}L1000 100 0 100z" fill="var(--tint)" /><path
      d={p.d}
      fill="none"
      stroke="var(--accent)"
      stroke-width="2"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</div>
<p class="ends small muted">
  <span>A</span><span>{long} across, {n(p.lo)} to {n(p.hi)} m</span><span>B</span>
</p>

<style>
  .plot {
    position: relative;
    height: 92px;
    margin: 6px 0 0;
    border-bottom: 1px solid var(--ink);
  }
  svg {
    width: 100%;
    height: 100%;
  }
  .ends {
    display: flex;
    justify-content: space-between;
  }
  .pin {
    position: absolute;
    z-index: 1;
    top: 0;
    bottom: 0;
    border-left: 1.5px dashed var(--accent);
  }
  i {
    position: absolute;
    top: -2px;
    left: 4px;
    font-style: normal;
    font-size: 0.75rem;
    line-height: 1rem;
    font-weight: 600;
    white-space: nowrap;
    color: var(--accent);
    background: rgb(255 255 255 / 0.85);
    padding: 0 3px;
  }
  @media (max-height: 520px) {
    .plot {
      height: 56px;
    }
  }
</style>
