<script lang="ts">
  import type { Cat } from '../lib/data';
  let { cat, danger = false, size = 16 }: { cat: Cat; danger?: boolean; size?: number } = $props();
  const r = $derived(danger ? 3.6 : 5);
</script>

<svg width={size} height={size} viewBox="-8 -8 16 16" aria-hidden="true" style="flex:none">
  {#each danger ? [{ k: 6.6, f: 'none', s: 'var(--danger)' }, { k: r, f: `var(--${cat})`, s: 'none' }] : [{ k: r, f: `var(--${cat})`, s: 'none' }] as g}
    {#if cat === 'c'}<rect
        x={-g.k * 0.9}
        y={-g.k * 0.9}
        width={g.k * 1.8}
        height={g.k * 1.8}
        fill={g.f}
        stroke={g.s}
        stroke-width="1.4"
      />
    {:else if cat === 'n'}<circle r={g.k} fill={g.f} stroke={g.s} stroke-width="1.4" />
    {:else if cat === 'g'}<path d="M0 {-g.k * 1.1}L{g.k * 1.15} {g.k * 0.9}H{-g.k * 1.15}z" fill={g.f} />
    {:else if cat === 'b'}<path
        d="M{-g.k * 1.2} {g.k * 0.65}a{g.k * 1.2} {g.k * 1.3} 0 0 1 {g.k * 2.4} 0z"
        fill={g.f}
      />
    {:else if cat === 't'}<path
        d="M0 {-g.k * 1.3}L{g.k * 0.38} {-g.k * 0.38} {g.k * 1.3} 0 {g.k * 0.38} {g.k * 0.38} 0 {g.k *
          1.3} {-g.k * 0.38} {g.k * 0.38} {-g.k * 1.3} 0 {-g.k * 0.38} {-g.k * 0.38}z"
        fill={g.f}
      />
    {:else}<path
        d="M0 {-g.k * 1.15}L{g.k * 1.15} 0 0 {g.k * 1.15} {-g.k * 1.15} 0z"
        fill={g.f}
        stroke={g.s}
        stroke-width="1.4"
      />{/if}
  {/each}
</svg>
