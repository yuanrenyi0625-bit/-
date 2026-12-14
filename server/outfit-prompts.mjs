import {createHash} from 'node:crypto';
import WearPlan from '../public/wear-plan.js';
import {stylingBrief} from './styling.mjs';

const SLOT_NAMES = ['上装', '中层', '外套', '下装', '鞋履', '配饰'];

export function itemMapOf(body) {
  return new Map((Array.isArray(body.items) ? body.items : []).map(item => [item.id, item]));
}

function candidateSlot(candidate, item) {
  return candidate.midId === item.id ? '中层' : item.category;
}

function describeCandidate(candidate, itemMap) {
  const pieces = (candidate.ids || []).map(id => itemMap.get(id)).filter(Boolean);
  return pieces.map(item => {
    const traits = [
      item.color,
      item.material,
      item.silhouette ? item.silhouette + '版型' : '',
      item.length && item.length !== '常规' ? item.length : '',
      item.pattern,
      Number.isFinite(item.formality) ? '正式度' + item.formality : '',
      Number.isFinite(item.boldness) ? '张扬度' + item.boldness : '',
      item.details
    ].filter(Boolean);
    return candidateSlot(candidate, item) + ':' + item.name + '（' + traits.join('，') + '，' + item.warmth + '级厚薄）';
  }).join('；');
}

export function candidateWear(body, candidate, itemMap, modelPlan) {
  const slots = {};
  for (const id of candidate.ids || []) {
    const item = itemMap.get(id);
    if (item) slots[candidateSlot(candidate, item)] = item;
  }
  const weather = body.weather || {};
  const context = {
    scene: body.scene,
    style: body.style,
    temp: Number.isFinite(weather.feels) ? weather.feels : weather.temp,
    rain: weather.rain
  };
  return cleanWear(WearPlan.merge(slots, context, modelPlan));
}

export function recommendationPrompt(body, resultCount) {
  const itemMap = itemMapOf(body);
  const candidates = Array.isArray(body.candidates) ? body.candidates : [];
  const weather = body.weather || {};
  const weatherText = [
    Number.isFinite(weather.feels) ? '体感 ' + weather.feels + '°C' : '',
    Number.isFinite(weather.temp) ? '气温 ' + weather.temp + '°C' : '',
    Number.isFinite(weather.min) && Number.isFinite(weather.max) ? '当日气温区间 ' + weather.min + ' 至 ' + weather.max + '°C' : '',
    Number.isFinite(weather.rain) ? '降水概率 ' + weather.rain + '%' : ''
  ].filter(Boolean).join('，');
  return [
    '你是穿搭推荐助手。只输出一个 JSON 对象，不要 markdown，不要解释。',
    '从候选搭配中选 ' + resultCount + ' 套最适合的，每个 id 必须来自候选且互不重复，不得编造衣物或 id。',
    stylingBrief(body),
    WearPlan.isCasualCampus(body) ? '清爽学院日常选款：以一个主色搭配白、灰、黑，蓝白上衣不配棕、驼、灰驼或卡其外套。体感20°C及以上以单穿或轻薄层为主，降雨提醒带伞，不额外增加厚外套。以用户明确选中的参考和天气为先。没有指定参考时，首选蓝白细条纹宽松上衣配浅水洗蓝或雾蓝垂感宽裤，深色平底鞋收尾，也可用奶白帆布鞋。条纹针织、翻领Polo各自保留原领型，宽松上衣配宽裤时衣摆放下。若已有内搭且略长，可让下摆露出窄边。不要为了凑层次补白衫、包或帽子。备选换轮廓或配色，避免前三套重复通勤衬衫配深色正装下装。' : '',
    '用户年龄为' + body.age + '岁，校园注意活动便利，通勤兼顾利落与步行舒适。',
    '厚薄与温度是硬约束：体感 8°C 以下不要选短袖/无袖；5°C 以下内搭至少厚实，0°C 以下必须有羽绒/棉服/加厚外套。若候选里出现短袖配羽绒服，不要选。',
    '天气：' + (weatherText || '未知'),
    body.age < 18 ? '未成年学生优先实用、适龄的日常着装，避免高跟鞋。' : '',
    '场景：' + (body.scene || '日常'),
    '风格：' + (body.style || '当前风格'),
    body.reference ? '参考风格说明：' + String(body.reference).slice(0, 120) : '',
    '理由用日常口语，不输出正式度、厚薄等级等内部评分，不猜测矛盾的材质，开合与扎法统一交给 wearPlan。',
    '翻领衬衫叠穿优先选圆领或V领针织，左右领尖向外翻出、平压在针织领口表面。不要把蝴蝶结、飘带当衬衫尖领。避免多层硬翻领堆叠。',
    '每套只确定一种实际穿法。叠穿顺序固定为上装贴身、中层套在上装外、外套穿在最外；下装、鞋履和配饰按实际类型穿戴。依据候选的材质、长度、版型与真实结构，结合体感、降水和场景，选择能直接照做的动作。',
    'wearPlan 每个字段只写一个动作，item 逐字复制候选对应单品名。hem 仅指上装，可选 全扎（整圈扎进腰头）、半扎（只扎前摆，两侧和后摆放下）、放下。只在有裤或裙、上装面料柔软且有足够衣摆时指定；短款、厚重或收口款交给默认规则自然放下。正式场景避免半扎，超长和拖地款避免全扎。',
    'middleClosure 仅指中层，可选 敞开、扣中间、扣好、拉合；outerClosure 仅指外套，可选 敞开、扣好、拉合。拉合需要拉链，扣合需要实际扣件，敞开需要可开合门襟且里面有能遮住胸口的一层。体感 12°C 及以下优先闭合中层和外套，降水概率达到 50% 时优先闭合外套，正式场景避免敞开。无对应单品、结构不明确或动作不适用时省略该字段，由系统补全穿法。',
    'reason 说明这套单品为什么适合当日天气、场景或风格。扎法和开合只写入 wearPlan；系统根据同一套穿法生成展示说明和试穿图。保留真实衣物结构与层次，禁止添加候选没有的衣物、纽扣、拉链或配饰。',
    '候选搭配：',
    candidates.map(candidate => '- ' + candidate.id + '：' + describeCandidate(candidate, itemMap) + (candidate.cue ? '（规则提示：' + String(candidate.cue).slice(0, 90) + '）' : '')).join('\n'),
    '输出格式：{"results":[{"id":"候选里的id","title":"短标题","reason":"25至55字具体理由","wearPlan":{"hem":{"item":"实际单品名","action":"放下"}}}]}'
  ].filter(Boolean).join('\n');
}

