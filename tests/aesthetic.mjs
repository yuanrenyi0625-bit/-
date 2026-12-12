// node tests/aesthetic.mjs
// 审美回归：低饱和 / 配色克制 / 有质感 / 场景得体 / 前卫残留。
// 纯本地规则计算，不联网、不调用 /api/recommend、/api/vision、/api/tryon 等付费模型。
// 用法：
//   node tests/aesthetic.mjs              跑断言，打印实际值与违规定位
//   node tests/aesthetic.mjs --save <json> 同时把指标快照写入 json（用于前后对照）
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('../public/yixu-offline.html',import.meta.url),'utf8');
function section(from,to){const i=html.indexOf(from),j=html.indexOf(to,i);assert(i>=0&&j>i,from);return html.slice(i,j);}
const page=runInNewContext(
  section('const categories =','const seedProfile =')+
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
  section('function styleKeywords(','const icons =')+
  '({seedItems,styles,buildCandidates,sampleLooks})',{assets:{}});

const byId=new Map(page.seedItems.map(x=>[x.id,x]));

// ---------- 颜色 / 材质 / 图案 的本地判定 ----------
function hexRgb(hex){
  const m=/^#([0-9a-f]{6})/i.exec(hex||'');
  if(!m) return null;
  return [0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255);
}
function rgbLab(rgb){
  let [r,g,b]=rgb.map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
  const X=r*0.4124+g*0.3576+b*0.1805, Y=r*0.2126+g*0.7152+b*0.0722, Z=r*0.0193+g*0.1192+b*0.9505;
  const f=v=>v>0.008856?Math.cbrt(v):7.787*v+16/116;
  const x=f(X/0.95047),y=f(Y),z=f(Z/1.08883);
  return {L:116*y-16,a:500*(x-y),b:200*(y-z)};
}
const chromaOf=lab=>Math.hypot(lab.a,lab.b);

// 中性色：白 / 米 / 灰 / 黑 / 驼 / 藏青 / 棕 / 奶油。藏青按深色中性处理。
function neutralOf(item){
  const c=(item.color||'')+(item.name||'');
  if(/黑|炭|墨|藏青|藏蓝/.test(c)) return '黑';
  if(/白|米|奶油|奶白|燕麦|本白|象牙/.test(c)) return '白';
  if(/灰|银/.test(c)) return '灰';
  if(/棕|驼|卡其|咖|褐|沙/.test(c)) return '棕';
  const rgb=hexRgb(item.hex); if(!rgb) return '灰';
  return chromaOf(rgbLab(rgb))<16 ? '灰' : null;
}
function hueOf(item){
  const rgb=hexRgb(item.hex); if(!rgb) return '其他';
  const [r,g,b]=rgb,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  let h=0;
  if(d){ if(max===r)h=60*(((g-b)/d)%6); else if(max===g)h=60*((b-r)/d+2); else h=60*((r-g)/d+4); if(h<0)h+=360; }
  if(h<15||h>=345)return '红'; if(h<45)return '橙'; if(h<70)return '黄';
  if(h<165)return '绿'; if(h<200)return '青'; if(h<255)return '蓝'; if(h<295)return '紫'; return '粉';
}

const GOOD_MATERIALS=new Set(['针织','羊毛','棉','西装面料','真丝','梭织','牛仔']);
const PATTERNED=/条纹|格纹|波点|印花|拼接/;
const STRIPE_PLAID=/条纹|格纹/, PRINT_DOT_BLOCK=/印花|波点|拼接/;

// 前卫遗留 / 不日常statement：亮面皮裤、红蓝撞色针织、荧光绿T、大色块拼接外套这类。
// 现有种子里命中的要么被硬性排除，要么在日常场景重罚；断言保证它们进不了首选/前三套。
function statementOf(item){
  const text=(item.name||'')+(item.details||'')+(item.pattern||'');
  if(/荧光|亮面|皮裤|撞色|红蓝|金属感|电光|钴/.test(text)) return true;
  if(Number(item.boldness)>=3 && /拼接|波点/.test(item.pattern||'')) return true;
  return false;
}

