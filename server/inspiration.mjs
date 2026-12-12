import {readFile,stat} from 'node:fs/promises';
import {validLooks} from './styling.mjs';

const memo=new Map();
const styles=new Set(['campus','formal','romantic','street','retro','americana']);
async function json(file,fallback){
  const url=new URL('../'+file,import.meta.url);
  try{
    const {mtimeMs,size}=await stat(url);
    const prev=memo.get(file);
    if(prev?.mtimeMs===mtimeMs && prev.size===size) return prev.value;
    const value=JSON.parse(await readFile(url,'utf8'));
    memo.set(file,{mtimeMs,size,value});
    return value;
  }catch{return memo.get(file)?.value??fallback;}
}
export async function gallery(){
  const [records,index,traits]=await Promise.all([json('public/assets/inspiration/catalog.json',[]),json('data/clip-index.json',{}),json('data/traits.json',{})]);
  const items=records.filter(r=>r.id && /^\/?assets\/inspiration\/[\w.-]+$/.test(r.src)).map(r=>({...r,traits:traits[r.id]||null}));
  const safeIndex=Object.fromEntries(Object.entries(index).map(([id,doc])=>[id,{...doc,scores:doc.scores&&Object.fromEntries(Object.entries(doc.scores).filter(([style])=>styles.has(style)))}]));
  return {items,index:safeIndex,ready:items.length>0&&items.every(r=>index[r.id]?.vector?.length)};
}
const dot=(a,b)=>a&&b&&a.length===b.length?a.reduce((s,v,i)=>s+v*b[i],0):0;
const words=x=>Array.isArray(x)?x.filter(v=>typeof v==='string'&&v.length):[];
export function rankWardrobe(body,index,vector,ref){
  const records=new Map(body.items.map(i=>[i.id,i]));
  const candidates=validLooks(body);
  const traits=ref?.traits||{};
  const cues=[...new Set([...words(traits.colors),...words(traits.keywords),traits.silhouette,traits.material].filter(Boolean))];
  const affinity=new Map();
  // Relative similarity within each slot avoids favoring a clothing category
  // just because it is visually closer to a full-length portrait.
  for(const id of new Set(candidates.flatMap(c=>c.ids))){
    const piece=records.get(id);
    const desc=[piece.name,piece.color,piece.material,piece.pattern,piece.silhouette,piece.details].join(' ');
    const hits=cues.filter(w=>desc.includes(w)).length;
    const embedding=index[piece.visualKey || id]?.vector;
    const visual=vector&&embedding?dot(vector,embedding):null;
    affinity.set(id,{visual,category:piece.category,tags:Math.min(.65,.25*hits)+(words(piece.styles).includes(ref?.style) ? .35 : 0)});
  }
  const values=[...affinity.values()];
  for(const part of values){
    const slot=values.filter(x=>x.category===part.category&&x.visual!==null).map(x=>x.visual);
    const min=Math.min(...slot),max=Math.max(...slot);
    part.relative=part.visual===null||max===min ? .5 : .5+(part.visual-(min+max)/2)/Math.max(max-min,.055);
  }
  const scores=candidates.map((c,i)=>{
    let sum=0,weights=0;
    for(const id of c.ids){
      const a=affinity.get(id);
      const weight=({'上装':3,'下装':3,'外套':2.5,'鞋履':1.3,'配饰':.65})[a.category];
      sum+=weight*(a.visual===null ? .30+.60*a.tags:.65*a.relative+.35*a.tags);
      weights+=weight;
    }
    // Lookbook candidates already incorporate the garment descriptions reviewed in the UI.
    const priority=body.image ? .42 : ref?.layerNames?.length ? .49 : .21;
    return {ids:c.ids,score:(1-priority)*sum/weights+priority*(1-i/Math.max(1,candidates.length-1))};
  });
  return scores.sort((a,b)=>b.score-a.score)[0]?.ids||[];
}
export async function similar(body){
  const {items,index}=await gallery();
  const ref=items.find(x=>x.id===body.id);
  if(!ref&&!body.image)throw new Error('案例不存在，请刷新图库');
  let hints;
  let vector=ref&&index[ref.id]?.vector;
  if(!ref&&body.image){
    const {embedImage,referenceHints}=await import('./clip.mjs');
    vector=await embedImage(body.image);
    hints=await referenceHints(body.image);
    if(!vector?.length)throw new Error('图片未能编码');
  }
  const pool=items.filter(r=>r!==ref&&(!vector||index[r.id]?.vector));
  const prompts=vector&&!ref?await json('data/clip-prompts.json',{}):{};
  const logits=Object.entries(prompts).filter(([style])=>styles.has(style)).map(([style,v])=>[style,65*dot(vector,v)]);
  const peak=Math.max(...logits.map(([,x])=>x));
  const total=logits.reduce((s,[,x])=>s+Math.exp(x-peak),0);
  const probability=Object.fromEntries(logits.map(([style,x])=>[style,Math.exp(x-peak)/total]));
  const matches=pool.map(r=>{
    const score=vector?dot(vector,index[r.id].vector):Number(r.style===ref.style);
    // Exact re-uploads should be found before stylistic neighbors.
    const boost=ref ? .04*Number(r.style===ref.style) : .10*(probability[r.style]||0);
    const details=words(r.traits?.keywords).join(' ');
    const agreement=hints ? ((hints.top && details.includes(hints.top) ? .035 : 0)
      +(hints.bottom && details.includes(hints.bottom) ? .045 : 0)
      +.012*words(hints.colors).filter(color=>details.includes(color)).length) : 0;
    return {id:r.id,score,rank:score+(score>.998?1:boost+agreement)};
  }).sort((a,b)=>b.rank-a.rank);
  // Keep the closest overall look first. When possible include one example
  // for each garment type, so an uncommon garment is not lost to studio similarity.
  if(hints && matches.length){
    const byId=new Map(pool.map(r=>[r.id,r]));
    const picked=new Set([matches[0]]);
    for(const term of [hints.top,hints.bottom].filter(Boolean)){
      const best=matches.find(m=>m.score>=matches[0].score-.135 && words(byId.get(m.id)?.traits?.keywords).join(' ').includes(term));
      if(best) picked.add(best);
    }
    const sorted=[...picked,...matches.filter(m=>!picked.has(m))];
    matches.splice(0,matches.length,...sorted);
  }
  const closest=items.find(r=>r.id===matches[0]?.id);
  const guide=ref||{style:closest?.style,traits:{colors:hints?.colors,keywords:[hints?.top,hints?.bottom,hints?.shoe].filter(Boolean)}};
  const outfit=rankWardrobe(body,index,vector,guide);
  return {matches:matches.slice(0,6).map(({id,score})=>({id,score})),outfit,method:vector?'clip':'rules'};
}
