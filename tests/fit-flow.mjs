// 浏览器自动化：灵感案例 →「试穿这套 →」落库 → 刷新保留 → 中层呈现 → 手动改选一致性。
//
// 运行命令（在项目根目录）：node tests/fit-flow.mjs
// 前提：本地服务已在 http://127.0.0.1:8000 运行（node server/server.mjs），本测试不重启该进程。
// 说明：只访问本地静态资源与本地 /api/similar 规则检索接口；不点「生成 AI 试穿图」，不消耗模型额度。
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const require = createRequire(import.meta.url);
const dep = process.env.PLAYWRIGHT_CORE || join(tmpdir(), 'yixu-qa', 'node_modules', 'playwright-core');
const {chromium} = require(existsSync(dep) ? dep : 'playwright-core');
const origin = 'http://127.0.0.1:8000';
const CASE_ID = 'w0401'; // 浅蓝衬衫 + 灰条纹开衫 + 黑阔腿裤 的叠穿案例

const browser = await chromium.launch({channel: 'chrome', headless: true});
const errors = [];
let similarPayload = null;
try {
  const context = await browser.newContext({viewport: {width: 1366, height: 900}});
  await context.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (req.method() === 'GET') return route.continue();
    // 仅允许本地灵感检索；其余 POST（试衣/识别/推荐等）一律拦截，避免触发付费模型。
    if (url.pathname === '/api/similar') {
      similarPayload = req.postDataJSON();
      return route.continue();
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', err => errors.push(err.message));

  await page.goto(origin + '/yixu-offline.html#style');
  await page.waitForSelector('[data-ins="open"]', {timeout: 10000});

  // 条件：12°C、日常上课、雨水概率低。直接写会话状态，不触发天气/推荐接口。
  await page.evaluate(() => {
    state.data.scene = '日常上课';
    state.weather = {...state.weather, temp: 12, feels: 12, min: 10, rain: 10, source: 'demo'};
  });

  const similarPromise = page.waitForResponse(r => r.url().endsWith('/api/similar'), {timeout: 15000});
  await page.locator(`[data-ins="open"][data-entry="${CASE_ID}"]`).click();
  const response = await similarPromise;
  assert(response.ok(), '本地 /api/similar 返回非 200: ' + response.status());
  const body = await response.json();
  assert(Array.isArray(body.outfit) && body.outfit.length,
    'similar 未返回可用 outfit: ' + JSON.stringify(body).slice(0, 200));

  // 等待搭配板渲染出「试穿这套 →」按钮（answer.choice 必须存在）。
  await page.waitForSelector('[data-ins="fit"]', {timeout: 15000});

  // 从实际请求负载的候选中定位与推荐一致的搭配，取其 ids 与 midId（不写死具体单品名）。
  const choice = (similarPayload?.candidates || []).find(c => Array.isArray(c.ids) &&
    c.ids.length === body.outfit.length && c.ids.every(i => body.outfit.includes(i)));
  assert(choice, '在请求候选中找不到与推荐一致的搭配: ' + JSON.stringify(body.outfit));
  const expected = {ids: choice.ids.slice(), midId: choice.midId || null};

  // 点击「试穿这套 →」，进入虚拟试衣间。
  await page.locator('[data-ins="fit"]').click();
  await page.waitForSelector('#try-on', {timeout: 10000});

  const afterFit = await page.evaluate(() => ({fit: state.data.fit.slice(), midId: state.data.fitMidId ?? null}));
  assert.deepEqual(afterFit.fit, expected.ids,
    'state.data.fit 与推荐不一致，实际 [' + afterFit.fit.join(',') + ']，期望 [' + expected.ids.join(',') + ']');
  if (expected.midId) {
    assert.notEqual(afterFit.midId, null, '该套带中层，但 fitMidId 为 null');
    assert.equal(afterFit.midId, expected.midId,
      'fitMidId 与推荐中层不一致，实际 ' + afterFit.midId + '，期望 ' + expected.midId);
    assert(afterFit.fit.includes(afterFit.midId), 'fitMidId 不在 fit 列表内: ' + afterFit.midId);
  } else {
    assert.equal(afterFit.midId, null, '该套无中层，fitMidId 应为 null，实际 ' + afterFit.midId);
  }

  // 三层/搭配板呈现检查：中层若存在，应出现在上身预览的穿着单品里。
  const render = await page.evaluate(() => {
    const slots = outfitSlots(state.data.fit, state.data.fitMidId);
    const pieceSlots = [...document.querySelectorAll('.tryin .piece-slot')].map(n => n.textContent.trim());
    return {midSlot: slots.中层?.id || null, pieceSlots};
  });
  assert.equal(!!render.midSlot, !!expected.midId, '中层与穿着单品呈现不符');
  if (expected.midId) {
    assert(render.pieceSlots.includes('中层'), '页面未出现中层单品，实际 [' + render.pieceSlots.join('|') + ']');
  }

  // 刷新页面后，fit 与 fitMidId 仍应从 IndexedDB 保留。
  await page.reload();
  await page.waitForSelector('#try-on', {timeout: 10000});
  const persisted = await page.evaluate(() => ({fit: state.data.fit.slice(), midId: state.data.fitMidId ?? null}));
  assert.deepEqual(persisted.fit, expected.ids, '刷新后 fit 未保留: [' + persisted.fit.join(',') + ']');
  assert.equal(persisted.midId, expected.midId, '刷新后 fitMidId 未保留，实际 ' + persisted.midId);

  // 负向保护：手动在搭配板改选单品后，fitMidId 不能指向不在 fit 里的 id。
  const edited = await page.evaluate(() => {
    const form = document.querySelector('#try-on');
    const mid = form.querySelector('select[name="中层"]');
    const top = form.querySelector('select[name="上装"]');
    const options = [...mid.options].filter(o => o.value && o.value !== mid.value && o.value !== top.value);
    let changed = false;
    if (options.length) {mid.value = options[0].value; changed = true;}
    return {changed, midValue: mid.value};
  });
  if (edited.changed) {
    await page.locator('#try-on button[type="submit"]').click();
    await page.waitForFunction(() => !!document.querySelector('#try-on'), {timeout: 8000});
    const afterEdit = await page.evaluate(() => ({fit: state.data.fit.slice(), midId: state.data.fitMidId ?? null}));
    assert(afterEdit.midId === null || afterEdit.fit.includes(afterEdit.midId),
      '手动改选后 fitMidId 指向不在 fit 的 id: midId=' + afterEdit.midId + ' fit=[' + afterEdit.fit.join(',') + ']');
  }

  assert.deepEqual(errors, [], '页面运行报错: ' + errors.join(' | '));
  console.log('PASS fit-flow: 推荐落库、刷新保留、中层呈现与手动改选一致性（案例 ' + CASE_ID +
    '，中层 ' + (expected.midId || '无') + '）');
} finally {
  await browser.close();
}
