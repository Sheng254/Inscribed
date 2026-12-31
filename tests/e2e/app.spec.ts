import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
// Counts come from the data, so a new listing doesn't fail the tests and hold up a release.
const raw = JSON.parse(readFileSync('public/data/index.json', 'utf8')),
  num = (n: number) => n.toLocaleString('en'),
  [W, G, B, T] = raw.totals as number[];
const ALL = `${num(W)} World Heritage sites`,
  ITALY = `${raw.countries.find((c: any) => c[0] === 'IT')[2][0]} sites in Italy`,
  LOMBARDY = /^\d+ sites in Lombardy, Italy$/;
const heading = (page: any) => page.locator('#results h1');
const serious = async (page: any) =>
  (
    await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  ).violations.map(
    (v) =>
      `${v.id}: ${v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 3)
        .join(' | ')}`,
  );

test('country and province narrow the list and make a link', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toHaveText(ALL);
  await page.getByLabel(/^Country/).selectOption('IT');
  await page.getByLabel('State or province').selectOption('lombardy');
  await expect(heading(page)).toHaveText(LOMBARDY);
  await expect(page).toHaveURL(/country=IT&region=lombardy/);
  await page.reload();
  await expect(heading(page)).toHaveText(LOMBARDY);
  await page.goBack();
  await expect(heading(page)).toHaveText(ITALY);
});
test('keyboard alone: search, open, descend, return', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.keyboard.press('/');
  await page.keyboard.type('taj ma');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Taj Mahal' })).toBeFocused();
  await page.getByRole('button', { name: 'Descend to the site' }).press('Enter');
  await expect(page).toHaveURL(/view=3d/);
  await expect(page.locator('.who')).toContainText(/mapped building/, { timeout: 25000 });
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/view=3d/);
  await expect(page.getByRole('button', { name: 'Descend to the site' })).toBeVisible();
});
test('steps through the parts of a multi-part site', async ({ page }) => {
  await page.goto('./?site=1133&view=3d');
  const pick = page.getByLabel('Part of the site');
  await expect(pick).toHaveValue('1');
  await page.getByRole('button', { name: 'Next part' }).click();
  await expect(pick).toHaveValue('2');
  await page.getByRole('button', { name: 'Satellite' }).click();
  await expect(page).toHaveURL(/part=2&look=imagery/);
  await page.reload();
  await expect(pick).toHaveValue('2');
  await expect(page.getByRole('button', { name: 'Satellite' })).toHaveAttribute('aria-pressed', 'true');
});
test('cuts a measured section through the terrain', async ({ page }) => {
  await page.goto('./?site=274&view=3d');
  await expect(page.locator('.who')).toContainText('m of relief', { timeout: 25000 });
  await page.getByRole('button', { name: 'Cut a section' }).click();
  await expect(page.locator('.cut')).toContainText('Section A to B');
  const label = page.locator('.cut svg path').last();
  await expect(page.locator('.cut')).toContainText('Heights are stretched');
  const before = await label.getAttribute('d');
  await page.getByRole('button', { name: 'Turn 15°' }).click();
  await expect(label).not.toHaveAttribute('d', before!);
});
const visible = (page: any, layer: string) =>
  page.evaluate((l: string) => {
    const v = (document.querySelector('.map') as any).mapView,
      m = v.map,
      h = document.querySelector('.panel')!.getBoundingClientRect(),
      top = m.getContainer().getBoundingClientRect().top,
      floor = innerWidth < 768 ? h.top - top : m.getContainer().clientHeight;
    const f = (m.getSource(l).serialize().data.features as any[]).map((x) =>
      m.project(x.geometry.coordinates),
    );
    return {
      n: f.length,
      seen: f.filter((p) => p.x >= 0 && p.x <= m.getContainer().clientWidth && p.y >= 0 && p.y <= floor)
        .length,
    };
  }, layer);
