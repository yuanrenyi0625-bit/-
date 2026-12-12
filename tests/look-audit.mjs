import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../public/yixu-offline.html',import.meta.url),'utf8');
function section(from,to){const i=html.indexOf(from),j=html.indexOf(to,i);assert(i>=0&&j>i,from);return html.slice(i,j)}
const {seedItems,styles,buildCandidates,sampleLooks}=runInNewContext(section('const categories =','const seedProfile =')+'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+section('function styleKeywords(','const icons =')+'({seedItems,styles,buildCandidates,sampleLooks})',{assets:{}});
const byId=new Map(seedItems.map(x=>[x.id,x]));
// Heuristic: sufficiently saturated, non-dark RGB colors; different hex colors count separately.
function bright(x){const m=/^#([\da-f]{6})$/i.exec(x.hex||'');if(!m)return false;const rgb=[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255),hi=Math.max(...rgb),lo=Math.min(...rgb);return hi>=0.45 && (hi-lo)/hi>=0.45}
const patterned=x=>/条纹|格纹|波点|印花|拼接|图案|花纹|豹纹|碎花/.test(x.pattern||'');
const rows=[];
for(const style of styles)for(const feels of [5,12,17,22,27]){
 const weather={feels,temp:feels,min:feels-4,rain:10}, occasion='日常上课';
 const candidates=buildCandidates(seedItems,style.id,occasion,weather,'female',22);
 const looks=sampleLooks(candidates,seedItems,weather,style.name,occasion).map((look,index)=>{
  const items=look.ids.map(id=>byId.get(id)).filter(Boolean), garments=items.filter(x=>['上装','下装','外套'].includes(x.category));
  const accessories=items.filter(x=>x.category==='配饰');
  return {rank:index+1,ids:look.ids,items:items.map(x=>({id:x.id,name:x.name,category:x.category,color:x.color,hex:x.hex,pattern:x.pattern})),hat:accessories.some(x=>/帽/.test(x.name)),noAccessory:accessories.length===0,brightColors:[...new Set(garments.filter(bright).map(x=>x.hex.toLowerCase()))],patterns:garments.filter(patterned).map(x=>x.id),shoe:items.find(x=>x.category==='鞋履')?.id||null};
 });
 const shoes=looks.map(x=>x.shoe).filter(Boolean);
 rows.push({style:style.id,styleName:style.name,feels,candidateCount:candidates.length,looks,repeatedShoes:shoes.length-new Set(shoes).size});
}
const all=rows.flatMap(row=>row.looks.map(look=>({style:row.style,feels:row.feels,...look})));
const summary={scenarios:rows.length,looks:all.length,hats:all.filter(x=>x.hat).length,noAccessory:all.filter(x=>x.noAccessory).length,multipleBrightColors:all.filter(x=>x.brightColors.length>=2).length,multiplePatterns:all.filter(x=>x.patterns.length>=2).length,repeatedShoes:rows.reduce((n,x)=>n+x.repeatedShoes,0),scenariosWithRepeatedShoes:rows.filter(x=>x.repeatedShoes>0).length};
const result={definitions:{selection:'sampleLooks top three; female 22, 日常上课, rain 10, min feels-4',bright:'garment hex RGB max >= 0.45 and saturation >= 0.45; distinct hex values',pattern:'garment pattern matches 条纹|格纹|波点|印花|拼接|图案|花纹|豹纹|碎花',repeatedShoes:'extra repeated shoe IDs within each three-look scenario'},wardrobeCount:seedItems.length,summary,rows};
const target=process.argv[2];if(target){mkdirSync(join(target,'..'),{recursive:true});writeFileSync(target,JSON.stringify(result,null,2)+'\n')}
console.log(JSON.stringify(summary,null,2));
for(const [name,test] of [['帽子',x=>x.hat],['无配饰',x=>x.noAccessory],['多鲜艳色',x=>x.brightColors.length>=2],['多图案',x=>x.patterns.length>=2]])console.log(name,JSON.stringify(all.filter(test).slice(0,3).map(x=>({style:x.style,feels:x.feels,rank:x.rank,items:x.items.map(i=>i.name)}))));
console.log('重复鞋',JSON.stringify(rows.filter(x=>x.repeatedShoes).slice(0,5).map(x=>({style:x.style,feels:x.feels,shoes:x.looks.map(l=>l.shoe)}))));
