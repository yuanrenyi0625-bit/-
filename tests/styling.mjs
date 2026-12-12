// Run with node tests/styling.mjs. No server, keys or network needed.
import {validLooks, stylingBrief} from '../server/styling.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const items=['上装','下装','鞋履','外套','下装'].map((category,i)=>({id:'i'+i,category,name:'单品'+i}));
const look={id:'look-1',ids:['i0','i1','i2'],cue:'上下呼应',score:8};
const body={items,candidates:[look],style:'极简通勤',weather:{feels:23}};
assert.deepEqual(validLooks({...body,candidates:[look,{...look,id:'dup',ids:[...look.ids].reverse()},
  {...look,id:'missing',ids:['i0','i1','unknown']},{...look,id:'repeat',ids:['i0','i1','i2','i4']}]}),[look]);
assert.match(stylingBrief(body),/肩线/);
assert.doesNotMatch(stylingBrief(body),/水洗牛仔/);
const source=readFileSync(new URL('../server/server.mjs',import.meta.url),'utf8');
const section=(a,b)=>source.slice(source.indexOf('function '+a+'('),source.indexOf('function '+b+'('));
const {key,prompt}=runInNewContext(section('recommendationCacheKey','readRecommendationCache')+
  section('itemMapOf','extractRecommendationResults')+'({key:recommendationCacheKey,prompt:recommendationPrompt})',
  {RECOMMEND_MODEL:'offline',stylingBrief});
assert.notEqual(key(body),key({...body,candidates:[{...look,ids:['i0','i4','i2']}]}));
assert.notEqual(key(body),key({...body,weather:{feels:22}}));
assert.match(prompt(body,1),/上下呼应/);
assert.match(prompt({...body,reference:'浅蓝条纹'},1),/浅蓝条纹/);
console.log('PASS styling, candidate validation, cache isolation, prompt');
