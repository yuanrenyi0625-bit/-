// 浏览器自动化：构造旧版本（seedVersion=12）浏览器数据，验证启动时的种子迁移。
//
// 运行命令（在项目根目录）：node tests/migration.mjs
// 前提：本地服务已在 http://127.0.0.1:8000 运行（node server/server.mjs），本测试不重启该进程。
// 说明：版本号读取页面里的 CURATED_SEED_VERSION，数量只做相对比较，不写死具体数字或单品名；
//       不调用付费模型接口，不做真实试衣/识别请求。
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const require = createRequire(import.meta.url);
const dep = process.env.PLAYWRIGHT_CORE || join(tmpdir(), 'yixu-qa', 'node_modules', 'playwright-core');
const {chromium} = require(existsSync(dep) ? dep : 'playwright-core');
const origin = 'http://127.0.0.1:8000';
const OLD_SEED_VERSION = 12;

const browser = await chromium.launch({channel: 'chrome', headless: true});
const errors = [];
try {
  const context = await browser.newContext({viewport: {width: 1366, height: 900}});
  await context.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (req.method() === 'GET') return route.continue();
    // 迁移流程只需要本地静态资源；其余 POST 一律拦截。
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', err => errors.push(err.message));

  await page.goto(origin + '/yixu-offline.html#closet');
  await page.waitForSelector('.item-card', {timeout: 10000});

  // 基于当前默认种子挑选：被改名的种子、被删除的种子（选不在 v12 补齐池内的，避免迁移把它当新件补回）、
  // 一个应被迁移补回的池内种子。原始名字/配色留作回滚比对。
  const plan = await page.evaluate(() => {
    const winterIds = new Set(winterItems.map(i => i.id));
    const outside = seedItems.filter(i => !winterIds.has(i.id));
    const deletedSeed = outside[0]?.id;
    const addedSeed = winterItems[0]?.id;
    const renamedSeed = outside.find(i => i.id !== deletedSeed) || outside[0];
    const originals = Object.fromEntries(seedItems.map(i => [i.id, {name: i.name, color: i.color}]));
    return {deletedSeed, addedSeed, renamedSeedId: renamedSeed.id, originals};
  });
  assert(plan.deletedSeed && plan.addedSeed && plan.renamedSeedId, '种子样本选取失败: ' + JSON.stringify(plan));

  // 构造旧版本数据：部分旧单品 + (a) 用户上传单品（id 以 user- 开头、photo 为 data URL），
  // (b) 被改过名字/配色的种子单品，(c) 被删除的种子单品。
  const built = await page.evaluate(({p, oldVersion}) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#334155"/></svg>';
    const photo = 'data:image/svg+xml;base64,' + btoa(svg);
    const kept = seedItems
      .filter(i => i.id !== p.deletedSeed && i.id !== p.addedSeed)
      .map(i => structuredClone(i));
    const renamed = kept.find(i => i.id === p.renamedSeedId);
    if (renamed) {
      renamed.name = '迁移测试改名单品';
      renamed.color = '测试配色灰';
      renamed.hex = '#223344';
    }
    const userItem = {
      id: 'user-migration-upload', name: '用户上传单品', category: '外套', color: '用户配色', hex: '#112233',
      warmth: 3, styles: ['campus'], tags: ['campus'], silhouette: '宽松', length: '常规', material: '其他',
      pattern: '纯色', formality: 2, boldness: 2, details: '迁移测试上传', photo
    };
    // 已退役单品：老用户衣橱里可能还留着粗横条纹 rugby 衫，升级后必须被移除且不被补回。
    const retiredItem = {...structuredClone(kept[0]), id: 'rugby', name: '藏青白条纹橄榄球衫', tags: ['campus'], styles: ['campus']};
    const payload = {...state.data, seedVersion: oldVersion, items: [...kept, userItem, retiredItem], fit: [], fitMidId: null};
    return {payload, mutatedCount: kept.length + 1, userItem};
  }, {p: plan, oldVersion: OLD_SEED_VERSION});

  // 写入 IndexedDB，再 reload 触发 init() 里的迁移逻辑。
  await page.evaluate(async (payload) => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('yixu-offline-studio', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('demo');
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('demo', 'readwrite');
        tx.objectStore('demo').put(payload, 'state');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }, built.payload);

  await page.reload();
  await page.waitForSelector('.item-card', {timeout: 10000});

  const after = await page.evaluate((p) => {
    const byId = new Map(state.data.items.map(i => [i.id, i]));
    const user = byId.get('user-migration-upload');
    const renamed = byId.get(p.renamedSeedId);
    return {
      seedVersion: state.data.seedVersion,
      curatedVersion: CURATED_SEED_VERSION,
      count: state.data.items.length,
      addedBack: byId.has(p.addedSeed),
      deletedGone: !byId.has(p.deletedSeed),
      userPresent: !!user,
      userPhotoData: user ? String(user.photo).startsWith('data:') : false,
      userName: user?.name ?? null,
      userColor: user?.color ?? null,
      userDetails: user?.details ?? null,
      renamedPresent: !!renamed,
      renamedName: renamed?.name ?? null,
      renamedColor: renamed?.color ?? null,
      renamedOriginal: p.originals[p.renamedSeedId],
      retiredPresent: byId.has('rugby'),
      retiredInSeed: seedItems.some(i => i.id === 'rugby')
    };
  }, plan);

  // 版本号：迁移后等于页面当前 CURATED_SEED_VERSION（相对读取，不写死数字）。
  assert.equal(after.seedVersion, after.curatedVersion,
    'seedVersion 未升级到当前版本，实际 ' + after.seedVersion + '，期望 ' + after.curatedVersion);
  // 种子补齐：当前数量大于旧版数量。
  assert(after.count > built.mutatedCount,
    '补齐后数量未增加，旧版 ' + built.mutatedCount + '，当前 ' + after.count);
  // 池内缺失的种子被补回；选在补齐池外的被删除种子仍不出现（用户删除未被当成新增）。
  assert(after.addedBack, '应被迁移补回的种子仍缺失: ' + plan.addedSeed);
  assert(after.deletedGone, '用户删除的种子又出现了: ' + plan.deletedSeed);
  // 已退役单品：不在种子里，老数据里的副本升级后消失。
  assert(!after.retiredInSeed, '种子里仍然存在已退役的 rugby 衬衫');
  assert(!after.retiredPresent, '已退役的 rugby 衬衫在升级后仍在衣橱里');

  // 用户上传单品仍在，且字段未被覆盖。
  assert(after.userPresent, '用户上传单品丢失: user-migration-upload');
  assert(after.userPhotoData, '用户上传单品的 photo 不再是 data URL: ' + after.userPhotoData);
  assert.equal(after.userName, '用户上传单品', '用户上传单品名称被覆盖: ' + after.userName);
  assert.equal(after.userColor, '用户配色', '用户上传单品配色被覆盖: ' + after.userColor);
  assert.equal(after.userDetails, '迁移测试上传', '用户上传单品细节被覆盖: ' + after.userDetails);

  // 被改名的种子单品保持用户修改，没有回滚成默认值。
  assert(after.renamedPresent, '被改名的种子单品丢失: ' + plan.renamedSeedId);
  assert.equal(after.renamedName, '迁移测试改名单品',
    '种子单品名称被回滚成默认值，实际「' + after.renamedName + '」，原始「' + after.renamedOriginal.name + '」');
  assert.equal(after.renamedColor, '测试配色灰',
    '种子单品配色被回滚成默认值，实际「' + after.renamedColor + '」，原始「' + after.renamedOriginal.color + '」');

  assert.deepEqual(errors, [], '页面运行报错: ' + errors.join(' | '));
  console.log('PASS migration: 种子补齐、用户上传保留、改名保留、删除保留，seedVersion=' + after.seedVersion +
    '（旧版 ' + built.mutatedCount + ' 件 → 当前 ' + after.count + ' 件）');
} finally {
  await browser.close();
}
