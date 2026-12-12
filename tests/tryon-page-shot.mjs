// node tests/tryon-page-shot.mjs — 截虚拟试衣间与试衣照片页，确认默认 AI 模特与已验证缓存的标注。
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const require = createRequire(process.env.TEMP + '/yixu-qa/check.cjs');
const {chromium} = require('playwright-core');
mkdirSync('artifacts/shots', {recursive: true});
const browser = await chromium.launch({channel: 'chrome', headless: true});
for (const [page_, file] of [['tryon', 'artifacts/shots/tryon-1366.png'], ['avatar', 'artifacts/shots/avatar-1366.png']]) {
  const page = await browser.newPage({viewport: {width: 1366, height: 1100}});
  await page.goto('http://127.0.0.1:8000/yixu-offline.html#' + page_, {waitUntil: 'networkidle'});
  await page.evaluate(() => { document.querySelectorAll('details').forEach(d => { d.open = true; }); });
  await page.waitForTimeout(800);
  await page.screenshot({path: file, fullPage: true});
  const label = await page.evaluate(() => document.body.innerText.includes('示例模特为 AI 生成，非真人'));
  const cache = await page.evaluate(() => document.body.innerText.includes('已验证缓存'));
  console.log(page_, file, 'modelNote=' + label, 'cache=' + cache);
  await page.close();
}
const mobile = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2});
await mobile.goto('http://127.0.0.1:8000/yixu-offline.html#tryon', {waitUntil: 'networkidle'});
await mobile.screenshot({path: 'artifacts/shots/tryon-390.png', fullPage: true});
console.log('mobile ok');
await browser.close();
