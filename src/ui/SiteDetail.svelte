<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { CATS, COLLS, CRITERIA, km, loadDetail, place, type Detail, type Site } from '../lib/data';
  import { EMPTY } from '../lib/query';
  import { saved } from '../lib/saved.svelte';
  import { hazardsNear, type Hazard } from '../lib/hazards';
  import Glyph from './Glyph.svelte';
  import LandNote from './LandNote.svelte';
  import { MAIN } from '../lib/views';
  import Icon from './Icon.svelte';
  let {
    site,
    webgl,
    onpart,
    ongoto,
    onback,
  }: {
    site: Site;
    webgl: boolean;
    onpart: (d: Detail, i: number) => void;
    ongoto: (lon: number, lat: number) => void;
    onback: () => void;
  } = $props();
  const ix = $derived(store.ix!);
  let d = $state.raw<Detail | null>(null),
    failed = $state(false),
    all = $state(false),
    copied = $state(''),
    hz = $state.raw<Hazard[]>([]),
    h1 = $state<HTMLElement>(),
    broken = $state(false);
  function load(s: Site) {
    d = null;
    failed = false;
    all = false;
    hz = [];
    broken = false;
    loadDetail(s.id).then(
      (x) => {
        if (site?.id === s.id) d = x;
      },
      () => {
        if (site?.id === s.id) failed = true;
      },
    );
    if (s.lon !== null)
      hazardsNear(s.lon, s.lat!).then(
        (x) => {
          if (site?.id === s.id) hz = x;
        },
        () => {},
      );
  }
  $effect(() => {
    load(site);
  });
  $effect(() => {
    site.id;
    h1?.focus({ preventScroll: true });
    h1?.closest('.scroll')?.scrollTo(0, 0);
  });
  const nearby = $derived(
    site.lon === null
      ? []
      : ix.sites
          .filter(
            (s) =>
              s.id !== site.id && (store.f.colls.includes(s.coll) || s.coll === site.coll) && s.lon !== null,
          )
          .map((s) => ({ s, k: km(site.lon!, site.lat!, s.lon!, s.lat!) }))
          .sort((a, b) => a.k - b.k)
          .slice(0, 4),
  );
  const coords = $derived(
    site.lon === null
      ? ''
      : `${Math.abs(site.lat!).toFixed(4)}° ${site.lat! < 0 ? 'S' : 'N'}, ${Math.abs(site.lon).toFixed(4)}° ${site.lon < 0 ? 'W' : 'E'}`,
  );
  const parts = $derived(d && d.parts.length > 1 ? d.parts : []);
  const area = (ha: number) =>
    ha >= 1000
      ? `${Math.round(ha / 100).toLocaleString('en')} km²`
      : `${ha < 10 ? ha : Math.round(ha)} hectares`;
  const what = $derived(COLLS[site.coll].one),
    trad = $derived(site.coll === 't');
  const KIND: Record<string, string> = {
    RL: 'Representative List',
    USL: 'Needs urgent safeguarding',
    Art18: 'Good safeguarding practice',
  };
  const ZONES = [
    ['Core', 'strictly protected', '#2f5a1c'],
    ['Buffer', 'low-impact use only', '#8aa85a'],
    ['Transition', 'where most people live and work', '#dccb8a'],
  ];
  const zoned = $derived(d?.zones ? d.zones.reduce((a, b) => a + b, 0) : 0);
  const homes = $derived(
    site.countries
      .map((c) => ix.countries[c])
      .filter((c) => c.counts[3] > (trad ? 1 : 0))
      .slice(0, 4),
  );
  // A park's recorded point can be a long way from what people come to see.
  const spot = $derived(MAIN[site.id]?.cam ?? [site.lon, site.lat]);
  const official = $derived(d?.url ?? `https://whc.unesco.org/en/list/${site.id}`);
  const regions = $derived(site.regions.map((r) => ix.regions[r]));
  async function copy(what: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = what;
    } catch {
      copied = 'fail';
    }
    setTimeout(() => (copied = ''), 2200);
  }
