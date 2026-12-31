"""Finds false spikes in the kept height samples and measures those places again from a second source (Mapterhorn).
Nothing is smoothed or guessed: a suspicious square is replaced whole, and both figures are kept in data/repairs.json.
"""

import io, json, math, os, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
GRID = os.path.join(os.environ.get('RAW_DIR', f'{ROOT}/.cache'), 'land')
Z, HALF, N, LIMIT = 10, 5000, 128, 150
COAST = set(json.load(open(f'{ROOT}/data/coast.json')))
BOOK = f'{ROOT}/data/repairs.json'
yy, xx = np.mgrid[-1:1:128j, -1:1:128j]
DISC = xx * xx + yy * yy <= 1


def spike(a):
    """Largest jump away from the middle of the surrounding 400 m. Sea floor doesn't count."""
    a = np.maximum(a.astype(float), min(0, float(np.median(a)))) if (a < 0).any() else a.astype(float)
    w = np.lib.stride_tricks.sliding_window_view(np.pad(a, 2, mode='edge'), (5, 5)).reshape(N, N, 25)
    return float(np.abs(a - np.partition(w, 12, axis=-1)[..., 12]).max())


cache = {}


def tile(x, y):
    n = 2**Z
    k = (x % n, y)
    if k not in cache:
        for attempt in range(5):
            try:
                with urllib.request.urlopen(
                    urllib.request.Request(
                        'https://tiles.mapterhorn.com/%d/%d/%d.webp' % (Z, *k),
                        headers={'User-Agent': 'heritage-build/1.0'},
                    ),
                    timeout=20,
                ) as r:
                    a = np.asarray(Image.open(io.BytesIO(r.read()), formats=['WEBP']).convert('RGB')).astype(float)
                cache[k] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
                break
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    cache[k] = np.zeros((512, 512))  # no tile means open sea
                    break
                if attempt == 4:
                    raise
            except (urllib.error.URLError, TimeoutError, OSError):
                if attempt == 4:
                    raise
            time.sleep(2**attempt)
    return cache[k]


def again(lon, lat):
    n = 2**Z
    r = math.radians(lat)
    cx, cy = (lon + 180) / 360 * n * 512, (1 - math.asinh(math.tan(r)) / math.pi) / 2 * n * 512
    half = HALF / (40075016.7 * math.cos(r) / (n * 512))
    X, Y = np.meshgrid(cx + np.linspace(-half, half, N), cy + np.linspace(-half, half, N))
    x0, y0, x1, y1 = int(X.min() // 512), int(Y.min() // 512), int(X.max() // 512), int(Y.max() // 512)
    img = np.vstack([np.hstack([tile(x, y) for x in range(x0, x1 + 1)]) for y in range(y0, y1 + 1)])
    pick = lambda u, v: img[
        np.clip((v - y0 * 512).astype(int), 0, img.shape[0] - 1),
        np.clip((u - x0 * 512).astype(int), 0, img.shape[1] - 1),
    ]
    return pick(X, Y), float(pick(np.array([cx]), np.array([cy]))[0])


if __name__ == '__main__':
    more = json.load(open(f'{ROOT}/data/more.json'))
    places = [
        s
        for s in json.load(open(f'{ROOT}/data/sites.json'))['sites'] + more['g'] + more['b']
        if s['point'] and os.path.exists(f"{GRID}/{s['id']}.npy")
    ]
    T = json.load(open(f'{ROOT}/data/terrain.json'))  # a place whose measurement failed has nothing to check
    with ThreadPoolExecutor(4) as ex:
        jump = list(ex.map(lambda s: spike(np.load(f"{GRID}/{s['id']}.npy")), places))
    bad = [(s, j) for s, j in zip(places, jump) if j > LIMIT]
    print('suspicious', len(bad), 'of', len(places), flush=True)

    def redo(p):
        s, j = p
        try:
            g, ground = again(*s['point'])
        except Exception as e:
            return s, j, None, str(e)[:60]
        return s, j, (g, ground), None

    log = []
    kept = []
    lost = []
    with ThreadPoolExecutor(6) as ex:
        for s, j, new, err in ex.map(redo, bad):
            old = T['sites'][str(s['id'])]
            if err:
                lost.append(f"{s['name']}: {err}")
                continue
            g, ground = new
            k = spike(g)
            ring = g[DISC]
            if k > j * 0.9:
                kept.append([s['id'], s['name'], 'both sources agree'])
                continue
            wet = (g <= 0.5) if s['id'] in COAST else np.zeros(g.shape, bool)
            g = np.where(wet, -12, g)  # this source has no sea floor, so mark the sea for the picture
            np.save(f"{GRID}/{s['id']}.npy", np.round(g).astype(np.int16))
            fresh = {
                'ground': round(ground),
                'low': round(float(ring.min())),
                'high': round(float(ring.max())),
                'relief': round(float(ring.max() - ring.min())),
                'at': s['point'],
            }
            log.append(
                {
                    'id': s['id'],
                    'name': s['name'],
                    'was': old['relief'],
                    'now': fresh['relief'],
                    'jump': round(j),
                    'left': round(k),
                }
            )
            T['sites'][str(s['id'])] = fresh
    # A known spike that can't be checked must not be published as a real height.
    if lost:
        sys.exit(f'ABORT the second elevation source failed for {len(lost)} suspicious places: {lost[:5]}')
    past = json.load(open(BOOK)) if os.path.exists(BOOK) else {'replaced': []}
    seen = {r['id'] for r in log}
    log += [r for r in past['replaced'] if r['id'] not in seen]
    json.dump(T, open(f'{ROOT}/data/terrain.json', 'w'), separators=(',', ':'))
    json.dump(
        {'source': 'Mapterhorn', 'limit': LIMIT, 'replaced': log, 'kept': kept}, open(BOOK, 'w'), indent=1
    )
    log.sort(key=lambda r: abs(r['was'] - r['now']), reverse=True)
    print('replaced', len(log), 'kept', len(kept), kept[:12])
    for r in log[:28]:
        print(r)
    if log:
        print(
            'changed by over 100 m:',
            sum(abs(r['was'] - r['now']) > 100 for r in log),
            'largest jump left',
            max((r['left'], r['name']) for r in log),
        )
