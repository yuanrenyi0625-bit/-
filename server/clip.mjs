/** Local CLIP image inference. No uploads, no remote fallback, no persistent user images. */
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const script=fileURLToPath(new URL('./clip.py',import.meta.url));
const vectors=new Map();
const attributes=new WeakMap();
const pending=new Map();
let queue=Promise.resolve();

function infer(encoded){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.env.CLIP_PYTHON || 'python',['-B',script,'image'],
      {stdio:['pipe','pipe','pipe'],windowsHide:true,timeout:45000});
    let output='';
    child.on('error',()=>reject(new Error('本地 CLIP 运行环境不可用')));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',part=>{output+=part;});
    child.stderr.resume();
    child.stdin.on('error',()=>{});
    child.on('close',code=>{
      try{
        if(code!==0) throw new Error('inference failed');
        const {vector,hints}=JSON.parse(output);
        if(!Array.isArray(vector)||vector.length!==512||!vector.every(Number.isFinite)||
           Math.abs(Math.hypot(...vector)-1)>0.001) throw new Error('invalid CLIP output');
        attributes.set(vector,hints);
        resolve(Object.freeze(vector));
      }catch{
        reject(new Error('本地 CLIP 编码失败，请检查图片格式与模型安装'));
      }
    });
    child.stdin.end(encoded,'ascii');
  });
}

export async function embedImage(dataUrl){
  if(typeof dataUrl!=='string' || dataUrl.length>16_800_000 ||
     !/^data:image\/(?:png|jpe?g|webp|bmp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(dataUrl)){
    throw new Error('请提供 12 MB 以内的 JPG、PNG、BMP 或 WebP 图片');
  }
  const key=createHash('sha256').update(dataUrl).digest('hex');
  if(vectors.has(key)) return vectors.get(key);
  if(pending.has(key)) return pending.get(key);
  if(pending.size>=4) throw new Error('本地 CLIP 正忙，请稍后重试');
  const task=queue.then(()=>infer(dataUrl.slice(dataUrl.indexOf(',')+1))).then(vector=>{
    if(vectors.size>=32) vectors.delete(vectors.keys().next().value);
    vectors.set(key,vector);
    return vector;
  }).finally(()=>pending.delete(key));
  queue=task.catch(()=>{});
  pending.set(key,task);
  return task;
}

export async function referenceHints(image){
  return attributes.get(await embedImage(image)) || {};
}
export function closestImages(vector,index,limit=6){
  const ranked=[];
  for(const [id,doc] of Object.entries(index)){
    if(!doc?.vector || doc.vector.length!==vector.length) continue;
    const similarity=vector.reduce((sum,v,i)=>sum+v*doc.vector[i],0);
    if(Number.isFinite(similarity)) ranked.push({id,similarity:Math.max(-1,Math.min(1,similarity)),scores:doc.scores});
  }
  return ranked.sort((a,b)=>b.similarity-a.similarity).slice(0,Math.max(0,limit));
}
