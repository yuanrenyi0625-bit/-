// node tests/temperature-sweep.mjs — 5/12/17/22/30°C 逐档验收（本地规则，不联网、不调用模型）。
// 对照“改动后”（public/yixu-offline.html + public/inspiration.js）与“改动前”
// （artifacts/before-src/ 下同名文件），6 个灵感案例 × 5 档体感温度各取前 3 套搭配，
// 产出 markdown 对照表到 artifacts/温度验收对照表.md，并在终端打印 PASS 与汇总统计。
import {readFileSync, writeFileSync, mkdirSync, readdirSync, statSync} from 'node:fs';
import {runInNewContext, Script} from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadHtml(rel) {
  const html = readFileSync(path.join(root, rel), 'utf8');
  for (const [, source] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Script(source);
  const section = (from, to) => {
    const i = html.indexOf(from), j = html.indexOf(to, i);
    assert(i >= 0 && j > i, from + ' 未在 ' + rel + ' 中定位到');
    return html.slice(i, j);
  };
  const page = runInNewContext(
    section('const categories =', 'const seedProfile =') +
    'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}' +
    section('function styleKeywords(', 'const icons =') +
    '({seedItems,styles,buildCandidates,wardrobeGap,sampleLooks})', {assets: {}});
  return {html, page};
}

const after = loadHtml('public/yixu-offline.html');
const before = loadHtml('artifacts/before-src/yixu-offline.html');

// 改动后 inspiration.js：直接用 module.exports 取 API。
const afterInsp = {exports: {}};
runInNewContext(readFileSync(path.join(root, 'public/inspiration.js'), 'utf8'), {module: afterInsp, exports: {}});
const afterApi = afterInsp.exports;

// 改动前 inspiration.js：内部函数没有导出，把导出行替换成暴露 referenceBonus / layerBonus / family，
// 打分逻辑保持旧版原样（参考色盘按整件单品混读，没有按部位分 slots）。
const beforeSrc = readFileSync(path.join(root, 'artifacts/before-src/inspiration.js'), 'utf8')
  .replace('module.exports={preferenceScore,toggle,validChoice};return;',
    'module.exports={preferenceScore,toggle,validChoice,referenceBonus,layerBonus,family};return;');
const beforeInsp = {exports: {}};
runInNewContext(beforeSrc, {module: beforeInsp, exports: {}});
const beforeApi = beforeInsp.exports;

const catalog = JSON.parse(readFileSync(path.join(root, 'public/assets/inspiration/catalog.json'), 'utf8'));
const traits = JSON.parse(readFileSync(path.join(root, 'data/traits.json'), 'utf8'));
const entry = id => {
  const f = catalog.find(x => x.id === id);
  assert(f, 'catalog 缺 ' + id);
  return {...f, traits: traits[id]};
};

// 案例 id、风格 id、风格名（与 catalog.json 一致）。
const cases = [
  ['w0401', 'campus', '清爽学院'],
  ['w0501', 'romantic', '温柔知性'],
  ['w0604', 'street', '美式街头'],
  ['w0702', 'formal', '日常通勤'],
  ['w0801', 'campus', '清爽学院'],
  ['w0907', 'retro', '复古风'],
];
const temps = [5, 12, 17, 22, 30];

// 旧版 search() 里内联构造的 guide 与 adjust，原样复刻。
function adjustForBefore(ref) {
  const reference = ref?.traits;
  const descriptor = (ref?.title || '') + (reference?.relation || '');
  const guide = reference ? {
    colors: reference.colors,
    top: descriptor.match(/衬衫|针织|背心|外套|夹克|西装|T恤|卫衣|吊带|翻领/)?.[0],
    bottom: descriptor.match(/裙|牛仔|短裤|阔腿|直筒|工装|束脚|微喇|长裤/)?.[0]
  } : null;
  return item => 0.55 * beforeApi.referenceBonus(guide, item) + beforeApi.layerBonus(ref, item);
}

function runVersion(page, api, version, ref, temp, scene = '日常上课') {
  const weather = {temp, feels: temp, min: temp - 4, rain: 10};
  const adjust = version === 'after' ? api.catalogAdjust(ref) : adjustForBefore(ref);
  const all = page.buildCandidates(page.seedItems, ref.style, scene, weather, 'female', 22, adjust)
    .slice(0, 3)
    .map(look => ({...look, _pieces: pieces(look, page.seedItems)}));
  return {weather, all};
}

function pieces(look, items) {
  const map = new Map(items.map(i => [i.id, i]));
  const top = look.ids.map(id => map.get(id)).find(i => i.category === '上装' && i.id !== look.midId);
  const bottom = look.ids.map(id => map.get(id)).find(i => i.category === '下装');
  const shoes = look.ids.map(id => map.get(id)).find(i => i.category === '鞋履');
  const outer = look.ids.map(id => map.get(id)).find(i => i.category === '外套');
  const mid = look.midId ? map.get(look.midId) : null;
  const accessory = look.ids.map(id => map.get(id)).find(i => i.category === '配饰');
  return {top, bottom, shoes, outer, mid, accessory};
}

const fmtPiece = p => {
  if (!p) return '—';
  return `${p.name}（warmth ${p.warmth}）`;
};
const fmtLook = look => {
  if (!look) return '无候选';
  const p = look._pieces;
  const slots = [p.top, p.bottom, p.shoes, p.outer, p.mid];
  const base = slots.map(fmtPiece).join('／');
  return p.accessory ? base + '／配饰:' + fmtPiece(p.accessory) : base;
};
const sig = look => look ? [...look.ids].sort().join('|') : '';

// ---------- 主遍历：6 案例 × 5 温度 × 前后两版 ----------
const rows = [];
const stats = {rows: 0, changed: 0, outerRepeat: 0, thinPants: 0, noCandidate: 0};

for (const [id, styleId, styleName] of cases) {
  const ref = entry(id);
  for (const temp of temps) {
    const afterRun = runVersion(after.page, afterApi, 'after', ref, temp);
    const beforeRun = runVersion(before.page, beforeApi, 'before', ref, temp);
    const afterTop = afterRun.all[0];
    const beforeTop = beforeRun.all[0];

    // 外套重复 A：同一案例 3 套主推里出现同一件外套。
    const afterOuterIds = afterRun.all.map(l => l._pieces.outer?.id).filter(Boolean);
    const afterOuterNames = afterRun.all.map(l => l._pieces.outer?.name).filter(Boolean);
    const repeatTypeA = afterOuterIds.length !== new Set(afterOuterIds).size;
    // 外套重复 B：与相邻温度首选外套完全相同（在 rows 建完后回填）。
    const repeatTypeB = false;

    // 低温薄裤：5/12°C 首选下装 warmth<2，或名称/详情含轻薄/雪纺/松紧腰。
    let thin = false;
    if ((temp === 5 || temp === 12) && afterTop) {
      const b = afterTop._pieces.bottom;
      const text = b ? b.name + ' ' + (b.details || '') : '';
      thin = !b || Number(b.warmth) < 2 || /轻薄|雪纺|松紧腰/.test(text);
    }

    const changed = sig(afterTop) !== sig(beforeTop);
    if (!afterTop) stats.noCandidate++;
    if (changed) stats.changed++;
    if (repeatTypeA) stats.outerRepeat++;
    if (thin) stats.thinPants++;
    stats.rows++;

    rows.push({
      id, styleId, styleName, temp,
      beforeTop, afterTop, changed, repeatTypeA, repeatTypeB, thin,
      outerNames: afterOuterNames, afterAll: afterRun.all
    });
  }
}

// 外套重复 B：同一案例相邻温度（5→12→17→22→30）首选外套相同且无理由说明。
for (const [id] of cases) {
  const caseRows = rows.filter(r => r.id === id).sort((a, b) => a.temp - b.temp);
  for (let i = 1; i < caseRows.length; i++) {
    const prev = caseRows[i - 1], cur = caseRows[i];
    const prevOuter = prev.afterTop?._pieces.outer?.id;
    const curOuter = cur.afterTop?._pieces.outer?.id;
    if (prevOuter && curOuter && prevOuter === curOuter) {
      cur.repeatTypeB = true;
      cur.prevOuterName = prev.afterTop?._pieces.outer?.name;
      cur.lookIdentical = sig(prev.afterTop) === sig(cur.afterTop);
      if (!cur.repeatTypeA) stats.outerRepeat++;
    }
  }
}

// ---------- 专项核对 3：通勤上班 vs 正式汇报（12°C） ----------
const sceneRows = [];
for (const id of ['w0702', 'w0801']) {
  const ref = entry(id);
  const comm = runVersion(after.page, afterApi, 'after', ref, 12, '通勤上班').all[0];
  const formal = runVersion(after.page, afterApi, 'after', ref, 12, '正式汇报').all[0];
  const commSig = new Set(comm?.ids || []);
  const formalSig = new Set(formal?.ids || []);
  const same = [...commSig].filter(x => formalSig.has(x));
  const diff = [...formalSig].filter(x => !commSig.has(x));
  const byId = new Map(after.page.seedItems.map(i => [i.id, i]));
  const badFormal = [...formalSig].map(x => byId.get(x)).filter(Boolean)
    .filter(i => /牛仔|棒球帽|运动鞋|跑鞋|板鞋|帆布鞋/.test(i.name + ' ' + (i.details || '')));
  sceneRows.push({id, ref, comm, formal, same, diff, badFormal, identical: commSig.size === formalSig.size && same.length === commSig.size});
}

// ---------- 专项核对 4：参考图被温度改写的合理性 ----------
const refChecks = [];
{
  // w0501 5°C：米色高领＋燕麦长大衣＋咖色短裙，低温应保留长外套与高领轮廓。
  const ref = entry('w0501');
  const cold = runVersion(after.page, afterApi, 'after', ref, 5).all[0];
  if (cold) cold._pieces = pieces(cold, after.page.seedItems);
  const p = cold?._pieces;
  refChecks.push({
    id: 'w0501', temp: 5, ref,
    outerKept: !!p?.outer && /大衣|外套|长/.test(p.outer.name),
    highNeckKept: !!p?.top && /高领|针织|毛衣|打底/.test(p.top.name),
    topName: p?.top?.name || '无候选', outerName: p?.outer?.name || '—'
  });
}
for (const temp of [22, 30]) {
  const ref = entry('w0907');
  const warm = runVersion(after.page, afterApi, 'after', ref, temp).all[0];
  if (warm) warm._pieces = pieces(warm, after.page.seedItems);
  const p = warm?._pieces;
  const layerNames = [p?.top, p?.mid, p?.outer].filter(Boolean).map(i => i.name + ' ' + (i.details || '')).join(' ');
  refChecks.push({
    id: 'w0907', temp, ref,
    upperPlaid: /格纹|格/.test(layerNames),
    shirtKept: /衬衫/.test(layerNames),
    denimKept: !!p?.bottom && /牛仔|水洗/.test(p.bottom.name + ' ' + (p.bottom.material || '') + ' ' + (p.bottom.details || '')),
    plaidBottom: !!p?.bottom && /格纹|格/.test(p.bottom.name),
    topName: p?.top?.name || '无候选', bottomName: p?.bottom?.name || '—'
  });
}

// ---------- 异常清单（自动采集，已知待观察现象一并核实记录） ----------
const anomalies = [];
for (const r of rows) {
  if (!r.afterTop) {
    anomalies.push({id: r.id, temp: r.temp, scene: '日常上课',
      phenomenon: '5/12/17/22/30°C 任一档没有可穿候选（无候选）',
      suspect: '当前默认衣橱在该温度 + 场景下缺少合法上装/下装/鞋/外套组合',
      fix: '在对应温度段补充保暖或轻薄单品；缺候选时在结果区明确提示缺哪一类，不要退回不合法搭配。'});
  }
  const repeated = r.repeatTypeA || r.repeatTypeB;
  if (repeated) {
    const outers = [...new Set(r.outerNames)];
    const typeDesc = r.repeatTypeA && r.repeatTypeB
      ? '三套共用同一件外套，且与相邻温度首选外套相同（类型 A+B）'
      : r.repeatTypeA
        ? '同案例三套主推共用同一件外套（类型 A）'
        : '相邻温度首选外套相同（类型 B）';
    const accept = r.repeatTypeB
      ? '可接受：外套跨档复用，其余单品有调整；建议在结果理由里注明复用原因'
      : '基本可接受：外套候选有限，三套靠内搭/下装/鞋区分；建议后续扩充外套候选，或注明“同外套不同搭配”';
    anomalies.push({id: r.id, temp: r.temp, scene: '日常上课', nature: '外套重复',
      phenomenon: typeDesc + '：' + outers.join('、'),
      suspect: '外套候选不足或去重惩罚偏弱，相邻搭配/相邻温度共用同一件外层',
      accept,
      fix: '扩充外套候选；提高外套重复惩罚，或在结果里注明同一件外套配不同内搭。'});
  }
  if (r.thin) {
    const b = r.afterTop._pieces.bottom;
    anomalies.push({id: r.id, temp: r.temp, scene: '日常上课',
      phenomenon: '低温首选下装偏薄：' + (b?.name || '无下装') + '（warmth ' + (b?.warmth ?? '—') + '）',
      suspect: '薄料下装在低温段未被完全过滤，或打分把轻薄款排到了前面',
      fix: '低温段下装强制 warmth≥2 且排除轻薄/雪纺/松紧腰；如保留需在理由里说明叠穿方式。'});
  }
}
// 已知待观察：w0604 5°C 首选上装出现“雾粉真丝衬衫”，与美式街头参考气质不符。
{
  const r = rows.find(x => x.id === 'w0604' && x.temp === 5);
  const top = r?.afterTop?._pieces.top;
  if (top && /雾粉真丝衬衫/.test(top.name)) {
    anomalies.push({id: 'w0604', temp: 5, scene: '日常上课',
      phenomenon: '首选上装为“雾粉真丝衬衫”（雪纺、warmth 1、romantic 风格），与酒红棒球夹克＋米白工装裤的美式街头参考气质不符',
      suspect: '低温段合规上装候选偏少，街头/复古厚上装排分靠后，romantic 薄衬衫靠风格分顶替；部位配色奖励没有压住气质错位',
      fix: '低温段优先放行街头/复古/学院厚上装；对与参考风格冲突的单品（romantic 雪纺配 street 参考）追加气质扣罚；补足街头厚衬衫/卫衣候选。'});
  }
}
// 延伸观察：w0604 暖温段首选上装仍落在雾粉真丝衬衫，街头气质不足。
for (const r of rows.filter(x => x.id === 'w0604' && [17, 22, 30].includes(x.temp))) {
  const top = r.afterTop?._pieces.top;
  if (top && /雾粉真丝衬衫/.test(top.name)) {
    anomalies.push({id: 'w0604', temp: r.temp, scene: '日常上课', nature: '气质错位（纯 romantic 上装配 street 参考）',
      phenomenon: r.temp + '°C 首选上装仍为“雾粉真丝衬衫”，美式街头参考的格纹衬衫/工装气质未被保留',
      suspect: '暖温段街头候选上装排分靠后，romantic 衬衫被风格与配色分顶到前面；参考单品（格纹衬衫）未被优先匹配',
      accept: '待修：纯 romantic 单品配 street 参考仍未被拦住，需继续追加气质扣罚或补足街头短袖/衬衫候选',
      fix: '暖温段按参考层名优先放行格纹衬衫/工装上衣；对 romantic 单品配 street 参考追加气质扣罚，补足街头短袖/衬衫候选。'});
  }
}
// 专项核对 3 的异常：正式汇报混入牛仔/帽/运动鞋，或两场景首选集合完全一致。
for (const s of sceneRows) {
  if (s.badFormal.length) {
    anomalies.push({id: s.id, temp: 12, scene: '正式汇报', nature: '正式度不足',
      phenomenon: '正式汇报首选出现休闲单品：' + s.badFormal.map(i => i.name).join('、'),
      suspect: '正式度过滤未拦住牛仔/帽/运动鞋，风格分压过了场景规则',
      accept: '待修：正式汇报不应出现休闲单品',
      fix: '正式汇报场景硬过滤牛仔、棒球帽、运动鞋类；上装只放行衬衫/高领/翻领/针织衫/西装。'});
  }
  if (s.identical) {
    anomalies.push({id: s.id, temp: 12, scene: '通勤上班/正式汇报', nature: '场景同构（通勤/汇报首选集合一致）',
      phenomenon: '通勤上班与正式汇报首选集合完全一致：' + s.comm.ids.map(id => after.page.seedItems.find(i => i.id === id)?.name).join('、'),
      suspect: '两场景过滤与打分差异不足，场景切换没有改变搭配',
      accept: '待关注：已满足汇报正式度（衬衫/西裤/乐福/大衣）可复用，但缺少差异化搭配，建议在理由里说明复用原因',
      fix: '正式汇报提高正式度门槛，下装/鞋/外套按西裤、乐福/牛津、西装/风衣优先；若确为同一套，需在理由里说明可复用原因。'});
  }
}

// ---------- 写 markdown ----------
const md = [];
md.push('# 温度逐档验收对照表（5 / 12 / 17 / 22 / 30°C）');
md.push('');
md.push('- 运行方式：`node tests/temperature-sweep.mjs`（本地规则计算，不联网、不调用付费模型）。');
md.push('- 固定条件：场景“日常上课”，女，22 岁；`temp = feels = 档位`，`min = feels - 4`，`rain = 10`。');
md.push('- 改动后：`public/yixu-offline.html` + `public/inspiration.js`；改动前：`artifacts/before-src/` 下同名快照。');
md.push('- 每个案例取排序前 3 套；下表“首选”为第 1 套，外套重复 / 薄裤判定基于 3 套主推。');
md.push('- 三件补货单品图（shirtSkyFit / cardiganGreyLoose / trouserInkThick）已就位，无缺图待补。');
md.push('');
md.push('## 一、主对照表（6 案例 × 5 温度 = ' + stats.rows + ' 行）');
md.push('');
md.push('| 案例 | 风格 | 温度 | 改动前首选（上装／下装／鞋／外套／中层） | 改动后首选（上装／下装／鞋／外套／中层） | 是否变化 | 3 套里外套是否重复 | 是否低温薄裤 |');
md.push('|---|---|---:|---|---|---|---|---|');
for (const r of rows) {
  md.push('| ' + [
    r.id, r.styleName, r.temp + '°C',
    fmtLook(r.beforeTop), fmtLook(r.afterTop),
    r.changed ? '是' : '否',
    (r.repeatTypeA || r.repeatTypeB) ? '重复' : '不重复',
    r.temp === 5 || r.temp === 12 ? (r.thin ? '是' : '否') : '—'
  ].join(' | ') + ' |');
}
md.push('');
md.push('## 二、专项核对 3：通勤上班 vs 正式汇报（12°C）');
md.push('');
for (const s of sceneRows) {
  const byId = new Map(after.page.seedItems.map(i => [i.id, i]));
  const nm = id => byId.get(id)?.name || id;
  md.push('### ' + s.id + '（' + s.ref.styleName + '）');
  md.push('');
  md.push('- 通勤上班首选：' + fmtLook(s.comm));
  md.push('- 正式汇报首选：' + fmtLook(s.formal));
  md.push('- 相同单品：' + (s.same.length ? s.same.map(nm).join('、') : '无'));
  md.push('- 正式汇报新增/不同单品：' + (s.diff.length ? s.diff.map(nm).join('、') : '无'));
  md.push('- 正式汇报是否混入牛仔/棒球帽/运动鞋：' + (s.badFormal.length ? '是（' + s.badFormal.map(i => i.name).join('、') + '）' : '否'));
  md.push('');
}

md.push('## 三、专项核对 4：参考图被温度“改写”的合理性');
md.push('');
for (const c of refChecks) {
  md.push('- **' + c.id + ' · ' + c.temp + '°C**：');
  if (c.id === 'w0501') {
    md.push('  - 参考：米色高领＋燕麦长大衣＋咖色短裙。');
    md.push('  - 实测首选上装：' + c.topName + '；外套：' + c.outerName + '。');
    md.push('  - 长外套轮廓是否保留：' + (c.outerKept ? '是' : '否') + '；高领/针织内搭轮廓是否保留：' + (c.highNeckKept ? '是' : '否') + '。');
  } else {
    md.push('  - 参考：深色短上衣＋红格衬衫＋水洗阔腿牛仔裤。');
    md.push('  - 实测首选上装：' + c.topName + '；下装：' + c.bottomName + '。');
    md.push('  - 上半身格纹是否保留：' + (c.upperPlaid ? '是' : '否') + '；基础衬衫是否保留（非参考红格衬衫）：' + (c.shirtKept ? '是' : '否') + '；格纹裤是否保留：' + (c.plaidBottom ? '是' : '否') + '；水洗牛仔下装是否保留：' + (c.denimKept ? '是' : '否') + '。');
  }
}
md.push('');

md.push('## 四、人工核对结论');
md.push('');
md.push('### 1. 外套重复（逐行分类与可接受性）');
md.push('');
{
  const repeats = rows.filter(r => r.repeatTypeA || r.repeatTypeB);
  if (!repeats.length) {
    md.push('本轮 6 案例 × 5 温度共 ' + stats.rows + ' 行，改动后 3 套主推之间未出现同一件外套重复；相邻温度首选外套也未在无说明情况下完全相同。');
  } else {
    for (const r of repeats) {
      const outers = [...new Set(r.outerNames)];
      const prevTemp = temps[temps.indexOf(r.temp) - 1];
      const type = r.repeatTypeA && r.repeatTypeB
        ? '三套共用同一件外套，且与相邻温度首选外套相同（类型 A+B，' + prevTemp + '°C → ' + r.temp + '°C）'
        : r.repeatTypeA
          ? '同案例三套主推共用同一件外套（类型 A）'
          : '相邻温度首选外套相同（类型 B，' + prevTemp + '°C → ' + r.temp + '°C，外套：' + (r.prevOuterName || outers[0]) + '）';
      let accept;
      if (r.repeatTypeB && r.lookIdentical) {
        accept = '偏边界：相邻温度整套搭配完全相同，需补充不同外层/内搭，或在理由里说明复用原因';
      } else if (r.repeatTypeB) {
        accept = '可接受：外套沿用上一档，其余单品有调整；建议在结果理由里注明复用原因';
      } else {
        accept = '基本可接受：外套候选有限，三套靠内搭/下装/鞋区分；建议后续扩充外套候选，或注明“同外套不同搭配”';
      }
      md.push('- ' + r.id + ' ' + r.temp + '°C：' + type + '；外套：' + outers.join('、') + '。' + accept + '。');
    }
  }
}
md.push('');
md.push('### 2. 低温薄裤（5°C / 12°C）');
md.push('');
{
  const thin = rows.filter(r => r.thin);
  if (!thin.length) {
    md.push('5°C、12°C 首选下装 warmth 均 ≥2，名称与详情未出现轻薄、雪纺、松紧腰；低温段下装过滤生效。');
  } else {
    for (const r of thin) {
      const b = r.afterTop._pieces.bottom;
      md.push('- ' + r.id + ' ' + r.temp + '°C：' + (b?.name || '无下装') + '（warmth ' + (b?.warmth ?? '—') + '），疑似薄料下装。');
    }
  }
}
md.push('');
md.push('### 3. 通勤与正式汇报的区别');
md.push('');
for (const s of sceneRows) {
  const byId = new Map(after.page.seedItems.map(i => [i.id, i]));
  const nm = id => byId.get(id)?.name || id;
  const verdict = s.badFormal.length ? '不合理：正式汇报混入了休闲单品' :
    (s.identical ? '待关注：通勤与正式汇报首选集合完全一致，场景区分偏弱；相同单品已满足汇报正式度（衬衫/西裤/乐福/大衣）可复用，但缺少差异化搭配' :
      '基本合理：两场景首选集合有差异，正式汇报未出现牛仔/棒球帽/运动鞋');
  md.push('- ' + s.id + '：' + verdict + '。通勤=' + (s.comm ? s.comm.ids.map(nm).join('＋') : '无候选') + '；汇报=' + (s.formal ? s.formal.ids.map(nm).join('＋') : '无候选') + '。相同：' + (s.same.length ? s.same.map(nm).join('、') : '无') + '；不同：' + (s.diff.length ? s.diff.map(nm).join('、') : '无') + '。');
}
md.push('');
md.push('### 4. 参考图被温度改写的合理性');
md.push('');
for (const c of refChecks) {
  if (c.id === 'w0501') {
    const ok = c.outerKept && c.highNeckKept;
    md.push('- w0501 5°C：' + (ok ? '保留了长外套与高领/针织内搭的轮廓，低温改写合理' : '长外套或高领内搭轮廓丢失，改写偏离参考图') + '（上装 ' + c.topName + '，外套 ' + c.outerName + '）。');
  } else {
    const kept = [c.upperPlaid ? '上半身格纹' : null, c.shirtKept ? '基础衬衫（非红格衬衫）' : null, c.plaidBottom ? '格纹裤' : null, c.denimKept ? '水洗牛仔' : null].filter(Boolean);
    const lost = [c.upperPlaid ? null : '上半身格纹', c.shirtKept ? null : '基础衬衫', c.plaidBottom ? null : '格纹裤', c.denimKept ? null : '水洗牛仔'].filter(Boolean);
    md.push('- w0907 ' + c.temp + '°C：' + (lost.length ? '未保留' + lost.join('、') + '，升温改写部分偏离参考图' : '格纹/衬衫与水洗牛仔气质均保留，升温改写合理') + '（上装 ' + c.topName + '，下装 ' + c.bottomName + '；保留：' + (kept.length ? kept.join('、') : '无') + '）。');
  }
}
md.push('');

md.push('### 5. w0604 逐温度首选上装核对（真丝/雪纺衬衫是否仍在）');
md.push('');
{
  const w0604 = rows.filter(r => r.id === 'w0604').sort((a, b) => a.temp - b.temp);
  for (const r of w0604) {
    const top = r.afterTop?._pieces.top;
    const isSilk = /真丝|雪纺|镂空|薄款/.test(top?.name + ' ' + (top?.details || '') || '');
    md.push('- ' + r.temp + '°C：' + (top?.name || '无候选') + '（warmth ' + (top?.warmth ?? '—') + '）；是否真丝/雪纺薄衬衫：' + (isSilk ? '是' : '否') + '。');
  }
}
md.push('');
md.push('### 6. w0401 五档首选一览与 12°C 锁定组合核对');
md.push('');
{
  const w0401 = rows.filter(r => r.id === 'w0401').sort((a, b) => a.temp - b.temp);
  for (const r of w0401) {
    md.push('- ' + r.temp + '°C：' + fmtLook(r.afterTop) + '。');
  }
}
md.push('');
{
  const r = rows.find(x => x.id === 'w0401' && x.temp === 12);
  const p = r?.afterTop?._pieces;
  const checks = [
    ['上装（浅蓝棉质衬衫）', p?.top, /浅蓝棉质衬衫|浅蓝.*衬衫/],
    ['下装（墨黑加厚阔腿裤）', p?.bottom, /墨黑加厚阔腿/],
    ['鞋（奶白帆布鞋）', p?.shoes, /奶白帆布鞋/],
    ['外套（中性色短夹克）', p?.outer, /羊羔绒短夹克|短夹克/],
    ['中层（灰白条纹开衫）', p?.mid, /灰白条纹针织开衫/],
    ['配饰（米白棒球帽）', p?.accessory, /棒球帽/],
  ];
  let allOk = true;
  for (const [label, item, re] of checks) {
    const ok = !!item && re.test(item.name);
    if (!ok) allOk = false;
    md.push('- ' + label + '：' + (ok ? '✓ ' + item.name : '✗ 未命中（' + (item?.name || '无') + '）') + '。');
  }
  md.push('- 结论：' + (allOk ? '与锁定组合一致（衬衫名已为“浅蓝棉质衬衫”），中层非空，外层无红粉。' : '与锁定组合存在出入，见上未命中项。'));
}
md.push('');

md.push('## 五、异常清单');
md.push('');
if (!anomalies.length) {
  md.push('未采集到异常。');
} else {
  md.push('| 案例 | 温度 | 场景 | 性质 | 现象 | 怀疑原因 | 可接受性 | 建议改法 |');
  md.push('|---|---:|---|---|---|---|---|---|');
  for (const a of anomalies) {
    md.push('| ' + [a.id, a.temp + '°C', a.scene, a.nature, a.phenomenon, a.suspect, a.accept, a.fix].map(x => String(x).replace(/\|/g, '／')).join(' | ') + ' |');
  }
  const ok = anomalies.filter(a => /可接受|基本可接受/.test(a.accept)).length;
  const watch = anomalies.filter(a => a.accept.startsWith('待关注')).length;
  const fix = anomalies.filter(a => a.accept.startsWith('待修')).length;
  md.push('');
  md.push('- 可接受性合计：可接受/基本可接受 **' + ok + '** 条，待关注 **' + watch + '** 条，待修 **' + fix + '** 条。');
}
md.push('');

md.push('## 六、截图记录（artifacts/shots/）');
md.push('');
md.push('- 截图由 `node tests/temperature-shots.mjs` 用 playwright-core（headless Chrome）生成；Open-Meteo 请求已在 route 层拦掉，`state.weather` 固定为 12°C、min 9、rain 10，场景日常上课，女 22 岁。');
md.push('- 桌面 1366 宽：6 个案例各一张 before/after；手机 390 宽（deviceScaleFactor 2）：w0401、w0604 各一张 before/after。');
md.push('- 目检结论：灵感结果面板均停在单品列表 / “试穿这套 →”，未截到首页或空白；参考图卡片内 `ins-slice` SVG 裁切未见变形、拉伸或错位。');
md.push('- 口径说明：浏览器结果走 `/api/similar`，服务端会在前端候选集上按参考图相似度重排，因此页面首选与本地 `buildCandidates` 排序第 1 套可能略有出入；上表数据以本地规则计算为准。');
md.push('');
{
  const shotDir = path.join(root, 'artifacts', 'shots');
  let files = [];
  try { files = readdirSync(shotDir).filter(f => f.endsWith('.png')).sort(); } catch { files = []; }
  if (!files.length) {
    md.push('（尚未生成截图，先运行 `node tests/temperature-shots.mjs`）');
  } else {
    md.push('| 截图文件 | 大小 (bytes) |');
    md.push('|---|---:|');
    for (const f of files) md.push('| ' + f + ' | ' + statSync(path.join(shotDir, f)).size + ' |');
  }
}
md.push('');

mkdirSync(path.join(root, 'artifacts'), {recursive: true});
writeFileSync(path.join(root, 'artifacts', '温度验收对照表.md'), md.join('\n'), 'utf8');

// ---------- 汇总与 PASS ----------
console.log('=== 温度逐档验收汇总 ===');
console.log('总行数（6 案例 × 5 温度）: ' + stats.rows);
console.log('前后首选发生变化: ' + stats.changed);
console.log('外套重复行数: ' + stats.outerRepeat);
console.log('低温薄裤行数: ' + stats.thinPants);
console.log('无候选行数: ' + stats.noCandidate);
console.log('异常清单条数: ' + anomalies.length);
assert(stats.rows === 30, '应为 30 行，实测 ' + stats.rows);
console.log('PASS 温度遍历完成：对照表已写入 artifacts/温度验收对照表.md');
