// Run from the project root. No models or network calls.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const html=readFileSync(new URL('../public/yixu-offline.html',import.meta.url),'utf8');
function section(from,to){
  const i=html.indexOf(from), j=html.indexOf(to,i);
  assert(i>=0 && j>i,from);
  return html.slice(i,j);
}
const {seedItems,buildCandidates,wardrobeGap,sampleLooks}=runInNewContext(
  section('const categories =','const seedProfile =')+
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
  section('function styleKeywords(','const icons =')+
  '({seedItems,buildCandidates,wardrobeGap,sampleLooks})',{assets:{}});

const item=(id,name,category,warmth,color,props={})=>({
  id,name,category,warmth,color,formality:3,styles:['campus','formal'],...props
});
const shirt=item('shirt','米白长袖衬衫','上装',1,'米白',{formality:5});
const vest=item('vest','湖蓝V领针织背心','上装',2,'蓝');
const cardigan=item('cardigan','燕麦短款针织开衫','上装',2,'米白');
const warmBase=item('base','浅灰长袖打底','上装',2,'灰');
const sport=item('sport','浅灰运动长袖打底','上装',2,'灰');
const pants=item('pants','黑色加厚羊毛西裤','下装',3,'黑',{formality:5});
const springPants=item('springPants','藏青直筒西裤','下装',2,'蓝',{formality:5});
const boots=item('boots','黑色加绒短靴','鞋履',3,'黑');
const shoes=item('shoes','棕色乐福鞋','鞋履',1,'棕');
const coat=item('coat','焦糖色羊毛大衣','外套',4,'棕');
const greyCoat=item('greyCoat','浅灰羊毛大衣','外套',4,'灰');
const blackCoat=item('blackCoat','黑色厚羊毛大衣','外套',4,'黑');
const down=item('down','黑色长款羽绒服','外套',4,'黑');
const scarf=item('scarf','灰色羊绒围巾','配饰',2,'灰');
const heel=item('heel','黑色尖头细高跟鞋','鞋履',2,'黑');
const fixtures=[shirt,vest,cardigan,warmBase,sport,pants,springPants,boots,shoes,coat,greyCoat,blackCoat,down,scarf,heel];

function looks(items,feels,scene='日常上课',extra={}){
  return buildCandidates(items,'campus',scene,{temp:24,feels,min:feels-3,...extra},'female',15);
}
const cold=looks(fixtures,5);
assert(cold.length>0);
assert(cold.slice(0,3).every(look=>look.midId));
assert(cold.some(look=>look.ids[0]===shirt.id && look.midId===vest.id));
assert(cold.slice(0,3).some(look=>look.ids[3]===coat.id) && cold.slice(0,3).some(look=>look.ids[3]===greyCoat.id));
for(const look of cold){
  const ids=Array.from(look.ids);
  const pieces=ids.map(id=>fixtures.find(i=>i.id===id));
  assert.equal(ids.length,new Set(ids).size);
  assert.equal(pieces[0].category,'上装');
  assert.equal(pieces[1].category,'下装');
  assert.equal(pieces[2].category,'鞋履');
  assert.equal(pieces[3].category,'外套');
  assert(!ids.includes(heel.id));
  if(look.midId) assert.equal(ids[4],look.midId);
}
assert.equal(cold[0].ids.length,6);
assert.equal(cold[0].ids.at(-1),scarf.id);
const [sample]=sampleLooks(cold,fixtures,{feels:5},'清爽学院','日常上课');
assert.match(sample.reason,/体感 5°C，.*叠穿.*外搭/);

const mild=[shirt,vest,cardigan,springPants,shoes];
const twoLayers=looks(mild,16);
assert(twoLayers.length>0 && twoLayers.every(look=>look.ids[3]===look.midId));
assert.equal(looks(mild,16,'日常上课',{rain:80}).length,0);
assert.equal(looks(mild,5).length,0);
const warm=looks(mild,22);
assert(warm.length>0 && warm.every(look=>!look.midId));
const formal=looks(fixtures,5,'正式汇报');
assert(formal.some(look=>look.midId) && formal.every(look=>!look.ids.includes(sport.id)));
assert(cold.some(look=>look.ids[0]===shirt.id && look.midId===cardigan.id));

for(const look of looks(fixtures,0)) assert.equal(look.ids[0],warmBase.id);
for(const look of looks(fixtures,-8)) assert.equal(look.ids[3],down.id);
const incomplete=fixtures.filter(i=>i.category!=='鞋履');
assert.match(wardrobeGap(incomplete,'campus','日常上课',{feels:5},'female',15),/缺合适的保暖鞋。/);
assert(looks(seedItems,5).slice(0,3).some(look=>look.midId && look.ids.length>=5));
console.log('PASS layering, cold-weather boundaries, outfit slots and actual catalog');
