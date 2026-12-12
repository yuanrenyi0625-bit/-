// 六种风格 × 桌面/手机 验收：错配图、文字溢出、拼图裁切。
// 用法：node tests/style-audit.mjs  （需要本地服务 http://127.0.0.1:8000 已在跑）
// 截图写到 %TEMP%/yixu-style-audit/，汇总写到 artifacts/style-audit.json。
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const pw = await require(process.env.PLAYWRIGHT_CORE || join(tmpdir(), 'yixu-qa/node_modules/playwright-core'));
const outDir = join(tmpdir(), 'yixu-style-audit');
mkdirSync(outDir, {recursive: true});
const STYLES = [['campus', '清爽学院'], ['formal', '日常通勤'], ['romantic', '温柔知性'], ['street', '美式街头'], ['retro', '复古风'], ['americana', '美式复古']];
const VIEWS = [{key: '1366', width: 1366, height: 900, dpr: 1}, {key: '390', width: 390, height: 844, dpr: 2}];

const browser = await pw.chromium.launch({channel: 'chrome', headless: true});
const report = {generatedAt: new Date().toISOString(), styles: []};
try {
  for (const view of VIEWS) {
    for (const [id, name] of STYLES) {
      const page = await browser.newPage({viewport: {width: view.width, height: view.height}, deviceScaleFactor: view.dpr});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(20000);
      await page.route('**/*', r => {
        const q = r.request(), u = new URL(q.url());
        return u.origin === 'http://127.0.0.1:8000' && !u.pathname.includes('weather') && (q.method() === 'GET' || u.pathname === '/api/similar')
          ? r.continue() : r.abort();
      });
      await page.goto('http://127.0.0.1:8000/yixu-offline.html#today');
      await page.waitForSelector('.looks .look');
      await page.evaluate(({style}) => {
        state.data.style = style;
        state.data.scene = '日常上课';
        state.weather = {temp: 12, feels: 12, min: 8, max: 15, rain: 0, code: 0, source: 'demo'};
        refreshLooks();
        render();
        scrollTo(0, 0);
      }, {style: id});
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        for (const img of document.querySelectorAll('.looks img,.hero-art img,.ins-card img')) {
          if (!img.complete) img.decode?.().catch(() => {});
        }
      });
      await page.waitForTimeout(300);
      const facts = await page.evaluate(() => {
        const rect = node => { const r = node.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height)}; };
        const visible = node => { const r = node.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
        const images = [...document.querySelectorAll('.looks img,.hero-art img')].filter(visible).map(img => {
          const box = rect(img), natural = {w: img.naturalWidth, h: img.naturalHeight};
          const fit = getComputedStyle(img).objectFit;
          const boxRatio = box.w / box.h, naturalRatio = natural.w / natural.h;
          return {
            src: (img.currentSrc || img.src || '').split('/').slice(-2).join('/'),
            alt: img.getAttribute('alt') || '',
            natural, box, fit,
            ratioDrift: +(boxRatio / naturalRatio).toFixed(3)
          };
        });
        const overflow = [];
        for (const node of document.querySelectorAll('.wrap,.look,.look-body,.hero-copy,.hero-details,.controls-fields,.hero-image figcaption,.look-images')) {
          if (!visible(node)) continue;
          if (node.scrollWidth > node.clientWidth + 1) overflow.push({sel: node.className, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth});
          if (node.scrollHeight > node.clientHeight + 1 && getComputedStyle(node).overflow !== 'visible') overflow.push({sel: node.className, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight});
        }
        const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const looks = [...document.querySelectorAll('.looks .look')].map(look => ({
          label: look.querySelector('.look-label')?.textContent || '',
          title: look.querySelector('h3')?.textContent || '',
          pieces: [...look.querySelectorAll('.look-images img')].map(i => i.getAttribute('alt')).filter(Boolean)
        }));
        const cover = {
          caption: document.querySelector('.hero-image figcaption')?.textContent?.replace(/\s+/g, ' ').trim() || '',
          thumbs: [...document.querySelectorAll('.hero-details>div')].map(d => ({
            name: d.querySelector('img')?.getAttribute('alt') || '',
            similar: !!d.querySelector('.piece-sim')
          }))
        };
        return {images, overflow, docOverflow, looks, cover, title: document.querySelector('.hero-copy h1')?.textContent};
      });
      await page.evaluate(() => { document.querySelector('#toast')?.remove(); });
      const file = join(outDir, `style-${id}-${view.key}.png`);
      await page.screenshot({path: file});
      const looksFile = join(outDir, `looks-${id}-${view.key}.png`);
      const looksEl = await page.$('.looks');
      if (looksEl) await looksEl.screenshot({path: looksFile});
      const broken = facts.images.filter(i => i.natural.w === 0);
      const drifted = facts.images.filter(i => Math.abs(i.ratioDrift - 1) > 0.02 && i.fit === 'fill');
      report.styles.push({style: id, name, view: view.key, shot: file, looksShot: looksFile, ...facts, broken, drifted, errors});
      await page.close();
    }
  }
} finally {
  await browser.close();
}

writeFileSync(join('artifacts', 'style-audit.json'), JSON.stringify(report, null, 2) + '\n');
const problems = [];
for (const row of report.styles) {
  if (row.broken.length) problems.push(`${row.style}/${row.view} 破图 ${row.broken.map(b => b.src).join(',')}`);
  if (row.drifted.length) problems.push(`${row.style}/${row.view} 拉伸变形 ${row.drifted.length}`);
  if (row.docOverflow) problems.push(`${row.style}/${row.view} 页面横向溢出`);
  if (row.overflow.length) problems.push(`${row.style}/${row.view} 元素溢出 ${row.overflow.map(o => o.sel).join('|')}`);
  if (row.errors.length) problems.push(`${row.style}/${row.view} 脚本错误 ${row.errors.join('|')}`);
  if (row.cover.thumbs.length === 0) problems.push(`${row.style}/${row.view} 右侧无单品`);
}
for (const row of report.styles.filter(r => r.view === '1366')) {
  console.log(`\n[${row.style}] ${row.name} · cover=${row.cover.thumbs.map(t => t.name + (t.similar ? '(相似)' : '')).join(' / ')}`);
  row.cover.thumbs.forEach(t => assert(t.name, '封面单品缺名字'));
  for (const look of row.looks) console.log('  ' + look.label + '：' + look.pieces.join(' + '));
}
console.log('\n截图目录', outDir);
if (problems.length) { console.log('发现问题：\n' + problems.join('\n')); process.exitCode = 1; }
else console.log('PASS 六风格双端截图，无破图 / 无溢出 / 无拉伸 / 右侧单品齐全');
