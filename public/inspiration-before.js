/* Inspiration lives on the style page. User feedback stays alongside the wardrobe in IndexedDB.
 * No query runs on mount. Only explicit searches contact the local matching service. */
(function(global){
  'use strict';
  const grouped = x => Array.isArray(x) ? x.filter(Boolean).map(String) : x ? [String(x)] : [];
  const terms = t => [...new Set([...grouped(t?.colors), ...grouped(t?.keywords),
    ...grouped(t?.silhouette), ...grouped(t?.material)].flatMap(s=>s.split(/[，、；,·/|\s]+/)).filter(s=>s.length && s.length<=16))].slice(0,14);
  const families = {黑:/黑|墨色/,白:/白|奶油/,蓝:/蓝|藏青|靛/,棕:/棕|咖啡|驼|卡其/,绿:/绿|橄榄/,灰:/灰|银/,红:/红|酒色/,粉:/粉/,黄:/黄/,紫:/紫/};
  const family=s => Object.keys(families).find(k=>families[k].test(s||'')) || '';
  const weight=v => (v.vote===1?1:v.vote===-1?-1:0)+(v.star?.55:0);
  // Bounded additive preferences. The main app discards invalid items before calling itemScore.
  function preferenceScore(item,feedback){
    if(!feedback) return 0;
    let total=0, mass=0;
    const text=[item.name,item.color,item.material,item.pattern,item.silhouette,item.details].filter(Boolean).join(' ');
    const color=family(item.color);
    for(const f of Object.values(feedback)){
      if(!f) continue;
      const w=weight(f);
      if(!w) continue;
      const tag=(item.styles||item.tags||[]).includes(f.style);
      const matches=grouped(f.terms).filter(t=>text.includes(t)|| (color && t.length<=4 && family(t)===color));
      total+=w*((tag?.72:0)+Math.min(1.3,matches.length*.65));
      mass+=Math.abs(w);
    }
    return Math.max(-2.6,Math.min(2.6,total/Math.max(1,Math.sqrt(mass))));
  }
  function toggle(prev,action,entry){
    const vote=action==='like'?1:action==='skip'?-1:0;
    const next={style:entry.style,terms:terms(entry.traits),star:!!prev?.star,vote:prev?.vote||0};
    if(action==='star') next.star=!next.star;
    else next.vote=next.vote===vote?0:vote;
    return next.star||next.vote ? next : null;
  }
  function validChoice(ids,candidates){
    return Array.isArray(ids) && ids.length && candidates.find(c=> c.ids.length===ids.length && c.ids.every(i=>ids.includes(i)));
  }
  if(typeof module!=='undefined' && module.exports){
    module.exports={preferenceScore,toggle,validChoice};return;
  }
  let catalog=[],lookup=new Map(),pending=null,loaded=false,ready=false,failure='';
  let tab='gallery',filter='all',limit=12,panel,original,blurb,headline;
  let query=null,answer=null,searching=false,req=0,lastError='',selectionKey='',photoToken=0;
  const memo=new Map();
  const feedback=()=>state.data.inspirationFeedback || {};
  const getVote=id=>feedback()[id]||{};
  const bonus=item=>preferenceScore(item,feedback());
  function pageConnected(){return !!panel?.isConnected;}
  function snapshot(){
    const d=state.data,w=state.weather;
    return JSON.stringify([w.feels,w.temp,w.min,w.rain,d.scene,d.profile.gender,d.profile.age,d.style,d.items.map(i=>[i.id,i.name,i.category,i.warmth,i.styles,i.color,i.details,i.material,i.pattern,i.silhouette,i.visualKey])]);
  }
  function chooseStyle(entry){
    return entry && styles.some(s=>s.id===entry.style)?entry.style:state.data.style;
  }
  async function obtainCatalog(){
    if(loaded) return;
    if(pending) return pending;
    failure='';
    pending=api('inspiration',undefined,15000).then(data=>{
      if(!Array.isArray(data.items)||!data.items.length) throw Error('图库还没有可用案例。');
      catalog=data.items.filter(x=>x && x.src && x.id!=null).map(x=>({...x,id:String(x.id)}));
      lookup=new Map(catalog.map(x=>[x.id,x]));
      ready=!!data.ready;
      loaded=true;
    }).catch(e=>{failure=e.message||'暂时无法载入图库。';}).finally(()=>{
      pending=null;
      if(pageConnected()) paint();
    });
    return pending;
  }
  const btn=(label,act,attr='',klass='')=>'<button type="button" class="'+klass+'" data-ins="'+act+'" '+attr+'>'+label+'</button>';
  const pressed=flag=>'aria-pressed="'+!!flag+'"';
  const ident=id=>'data-entry="'+safe(id)+'"';
  const url=s=>/^https?:\/\//i.test(s||'')?safe(s):'';
  const img=(entry,attribute='')=>{
    if(entry.region){
      const [x,y,w,h]=entry.region, [iw,ih]=entry.sourceNumber===8?[941,1672]:[1080,1440];
      return '<svg class="ins-slice" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+safe(entry.title)+'"><svg width="'+w+'" height="'+h+'" overflow="hidden"><image href="'+safe(entry.src)+'" x="-'+x+'" y="-'+y+'" width="'+iw+'" height="'+ih+'"/></svg></svg>';
    }
    return '<img src="'+safe(entry.src)+'" alt="'+safe(styleTitle(entry.style)+'搭配示例')+'" '+attribute+'>';
  };
  function credit(e){
    if(e.region)return '<a class="ins-credit" href="'+safe(e.src)+'" target="_blank" rel="noopener">查看原图 '+String(e.sourceNumber).padStart(2,'0')+' ↗</a>';
    const source=url(e.source);
    const txt=safe([e.synthetic?'合成图':'',e.author].filter(Boolean).join(' · ')||'查看来源');
    const license=url(e.licenseUrl);
    if(source&&license)return '<span class="ins-credit"><a href="'+source+'" target="_blank" rel="noopener noreferrer">'+txt+'</a> · <a href="'+license+'" target="_blank" rel="noopener noreferrer">'+safe(e.license)+' ↗</a></span>';
    return source?'<a class="ins-credit" href="'+source+'" target="_blank" rel="noopener noreferrer">'+txt+' ↗</a>':'<small class="ins-credit">'+txt+'</small>';
  }
  function votes(e){
    const v=getVote(e.id),id=ident(e.id);
    return '<div class="ins-votes">'+[['star',v.star?'已收藏':'收藏',v.star],['like','喜欢',v.vote===1],['skip','不喜欢',v.vote===-1]]
      .map(([act,title,on])=>btn(title,act,id+' '+pressed(on)+' aria-label="'+safe(title+' · '+styleTitle(e.style))+'"')).join('')+'</div>';
  }
  function card(e){
    const id=ident(e.id);
    return '<article class="ins-card">'+btn(img(e,'loading="lazy" decoding="async"')+
      '<span>'+safe(e.styleName||styleTitle(e.style))+' <em>找同款搭配 →</em></span>','open',id,'ins-open')+
      votes(e)+credit(e)+'</article>';
  }
  function gallery(){
    const rows=tab==='saved'?catalog.filter(e=>getVote(e.id).star):tab==='history'?
      catalog.filter(e=>!!feedback()[e.id]):filter==='all'?catalog:filter==='layer'?catalog.filter(e=>e.layered):catalog.filter(e=>e.style===filter);
    const mix=rows;
    const positive=mix.filter(e=>getVote(e.id).vote!==-1),negative=mix.filter(e=>getVote(e.id).vote===-1);
    const cards=tab==='gallery'?[...positive,...negative]:mix;
    return (tab==='gallery'?'<div class="ins-filters">'+[['all','全部'],['layer','秋冬叠穿'],...styles.map(s=>[s.id,s.name])]
      .map(([id,name])=>btn(safe(name),'filter',ident(id)+' '+pressed(filter===id))).join('')+'</div>':'')+
      (cards.length?'<div class="ins-grid">'+cards.slice(0,limit).map(card).join('')+'</div>':
        '<p class="ins-note">'+(tab==='saved'?'点击案例下方的「收藏」，即可在这里回看。':tab==='history'?'还没有标记过任何案例。':'这个风格暂时没有案例。')+'</p>')+
      (cards.length>limit?btn('查看更多 · '+limit+' / '+cards.length,'more','','btn ghost ins-more'):'');
  }
  function resultView(){
    const e=lookup.get(query.id);
    const related=(answer?.matches||[]).map(m=>lookup.get(String(m.id))).filter(m=>m && m.id!==e?.id).slice(0,5);
    const pieces=answer?.choice?Object.values(outfitSlots(answer.choice.ids,answer.choice.midId)).filter(Boolean):[];
    const t=e?.traits||{},reference=e?img(e):'<img src="'+safe(query.image)+'" alt="上传的参考照片">';
    const method=answer?.method==='clip'?'CLIP 图像检索':'标签匹配';
    return '<div class="ins-return">'+btn('← 返回浏览','back')+
      (answer?'<span>'+method+' · '+safe(state.data.scene)+' · '+(state.weather.source==='live'?'':'示例')+'体感 '+safe(state.weather.feels??state.weather.temp)+'°C</span>':'')+'</div>'+
      '<div class="ins-focus"><figure>'+reference+(e?credit(e)+votes(e):'')+'</figure><div class="ins-detail">'+
      '<span class="kicker">FROM YOUR WARDROBE</span><h2>'+(e?safe(e.styleName||styleTitle(e.style))+' · ':'')+'用我的衣橱搭配</h2>'+
      (e?'<p>'+safe([...grouped(t.colors),...grouped(t.silhouette)].filter(x=>x!=='未知').join(' · '))+'</p><p>材质（图像估计）：'+safe(grouped(t.material).join(' · ')||'待确认')+'</p><p>'+safe(t.relation||'')+'</p>':'')+
      (answer?.hints?'<p>参考图估计 · '+safe([...grouped(answer.hints.colors),answer.hints.top,answer.hints.bottom,answer.hints.shoe].filter(Boolean).join(' / ')||'未能确定单品')+'</p>':'')+
      '<div aria-live="polite">'+(searching?'<p>正在匹配衣橱与相似案例…</p>':lastError?'<p>'+safe(lastError)+'</p>'+btn('重新匹配','retry','','btn ghost'):
      (pieces.length?'<div class="ins-closet">'+pieces.map(i=>'<figure>'+piece(i)+'<figcaption>'+safe(i.name)+'</figcaption></figure>').join('')+'</div>'+
        '<p>'+safe(answer.choice.cue)+'</p>'+btn('试穿这套 →','fit','','btn')+
        (e?btn('将此风格用于今日穿搭','activate',ident(e.id),'btn ghost'):''):
        '<p>'+safe(answer?.gap||'当前没有合适的搭配，请检查衣橱或更换场合。')+'</p><a href="#closet">查看衣橱 →</a>'))+'</div>'+
      (related.length?'<h3>相似穿搭</h3><div class="ins-near">'+related.map(r=>btn(img(r),'open',ident(r.id)+' title="查看'+safe(styleTitle(r.style))+'"')).join('')+'</div>':'')+
      '</div></div>';
  }
  function paint(){
    if(!pageConnected()) return;
    const active=tab==='settings';
    original.hidden=!active;
    original.style.display=active?'':'none';
    if(blurb) blurb.textContent=active?headline:'选择喜欢的穿搭，看看自己的衣橱能搭出什么。';
    const favCount=Object.values(feedback()).filter(x=>x?.star).length;
    const marked=Object.keys(feedback()).length;
    panel.innerHTML='<div class="ins-top"><div class="ins-tabs">'+
      [['gallery','灵感图库'],['saved','我的收藏'+(favCount?' '+favCount:'')],['history','偏好记录'],['settings','风格设置']].map(([id,title])=>btn(title,'tab',ident(id)+' '+pressed(tab===id))).join('')+'</div>'+
      (!active&&loaded?'<div class="ins-source">'+(state.styleDraft?.photo?btn('用已上传的参考图查找','draft','','btn ghost'):'')+
       '<input hidden type="file" data-ins-file accept="image/jpeg,image/png,image/webp">'+btn('上传照片找相似','upload','','btn')+'</div>':'')+'</div>'+
      (active?'':!loaded?'<div class="ins-note" role="status">'+safe(failure||'正在载入穿搭案例…')+(failure?btn('重试','reload','','btn ghost'):'')+'</div>':
      (query?resultView():'<div class="ins-note">'+(tab==='history'?'轻点已选标记即可取消。收藏会稍微提高同类单品的排序，喜欢和不喜欢的作用更强。':
      (catalog.length+' 套灵感 · '+(catalog.filter(e=>e.region).length+' 套来自参考照片，其余为合成穿搭图 · ')+(ready?'支持本机图像检索':'图像索引准备中，优先按标签搭配')+(marked?' · 已根据 '+marked+' 条偏好调整推荐':' · 收藏和评价会影响今日推荐。')))+'</div>'+gallery()));
    const selector=panel.querySelector('[data-ins-file]');
    if(selector) selector.onchange=async()=>{
      if(!selector.files[0]) return;
      const token=++photoToken;
      try{
        const image=await imageFile(selector.files[0]);
        if(token===photoToken&&pageConnected()) open({image});
      }catch(e){notice(e.message);}
    };
  }
  function jump(){panel?.scrollIntoView({block:'start',behavior:'instant'});}
  function open(next){
    query=next;answer=null;lastError='';
    void search();
    jump();
  }
  function layerBonus(ref,item){
    if(!ref?.layerNames)return 0;
    const terms=ref.layerNames.flatMap(n=>[n,...(n.match(/衬衫|马甲|开衫|夹克|大衣|高领|围巾|卫衣|背心|长靴|牛仔裤|格纹|针织帽/g)||[])]);
    const text=item.name+' '+item.details;
    if(!terms.some(t=>text.includes(t)))return 0;
    const signature=(ref.title.match(/灰条纹开衫|燕麦长大衣|橄榄绿外套|酒红棒球夹克|宝蓝针织马甲|红格衬衫|巧克力棕毛衣|棕色格纹长裤|棕绿条纹开衫|蓝白条纹针织|白衬衫/g)||[]);
    const close=signature.some(t=>({
      灰条纹开衫:/灰.*条纹.*开衫/,燕麦长大衣:/燕麦.*大衣/,橄榄绿外套:/橄榄绿.*夹克/,酒红棒球夹克:/酒红.*棒球夹克/,
      宝蓝针织马甲:/宝蓝.*马甲/,红格衬衫:/红.*格.*衬衫/,巧克力棕毛衣:/巧克力.*针织/,棕色格纹长裤:/棕.*格.*裤/,
      棕绿条纹开衫:/棕.*条纹.*开衫/,蓝白条纹针织:/蓝白.*条纹.*针织/,白衬衫:/白.*衬衫/
    })[t].test(text));
    return (close?24:8)+(ref.traits?.colors?.some(c=>family(c)===family(item.color))?3:0);
  }
  function referenceBonus(hints,item){
    const text=[item.name,item.material,item.silhouette,item.pattern,item.details].join(' ');
    const slot=item.category,top=slot==='上装',bottom=slot==='下装';
    let score=0;
    const keyword=top?hints.top:bottom?hints.bottom:slot==='鞋履'?hints.shoe:'';
    if(keyword){
      const fits=keyword==='长裤'?/裤/.test(text)&&!/短裤/.test(text):
        keyword==='运动鞋'?/运动鞋|跑鞋|板鞋|帆布鞋/.test(text):text.includes(keyword);
      if(fits)score+=top||bottom?10:5;
    }
    const colors=grouped(hints.colors);
    if(top||bottom){
      const tone=family(colors[bottom&&colors.length>1?1:0]);
      if(tone&&family(item.color)===tone)score+=2.4;
      if(hints.relation==='上浅下深'||hints.relation==='上深下浅'){
        const dark=/黑|深|炭|藏青|靛/.test(item.color);
        if(dark===(bottom===(hints.relation==='上浅下深')))score+=1.5;
      }
    }
    return score;
  }
  async function search(){
    const request=++req;
    const ref=lookup.get(query.id),d=state.data,style=chooseStyle(ref);
    selectionKey=snapshot();
    searching=true;lastError='';paint();
    try{
    let hints=null;
    if(query.image){
      hints=await api('reference',{image:query.image},95000);
      if(req!==request)return;
    }
    const reference=ref?.traits;
    const descriptor=(ref?.title||'')+(reference?.relation||'');
    const catalogGuide=reference?{
      colors:reference.colors,
      top:descriptor.match(/衬衫|针织|背心|外套|夹克|西装|T恤|卫衣|吊带|翻领/)?.[0],
      bottom:descriptor.match(/裙|牛仔|短裤|阔腿|直筒|工装|束脚|微喇|长裤/)?.[0]
    }:null;
    const adjust=hints?i=>referenceBonus(hints,i):catalogGuide?i=>.55*referenceBonus(catalogGuide,i)+layerBonus(ref,i):null;
    const candidates=buildCandidates(d.items,style,d.scene,state.weather,d.profile.gender,d.profile.age,adjust).slice(0,12);
    const relevant=new Set(candidates.flatMap(c=>c.ids));
    const items=d.items.filter(i=>relevant.has(i.id)).map(({id,name,category,color,styles,material,silhouette,pattern,details,visualKey})=>
      ({id,name,category,color,styles,material,silhouette,pattern,details,visualKey}));
    const gap=candidates.length?'':wardrobeGap(d.items,style,d.scene,state.weather,d.profile.gender,d.profile.age);
    const payload={...query,...(ref?{style}:{}),candidates,items};
    const key=JSON.stringify(payload);
      const data=memo.get(key)||await api('similar',payload,95000);
      if(req!==request) return;
      if(!data||!Array.isArray(data.matches)||!Array.isArray(data.outfit)) throw Error('未收到有效匹配，请重试。');
      const choice=validChoice(data.outfit,candidates);
      if(data.outfit.length&&!choice)throw Error('搭配已过期，请重新匹配。');
      answer={matches:data.matches,choice,method:data.method,gap,hints};
      if(!query.image && !memo.has(key)){
        if(memo.size>=12) memo.delete(memo.keys().next().value);
        memo.set(key,data);
      }
    }catch(err){
      if(request===req) lastError=err.message||'暂时不能匹配，请稍后重试。';
    }finally{
      if(request===req){searching=false;paint();}
    }
  }
  function cancel(){req++;photoToken++;query=null;answer=null;searching=false;lastError='';}
  function eventHandler(event){
    const b=event.target.closest('[data-ins]');
    if(!b) return;
    const {ins,entry:id}=b.dataset;
    if(ins==='upload'){panel.querySelector('[data-ins-file]').click();return;}
    if(ins==='draft' && state.styleDraft?.photo){open({image:state.styleDraft.photo});return;}
    if(ins==='reload'){failure='';paint();void obtainCatalog();return;}
    if(ins==='open'){open({id});return;}
    if(ins==='retry'){void search();return;}
    if(ins==='back'){cancel();paint();jump();return;}
    if(ins==='tab'){cancel();tab=id;limit=12;paint();if(!loaded&&tab!=='settings')void obtainCatalog();return;}
    if(ins==='filter'){filter=id;limit=12;paint();return;}
    if(ins==='more'){limit+=12;paint();return;}
    if(ins==='fit'&&answer?.choice){
      if(selectionKey!==snapshot()){void search();notice('条件已变化，正在刷新搭配。');return;}
      startFit(answer.choice.ids.slice(),answer.choice.midId);return;
    }
    if(ins==='activate'){
      changeCondition('style',chooseStyle(lookup.get(id)));
      location.hash='today';return;
    }
    if(['star','like','skip'].includes(ins)){
      const e=lookup.get(id);
      if(!e) return;
      const updated={...feedback()},f=toggle(updated[id],ins,e);
      if(f) updated[id]=f;else delete updated[id];
      state.data.inspirationFeedback=updated;
      activeLocks.recommendation++;state.lookPending=false;
      save();refreshLooks();
      if(query) void search();else paint();
      notice('偏好已更新，今日推荐已重新排序。');
    }
  }
  function mount(active,main){
    if(active!=='style'){
      if(panel){cancel();panel=null;tab='gallery';}
      if(active==='today'){
        const heading=main.querySelector('.controls h2');
        if(heading&&!heading.querySelector('.ins-home')) heading.insertAdjacentHTML('beforeend','<a class="ins-home" href="#style">浏览灵感 →</a>');
      }
      return;
    }
    original=main.querySelector('.split');if(!original) return;
    blurb=main.querySelector('.page-head .subhead');headline=blurb?.textContent;
    panel=document.createElement('section');panel.className='inspiration';
    panel.setAttribute('aria-label','穿搭灵感');
    original.before(panel);panel.onclick=eventHandler;
    if(query&&selectionKey!==snapshot()) cancel();
    paint();
    if(!loaded&&tab!=='settings') void obtainCatalog();
  }
  global.Inspiration={mount,bonus};
})(globalThis);
