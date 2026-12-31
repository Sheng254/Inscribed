<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { CATS, fold, place } from '../lib/data';
  import { local, meant, named, nation, terms, textMatch } from '../lib/query';
  import Icon from './Icon.svelte';
  import Glyph from './Glyph.svelte';
  type Opt = {
    kind: 'Country' | 'Province' | 'Site';
    label: string;
    sub: string;
    go: () => void;
    site?: any;
  };
  let text = $derived(store.f.q),
    wait = 0;
  // Opening a place ends the search being typed; a late timer must not close it again.
  $effect(() => {
    if (store.site !== null) {
      clearTimeout(wait);
      text = store.f.q;
    }
  });
  /** Suggestions answer at once; the list and map follow when typing pauses. */
  function type(v: string, now = false) {
    text = v;
    clearTimeout(wait);
    const go = () => {
      if (v !== store.f.q) store.set({ q: v }, true);
    };
    if (now) go();
    else wait = setTimeout(go, 160) as unknown as number;
  }
  let open = $state(false),
    at = $state(-1),
    input: HTMLInputElement;
  const opts = $derived.by<Opt[]>(() => {
    const ix = store.ix,
      q = fold(text);
    if (!ix || q.length < 2) return [];
    const home = local(q),
      starts = (n: string) => {
        const k = ' ' + fold(n);
        return k.includes(' ' + q) || (!!home && k.includes(' ' + home));
      };
    const land = nation(ix, text);
    const cs: Opt[] = [...(land ? [land] : []), ...ix.countries.filter((c) => c !== land && starts(c.name))]
      .slice(0, 3)
      .map((c) => ({
        kind: 'Country',
        label: c.name,
        sub: `${c.counts.reduce((a, b) => a + b, 0)} entries`,
        go: () => store.set({ q: '', country: c.iso }),
      }));
    const rs: Opt[] = ix.regions
      .filter((r) => starts(r.name))
      .slice(0, 4)
      .map((r) => ({
        kind: 'Province',
        label: r.name,
        sub: ix.countries[r.country].name,
        go: () => store.set({ q: '', country: ix.countries[r.country].iso, region: r.slug }),
      }));
    const words = terms(text);
    let found = textMatch(ix.sites, text, store.body);
    if (!found.length && !cs.length && !rs.length) found = meant(ix.sites, text);
    const ss: Opt[] = found
      .map((s) => ({ s, k: fold(s.name).startsWith(q) ? 0 : starts(s.name) ? 1 : named(s, words) ? 2 : 3 }))
      .sort((a, b) => a.k - b.k)
      .slice(0, 6)
      .map(({ s }) => ({
        kind: 'Site',
        label: s.name,
        sub: s.coll === 'w' ? place(ix, s) : `${CATS[s.cat]}, ${place(ix, s)}`,
        site: s,
        go: () => store.open(s.id),
      }));
    return [...cs, ...rs, ...ss];
  });
  const show = $derived(open && opts.length > 0);
  function choose(o: Opt) {
    clearTimeout(wait);
    open = false;
    at = -1;
    o.go();
    text = store.f.q;
    input.blur();
    if (o.kind !== 'Site') document.getElementById('results')?.focus({ preventScroll: true });
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!opts.length) return;
      e.preventDefault();
      open = true;
      at = (at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + opts.length) % opts.length;
    } else if (e.key === 'Enter') {
      if (show && at >= 0) choose(opts[at]);
      else {
        const same = opts.filter((o) => fold(o.label) === fold(text));
        if (same.length === 1) return choose(same[0]);
        open = false;
        type(text, true);
        input.blur();
        if (store.results.length === 1) {
          store.open(store.results[0].id);
        }
      }
    } else if (e.key === 'Escape') {
      if (show) {
        open = false;
        e.stopPropagation();
      } else if (text) type('', true);
    }
  }
  export function focus() {
    input.focus();
  }
</script>

<div class="search" role="search">
  <span class="ic"><Icon n="search" size={18} /></span>
  <input
    bind:this={input}
    type="text"
    inputmode="search"
    enterkeyhint="search"
    autocomplete="off"
    spellcheck="false"
    placeholder="Place or tradition"
    aria-label="Search places, traditions, countries and provinces"
    role="combobox"
    aria-expanded={show}
    aria-controls="sugg"
    aria-autocomplete="list"
    aria-activedescendant={show && at >= 0 ? `o${at}` : undefined}
    value={text}
    oninput={(e) => {
      open = true;
      at = -1;
      type(e.currentTarget.value);
    }}
    onfocus={() => {
      open = true;
      if (store.ix) store.prepare();
    }}
    onblur={() => setTimeout(() => (open = false), 120)}
    onkeydown={key}
  />
  {#if text}<button
      class="icon-btn"
      aria-label="Clear search"
      onclick={() => {
        type('', true);
        input.focus();
      }}
    >
      <Icon n="x" size={18} />
    </button>{:else}<kbd aria-hidden="true">/</kbd>{/if}
  <ul id="sugg" role="listbox" aria-label="Suggestions" hidden={!show}>
    {#each opts as o, i}
      <li
        id={`o${i}`}
        role="option"
        aria-selected={i === at}
        onmousedown={(e) => {
          e.preventDefault();
          choose(o);
        }}
      >
        {#if o.site}<Glyph cat={o.site.cat} danger={o.site.danger > 0} />{:else}<span class="pin">
            <Icon n="globe" size={16} />
          </span>{/if}
        <span class="t">
          <span class="l">{o.label}</span><span class="small muted">
            {o.kind === 'Site' ? o.sub : `${o.kind}, ${o.sub}`}
          </span>
        </span>
      </li>
    {/each}
  </ul>
</div>

<style>
  .search {
    position: relative;
    flex: 1;
    max-width: 560px;
  }
  .ic {
    position: absolute;
    left: 12px;
    top: 13px;
    color: var(--muted);
    pointer-events: none;
  }
  input {
    width: 100%;
    height: 44px;
    padding: 0 44px 0 40px;
    border: 1px solid var(--control);
    border-radius: var(--r);
    background: var(--surface);
  }
  input::placeholder {
    color: var(--muted);
    opacity: 1;
  }
  .icon-btn {
    position: absolute;
    right: 0;
    top: 0;
  }
  kbd {
    position: absolute;
    right: 12px;
    top: 11px;
    font: 0.8125rem/1.25rem var(--ui);
    color: var(--muted);
    border: 1px solid var(--rule);
    border-radius: 3px;
    padding: 0 7px;
  }
  ul {
    position: absolute;
    z-index: 30;
    left: 0;
    right: 0;
    top: 48px;
    background: var(--surface);
    border-radius: var(--r2);
    box-shadow: var(--float);
    padding: 6px;
    max-height: min(60vh, 520px);
    overflow: auto;
  }
  ul[hidden] {
    display: none;
  }
  li {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 8px 10px;
    min-height: 48px;
    border-radius: var(--r);
    cursor: pointer;
  }
  li:hover,
  li[aria-selected='true'] {
    background: var(--tint);
  }
  .pin {
    color: var(--accent);
    width: 16px;
  }
  .t {
    display: grid;
    min-width: 0;
  }
  .l {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 767px) {
    kbd {
      display: none;
    }
    input {
      font-size: 1rem;
    }
    /* The whole width, and whole names: the useful word is often the last one. */
    ul {
      position: fixed;
      left: 8px;
      right: 8px;
      top: 56px;
    }
    .l {
      white-space: normal;
    }
  }
</style>