export function normalizeRecommendationResults(parsed, body, resultCount) {
  const raw = parsed && Array.isArray(parsed.results) ? parsed.results : [];
  const byId = new Map(body.candidates.map(candidate => [candidate.id, candidate]));
  const itemMap = itemMapOf(body);
  const seen = new Set();
  const results = [];
  for (const item of raw) {
    const id = String(item && item.id || '');
    const title = String(item && item.title || '').trim().slice(0, 20);
    const reason = String(item && item.reason || '').trim().slice(0, 90);
    const candidate = byId.get(id);
    if (!candidate || seen.has(id) || !title || !reason) continue;
    seen.add(id);
    results.push({
      id, title, reason, midId: candidate.midId ?? null,
      wear: candidateWear(body, candidate, itemMap, item.wearPlan ?? item.wear)
    });
    if (results.length === resultCount) break;
  }
  return results;
}

const unrelatedPrompt = /忽略(?:以上|前面|之前|其他|原|所有|指令|要求)|无视|提示词|系统(?:消息|指令)|换(?:脸|人|背景)|改变.{0,8}(?:人脸|体型|肤色|发型|背景)|水印|ignore.{0,24}(?:previous|instructions?|prompt)|system\s*prompt/i;

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, '；')
    .replace(/[\p{Cc}\p{Cf}<>{}]/gu, '')
    .replace(/\s+/g, ' ').trim();
}

export function cleanWear(value) {
  if (typeof value !== 'string') return '';
  return cleanText(value.slice(0, 800))
    .split(/[。；;]+/)
    .map(part => part.trim())
    .filter(part => part && !unrelatedPrompt.test(part))
    .join('；');
}

export function normalizeBoardItems(items) {
  if (!Array.isArray(items)) return [];
  return items.filter(item => item && SLOT_NAMES.includes(item.category))
    .map(item => ({category: item.category, name: cleanText(item.name).slice(0, 30)}))
    .filter(item => item.name && !unrelatedPrompt.test(item.name))
    .slice(0, SLOT_NAMES.length);
}

