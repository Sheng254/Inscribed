// Makes public/share.jpg, the picture shown when a link is posted. Usage: node tools/share.mjs <photo of the land, PNG>
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const b = await chromium.launch({ channel: 'chrome' }),
  p = await b.newPage({ viewport: { width: 1200, height: 630 } }),
  img = (await readFile(process.argv[2])).toString('base64'),
  font = (
    await readFile(
      'node_modules/@fontsource-variable/commissioner/files/commissioner-latin-flar-normal.woff2',
    )
  ).toString('base64');
await p.setContent(`<style>@font-face{font-family:C;src:url(data:font/woff2;base64,${font});font-weight:100 900}
body{margin:0;width:1200px;height:630px;background:linear-gradient(90deg,rgb(8 16 14/.86),rgb(8 16 14/.1) 75%),url(data:image/png;base64,${img}) center 40%/cover;color:#fff;font-family:C;font-variation-settings:'FLAR' 100}
div{padding:64px;height:502px;display:flex;flex-direction:column;justify-content:space-between}h1{font-size:76px;line-height:1.06;font-weight:600;margin:0;max-width:640px;text-wrap:balance}p{font-size:30px;margin:0;line-height:1.35}b{font-size:38px;font-weight:600}</style>
<div><b>Inscribed</b><section><h1>See the land behind the world’s heritage</h1><p style="margin-top:22px">UNESCO’s places, on real terrain</p></section></div>`);
await p.waitForTimeout(500);
await p.screenshot({ path: 'public/share.jpg', type: 'jpeg', quality: 82 });
await b.close();
