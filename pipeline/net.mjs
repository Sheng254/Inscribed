const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Reads a reply, giving up when nothing has arrived for `stall` ms. A slow but steady download may take its time. */
async function read(url, headers, stall) {
  const stop = new AbortController();
  let timer;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(new Error('no answer in time')), stall);
  };
  try {
    alive();
    const r = await fetch(url, { headers, signal: stop.signal });
    if (!r.ok) return { r };
    const parts = [];
    for await (const chunk of r.body) {
      alive();
      parts.push(chunk);
    }
    return { r, text: Buffer.concat(parts).toString('utf8') };
  } finally {
    clearTimeout(timer);
  }
}
/** Fetches text, trying again when a server is busy or the connection drops. A clear refusal (404, 403) isn't retried. */
export async function get(url, { headers = {}, tries = 4, stall = 60_000, pause = 4000 } = {}) {
  for (let n = 1; ; n++) {
    let r = null,
      why;
    try {
      const got = await read(url, headers, stall);
      if (got.text !== undefined) return got.text;
      r = got.r;
      why = new Error(`${r.status} from ${new URL(url).host}`);
    } catch (e) {
      why = new Error(`${new URL(url).host}: ${e.message}`);
    }
    if (n >= tries || (r && r.status < 500 && r.status !== 429)) throw why;
    // A server may ask for a pause, but not one that would use up the whole run.
    const asked = 1000 * (+(r?.headers.get('retry-after') || 0) || 0);
    await wait(Math.min(120_000, Math.max(pause * n, asked)));
  }
}
