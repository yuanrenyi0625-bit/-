(function (root) {
  'use strict';

  function describe(item) {
    if (!item || typeof item.name !== 'string' || !item.name.trim()) return null;
    const text = [item.name, item.details, item.length, item.material, item.silhouette].filter(Boolean).join(' ');
    return {name:item.name.trim(), text, is:pattern=>pattern.test(text)};
  }

  function outfit(slots) {
    slots = slots || {};
    return {
      top:describe(slots.上装), mid:describe(slots.中层), outer:describe(slots.外套),
      bottom:describe(slots.下装), shoes:describe(slots.鞋履), accessory:describe(slots.配饰)
    };
  }

  function isCasualCampus(context) {
    return /^(清爽学院|campus)$/.test(context?.style || '')
      && /^(日常上课|周末出游|看展逛店|日常|)$/.test(context.scene || '');
  }

  function campusHem(top, mid, bottom, state) {
    if (!state.campus || !bottom?.is(/裤/) || !bottom.is(/阔腿|宽腿|宽松|直筒|垂感/)
        || top.is(/短款|及腰|露脐|腰上|连衣裙|连体裤|超长/)) return '';
    if (!mid && top.is(/条纹|polo|橄榄球衫/i) && top.is(/宽松|落肩|廓形|polo|橄榄球衫/i)) {
      return '前后衣摆都留在裤腰外，两侧自然垂落，保留腰间松量';
    }
    if (mid?.is(/条纹|polo|橄榄球衫/i) && !mid.is(/长款|开衫|外套|马甲|背心/)
        && top.is(/T恤|打底衫|衬衫/i) && !top.is(/厚|加绒|收口/)) {
      return '衣摆留在裤腰外，若内搭比中层长，仅在中层下缘露出一小截内搭';
    }
    return '';
  }

  function weather(context) {
    context = context || {};
    const temp = context.temp == null || context.temp === '' ? NaN : Number(context.temp);
    return {
      campus:isCasualCampus(context),
      cold:Number.isFinite(temp) && temp <= 12,
      warm:Number.isFinite(temp) && temp >= 20,
      wet:context.rain === true || Number(context.rain) >= 50,
      formal:/正式|汇报|答辩|面试|通勤|商务|会议|formal/i.test([context.scene,context.style].join(' ')),
      casual:/复古|街头|美式|americana|street|retro/i.test(context.style || '')
    };
  }

  function neckline(piece) {
    if (piece.is(/高领|半高领/)) return '领口顺着颈部整理平整';
    if (piece.is(/飘带/)) return '领口系松结，两端自然垂下';
    if (piece.is(/连帽|帽衫/)) return '帽子从后领抽出平铺在背后';
    if (piece.is(/衬衫|翻领|polo/i)) return '翻领整理平整，领口保持收拢';
    return '';
  }

  function shirtCollar(piece, over) {
    return piece && over && piece.is(/衬衫/)
      && !piece.is(/飘带|高领|半高领|立领|无领|圆领|方领/)
      && !over.is(/高领|半高领|立领|连帽|帽衫/)
      ? '将「' + piece.name + '」两侧领尖翻出，平压在「' + over.name + '」领口上' : '';
  }

  function sleeves(piece, state) {
    if (piece.is(/无袖|短袖|背心|马甲/)) return '';
    if (piece.is(/长袖|衬衫|卫衣|开衫|外套|夹克|风衣|大衣|羽绒|西装|袖口/)) {
      if (state.warm && !state.wet && !state.formal && piece.is(/衬衫/) && !piece.is(/泡泡袖|灯笼袖/)) {
        return '长袖袖口可向上翻一折';
      }
      return '袖口顺平，保持原长';
    }
    return '';
  }

  function hasZip(piece) {
    return piece.is(/拉链|拉锁/) && !piece.is(/无拉链/);
  }

  function hasButtons(piece) {
    return !piece.is(/无扣|无纽扣|套头/) && piece.is(/牛角扣|排扣|按扣|纽扣|门襟有扣|开衫|衬衫/);
  }

  function coversChest(piece) {
    return piece && !piece.is(/露脐|深V|深领|低领|无扣开衫|无纽扣开衫/i);
  }

  function closure(piece, under, state, outer) {
    const zip = hasZip(piece);
    const buttons = hasButtons(piece);
    if (!under) {
      if (piece.is(/套头|背心|马甲/) && !zip && !buttons) return '套好并理平肩部和领口';
      if (zip) return '拉链拉合至领下';
      if (buttons) return '扣好前襟，领口保持收拢';
      return outer ? '穿妥后保持前胸覆盖' : '';
    }
    if (state.cold || (outer && state.wet)) {
      if (zip) return '拉链拉合至领下';
      if (buttons) return '扣好前襟';
      if (piece.is(/套头|背心|马甲/)) return '直接套在内层外';
      return '前襟并拢，挡住风口';
    }
    if (piece.is(/西装/) && state.formal && buttons) {
      if (piece.is(/双排扣/)) return '按原有扣位扣好前襟';
      return '站立时扣上方主扣';
    }
    if (!state.formal && outer && (zip || buttons) && !piece.is(/套头/)) {
      return '敞开前襟，露出内搭正面，保留外层原有袖型';
    }
    if (!outer && buttons) return '扣住前襟中部，露出内层领口';
    if (piece.is(/套头|背心|马甲/)) return '直接套在内层外';
    return outer ? '理顺前襟与内层衣摆' : '';
  }

  function tuckable(top) {
    return !top.is(/连衣裙|连体裤|针织长裙|短款|及腰|露脐|腰上|厚|加绒|羊毛|绗缝|卫衣|毛衣|连帽|蓬松|下摆收口|罗纹下摆/)
      && top.is(/衬衫|棉|雪纺|真丝|针织|T恤/i);
  }

  const hemActions = {
    全扎:'将整圈衣摆扎入下装，沿腰线抚平',
    半扎:'把正前方一小段衣摆扎进腰头，两侧和后摆自然放下',
    放下:'衣摆平整地放在下装外'
  };

  function hem(top, bottom, layered, state) {
    if (!bottom || top.is(/连衣裙|连体裤|针织长裙/)) return '';
    if (top.is(/短款|及腰|露脐|腰上/)) return '衣摆自然放下，腰部保持覆盖';
    if (top.is(/厚|加绒|羊毛|绗缝|卫衣|毛衣|连帽|蓬松|下摆收口|罗纹下摆/)) {
      return '衣摆放在下装外，顺平腰胯处的褶皱';
    }
    const soft = tuckable(top);
    if (soft && (state.formal || (bottom.is(/高腰/) && !top.is(/宽松|廓形|超长/)))) {
      return hemActions.全扎;
    }
    if (soft && !layered && (state.casual || top.is(/宽松|廓形/)) && bottom.is(/裤|裙/)) {
      return hemActions.半扎;
    }
    return hemActions.放下;
  }

  function lower(bottom, shoes, state) {
    if (bottom.is(/半裙|裙/)) return '把腰头穿平，裙摆自然垂落';
    if (bottom.is(/短裤|七分|九分/)) return '裤脚顺平，保持原有长度';
    if (bottom.is(/束脚|罗纹收口|缩口|松紧脚/)) return '整理裤脚收口，让两侧落在同一高度';
    if (shoes?.is(/靴/) && state.cold && bottom.is(/窄脚|小脚|修身|紧身/)) {
      return '窄裤脚顺进靴口，抚平小腿处的堆褶';
    }
    if (bottom.is(/牛仔|工装/) && bottom.is(/直筒|窄脚/) && state.wet) {
      return '如果裤脚扫地，将裤脚各向外翻一折';
    }
    if (bottom.is(/阔腿|微喇|西裤|垂感|长款/)) return '保持裤脚直落，走动时让裤边离地';
    return '将腰头和裤脚理平';
  }

  function footwear(shoes, state) {
    if (/玛丽珍|一字带/.test(shoes.name)) return '理平脚背横带，保留原有鞋面装饰';
    if (/搭扣.*靴/.test(shoes.name)) return '理顺靴筒，保持侧面搭扣贴合';
    if (shoes.is(/系带|帆布鞋|跑鞋|小白鞋/)) return '系紧鞋带，并把鞋带尾收在鞋面上';
    if (shoes.is(/玛丽珍|一字带|搭扣|踝带/)) return '扣好鞋带扣，调到脚背贴合的位置';
    if (shoes.is(/靴/)) return state.wet ? '整理靴口，走动时让鞋底踩实' : '整理靴口，穿稳后跟';
    if (shoes.is(/乐福|便士/)) return '把脚跟完全穿进鞋内，理正鞋面';
    return '穿稳后跟，确认走动时鞋口贴合';
  }

  function accessoryWear(accessory, outer, state) {
    if (accessory.is(/围巾|丝巾/)) {
      if (state.cold && outer) return '绕颈一圈，将两端收进外层前襟';
      return '绕颈松系一圈，把两端整理到胸前';
    }
    if (accessory.is(/棒球帽|贝雷帽|渔夫帽|帽子|毛线帽/)) {
      return accessory.is(/帽檐|棒球帽|渔夫帽/) ? '帽檐朝前戴正' : '戴稳帽身，整理前缘';
    }
    if (accessory.is(/斜挎|斜背/)) return '斜挎在外层之外，包身落在侧胯附近';
    if (accessory.is(/腋下包|单肩|肩背/)) return '背在一侧肩上，包身靠近身体';
    if (accessory.is(/双肩|书包/)) return '两条肩带一起背，包身贴住后背';
    if (accessory.is(/手提|手拎|托特|手拿包/)) return '手提在身体一侧';
    if (accessory.is(/腰带|皮带/)) return '沿腰线扣好，将余端贴平';
    return '整理到舒适、方便活动的位置';
  }

  function readChoices(input) {
    if (typeof input === 'string') {
      const json = input.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
      if (!json.startsWith('{')) return {};
      try { input = JSON.parse(json); }
      catch { return {}; }
    }
    return input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  }

  function actionFor(choice, piece) {
    return piece && choice?.item === piece.name && typeof choice.action === 'string' ? choice.action : '';
  }

  function hemChoice(action, top, bottom, state) {
    if (!top || !bottom || !tuckable(top) || !bottom.is(/裤|裙/)) return '';
    if (action === '全扎' && !top.is(/超长|拖地/)) return hemActions.全扎;
    if (action === '半扎' && !state.formal) return hemActions.半扎;
    if (action === '放下' && (!state.formal || !top.is(/衬衫/))) return hemActions.放下;
    return '';
  }

  function closureChoice(action, piece, under, state, outer) {
    if (!piece) return '';
    if (action === '拉合' && hasZip(piece)) return '拉链拉合至领下';
    if (action === '扣好' && hasButtons(piece)) {
      if (state.formal && piece.is(/西装/) && !piece.is(/双排扣/)) return '站立时扣上方主扣';
      return '扣好前襟';
    }
    if (!coversChest(under) || state.cold || (outer && state.wet)) return '';
    if (action === '扣中间' && !outer && hasButtons(piece)) return '扣住前襟中部，露出内层领口';
    if (action === '敞开' && !state.formal && (hasButtons(piece) || hasZip(piece))) {
      return '敞开前襟，露出内搭正面，保留外层原有袖型';
    }
    return '';
  }

  function build(slots, context) {
    return render(slots, context, {});
  }

  function render(slots, context, choices) {
    const {top,mid,outer,bottom,shoes,accessory} = outfit(slots);
    const state = weather(context);
    const steps = [];
    const add = (item, prefix, ...actions) => {
      steps.push([prefix + '「' + item.name + '」', ...new Set(actions.filter(Boolean).flatMap(action=>action.split('，')))].join('，'));
    };
    if (top) {
      const opens = top.is(/衬衫|开衫|拉链|排扣|按扣|纽扣/);
      add(top, '先穿', opens && closure(top, false, state, false),
        campusHem(top, mid, bottom, state) || hemChoice(actionFor(choices.hem, top), top, bottom, state) || hem(top, bottom, mid || outer, state),
        neckline(top), sleeves(top, {...state,warm:state.warm && !mid && !outer}));
    }
    const inner = top || mid;
    const outerClosure = outer && (closureChoice(actionFor(choices.outerClosure, outer), outer, inner, state, true) || closure(outer, coversChest(inner), state, true));
    // A closed high neckline can conceal the middle layer and its collar.
    const middleVisible = !outer || (!outer.is(/高领|半高领|立领|连帽|帽衫/) && !/拉链拉合至领下/.test(outerClosure));
    if (mid) add(mid, top ? '外面叠穿' : '先穿',
      closureChoice(actionFor(choices.middleClosure, mid), mid, top, state, false) || closure(mid, coversChest(top), state, false),
      neckline(mid), sleeves(mid, {...state,warm:false}), middleVisible && shirtCollar(top, mid));
    if (outer) {
      add(outer, inner ? '最外层穿' : '穿', outerClosure,
        neckline(outer), sleeves(outer, {...state,warm:false}),
        !/拉链拉合至领下/.test(outerClosure) && shirtCollar(mid || top, outer));
    }
    if (bottom) add(bottom, '下装穿', lower(bottom, shoes, state));
    if (shoes) add(shoes, '鞋穿', footwear(shoes, state));
    if (accessory) add(accessory, '最后用', accessoryWear(accessory, outer, state));
    return steps.length ? steps.join('；') + '。' : '待选好衣物后生成具体穿法。';
  }

  // Apply validated model choices in place, then preserve compatible finishing details from legacy text.
  function merge(slots, context, modelText) {
    const base = render(slots, context, readChoices(modelText));
    if (typeof modelText !== 'string') return base;
    const {top,mid,outer,bottom,shoes,accessory} = outfit(slots);
    const permitted = new Set();
    const allow = (item, pattern, actions) => {
      if (!item?.is(pattern)) return;
      for (const action of actions) {
        permitted.add(item.name + action);
        permitted.add('把' + item.name + action);
        permitted.add('「' + item.name + '」' + action);
        permitted.add('把「' + item.name + '」' + action);
      }
    };
    for (const upper of [top, mid, outer]) {
      if (!upper?.is(/飘带|高领|半高领|立领|无领|圆领|方领/)) {
        allow(upper, /翻领|衬衫|polo/i, ['的左右领尖整理对称']);
      }
      if (!upper?.is(/无袖|短袖|背心|马甲/)) {
        allow(upper, /长袖|衬衫|开衫|夹克|大衣|风衣|袖口/, ['的袖口整理到左右同高']);
      }
    }
    allow(bottom, /西裤|压褶|裤线|中缝/, ['的裤线沿原有折线理顺']);
    allow(shoes, /系带|帆布鞋|跑鞋|小白鞋/, ['的两侧鞋带收成一样长']);
    allow(accessory, /斜挎|斜背|肩背|单肩|双肩|书包|肩带|腋下包/, ['的肩带理顺']);
    const accepted = modelText.split(/[。！？；;!?\n]+/).map(line=>line.trim())
      .filter(line=>permitted.has(line));
    const additions = [...new Set(accepted)].slice(0, 2);
    return additions.length ? base + additions.join('；') + '。' : base;
  }

  const WearPlan = {build, merge, isCasualCampus};
  if (typeof module === 'object' && module.exports) module.exports = WearPlan;
  else root.WearPlan = WearPlan;
})(globalThis);
