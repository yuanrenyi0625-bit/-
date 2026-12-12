// node tests/tryon-live.mjs — 用默认 AI 模特 + 12°C/日常上课/w0401 那套走一次真实 /api/tryon。
// 只提交一次（失败最多重试一次），不做批量刷图；结果写进 data/results 与 public/assets/tryon。
import {createRequire} from 'node:module';
import {writeFileSync, mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';

const require = createRequire(process.env.TEMP + '/yixu-qa/check.cjs');
const {chromium} = require('playwright-core');

const root = path.resolve('.');
const BASE = 'http://127.0.0.1:8000/yixu-offline.html#tryon';
const OUTFIT = {
  上装: 'shirtSkyFit',
  下装: 'trouserInkThick',
  中层: 'knitGreyStripe',
  外套: 'coat-teddy-cream',
  鞋履: 'canvas',
  配饰: 'washedCap'
};
const resultsDir = path.join(root, 'data/results');
const publicDir = path.join(root, 'public/assets/tryon');
mkdirSync(resultsDir, {recursive: true});
mkdirSync(publicDir, {recursive: true});

const summary = {attempts: [], startedAt: new Date().toISOString()};

async function attempt(n) {
  const record = {attempt: n, startedAt: Date.now(), post: null, gets: [], error: '', image: '', ms: 0};
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  const page = await browser.newPage({viewport: {width: 1366, height: 910}});
  page.on('response', async res => {
    const url = res.url();
    if (url.endsWith('/api/tryon') && res.request().method() === 'POST') {
      record.post = {status: res.status(), body: await res.json().catch(() => null)};
    } else if (url.includes('/api/tryon/')) {
      record.gets.push({status: res.status(), body: await res.json().catch(() => null)});
    }
  });
  try {
    await page.goto(BASE, {waitUntil: 'domcontentloaded'});
    await page.waitForSelector('#try-on');
    for (const [slot, id] of Object.entries(OUTFIT)) {
      await page.selectOption('#try-on select[name="' + slot + '"]', id);
    }
    // 试衣表单在折叠面板里，先展开再用 DOM 勾选（复选框不可见时 Playwright 点不到，但 FormData 仍然读取 checked）。
    await page.evaluate(() => { document.querySelectorAll('#cloud-try').forEach(el => { const d = el.closest('details'); if (d) d.open = true; }); });
    await page.evaluate(() => { const box = document.querySelector('#cloud-try input[name="includeExtras"]'); box.checked = true; box.dispatchEvent(new Event('change', {bubbles: true})); });
    await page.click('#cloud-try button[type="submit"]');
    const deadline = Date.now() + 240000;
    let src = '';
    while (Date.now() < deadline) {
      const state = await page.evaluate(() => {
        const err = document.querySelector('#cloud-try .message.error');
        const img = document.querySelector('figure.tryon-photo img');
        return {error: err ? err.textContent.trim() : '', src: img ? img.getAttribute('src') : ''};
      });
      if (state.error) { record.error = state.error; break; }
      if (state.src && !state.src.includes('tryon-model.jpg')) { src = state.src; break; }
      await page.waitForTimeout(1500);
    }
    record.ms = Date.now() - record.startedAt;
    if (src) {
      const b64 = await page.evaluate(async u => {
        const r = await fetch(u);
        const buf = new Uint8Array(await r.arrayBuffer());
        let s = '';
        for (const byte of buf) s += String.fromCharCode(byte);
        return btoa(s);
      }, src);
      const buffer = Buffer.from(b64, 'base64');
      const ext = /\.png$/i.test(src) ? 'png' : 'jpg';
      const publicPath = path.join(publicDir, 'verified-w0401-12c.' + ext);
      const resultPath = path.join(resultsDir, path.basename(src.split('?')[0]) || ('verified-w0401-12c.' + ext));
      writeFileSync(publicPath, buffer);
      writeFileSync(resultPath, buffer);
      record.image = src;
      record.bytes = buffer.length;
      record.publicPath = publicPath;
      record.resultPath = resultPath;
    }
  } catch (error) {
    record.error = record.error || String(error.message || error);
    record.ms = Date.now() - record.startedAt;
  } finally {
    await browser.close();
  }
  return record;
}

const first = await attempt(1);
summary.attempts.push(first);
if (!first.publicPath) {
  const second = await attempt(2);
  summary.attempts.push(second);
}
const last = summary.attempts[summary.attempts.length - 1];
summary.ok = Boolean(last.publicPath);
summary.taskId = last.post?.body?.taskId || '';
summary.cached = Boolean(last.post?.body?.cached || last.gets.some(g => g.body?.cached));
summary.fallback = last.post?.body?.fallback || '';
summary.status = last.gets.map(g => g.body?.status).filter(Boolean).pop() || '';
summary.ms = last.ms;
summary.publicPath = last.publicPath || '';
summary.resultPath = last.resultPath || '';
summary.error = last.error || '';
summary.bytes = last.bytes || 0;
console.log(JSON.stringify(summary, null, 2));
if (summary.ok) console.log('PASS tryon-live: 真实出图 ' + summary.publicPath + '（' + summary.ms + ' ms，状态 ' + (summary.status || 'SUCCEEDED') + '）');
else console.log('FAIL tryon-live: ' + (summary.error || '未拿到结果图') + '（post=' + JSON.stringify(last.post) + '）');
process.exit(summary.ok ? 0 : 1);
