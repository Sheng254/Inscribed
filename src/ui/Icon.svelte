<script lang="ts">
  // Lucide icon paths (ISC licence)
  const P: Record<string, string> = {
    peak: 'M3 20l6-11 4 6 2-3 6 8z',
    pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.800-7 11-7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
    alert: 'M12 4l9 16H3zM12 10v4M12 17v.01',
    mark: 'M6 3h12v18l-6-4.500L6 21z',
    search: 'M21 21l-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z',
    x: 'M18 6L6 18M6 6l12 12',
    back: 'M19 12H5M12 19l-7-7 7-7',
    down: 'M12 4v16M19 13l-7 7-7-7',
    left: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
    right: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    out: 'M7 17L17 7M7 7h10v10',
    check: 'M20 6L9 17l-5-5',
    globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a14.5 14.5 0 0 1 0 20 14.5 14.5 0 0 1 0-20',
    chev: 'M9 18l6-6-6-6',
    up: 'M18 15l-6-6-6 6',
    filter: 'M4 6h16M7 12h10M10 18h4',
    tiltup: 'M3 17l9-5 9 5M3 12l9-5 9 5',
    tiltdown: 'M3 7l9 5 9-5M3 12l9 5 9-5',
  };
  let { n, size = 20 }: { n: string; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.6"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={P[n]} />
</svg>
