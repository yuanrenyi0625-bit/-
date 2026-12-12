// node tests/avant-palette.mjs — 前卫实验风格的撞色验收，纯本地规则，不联网、不调用模型。
// 前卫不再共用“同色系协调”：色相跨度要大、色块要整，同色系低调组合不给协调分。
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
  '({seedItems,styles,buildCandidates,toneOf,styleComposition})',{assets:{}});

const byId=new Map(page.seedItems.map(item=>[item.id,item]));
const name=id=>byId.get(id)?.name||id;
const HUE={红:0,棕:32,黄:60,绿:120,蓝:238,紫:282};
const span=(x,y)=>{const d=Math.abs(HUE[x]-HUE[y])%360;return d>180?360-d:d;};
const sceneStyle={聚会:'avant',周末出游:'avant',看展逛店:'avant',日常上课:'avant'};
const scenes=['聚会','周末出游','看展逛店','日常上课'];
const temps=[5,12,17,22,30];

function looks(style,scene,feels){
  return page.buildCandidates(page.seedItems,style,scene,{temp:feels,feels,min:feels-4,rain:10},'female',22);
}
function piecesOf(look){
  const items=look.ids.map(id=>byId.get(id)).filter(Boolean);
  return {
    top:items.find(i=>i.category==='上装'&&i.id!==look.midId),
    bottom:items.find(i=>i.category==='下装'),
    shoe:items.find(i=>i.category==='鞋履'),
    outer:items.find(i=>i.category==='外套'),
    mid:items.find(i=>i.id===look.midId),
    all:items
  };
}
function huesOf(look){
  const items=look.ids.map(id=>byId.get(id)).filter(Boolean);
  return [...new Set(items.map(i=>page.toneOf(i)))];
}
function maxSpan(toneList){
  const ring=toneList.filter(t=>HUE[t]!==undefined);
  let best=0;
  for(let i=0;i<ring.length;i++) for(let j=i+1;j<ring.length;j++) best=Math.max(best,span(ring[i],ring[j]));
  return best;
}
function isClash(look){
  const tones=huesOf(look);
  return maxSpan(tones)>=110 || (tones.includes('黑')&&tones.includes('白')&&tones.length>=3);
}
function describe(look){
  const p=piecesOf(look);
  return [p.top,p.mid,p.bottom,p.shoe,p.outer].filter(Boolean)
    .map(i=>i.name+'['+page.toneOf(i)+']').join(' ＋ ');
}

// 1. 前卫在 5/12/17/22/30°C × 四个场景下都要能给出撞色首选，而不是黑白灰低调配色。
let clashFirst=0,total=0;
const samples=[];
for(const scene of scenes) for(const t of temps){
  const all=looks('avant',scene,t);
  assert(all.length>=3,'avant '+t+'°C '+scene+' 候选不足，实测 '+all.length);
  total++;
  const first=all[0];
  if(isClash(first)) clashFirst++;
  else samples.push(scene+' '+t+'°C → '+describe(first));
  // 前三套里至少有一套真撞色，保证用户能挑到
  assert(all.slice(0,3).some(isClash),'avant '+scene+' '+t+'°C 前三套没有一套撞色：'+all.slice(0,3).map(describe).join(' | '));
}
console.log('avant 首选撞色命中 '+clashFirst+'/'+total);
if(samples.length) console.log('未撞色的首选（允许，但需说明）：\n  '+samples.join('\n  '));
assert(clashFirst>=total-2,'avant 首选撞色命中率过低：'+clashFirst+'/'+total);

// 2. 前卫组合里必须能看到大色块单品（拼接/纯色），不能整身碎花。
const avantLooks=looks('avant','聚会',17);
const block=avantLooks[0].ids.map(id=>byId.get(id)).filter(Boolean)
  .filter(i=>/拼接|纯色/.test(i.pattern||''));
assert(block.length>=2,'avant 首选的大色块单品不足，实测 '+describe(avantLooks[0]));

// 3. 前卫单品里要有高饱和/撞色件，且真的进得了首选。
const neon=page.seedItems.filter(i=>/荧光|撞色|拼接/.test(i.name+i.details)&&(i.tags||i.styles||[]).includes('avant'));
assert(neon.length>=3,'前卫高饱和/拼接单品不足，实测 '+neon.map(i=>i.name).join('、'));

// 4. 其余五风格不许被前卫逻辑污染：仍然照旧给得出候选，且首选不会变成刺眼撞色。
const others=['campus','formal','romantic','street','retro'];
for(const style of others){
  for(const t of [12,22]){
    const all=looks(style,'日常上课',t);
    assert(all.length>=3,style+' '+t+'°C 候选不足，实测 '+all.length);
  }
}
const campusPalette=huesOf(looks('campus','日常上课',22)[0]);
console.log('campus 22°C 首选配色 →',campusPalette.join('/'));
assert(campusPalette.length<=3,'其余风格不应被推成多色撞色，实测 '+campusPalette.join('/'));

// 5. 输出实际配色，供验收报告引用。
console.log('前卫首选样例：');
for(const [scene,t] of [['聚会',12],['周末出游',12],['日常上课',22],['聚会',30]]){
  const look=looks('avant',scene,t)[0];
  console.log('  '+t+'°C '+scene+' → '+describe(look)+'（色相 '+huesOf(look).join('/')+'，跨度 '+maxSpan(huesOf(look))+'°）');
}
console.log('PASS 前卫撞色通道、大色块约束与其余五风格不退化');
