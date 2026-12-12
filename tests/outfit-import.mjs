// Run "node tests/outfit-import.mjs" with the local app on port 8000.
// Playwright Core + local Chrome. All POSTs intercepted; isolated IndexedDB.
// To replay an existing v11 result, pass a matching local image path as argv[2].
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const req=createRequire(import.meta.url);
const {chromium}=req(req.resolve('playwright-core',{paths:[process.cwd(),join(tmpdir(),'yixu-qa')]}));
const origin='http://127.0.0.1:8000';
const custom=process.argv[2];
const cacheFile=new URL('../data/cache/vision.json',import.meta.url);
const cache=existsSync(cacheFile)?JSON.parse(readFileSync(cacheFile,'utf8')).entries:{};
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:840}});
const page=await context.newPage();
page.setDefaultTimeout(6500);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
// Human-annotated boxes on the built-in 768 × 1024 full-body editorial photograph.
function box(x,y,w,h){return {x:x/768,y:y/1024,w:w/768,h:h/1024};}
const annotations=[
  {name:'浅蓝长袖衬衫',category:'上装',color:'浅蓝',hex:'#abb1bd',warmth:1,styles:['formal'],box:box(246,194,274,267)},
  {name:'深灰半身裙',category:'下装',color:'深灰',hex:'#3b3737',warmth:2,styles:['formal'],box:box(258,414,260,395)},
  {name:'黑色乐福鞋',category:'鞋履',color:'黑',hex:'#272424',warmth:1,styles:['formal'],box:box(304,882,165,115)}
];
let postCount=0,provider='',receivedPhoto='',resultItems=[],missingBox=false;
await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==origin) return route.abort();
  if(request.method()==='GET'){
    if(url.pathname==='/api/health') return route.fulfill({json:{ai:true,mock:false,vision:'live'}});
    return route.continue();
  }
  if(request.method()!=='POST'||url.pathname!=='/api/vision'){
    errors.push('Unexpected request '+url.pathname);
    return route.abort();
  }
  postCount++;
  const body=request.postDataJSON();
  receivedPhoto=body.image;
  if(body.kind!=='outfit'||!/^data:image\/jpeg;base64,/.test(receivedPhoto)){
    errors.push('malformed outfit request');
    return route.abort();
  }
  const hash=createHash('sha256').update(receivedPhoto).digest('hex');
  const cached=cache['outfit:outfit:v11:'+hash]?.result;
  if(custom&&!cached){
    errors.push('no matching v11 cache entry; network disabled');
    return route.fulfill({status:404,json:{error:errors.at(-1)}});
  }
  provider=cached?'local-cache-v11':'annotated-fixture';
  resultItems=cached?.items||annotations;
  if(missingBox) resultItems=[...annotations,{...annotations[0],name:'未定位对照项',box:undefined}];
  return route.fulfill({json:{source:provider,cached:!!cached,result:{items:resultItems}}});
});
try{
  await page.goto(origin+'/yixu-offline.html#closet');
  const cards=page.locator('.wardrobe .item-card');
  await cards.first().waitFor();
  const before=await cards.count();
  const file=custom||{
    name:'editorial.webp',mimeType:'image/webp',
    buffer:Buffer.from(await page.evaluate(()=>assets.editorial.split(',')[1]),'base64')
  };
  const bulk=page.locator('[data-action="bulk"]');
  const dlg=page.locator('#outfit-dialog');
  const rows=dlg.locator('.outfit-row');
  async function split(){
    await bulk.click();
    await dlg.locator('[name="outfit-photo"]').setInputFiles(file);
    await dlg.locator('[data-preview]').waitFor({state:'visible'});
    await dlg.locator('[data-analyze-outfit]').click();
    await rows.first().waitFor();
    assert.equal(await rows.count(),resultItems.length);
  }
  await split();
  const indexes=resultItems.map((item,i)=>item.box?i:-1).filter(i=>i>=0);
  assert(indexes.length>=3,'requires three usable boxes');
  const crops=await rows.locator('img').evaluateAll(async imgs=>Promise.all(imgs.map(async img=>{
    await img.decode();return {url:img.src,width:img.naturalWidth,height:img.naturalHeight};
  })));
  for(const i of indexes) {
    assert(crops[i].width>10 && crops[i].height>10);
    assert.notEqual(crops[i].url,receivedPhoto);
  }
  assert.equal(new Set(indexes.map(i=>crops[i].url)).size,indexes.length);
  const label='QA 浅蓝女式衬衫';
  const first=indexes[0],second=indexes[1];
  await dlg.locator('[data-name="'+first+'"]').fill(label);
  for(let i=0;i<resultItems.length;i++){
    if(i===first||i===second) continue;
    const choice=dlg.locator('[data-pick="'+i+'"]');
    if(await choice.isChecked()) await choice.uncheck();
  }
  const add=dlg.locator('[data-outfit-add]');
  assert.match(await add.textContent(),/2/);
  await add.click();
  await dlg.waitFor({state:'hidden'});
  assert.equal(await cards.count(),before+2);
  async function verify(){
    const stored=await page.evaluate(async()=>{const data=await savedData();return data.items.map(i=>({name:i.name,category:i.category,photo:i.photo}));});
    assert.equal(stored.length,before+2);
    for(const index of [first,second]){
      const hit=stored.find(i=>i.photo===crops[index].url);
      assert(hit,'selected crop persisted');
      assert.equal(hit.name,index===first?label:resultItems[index].name);
      assert.equal(hit.category,resultItems[index].category);
    }
    assert(!stored.some(i=>i.photo===crops[indexes[2]].url),'unchecked item not added');
    assert.equal(await cards.filter({hasText:label}).count(),1);
  }
  await verify();
  await page.reload();
  await cards.first().waitFor();
  await verify();
  console.log('PASS import',provider,'counts',before,before+2,'crops',indexes.map(i=>[crops[i].width,crops[i].height]),'edited + excluded + persisted');
  if(!custom){
    missingBox=true;
    await split();
    const noBox=dlg.locator('[data-pick="3"]');
    assert.equal(await noBox.isChecked(),false,'missing box should not default to full image');
    await dlg.locator('[data-close]').click();
    assert.equal(await cards.count(),before+2);
    console.log('PASS missing box not selected; cancel leaves wardrobe unchanged');
  }
  assert.equal(postCount,custom?1:2);
  assert.deepEqual(errors,[]);
  console.log('PASS intercepted requests',postCount,'live model calls 0');
} finally {
  if(errors.length) console.log(errors);
  await browser.close();
}
