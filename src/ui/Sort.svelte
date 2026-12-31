<script lang="ts">
  import { store, type Sort } from '../lib/store.svelte';
</script>

<select value={store.sort} aria-label="Sort" onchange={(e) => store.arrange(e.currentTarget.value as Sort)}>
  <option value="name">A to Z</option>
  <option value="high">Highest first</option>
  <option value="near">Nearest to me</option>
  <option value="new">Newest first</option>
  <option value="old">Oldest first</option>
</select>

<style>
  select {
    border: 0;
    background: none;
    color: var(--ink);
    min-height: 32px;
    max-width: 9.5rem;
  }
  :global(.filters) select {
    width: 100%;
    max-width: none;
    height: 44px;
    padding: 0 10px;
    border: 1px solid var(--control);
    border-radius: var(--r);
    background: var(--surface);
  }
</style>
