// Run from the project root. No models or network calls.
import fs from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync('public/yixu-offline.html','utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const {seedItems,styles,buildCandidates,wardrobeGap,sampleLooks}=runInNewContext(
  section('const categories =','const seedProfile =')+
  'const presetStyleIds=new Set(styles.map(x=>x.id));function styleById(id){return styles.find(s=>s.id===id)}'+
  section('function styleKeywords(','const icons =')+
  '({seedItems,styles,buildCandidates,wardrobeGap,sampleLooks})',{assets:{}});

const mock=(id,name,category,style)=>({
  id,name,category,styles:[style],warmth:1,color:'白',material:'棉',
  details:'',formality:style==='formal'?4:1
});
const extras=[
  mock('fixture-run','轻量跑鞋','鞋履','street'),
  mock('fixture-shorts','速干运动短裤','下装','street'),
  mock('fixture-tee','白色运动短袖T','上装','street'),
  mock('fixture-shirt','白色短袖衬衫','上装','formal'),
  mock('fixture-pants','通勤直筒西裤','下装','formal'),
  mock('fixture-boots','黑色短靴','鞋履','formal'),
  mock('fixture-fur','毛绒休闲鞋','鞋履','campus')
];
const items=[...seedItems,...extras];
const byId=new Map(items.map(i=>[i.id,i]));
const names=look=>look.ids.map(id=>byId.get(id).name).join(' ');
let total=0;
for(const style of styles) for(const age of [15,22,35]){
  for(const scene of ['日常上课','正式汇报','运动健身']) for(const t of [22,31]){
    const looks=buildCandidates(items,style.id,scene,{feels:t},'female',age);
    assert(looks.length>0,scene+' '+style.id+' '+age+' '+t);
    const accessories=new Set();
    for(const look of looks){
      const pieces=look.ids.map(id=>byId.get(id));
      assert.doesNotMatch(names(look),/毛绒|雪地靴|加绒/);
      if(t>=23) assert.doesNotMatch(pieces[2].name,/靴/);
      if(age<18) assert.doesNotMatch(pieces[2].name,/高跟|细跟/);
      if(scene==='运动健身'){
        assert.match(pieces[1].name+' '+pieces[1].details,/运动|速干|训练|健身|跑步|慢跑|瑜伽|球裤|骑行/);
        assert.match(pieces[2].name+' '+pieces[2].details,/跑鞋|运动鞋|球鞋|训练鞋|慢跑/);
        assert.doesNotMatch(names(look),/金属|西装|降落伞|工装|板鞋|帆布鞋|厚底|高跟/);
      }
      if(scene==='正式汇报'){
        assert.match(pieces[1].name,/西裤|通勤|西装裤|烟管裤|直筒西装裙|包臀裙/);
        assert.doesNotMatch(names(look),/金属感|运动|跑鞋|帽|牛仔|高跟厚底/);
      }
      const extra=pieces.find(x=>x.category==='配饰');
      if(extra){
        assert(!accessories.has(extra.id),'Repeated accessory '+extra.name);
        accessories.add(extra.id);
      }
      total++;
    }
  }
}
const noShoes=[items.filter(i=>i.category!=='鞋履'),'street','运动健身',{feels:27},'female'];
assert.equal(buildCandidates(...noShoes).length,0);
assert.match(wardrobeGap(...noShoes),/跑鞋或训练鞋/);
const highHeel=mock('fixture-heel','黑色细高跟鞋','鞋履','romantic');
const heelsOnly=[...items.filter(i=>i.category!=='鞋履'),highHeel];
const dateArgs=[heelsOnly,'romantic','约会见面',{feels:23},'female'];
assert.equal(buildCandidates(...dateArgs,15).length,0);
assert.match(wardrobeGap(...dateArgs,15),/鞋履/);
assert(buildCandidates(...dateArgs,22).length>0);
assert(buildCandidates(...dateArgs,35).length>0);
console.log('PASS',total,'scene candidates, including controlled fixtures and missing shoes');

// Separate production catalogue checks without fixtures.
for(const age of [15,22,35]) {
  const first=(style,scene,t)=>buildCandidates(seedItems,style,scene,{feels:t},'female',age)[0];
  const sport=first('street','运动健身',31);
  const work=first('formal','正式汇报',22);
  assert(sport && work);
  assert.match(names(sport),/跑鞋/);
  assert.match(names(sport),/运动短裤/);
  assert.match(names(work),/西裤/);
  assert.match(names(work),/乐福鞋/);
}
const street=buildCandidates(seedItems,'street','日常上课',{feels:22},'female',22);
assert(street.some(l=>/条纹/.test(names(l)) && /牛仔/.test(names(l)) && /单肩包/.test(names(l))));
console.log('PASS production catalogue',seedItems.length,'items, 15/22/35, street reference, work and sport');
