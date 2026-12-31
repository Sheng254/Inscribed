import type { Site } from './data';
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** A file that map and hiking apps can open, with one waypoint for each place that has a location. */
export function gpx(sites: Site[]): string {
  const at = sites.filter((s) => s.lon !== null);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Inscribed" xmlns="http://www.topografix.com/GPX/1/1">
${at.map((s) => `  <wpt lat="${s.lat}" lon="${s.lon}"><name>${esc(s.name)}</name></wpt>`).join('\n')}
</gpx>
`;
}
export function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/gpx+xml' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
