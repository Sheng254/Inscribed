"""Finds, for each place, others elsewhere in the world whose 10 km of land has the same height, slopes and shape."""

import math
import numpy as np

STEP = 10000 / 128  # metres between samples
FAR = 500  # km: nearer places are alike because they are neighbours


def traits(a, near_sea):
    """The land as a few numbers. Each is on a scale where equal steps look about equally different."""
    a = a.astype(float)
    sea = (a <= 0) if near_sea else np.zeros(a.shape, bool)
    h = np.where(sea, 0, a)
    lo, q1, mid, q3, hi = np.percentile(h, [2, 25, 50, 75, 98])
    span = max(hi - lo, 1)
    gy, gx = np.gradient(h, STEP)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    n = h.shape[0]
    c = slice(n // 2 - 3, n // 2 + 3)
    wide = h[:: n // 8, :: n // 8]  # the lie of the land, without its detail
    return [
        1.6 * math.log(span + 30),  # how much it rises and falls
        1.2 * math.log(slope.mean() + 0.5),  # how steep it is
        0.5 * math.log(np.percentile(slope, 90) + 0.5),
        0.45 * math.log(max(mid, 0) + 150),  # how high it stands
        1.6 * (q1 - lo) / span,  # flat floor with peaks, or high ground with cuts
        1.6 * (mid - lo) / span,
        1.6 * (q3 - lo) / span,
        1.8 * float(sea.mean()),  # how much is water
        0.9 * (h[c, c].mean() - lo) / span,  # whether the place sits low or high in it
        0.8 * float(np.std(wide) / span),
    ]


def km(a, b):
    r = math.pi / 180
    h = (
        np.sin((b[:, 1] - a[1]) * r / 2) ** 2
        + np.cos(a[1] * r) * np.cos(b[:, 1] * r) * np.sin((b[:, 0] - a[0]) * r / 2) ** 2
    )
    return 12742 * np.arcsin(np.sqrt(np.clip(h, 0, 1)))


def alike(places, count=3):
    """places: [{'id', 'isos', 'point', 'traits'}]. Returns {id: [ids]}, empty where nothing is close enough."""
    if len(places) < 2:
        return {p['id']: [] for p in places}
    T = np.array([p['traits'] for p in places], float)
    P = np.array([p['point'] for p in places], float)
    nations = [set(p['isos']) for p in places]
    best, first = [], []
    for i, p in enumerate(places):
        d = np.sqrt(((T - T[i]) ** 2).sum(1))
        d[i] = np.inf
        d[km(P[i], P) < FAR] = np.inf
        out, used = [], set(nations[i])
        for j in np.argsort(d):
            if len(out) == count or not np.isfinite(d[j]):
                break
            if used & nations[j]:
                continue  # one per country, so the three lead to three parts of the world
            out.append((float(d[j]), places[j]['id']))
            used |= nations[j]
        best.append(out)
        first += [x for x, _ in out[:1]]
    # The few places with truly unusual land have no honest match.
    limit = float(np.percentile(first, 95)) * 1.15 if first else 0
    return {p['id']: [k for x, k in b if x <= limit] for p, b in zip(places, best)}
