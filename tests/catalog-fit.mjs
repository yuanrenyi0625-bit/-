// node tests/catalog-fit.mjs — 参考图 → 衣橱搭配的配色回归，不联网、不调用模型。
// 检查“按部位匹配颜色”：12°C 日常上课看 w0401，应当落在蓝灰黑，而不是雾粉衬衫配莓红大衣。
import {readFileSync} from 'node:fs';
import {runInNewContext,Script} from 'node:vm';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('../public/yixu-offline.html',import.meta.url),'utf8');
for(const [,source] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Script(source);
function section(from,to){
  const i=html.indexOf(from), j=html.indexOf(to,i);
  assert(i>=0 && j>i,from);
  return html.slice(i,j);
}
const page=runInNewContext(
  section('const categories =','const seedProfile =')+
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
  section('function styleKeywords(','const icons =')+
  '({seedItems,styles,buildCandidates,wardrobeGap,sampleLooks})',{assets:{}});
const seedVersion=Number((html.match(/const CURATED_SEED_VERSION = (\d+);/)||[])[1]);

const insp={exports:{}};
runInNewContext(readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8'),{module:insp,exports:{}});
const api=insp.exports;
const catalog=JSON.parse(readFileSync(new URL('../public/assets/inspiration/catalog.json',import.meta.url),'utf8'));
const traits=JSON.parse(readFileSync(new URL('../data/traits.json',import.meta.url),'utf8'));
const entry=id=>{
  const found=catalog.find(x=>x.id===id);
  assert(found,id);
  return {...found,traits:traits[id]};
};
const byId=new Map(page.seedItems.map(item=>[item.id,item]));
const name=id=>byId.get(id)?.name||id;

function looks(id,feels,scene='日常上课'){
  const ref=entry(id);
  const adjust=api.catalogAdjust(ref);
  const weather={temp:feels,feels,min:feels-4,rain:10};
  const all=page.buildCandidates(page.seedItems,ref.style,scene,weather,'female',22,adjust);
  return {ref,slots:adjust.slots,accentFree:adjust.accentFree,all,top:all.slice(0,3)};
}
function describe(look){
  return look.ids.map(id=>name(id)).join(' ＋ ');
}

// 1. 部位→颜色必须分开读，不能被整张图的色盘糊在一起。
const cold=looks('w0401',12);
// 跨 realm 的对象原型不同，按字段比较。
const slot=Object.fromEntries(Object.entries(cold.slots));
assert.equal(slot.base,'蓝','w0401 上装应是浅蓝衬衫');
assert.equal(slot.mid,'灰','w0401 中层应是灰条纹开衫');
assert.equal(slot.bottom,'黑','w0401 下装应是黑色阔腿裤');
assert.equal(cold.accentFree,true,'蓝灰黑参考图属于无彩色高亮色盘');
assert(cold.top.length>=1);

// 2. 12°C 日常上课的第一套：上装蓝、中层灰、下装深色厚、外层不跳出参考色盘。
const first=cold.top[0];
const pieces=first.ids.map(id=>byId.get(id));
const [top,bottom,shoes]=pieces;
const mid=pieces.find(item=>item.id===first.midId);
const outer=pieces.find(item=>item.category==='外套');
console.log('12°C w0401 →',describe(first));
assert.equal(top.category,'上装',describe(first));
assert.equal(api.family(top.color),'蓝','首选上装应是浅蓝衬衫，实测 '+top.name);
assert(mid,'12°C 应叠一层中层，实测 '+describe(first));
assert(/开衫|马甲|背心/.test(mid.name),'中层应是针织开衫或马甲，实测 '+mid.name);
assert.equal(api.family(mid.color),'灰','中层颜色应贴近参考的灰，实测 '+mid.name);
assert.equal(bottom.category,'下装');
assert.equal(api.family(bottom.color),'黑','下装应落在参考的黑色，实测 '+bottom.name);
assert(bottom.warmth>=2,'12°C 下装不能是薄料，实测 '+bottom.name+' warmth='+bottom.warmth);
assert(!/轻薄|雪纺/.test(bottom.name+' '+bottom.details),'12°C 不用轻薄裤，实测 '+bottom.name);
assert(outer,'12°C 需要外套');
assert(!['红','粉'].includes(api.family(outer.color)),'外套不应跳出蓝灰黑，实测 '+outer.name);
assert.notEqual(api.family(top.color),'粉','不应退回雾粉衬衫');

// 3. 三套主推都要守住色盘，不能只有第一套对。
for(const look of cold.top){
  const [t,b]=look.ids.map(id=>byId.get(id));
  assert(!['红','粉','黄'].includes(api.family(t.color)),'主推上装跑出参考色盘：'+describe(look));
  assert(!['红','粉','黄'].includes(api.family(b.color)),'主推下装跑出参考色盘：'+describe(look));
}

// 4. 温度升高后不该硬塞外套和中层，但要保持上装蓝 / 下装黑的部位匹配。
const warm=looks('w0401',22);
console.log('22°C w0401 →',describe(warm.top[0]));
assert(warm.top.length>=1);
assert(warm.top.slice(0,3).every(look=>!look.midId),'22°C 不应再叠中层');
assert(warm.top.slice(0,3).every(look=>!look.ids.some(id=>byId.get(id).category==='外套')),'22°C 不应再穿外套');

// 5. 有亮色的参考图仍然允许亮色，别把 accentFree 规则套到所有图上。
const street=looks('w0604',5);
assert.equal(street.slots.outer,'红','w0604 的酒红棒球夹克应读成外层红，实测 '+JSON.stringify(street.slots));
assert.equal(street.accentFree,false,'含酒红的参考图不该被当成无彩色色盘');
assert(street.top.length>=1);
console.log('5°C w0604 →',describe(street.top[0]));

// 6. 衣橱里要真的备着这三件，否则规则再对也搭不出来。
for(const id of ['shirtSkyFit','cardiganGreyLoose','trouserInkThick']) assert(byId.has(id),'衣橱缺 '+id);
assert(seedVersion>=14,'新增单品应随着 seedVersion 一起升级，实测 '+seedVersion);

// 7. 街头风格的暖温段：30°C 不许再出现真丝、雪纺，也不许拿真丝衬衫配街头参考。
const hot=looks('w0604',30);
console.log('30°C w0604 →',describe(hot.top[0]));
const hotTop=hot.top[0].ids.map(id=>byId.get(id)).find(i=>i.category==='上装'&&i.id!==hot.top[0].midId);
assert(hotTop,'30°C 应有上装，实测 '+describe(hot.top[0]));
assert(!/真丝|雪纺|镂空|薄款/.test(hotTop.name+' '+(hotTop.details||'')),'30°C 街头首选上装仍是薄透材质，实测 '+hotTop.name);
for(const look of hot.top){
  const t=look.ids.map(id=>byId.get(id)).find(i=>i.category==='上装'&&i.id!==look.midId);
  assert(t && !/真丝|雪纺/.test(t.name),'街头主推出现真丝/雪纺上装：'+describe(look));
}

// 8. 正式汇报要比通勤上班更严：同样衣橱、同样参考图，两场景首选必须不同。
function sceneFirst(id,scene,feels=12){
  const ref=entry(id);
  const weather={temp:feels,feels,min:feels-4,rain:10};
  const all=page.buildCandidates(page.seedItems,ref.style,scene,weather,'female',22,api.catalogAdjust(ref));
  return all[0];
}
for(const id of ['w0702','w0801']){
  const comm=sceneFirst(id,'通勤上班'), formal=sceneFirst(id,'正式汇报');
  assert(comm&&formal,id+' 两场景都应有首选');
  const a=new Set(comm.ids), b=new Set(formal.ids);
  const identical=a.size===b.size && [...a].every(x=>b.has(x));
  console.log(id+' 通勤 → '+comm.ids.map(name).join(' ＋ '));
  console.log(id+' 汇报 → '+formal.ids.map(name).join(' ＋ '));
  assert(!identical,id+' 的正式汇报与通勤上班首选仍完全相同，场景区分没生效');
  const formalPieces=formal.ids.map(x=>byId.get(x)).filter(Boolean);
  const bag=formalPieces.find(i=>i.category==='配饰');
  assert(bag && /包|公文|手提|托特/.test(bag.name),id+' 的正式汇报配饰应是通勤包，实测 '+(bag?bag.name:'无'));
  const mid=formalPieces.find(i=>i.id===formal.midId);
  assert(!mid || !/格纹|条纹|印花|波点|涂鸦|拼接/.test((mid.pattern||'')+(mid.name||'')),id+' 的正式汇报不该叠花针织，实测 '+(mid&&mid.name));
  const topShirt=formalPieces.find(i=>i.category==='上装'&&i.id!==formal.midId);
  assert(Number(topShirt.formality??3)>=3,id+' 的正式汇报上装正式度应 ≥3，实测 '+topShirt.name+' formality='+topShirt.formality);
  const formalShoe=formalPieces.find(i=>i.category==='鞋履');
  const formalOuter=formalPieces.find(i=>i.category==='外套');
  if(formalShoe) assert(Number(formalShoe.formality??3)>=4,id+' 的正式汇报鞋履正式度应 ≥4，实测 '+formalShoe.name);
  if(formalOuter) assert(Number(formalOuter.formality??3)>=4,id+' 的正式汇报外套正式度应 ≥4，实测 '+formalOuter.name);
}

// 9. 第三轮扩的外套与前卫/街头单品要真的进衣橱。
for(const id of ['coat-wool-forest','coat-puffer-sunrise','coat-wool-lilac','coat-block-cobalt','coat-wool-charcoal','coat-shell-redblock','teeNeonLime','shirtPlaidShort','knitColorblock','trouserVinylWine']) assert(byId.has(id),'衣橱缺 '+id);
assert(seedVersion>=15,'第三轮新增单品应把 seedVersion 提到 15，实测 '+seedVersion);
const coatFamilies=new Set(page.seedItems.filter(i=>i.category==='外套').map(i=>api.family(i.color)));
console.log('外套色系覆盖 →',[...coatFamilies].join('/'));
for(const f of ['黑','棕','绿','红','黄','白']) assert(coatFamilies.has(f),'外套色系缺少 '+f);
console.log('PASS 参考图部位配色、12/22°C 主推、亮色参考图、街头暖温、正式汇报门槛与第三轮扩容');