</script>

<article>
  <div class="bar">
    <button class="back" onclick={onback}>
      <Icon n="back" />
      {store.active
        ? `Back to ${store.results.length.toLocaleString('en')} ${store.results.length === 1 ? 'result' : 'results'}`
        : store.f.colls.join() === 'w'
          ? 'All sites'
          : 'Back to the list'}
    </button>
    <button
      class={['icon-btn', 'keep', { on: saved.has(site.id) }]}
      aria-label="Save this place"
      aria-pressed={saved.has(site.id)}
      title={saved.has(site.id) ? 'Saved in this browser' : 'Save in this browser'}
      onclick={() => saved.toggle(site.id)}
    >
      <Icon n="mark" />
    </button>
    <button class="icon-btn" aria-label="Copy link to this page" onclick={() => copy('link', location.href)}>
      <Icon n={copied === 'link' ? 'check' : 'link'} />
    </button>
  </div>
  <div class="scroll">
    {#if d?.photo && !broken}
      <figure>
        <img
          src={d.photo.src}
          width={d.photo.w}
          height={d.photo.h}
          alt={site.name}
          onerror={() => (broken = true)}
        />
        <figcaption class="small muted">
          Photo: <a href={d.photo.page} target="_blank" rel="noopener">{d.photo.author}</a>, {#if /^https?:\/\//.test(d.photo.licenceUrl ?? '')}<a
              href={d.photo.licenceUrl}
              target="_blank"
              rel="noopener"
            >
              {d.photo.licence}
            </a>{:else}{d.photo.licence}{/if}
        </figcaption>
      </figure>
    {/if}
    <header>
      <h1 class="carved" tabindex="-1" bind:this={h1}>{site.name}</h1>
      <p class="muted">{place(ix, site, 4)}</p>
    </header>
    <ul class="facts">
      <li><Glyph cat={site.cat} /> {CATS[site.cat]}</li>
      <li>{COLLS[site.coll].since} {site.year}</li>
      {#if d?.kind}<li>{KIND[d.kind] ?? ''}</li>{/if}{#if d?.people}<li>
          {d.people.toLocaleString('en')} people
        </li>{/if}{#if d?.ha}<li>{area(d.ha)}</li>{/if}{#if site.parts > 1}<li>
          {site.parts} locations
        </li>{/if}
    </ul>
    {#if site.danger}<p class="risk">
        <strong>On the List in Danger</strong>{site.danger > 1 ? ` since ${site.danger}` : ''}. UNESCO
        considers this site under serious threat.
      </p>{/if}
    {#if site.coll === 'g' && site.year === 2015}<p class="was small muted">
        UNESCO’s geopark title began in 2015. Parks founded earlier received it then.
      </p>{/if}
    <div class="go">
      {#if trad}{#if d?.video}<a
            class="btn primary"
            href={`https://www.youtube.com/watch?v=${d.video}`}
            target="_blank"
            rel="noopener"
          >
            Watch UNESCO's film on YouTube
          </a>{/if}
      {:else if site.lon === null}<p class="muted small">
          UNESCO's data has no coordinates for this site, so it can't be shown on the map.
        </p>
      {:else if webgl}
        <button class="btn fly primary" onclick={() => store.look('3d')}>
          <Icon n="down" size={18} /> Descend to the {site.coll === 'w' ? 'site' : what}
        </button>
      {:else}<p class="muted small">3D needs WebGL, which isn't available in this browser.</p>{/if}
    </div>
    {#each hz as h}<p class="hz small">
        <strong>{h.kind} reported {h.km} km away</strong>, {new Date(h.date).toLocaleDateString('en', {
          timeZone: 'UTC',
          day: 'numeric',
          month: 'long',
        })}. Automated {h.level} alert; it doesn't mean the site was affected.
        <a href={h.url} target="_blank" rel="noopener">GDACS report</a>
      </p>{/each}
    {#if failed}<div class="fail">
        <p>The description didn't load.</p>
        <button class="btn" onclick={() => load(site)}>Try again</button>
      </div>
    {:else if d}<p class="text">
        {d.text || 'UNESCO’s open data has no description for this yet. The official page may have more.'}
      </p>
    {:else}<div class="sk" aria-hidden="true"><i></i><i></i><i></i><i></i></div>{/if}
    {#if d?.criteria.length}<section>
        <h2>Why it was inscribed</h2>
        <dl>
          {#each d.criteria as c}<div>
              <dt>{c}</dt>
              <dd>{CRITERIA[c]}</dd>
            </div>{/each}
        </dl>
        {#if d.criteria.includes('vi')}<p class="small muted">
            Criterion vi comes from Wikidata, because UNESCO’s open data leaves it out.
          </p>{/if}
        <p><button class="link" onclick={() => store.look2('reason')}>See all sites by reason</button></p>
      </section>{/if}
    {#if !trad && site.lon !== null}<section>
        <button class="btn" onclick={() => store.compare(0)}>Compare with another place</button>
      </section>{/if}
    {#if !trad}<LandNote {site} ha={d?.ha} />{/if}
    {#each d?.sections ?? [] as [h, t]}<section>
        <h2>{h}</h2>
        <p class="long">{t}</p>
      </section>{/each}
    {#if d?.zones}<section>
        <h2>How it is protected</h2>
        <div class="zones" aria-hidden="true">
          {#each d.zones as z, i}{#if z}<i style="flex:{z / zoned};background:{ZONES[i][2]}"></i>{/if}{/each}
        </div>
        <ul class="zl">
          {#each d.zones as z, i}{#if z}<li>
                <i aria-hidden="true" style="background:{ZONES[i][2]}"></i><span>
                  <strong>{ZONES[i][0]}</strong>, {ZONES[i][1]}
                </span><span class="muted">{area(z)}</span>
              </li>{/if}{/each}
        </ul>
      </section>{/if}
    {#if d?.others?.length}<section>
        <h2>One reserve, several countries</h2>
        <p class="regs">
          {#each d.others as [id, c]}<button class="link" onclick={() => store.open(id)}>
              The part in {c}
            </button>{/each}
        </p>
      </section>{/if}
    {#if d?.linked?.length}<section>
        <h2>{trad ? 'World Heritage sites that may be related' : 'Living traditions that may be related'}</h2>
        <ul class="near">
          {#each d.linked as [id, name]}<li>
              <button onclick={() => store.open(id)}>
                <Glyph cat={trad ? (ix.byId.get(id)?.cat ?? 'c') : 't'} /><span>{name}</span>
              </button>
            </li>{/each}
        </ul>
      </section>{/if}
    {#if d?.topics?.length}<section>
        <h2>Themes</h2>
        <p class="regs">
          {#each d.topics as t}<button
              class="link"
              onclick={() => store.set({ ...EMPTY, colls: ['t'], q: t })}
            >
              {t}
            </button>{/each}
        </p>
      </section>{/if}
    {#if parts.length}
      <section>
        <h2>Where all {parts.length} parts are</h2>
        <ol>
          {#each all ? parts : parts.slice(0, 6) as p, i}<li class="part">
              <button
                onmouseenter={() => onpart(d!, i)}
                onfocus={() => onpart(d!, i)}
                onclick={() => {
                  onpart(d!, i);
                  ongoto(p[0], p[1]);
                }}
              >
                <span>{p[2] || `Part ${i + 1}`}</span><span class="small muted">
                  {p[3]
                    ? p[4] > 0
                      ? `Near ${p[3]}`
                      : p[3]
                    : p[4] === -1
                      ? 'Offshore'
                      : 'Province not recorded'}
                </span>
              </button>{#if webgl}<button
                  class="icon-btn"
                  aria-label={`Descend to ${p[2] || `part ${i + 1}`}`}
                  title="Descend here"
                  onclick={() => store.look('3d', i + 1)}
                >
                  <Icon n="down" size={18} />
                </button>{/if}
            </li>{/each}
        </ol>
        {#if parts.length > 6}<button class="link" onclick={() => (all = !all)}>
            {all ? 'Show fewer' : `Show all ${parts.length}`}
          </button>{/if}
      </section>
    {/if}
    {#if nearby.length}<section>
        <h2>
          Closest other {store.f.colls.length === 1 && site.coll === store.f.colls[0]
            ? site.coll === 'w'
              ? 'sites'
              : COLLS[site.coll].many
            : 'places'}
        </h2>
        <ul class="near">
          {#each nearby as { s, k }}<li>
              <button onclick={() => store.open(s.id)}>
                <Glyph cat={s.cat} danger={s.danger > 0} /><span>{s.name}</span><span class="small muted">
                  {k < 10 ? k.toFixed(1) : Math.round(k).toLocaleString('en')} km
                </span>
              </button>
            </li>{/each}
        </ul>
      </section>{/if}
    {#if homes.length}<section>
        <h2>{trad ? 'More living traditions' : 'Living traditions'}</h2>
        <p class="regs">
          {#each homes as c}<button
              class="link"
              onclick={() => store.set({ ...EMPTY, colls: ['t'], country: c.iso })}
            >
              {c.counts[3]} in {c.name}
            </button>{/each}
        </p>
      </section>{/if}
    <section class="meta">
      {#if regions.length}<h2>{regions.length > 1 ? 'States and provinces' : 'State or province'}</h2>
        <p class="regs">
          {#each regions as r}<button
              class="link"
              onclick={() =>
                store.set({
                  ...EMPTY,
                  colls: store.f.colls.includes(site.coll) ? store.f.colls : [site.coll],
                  country: ix.countries[r.country].iso,
                  region: r.slug,
                })}
            >
              {r.name}
            </button>{/each}
        </p>
        {#if d && d.parts.length === 1 && d.parts[0][4] > 0}<p class="small muted">
            The recorded point is {d.parts[0][4]} km outside the mapped boundary, so this is the nearest province.
          </p>{/if}{/if}
      {#if coords}<h2>Coordinates</h2>
        <p>
          {coords}
          <button class="link" onclick={() => copy('coords', `${site.lat}, ${site.lon}`)}>
            {copied === 'coords' ? 'Copied' : 'Copy'}
          </button>
        </p>
        <p>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${spot[1]},${spot[0]}`}
            target="_blank"
            rel="noopener"
          >
            Get directions{MAIN[site.id] ? ` to ${MAIN[site.id].name.replace(/^The /, 'the ')}` : ''}
          </a>
        </p>{/if}
      {#if d?.web}<p><a href={d.web} target="_blank" rel="noopener">The {what}'s own website</a></p>{/if}
      <p><a href={official} target="_blank" rel="noopener">Official UNESCO page</a></p>
      <p><a href={`./sites/${site.id}/`}>Printable page</a></p>
      <p class="small muted">
        Text © UNESCO, <a
          href="https://creativecommons.org/licenses/by-sa/4.0/"
          target="_blank"
          rel="noopener"
        >
          CC BY-SA 4.0
        </a>. Checked {store.ix!.source.checked}.{trad
          ? ''
          : ' Provinces are worked out from coordinates and may not match official boundaries.'}
      </p>
    </section>
  </div>
  <p class="sr" role="status">
    {copied === 'link'
      ? 'Link copied'
      : copied === 'coords'
        ? 'Coordinates copied'
        : copied === 'fail'
          ? 'Could not copy'
          : ''}
  </p>
</article>

<style>
  article {
    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .bar {
    display: flex;
    justify-content: space-between;
    border-bottom: 1px solid var(--rule);
    padding: 4px 8px 4px 12px;
  }
  .keep {
    margin-left: auto;
  }
  .keep.on :global(svg) {
    fill: var(--accent);
    color: var(--accent);
  }
  .back {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    font-weight: 550;
  }
  .scroll {
    overflow: auto;
    flex: 1;
    min-height: 0;
    padding-bottom: var(--s6);
  }
  figure {
    background: var(--land);
  }
  img {
    width: 100%;
    height: auto;
    max-height: 280px;
    object-fit: cover;
  }
  figcaption {
    padding: 6px 16px;
    background: var(--surface);
    overflow-wrap: anywhere;
  }
  header {
    padding: var(--s3) var(--s4) 0;
  }
  @media (max-width: 767px) {
    img {
      max-height: 180px;
    }
    figcaption {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    h1 {
      font-size: 1.4375rem;
      line-height: 1.75rem;
    }
  }
  h1 {
    font-size: 1.625rem;
    line-height: 1.9375rem;
    margin-bottom: 4px;
  }
  h1:focus {
    outline: none;
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    padding: var(--s3) var(--s4) 0;
  }
  .facts li {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .risk {
    margin: var(--s3) var(--s4) 0;
    padding-left: 12px;
    border-left: 3px solid var(--danger);
  }
  .risk strong {
    color: var(--danger);
  }
  .hz {
    margin: 0 var(--s4) var(--s4);
    padding: 10px 12px;
    background: #fbf3e6;
    border-radius: var(--r);
  }
  .go {
    padding: var(--s4);
    display: grid;
    gap: var(--s2);
  }
  .text {
    padding: 0 var(--s4) var(--s2);
    text-wrap: pretty;
  }
  .fail {
    padding: 0 var(--s4);
    display: grid;
    gap: var(--s2);
    justify-items: start;
  }
  section {
    padding: var(--s4) var(--s4) 0;
  }
  h2 {
    font-size: 0.9375rem;
    line-height: 1.375rem;
    font-weight: 600;
    border-top: 1px solid var(--rule);
    padding-top: var(--s3);
    margin-bottom: 4px;
  }
  ol button,
  .near button {
    display: flex;
    gap: 10px;
    width: calc(100% + 16px);
    margin: 0 -8px;
    padding: 8px;
    min-height: 44px;
    text-align: left;
    align-items: center;
    border-radius: var(--r);
  }
  ol button:hover,
  .near button:hover {
    background: var(--tint);
  }
  ol button span:last-child,
  .near button span.muted {
    margin-left: auto;
    text-align: right;
    flex: none;
    max-width: 45%;
  }
  .part {
    display: flex;
    align-items: center;
  }
  .part .icon-btn {
    width: 44px;
    padding: 0;
    margin: 0 -8px 0 8px;
    flex: none;
    justify-content: center;
    color: var(--accent);
  }
  dl div {
    display: grid;
    grid-template-columns: 32px 1fr;
    padding: 4px 0;
  }
  dt {
    font-weight: 600;
    color: var(--accent);
  }
  .regs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
  }
  .meta p {
    padding: 2px 0 6px;
  }
  .sk {
    padding: 4px 16px;
    display: grid;
    gap: 10px;
  }
  .sk i {
    height: 12px;
    background: var(--land);
    border-radius: 2px;
  }
  .sk i:last-child {
    width: 60%;
  }
  .was {
    padding: 6px var(--s4) 0;
  }
  .long {
    text-wrap: pretty;
  }
  a.btn {
    text-decoration: none;
    justify-content: center;
  }
  .zones {
    display: flex;
    height: 16px;
    gap: 2px;
    margin: 8px 0 10px;
    border-radius: 3px;
    overflow: hidden;
  }
  .zones i {
    min-width: 3px;
  }
  .zl li {
    display: grid;
    grid-template-columns: 12px 1fr auto;
    gap: 10px;
    align-items: center;
    padding: 4px 0;
  }
  .zl i {
    width: 12px;
    height: 12px;
    border-radius: 2px;
  }
  .zl strong {
    font-weight: 600;
  }
</style>