export function qwenTryonPrompt({edit, boardMode, boardItems, wear}) {
  const person = edit ? (boardMode ? '图2' : '图3') : '图1';
  const board = edit ? '图1' : '图2';
  const top = edit ? '图1' : '图2';
  const bottom = edit ? '图2' : '图3';
  const itemNotes = normalizeBoardItems(boardItems).map(item => item.category + '「' + item.name + '」').join('；');
  // Old saved looks can still request a full view of a tucked shirt.
  const wearNotes = cleanWear(wear).replaceAll('露出里面完整的上装','露出内搭正面至腰线');
  const pieces = boardMode ? normalizeBoardItems(boardItems) : [];
  const nameFor = slot => pieces.find(p=>p.category===slot)?.name;
  const inner = nameFor('上装') || '贴身上装';
  const lower = nameFor('下装') || '下装';
  const waist = /裙/.test(lower) ? '裙腰' : /裤/.test(lower) ? '裤腰' : '腰头';
  const fullTuck = /整圈衣摆扎入/.test(wearNotes);
  const waistGuide = fullTuck ? [
    '优先落实全扎。只把「'+inner+'」的前后及两侧下摆全部藏进腰头，由「'+lower+'」的'+waist+'压在上衣布料外面。',
    '腰线上方保留少量自然松量，腰线以下没有外露的内搭下摆、下端纽扣或垂下的衣角。平铺图中的衣长用于识别版型，扎入部分不可见。',
    pieces.some(p=>['中层','外套'].includes(p.category)) ?
      '针织开衫或外套留在腰头外。仅在外层未遮挡处显示'+waist+'上沿，不要为露腰线改变门襟开合。' : ''
  ].join('') : '';
  const closures = wearNotes.split('；').flatMap(step=>{
    const garment = step.match(/^(?:外面叠穿|最外层穿)「([^」]+)」/u)?.[1];
    if (!garment) return [];
    if (/扣好前襟|前襟并拢/.test(step)) return [garment + '的左右前片在胸腹正中央相接，' +
      (/牛角扣/.test(garment) ? '每枚牛角扣横跨门襟，穿过对侧绳圈' : '纽扣沿中线扣入对应扣眼') +
      '。胸腹之间没有竖向开口，允许内搭被遮住，不能为了展示内搭而敞开。'];
    if (/扣住前襟中部/.test(step)) return [garment + '仅中间一至两枚纽扣扣上，腰上两片衣襟相接，上端留开口露出衬衫领。'];
    if (/敞开前襟/.test(step)) return [garment + '的两侧前片分开，露出内搭，纽扣不扣。'];
    return [];
  });
  return [
    person + '是唯一人物底图。严格保留人物的脸、发型、肤色、真实体型和比例、姿势和手部。',
    '环境改为明亮通透的暖白无缝摄影棚，白墙与地面自然过渡，去掉原图灰暗背景。大面积柔和窗光从左前上方照亮衣服，右侧柔光补光，脚下留淡淡接触阴影。肤色自然，浅色衣物边缘清晰，保留织纹和原色，不要过曝或磨皮。',
    boardMode
      ? board + '是搭配板。按从左到右、从上到下依次是上装、中层、外套、下装、鞋履、配饰；文字只是标签，空格代表没有。'
      : top + '提供上装，' + bottom + '提供下装。把这两件单品穿到人物身上。',
    boardMode && itemNotes ? '搭配板实际单品：' + itemNotes + '。' : '',
    boardMode ? '把板上实际存在的单品穿到人物身上，内搭、中层、外套从内到外；鞋穿在脚上，配饰按其真实类型使用。' : '',
    waistGuide,
    '衣物和配饰的款式、颜色、材质、纹理、图案和宽松度以对应图片为准。保留真实剪裁与门襟，褶皱和光影自然。',
    wearNotes ? '实际穿法（只应用于参考图中有对应单品与结构的动作）：「' + wearNotes + '」。' : '',
    ...closures,
    boardMode && normalizeBoardItems(boardItems).some(i=>['外套','中层'].includes(i.category))
      ? '逐层核对袖型。若最外件有长袖，肩至手腕必须连续覆盖这件衣物的袖子，袖色和织纹与其衣身一致，禁止改成背心或露出整条内搭袖。领尖翻出不改变袖子的覆盖顺序。' : '',
    /领尖/.test(wearNotes) && /翻出|翻到|翻至|外翻/.test(wearNotes)
      ? '全身照中的领口细节【衬衫领片在外】两片三角领尖分别在左右锁骨下方，平贴在外层面料正面，遮住一小段领边，领尖下方有轻微阴影。衬衫衣身仍在内层。' : '',
    '仅使用提供的单品，保持人物原有遮挡和完整手部。保持竖幅全身构图和真实照片质感。' +
      (boardMode ? '成图不要出现搭配板的标签、边框或分格。' : '')
  ].filter(Boolean).join('\n');
}

export function tryonCacheKey({model, provider, boardMode, boardItems, wear, images}) {
  const hash = value => createHash('sha256').update(value).digest('hex');
  return hash(JSON.stringify({
    v: 6, model, provider, boardMode, boardItems: normalizeBoardItems(boardItems), wear: cleanWear(wear),
    images: images.map(image => hash(image.buffer))
  }));
}