function lookMetrics(look){
  const pieces=look.ids.map(id=>byId.get(id)).filter(Boolean);
  const garments=pieces.filter(x=>['上装','下装','外套','鞋履'].includes(x.category));
  const acc=pieces.filter(x=>x.category==='配饰');
  const chromas=garments.map(x=>hexRgb(x.hex)).filter(Boolean).map(rgbLab).map(chromaOf);
  const neutral=garments.filter(neutralOf);
  const hues=new Set(garments.filter(x=>!neutralOf(x)).map(hueOf));
  const mats=[...new Set(garments.map(x=>x.material))];
  const goodMats=mats.filter(m=>GOOD_MATERIALS.has(m));
  const weakMats=mats.filter(m=>m==='其他');
  const patterned=garments.filter(x=>PATTERNED.test(x.pattern||''));
  const clash=patterned.some(x=>STRIPE_PLAID.test(x.pattern||'')) && patterned.some(x=>PRINT_DOT_BLOCK.test(x.pattern||''));
  const forms=garments.map(x=>Number(x.formality??3));
  const avgForm=forms.length?forms.reduce((a,b)=>a+b,0)/forms.length:3;
  return {
    ids:look.ids,
    names:garments.map(x=>x.name),
    accNames:acc.map(x=>x.name),
    avgChroma:chromas.length?+ (chromas.reduce((a,b)=>a+b,0)/chromas.length).toFixed(2):0,
    maxChroma:chromas.length?+Math.max(...chromas).toFixed(2):0,
    neutralShare:garments.length?+(neutral.length/garments.length).toFixed(2):0,
    hasNeutral:neutral.length>0,
    hues:[...hues], hueCount:hues.size,
    matKinds:mats, goodMatKinds:goodMats.length, weakMatKinds:weakMats.length, totalKinds:mats.length,
    patternCount:patterned.length, clash,
    avgForm:+avgForm.toFixed(2),
    formality:Object.fromEntries(garments.map(x=>[x.id,x.formality])),
    statement:garments.filter(statementOf).map(x=>x.id),
  };
}

// ---------- 断言阈值（写进测试定义，输出里打印实际值） ----------
const DEF={
  grid:{styles:page.styles.map(s=>s.id), temps:[5,12,17,22,30], scenes:['日常上课','通勤上班','正式汇报','周末出游']},
  chroma:{avgMax:18, garmentMax:30, neutralMin:0.5},
  palette:{hueMax:3, needNeutral:true},
  material:{totalKindsMin:2, goodKindsMin:1, weakKindsMax:1, patternMax:1, noClash:true},
  scene:{
    classFormMax:3.6,        // 日常上课平均正式度
    commFormMin:3,           // 通勤上班平均正式度
    reportFloor:{上装:3,外套:4,鞋履:4,下装:3},
    weekendFormMax:3.3,      // 周末出游平均正式度
  },
  distinguish:{classWeekendMin:0.76, commuteReportMin:0.90, overallMin:0.82},
};

const SPORTS_BOTTOM=/运动短裤|跑步短裤|训练短裤|运动长裤|束脚|瑜伽裤|跑步裤/;
const SPORTS_TOP=/卫衣|连帽|运动短袖|训练|速干|排汗/;

// ---------- 跑网格 ----------
const scenarios=[];
for(const style of page.styles){
  for(const temp of DEF.grid.temps){
    for(const scene of DEF.grid.scenes){
      const weather={feels:temp,temp,min:temp-4,rain:10};
      const candidates=page.buildCandidates(page.seedItems,style.id,scene,weather,'female',22,null);
      const looks=page.sampleLooks(candidates,page.seedItems,weather,style.name,scene);
      scenarios.push({style:style.id,styleName:style.name,temp,scene,
        candidateCount:candidates.length, looks:looks.map(lookMetrics)});
    }
  }
}

// ---------- 汇总 ----------
const first=scenarios.map(s=>s.looks[0]).filter(Boolean);
const top3=scenarios.flatMap(s=>s.looks);
const avg=arr=>arr.length?+(arr.reduce((a,b)=>a+b,0)/arr.length).toFixed(2):0;
const summary={
  scenarios:scenarios.length,
  firstCount:first.length,
  top3Count:top3.length,
  avgChroma:avg(first.map(x=>x.avgChroma)),
  firstMaxChroma:Math.max(...first.map(x=>x.maxChroma)),
  avgNeutralShare:avg(first.map(x=>x.neutralShare)),
  avgHueCount:avg(first.map(x=>x.hueCount)),
  avgTotalKinds:avg(first.map(x=>x.totalKinds)),
  avgGoodMats:avg(first.map(x=>x.goodMatKinds)),
  avgWeakMats:avg(first.map(x=>x.weakMatKinds)),
  avgPatternCount:avg(first.map(x=>x.patternCount)),
  avgFormality:avg(first.map(x=>x.avgForm)),
};

const violations=[];
function record(dim,sc,look,msg){ violations.push({dim,style:sc.style,temp:sc.temp,scene:sc.scene,ids:look.ids,names:look.names,msg}); }

