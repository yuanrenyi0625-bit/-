import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { validLooks, stylingBrief } from '../server/styling.mjs';

const items = ['上装','下装','鞋履'].map((category,id)=>({id,category}));
const candidates = [{id:'a',ids:[0,1,2]},{id:'b',ids:[1,0,2]},{id:'c',ids:[1,1,2]}];
assert.deepEqual(validLooks({items,candidates}).map(c=>c.id), ['a']);
assert.match(stylingBrief({style:'温柔知性'}), /奶油白/);
const root = await mkdtemp(join(tmpdir(),'yixu-test-'));
const probe = createServer().listen(0,'127.0.0.1');
await once(probe,'listening');
const port = probe.address().port;
probe.close();
await once(probe,'close');
let app;
try {
  for (const dir of ['server','public']) await cp(dir,join(root,dir),{recursive:true});
  app = spawn(process.execPath,['server/server.mjs'],{cwd:root,env:{PORT:String(port),SystemRoot:process.env.SystemRoot || ''},stdio:['ignore','pipe','inherit']});
  await once(app.stdout,'data',{signal:AbortSignal.timeout(10000)});
  const get = (url,opts)=>fetch('http://127.0.0.1:'+port+url,opts);
  for (const url of ['/','/yixu-offline.html','/api/health']) assert.equal((await get(url)).status,200,url);
  assert.equal((await get('/api/health',{headers:{origin:'https://example.org'}})).status,403);
  assert.equal((await get('/api/recommend',{method:'POST',body:'{}'})).status,400);
  console.log('OK: styling, interface, health, cross-origin rejection, empty wardrobe');
} finally {
  if (app && app.exitCode===null) {const done=once(app,'exit');app.kill();await done;}
  await rm(root,{recursive:true,force:true});
}
