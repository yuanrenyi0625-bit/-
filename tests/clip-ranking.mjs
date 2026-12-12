// Diagnostic for style-aware retrieval. Query labels are known only for catalog mode.
// Each query excludes itself. No outcome here represents subjective aesthetic quality.
import {readFileSync} from 'node:fs';
const load=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url),'utf8'));
const index=load('data/clip-index.json');
const entries=load('public/assets/inspiration/catalog.json').filter(i=>index[i.id]);
const dot=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0);
const average=arr=>arr.reduce((a,b)=>a+b,0)/arr.length;
const candidates=entries.map(q=>entries.filter(c=>q.id!==c.id).map(c=>{
  const sim=dot(index[q.id].vector,index[c.id].vector);
  return {sim,same:q.style===c.style,pred:index[q.id].scores[c.style]||0};
}));
for(const [mode,bias] of [['raw',0],['catalog',.02],['catalog',.04],['catalog',.06],['catalog',.08],['text',.1]]){
  const rank=x=>x.sim+bias*(mode==='catalog'?Number(x.same):x.pred);
  const results=candidates.map(group=>[...group].sort((a,b)=>rank(b)-rank(a)).slice(0,3));
  console.log(mode,bias,JSON.stringify({
    count:results.length,
    hit1:results.filter(v=>v[0].same).length,
    hit3:results.filter(v=>v.some(c=>c.same)).length,
    slots3:results.flat().filter(c=>c.same).length,
    meanCosine:average(results.map(v=>v[0].sim)).toFixed(4),
    meanCosine3:average(results.flat().map(v=>v.sim)).toFixed(4)
  }));
}