for(const sc of scenarios){
  if(sc.looks.length===0){ violations.push({dim:'候选',style:sc.style,temp:sc.temp,scene:sc.scene,msg:'无候选搭配'}); continue; }
  const f=sc.looks[0];
  // 1. 低饱和
  if(f.avgChroma>DEF.chroma.avgMax) record('低饱和',sc,f,`整身平均彩度 ${f.avgChroma} > ${DEF.chroma.avgMax}`);
  if(f.maxChroma>DEF.chroma.garmentMax) record('低饱和',sc,f,`单件最高彩度 ${f.maxChroma} > ${DEF.chroma.garmentMax}`);
  if(f.neutralShare<DEF.chroma.neutralMin) record('低饱和',sc,f,`中性色占比 ${f.neutralShare} < ${DEF.chroma.neutralMin}`);
  // 2. 配色克制
  if(f.hueCount>DEF.palette.hueMax) record('配色',sc,f,`主色数量 ${f.hueCount} > ${DEF.palette.hueMax}（${f.hues.join('/')}）`);
  if(DEF.palette.needNeutral && !f.hasNeutral) record('配色',sc,f,'整身没有中性色压场');
  // 3. 有质感
  if(f.totalKinds<DEF.material.totalKindsMin) record('质感',sc,f,`材质层次 ${f.totalKinds} < ${DEF.material.totalKindsMin}（${f.matKinds.join('/')}）`);
  if(f.goodMatKinds<DEF.material.goodKindsMin) record('质感',sc,f,`缺少针织/羊毛/棉/西装面料/真丝/梭织/牛仔等质感材质（${f.matKinds.join('/')}）`);
  if(f.weakMatKinds>DEF.material.weakKindsMax) record('质感',sc,f,`“其他”材质种类 ${f.weakMatKinds} > ${DEF.material.weakKindsMax}`);
  if(f.patternCount>DEF.material.patternMax) record('质感',sc,f,`图案件数 ${f.patternCount} > ${DEF.material.patternMax}`);
  if(DEF.material.noClash && f.clash) record('质感',sc,f,'条纹/格纹与印花/波点/拼接撞在一起');
  // 4. 场景得体
  const garments=f.ids.map(id=>byId.get(id)).filter(Boolean);
  const bottom=garments.find(x=>x.category==='下装');
  const top=garments.find(x=>x.category==='上装' && x.id!==sc.looks[0].ids.find(id=>byId.get(id)?.category==='配饰'));
  if(sc.scene==='日常上课'){
    if(f.avgForm>DEF.scene.classFormMax) record('场景',sc,f,`上课平均正式度 ${f.avgForm} > ${DEF.scene.classFormMax}`);
    if(bottom && SPORTS_BOTTOM.test(bottom.name+(bottom.details||''))) record('场景',sc,f,'上课穿运动裤/短裤');
    if(top && SPORTS_TOP.test(top.name+(top.details||''))) record('场景',sc,f,'上课穿卫衣/运动上衣');
  }
  if(sc.scene==='通勤上班'){
    if(f.avgForm<DEF.scene.commFormMin) record('场景',sc,f,`通勤平均正式度 ${f.avgForm} < ${DEF.scene.commFormMin}`);
    if(bottom && SPORTS_BOTTOM.test(bottom.name+(bottom.details||''))) record('场景',sc,f,'通勤穿运动裤/短裤');
  }
  if(sc.scene==='正式汇报'){
    for(const g of garments){
      const floor=DEF.scene.reportFloor[g.category];
      if(floor && Number(g.formality??3)<floor) record('场景',sc,f,`汇报${g.category}正式度 ${g.formality} < ${floor}：${g.name}`);
    }
    if(bottom && SPORTS_BOTTOM.test(bottom.name+(bottom.details||''))) record('场景',sc,f,'汇报穿运动裤/短裤');
    if(top && SPORTS_TOP.test(top.name+(top.details||''))) record('场景',sc,f,'汇报穿卫衣/运动上衣');
  }
  if(sc.scene==='周末出游'){
    if(f.avgForm>DEF.scene.weekendFormMax) record('场景',sc,f,`周末平均正式度 ${f.avgForm} > ${DEF.scene.weekendFormMax}`);
    for(const g of garments.filter(x=>['上装','外套'].includes(x.category))){
      if(Number(g.formality??3)>=5) record('场景',sc,f,`周末穿正装：${g.name}`);
    }
  }
  // 5. 前卫残留：首选和前三套都不许出现
  for(const look of sc.looks){
    if(look.statement.length) record('残留',sc,look,`前卫遗留单品 ${look.statement.join('/')}`);
  }
}