for (const [w, h] of [
  [1440, 900],
  [390, 844],
])
  test(`map frames results and every part at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('./?country=IT&region=lombardy');
    await page.waitForTimeout(2500);
    const v = await visible(page, 'sites');
    expect(v.n).toBeGreaterThan(7);
    expect(v.seen).toBe(v.n);
    await page.goto('./?site=1133');
    await page.waitForTimeout(2500);
    expect(await visible(page, 'parts')).toEqual({ n: 93, seen: 93 });
  });
test('empty results offer a way out', async ({ page }) => {
  await page.goto('./?country=IT&q=zzzz');
  await expect(page.getByText('No places match “zzzz”')).toBeVisible();
  await page.locator('.empty').getByRole('button', { name: 'Clear search' }).click();
  await expect(heading(page)).toHaveText(ITALY);
});
test('a bad link is explained', async ({ page }) => {
  await page.goto('./?country=ZZ&site=9999');
  await expect(page.getByText("wasn't recognised")).toBeVisible();
  await expect(heading(page)).toHaveText(ALL);
});
test('data failure can be retried', async ({ page }) => {
  let fail = true;
  await page.route('**/data/index.json', (r) => (fail ? r.abort() : r.continue()));
  await page.goto('./');
  await expect(page.getByText("The list didn't load")).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(heading(page)).toHaveText(ALL);
});
test('map tiles failing leaves the list working', async ({ page }) => {
  await page.route(/openfreemap|mapterhorn/, (r) => r.abort());
  await page.goto('./?country=PE');
  await expect(heading(page)).toContainText('Peru');
  await page.getByRole('button', { name: /Machu Picchu/ }).click();
  await expect(page.getByRole('heading', { name: /Machu Picchu/ })).toBeVisible();
});
test('works without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const g = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as any).getContext = function (t: string, ...a: any[]) {
      return t.startsWith('webgl') ? null : (g as any).call(this, t, ...a);
    };
  });
  await page.goto('./?site=252');
  await expect(page.getByText('3D needs WebGL')).toBeVisible();
  await expect(page.getByText("The map can't run here")).toBeVisible();
});
test('phone: filter to a province with no sideways scroll', async ({ browser }) => {
  for (const width of [320, 390]) {
    const c = await browser.newContext({
      viewport: { width, height: 720 },
      hasTouch: true,
      isMobile: true,
      baseURL: `http://localhost:${process.env.PORT ?? 5199}/inscribed/`,
    });
    const page = await c.newPage();
    await page.goto('./');
    await page.getByRole('button', { name: 'Filters' }).tap();
    await page.getByLabel(/^Country/).selectOption('IT');
    await page.getByLabel('State or province').selectOption('lombardy');
    await expect(heading(page)).toHaveText(LOMBARDY);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button', { name: /Crespi/ }).tap();
    await expect(page.getByRole('heading', { name: /Crespi/ })).toBeVisible();
    await c.close();
  }
});
for (const [name, url] of [
  ['home', './'],
  ['site', './?site=252'],
  ['3d', './?site=252&view=3d'],
  ['page', './sites/252/'],
  ['country', './countries/it/'],
  ['province', './countries/it/tuscany/'],
  ['list', './lists/highest/'],
])
  test(`accessible: ${name}`, async ({ page }) => {
    await page.goto(url);
    await page.waitForTimeout(2500);
    expect(await serious(page)).toEqual([]);
  });
