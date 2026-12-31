"""Paints one small shaded relief per site from the samples kept by terrain.py: a single mosaic sheet and a larger picture each."""

import json, os
import numpy as np
from PIL import Image
from alike import alike, traits

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
GRID = os.path.join(os.environ.get('RAW_DIR', f'{ROOT}/.cache'), 'land')
OUT = f'{ROOT}/public/data/land'
CELL, PER, BIG = 48, 36, 240
more = json.load(open(f'{ROOT}/data/more.json'))
lists = {'w': json.load(open(f'{ROOT}/data/sites.json'))['sites'], 'g': more['g'], 'b': more['b']}
coast = set(json.load(open(f'{ROOT}/data/coast.json')))
# Colour follows real height above the sea, the same for every site.
H = np.array([0, 60, 200, 500, 1000, 1800, 2800, 4000, 5500])
C = np.array(
    [
        [150, 181, 150],
        [176, 197, 157],
        [209, 208, 160],
        [221, 193, 132],
        [201, 155, 101],
        [167, 116, 82],
        [146, 108, 96],
        [196, 186, 184],
        [250, 250, 250],
    ],
    float,
)
DEEP, SHALLOW = np.array([70, 118, 135.0]), np.array([137, 178, 190.0])


def paint(a, near_sea):
    a = a.astype(float)
    sea = (a < 0) & near_sea if near_sea else np.zeros(a.shape, bool)
    land = np.where(sea, 0, a)
    gy, gx = np.gradient(land, 10000 / a.shape[0])
    z = 2.2
    n = 1 / np.sqrt((gx * z) ** 2 + (gy * z) ** 2 + 1)
    L = np.array([-0.53, -0.53, 0.66])
    shade = np.clip((-gx * z * L[0] - gy * z * L[1] + L[2]) * n, 0, 1) / L[2]
    rgb = np.stack([np.interp(land, H, C[:, i]) for i in range(3)], -1)
    k = np.clip(shade, 0.35, 1.4)[..., None]
    rgb = np.where(
        k < 1,
        rgb * (k * 0.9 + 0.1) + (1 - k) * np.array([28, 34, 48]) * 0.5,
        rgb + (255 - rgb) * (k - 1) * 0.8,
    )
    t = np.clip(-a / 120, 0, 1)[..., None]
    return Image.fromarray(
        np.where(sea[..., None], SHALLOW + (DEEP - SHALLOW) * t, rgb).clip(0, 255).astype(np.uint8)
    )


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    R = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']
    T = json.load(open(f'{ROOT}/data/terrain.json'))['sites']
    for name, sites in lists.items():
        have = [s for s in sites if os.path.exists(f"{GRID}/{s['id']}.npy")]
        sheet = Image.new('RGB', (PER * CELL, -(-len(have) // PER) * CELL), (243, 245, 244))
        cells = {}
        land = []
        for i, s in enumerate(have):
            grid = np.load(f"{GRID}/{s['id']}.npy")
            im = paint(grid, s['id'] in coast)
            land.append(
                {
                    'id': s['id'],
                    'isos': s['isos'],
                    'point': s['point'],
                    'traits': traits(grid, s['id'] in coast),
                }
            )
            cells[s['id']] = i
            sheet.paste(im.resize((CELL, CELL), Image.LANCZOS), (i % PER * CELL, i // PER * CELL))
            im.resize((BIG, BIG), Image.BICUBIC).save(f"{OUT}/{s['id']}.webp", quality=68, method=4)
        like = alike(land)
        sheet.save(f'{ROOT}/public/data/land-{name}.webp', quality=80, method=5)
        json.dump(
            {
                'cell': CELL,
                'per': PER,
                'sites': [
                    [
                        s['id'],
                        T.get(str(s['id']), {}).get('ground', 0),
                        T.get(str(s['id']), {}).get('relief', 0),
                        sum(1 << R.index(c) for c in s.get('criteria', [])),
                        cells.get(s['id'], -1),
                        like.get(s['id'], []),
                    ]
                    for s in sites
                ],
            },
            open(f'{ROOT}/public/data/land-{name}.json', 'w'),
            separators=(',', ':'),
        )
        print(
            'reliefs',
            name,
            len(have),
            'with similar land',
            sum(1 for v in like.values() if v),
            'of',
            len(sites),
            'sheet',
            os.path.getsize(f'{ROOT}/public/data/land-{name}.webp'),
        )
