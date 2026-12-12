// Independent profile. Only local reads and the local CLIP search endpoint are allowed.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const req=createRequire(process.env.TEMP+'/yixu-qa/check.cjs');
const b=await req('playwright-core').chromium.launch({channel:'chrome',headless:true});
try{
 const page=await b.newPage({viewport:{width:1366,height:910}});
 const failures=[];
 page.on('pageerror',e=>failures.push(e.message));
 await page.route('**/*',route=>{
   const r=route.request();
   if(!r.url().startsWith('http://127.0.0.1:8000/')||(r.method()!=='GET'&&!r.url().endsWith('/api/similar')&&!r.url().endsWith('/api/reference')))return route.abort();
   return route.continue();
 });
 await page.goto('http://127.0.0.1:8000/yixu-offline.html#style');
 await page.waitForSelector('[data-ins-file]',{state:'attached',timeout:10000});
 const raw=await page.evaluate(()=>assets.editorial);
 const image={name:'reference.webp',mimeType:'image/webp',buffer:Buffer.from(raw.split(',')[1],'base64')};
 const time=Date.now();
 const response=page.waitForResponse(r=>r.url().endsWith('/api/similar'),{timeout:90000});
 await page.locator('[data-ins-file]').setInputFiles(image);
 const answer=await (await response).json();
 const ms=Date.now()-time;
 console.log('upload',ms,'ms',JSON.stringify(answer));
 assert.equal(answer.method,'clip');assert.equal(answer.matches.length,6);
 await page.waitForSelector('.ins-closet img',{timeout:5000});
 const labels=await page.locator('.ins-closet figcaption').allTextContents();
 assert(labels.length>=3);console.log(labels.join(' + '));
 await page.evaluate(()=>Promise.all([...document.querySelectorAll('.ins-focus img')].map(i=>i.decode())));
 await page.waitForFunction(()=>!document.querySelector('#toast.visible'),null,{timeout:10000});
 const snap=async name=>page.locator('.ins-focus').screenshot({path:'public/assets/'+name+'.jpg',quality:88});
 await snap('test-upload');
 const report={ms,answer,labels,examples:[]};
 for(const style of ['campus','formal','romantic','street','retro','americana']){
  const row=await page.evaluate(async style=>{
   const data=await (await fetch('/api/inspiration')).json();
   const ref=data.items.find(x=>x.style===style);
   const items=state.data.items.map(({id,name,category,color,styles,material,silhouette,pattern,details})=>({id,name,category,color,styles,material,silhouette,pattern,details}));
   const candidates=buildCandidates(state.data.items,style,'日常上课',{feels:22,temp:22,min:18,rain:15},'female',22);
   const r=await api('similar',{items,candidates,id:ref.id});
   return {style,id:ref.id,matched:r.matches[0].id,valid:candidates.some(c=>c.ids.join()===r.outfit.join()),labels:r.outfit.map(id=>itemById(id).name)};
  },style);
  assert(row.valid);assert.notEqual(row.id,row.matched);console.log(row.style,row.labels.join(' + '));report.examples.push(row);
 }
 assert.deepEqual(failures,[]);
 writeFileSync('data/retrieval-test.json',JSON.stringify(report,null,2));
 console.log('PASS');
}finally{await b.close()}