test('unknown address gets the search page', async ({ page }) => {
  const r = await page.goto('./nope/nothing');
  expect(r!.status()).toBe(404);
  await expect(page.getByText('That page isn’t here')).toBeVisible();
});
test('links to views that cannot open fall back to the site', async ({ page }) => {
  for (const q of ['site=252&view=model', 'site=1567&view=3d']) {
    await page.goto('./?' + q);
    await expect(page.locator('#results h1')).toBeVisible();
    await expect(page).not.toHaveURL(/view=/);
  }
});
test('missing elevation is admitted, not invented', async ({ page }) => {
  await page.route(/mapterhorn/, (r) => r.abort());
  await page.goto('./?site=274&view=3d');
  await expect(page.locator('.who')).toContainText('levation didn’t load', { timeout: 25000 });
  await expect(page.locator('.read')).not.toContainText('Ground');
});
test('focus follows the descent and returns', async ({ page }) => {
  await page.goto('./?site=252');
  const go = page.getByRole('button', { name: 'Descend to the site' });
  await go.press('Enter');
  await expect(page.getByRole('button', { name: 'Back to map' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(go).toBeFocused();
});
test('area filter works across the date line', async ({ page }) => {
  await page.goto('./?box=178.34,-20,-177.5,-15');
  await expect(page.getByRole('button', { name: /Levuka/ })).toBeVisible();
});
test('leaving 3D takes its step out of history', async ({ page }) => {
  await page.goto('./');
  await page.goto('./?site=252');
  await page.getByRole('button', { name: 'Descend to the site' }).click();
  await expect(page).toHaveURL(/view=3d/);
  await page.getByRole('button', { name: 'Back to map' }).click();
  await expect(page).not.toHaveURL(/view=/);
  await page.goBack();
  await expect(page.locator('#results h1')).toHaveText(ALL);
});
test('a copied 3D link keeps the viewpoint', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./?site=252&view=3d');
  await expect(page.locator('.who')).toContainText(/mapped building/, { timeout: 25000 });
  await page.getByRole('button', { name: 'Rotate left' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Copy link' }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/cam=/);
  const cam = link
    .match(/cam=([^&]*)/)![1]
    .split(',')
    .map(Number);
  await page.goto(link);
  await expect(page.locator('.who')).toContainText(/mapped building/, { timeout: 25000 });
  const now = await page.evaluate(() => (document.querySelector('.map') as any).mapView.cam());
  expect(Math.abs(now[4] - cam[4])).toBeLessThan(1);
  expect(Math.abs(now[2] - cam[2])).toBeLessThan(0.05);
});
test('the first section runs through the pin', async ({ page }) => {
  await page.goto('./?site=274&view=3d');
  const b = page.getByRole('button', { name: 'Cut a section' });
  await expect(b).toBeEnabled({ timeout: 25000 });
  await b.click();
  await expect(page.locator('.cut .pin')).toBeVisible();
});
test('local place names find the province', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.getByRole('combobox', { name: /Search/ }).fill('bayern');
  await expect(page.getByRole('option', { name: 'Bavaria Province, Germany' })).toBeVisible();
});
test('the 3D view settles, shows contours and stays settled', async ({ page }) => {
  await page.goto('./?site=274&view=3d');
  const who = page.locator('.who');
  await expect(who).toContainText('within 500 m', { timeout: 25000 });
  expect(
    await page.evaluate(() =>
      (document.querySelector('.map') as any).mapView.map.getLayoutProperty('contour', 'visibility'),
    ),
  ).toBe('visible');
  await page.getByRole('button', { name: 'Rotate left' }).click();
  await page.waitForTimeout(1500);
  await expect(who).not.toContainText('Loading');
});
test('sites rearrange by height, follow filters and make a link', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Height', exact: true }).click();
  await expect(page.locator('.find')).toContainText('stand below', { timeout: 10000 });
  await expect(page).toHaveURL(/by=height/);
  await page.getByLabel(/^Country/).selectOption('NP');
  await expect(page.locator('.find')).toContainText('Sagarmatha');
  expect(await serious(page)).toEqual([]);
  await page.reload();
  await expect(page.locator('.heads li').first()).toBeVisible();
  await page.goBack();
});
test('a site explains its land and why it was chosen', async ({ page }) => {
  await page.goto('./?site=775');
  await expect(page.getByRole('heading', { name: 'The land here' })).toBeVisible();
  await expect(page.locator('article')).toContainText('Criterion vi comes from Wikidata');
  await page.getByRole('button', { name: 'Compare its height' }).click();
  await expect(page).toHaveURL(/by=height&site=775/);
});
const chip = (page: any, name: RegExp) =>
  page.getByRole('group', { name: 'Collections' }).getByRole('button', { name });
test('collections can be combined, linked and undone', async ({ page }) => {
  await page.goto('./');
  await chip(page, /Geoparks/).click();
  await expect(heading(page)).toHaveText(`${num(W + G)} places`);
  await expect(page).toHaveURL(/in=w,g/);
  await chip(page, /World Heritage/).click();
  await expect(heading(page)).toHaveText(`${num(G)} geoparks`);
  await expect(page.getByRole('group', { name: 'World Heritage category' })).toHaveCount(0);
  await page.reload();
  await expect(heading(page)).toHaveText(`${num(G)} geoparks`);
  await page.goBack();
  await expect(heading(page)).toHaveText(`${num(W + G)} places`);
  await chip(page, /Biosphere/).click();
  await chip(page, /Traditions/).click();
  await expect(heading(page)).toHaveText(`${num(W + G + B)} places and ${num(T)} traditions`);
});
test('the last collection cannot be switched off', async ({ page }) => {
  await page.goto('./');
  await chip(page, /World Heritage/).click();
  await expect(heading(page)).toHaveText(ALL);
});
test('a country shows its places and its traditions', async ({ page }) => {
  await page.goto('./?in=w,t&country=JP');
  await expect(heading(page)).toContainText(/places and \d+ traditions in Japan/);
  await page.waitForTimeout(1500);
  expect(
    await page.evaluate(
      () =>
        (document.querySelector('.map') as any).mapView.map.getSource('trad').serialize().data.features
          .length,
    ),
  ).toBe(1);
});
test('a tradition and its site lead to each other', async ({ page }) => {
  await page.goto('./?site=709');
  await expect(page.getByRole('heading', { name: 'Living traditions that may be related' })).toBeVisible();
  await page.locator('article .near button').first().click();
  await expect(page).toHaveURL(/site=4\d{4}/);
  await expect(page.getByRole('heading', { name: 'World Heritage sites that may be related' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Descend/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Upper Svaneti' }).click();
  await expect(page).toHaveURL(/site=709/);
});
test('a collection that fails to load says so', async ({ page }) => {
  await page.route('**/more-b.json', (r) => r.abort());
  await page.goto('./');
  await chip(page, /Biosphere/).click();
  await expect(page.getByText("biosphere reserves didn't load")).toBeVisible();
  await expect(heading(page)).toHaveText(ALL);
});
test('search reaches lists that are switched off', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.getByRole('combobox', { name: /Search/ }).fill('flamenco');
  await expect(page.getByRole('option', { name: /Flamenco/ })).toBeVisible();
  await page.getByRole('button', { name: /^Add \d+ living tradition/ }).click();
  await expect(heading(page)).toHaveText(/^\d+ traditions?/);
  await expect(page.locator('.list')).toContainText('Flamenco');
});
test('land views cover the new places and explain traditions', async ({ page }) => {
  await page.goto('./?in=g&by=height');
  await expect(page.locator('.find')).toContainText('Half of these geoparks');
  await page.goto('./?in=t&by=height');
  await expect(page.getByText('no land to draw')).toBeVisible();
  await page.goto('./?in=g&by=reason');
  await expect(page.getByText('Only World Heritage sites')).toBeVisible();
});
for (const [name, url] of [
  ['all lists', './?in=w,g,b,t&country=JP'],
  ['geopark', './?in=g&site=20001'],
  ['reserve', './?in=b&site=30010'],
  ['tradition', './?in=t&site=42239'],
  ['new page', './sites/30010/'],
])
  test(`accessible: ${name}`, async ({ page }) => {
    await page.goto(url);
    await page.waitForTimeout(2500);
    expect(await serious(page)).toEqual([]);
  });
test('closing a page returns to the same place in a long list', async ({ page }) => {
  await page.goto('./?in=w,g,b,t');
  await expect(heading(page)).toContainText('traditions');
  await page.waitForTimeout(1500);
  await page.locator('.list').evaluate((l) => (l.scrollTop = 60000));
  // The rows this far down are built after the scroll, however long that takes.
  const opened = await page.waitForFunction(() => {
    const l = document.querySelector('.list')!;
    const t = l.getBoundingClientRect().top;
    const b = [...l.querySelectorAll<HTMLElement>('button[data-id]')].find(
      (x) => x.getBoundingClientRect().top > t + 100,
    );
    b?.click();
    return b?.dataset.id;
  });
  const before = await opened.jsonValue();
  await expect(page.locator('article')).toBeVisible();
  await page.locator('.back').click();
  await expect(page.locator(`[data-id="${before}"]`)).toBeInViewport();
});

test('one camera rule serves every place', async ({ page }) => {
  const cam = async (id: number) => {
    await page.goto(`./?site=${id}&view=3d`);
    await expect(page.locator('.who')).toContainText('UNESCO’s recorded point');
    await page.waitForTimeout(2600);
    return page.evaluate(() => {
      const m = (document.querySelector('.map') as any).mapView.map;
      return [Math.round(m.getPitch()), Math.round(m.getBearing())];
    });
  };
  expect(await cam(252)).toEqual(await cam(91));
});
test('phone: the open list closes from its handle and from Map', async ({ browser }) => {
  const c = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      baseURL: `http://localhost:${process.env.PORT ?? 5199}/inscribed/`,
    }),
    page = await c.newPage();
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  const top = () => page.locator('.panel').evaluate((e) => Math.round(e.getBoundingClientRect().top));
  const rest = await top();
  for (const shut of [
    () => page.locator('.grab').tap(),
    () => page.getByRole('button', { name: 'Map', exact: true }).tap(),
  ]) {
    await page.getByRole('button', { name: 'Filters' }).tap();
    await page.waitForTimeout(500);
    expect(await top()).toBeLessThan(rest);
    for (let k = 0; k < 2 && (await top()) < rest; k++) {
      await shut();
      await page.waitForTimeout(500);
    }
    expect(await top()).toBeGreaterThanOrEqual(rest);
    while ((await top()) !== rest) {
      await page.locator('.grab').tap();
      await page.waitForTimeout(500);
    }
    await expect(page).not.toHaveURL(/by=/);
  }
  await c.close();
});
for (const [w, h] of [
  [768, 1024],
  [820, 1180],
  [900, 700],
  [1024, 768],
  [844, 390],
])
  test(`nothing collides at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('./');
    await expect(heading(page)).toBeVisible();
    await page.waitForTimeout(1200);
    expect(
      await page.evaluate(() => {
        const p = document.querySelector('.panel')!.getBoundingClientRect(),
          bad: string[] = [];
        for (const e of document.querySelectorAll('.panel button, .panel select')) {
          if (innerHeight <= 520 && e.closest('.colls')) continue; // rows meant to scroll sideways
          const r = e.getBoundingClientRect();
          if (r.width && r.right > p.right + 1) bad.push(e.textContent!.trim().slice(0, 30));
        }
        for (const e of document.querySelectorAll('.maplibregl-ctrl button')) {
          const r = e.getBoundingClientRect();
          if (r.width && !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
            bad.push('covered: ' + e.getAttribute('aria-label'));
        }
        return bad;
      }),
    ).toEqual([]);
    const row = page.locator('.list button').first();
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport();
  });
test('leaving 3D before it arrives leaves the map alone', async ({ page }) => {
  await page.goto('./?site=252');
  await expect(page.getByRole('button', { name: 'Descend to the site' })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.route('**/data/s/91.json', async (r) => {
    await new Promise((k) => setTimeout(k, 1500));
    await r.continue();
  });
  await page.goto('./?site=91');
  await page.getByRole('button', { name: 'Descend to the site' }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(3000);
  expect(
    await page.evaluate(() => (document.querySelector('.map') as any).mapView.map.getPitch()),
  ).toBeLessThan(5);
});
test('a slow answer cannot undo Back', async ({ page }) => {
  await page.route('**/more-t.json', async (r) => {
    await new Promise((k) => setTimeout(k, 1500));
    await r.continue();
  });
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.goto('./?site=709');
  await page.locator('article .near button').first().click();
  await page.goBack();
  await page.waitForTimeout(2200);
  await expect(page).not.toHaveURL(/site=4\d{4}/);
});
test('search looks inside descriptions and says so', async ({ page }) => {
  await page.goto('./?q=volcanic');
  await expect(page.getByText('Mentioned in its description').first()).toBeVisible();
  await page.goto('./?q=flamenco');
  await expect(page.getByRole('button', { name: /^Add \d+ living tradition/ })).toBeVisible();
});
test('Enter opens the only match', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.waitForTimeout(800);
  const box = page.getByRole('combobox', { name: /Search/ });
  await box.fill('taj mahal');
  await box.press('Enter');
  await expect(page.getByRole('heading', { name: 'Taj Mahal' })).toBeVisible();
});

const phone = async (browser: any, width = 390, height = 844) => {
  const c = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    baseURL: `http://localhost:${process.env.PORT ?? 5199}/inscribed/`,
  });
  return [c, await c.newPage()];
};
test('a chosen view says so, and UNESCO’s own point is one choice away', async ({ page }) => {
  await page.goto('./?site=86&view=3d');
  await expect(page.locator('.who')).toContainText('a view chosen by Inscribed');
  const pick = page.getByLabel('Part of the site');
  await expect(pick.locator('option:checked')).toHaveText('The Pyramids of Giza');
  await pick.selectOption({ index: 1 });
  await expect(page.locator('.who')).toContainText('UNESCO’s recorded point');
  await expect(page).toHaveURL(/part=/);
});
test('famous names lead to their place', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  const box = page.getByRole('combobox', { name: /Search/ });
  for (const [q, name] of [
    ['angkor wat', /Angkor/],
    ['everest', /Sagarmatha/],
    ['pyramids of giza', /Memphis/],
  ] as const) {
    await box.fill(q);
    await expect(page.getByRole('option', { name }).first()).toBeVisible();
  }
});
test('opening a place while typing keeps it open', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.waitForTimeout(800);
  const box = page.getByRole('combobox', { name: /Search/ });
  await box.pressSequentially('taj mahal', { delay: 5 });
  await box.press('ArrowDown');
  await box.press('Enter');
  await page.waitForTimeout(700);
  await expect(page.getByRole('heading', { name: 'Taj Mahal' })).toBeVisible();
});
test('the map follows a search', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByRole('combobox', { name: /Search/ }).fill('kyoto');
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('.map') as any).mapView?.map.getCenter().lng), {
      timeout: 10000,
    })
    .toBeGreaterThan(110);
});
test('saved places are kept and make a list', async ({ page }) => {
  await page.goto('./?site=252');
  await page.getByRole('button', { name: 'Save this place' }).click();
  await page.goto('./');
  await page.getByRole('button', { name: 'Saved (1)' }).click();
  await expect(page).toHaveURL(/pick=252/);
  await expect(page.locator('.list')).toContainText('Taj Mahal');
});
test('places can be ordered by height and by distance', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 78.04, latitude: 27.17 });
  await page.goto('./');
  await page.getByLabel('Sort').selectOption('high');
  await expect(page.locator('.list button[data-id]').first()).toContainText('Sagarmatha');
  await page.getByLabel('Sort').selectOption('near');
  await expect(page.locator('.list button[data-id]').first()).toContainText(/Agra|Taj/);
});
test('refusing to share a location is explained', async ({ page, context }) => {
  await context.clearPermissions();
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_, no) => no!({ code: 1 } as any);
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.locator('.app')).toContainText(/location/i);
  await expect(page.getByLabel('Sort')).toHaveValue('name');
});
test('a year on the timeline selects it, and playing puts every pin back', async ({ page }) => {
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.waitForTimeout(1500);
  const n = () =>
    page.evaluate(
      () =>
        (document.querySelector('.map') as any).mapView.map.getSource('sites').serialize().data.features
          .length,
    );
  const all = await n();
  await page.getByRole('button', { name: 'Play the years' }).click();
  await page.waitForTimeout(800);
  expect(await n()).toBeLessThan(all);
  await page.getByLabel(/^Country/).selectOption('IT');
  await page.getByLabel(/^Country/).selectOption('');
  await expect.poll(n).toBe(all);
  await page.locator('.bars').click({ position: { x: 200, y: 20 } });
  await expect(page).toHaveURL(/from=(\d{4})&to=\1/);
});
test('phone landscape: results are within reach', async ({ browser }) => {
  const [c, page] = await phone(browser, 844, 390);
  await page.goto('./?country=IT');
  await expect(heading(page)).toBeVisible();
  await expect(page.locator('.list button[data-id]').first()).toBeInViewport();
  await page.getByRole('button', { name: 'Filters' }).tap();
  await expect(page.getByLabel(/^Country/)).toBeVisible();
  await c.close();
});
test('phone: the sheet follows the finger', async ({ browser }) => {
  const [c, page] = await phone(browser);
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  const top = () => page.locator('.panel').evaluate((e: any) => e.getBoundingClientRect().top);
  await page.waitForTimeout(500);
  const from = await top(),
    g = (await page.locator('.grab').boundingBox())!;
  await page.mouse.move(195, g.y + 10);
  await page.mouse.down();
  await page.mouse.move(195, g.y - 90, { steps: 5 });
  expect(Math.abs(from - 100 - (await top()))).toBeLessThan(12);
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect(await top()).toBeLessThan(200);
  await c.close();
});
test('phone: a shared land view shows the land, and tiles can be tapped', async ({ browser }) => {
  const [c, page] = await phone(browser);
  await page.goto('./?by=height');
  await expect(page.locator('.find')).toBeVisible();
  await page.waitForTimeout(600);
  expect(
    await page.locator('.panel').evaluate((e: any) => innerHeight - e.getBoundingClientRect().top),
  ).toBeLessThan(140);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await c.close();
});
test('text at twice the size stays readable', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  await expect(heading(page)).toBeVisible();
  await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(() => {
      const box = (q: string) => document.querySelector(q)?.getBoundingClientRect(),
        a = box('.ruler'),
        b = box('.maplibregl-ctrl-attrib');
      return !a || !b || a.bottom <= b.top + 1 || a.right <= b.left;
    }),
  ).toBe(true);
});
test('the browser blocks nothing the site needs', async ({ page }) => {
  const refused: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) refused.push(m.text());
  });
  await page.goto('./?site=274&view=3d');
  await expect(page.locator('.who')).toContainText('m of relief', { timeout: 25000 });
  await page.goto('./?site=252');
  await page.waitForTimeout(2000);
  expect(refused).toEqual([]);
});

