// What a refresh is allowed to change by itself. Pure functions, so every rule is tested.

/** UNESCO writes yes and no as the words "true" and "false". Anything else means the format has changed. */
export function flag(v, what) {
  const s = String(v).toLowerCase();
  if (s === 'true') return true;
  if (s === 'false') return false;
  throw new Error(`${what} is ${JSON.stringify(v)}, not true or false`);
}
/** Distance in kilometres between two [longitude, latitude] points. */
export function far([a, b], [c, d]) {
  const r = Math.PI / 180,
    h =
      Math.sin(((d - b) * r) / 2) ** 2 + Math.cos(b * r) * Math.cos(d * r) * Math.sin(((c - a) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
const has = (f) => (l) => l.filter(f).length,
  sum = (f) => (l) => l.reduce((n, s) => n + (f(s)?.length ?? 0), 0);
/** What is counted, how it is counted, and the share of it that may vanish between two refreshes. */
const COUNTS = [
  ['with an area', has((s) => s.ha), 0.05],
  ['with a description', has((s) => s.text), 0.02],
  ['with a point on the map', has((s) => s.point), 0.02],
  ['locations', sum((s) => s.parts), 0.05],
  ['countries', sum((s) => s.isos), 0.03],
  ['provinces', sum((s) => s.regions), 0.05],
  ['reasons for listing', sum((s) => s.criteria), 0.03],
];
/** Places missing from the new list, apart from those known to have been withdrawn. */
export const missing = (now, before, withdrawn = new Set()) => {
  const ids = new Set(now.map((s) => s.id));
  return before.filter((s) => !ids.has(s.id) && !withdrawn.has(s.id));
};
/**
 * Whole fields that emptied, shrank or moved since the last refresh, in words.
 * Names and totals can look right while a field has quietly become empty, so each is compared.
 */
export function drift(now, before) {
  const out = [];
  if (!before?.length) return out;
  for (const [what, count, may] of COUNTS) {
    const was = count(before),
      is = count(now);
    if (is < was * (1 - may)) out.push(`${what}: ${was} before, ${is} now`);
  }
  // The danger list changes by a few sites a year, in either direction.
  const risk = has((s) => s.danger),
    a = risk(before),
    b = risk(now);
  if (Math.abs(a - b) > Math.max(6, a * 0.15)) out.push(`in danger: ${a} before, ${b} now`);
  const old = new Map(before.map((s) => [s.id, s])),
    moved = now.filter((s) => {
      const o = old.get(s.id);
      return s.point && o?.point && far(s.point, o.point) > 50;
    });
  if (moved.length > Math.max(5, before.length * 0.01)) out.push(`${moved.length} places moved over 50 km`);
  return out;
}
