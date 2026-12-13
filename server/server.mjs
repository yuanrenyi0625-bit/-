import {gallery,similar} from './inspiration.mjs';
import {stylingBrief, validLooks} from './styling.mjs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {createHash, randomUUID} from 'node:crypto';
import {readFile, stat, mkdir, writeFile, readdir, unlink} from 'node:fs/promises';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(serverDir, '..');
const publicDir = path.join(rootDir, 'public');
const dataDir = path.join(rootDir, 'data');
const uploadDir = path.join(dataDir, 'uploads');
const cacheDir = path.join(dataDir, 'cache');
const resultDir = path.join(dataDir, 'results');

function loadEnv() {
  const envPath = path.join(rootDir, '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2].trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (!(match[1] in process.env)) process.env[match[1]] = value;
  }
}
loadEnv();

const PORT = Number(process.env.PORT || 8000);
const ZHIPU_KEY = (process.env.ZHIPU_API_KEY || '').trim();
const RECOMMEND_MODEL = (process.env.RECOMMEND_MODEL || 'glm-4v-flash').trim();
const DASHSCOPE_KEY = (process.env.DASHSCOPE_API_KEY || '').trim();
const DASHSCOPE_BASE = (process.env.DASHSCOPE_BASE_URL || 'https://dashscope.aliyuncs.com').trim().replace(/\/+$/, '');
const TRYON_MODEL = (process.env.TRYON_MODEL || 'qwen-image-2.1-pro').trim();
const TRYON_PROVIDER = (process.env.TRYON_PROVIDER || (/^qwen-image-edit/.test(TRYON_MODEL) ? 'qwen-image-edit' : (TRYON_MODEL.startsWith('qwen-image') ? 'qwen-image' : 'aitryon'))).trim();
const AVATAR_MODEL = (process.env.AVATAR_MODEL || 'qwen-image-2.1-pro').trim();
const OUTFIT_VISION_MODEL = (process.env.OUTFIT_VISION_MODEL || 'qwen3-vl-plus').trim();
const TRYON_DAILY_LIMIT = Math.max(1, Math.min(200, Number(process.env.TRYON_DAILY_LIMIT) || 20));
const CATEGORY_SET = new Set(['上装', '下装', '外套', '鞋履', '配饰']);
const STYLE_SET = new Set(['campus', 'formal', 'romantic', 'street', 'retro', 'americana']);
const STYLE_ALIASES = {playful: 'romantic'};
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

const ITEM_PROMPT = `你是服装识别助手。只输出一个 JSON 对象，不要 markdown，不要解释。
字段要求：
name：中文品名，20 字以内
category：只能是 上装、下装、外套、鞋履、配饰 之一
color：中文颜色，12 字以内
hex：与颜色最接近的十六进制色值，格式 #RRGGBB
warmth：1=轻薄，2=适中，3=厚实，4=羽绒/防寒
styles：风格标签数组，1-3 个，只能是 campus、formal、romantic、street、retro、americana 之一
silhouette：只能是 修身、常规、宽松、廓形 之一
length：只能是 短款、常规、长款 之一
material：只能是 棉、牛仔、针织、西装面料、皮革、尼龙、雪纺、其他 之一
pattern：只能是 纯色、条纹、格纹、印花、拼接、其他 之一
formality：1-5 的整数，1=最休闲，5=最正式
boldness：1-5 的整数，1=最低调，5=最张扬
details：20 字以内，描述领型、袖型、口袋或装饰
如果图片不是单件服装，按画面主体最接近的类别填写。`;

const OUTFIT_PROMPT = `你是服装档案整理助手。分析这张穿搭图：可能是真人全身照，也可能是把衣物平铺在床或地板上的穿搭平铺图。只拆出“上装、下装、外套”三类，最多 5 件。只输出一个 JSON 对象，不要 markdown，不要解释。
输出格式：
{"items":[{"name":"中文品名，20字以内","category":"上装/下装/外套","color":"中文颜色","hex":"#RRGGBB","warmth":1,"styles":["campus"],"silhouette":"常规","length":"常规","material":"棉","pattern":"纯色","formality":3,"boldness":2,"details":"20字以内的领型、袖型、口袋或装饰","box":[300,240,720,600]}]}
要求：
- 平铺图：逐件框选单品的完整轮廓，不要把旁边的地板、床单、其他衣物框进去；不要因为画面里没有人物就返回空数组。
- 真人照：框住衣服主体，不要包含人脸、头发或大片背景。
- box 使用 [x1,y1,x2,y2] 四个 0-1000 的整数，分别表示这件衣物左上角和右下角在整张图上的位置。每个条目都必须有 box，不能省略或写 null。
- box 必须带方括号，例如 [100,175,670,625]；不要写成 100,175,670,625，否则整条 JSON 会解析失败。
- 同一件衣服只出现一次；不要把左右袖拆成两件；人物在衬衫外叠加外套时，分别列出内搭和外层。
- 只写清楚可见的单品；看不清就不要猜。
- name 要具体，例如“白色麻花针织 Polo”“卡其百褶短裙”，不要只写“上衣”“裙子”。
- warmth 用 1-4：1 轻薄、2 适中、3 厚实、4 羽绒/棉服/防寒；羽绒服和长款棉服填 4。
- 只有画面确实没有可辨认的上装、下装、外套时才返回 {"items":[]}。`;
const OUTFIT_EXTRA_PROMPT = `你是服装档案整理助手。分析这张穿搭图：可能是真人全身照，也可能是把衣物平铺在床或地板上的穿搭平铺图。只拆出“鞋履、配饰”两类，最多 5 件。只输出一个 JSON 对象，不要 markdown，不要解释。
输出格式：
{"items":[{"name":"中文品名，20字以内","category":"鞋履/配饰","color":"中文颜色","hex":"#RRGGBB","warmth":1,"styles":["campus"],"silhouette":"常规","length":"常规","material":"棉","pattern":"纯色","formality":3,"boldness":2,"details":"20字以内的鞋型、包型或装饰","box":[300,700,720,900]}]}
要求：
- 平铺图：逐件框选单品的完整轮廓，不要把旁边的地板、床单、其他衣物框进去；不要因为画面里没有人物就返回空数组。
- 真人照：框住鞋、包、帽子等主体，不要包含人脸或大片背景。
- box 使用 [x1,y1,x2,y2] 四个 0-1000 的整数。每个条目都必须有 box，不能省略或写 null。
- box 必须带方括号，例如 [95,660,337,912]；不要写成 95,660,337,912，否则整条 JSON 会解析失败。
- 鞋履把一双写成一个条目，box 要同时覆盖左右两只鞋（从最左鞋跟到最右鞋头），不要只框一只；袜子、腰带、包、帽子、项链分别归类为配饰。
- 画面里同时有鞋、袜子、腰带、包时都要列出，不要只挑鞋和包；袜子即使是白色、贴着地面也要框出来。
- 同一件单品只出现一次；看不清就不要猜。
- name 要具体，例如“白底蕾丝系带运动鞋”“白色中筒袜”“棕色皮带”“米色老花手提包”。
- 只有画面确实没有可辨认的鞋履、配饰时才返回 {"items":[]}。`;
const STYLE_PROMPT = `你是穿搭风格分析助手。只输出一个 JSON 对象，不要 markdown，不要解释。
字段要求：
style：只能是 campus、formal、romantic、street、retro、americana 之一
summary：50 字以内，说明配色、版型、材质和搭配要点`;
const STYLE_CUSTOM_PROMPT = `你是穿搭风格策展助手。分析这张穿搭参考图，为用户生成一个可保存的新风格。只输出一个 JSON 对象，不要 markdown，不要解释。
字段要求：
name：4-8 个汉字，像真实流行的风格名，例如“盐系清爽”“冷调机能”“轻法式”“美式复古”；不要直接使用“清爽学院/极简通勤/温柔知性/街头机能/复古文艺”，也不要写“风格一”。
note：12 字以内，概括这套风格的第一印象。
summary：60 字以内，说明配色、版型、材质和适合的场景。
keywords：4-8 个具体关键词，必须能用来匹配衣物名称、颜色、材质或细节，例如“条纹、针织、奶油、百褶、乐福鞋”。
baseStyle：最接近的预设风格，只能是 campus、formal、romantic、street、retro、americana；无法判断填 none。`;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}, timeout = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, Object.assign({}, options, {signal: controller.signal}));
  } finally {
    clearTimeout(timer);
  }
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function parseImageDataUrl(value) {
  if (typeof value !== 'string') return null;
  const match = /^data:(image\/(?:png|jpe?g|webp|bmp|heic));base64,([a-z0-9+/=\s]+)$/i.exec(value);
  if (!match) return null;
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length || buffer.length > 5 * 1024 * 1024) return null;
  return {mime: match[1].toLowerCase(), buffer};
}

function imageDataUrl(image) {
  return 'data:' + image.mime + ';base64,' + image.buffer.toString('base64');
}

function imageExtension(mime) {
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('bmp')) return 'bmp';
  if (mime.includes('heic')) return 'heic';
  return 'jpg';
}

