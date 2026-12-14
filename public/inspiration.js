/* Local gallery. Images stay in the same IndexedDB store as the wardrobe. */

(function(global){
  'use strict';
  const grouped = x => Array.isArray(x) ? x.filter(Boolean).map(String) : x ? [String(x)] : [];
  const terms = t => [...new Set([...grouped(t?.colors), ...grouped(t?.keywords),
    ...grouped(t?.silhouette), ...grouped(t?.material)].flatMap(s=>s.split(/[，、；,·/|\s]+/)).filter(s=>s.length && s.length<=16))].slice(0,14);
  // Accent families first, neutrals last, so 蓝白 reads as 蓝 and 米白 as 白.
  const families = {黑:/黑|墨色|炭/,红:/红|酒色|莓|枣/,棕:/棕|咖啡|咖|驼|卡其|褐|焦糖/,绿:/绿|橄榄|军绿/,
    蓝:/蓝|藏青|靛/,紫:/紫/,粉:/粉|樱|藕/,黄:/黄|姜|金/,灰:/灰|银/,白:/白|奶油|米白|奶白|米色|象牙|燕麦/};
  const family=s => Object.keys(families).find(k=>families[k].test(s||'')) || '';
  const accents = ['红','粉','黄','紫','绿'];
  const neutrals = ['黑','白','灰'];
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
  // A reference photo names its pieces in order (top, layer, bottom). Read the colour of each
  // piece on its own instead of treating the whole palette as one bag of tones.
  const slotNouns=/开衫|马甲|背心|毛衣|毛衫|针织衫|卫衣|大衣|外套|夹克|棉服|羽绒|西装|风衣|皮衣|衣|裤|裙|牛仔|鞋|靴|包|帽|围巾|腰带|领带|袜|手套/g;
  const slotRules=[[/开衫|马甲|背心|毛衣|毛衫|针织衫|卫衣/,'mid'],[/大衣|外套|夹克|棉服|羽绒|西装|风衣|皮衣/,'outer'],
    [/裤|裙|牛仔/,'bottom'],[/鞋|靴/,'shoe'],[/包|帽|围巾|腰带|领带|袜|手套|镜/,'acc'],
    [/衬衫|衬衣|高领|打底|长袖|短袖|T恤|POLO|上衣|内搭|府绸/,'base']];
  function slotOf(text){
    const s=String(text||'');
    for(const [re,slot] of slotRules) if(re.test(s)) return slot;
    return '';
  }
  function itemSlot(item,role){
    if(role==='base'||role==='mid') return role;
    const cat=item?.category;
    if(cat==='下装') return 'bottom';
    if(cat==='鞋履') return 'shoe';
    if(cat==='配饰') return 'acc';
    if(cat==='外套') return 'outer';
    return /开衫|马甲|背心|毛衣|毛衫/.test(item?.name||'')?'mid':'base';
  }
  function slotColors(ref){
    const out={};
    const text=[ref?.title,ref?.traits?.relation].filter(Boolean).join('与');
    for(const seg of text.split(/与|配|、|＋|\+|，|,|\//)){
      const slot=slotOf(seg);
      if(!slot||slot in out) continue;
      // 部位出现但没写颜色时记空串：部位算“有”，颜色不参与打分。
      out[slot]=family(seg.replace(slotNouns,''))||'';
    }
    return out;
  }
  function catalogGuide(ref){
    const reference=ref?.traits,descriptor=(ref?.title||'')+(reference?.relation||'');
    // 参考图的气质：街头/工装的参考不该被 romantic 单品顶掉，复古参考优先复古候选。
    const mood=/街头|工装|机能|棒球|帽衫|运动/.test(descriptor)?'street':
      /复古|格纹|灯芯绒|水洗|做旧|喇叭/.test(descriptor)?'retro':'';
    return {
      slots:slotColors(ref),
      colors:reference?.colors,
      mood:mood,
      top:descriptor.match(/衬衫|针织|背心|外套|夹克|西装|T恤|卫衣|吊带|翻领/)?.[0],
      bottom:descriptor.match(/裙|牛仔|短裤|阔腿|直筒|工装|束脚|微喇|长裤/)?.[0],
      relation:reference?.relation
    };
  }
  function layerBonus(ref,item,role){
    if(!ref?.layerNames)return 0;
    const terms=ref.layerNames.flatMap(n=>[n,...(n.match(/衬衫|马甲|开衫|夹克|大衣|高领|围巾|卫衣|背心|长靴|牛仔裤|格纹|针织帽/g)||[])]);
    const text=item.name+' '+item.details;
    if(!terms.some(t=>text.includes(t)))return 0;
    const signature=(ref.title.match(/灰条纹开衫|燕麦长大衣|橄榄绿外套|巧克力棕毛衣|棕色格纹长裤|棕绿条纹开衫|蓝白条纹针织|白衬衫/g)||[]);
    const close=signature.some(t=>({
      灰条纹开衫:/灰.*条纹.*开衫/,燕麦长大衣:/燕麦.*大衣/,橄榄绿外套:/橄榄绿.*夹克/,
      巧克力棕毛衣:/巧克力.*针织/,棕色格纹长裤:/棕.*格.*裤/,
      棕绿条纹开衫:/棕.*条纹.*开衫/,蓝白条纹针织:/蓝白.*条纹.*针织/,白衬衫:/白.*衬衫/
    })[t].test(text));
    const slots=slotColors(ref),slot=itemSlot(item,role);
    // 参考图没穿这个部位（例如只穿了衬衫和开衫、没穿外套）时，不给“同名单品”加分，
    // 否则任何带“衬衫”二字的外套都能蹭到分，把蓝灰黑的外套挤下去。
    if(!(slot in slots)) return close?24:0;
    const want=slots[slot];
    const got=family((item.color||'')+' '+(item.name||''));
    const tone=!want||!got?0:want===got?6:-2.5;
    return (close?24:8)+tone;
  }
  function referenceBonus(hints,item,role){
    const text=[item.name,item.material,item.silhouette,item.pattern,item.details].join(' ');
    const slot=item.category,top=slot==='上装',bottom=slot==='下装';
    let score=0;
    const keyword=top?hints.top:bottom?hints.bottom:slot==='鞋履'?hints.shoe:'';
    if(keyword){
      const fits=keyword==='长裤'?/裤/.test(text)&&!/短裤/.test(text):
        keyword==='运动鞋'?/运动鞋|跑鞋|板鞋|帆布鞋/.test(text):text.includes(keyword);
      if(fits)score+=top||bottom?10:5;
    }
    const want=hints.slots?.[itemSlot(item,role)];
    const got=family((item.color||'')+' '+(item.name||''));
    if(want&&got){
      score+=want===got?5:-2;
    }else if(top||bottom){
      const colors=grouped(hints.colors);
      const tone=family(colors[bottom&&colors.length>1?1:0]);
      if(tone&&family(item.color)===tone)score+=2.4;
    }
    if(hints.relation==='上浅下深'||hints.relation==='上深下浅'){
      const dark=/黑|深|炭|藏青|靛/.test(item.color);
      if(dark===(bottom===(hints.relation==='上浅下深')))score+=1.5;
    }
    return score;
  }
  // One entry point for the page and the tests: give the wardrobe the reference palette per slot.
  function catalogAdjust(ref){
    const guide=catalogGuide(ref);
    const slots=guide.slots||{};
    const wants=Object.values(slots);
    const accentFree=wants.length>0 && !wants.some(t=>accents.includes(t));
    const adjust=(item,role)=>{
      const bonus=.55*referenceBonus(guide,item,role)+layerBonus(ref,item,role);
      const tone=item.tone||family((item.color||'')+' '+(item.name||''));
      const want=slots[itemSlot(item,role)];
      const tags=(item.styles||item.tags||[]).join(' ');
      // 街头/复古参考里，纯 romantic 单品（不沾 street/americana/retro，2026-12-13 起对应 hiphop/vintage）气质明显跑偏，扣一档。
      const moodMiss=guide.mood && tags && !tags.includes(guide.mood) &&
        /romantic/.test(tags) && !/street|americana|retro|hiphop|vintage/.test(tags) && role!=='shoe';
      if(want&&tone) return bonus+(tone===want?2.5:neutrals.includes(tone)?-1:-3)+(moodMiss?-4:0);
      if(accentFree&&accents.includes(tone)) return bonus-2+(moodMiss?-4:0);
      return bonus+(moodMiss?-4:0);
    };
    adjust.slots=slots;
    adjust.accentFree=accentFree;
    return adjust;
  }
  if(typeof module!=='undefined' && module.exports){
    module.exports={preferenceScore,toggle,validChoice,slotColors,catalogGuide,layerBonus,referenceBonus,catalogAdjust,itemSlot,slotOf,family};return;
  }
  let catalog=[],lookup=new Map();
  let tab='gallery',filter='all',limit=12,panel,original,blurb,headline;
  let photoToken=0;

  const feedback=()=>state.data.inspirationFeedback || {};
  const getVote=id=>feedback()[id]||{};
  const bonus=item=>preferenceScore(item,feedback());
  function pageConnected(){return !!panel?.isConnected;}

  function chooseStyle(entry){
    return entry && styles.some(s=>s.id===entry.style)?entry.style:state.data.style;
  }

  const btn=(label,act,attr='',klass='')=>'<button type="button" class="'+klass+'" data-ins="'+act+'" '+attr+'>'+label+'</button>';
  const pressed=flag=>'aria-pressed="'+!!flag+'"';
  const ident=id=>'data-entry="'+safe(id)+'"';
  const img=(entry,attribute="")=>{

    return '<img src="'+safe(entry.src)+'" alt="'+safe(styleTitle(entry.style)+'搭配示例')+'" '+attribute+'>';
  };
  const credit=e=>btn('移除图片','remove',ident(e.id),'ins-credit');

  function votes(e){
    const v=getVote(e.id),id=ident(e.id);
    return '<div class="ins-votes">'+[['star',v.star?'已收藏':'收藏',v.star],['like','喜欢',v.vote===1],['skip','不喜欢',v.vote===-1]]
      .map(([act,title,on])=>btn(title,act,id+' '+pressed(on)+' aria-label="'+safe(title+' · '+styleTitle(e.style))+'"')).join('')+'</div>';
  }
  function card(e){
    const id=ident(e.id);
    return '<article class="ins-card">'+btn(img(e,'loading="lazy" decoding="async"')+
      '<span>'+safe(e.styleName||styleTitle(e.style))+' <em>用衣橱搭配 →</em></span>','activate',id,'ins-open')+
      votes(e)+credit(e)+'</article>';
  }
  function gallery(){
    const rows=tab==='saved'?catalog.filter(e=>getVote(e.id).star):tab==='history'?
      catalog.filter(e=>!!feedback()[e.id]):filter==='all'?catalog:filter==='layer'?catalog.filter(e=>e.layered):catalog.filter(e=>e.style===filter);
    const mix=rows;
    const positive=mix.filter(e=>getVote(e.id).vote!==-1),negative=mix.filter(e=>getVote(e.id).vote===-1);
    const cards=tab==='gallery'?[...positive,...negative]:mix;
    return (tab==='gallery'?'<div class="ins-filters">'+[['all','全部'],...styles.map(s=>[s.id,s.name])]
      .map(([id,name])=>btn(safe(name),'filter',ident(id)+' '+pressed(filter===id))).join('')+'</div>':'')+
      (cards.length?'<div class="ins-grid">'+cards.slice(0,limit).map(card).join('')+'</div>':
        '<p class="ins-note">'+(tab==='saved'?'点击案例下方的「收藏」，即可在这里回看。':tab==='history'?'还没有标记过任何案例。':'这个风格暂时没有案例。')+'</p>')+
      (cards.length>limit?btn('查看更多 · '+limit+' / '+cards.length,'more','','btn ghost ins-more'):'');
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
      (!active?'<div class="ins-source"><select aria-label="上传图片所属风格" data-ins-style>'+styles.map(s=>'<option value="'+safe(s.id)+'" '+(s.id===filter?'selected':'')+'>'+safe(s.name)+'</option>').join('')+'</select>'+
      '<input type="text" maxlength="65" data-ins-note placeholder="描述衣物，如奶白开衫、牛仔裤" aria-label="穿搭描述">'+
      '<input hidden type="file" data-ins-file accept="image/jpeg,image/png,image/webp">'+btn('添加灵感','upload','','btn')+'</div>':'')+'</div>'+
      (active?'':'<div class="ins-note">选择风格并填写可选描述，上传有权使用的照片。图片存于本机，按风格和描述匹配衣橱。收藏和评价会影响排序。</div>'+gallery());

    const selector=panel.querySelector('[data-ins-file]');
    if(selector) selector.onchange=async()=>{
      if(!selector.files[0]) return;
      const token=++photoToken;
      try{
        const image=await imageFile(selector.files[0]);
        if(token!==photoToken||!pageConnected())return;
        const style=panel.querySelector('[data-ins-style]').value;
        const note=panel.querySelector('[data-ins-note]').value.trim();
        const entry={id:newId(),src:image,style,title:note||styleTitle(style),traits:{keywords:note,relation:note},layerNames:note.split(/[，、,]/).filter(Boolean)};
        catalog.unshift(entry);lookup.set(entry.id,entry);
        state.data.gallery=catalog;save();tab='gallery';filter='all';paint();
      }catch(e){notice(e.message);}
    };
  }
  function cancel(){photoToken++;}

  function eventHandler(event){
    const b=event.target.closest('[data-ins]');
    if(!b) return;
    const {ins,entry:id}=b.dataset;
    if(ins==='upload'){panel.querySelector('[data-ins-file]').click();return;}
    if(ins==='remove'){
      if(!confirm('从本机灵感图库中移除该照片和相关偏好？'))return;
      catalog=state.data.gallery=catalog.filter(e=>e.id!==id);lookup.delete(id);
      if(state.data.lookReference?.id===id)state.data.lookReference=null;
      if(state.data.inspirationFeedback)delete state.data.inspirationFeedback[id];
      activeLocks.recommendation++;state.lookPending=false;save();refreshLooks();paint();return;
    }

    if(ins==='tab'){cancel();tab=id;limit=12;paint();return;}
    if(ins==='filter'){filter=id;limit=12;paint();return;}
    if(ins==='more'){limit+=12;paint();return;}

    if(ins==='activate'){
      const entry=lookup.get(id);
      if(!entry)return;
      const style=chooseStyle(entry);
      changeCondition('style',style,{id:entry.id,style,title:entry.title||entry.traits?.relation||styleTitle(style),
        src:entry.src,region:entry.region,sourceNumber:entry.sourceNumber,layerNames:entry.layerNames,traits:entry.traits});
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
      paint();
      notice('偏好已更新，今日推荐已重新排序。');
    }
  }
  function mount(active,main){
    if(active!=='style'){
      if(panel){cancel();panel=null;tab='gallery';}
      if(active==='today'){
        const heading=main.querySelector('.controls h2');
        const ref=activeInspiration();
        if(heading && ref && !main.querySelector('.ins-current')){
          heading.insertAdjacentHTML('afterend','<div class="ins-current"><span>参考搭配　'+safe(ref.title)+'</span><button type="button">取消参考</button></div>');
          main.querySelector('.ins-current button').onclick=()=>changeCondition('style',state.data.style);
        }
        if(heading&&!heading.querySelector('.ins-home')) heading.insertAdjacentHTML('beforeend','<a class="ins-home" href="#style">浏览灵感 →</a>');
      }
      return;
    }
    original=main.querySelector('.split');if(!original) return;
    blurb=main.querySelector('.page-head .subhead');headline=blurb?.textContent;
    panel=document.createElement('section');panel.className='inspiration';
    panel.setAttribute('aria-label','穿搭灵感');
    original.before(panel);panel.onclick=eventHandler;
    catalog=state.data.gallery||[];
    lookup=new Map(catalog.map(e=>[e.id,e]));
    paint();

  }
  global.Inspiration={mount,bonus,catalogAdjust};
})(globalThis);