// 场景可区分：同温下 上课 vs 周末、通勤 vs 汇报，首选集合不能完全相同。
function pairDiffer(a,b){
  const A=new Set(a.ids),B=new Set(b.ids);
  return !(A.size===B.size && [...A].every(x=>B.has(x)));
}
const diffPairs=[];
for(const style of page.styles){
  for(const temp of DEF.grid.temps){
    const get=scene=>scenarios.find(s=>s.style===style.id&&s.temp===temp&&s.scene===scene)?.looks[0];
    const classLook=get('日常上课'), weekendLook=get('周末出游');
    const commLook=get('通勤上班'), reportLook=get('正式汇报');
    if(classLook&&weekendLook) diffPairs.push({style:style.id,temp,scene:'上课/周末',differ:pairDiffer(classLook,weekendLook)});
    if(commLook&&reportLook) diffPairs.push({style:style.id,temp,scene:'通勤/汇报',differ:pairDiffer(commLook,reportLook)});
  }
}
const diffRate=diffPairs.length?diffPairs.filter(x=>x.differ).length/diffPairs.length:0;
const byType={};
for(const p of diffPairs){byType[p.scene]=byType[p.scene]||{total:0,diff:0};byType[p.scene].total++;if(p.differ)byType[p.scene].diff++;}
const typeRate=t=>byType[t]?byType[t].diff/byType[t].total:0;
const samePairs=diffPairs.filter(x=>!x.differ);

// ---------- 输出 ----------
console.log('=== 审美指标定义 ===');
console.log(JSON.stringify(DEF,null,2));
console.log('\n=== 首选（rank 1）汇总 ===');
console.log(JSON.stringify(summary,null,2));
console.log(`\n场景可区分：${diffPairs.filter(x=>x.differ).length}/${diffPairs.length}（${(diffRate*100).toFixed(1)}%）`);
console.log(`  上课/周末：${byType['上课/周末']?.diff}/${byType['上课/周末']?.total}（${(typeRate('上课/周末')*100).toFixed(1)}%）；通勤/汇报：${byType['通勤/汇报']?.diff}/${byType['通勤/汇报']?.total}（${(typeRate('通勤/汇报')*100).toFixed(1)}%）`);
if(samePairs.length){
  console.log('不可区分的组合：');
  for(const p of samePairs) console.log(`  ${p.style} ${p.temp}°C ${p.scene}`);
}

const byDim={};
for(const v of violations) byDim[v.dim]=(byDim[v.dim]||0)+1;
console.log('\n=== 违规定位（按维度）===');
console.log(JSON.stringify(byDim,null,2));
for(const v of violations.slice(0,60)){
  console.log(`  [${v.dim}] ${v.style} ${v.temp}°C ${v.scene} — ${v.msg} — ${v.names.join(' ＋ ')}`);
}

// 快照落盘（可选）
const saveIdx=process.argv.indexOf('--save');
if(saveIdx>=0){
  const target=process.argv[saveIdx+1];
  mkdirSync(join(target,'..'),{recursive:true});
  writeFileSync(target,JSON.stringify({def:DEF,summary,violations,diffRate,typeRates:{classWeekend:typeRate('上课/周末'),commuteReport:typeRate('通勤/汇报')},diffPairs},null,2)+'\n');
  console.log('\n快照已写入 '+target);
}

// ---------- 断言 ----------
assert(first.length>0,'没有任何首选搭配');
assert(avg(first.map(x=>x.avgChroma))<=DEF.chroma.avgMax,'首选平均彩度整体超标');
assert(Math.max(...first.map(x=>x.maxChroma))<=DEF.chroma.garmentMax,'首选存在超高彩度单件');
assert(avg(first.map(x=>x.neutralShare))>=DEF.chroma.neutralMin,'首选中性色占比整体不足');
assert(avg(first.map(x=>x.hueCount))<=DEF.palette.hueMax,'首选主色数量整体偏多');
assert(avg(first.map(x=>x.totalKinds))>=DEF.material.totalKindsMin,'首选材质层次整体不足');
assert(avg(first.map(x=>x.goodMatKinds))>=DEF.material.goodKindsMin,'首选质感材质种类整体不足');
assert(avg(first.map(x=>x.weakMatKinds))<=DEF.material.weakKindsMax,'首选“其他”材质整体偏多');
assert(avg(first.map(x=>x.patternCount))<=DEF.material.patternMax,'首选图案件数整体偏多');
assert(diffRate>=DEF.distinguish.overallMin,`场景整体可区分率 ${(diffRate*100).toFixed(1)}% < ${DEF.distinguish.overallMin*100}%`);
assert(typeRate('上课/周末')>=DEF.distinguish.classWeekendMin,`上课/周末可区分率 ${(typeRate('上课/周末')*100).toFixed(1)}% < ${DEF.distinguish.classWeekendMin*100}%`);
assert(typeRate('通勤/汇报')>=DEF.distinguish.commuteReportMin,`通勤/汇报可区分率 ${(typeRate('通勤/汇报')*100).toFixed(1)}% < ${DEF.distinguish.commuteReportMin*100}%`);
for(const v of violations){
  assert.fail(`[${v.dim}] ${v.style} ${v.temp}°C ${v.scene}：${v.msg}｜${v.names.join(' ＋ ')}`);
}
console.log('\nPASS aesthetic: 低饱和 / 配色克制 / 有质感 / 场景得体 / 无前卫残留');