function extractJson(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.replace(/```json/gi, '```').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function extractItemsLoose(text) {
  if (typeof text !== 'string') return [];
  const cleaned = text.replace(/```json/gi, '```').replace(/```/g, '');
  const itemsKey = cleaned.indexOf('"items"');
  let start = itemsKey >= 0 ? cleaned.indexOf('[', itemsKey) : cleaned.indexOf('[');
  if (start < 0) return [];
  const items = [];
  let depth = 0;
  let objectStart = -1;
  let inString = false;
  let escaped = false;
  for (let index = start + 1; index < cleaned.length; index++) {
    const char = cleaned[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') { inString = true; continue; }
    if (char === '{') {
      if (depth === 0) objectStart = index;
      depth++;
    } else if (char === '}') {
      if (depth > 0) depth--;
      if (depth === 0 && objectStart >= 0) {
        try {
          const item = JSON.parse(cleaned.slice(objectStart, index + 1));
          if (item && typeof item === 'object') items.push(item);
        } catch {}
        objectStart = -1;
      }
      if (items.length >= 8) break;
    }
  }
  return items;
}

function normalizeBox(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let x, y, w, h;
  if (Array.isArray(raw) && raw.length === 4) {
    [x, y, w, h] = raw.map(Number);
    if (![x, y, w, h].every(Number.isFinite)) return null;
    const max = Math.max(Math.abs(x), Math.abs(y), Math.abs(w), Math.abs(h));
    const scale = max > 1000 ? 0 : (max > 100 ? 1000 : (max > 1 ? 100 : 1));
    if (!scale) return null;
    x /= scale; y /= scale; w /= scale; h /= scale;
    w = w - x;
    h = h - y;
  } else {
    x = Number(raw.x ?? raw.left);
    y = Number(raw.y ?? raw.top);
    w = Number(raw.w ?? raw.width);
    h = Number(raw.h ?? raw.height);
    if (![x, y, w, h].every(Number.isFinite)) return null;
    const max = Math.max(Math.abs(x), Math.abs(y), Math.abs(w), Math.abs(h));
    if (max > 1) {
      const scale = max <= 100 ? 100 : (max <= 1000 ? 1000 : 0);
      if (!scale) return null;
      x /= scale; y /= scale; w /= scale; h /= scale;
    }
  }
  x = Math.min(1, Math.max(0, x));
  y = Math.min(1, Math.max(0, y));
  w = Math.min(1 - x, Math.max(0, w));
  h = Math.min(1 - y, Math.max(0, h));
  if (w < 0.04 || h < 0.04) return null;
  const round = value => Math.round(value * 1000) / 1000;
  return {x: round(x), y: round(y), w: round(w), h: round(h)};
}

function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 35);
  if (!name) return null;
  const categoryText = String(raw.category || '');
  const category = [...CATEGORY_SET].find(item => categoryText.includes(item)) || '上装';
  const color = String(raw.color || '').trim().slice(0, 12) || '未识别';
  const hex = /^#[0-9a-f]{6}$/i.test(String(raw.hex || '')) ? String(raw.hex) : '#cccccc';
  const warmth = [1, 2, 3, 4].includes(Number(raw.warmth)) ? Number(raw.warmth) : 2;
  const rawStyles = Array.isArray(raw.styles) ? raw.styles : [raw.style];
  const styles = [...new Set(rawStyles
    .map(value => STYLE_ALIASES[value] || value)
    .filter(value => STYLE_SET.has(value)))].slice(0, 3);
  if (!styles.length) styles.push('campus');
  const pick = (value, options, fallback) => options.includes(value) ? value : fallback;
  const silhouette = pick(raw.silhouette, ['修身', '常规', '宽松', '廓形'], '常规');
  const length = pick(raw.length, ['短款', '常规', '长款'], '常规');
  const material = pick(raw.material, ['棉', '牛仔', '针织', '西装面料', '皮革', '尼龙', '雪纺', '其他'], '其他');
  const pattern = pick(raw.pattern, ['纯色', '条纹', '格纹', '印花', '拼接', '其他'], '纯色');
  const formality = Math.min(5, Math.max(1, Math.round(Number(raw.formality) || 3)));
  const boldness = Math.min(5, Math.max(1, Math.round(Number(raw.boldness) || 2)));
  const details = String(raw.details || '').trim().slice(0, 30);
  const box = normalizeBox(raw.box || raw.bbox || raw.bounding_box);
  return {name, category, color, hex, warmth, style: styles[0], styles, silhouette, length, material, pattern, formality, boldness, details, ...(box ? {box} : {})};
}

function normalizeOutfitItems(raw) {
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw && raw.items) ? raw.items : []);
  const seen = new Set();
  const items = [];
  for (const entry of list) {
    const item = normalizeItem(entry);
    if (!item) continue;
    const key = item.category + '|' + item.name.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
    if (items.length >= 8) break;
  }
  return items;
}

function visionText(data) {
  const message = data && data.choices && data.choices[0] && data.choices[0].message || {};
  return Array.isArray(message.content)
    ? message.content.map(part => typeof part === 'string' ? part : part && part.text || '').join('')
    : (message.content || message.reasoning_content || '');
}

function repairBoxFields(text) {
  return String(text || '')
    .replace(/"(box|bbox)"\s*:\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)/g,
      '"$1":[$2,$3,$4,$5]');
}

function parseOutfitText(text) {
  const repaired = repairBoxFields(text);
  const parsed = extractJson(repaired);
  let items = normalizeOutfitItems(parsed);
  if (!items.length) items = normalizeOutfitItems(extractItemsLoose(repaired));
  return items;
}

function mergeOutfitItems(groups) {
  const seen = new Set();
  const items = [];
  for (const group of groups) {
    for (const item of group) {
      const key = item.category + '|' + item.name.replace(/\s+/g, '');
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
      if (items.length >= 8) return items;
    }
  }
  return items;
}

function mergeShoePairs(items) {
  const cleanName = value => String(value || '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/(左|右)(脚|鞋|只)?/g, '')
    .replace(/\s+/g, '');
  const result = [];
  for (const item of items) {
    if (item.category !== '鞋履') {
      result.push(item);
      continue;
    }
    const mate = result.find(other => other.category === '鞋履'
      && cleanName(other.name) === cleanName(item.name)
      && Boolean(other.box) && Boolean(item.box)
      && other.box.y < item.box.y + item.box.h
      && item.box.y < other.box.y + other.box.h
      && (other.box.x < item.box.x + item.box.w + 0.12)
      && (item.box.x < other.box.x + other.box.w + 0.12));
    if (!mate) {
      result.push(item);
      continue;
    }
    const x = Math.min(mate.box.x, item.box.x);
    const y = Math.min(mate.box.y, item.box.y);
    const x2 = Math.max(mate.box.x + mate.box.w, item.box.x + item.box.w);
    const y2 = Math.max(mate.box.y + mate.box.h, item.box.y + item.box.h);
    mate.box = {x, y, w: x2 - x, h: y2 - y};
    if (item.name.length < mate.name.length) mate.name = item.name;
  }
  return result;
}

function friendlyVisionError(error) {
  const message = String(error && error.message || '');
  if (error && error.status === 401) {
    return error.provider === 'dashscope' ? '百炼 Key 无效或已过期' : '智谱 Key 无效或已过期';
  }
  if (error && (error.status === 429 || error.code === '1305' || /访问量过大|too many/i.test(message))) {
    return '模型当前访问量过大，请 30 秒后再试';
  }
  if (error && error.status === 400) return '图片格式或参数不被支持，请换一张 JPG/PNG';
  if (/超时/.test(message)) return '识别超时，请重试';
  return '识别失败：' + (message || '未知错误');
}

async function callZhipu(payload, models, timeout = 45000, maxAttempts = 2) {
  let lastError;
  for (const model of models) {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + ZHIPU_KEY,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(Object.assign({}, payload, {model})),
          signal: controller.signal
        });
        const text = await response.text();
        let data = {};
        try { data = JSON.parse(text); } catch {}
        if (response.ok) return data;
        const code = String(data && data.error && data.error.code || response.status);
        const message = data && data.error && data.error.message || ('HTTP ' + response.status);
        const busy = response.status === 429 || code === '1305';
        lastError = Object.assign(new Error(message), {status: response.status, code, model});
        if (busy && attempt === 0) {
          await sleep(1200);
          continue;
        }
        if (busy) break;
        throw lastError;
      } catch (error) {
        if (error.status) {
          if (error.status === 429 || error.code === '1305') {
            lastError = error;
            break;
          }
          throw error;
        }
        lastError = error;
        if (error.name === 'AbortError') {
          lastError = Object.assign(new Error('模型响应超时'), {status: 504, model});
          break;
        }
        if (attempt === 0) {
          await sleep(1200);
          continue;
        }
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw lastError || new Error('模型调用失败');
}

async function callDashscopeVision(prompt, image, maxTokens = 1000, timeout = 60000) {
  if (!DASHSCOPE_KEY) throw Object.assign(new Error('未配置百炼 Key'), {status: 503, provider: 'dashscope'});
  const response = await fetchWithTimeout(DASHSCOPE_BASE + '/compatible-mode/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + DASHSCOPE_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: OUTFIT_VISION_MODEL,
      temperature: 0.1,
      max_tokens: maxTokens,
      enable_thinking: false,
      messages: [{
        role: 'user',
        content: [
          {type: 'image_url', image_url: {url: image}},
          {type: 'text', text: prompt}
        ]
      }]
    })
  }, timeout);
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  if (!response.ok) {
    const message = data && data.error && data.error.message || ('HTTP ' + response.status);
    throw Object.assign(new Error(message), {status: response.status, provider: 'dashscope'});
  }
  return data;
}

async function callDashscopeText(prompt, model, maxTokens = 900, timeout = 20000) {
  if (!DASHSCOPE_KEY) throw Object.assign(new Error('未配置百炼 Key'), {status: 503, provider: 'dashscope'});
  const response = await fetchWithTimeout(DASHSCOPE_BASE + '/compatible-mode/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + DASHSCOPE_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: maxTokens,
      enable_thinking: false,
      messages: [{role: 'user', content: prompt}]
    })
  }, timeout);
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  if (!response.ok) {
    const message = data && data.error && data.error.message || ('HTTP ' + response.status);
    throw Object.assign(new Error(message), {status: response.status, provider: 'dashscope'});
  }
  return data;
}

async function detectOutfitWithQwen(image) {
  const call = prompt => callDashscopeVision(prompt, image, 3000, 60000);
  const outcomes = await Promise.allSettled([call(OUTFIT_PROMPT), call(OUTFIT_EXTRA_PROMPT)]);
  const groups = [];
  let raw = '';
  for (const outcome of outcomes) {
    if (outcome.status === 'fulfilled') {
      const text = visionText(outcome.value);
      raw += text + '\n';
      const group = parseOutfitText(text);
      if (group.length) groups.push(group);
      else console.error('[vision] qwen pass returned no items:', text.slice(0, 400));
    } else {
      const reason = outcome.reason || {};
      console.error('[vision] qwen outfit pass', reason.status || '', reason.message || '');
    }
  }
  const items = mergeShoePairs(mergeOutfitItems(groups));
  if (!items.length) {
    console.error('[vision] qwen raw response', raw.slice(0, 1600));
    throw new Error('百炼没有从这张照片里拆出可归档的衣物');
  }
  return items;
}

