<script lang="ts">
  import { store } from '../lib/store.svelte';
  let box = $state<HTMLDialogElement>();
  export const show = () => box?.showModal();
  export const close = () => box?.close();
  export const showing = () => !!box?.open;
</script>

<dialog bind:this={box} aria-labelledby="ab">
  <div class="dlg">
    <!-- Focus starts at the top, so the text isn't opened halfway down. -->
    <!-- svelte-ignore a11y_autofocus -->
    <h2 id="ab" class="carved" tabindex="-1" autofocus>About Inscribed</h2>
    <p>
      Inscribed brings four UNESCO lists together: World Heritage, Global Geoparks, Biosphere Reserves and
      Intangible Cultural Heritage, called living traditions here. Find them by country and province, and get
      a feel for the ground each place stands on.
    </p>
    <p>
      Living traditions belong to communities, not to a spot on the map. UNESCO records only their countries,
      so each country has one marker with a count.
    </p>
    <p>
      Geoparks and reserves are often thousands of square kilometres. Their marker is the single point UNESCO
      records.
    </p>
    <h3>What the 3D shows</h3>
    <p>
      Terrain is measured elevation. Buildings are outlines and heights mapped by OpenStreetMap volunteers, so
      detail varies. Neither is an exact copy of a monument. At some well-known places Inscribed opens on a
      view chosen by hand, and says so; UNESCO’s own point is one choice away. Everywhere else, the camera
      depends only on the place’s size and type.
    </p>
    <h3>What stands out, and similar land</h3>
    <p>
      These are worked out from the measured land in the 10 km around each place’s recorded point: its height,
      slopes and shape. They say nothing about climate, rock or culture. A place counts as similar only if it
      is in another country and at least 500 km away.
    </p>
    <h3>Saved places</h3>
    <p>
      Places you save, and your location if you sort by distance, stay in this browser. Nothing is sent to us.
    </p>
    <h3>Where the data comes from</h3>
    <p>
      All four lists are from <a href="https://data.unesco.org/">UNESCO's open data portal</a> (CC BY-SA 4.0),
      checked {store.ix?.source.checked ?? ''}. Provinces are worked out by matching every recorded location
      to <a href="https://www.naturalearthdata.com/">Natural Earth</a> boundaries. World Heritage criterion vi is
      missing from that data, so it comes from Wikidata. Site landforms are measured from Terrarium elevation tiles.
      Photos come from Wikimedia Commons. Maps use OpenFreeMap, OpenStreetMap and Mapterhorn. Hazard alerts come
      from GDACS.
    </p>
    <p>Boundaries and names don't imply any position on the status of a territory.</p>
    <h3>How it's built</h3>
    <p>
      A static site with no server and no tracking. The province matching runs when the site is built; contour
      lines are drawn in your browser from elevation tiles.
    </p>
    <p class="small muted">Independent project, not affiliated with or endorsed by UNESCO.</p>
    <button class="btn" onclick={() => box?.close()}>Close</button>
  </div>
</dialog>

<style>
  dialog {
    border: 0;
    border-radius: var(--r2);
    padding: 0;
    width: min(560px, calc(100vw - 32px));
    max-height: 86dvh;
    box-shadow: var(--float);
    color: var(--ink);
  }
  dialog::backdrop {
    background: rgb(23 33 31 / 0.45);
  }
  .dlg {
    padding: 24px 28px 28px;
    display: grid;
    gap: 10px;
    justify-items: start;
  }
  .dlg h2:focus {
    outline: none;
  }
  .dlg h2 {
    font-size: 1.625rem;
    line-height: 2rem;
  }
  h3 {
    font-size: 0.9375rem;
    font-weight: 600;
    margin-top: 6px;
  }
</style>
