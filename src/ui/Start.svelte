<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { saved } from '../lib/saved.svelte';
  import Icon from './Icon.svelte';
  const mine = $derived(saved.ids.length);
</script>

<div class="start">
  <div class="ways">
    <button class="btn" onclick={() => store.look2('height')}>
      <Icon n="peak" size={18} /> Highest places
    </button>
    <button class="btn" onclick={() => store.look2('rugged')}>
      <Icon n="peak" size={18} /> Most rugged
    </button>
    <button class="btn" onclick={() => store.arrange('near')}><Icon n="pin" size={18} /> Near me</button>
    <button class="btn" onclick={() => store.set({ danger: true })}>
      <Icon n="alert" size={18} /> In danger
    </button>
    {#if mine}<button class="btn" onclick={() => store.showSaved()}>
        <Icon n="mark" size={18} /> Saved ({mine})
      </button>{/if}
  </div>
  <h2 class="all">Every place</h2>
</div>

<style>
  .start {
    padding: 14px 0 0;
    border-bottom: 1px solid var(--rule);
  }
  h2 {
    font-size: 1.0625rem;
    line-height: 1.375rem;
    font-weight: 600;
    padding: 0 16px;
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 0 16px 16px;
  }
  .ways .btn {
    padding: 0 12px;
    border-color: var(--rule);
  }
  .all {
    border-top: 1px solid var(--rule);
    padding: 12px 16px 10px;
  }
</style>