function mockVision(res, kind) {
  if (kind === 'style-custom') {
    return sendJson(res, 200, {
      result: {
        name: '盐系清爽',
        note: '干净、轻透、低饱和',
        summary: '奶油白与浅蓝为主，宽松衬衫配直筒下装，材质轻盈，适合日常上课和周末出门。',
        keywords: ['奶油', '浅蓝', '衬衫', '直筒', '帆布鞋'],
        baseStyle: 'campus'
      }
    });
  }
  if (kind === 'style') {
    return sendJson(res, 200, {
      result: {
        style: 'campus',
        summary: 'Mock 分析：清爽衬衫配牛仔与帆布鞋，雾蓝和米白为主色，版型偏宽松，适合日常上课。'
      }
    });
  }
  if (kind === 'outfit') {
    return sendJson(res, 200, {
      result: {
        items: [
          {name: '浅蓝牛津纺衬衫', category: '上装', color: '雾蓝', hex: '#9eb3c4', warmth: 2, styles: ['campus'], silhouette: '宽松', length: '常规', material: '棉', pattern: '条纹', formality: 3, boldness: 2, details: '翻领单排扣', box: {x: 0.22, y: 0.2, w: 0.58, h: 0.35}},
          {name: '浅蓝阔腿牛仔裤', category: '下装', color: '浅蓝', hex: '#8da7bd', warmth: 2, styles: ['street'], silhouette: '宽松', length: '长款', material: '牛仔', pattern: '做旧', formality: 2, boldness: 3, details: '阔腿做旧', box: {x: 0.28, y: 0.5, w: 0.46, h: 0.38}},
          {name: '奶白帆布鞋', category: '鞋履', color: '奶白', hex: '#e5dbc3', warmth: 1, styles: ['campus'], silhouette: '常规', length: '常规', material: '棉', pattern: '纯色', formality: 2, boldness: 1, details: '低帮系带', box: {x: 0.3, y: 0.86, w: 0.4, h: 0.12}}
        ]
      }
    });
  }
  return sendJson(res, 200, {
    result: {
      name: '浅蓝牛津纺衬衫',
      category: '上装',
      color: '雾蓝',
      hex: '#9eb3c4',
      warmth: 2,
      style: 'campus'
    }
  });
}

function readBody(req, limit = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('图片太大，请压缩到 12 MB 以内'), {status: 413}));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('请求 JSON 格式错误'), {status: 400}));
      }
    });
    req.on('error', reject);
  });
}

const lookTitles = ['轻松出门', '利落一点', '换个感觉'];

const mockTryonSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1080" viewBox="0 0 720 1080">
<rect width="720" height="1080" fill="#eef0e7"/>
<rect x="40" y="40" width="640" height="1000" rx="24" fill="#f7f8f2" stroke="#d9ddcf"/>
<circle cx="360" cy="250" r="58" fill="#d3bda6"/>
<path d="M302 330h116l38 240H264z" fill="#9eb3c4"/>
<path d="M264 570h192l-22 250h-58l-16-190-16 190h-58z" fill="#3c4c61"/>
<path d="M300 820h50v38h-58zm70 0h50l8 38h-58z" fill="#2c2d28"/>
<text x="360" y="930" font-family="Microsoft YaHei, sans-serif" font-size="30" fill="#26332a" text-anchor="middle">AI 试穿示意</text>
<text x="360" y="975" font-family="Microsoft YaHei, sans-serif" font-size="20" fill="#5d655a" text-anchor="middle">Mock 数据 · 接入真实试衣后替换</text>
</svg>`;

const RECOMMEND_CACHE_TTL = 6 * 60 * 60 * 1000;
const RECOMMEND_RULES_TTL = 10 * 60 * 1000;
const VISION_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const TRYON_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
const TRYON_TASK_TTL = 15 * 60 * 1000;
const TRYON_POLL_INTERVAL = 4000;
const TRYON_TASK_TIMEOUT = 5 * 60 * 1000;
const VISION_CACHE_MAX = 80;
const RECOMMEND_CACHE_MAX = 100;
const TRYON_CACHE_MAX = 60;

const recommendationCache = new Map();
const recommendationInFlight = new Map();
const visionCache = new Map();
const visionInFlight = new Map();
const tryonCache = new Map();
const tryonTasks = new Map();
const tryonByHash = new Map();
const avatarCache = new Map();
const avatarInFlight = new Map();
let tryonUsage = {date: '', count: 0};
let tryonReady = Boolean(DASHSCOPE_KEY);
let tryonFallbackReason = DASHSCOPE_KEY ? '' : '未配置 DASHSCOPE_API_KEY';
const cacheWrites = new Map();

function cachePath(name) {
  return path.join(cacheDir, name);
}

async function readCacheFile(name, fallback) {
  try {
    return JSON.parse(await readFile(cachePath(name), 'utf8'));
  } catch {
    return fallback;
  }
}

function writeCacheFile(name, data) {
  const previous = cacheWrites.get(name) || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => writeFile(cachePath(name), JSON.stringify(data), 'utf8'))
    .catch(error => console.error('[storage]', name, error.message));
  cacheWrites.set(name, next);
  return next;
}

async function initStorage() {
  await Promise.all([
    mkdir(uploadDir, {recursive: true}),
    mkdir(cacheDir, {recursive: true}),
    mkdir(resultDir, {recursive: true})
  ]);

  const now = Date.now();
  const recommendData = await readCacheFile('recommend.json', {entries: {}});
  for (const [key, entry] of Object.entries(recommendData.entries || {})) {
    if (entry && entry.expiresAt > now) recommendationCache.set(key, entry);
  }

  const visionData = await readCacheFile('vision.json', {entries: {}});
  for (const [key, entry] of Object.entries(visionData.entries || {})) {
    if (entry && entry.expiresAt > now) visionCache.set(key, entry);
  }

  const tryonData = await readCacheFile('tryon.json', {entries: {}});
  for (const [key, entry] of Object.entries(tryonData.entries || {})) {
    if (entry && entry.expiresAt > now) tryonCache.set(key, entry);
  }

  const avatarData = await readCacheFile('avatar.json', {entries: {}});
  for (const [key, entry] of Object.entries(avatarData.entries || {})) {
    if (entry && entry.expiresAt > now) avatarCache.set(key, entry);
  }

  const usageData = await readCacheFile('usage.json', {date: '', count: 0});
  tryonUsage = usageData && usageData.date === todayKey()
    ? {date: usageData.date, count: Math.max(0, Number(usageData.count) || 0)}
    : {date: todayKey(), count: 0};

  const probe = await probeTryonModel();
  tryonReady = probe.ready;
  tryonFallbackReason = probe.reason || '';
  if (!tryonReady) console.warn('[tryon] fallback:', tryonFallbackReason);
}

function persistRecommendationCache() {
  return writeCacheFile('recommend.json', {entries: Object.fromEntries(recommendationCache)});
}

function persistVisionCache() {
  return writeCacheFile('vision.json', {entries: Object.fromEntries(visionCache)});
}

function persistTryonCache() {
  return writeCacheFile('tryon.json', {entries: Object.fromEntries(tryonCache)});
}

function persistAvatarCache() {
  return writeCacheFile('avatar.json', {entries: Object.fromEntries(avatarCache)});
}

function persistTryonUsage() {
  return writeCacheFile('usage.json', tryonUsage);
}

function pruneCache(cache, max) {
  while (cache.size > max) cache.delete(cache.keys().next().value);
}

function recommendationCacheKey(body) {
  return JSON.stringify({
    // Short lists previously skipped valid model responses and cached rule text.
    v: 7, model: RECOMMEND_MODEL,
    style: body.style || '',
    age: Number(body.age) || 22,
    gender: 'female',
    scene: body.scene || '',
    reference: String(body.reference || '').slice(0, 120),
    feels: body.weather?.feels, temp: body.weather?.temp, min: body.weather?.min, max: body.weather?.max,
    rain: body.weather && body.weather.rain,
    ids: (body.candidates || []).map(candidate => [candidate.id, candidate.ids, candidate.midId, candidate.score, candidate.cue]),
    items: (body.items || []).map(item => [item.id, item.category, item.name, item.color, item.hex, item.length, item.details, item.warmth, (item.styles || []).join('|'), item.silhouette, item.material, item.pattern, item.formality, item.boldness].join(':'))
  });
}

function readRecommendationCache(key) {
  const hit = recommendationCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    recommendationCache.delete(key);
    return null;
  }
  return hit.value;
}

function writeRecommendationCache(key, value, ttl = RECOMMEND_CACHE_TTL) {
  recommendationCache.set(key, {expiresAt: Date.now() + ttl, value});
  pruneCache(recommendationCache, RECOMMEND_CACHE_MAX);
  return persistRecommendationCache();
}

function readVisionCache(key) {
  const hit = visionCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    visionCache.delete(key);
    return null;
  }
  return hit;
}

function writeVisionCache(key, entry) {
  visionCache.set(key, Object.assign({}, entry, {expiresAt: Date.now() + VISION_CACHE_TTL}));
  pruneCache(visionCache, VISION_CACHE_MAX);
  return persistVisionCache();
}

function readTryonCache(hash) {
  const hit = tryonCache.get(hash);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    tryonCache.delete(hash);
    return null;
  }
  return hit;
}

function writeTryonCache(hash, image) {
  tryonCache.set(hash, {image, createdAt: Date.now(), expiresAt: Date.now() + TRYON_CACHE_TTL});
  pruneCache(tryonCache, TRYON_CACHE_MAX);
  return persistTryonCache();
}

function readAvatarCache(hash) {
  const hit = avatarCache.get(hash);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    avatarCache.delete(hash);
    return null;
  }
  return hit;
}

function writeAvatarCache(hash, image) {
  avatarCache.set(hash, {image, createdAt: Date.now(), expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000});
  pruneCache(avatarCache, 20);
  return persistAvatarCache();
}

function todayKey() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function tryonQuotaRemaining() {
  const date = todayKey();
  if (tryonUsage.date !== date) tryonUsage = {date, count: 0};
  return Math.max(0, TRYON_DAILY_LIMIT - tryonUsage.count);
}

async function reserveTryonQuota() {
  if (tryonQuotaRemaining() <= 0) {
    throw Object.assign(new Error('今日 AI 试衣次数已用完，明天再试；已生成的搭配仍可复用'), {status: 429});
  }
  tryonUsage.count += 1;
  await persistTryonUsage();
}

async function refundTryonQuota() {
  if (tryonUsage.date === todayKey() && tryonUsage.count > 0) {
    tryonUsage.count -= 1;
    await persistTryonUsage();
  }
}

function itemMapOf(body) {
  return new Map((Array.isArray(body.items) ? body.items : []).map(item => [item.id, item]));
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
    return (candidate.midId===item.id?'中层':item.category) + ':' + item.name + '（' + traits.join('，') + '，' + item.warmth + '级厚薄）';
  }).join('；');
}

function ruleRecommendations(body) {
  const itemMap = itemMapOf(body);
  const candidates = Array.isArray(body.candidates) ? body.candidates : [];
  const titles = ['轻松出门', '利落一点', '换个感觉'];
  return candidates.slice(0, 3).map((candidate, index) => {
    const pieces = (candidate.ids || []).map(id => itemMap.get(id)).filter(Boolean);
    const top = pieces.find(item => item.category === '上装');
    const bottom = pieces.find(item => item.category === '下装');
    const shoes = pieces.find(item => item.category === '鞋履');
    const names = [top, bottom, shoes].filter(Boolean).map(item => item.name);
    const temp = body.weather && Number.isFinite(body.weather.feels) ? body.weather.feels : null;
    const reason = (names.length
      ? names.slice(0, 2).join('配') + '，'
      : '从当前衣橱里选出的组合，')
      + (temp === null ? '按当前天气' : '参考体感 ' + temp + '°C')
      + '，适合「' + (body.scene || '日常') + '」的' + (body.style || '当前') + '搭配。';
    return {
      id: candidate.id,
      title: titles[index] || ('搭配 ' + (index + 1)),
      reason: String(candidate.cue || reason).slice(0, 90)
    };
  });
}

function recommendationPrompt(body, resultCount) {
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
    '本服务专注于15至35岁女学生与女性上班族。用户年龄为' + body.age + '岁，尊重所选场景和个人风格，校园注意活动便利，通勤兼顾利落与步行舒适。',
    '厚薄与温度是硬约束：体感 8°C 以下不要选短袖/无袖；5°C 以下内搭至少厚实，0°C 以下必须有羽绒/棉服/加厚外套。若候选里出现短袖配羽绒服，不要选。',
    '天气：' + (weatherText || '未知'),
    body.age < 18 ? '未成年学生优先实用、适龄的日常着装，避免高跟鞋。' : '',
    '场景：' + (body.scene || '日常'),
    '风格：' + (body.style || '当前风格'),
    body.reference ? '参考风格说明：' + String(body.reference).slice(0, 120) : '',
    '候选搭配：',
    candidates.map(candidate => '- ' + candidate.id + '：' + describeCandidate(candidate, itemMap) + (candidate.cue ? '（规则提示：' + String(candidate.cue).slice(0,90) + '）' : '')).join('\n'),
    '输出格式：{"results":[{"id":"候选里的id","title":"短标题","reason":"25至55字具体理由"}]}'
  ].filter(Boolean).join('\n');
}

function extractRecommendationResults(data, candidates, resultCount) {
  const message = data && data.choices && data.choices[0] && data.choices[0].message || {};
  const text = Array.isArray(message.content)
    ? message.content.map(part => typeof part === 'string' ? part : part && part.text || '').join('')
    : (message.content || message.reasoning_content || '');
  const parsed = extractJson(text);
  const raw = parsed && Array.isArray(parsed.results) ? parsed.results : [];
  const byId = new Map(candidates.map(candidate => [candidate.id, candidate]));
  const seen = new Set();
  const results = [];
  for (const item of raw) {
    const id = String(item && item.id || '');
    const title = String(item && item.title || '').trim().slice(0, 20);
    const reason = String(item && item.reason || '').trim().slice(0, 90);
    if (!byId.has(id) || seen.has(id) || !title || !reason) continue;
    seen.add(id);
    results.push({id, title, reason});
    if (results.length === resultCount) break;
  }
  return results;
}

async function recommendWithModel(body) {
  const candidates = Array.isArray(body.candidates) ? body.candidates : [];
  const resultCount = Math.min(3, candidates.length);
  const prompt = recommendationPrompt(body, resultCount);
  const models = [...new Set([RECOMMEND_MODEL, 'qwen3.7-plus', 'glm-4v-flash'])];
  let lastError;
  for (const model of models) {
    try {
      let data;
      let source = 'zhipu';
      if (/^qwen/i.test(model)) {
        data = await callDashscopeText(prompt, model, 900, 20000);
        source = 'dashscope';
      } else {
        data = await callZhipu({
          temperature: 0.2,
          max_tokens: 900,
          messages: [{role: 'user', content: prompt}]
        }, [model], 15000, 2);
      }
      const results = extractRecommendationResults(data, candidates, resultCount);
      if (results.length !== resultCount) throw new Error('模型没有返回 ' + resultCount + ' 个有效候选');
      return {results, source, model};
    } catch (error) {
      lastError = error;
      console.error('[recommend]', model, error.status || '', error.message || '');
    }
  }
  throw lastError || new Error('推荐模型不可用');
}

function friendlyTryonError(error) {
  const message = String(error && error.message || '');
  if (error && error.name === 'AbortError') return '试衣服务响应超时，请稍后重试';
  if (error && error.status === 401) return '百炼 Key 无效或与地域不匹配';
  if (error && error.status === 403 && (error.code === 'AllocationQuota.FreeTierOnly' || /free quota|quota exhausted/i.test(message))) {
    return '百炼免费图像额度已用完，请在控制台充值或关闭“仅用免费额度”';
  }
  if (error && error.status === 403) return '百炼 Key 没有试衣权限，或免费额度已用完';
  if (error && error.status === 429) return '试衣请求太频繁，请稍后再试';
  if (error && error.status === 400) return '图片不符合试衣要求：需要全身正面照、平铺服装，单张 5MB 以内';
  if (/超时|timeout/i.test(message)) return '试衣服务响应超时，请稍后重试';
  return '试衣失败：' + (message || '未知错误');
}

async function getDashScopeUploadPolicy(model = TRYON_MODEL) {
  const url = DASHSCOPE_BASE + '/api/v1/uploads?action=getPolicy&model=' + encodeURIComponent(model);
  const response = await fetchWithTimeout(url, {
    headers: {Authorization: 'Bearer ' + DASHSCOPE_KEY}
  }, 15000);
  const text = await response.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  if (!response.ok || !data.data) {
    throw Object.assign(new Error(data.message || ('获取试衣上传凭证失败 HTTP ' + response.status)), {
      status: response.status,
      code: data.code
    });
  }
  return data.data;
}

async function uploadTryonImage(policy, image) {
  const ext = imageExtension(image.mime);
  const filename = 'input-' + randomUUID().slice(0, 8) + '.' + ext;
  const key = policy.upload_dir + '/' + filename;
  const form = new FormData();
  form.append('OSSAccessKeyId', policy.oss_access_key_id);
  form.append('Signature', policy.signature);
  form.append('policy', policy.policy);
  form.append('x-oss-object-acl', policy.x_oss_object_acl || 'private');
  form.append('x-oss-forbid-overwrite', String(policy.x_oss_forbid_overwrite || 'true'));
  form.append('key', key);
  form.append('success_action_status', '200');
  form.append('file', new Blob([image.buffer], {type: image.mime}), filename);

  const response = await fetchWithTimeout(policy.upload_host, {method: 'POST', body: form}, 30000);
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw Object.assign(new Error('上传输入图片失败 HTTP ' + response.status + ' ' + text.slice(0, 120)), {
      status: response.status
    });
  }
  return 'oss://' + key;
}

async function prepareQwenImageInputs(images, model) {
  if (!/^qwen-image-2\.0/.test(model)) return images.map(imageDataUrl);
  const policy = await getDashScopeUploadPolicy(model);
  const urls = [];
  for (const image of images) urls.push(await uploadTryonImage(policy, image));
  return urls;
}

async function downloadTryonResult(url, hash) {
  const response = await fetchWithTimeout(url, {}, 45000);
  if (!response.ok) throw new Error('下载试衣结果失败 HTTP ' + response.status);
  const contentType = String(response.headers.get('content-type') || 'image/jpeg').toLowerCase();
  const ext = contentType.includes('png') ? 'png' : (contentType.includes('webp') ? 'webp' : 'jpg');
  const filename = 'tryon-' + hash.slice(0, 16) + '-' + Date.now() + '.' + ext;
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw new Error('试衣结果为空');
  await writeFile(path.join(resultDir, filename), buffer);
  return '/media/results/' + filename;
}

function failTryonTask(task, message) {
  task.status = 'FAILED';
  task.error = message;
  task.finishedAt = Date.now();
  tryonByHash.delete(task.hash);
}

async function probeTryonModel() {
  if (!DASHSCOPE_KEY) return {ready: false, reason: '未配置 DASHSCOPE_API_KEY'};
  // qwen 图像模型的空请求也可能创建任务并消耗额度，启动时不再探测；
  // 真正调用失败时会在 /api/tryon 和 health 里回退并记录原因。
  if (TRYON_PROVIDER === 'qwen-image' || TRYON_PROVIDER === 'qwen-image-edit') return {ready: true, reason: ''};
  const endpoint = TRYON_PROVIDER === 'qwen-image'
    ? '/api/v1/services/aigc/image-generation/generation'
    : '/api/v1/services/aigc/image2image/image-synthesis';
  const payload = TRYON_PROVIDER === 'qwen-image'
    ? {model: TRYON_MODEL, input: {messages: []}}
    : {model: TRYON_MODEL, input: {}};
  try {
    const response = await fetchWithTimeout(DASHSCOPE_BASE + endpoint, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + DASHSCOPE_KEY,
        'Content-Type': 'application/json',
        'X-DashScope-Async': 'enable'
      },
      body: JSON.stringify(payload)
    }, 12000);
    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    const message = String(data.message || '');
    if (response.ok) return {ready: true, reason: ''};
    if (response.status === 400 && !/model not exist|not found/i.test(message)) {
      return {ready: true, reason: ''};
    }
    if (/model not exist|not found/i.test(message) || response.status === 404) {
      return {ready: false, reason: '百炼账号未开通 ' + TRYON_MODEL + '，已回退示例图'};
    }
    if (response.status === 401) return {ready: false, reason: '百炼 API Key 无效，已回退示例图'};
    if (response.status === 403) {
      const reason = (data.code === 'AllocationQuota.FreeTierOnly' || /free quota|quota exhausted/i.test(message))
        ? '百炼免费图像额度已用完，请充值或关闭“仅用免费额度”'
        : '百炼 API Key 无试衣模型权限，已回退示例图';
      return {ready: false, reason};
    }
    return {ready: true, reason: ''};
  } catch (error) {
    console.warn('[tryon] probe unavailable, will try on demand:', error.cause && error.cause.message || error.message);
    return {ready: true, reason: ''};
  }
}

async function startAitryonTask(task, images) {
  let created = false;
  let stage = 'policy';
  try {
    const policy = await getDashScopeUploadPolicy();
    stage = 'upload';
    const urls = [];
    for (const image of images) urls.push(await uploadTryonImage(policy, image));

    stage = 'create';
    const response = await fetchWithTimeout(DASHSCOPE_BASE + '/api/v1/services/aigc/image2image/image-synthesis', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + DASHSCOPE_KEY,
        'Content-Type': 'application/json',
        'X-DashScope-Async': 'enable',
        'X-DashScope-OssResourceResolve': 'enable'
      },
      body: JSON.stringify({
        model: TRYON_MODEL,
        input: {
          person_image_url: urls[0],
          top_garment_url: urls[1],
          bottom_garment_url: urls[2]
        },
        parameters: {resolution: -1, restore_face: true}
      })
    }, 45000);

    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!response.ok) {
      throw Object.assign(new Error(data.message || ('创建试衣任务失败 HTTP ' + response.status)), {
        status: response.status,
        code: data.code
      });
    }
    const dashscopeTaskId = data.output && data.output.task_id;
    if (!dashscopeTaskId) throw new Error('试衣接口没有返回 task_id');
    created = true;
    task.dashscopeTaskId = dashscopeTaskId;
    task.status = 'RUNNING';
    console.log('[tryon] created', task.id, dashscopeTaskId, 'remaining=' + tryonQuotaRemaining());
  } catch (error) {
    if (!created) await refundTryonQuota();
    if (!created && (error.status === 404 || /model not exist|not found/i.test(error.message))) {
      tryonReady = false;
      tryonFallbackReason = '百炼账号未开通 ' + TRYON_MODEL + '，已回退示例图';
    }
    if (!created && error.status === 403) {
      tryonReady = false;
      tryonFallbackReason = (error.code === 'AllocationQuota.FreeTierOnly' || /free quota|quota exhausted/i.test(String(error.message || '')))
        ? '百炼免费图像额度已用完，请充值或关闭“仅用免费额度”'
        : '百炼 API Key 无试衣模型权限，已回退示例图';
    }
    failTryonTask(task, friendlyTryonError(error));
    console.error('[tryon] start failed at', stage, error.code || '', error.message, error.cause && error.cause.message || '');
  }
}

async function startQwenTryonTask(task, images, boardMode = false, boardItems = []) {
  let created = false;
  try {
    const imageInputs = await prepareQwenImageInputs(images, TRYON_MODEL);
    const content = imageInputs.map(image => ({image}));
    const itemNotes = (Array.isArray(boardItems) ? boardItems : [])
      .filter(item => item && item.category && item.name)
      .map(item => item.category + '「' + String(item.name).slice(0, 28) + '」')
      .join('；');
    const prompt = boardMode
      ? '图1是唯一人物底图，图2是搭配板。严格保留图1中人物的脸、发型、肤色、体型、姿势、手部和背景，不要换人。'
        + '搭配板按从左到右、从上到下依次是：上装、中层、外套、下装、鞋履、配饰；每一格是一件单品的平铺图，格内文字只是标签，空格代表没有。'
        + (itemNotes ? '本次实际单品：' + itemNotes + '。' : '')
        + '把搭配板中实际存在的衣物穿到图1人物身上：有中层时保留内搭领口、袖口，外套敞开露出中层。上装、中层、下装和外套保持原款式、颜色、图案、长度和松量；鞋履必须穿在脚上；配饰必须按实际类型佩戴（帽子戴在头上，包挎在肩上，项链戴在颈部，不要互换）。'
        + '不要把帽子生成成包，也不要把没有出现在搭配板里的配饰添加上去。'
        + '不要把人脸、身体或背景替换成搭配板里的内容，不要把分格线、边框、标签文字或拼贴布局带进结果。生成真实照片质感，全身构图，手部完整。'
      : '以图1为唯一人物底图，严格保留图1中人物的脸、发型、肤色、体型、姿势、手部和背景，不要换人。让图1人物穿上图2的上装和图3的下装；服装的款式、颜色、图案、长度和松量要与图2、图3一致，褶皱和光影自然。生成真实照片质感，全身构图，手部完整。';
    content.push({text: prompt});
    const response = await fetchWithTimeout(DASHSCOPE_BASE + '/api/v1/services/aigc/image-generation/generation', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + DASHSCOPE_KEY,
        'Content-Type': 'application/json',
        'X-DashScope-Async': 'enable'
      },
      body: JSON.stringify({
        model: TRYON_MODEL,
        input: {messages: [{role: 'user', content}]},
        parameters: {
          n: 1,
          size: '1024*1536',
          watermark: false,
          prompt_extend: false,
          negative_prompt: '多手、少手、变形、改变人脸、文字、水印'
        }
      })
    }, 45000);

    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!response.ok) {
      throw Object.assign(new Error(data.message || ('创建试穿任务失败 HTTP ' + response.status)), {
        status: response.status,
        code: data.code
      });
    }
    const dashscopeTaskId = data.output && data.output.task_id;
    if (!dashscopeTaskId) throw new Error('试穿接口没有返回 task_id');
    created = true;
    task.dashscopeTaskId = dashscopeTaskId;
    task.provider = 'qwen-image';
    task.status = 'RUNNING';
    console.log('[tryon] created qwen', task.id, dashscopeTaskId, 'remaining=' + tryonQuotaRemaining());
  } catch (error) {
    if (!created) await refundTryonQuota();
    if (!created && (error.status === 404 || /model not exist|not found/i.test(error.message))) {
      tryonReady = false;
      tryonFallbackReason = '百炼账号未开通 ' + TRYON_MODEL + '，已回退示例图';
    }
    if (!created && error.status === 403) {
      tryonReady = false;
      tryonFallbackReason = (error.code === 'AllocationQuota.FreeTierOnly' || /free quota|quota exhausted/i.test(String(error.message || '')))
        ? '百炼免费图像额度已用完，请充值或关闭“仅用免费额度”'
        : '百炼 API Key 无试衣模型权限，已回退示例图';
    }
    failTryonTask(task, friendlyTryonError(error));
    console.error('[tryon] qwen start failed', error.code || '', error.message, error.cause && error.cause.message || '');
  }
}

async function startQwenEditTryonTask(task, images, boardMode = false, boardItems = []) {
  let created = false;
  try {
    // 千问图像编辑是同步接口，图片按数组顺序编号；输出比例跟随最后一张图，所以人物图放最后。
    const inputs = await prepareQwenImageInputs(images, TRYON_MODEL);
    const personInput = inputs[0];
    const content = boardMode
      ? [{image: inputs[1]}, {image: personInput}]
      : [{image: inputs[1]}, {image: inputs[2]}, {image: personInput}];
    const itemNotes = (Array.isArray(boardItems) ? boardItems : [])
      .filter(item => item && item.category && item.name)
      .map(item => item.category + '「' + String(item.name).slice(0, 28) + '」')
      .join('；');
    const prompt = boardMode
      ? '图1是搭配板，图2是唯一人物底图。严格保留图2中人物的脸、发型、肤色、体型、姿势、手部和背景，不要换人。'
        + '搭配板按从左到右、从上到下依次是：上装、中层、外套、下装、鞋履、配饰；每一格是一件单品的平铺图，格内文字只是标签，空格代表没有。'
        + (itemNotes ? '本次实际单品：' + itemNotes + '。' : '')
        + '把搭配板中实际存在的衣物穿到图2人物身上：有中层时保留内搭领口、袖口，外套敞开露出中层。上装、中层、下装和外套保持原款式、颜色、图案、长度和松量；鞋履必须穿在脚上；配饰必须按实际类型佩戴（帽子戴在头上，包挎在肩上，项链戴在颈部，不要互换）。'
        + '不要把帽子生成成包，也不要把没有出现在搭配板里的配饰添加上去。'
        + '不要把人脸、身体或背景替换成搭配板里的内容，不要把分格线、边框、标签文字或拼贴布局带进结果。生成真实照片质感，全身构图，手部完整。'
      : '图1是一件上装的平铺图，图2是一件下装的平铺图，图3是唯一人物底图。严格保留图3中人物的脸、发型、肤色、体型、姿势、手部和背景，不要换人。'
        + '让图3人物穿上图1的上装和图2的下装；服装的款式、颜色、图案、长度和松量要与图1、图2一致，褶皱和光影自然。'
        + '保持图3的竖构图和全身比例，生成真实照片质感，手部完整。';
    content.push({text: prompt});

    const response = await fetchWithTimeout(DASHSCOPE_BASE + '/api/v1/services/aigc/multimodal-generation/generation', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + DASHSCOPE_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: TRYON_MODEL,
        input: {messages: [{role: 'user', content}]},
        parameters: {
          n: 1,
          size: '1024*1536',
          watermark: false,
          prompt_extend: false,
          negative_prompt: '多手、少手、变形、改变人脸、文字、水印'
        }
      })
    }, 120000);

    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!response.ok) {
      throw Object.assign(new Error(data.message || ('试穿生成失败 HTTP ' + response.status)), {
        status: response.status,
        code: data.code
      });
    }
    const imageUrl = tryonOutputImage(data.output || {});
    if (!imageUrl) throw new Error('试穿接口没有返回图片');
    created = true;
    task.provider = 'qwen-image-edit';
    task.image = await downloadTryonResult(imageUrl, task.hash);
    task.status = 'SUCCEEDED';
    task.finishedAt = Date.now();
    tryonByHash.delete(task.hash);
    await writeTryonCache(task.hash, task.image);
    console.log('[tryon] succeeded (qwen-image-edit)', task.id, task.image, 'remaining=' + tryonQuotaRemaining());
  } catch (error) {
    if (!created) await refundTryonQuota();
    if (!created && (error.status === 404 || /model not exist|not found/i.test(error.message))) {
      tryonReady = false;
      tryonFallbackReason = '百炼账号未开通 ' + TRYON_MODEL + '，已回退示例图';
    }
    if (!created && error.status === 403) {
      tryonReady = false;
      tryonFallbackReason = (error.code === 'AllocationQuota.FreeTierOnly' || /free quota|quota exhausted/i.test(String(error.message || '')))
        ? '百炼免费图像额度已用完，请充值或关闭“仅用免费额度”'
        : '百炼 API Key 无试衣模型权限，已回退示例图';
    }
    failTryonTask(task, friendlyTryonError(error));
    console.error('[tryon] qwen-edit failed', error.code || '', error.message, error.cause && error.cause.message || '');
  }
}

async function startTryonTask(task, images, boardMode = false, boardItems = []) {
  if (TRYON_PROVIDER === 'qwen-image-edit') return startQwenEditTryonTask(task, images, boardMode, boardItems);
  if (TRYON_PROVIDER === 'qwen-image') return startQwenTryonTask(task, images, boardMode, boardItems);
  return startAitryonTask(task, images);
}

function tryonOutputImage(output) {
  if (output && output.image_url) return output.image_url;
  const choices = output && Array.isArray(output.choices) ? output.choices : [];
  for (const choice of choices) {
    const content = choice && choice.message && Array.isArray(choice.message.content) ? choice.message.content : [];
    for (const part of content) {
      if (part && part.image) return part.image;
    }
  }
  return '';
}

async function downloadAvatarResult(url, hash) {
  const response = await fetchWithTimeout(url, {}, 45000);
  if (!response.ok) throw new Error('下载形象图片失败 HTTP ' + response.status);
  const contentType = String(response.headers.get('content-type') || 'image/jpeg').toLowerCase();
  const ext = contentType.includes('png') ? 'png' : (contentType.includes('webp') ? 'webp' : 'jpg');
  const filename = 'avatar-' + hash.slice(0, 16) + '-' + Date.now() + '.' + ext;
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw new Error('形象图片为空');
  await writeFile(path.join(resultDir, filename), buffer);
  return '/media/results/' + filename;
}

function avatarPrompt(profile, hasPhoto, style) {
  const p = profile || {};
  const gender = '女性';
  const measurements = [
    '性别 ' + gender,
    '身高 ' + (Number(p.height) || 165) + 'cm',
    '肩宽 ' + (Number(p.shoulder) || 39) + 'cm',
    '胸围 ' + (Number(p.chest) || 84) + 'cm',
    '腰围 ' + (Number(p.waist) || 68) + 'cm',
    '臀围 ' + (Number(p.hips) || 92) + 'cm'
  ].join('，');
  return (hasPhoto
    ? '参考图是用户本人的正面全身照。这是“同一人物”的写实修图，不是重新画一个人：严格保持参考图人物的脸型、五官、发型、肤色、身高、肩宽、胸腰臀比例和腿身比，不要换脸、换人或改变身份。'
      + '只把背景整理成干净的浅灰摄影棚，校正为自然站直、双臂自然下垂、双脚完整的全身构图，保留真实皮肤纹理和自然光影。'
    : '生成一张真实摄影质感的全身人物参考照，人物是普通虚构模特，不代表用户本人；不要生成真实名人或可识别身份的人脸。')
    + '人物设置：' + measurements + '。'
    + '画面要求：写实摄影，真实布料与皮肤质感，5000K 柔和棚拍光，浅灰无缝背景，正面全身，手部完整，头身比自然。'
    + '服装为简洁合身的浅灰或米白基础款，整体氛围偏' + (style || '清爽学院') + '。'
    + '不要卡通、插画、动漫、3D 渲染、矢量图、塑料皮肤、过度磨皮；不要拉长腿、瘦身、改变头身比；不要文字、水印、logo。';
}

async function generateAvatarImage(body) {
  if (!DASHSCOPE_KEY) throw Object.assign(new Error('未配置百炼 Key，暂时不能生成 AI 形象'), {status: 503});
  const rawProfile = body.profile || {};
  const profile = {
    gender: 'female',
    height: Number(rawProfile.height) || 165,
    shoulder: Number(rawProfile.shoulder) || 39,
    chest: Number(rawProfile.chest) || 84,
    waist: Number(rawProfile.waist) || 68,
    hips: Number(rawProfile.hips) || 92
  };
  let photo = null;
  if (body.photo) {
    photo = parseImageDataUrl(body.photo);
    if (!photo) throw Object.assign(new Error('形象参考图格式不支持'), {status: 400});
  }
  const style = String(body.style || '').trim().slice(0, 20);
  const hash = sha256(JSON.stringify({v: 2, model: AVATAR_MODEL, profile, photo: photo ? sha256(photo.buffer) : '', style}));
  const cached = readAvatarCache(hash);
  if (cached) return {image: cached.image, source: 'cache', cached: true};
  if (avatarInFlight.has(hash)) return avatarInFlight.get(hash);

  const task = (async () => {
    const content = [];
    if (photo) {
      const [photoInput] = await prepareQwenImageInputs([photo], AVATAR_MODEL);
      content.push({image: photoInput});
    }
    content.push({text: avatarPrompt(profile, Boolean(photo), style)});
    const response = await fetchWithTimeout(DASHSCOPE_BASE + '/api/v1/services/aigc/image-generation/generation', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + DASHSCOPE_KEY,
        'Content-Type': 'application/json',
        'X-DashScope-Async': 'enable'
      },
      body: JSON.stringify({
        model: AVATAR_MODEL,
        input: {messages: [{role: 'user', content}]},
        parameters: {n: 1, size: '1024*1536', watermark: false, prompt_extend: false, negative_prompt: '卡通、插画、动漫、3D渲染、矢量图、塑料皮肤、过度磨皮、换脸、换人、瘦身、拉长腿、多手、少手、变形、文字、水印、logo'}
      })
    }, 45000);
    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!response.ok) throw Object.assign(new Error(data.message || ('创建形象任务失败 HTTP ' + response.status)), {status: response.status});
    const taskId = data.output && data.output.task_id;
    if (!taskId) throw new Error('形象接口没有返回 task_id');

    for (let i = 0; i < 30; i++) {
      await sleep(4000);
      const resultResponse = await fetchWithTimeout(DASHSCOPE_BASE + '/api/v1/tasks/' + encodeURIComponent(taskId), {
        headers: {Authorization: 'Bearer ' + DASHSCOPE_KEY}
      }, 15000);
      const resultText = await resultResponse.text();
      let result = {};
      try { result = JSON.parse(resultText); } catch {}
      const output = result.output || {};
      if (output.task_status === 'SUCCEEDED') {
        const imageUrl = tryonOutputImage(output);
        if (!imageUrl) throw new Error('形象任务成功但没有返回图片');
        const image = await downloadAvatarResult(imageUrl, hash);
        await writeAvatarCache(hash, image);
        return {image, source: 'dashscope', cached: false};
      }
      if (output.task_status === 'FAILED') throw new Error(output.message || '形象生成失败');
    }
    throw new Error('形象生成超时，请稍后重试');
  })();

  avatarInFlight.set(hash, task);
  try {
    return await task;
  } finally {
    avatarInFlight.delete(hash);
  }
}

async function pollTryonTask(task) {
  if (task.status === 'SUCCEEDED' || task.status === 'FAILED') return task;
  if (!task.dashscopeTaskId) {
    if (Date.now() - task.createdAt > 30000) failTryonTask(task, '试衣任务提交超时');
    return task;
  }
  if (Date.now() - task.lastPollAt < TRYON_POLL_INTERVAL) return task;
  task.lastPollAt = Date.now();

  try {
    const response = await fetchWithTimeout(
      DASHSCOPE_BASE + '/api/v1/tasks/' + encodeURIComponent(task.dashscopeTaskId),
      {headers: {Authorization: 'Bearer ' + DASHSCOPE_KEY}},
      10000
    );
    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    if (!response.ok) {
      const error = Object.assign(new Error(data.message || ('查询试衣任务失败 HTTP ' + response.status)), {
        status: response.status
      });
      task.pollErrors = (task.pollErrors || 0) + 1;
      if (task.pollErrors >= 3 || response.status === 401 || response.status === 403) throw error;
      return task;
    }
    task.pollErrors = 0;
    const output = data.output || {};
    const status = String(output.task_status || '').toUpperCase();
    if (status === 'SUCCEEDED') {
      const imageUrl = tryonOutputImage(output);
      if (!imageUrl) throw new Error('试衣任务成功但没有返回图片');
      task.image = await downloadTryonResult(imageUrl, task.hash);
      task.status = 'SUCCEEDED';
      task.finishedAt = Date.now();
      tryonByHash.delete(task.hash);
      await writeTryonCache(task.hash, task.image);
      console.log('[tryon] succeeded', task.id, task.image);
    } else if (['FAILED', 'CANCELED', 'UNKNOWN'].includes(status)) {
      failTryonTask(task, '百炼试衣失败：' + (output.message || status));
    } else {
      task.status = status === 'PENDING' ? 'PENDING' : 'RUNNING';
    }
  } catch (error) {
    console.error('[tryon] poll', task.id, error.message);
    if (error.status === 401 || error.status === 403) {
      failTryonTask(task, friendlyTryonError(error));
    } else if (Date.now() - task.createdAt > TRYON_TASK_TIMEOUT) {
      failTryonTask(task, friendlyTryonError(error));
    }
  }

  if (task.status !== 'SUCCEEDED' && task.status !== 'FAILED' && Date.now() - task.createdAt > TRYON_TASK_TIMEOUT) {
    failTryonTask(task, '试衣生成超时，请稍后重试');
  }
  return task;
}

function cleanupTryonTasks() {
  const now = Date.now();
  for (const [id, task] of tryonTasks) {
    if (task.finishedAt && now - task.finishedAt > 2 * 60 * 1000) {
      tryonTasks.delete(id);
      if (tryonByHash.get(task.hash) === id) tryonByHash.delete(task.hash);
    } else if (!task.finishedAt && now - task.createdAt > TRYON_TASK_TTL) {
      failTryonTask(task, '试衣任务已过期');
    }
  }
}

function createCachedTryonTask(hash, image) {
  const taskId = 'cache-' + hash.slice(0, 12);
  if (!tryonTasks.has(taskId)) {
    tryonTasks.set(taskId, {
      id: taskId,
      hash,
      status: 'SUCCEEDED',
      image,
      createdAt: Date.now(),
      finishedAt: Date.now()
    });
  }
  return taskId;
}

async function handleApi(req, res, pathname) {
  if(pathname==='/api/inspiration' && req.method==='GET'){
    const {items,ready}=await gallery();
    return sendJson(res,200,{items,ready});
  }
  if(pathname==='/api/reference' && req.method==='POST'){
    const body=await readBody(req,8*1024*1024);
    if(!parseImageDataUrl(body?.image))return sendJson(res,400,{error:'请上传有效参考图。'});
    try{
      const {referenceHints}=await import('./clip.mjs');
      return sendJson(res,200,await referenceHints(body.image));
    }catch{return sendJson(res,422,{error:'本地参考图分析失败，请检查图片。'});}
  }
  if(pathname==='/api/similar' && req.method==='POST'){
    const body=await readBody(req,8*1024*1024);
    if(!body || !(body.id || body.image) || (body.image && !parseImageDataUrl(body.image)))
      return sendJson(res,400,{error:'请选择图库案例，或上传不超过 5 MB 的图片。'});
    if(!Array.isArray(body.items)) body.items=[];
    if(body.items.length>3000) return sendJson(res,400,{error:'单品过多'});
    try{return sendJson(res,200,await similar(body));}
    catch(err){console.warn('[similar]',err.message?.slice(0,150));return sendJson(res,422,{error:'本地检索暂时不可用，请检查图片或刷新图库。'});}
  }
  if (pathname === '/api/health') {
    const mockServices = [];
    if (!ZHIPU_KEY) mockServices.push('vision');
    if (!DASHSCOPE_KEY || !tryonReady) mockServices.push('tryon');
    return sendJson(res, 200, {
      ai: Boolean(ZHIPU_KEY || DASHSCOPE_KEY),
      mock: mockServices.length > 0,
      mockServices,
      provider: [ZHIPU_KEY ? 'zhipu' : '', DASHSCOPE_KEY ? 'dashscope' : 'mock'].filter(Boolean).join('+'),
      vision: ZHIPU_KEY ? 'live' : 'mock',
      recommend: ZHIPU_KEY ? 'live' : 'rules',
      tryon: DASHSCOPE_KEY && tryonReady ? 'live' : 'mock',
      tryonFallbackReason,
      recommendModel: RECOMMEND_MODEL,
      tryonModel: TRYON_MODEL,
      tryonProvider: TRYON_PROVIDER,
      avatarModel: AVATAR_MODEL,
      tryonDailyLimit: TRYON_DAILY_LIMIT,
      tryonUsedToday: tryonUsage.date === todayKey() ? tryonUsage.count : 0
    });
  }

  if (pathname === '/api/vision' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body.image || typeof body.image !== 'string') return sendJson(res, 400, {error: '请先选择一张照片'});
    const kind = body.kind === 'style' ? 'style' : body.kind === 'style-custom' ? 'style-custom' : (body.kind === 'outfit' ? 'outfit' : 'item');
    if (!ZHIPU_KEY) return mockVision(res, kind);

    const cacheKey = kind + ':' + (kind === 'outfit' ? 'outfit:v12:' : kind === 'style-custom' ? 'style-custom:v4:' : 'v3:') + sha256(body.image);
    const cached = readVisionCache(cacheKey);
    if (cached) return sendJson(res, 200, {result: cached.result, source: 'cache', cached: true});

    if (visionInFlight.has(cacheKey)) {
      try {
        const payload = await visionInFlight.get(cacheKey);
        return sendJson(res, 200, payload);
      } catch (error) {
        return sendJson(res, 502, {error: friendlyVisionError(error)});
      }
    }

    const task = (async () => {
      const models = ['glm-4.6v-flash', 'glm-4v-flash'];
      let result;
      let resultSource = 'zhipu';
      if (kind === 'outfit') {
        let items = [];
        if (DASHSCOPE_KEY) {
          try {
            items = await detectOutfitWithQwen(body.image);
            if (items.length) resultSource = 'qwen3-vl';
          } catch (error) {
            console.error('[vision] qwen outfit fallback', error.status || '', error.message || '');
          }
        }
        if (!items.length) {
          const callOutfit = prompt => callZhipu({
            temperature: 0.1,
            max_tokens: 1000,
            thinking: {type: 'disabled'},
            messages: [{
              role: 'user',
              content: [
                {type: 'image_url', image_url: {url: body.image}},
                {type: 'text', text: prompt}
              ]
            }]
          }, models);
          const outcomes = await Promise.allSettled([callOutfit(OUTFIT_PROMPT), callOutfit(OUTFIT_EXTRA_PROMPT)]);
          const groups = [];
          let raw = '';
          for (const outcome of outcomes) {
            if (outcome.status === 'fulfilled') {
              const text = visionText(outcome.value);
              raw += text + '\n';
              const group = parseOutfitText(text);
              if (group.length) groups.push(group);
            } else {
              const reason = outcome.reason || {};
              console.error('[vision] outfit pass', reason.code || '', reason.message || '');
            }
          }
          items = mergeShoePairs(mergeOutfitItems(groups));
          if (!items.length) console.error('[vision] raw response', raw.slice(0, 1600));
        }
        if (!items.length) throw new Error('没有从这张照片里拆出可归档的衣物');
        result = {items};
      } else {
        const prompt = kind === 'style' ? STYLE_PROMPT : kind === 'style-custom' ? STYLE_CUSTOM_PROMPT : ITEM_PROMPT;
        const data = await callZhipu({
          temperature: 0.1,
          max_tokens: 900,
          messages: [{
            role: 'user',
            content: [
              {type: 'image_url', image_url: {url: body.image}},
              {type: 'text', text: prompt}
            ]
          }]
        }, models);
        const text = visionText(data);
        const parsed = extractJson(text);
        if (!parsed) {
          console.error('[vision] raw response', String(text).slice(0, 1600));
          throw new Error('模型没有返回可用的 JSON');
        }
        if (kind === 'style') {
          const summary = String(parsed.summary || '').trim().slice(0, 200);
          if (!STYLE_SET.has(parsed.style) || !summary) throw new Error('风格结果不完整');
          result = {style: parsed.style, summary};
        } else if (kind === 'style-custom') {
          const name = String(parsed.name || '').trim().slice(0, 12);
          const summary = String(parsed.summary || '').trim().slice(0, 200);
          const note = String(parsed.note || '').trim().slice(0, 18) || summary.slice(0, 12);
          const keywords = Array.isArray(parsed.keywords)
            ? [...new Set(parsed.keywords.map(value => String(value || '').trim()).filter(Boolean))].slice(0, 8)
            : [];
          const keywordText = [name, note, summary].join(' ');
          const keywordBank = ['衬衫','T恤','Polo','针织','开衫','马甲','卫衣','外套','风衣','大衣','羽绒','棉服','西装','夹克','牛仔','工装','半裙','百褶','直筒','阔腿','牛仔裤','运动鞋','帆布鞋','乐福鞋','玛丽珍','靴','条纹','格纹','蕾丝','真丝','灯芯绒','奶油','浅粉','深蓝','藏青','黑色','白色','灰色','驼色','棕色','卡其','银灰','酒红','低饱和'];
          if (!keywords.length) keywords.push(...keywordBank.filter(keyword => keywordText.includes(keyword)).slice(0, 8));
          if (!name || !summary) throw new Error('自定义风格结果不完整');
          result = {name, note, summary, keywords, baseStyle: STYLE_SET.has(parsed.baseStyle) ? parsed.baseStyle : 'campus'};
        } else {
          result = normalizeItem(parsed);
          if (!result) throw new Error('单品结果不完整');
        }
      }
      await writeVisionCache(cacheKey, {kind, result});
      return {result, source: resultSource};
    })();

    visionInFlight.set(cacheKey, task);
    try {
      const payload = await task;
      return sendJson(res, 200, payload);
    } catch (error) {
      console.error('[vision]', error.code || '', error.message);
      return sendJson(res, 502, {error: friendlyVisionError(error)});
    } finally {
      visionInFlight.delete(cacheKey);
    }
  }

  if (pathname === '/api/recommend' && req.method === 'POST') {
    const body = await readBody(req);
    body.gender = 'female';
    body.age = Math.max(15, Math.min(35, Math.round(Number(body.age) || 22)));
    const candidates = validLooks(body);
    body.candidates = candidates;
    if (!candidates.length) return sendJson(res, 400, {error: '衣橱里还没有足够的单品'});
    const cacheKey = recommendationCacheKey(body);
    const cached = readRecommendationCache(cacheKey);
    if (cached) return sendJson(res, 200, Object.assign({}, cached, {cached: true}));

    if (recommendationInFlight.has(cacheKey)) {
      const payload = await recommendationInFlight.get(cacheKey);
      return sendJson(res, 200, payload);
    }

    const task = (async () => {
      let payload;
      try {
        if (!ZHIPU_KEY && !DASHSCOPE_KEY) throw new Error('未配置推荐服务');
        payload = await recommendWithModel(body);
      } catch (error) {
        console.error('[recommend]', error.code || '', error.message);
        payload = {results: ruleRecommendations(body), source: 'rules'};
      }
      await writeRecommendationCache(
        cacheKey,
        payload,
        payload.source === 'zhipu' || payload.source === 'dashscope' ? RECOMMEND_CACHE_TTL : RECOMMEND_RULES_TTL
      );
      return payload;
    })();

    recommendationInFlight.set(cacheKey, task);
    try {
      return sendJson(res, 200, await task);
    } finally {
      recommendationInFlight.delete(cacheKey);
    }
  }

  if (pathname === '/api/avatar' && req.method === 'POST') {
    const body = await readBody(req);
    try {
      const result = await generateAvatarImage(body);
      return sendJson(res, 200, result);
    } catch (error) {
      console.error('[avatar]', error.status || '', error.code || '', error.message);
      return sendJson(res, error.status || 502, {error: error.status === 503 ? error.message : ('AI 形象生成失败：' + (error.message || '未知错误'))});
    }
  }

  if (pathname === '/api/tryon' && req.method === 'POST') {
    const body = await readBody(req);
    const boardMode = Boolean(body.board);
    const boardItems = boardMode && Array.isArray(body.boardItems)
      ? body.boardItems
        .filter(item => item && ['上装', '中层', '外套', '下装', '鞋履', '配饰'].includes(item.category) && item.name)
        .slice(0, 6)
        .map(item => ({category: item.category, name: String(item.name).slice(0, 30)}))
      : [];
    if (boardMode && !['qwen-image', 'qwen-image-edit'].includes(TRYON_PROVIDER)) {
      return sendJson(res, 400, {error: '当前试衣服务不支持搭配板模式，请取消勾选后重试'});
    }
    if (!boardMode && (!body.person || !body.top || !body.bottom)) {
      return sendJson(res, 400, {error: '请先设置数字形象照片，并选择有照片的上装和下装'});
    }
    if (boardMode && (!body.person || !body.board)) {
      return sendJson(res, 400, {error: '请先设置数字形象照片，并生成搭配板'});
    }
    const images = (boardMode ? [body.person, body.board] : [body.person, body.top, body.bottom]).map(parseImageDataUrl);
    if (images.some(image => !image)) {
      return sendJson(res, 400, {error: '试衣图片需为 JPG/PNG，且单张不超过 5MB'});
    }

    const hash = boardMode
      ? sha256(Buffer.concat([
        Buffer.from('model:' + TRYON_MODEL + ';board:1;items:' + JSON.stringify(boardItems) + ';'),
        ...images.flatMap((image, index) => [Buffer.from('img' + index + ':'), image.buffer])
      ]))
      : sha256(Buffer.concat([
        Buffer.from('model:' + TRYON_MODEL + ';'),
        Buffer.from('person:'), images[0].buffer,
        Buffer.from('top:'), images[1].buffer,
        Buffer.from('bottom:'), images[2].buffer
      ]));
    const cached = readTryonCache(hash);
    if (cached) {
      return sendJson(res, 200, {taskId: createCachedTryonTask(hash, cached.image), cached: true});
    }

    cleanupTryonTasks();
    const existingTaskId = tryonByHash.get(hash);
    if (existingTaskId && tryonTasks.has(existingTaskId)) {
      return sendJson(res, 200, {taskId: existingTaskId, reused: true});
    }

    if (!DASHSCOPE_KEY || !tryonReady) {
      const taskId = 'mock-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      tryonTasks.set(taskId, {id: taskId, hash, status: 'RUNNING', createdAt: Date.now(), mock: true});
      return sendJson(res, 200, {taskId, fallback: tryonFallbackReason || ''});
    }

    const active = [...tryonTasks.values()].filter(task => ['PENDING', 'RUNNING'].includes(task.status)).length;
    if (active >= 1) {
      return sendJson(res, 429, {error: '已有一个试衣任务在生成，请等它完成后再试'});
    }

    if (tryonQuotaRemaining() <= 0) {
      return sendJson(res, 429, {error: '今日 AI 试衣次数已用完，明天再试；已生成的搭配仍可复用'});
    }

    await reserveTryonQuota();
    const taskId = 'tryon-' + randomUUID().slice(0, 8);
    const task = {
      id: taskId,
      hash,
      status: 'RUNNING',
      createdAt: Date.now(),
      lastPollAt: 0,
      dashscopeTaskId: '',
      image: '',
      error: ''
    };
    tryonTasks.set(taskId, task);
    tryonByHash.set(hash, taskId);
    startTryonTask(task, images, boardMode, boardItems).catch(error => console.error('[tryon] unhandled', error.message));
    return sendJson(res, 200, {taskId, model: TRYON_MODEL});
  }

  if (pathname.startsWith('/api/tryon/') && req.method === 'GET') {
    const taskId = decodeURIComponent(pathname.slice('/api/tryon/'.length));
    const task = tryonTasks.get(taskId);
    if (!task) return sendJson(res, 404, {error: '试衣任务不存在或已过期'});

    if (task.mock) {
      const elapsed = Date.now() - task.createdAt;
      if (elapsed < 4000) return sendJson(res, 200, {status: 'RUNNING'});
      tryonTasks.delete(taskId);
      return sendJson(res, 200, {status: 'SUCCEEDED', image: '/media/mock-tryon.svg'});
    }

    const updated = await pollTryonTask(task);
    if (updated.status === 'SUCCEEDED') {
      return sendJson(res, 200, {status: 'SUCCEEDED', image: updated.image, cached: taskId.startsWith('cache-')});
    }
    if (updated.status === 'FAILED') {
      return sendJson(res, 200, {status: 'FAILED', error: updated.error || '试衣失败'});
    }
    return sendJson(res, 200, {status: updated.status === 'PENDING' ? 'PENDING' : 'RUNNING'});
  }

  return sendJson(res, 404, {error: '接口不存在：' + pathname});
}

async function serveFile(res, filePath, method) {
  const info = await stat(filePath);
  if (!info.isFile()) throw new Error('not a file');
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=300'
  });
  if (method === 'HEAD') return res.end();
  res.end(await readFile(filePath));
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    return sendJson(res, 400, {error: '地址格式错误'});
  }

  try {
    if (pathname.startsWith('/api/')) return await handleApi(req, res, pathname);

    if (pathname === '/media/mock-tryon.svg') {
      res.writeHead(200, {'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store'});
      return res.end(mockTryonSvg);
    }

    if (pathname.startsWith('/media/results/')) {
      const name = pathname.slice('/media/results/'.length);
      if (!/^[a-z0-9._-]+$/i.test(name) || name.startsWith('.')) {
        return sendJson(res, 404, {error: '图片不存在'});
      }
      if (method !== 'GET' && method !== 'HEAD') return sendJson(res, 405, {error: '只支持 GET'});
      return await serveFile(res, path.join(resultDir, name), method);
    }

    if (method !== 'GET' && method !== 'HEAD') return sendJson(res, 405, {error: '只支持 GET'});

    let relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (relative.split('/').some(segment => segment.startsWith('.'))) {
      return sendJson(res, 404, {error: '文件不存在'});
    }
    const filePath = path.resolve(publicDir, relative);
    if (filePath !== publicDir && !filePath.startsWith(publicDir + path.sep)) {
      return sendJson(res, 403, {error: '禁止访问'});
    }
    await serveFile(res, filePath, method);
  } catch (error) {
    if (error.code === 'ENOENT' || error.message === 'not a file') {
      res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
      return res.end('404 · 页面不存在');
    }
    const status = error.status || 500;
    console.error('[error]', method, pathname, error.message);
    sendJson(res, status, {error: error.message || '服务器内部错误'});
  }
});

function lanAddresses() {
  const list = [];
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const item of addresses || []) {
      if (item.family === 'IPv4' && !item.internal) list.push(item.address);
    }
  }
  return [...new Set(list)];
}

await initStorage();

server.listen(PORT, '0.0.0.0', () => {
  console.log('衣序演示服务已启动');
  console.log('  本机:   http://127.0.0.1:' + PORT + '/');
  console.log('  主机名: http://' + os.hostname() + '.local:' + PORT + '/');
  for (const ip of lanAddresses()) console.log('  局域网: http://' + ip + ':' + PORT + '/');
  console.log('  静态目录: ' + publicDir);
  console.log('  接口: /api/health /api/vision /api/recommend /api/tryon');
  console.log('  AI 识别: ' + (ZHIPU_KEY ? '智谱 glm-4.6v-flash（繁忙自动降级 glm-4v-flash）' : 'Mock（未配置 ZHIPU_API_KEY）'));
  console.log('  AI 推荐: ' + ((DASHSCOPE_KEY || ZHIPU_KEY) ? RECOMMEND_MODEL + '（失败先回退 qwen3.7-plus，再回退规则）' : '规则推荐（未配置模型 Key）'));
  console.log('  AI 试衣: ' + (DASHSCOPE_KEY && tryonReady
    ? TRYON_MODEL + '（每日上限 ' + TRYON_DAILY_LIMIT + ' 张，缓存复用）'
    : 'Mock（' + (tryonFallbackReason || '未配置 DASHSCOPE_API_KEY') + '）'));
  console.log('  缓存/结果目录: ' + cacheDir + ' / ' + resultDir);
  console.log('  按 Ctrl+C 停止');
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error('端口 ' + PORT + ' 已被占用，请先关闭占用程序，或在 .env 里改 PORT。');
    process.exit(1);
  }
  throw error;
});
