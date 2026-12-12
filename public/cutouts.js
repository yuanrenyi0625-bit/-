// Match only the two known recognition passes for the same flat lay.
// Keep the actual original and let users switch back at any time.
const IvorySet=(()=>{
  const slots=[
    [/白色麻花针织Polo衫|白色针织 Polo 衫/i,.10,.175],
    [/卡其色百褶短裙/,.355,.475],
    [/白底蕾丝系带运动鞋|灰白蕾丝系带德训鞋/,.095,.66],
    [/白色中筒袜/,.048,.448],
    [/棕色皮带|棕色皮质腰带/,.448,.51],
    [/米色老花手提包/,.685,.214]
  ];
  let sheet;
  async function get(item){
    const b=item.box;
    if(!b) return '';
    const slot=slots.findIndex(([pattern,x,y])=>pattern.test(item.name)&&Math.abs(b.x-x)<.004&&Math.abs(b.y-y)<.004);
    if(slot<0) return '';
    item.visualKey='ivory'+slot;
    try{
      sheet??=loadImage('assets/ivory-set.png');
      const atlas=await sheet;
      const tile=document.createElement('canvas');
      tile.width=tile.height=560;
      const ctx=tile.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,560,560);
      ctx.drawImage(atlas,slot%3*512,Math.floor(slot/3)*512,512,512,24,24,512,512);
      return tile.toDataURL('image/jpeg',.94);
    }catch{sheet=null;return '';}
  }
  async function upgrade(items){
    let changed=false;
    await Promise.all(items.map(async item=>{
      if(!item.box || !item.photo?.startsWith('data:')) return;
      if(item.originalPhoto || item.cleanPhoto){
        if(!item.visualKey&&item.cleanPhoto&&item.photo===item.cleanPhoto){
          const candidate={...item};
          if(await get(candidate)===item.cleanPhoto){item.visualKey=candidate.visualKey;changed=true;}
        }
        return;
      }
      const clean=await get(item);
      if(!clean) return;
      item.originalPhoto=item.photo;item.photo=item.cleanPhoto=clean;changed=true;
    }));
    return changed;
  }
  return {get,upgrade};
})();

// A local correction tool for previously unseen photos. No cloud request.
function outlinePhoto(src,onApply){
  const dlg=document.createElement('dialog');
  dlg.style.cssText='width:min(94vw,560px);padding:20px';
  dlg.innerHTML='<h3>白底裁切</h3><p class="hint">沿单品外沿依次点选，最后一点会自动连回起点。只保留轮廓内的内容。</p><canvas style="display:block;max-width:100%;max-height:56vh;cursor:crosshair;margin:12px auto;touch-action:manipulation"></canvas><div class="actions"><button class="btn text">取消</button><button class="btn ghost">撤销一点</button><button class="btn" disabled>应用白底</button></div>';
  document.body.append(dlg);
  dlg.onclose=()=>dlg.remove();
  const [cancel,undo,apply]=dlg.querySelectorAll('button');
  cancel.onclick=()=>dlg.close();
  const points=[],c=dlg.querySelector('canvas'),ctx=c.getContext('2d');
  loadImage(src).then(img=>{
    const ratio=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
    c.width=Math.max(1,Math.round(img.naturalWidth*ratio));c.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    function path(context){
      context.beginPath();for(const [x,y] of points)context.lineTo(x,y);context.closePath();
    }
    function draw(){
      ctx.drawImage(img,0,0,c.width,c.height);
      ctx.lineWidth=Math.max(2,c.width/220);ctx.strokeStyle='#984343';ctx.fillStyle='#98434330';
      path(ctx);ctx.stroke();ctx.fill();
      for(const [x,y] of points){ctx.beginPath();ctx.arc(x,y,ctx.lineWidth*1.6,0,2*Math.PI);ctx.stroke()}
      apply.disabled=points.length<3;undo.disabled=!points.length;
    }
    c.onclick=e=>{const r=c.getBoundingClientRect();points.push([(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]);draw()};
    undo.onclick=()=>{points.pop();draw()};
    apply.onclick=()=>{
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
      if(w<3||h<3)return;
      const tile=document.createElement('canvas');tile.width=tile.height=720;
      const dest=tile.getContext('2d'),scale=610/Math.max(w,h);
      dest.fillStyle='#fff';dest.fillRect(0,0,720,720);dest.translate(360,360);dest.scale(scale,scale);
      dest.translate(-x-w/2,-y-h/2);path(dest);dest.clip();dest.drawImage(img,0,0,c.width,c.height);
      onApply(tile.toDataURL('image/jpeg',.93));dlg.close();
    };
    draw();dlg.showModal();
  }).catch(()=>{dlg.remove();notice('图片无法读取，请重新选择单品照片。')});
}
