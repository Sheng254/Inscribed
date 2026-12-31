import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_ = process.env.URL_ ?? 'http://localhost:5199/inscribed/';
const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const m = async (n, f) => {
  await p.evaluate(() => {
    window.__t = [];
    let l = performance.now();
    const k = (t) => {
      window.__t.push(t - l);
      l = t;
      window.__r = requestAnimationFrame(k);
    };
    window.__r = requestAnimationFrame(k);
  });
  await f();
  const r = await p.evaluate(() => {
    cancelAnimationFrame(window.__r);
    const a = window.__t.slice(1),
      s = a.reduce((x, y) => x + y, 0);
    return `${Math.round((a.length / s) * 1000)} fps, worst ${Math.round(Math.max(...a))} ms`;
  });
  console.log(n.padEnd(26), r);
};
const at = (q, t) =>
  p.evaluate(
    ([q, t]) => {
      const e = [...document.querySelectorAll(q)].find((x) => x.textContent.trim().startsWith(t)),
        r = e.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    },
    [q, t],
  );
const w = (t) => p.waitForTimeout(t),
  drag = async () => {
    await p.mouse.move(1000, 600);
    await p.mouse.down();
    for (let i = 0; i < 40; i++) {
      await p.mouse.move(1000 + i * 6, 600 + Math.sin(i / 5) * 40);
      await w(16);
    }
    await p.mouse.up();
    await w(300);
  };
await p.goto(URL_ + '');
await w(3500);
console.log(
  'first load KB',
  await p.evaluate(() =>
    Math.round(
      performance
        .getEntriesByType('resource')
        .filter((r) => r.name.includes('/inscribed/'))
        .reduce((a, r) => a + r.encodedBodySize, 0) / 1024,
    ),
  ),
);
await m('drag, one list', drag);
const pos = {};
for (const c of ['Geoparks', 'Biosphere', 'Traditions']) pos[c] = await at('.colls button', c);
for (const c of ['Geoparks', 'Biosphere', 'Traditions'])
  await m('switch on ' + c, async () => {
    await p.mouse.click(...pos[c]);
    await w(1200);
  });
await m('drag, all lists', drag);
await m('zoom, all lists', async () => {
  for (let i = 0; i < 25; i++) {
    await p.mouse.wheel(0, -60);
    await w(30);
  }
  await w(500);
});
await m('type a search', async () => {
  await p.keyboard.press('/');
  await p.keyboard.type('dance', { delay: 90 });
  await w(700);
});
await p.goto(URL_ + '?in=w,g,b');
await w(3000);
for (const c of ['Height', 'Ruggedness', 'Latitude', 'Reason']) pos[c] = await at('.lenses button', c);
for (const c of ['Height', 'Ruggedness', 'Latitude', 'Reason'])
  await m('arrange by ' + c, async () => {
    await p.mouse.click(...pos[c]);
    await w(1600);
  });
await m('hover the squares', async () => {
  for (let i = 0; i < 40; i++) {
    await p.mouse.move(700 + i * 12, 300 + (i % 9) * 20);
    await w(16);
  }
});
await b.close();
