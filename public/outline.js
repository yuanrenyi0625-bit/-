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