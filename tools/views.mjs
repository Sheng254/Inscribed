// Photographs the hand-chosen 3D views, so a person can check that each one shows what it says.
// Usage: node tools/views.mjs <folder> [id,id...]   (needs a running site; set URL_ to change it)
import { chromium } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
const out = process.argv[2] ?? 'test-results/views',
  U = process.env.URL_ ?? 'http://localhost:5190/',
  src = await readFile(new URL('../src/lib/views.ts', import.meta.url), 'utf8'),
  ids = process.argv[3]?.split(',') ?? [...src.matchAll(/^ {2}(\d+): (?:at\(|\{)/gm)].map((m) => m[1]);
await mkdir(out, { recursive: true });
const b = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
await Promise.all(
  [0, 1, 2].map(async (k) => {
    const p = await b.newPage({ viewport: { width: 960, height: 600 }, reducedMotion: 'reduce' });
    p.on('pageerror', (e) => console.log('page error', e.message));
    for (const id of ids.filter((_, i) => i % 3 === k)) {
      await p.goto(`${U}?site=${id}&view=3d`);
      await p
        .waitForFunction(
          () => !/Loading|Descending/.test(document.querySelector('.who')?.textContent ?? 'Loading'),
          null,
          { timeout: 25000 },
        )
        .catch(() => console.log(id, 'still loading'));
      await p.waitForTimeout(700);
      await p.screenshot({ path: `${out}/${id}.png` });
    }
  }),
);
await b.close();
