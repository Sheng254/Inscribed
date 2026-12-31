"""Measures the land around every site from public elevation tiles (Terrarium, AWS Open Data).
Writes data/terrain.json (figures) and height samples used by reliefs.py.
Usage: python3 pipeline/terrain.py [--refresh]. Finished sites are kept, so it can be stopped and restarted.
"""

import io, json, math, os, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
Z, HALF = 10, 5000
URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png'
more = json.load(open(f'{ROOT}/data/more.json'))
sites = json.load(open(f'{ROOT}/data/sites.json'))['sites'] + more['g'] + more['b']
CACHE = f'{ROOT}/data/terrain.json'
GRID = os.path.join(os.environ.get('RAW_DIR', f'{ROOT}/.cache'), 'land')
os.makedirs(GRID, exist_ok=True)
done = {} if '--refresh' in sys.argv or not os.path.exists(CACHE) else json.load(open(CACHE))['sites']


def fetch(x, y):
    n = 2**Z
    if y < 0 or y >= n:
        return np.zeros((256, 256))
    for attempt in range(5):
        try:
            with urllib.request.urlopen(URL % (Z, x % n, y), timeout=15) as r:
                a = np.asarray(Image.open(io.BytesIO(r.read()), formats=['PNG']).convert('RGB')).astype(float)
            return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        except (urllib.error.URLError, TimeoutError, OSError):
            if attempt == 4:
                raise
            time.sleep(2**attempt)


def measure(s):
    k = str(s['id'])
    if not s['point'] or (
        k in done and done[k].get('at') == s['point'] and os.path.exists(f'{GRID}/{k}.npy')
    ):
        return  # measured, and UNESCO hasn't moved it
    done.pop(k, None)  # figures for the old spot must not outlive a failed new measurement
    lon, lat = s['point']
    n = 2**Z
    r = math.radians(lat)
    cx, cy = (lon + 180) / 360 * n * 256, (1 - math.asinh(math.tan(r)) / math.pi) / 2 * n * 256
    half = HALF / (40075016.7 * math.cos(r) / (n * 256))
    x0, y0 = int((cx - half) // 256), int((cy - half) // 256)
    x1, y1 = int((cx + half) // 256), int((cy + half) // 256)
    img = np.vstack([np.hstack([fetch(x, y) for x in range(x0, x1 + 1)]) for y in range(y0, y1 + 1)])

    def at(X, Y):
        u, v = X - x0 * 256 - 0.5, Y - y0 * 256 - 0.5
        i, j = np.clip(np.floor(v).astype(int), 0, img.shape[0] - 2), np.clip(
            np.floor(u).astype(int), 0, img.shape[1] - 2
        )
        a, b = np.clip(v - i, 0, 1), np.clip(u - j, 0, 1)
        return (
            img[i, j] * (1 - a) * (1 - b)
            + img[i, j + 1] * (1 - a) * b
            + img[i + 1, j] * a * (1 - b)
            + img[i + 1, j + 1] * a * b
        )

    g = lambda rows, cols: at(
        *np.meshgrid(cx + np.linspace(-half, half, cols), cy + np.linspace(-half, half, rows))
    )
    np.save(f'{GRID}/{k}.npy', np.round(g(128, 128)).astype(np.int16))
    full = g(81, 81)
    yy, xx = np.mgrid[-1:1:81j, -1:1:81j]
    ring = full[xx * xx + yy * yy <= 1]
    # Sea floor is not the land people see: heights below the sea count as sea level, except real basins on land.
    ground = float(at(np.array([cx]), np.array([cy]))[0])
    sea = ground > -5 and (ring < -5).any()
    floor = (lambda a: np.maximum(a, 0)) if sea or ground < -450 else (lambda a: a)
    ring = floor(ring)
    done[k] = {
        'ground': round(float(floor(np.array([ground]))[0])),
        'low': round(float(ring.min())),
        'high': round(float(ring.max())),
        'relief': round(float(ring.max() - ring.min())),
        'at': s['point'],
    }
    if len(done) % 200 == 0:
        print(len(done), flush=True)


failed = []


def safe(s):
    try:
        measure(s)
    except Exception as e:
        failed.append((s['id'], str(e)[:80]))


with ThreadPoolExecutor(12) as ex:
    list(ex.map(safe, sites))
wanted = {str(s['id']) for s in sites if s['point']}
done = {k: v for k, v in done.items() if k in wanted}  # forget places UNESCO has removed
json.dump(
    {'source': 'Terrarium elevation tiles, AWS Open Data', 'reach': HALF, 'sites': done},
    open(CACHE, 'w'),
    separators=(',', ':'),
)
print('measured', len(done), 'failed', failed[:5], len(failed))
# One or two places without a picture is honest; many means the service is down and nothing should be published.
if len(failed) > max(5, len(sites) // 100):
    sys.exit(f'ABORT the elevation service failed for {len(failed)} places')
