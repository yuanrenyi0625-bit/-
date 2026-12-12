// Run with node tests/feedback-browser.mjs while the local server is running.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const require = createRequire(import.meta.url);
const dependency = process.env.PLAYWRIGHT_CORE || join(tmpdir(), 'yixu-qa', 'node_modules', 'playwright-core');
const {chromium} = require(existsSync(dependency) ? dependency : 'playwright-core');
const executablePath = process.env.CHROME_PATH || join(process.env.ProgramFiles || 'C:/Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe');
const origin = 'http://127.0.0.1:8000';
const url = origin + '/yixu-offline.html#style';
const browser = await chromium.launch({executablePath, headless: true});
const requests = [];
const blockOtherTraffic = context => context.route('**/*', route => {
  const request = route.request();
  const target = new URL(request.url());
  if (target.origin !== origin) return route.abort();
  if (request.method() === 'GET') return route.continue();
  if (request.method() === 'POST' && target.pathname === '/api/similar') {
    requests.push(request.postDataJSON());
    return route.continue();
  }
  return route.abort();
});
try {
  const context = await browser.newContext({viewport: {width: 1366, height: 900}, serviceWorkers: 'block'});
  await blockOtherTraffic(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const open = page.locator('.ins-card [data-ins=open]');
  const control = (action, id) => page.locator('[data-ins="' + action + '"][data-entry="' + id + '"]');
  const waitReady = () => open.first().waitFor();
  async function today() {
    await page.locator('a[href="#today"]').first().click();
    await page.locator('article.look').first().waitFor();
    const looks = await page.locator('article.look').evaluateAll(nodes => nodes.map(node => [...node.querySelectorAll('.look-images img')].map(img => img.alt)));
    await page.locator('a.ins-home[href="#style"]').click();
    await waitReady();
    return looks;
  }
  const press = async (action, id, expected) => {
    await control(action, id).click();
    assert.equal(await control(action, id).getAttribute('aria-pressed'), String(expected));
  };

  await page.goto(url);
  await waitReady();
  assert.equal(await open.count(), 12);
  assert.match(await page.locator('.ins-note').innerText(), /合成穿搭图/);
  assert.deepEqual(requests, []);
  await page.locator('[data-ins=more]').click();
  assert.equal(await open.count(), 24);
  const ids = await open.evaluateAll(nodes => nodes.map(node => node.dataset.entry));
  const catalogCount = Number((await page.locator('.ins-note').innerText()).match(/^\d+/)[0]);
  // Use each existing index key explicitly in this isolated browser.
  await page.evaluate(() => {
    for (const item of state.data.items) item.visualKey = item.id;
  });
  const responsePromise = page.waitForResponse(response => response.url() === origin + '/api/similar');
  await control('open', ids[0]).click();
  const response = await responsePromise;
  assert.equal(response.ok(), true);
  await page.locator('.ins-closet figcaption').first().waitFor();
  assert.match(await page.locator('.ins-detail').innerText(), /材质（图像估计）/);
  const match = await response.json();
  assert.equal(requests[0].id, ids[0]);
  assert.ok(requests[0].items.length > 0);
  assert.ok(requests[0].items.every(item => item.visualKey === item.id));
  assert.ok(requests[0].candidates.some(candidate => candidate.ids.length === match.outfit.length
    && candidate.ids.every(id => match.outfit.includes(id))));
  const names = await page.locator('.ins-closet figcaption').allTextContents();
  assert.deepEqual([...names].sort(), match.outfit.map(id => requests[0].items.find(item => item.id === id).name).sort());
  assert.ok(await page.locator('.ins-near button').count());
  await page.locator('[data-ins=back]').click();

  const baseline = await today();
  let change;
  const visibleIds = await open.evaluateAll(nodes => nodes.map(node => node.dataset.entry));
  for (const id of visibleIds) {
    await press('like', id, true);
    const liked = await today();
    if (JSON.stringify(liked) !== JSON.stringify(baseline)) {
      change = {id, liked};
      break;
    }
    await press('like', id, false);
  }
  assert.ok(change, 'An individual positive vote must change the rendered Today outfits for this demo fixture');
  const {id, liked} = change;
  await press('star', id, true);
  await control('tab', 'saved').click();
  assert.equal(await open.count(), 1);
  await press('skip', id, true);
  assert.equal(await control('like', id).getAttribute('aria-pressed'), 'false');
  await control('tab', 'history').click();
  assert.equal(await open.count(), 1);
  const disliked = await today();
  assert.notDeepEqual(disliked, liked);
  await page.reload();
  await waitReady();
  await control('tab', 'saved').click();
  assert.equal(await control('star', id).getAttribute('aria-pressed'), 'true');
  assert.equal(await control('skip', id).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await today(), disliked);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({catalogCount, featuredCase: ids[0], method: match.method, pieces: names, candidates: requests[0].candidates.length, feedbackCase: id, baseline, liked, disliked}));

  for (const width of [320, 390]) {
    const mobile = await browser.newContext({viewport: {width, height: 844}, isMobile: true, hasTouch: true, serviceWorkers: 'block'});
    await blockOtherTraffic(mobile);
    const screen = await mobile.newPage();
    await screen.goto(url);
    await screen.locator('.ins-card').first().waitFor();
    const layout = () => screen.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
      columns: getComputedStyle(document.querySelector('.ins-grid, .ins-focus')).gridTemplateColumns.split(' ').length,
    }));
    assert.deepEqual(await layout(), {viewport: width, content: width, columns: 2});
    await screen.locator('.ins-card [data-ins=open]').first().click();
    await screen.locator('.ins-closet figcaption').first().waitFor();
    assert.deepEqual(await layout(), {viewport: width, content: width, columns: 1});
    await mobile.close();
  }
  console.log('PASS gallery, local wardrobe matching, feedback ranking, IndexedDB persistence and 320/390px layout');
} finally {
  await browser.close();
}
