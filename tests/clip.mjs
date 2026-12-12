// node tests/clip.mjs -- local inference only, no network or model API calls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {closestImages,embedImage} from '../server/clip.mjs';
const load=p=>readFileSync(new URL('../'+p,import.meta.url));
const index=JSON.parse(load('data/clip-index.json'));
const catalog=JSON.parse(load('public/assets/inspiration/catalog.json'));
const ids=new Set(catalog.map(c=>c.id));
const photos=Object.fromEntries(Object.entries(index).filter(([id])=>ids.has(id)));
const closet=Object.keys(index).filter(id=>!ids.has(id));
assert(closet.length>=68,'Incomplete wardrobe index');
for(const [id,{vector,scores}] of Object.entries(index)){
  assert.equal(vector.length,512,id);
  assert(Math.abs(Math.hypot(...vector)-1)<.0001,id);
  assert.equal(Object.keys(scores).length,6,id);
  assert(Math.abs(Object.values(scores).reduce((a,b)=>a+b)-1)<.0001,id);
}
const selected=catalog.find(c=>photos[c.id] && /\.jpe?g$/i.test(c.src));
assert(selected,'Missing indexed catalog image');
const uri='data:image/jpeg;base64,'+load('public/'+selected.src.replace(/^\//,'')).toString('base64');
await assert.rejects(embedImage('https://example.invalid/not-an-image'));
const start=Date.now();
const [a,b]=await Promise.all([embedImage(uri),embedImage(uri)]);
assert.equal(a,b);
const elapsed=Date.now()-start;
const cached=await embedImage(uri);
const cachedMs=Date.now()-start-elapsed;
assert.equal(a,cached);
const top=closestImages(a,photos,5);
assert.equal(top[0].id,selected.id);
assert(top[0].similarity>.999);
const labels=new Map(catalog.map(c=>[c.id,c.style]));
let hits=0,top3=0,matches=0;
for(const [id,item] of Object.entries(photos)){
  const near=closestImages(item.vector,photos,4).filter(x=>x.id!==id).slice(0,3);
  if(near[0]&&labels.get(near[0].id)===labels.get(id)) hits++;
  if(near.some(x=>labels.get(x.id)===labels.get(id))) top3++;
  const first=Object.entries(item.scores).sort((a,b)=>b[1]-a[1])[0][0];
  if(first===labels.get(id)) matches++;
}
console.log('PASS normalized CLIP index and live CPU encoding',JSON.stringify({
  wardrobe:closet.length,photos:Object.keys(photos).length,id:selected.id,
  similarity:top[0].similarity,coldMs:elapsed,cachedMs,
  nearestOtherSameStyle:hits,top3OtherSameStyle:top3,promptLabelAgreement:matches
}));
