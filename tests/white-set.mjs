// Browser migration test with existing cached boxes, independent temporary profile.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const req=createRequire(process.env.TEMP+'/yixu-qa/check.cjs');
const b=await req('playwright-core').chromium.launch({channel:'chrome',headless:true});
try {
 const page=await b.newPage({viewport:{width:1160,height:900}});
 const cache=JSON.parse(readFileSync('data/cache/vision.json','utf8')).entries;
 const sample=Object.entries(cache).find(([k])=>k.startsWith('outfit:outfit:v11:78a4b4'))?.[1].result.items;
 assert.equal(sample.length,6);
 await page.route('**/*',route=>{const r=route.request();if(r.method()!=='GET'||!r.url().startsWith('http://127.0.0.1:8000/'))return route.abort();return route.continue()});
 await page.goto('http://127.0.0.1:8000/yixu-offline.html#closet');
 await page.waitForSelector('.item-card',{timeout:8000});
 await page.evaluate(async sample=>{
   state.data.items.unshift(...sample.map((s,i)=>({...s,id:'demo'+i,photo:assets.fit}))); save();await savedData()
 },sample);
 await page.reload();
 await page.waitForSelector('.item-card',{timeout:8000});
 const stats=await page.evaluate(async()=>{
   const first=state.data.items.slice(0,6);
   const images=await Promise.all(first.map(i=>loadImage(i.photo)));
   return [state.data.items.length,seedItems.length,new Set(first.map(i=>i.photo)).size,images.every(i=>i.naturalWidth===560&&i.naturalHeight===560),first.every(i=>i.originalPhoto===assets.fit)];
 });
 // 种子衣橱件数会随版本变化，用“种子件数 + 6 件测试单品”比较，不要写死总数。
 assert.equal(stats[0],stats[1]+6,'衣橱件数应为种子 '+stats[1]+' 件加 6 件测试单品，实测 '+stats[0]);
 assert.deepEqual(stats.slice(2),[6,true,true]);
 await page.screenshot({path:process.env.TEMP+'/yixu-qa/ivory-check.jpg',quality:73});
 await page.locator('[data-id="demo0"]').first().click({timeout:4000});
 const toggle=page.locator('[data-original]');await toggle.click({timeout:4000});
 assert(await page.evaluate(()=>document.querySelector('#edit-item img').src===assets.fit));
 await toggle.click();await page.locator('#edit-item [type="submit"]').click();
 await page.reload();await page.waitForSelector('.item-card',{timeout:8000});
 assert(await page.evaluate(()=>state.data.items[0].photo===state.data.items[0].cleanPhoto&&!!state.data.items[0].originalPhoto));
 console.log('PASS: 6 unique clean thumbnails,',stats[0],'records, original toggle and reload');
} finally {await b.close()}
