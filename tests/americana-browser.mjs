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
 await p.goto('http://127.0.0.1:8000/yixu-offline.html#today');
 await p.waitForSelector('select[name=style]');
 await p.selectOption('select[name=style]','americana');
 await p.evaluate(()=>document.fonts.ready);
 await p.waitForTimeout(550);
 assert.match(await p.locator('.hero-image figcaption').innerText(),/美式复古/);
 await p.waitForFunction(()=>document.fonts.status==='loaded');
 await p.waitForTimeout(3200);
 await p.screenshot({path:'artifacts/americana-desktop.png'});
 const rows=await p.evaluate(()=>{
   const out=[];
   for(const scene of ['日常上课','周末出游'])for(const t of [5,12,17,22,26,30]){
     state.data.scene=scene;
     state.weather={temp:t,feels:t,min:t-4,max:t+3,code:0,rain:10,source:'live'};
     const c=refreshLooks();
     out.push([scene,t,state.looks.map(l=>l.ids.map(id=>itemById(id).name)),c.length]);
   }
   return out;
 });
 for(const [scene,t,looks,count] of rows){
   console.log(scene,t,looks[0].join(' + '),count);
   assert(looks.length===3);assert(!looks.some(l=>/浅蓝.*衬衫/.test(l[0])));
 }
 assert.equal(rows.length,12);
 const custom=await p.evaluate(()=>{
    state.data.scene='日常上课';
    state.data.customStyles.push({id:'custom-old',name:'美式复古',baseStyle:'campus',keywords:['衬衫','学院'],custom:true});
    state.data.style='custom-old';
    state.weather={temp:22,feels:22,min:18,rain:0};
    refreshLooks();
    return [styleById(state.data.style).baseStyle,state.looks[0].ids.map(id=>itemById(id).name)];
 });
 console.log('custom',custom);assert.equal(custom[0],'retro');assert(!/浅蓝.*衬衫/.test(custom[1][0]));
 assert.deepEqual(errors,[]);
}finally{await b.close()}