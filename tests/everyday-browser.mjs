import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
const require=createRequire(import.meta.url);
const b=await require(process.env.PLAYWRIGHT_CORE||join(tmpdir(),'yixu-qa/node_modules/playwright-core')).chromium.launch({channel:'chrome',headless:true});
try {
 const p=await b.newPage({viewport:{width:1340,height:900}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(14000);
 await p.route('**/*',r=>{const q=r.request(),u=new URL(q.url());return u.origin==='http://127.0.0.1:8000' && !u.pathname.includes('weather') && (q.method()==='GET'||u.pathname==='/api/similar')?r.continue():r.abort()});
 await p.goto('http://127.0.0.1:8000/yixu-offline.html#style');
 await p.waitForSelector('.ins-card');
 await p.evaluate(async()=>{
   const d=state.data;
   d.seedVersion=16; d.style='avant'; d.fit=['knitColorblock','wideDenim','canvas'];d.fitMidId='knitColorblock';
   d.items.push({...d.items[0],id:'knitColorblock',styles:['avant','street']},{...d.items[0],id:'personal-kept',styles:['avant','retro']});
   d.lookReference={id:'l0037',style:'romantic'};
   d.inspirationFeedback={l0037:{star:true},w0605:{vote:1},w0401:{star:true}};
   save();await savedData();
 });
 await p.reload();await p.waitForSelector('.ins-card');
 const result=await p.evaluate(async()=>{
   const d=await savedData();return [d.style,d.seedVersion,d.fit,d.fitMidId,d.items.some(i=>i.id==='knitColorblock'),d.items.find(i=>i.id==='personal-kept').styles,d.lookReference,Object.keys(d.inspirationFeedback)]
 });
 assert.deepEqual(result,['campus',17,['wideDenim','canvas'],null,false,['retro'],null,['w0401']]);
 await p.locator('[data-ins=more]').click();
 assert.equal(await p.locator('.ins-card').count(),24);
 assert(!/前卫实验/.test(await p.locator('body').innerText()));
 await p.locator('.ins-filters').evaluate(el=>el.scrollIntoView());
 await p.waitForTimeout(850);
 await p.screenshot({path:'artifacts/everyday-gallery.jpg'});
 await p.evaluate(()=>location.hash='closet');
 await p.waitForSelector('.item-card');
 await p.waitForTimeout(650);
 assert(!/红蓝拼接|红蓝撞色|亮红与宝蓝|前卫实验/.test(await p.locator('body').innerText()));
 assert.deepEqual(errors,[]);
 console.log('PASS saved v16 purge, fit, feedback, wardrobe, 24 looks, personal item preserved');
}finally{await b.close()}