// node tests/temperature-shots.mjs — 温度验收对照截图（playwright-core，headless Chrome）。
// 不调用付费模型：天气在 page.route 拦掉 Open-Meteo 后直接写 state.weather；
// 搭配结果来自本地规则 + /api/similar 本地校验。截图落在 artifacts/shots/。
import {createRequire} from 'node:module';
import {mkdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(path.join(process.env.TEMP, 'yixu-qa', 'package.json'));
const {chromium} = req('playwright-core');

const OUT = path.join(root, 'artifacts', 'shots');
mkdirSync(OUT, {recursive: true});

const BASE = 'http://127.0.0.1:8000';
const PAGES = {
  after: `${BASE}/yixu-offline.html#style`,
  before: `${BASE}/before-compare.html#style`
};

const desktopCases = ['w0401', 'w0501', 'w0604', 'w0702', 'w0801', 'w0907'].map(id => ({
  id, temp: 12, width: 1366, height: 910, dsf: 1, mobile: false
}));
const mobileCases = ['w0401', 'w0604'].map(id => ({
  id, temp: 12, width: 390, height: 844, dsf: 2, mobile: true
}));

const shots = [...desktopCases, ...mobileCases];
const log = [];

async function shoot(browser, version, cfg) {
  const context = await browser.newContext({
    viewport: {width: cfg.width, height: cfg.height},
    deviceScaleFactor: cfg.dsf,
    isMobile: cfg.mobile,
    hasTouch: cfg.mobile
  });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));

  await page.route('**/*', route => {
    const url = route.request().url();
    if (/open-meteo\.com/i.test(url)) return route.abort();          // 拦掉实时天气
    if (url.startsWith(BASE)) return route.continue();               // 本地静态 + 本地 API
    return route.abort();                                            // 其余外部请求一律不放行
  });

  await page.goto(PAGES[version], {waitUntil: 'networkidle', timeout: 20000});
  await page.waitForSelector('.ins-card', {timeout: 15000});

  // 固定天气与场景条件：12°C、min 9、rain 10，日常上课，女 22 岁。
  await page.evaluate(({temp}) => {
    state.weather = {temp, feels: temp, min: temp - 3, rain: 10, source: 'sample'};
    state.data.scene = '日常上课';
    state.data.profile.gender = 'female';
    state.data.profile.age = 22;
  }, {temp: cfg.temp});

  // 点开案例卡片，等结果区出单品列表或“试穿这套 →”。
  await page.locator(`[data-ins="open"][data-entry="${cfg.id}"]`).first().click();
  await page.waitForSelector('.ins-closet figcaption, [data-ins="fit"], .ins-note', {timeout: 30000});
  await page.waitForTimeout(300);
  await page.evaluate(() => Promise.all(
    [...document.querySelectorAll('.ins-focus img')].map(i => i.decode ? i.decode() : Promise.resolve())
  ));

  const labels = await page.locator('.ins-focus figcaption').allTextContents().catch(() => []);
  const hasFit = await page.locator('[data-ins="fit"]').count();
  const gap = await page.locator('.ins-focus .ins-note, .ins-focus .empty').allTextContents().catch(() => []);

  const file = path.join(OUT, `${version}-${cfg.id}-${cfg.temp}-${cfg.width}.png`);
  const focus = page.locator('.ins-focus').first();
  await focus.screenshot({path: file});

  const size = statSync(file).size;
  log.push({version, id: cfg.id, temp: cfg.temp, width: cfg.width, labels, hasFit: !!hasFit, gap: gap.join(' '), size, failures});
  console.log(`saved ${path.basename(file)} (${size} bytes) 单品: ${labels.join('＋') || '无候选'} 异常: ${failures.length}`);
  await context.close();
}

const browser = await chromium.launch({channel: 'chrome', headless: true});
try {
  for (const cfg of shots) {
    await shoot(browser, 'after', cfg);
    await shoot(browser, 'before', cfg);
  }
} finally {
  await browser.close();
}

const problems = log.filter(x => x.failures.length || (!x.labels.length && !x.hasFit));
console.log('=== 截图汇总 ===');
console.log('总张数: ' + log.length);
console.log('结果区无单品且无试穿按钮: ' + problems.length);
if (problems.length) console.log(JSON.stringify(problems, null, 2));
if (log.length < 10) throw new Error('截图不足 10 张，实测 ' + log.length);
console.log('PASS 截图完成，目录 artifacts/shots/');