test('typing from an open place keeps that place in history', async ({ page }) => {
  await page.goto('./?site=1557');
  await expect(page.locator('article')).toBeVisible();
  await page.getByRole('combobox', { name: /Search/ }).fill('castle');
  await expect(page).toHaveURL(/q=castle/);
  await page.goBack();
  await expect(page).toHaveURL(/site=1557/);
});
test('a partial building count is not shown as fact', async ({ page }) => {
  let n = 0;
  await page.route(/openfreemap.*\/14\/\d+\/\d+/, (r) =>
    n++ % 2 ? r.fulfill({ status: 503 }) : r.continue(),
  );
  await page.goto('./?site=91&view=3d');
  await expect(page.locator('.who')).toContainText('Building count didn’t load', { timeout: 25000 });
});

test('two places are compared at one scale, with a link', async ({ page }) => {
  await page.goto('./?site=274');
  await page.getByRole('button', { name: 'Compare with another place' }).click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Find a place').fill('kilimanjaro');
  await box.getByRole('button', { name: /Kilimanjaro/ }).click();
  await expect(page).toHaveURL(/site=274&with=403/);
  await expect(box).toContainText('rises and falls');
  await expect(box.locator('.plot path')).toHaveCount(2, { timeout: 20000 });
  await page.waitForTimeout(300);
  expect(await serious(page)).toEqual([]);
  await page.reload();
  await expect(box).toContainText('Two places at one scale');
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/with=/);
  await expect(page.getByRole('heading', { name: /Machu Picchu/ })).toBeVisible();
});
test('phone: a comparison fits the screen', async ({ browser }) => {
  const [c, page] = await phone(browser, 320, 568);
  await page.goto('./?site=80&with=1040');
  const box = page.getByRole('dialog');
  await expect(box.locator('.plot path')).toHaveCount(2, { timeout: 20000 });
  expect(await box.evaluate((e: any) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await c.close();
});
test('a comparison admits when the land did not load', async ({ page }) => {
  await page.route(/mapterhorn/, (r) => r.abort());
  await page.goto('./?site=274&with=403');
  await expect(page.getByRole('dialog')).toContainText('The elevation didn’t load', { timeout: 20000 });
});
test('directions lead to what people come to see', async ({ page }) => {
  await page.goto('./?site=303');
  await expect(page.getByRole('link', { name: /Get directions to Devil/ })).toHaveAttribute(
    'href',
    /-25\.69\d*,-54\.43/,
  );
});

for (const [w, h] of [
  [320, 568],
  [390, 844],
  [844, 390],
])
  test(`${w}x${h}: both ends of a section can be reached`, async ({ browser }) => {
    const [c, page] = await phone(browser, w, h);
    await page.goto('./?site=274&view=3d');
    await page.getByRole('button', { name: 'Cut a section' }).click({ timeout: 25000 });
    await expect(page.locator('.end')).toHaveCount(2);
    await page.waitForTimeout(500);
    // The middle of each handle must be the handle, not a card on top of it.
    const free = await page.locator('.end').evaluateAll((l: Element[]) =>
      l.map((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    );
    expect(free).toEqual([true, true]);
    await c.close();
  });
test('land groups can be reached and listed by keyboard', async ({ page }) => {
  await page.goto('./?by=height');
  const g = page.getByRole('button', { name: /^Above 3,000 m \d+/ });
  await g.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/pick=/);
  expect(await serious(page)).toEqual([]);
});
test('saved places stay one step away while filtering', async ({ page }) => {
  await page.goto('./?site=252');
  await page.evaluate(() => localStorage.setItem('inscribed.saved', '[252]'));
  await page.goto('./?country=fr');
  await page.getByRole('button', { name: 'Saved places (1)' }).click();
  await expect(page.locator('#panel, .panel').first()).toContainText('1 saved place');
});

test('a slow sort does not undo a newer choice', async ({ page }) => {
  await page.route(/land-w\.json/, async (r) => {
    await new Promise((k) => setTimeout(k, 1500));
    await r.continue();
  });
  await page.goto('./');
  const sort = page.getByLabel('Sort').first();
  await sort.selectOption('high');
  await sort.selectOption('new');
  await page.waitForTimeout(2500);
  await expect(sort).toHaveValue('new');
});
test('a search inside a filter says where the place is', async ({ page }) => {
  await page.goto('./?country=it&q=taj%20mahal');
  await page.getByRole('button', { name: /Search everywhere/ }).click();
  await expect(page.locator('[data-id="252"]')).toBeVisible();
});
test('leaving 3D returns to the button that opened it', async ({ page }) => {
  await page.goto('./?site=274');
  await page.getByRole('button', { name: 'Descend to the site' }).click();
  await expect(page.getByRole('button', { name: 'Back to map' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Descend to the site' })).toBeFocused();
});
test('the danger filter shows only sites in danger', async ({ page }) => {
  await page.goto('./?danger=1');
  const rows = page.locator('[data-id]');
  await expect(rows.first()).toContainText('In danger');
  expect(await rows.filter({ hasNotText: 'In danger' }).count()).toBe(0);
});

test('a place leads to similar land elsewhere, side by side', async ({ page }) => {
  await page.goto('./?site=403');
  const like = page.locator('.like button');
  await expect(like).toHaveCount(3);
  await like.first().click();
  await expect(page).toHaveURL(/site=403&with=\d+/);
  await expect(page.getByRole('dialog')).toContainText('Two places at one scale');
  await page.keyboard.press('Escape');
  expect(await serious(page)).toEqual([]);
});

test('the first page says what the site is before any script runs', async ({ browser }) => {
  const c = await browser.newContext({
    javaScriptEnabled: false,
    baseURL: `http://localhost:${process.env.PORT ?? 5199}/inscribed/`,
  });
  const page = await c.newPage();
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('World Heritage');
  await expect(page.locator('body')).not.toContainText('%TOTAL%');
  await page.getByRole('link', { name: 'Browse by country' }).click();
  await page.getByRole('link', { name: 'Peru', exact: true }).click();
  await page.getByRole('link', { name: 'Historic Sanctuary of Machu Picchu' }).first().click();
  await expect(page.locator('main')).toContainText('higher than');
  await c.close();
});

test('the title stays descriptive once the map has started', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('World Heritage sites');
  await expect(page).toHaveTitle(/^UNESCO World Heritage map in 3D: all [\d,]+ sites/);
});
