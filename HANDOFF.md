# 衣序 YIXU · AI 穿搭库交接文档

更新：2026-12-09
仓库：https://github.com/yuanrenyi0625-bit/-.git

## 0. 一句话现状

五个页面的前端、衣橱管理、天气、单品识别、风格识别、全身照批量拆衣、男女数字形象、今日推荐已经能跑；AI 试衣后端已改用百炼 `qwen-image-3.0-pro` 做“人物图 + 上装图 + 下装图”的图像编辑式试穿，实测约 20 秒出图，结果落盘并缓存，手动勾选搭配板时把鞋履/配饰也拼进去；AI 数字形象用 `qwen-image-2.1-pro`，同参数缓存。旧的 `aitryon-plus` 已于 2026-10-10 下线，模型广场搜不到，不要再按旧文档找它。课程展示时打开 `http://YUANYI.local:8000/`，`/api/health` 正常应显示 `tryon:"live"`。

## 1. Mock 是什么（先看这一节）

**Mock 就是“假后端”或“模拟接口”。** 它不是一个 AI 模型，也不会真的分析图片、搭配衣服或生成试衣图；它收到请求后，直接返回提前写死的示例数据。目的是让前端在没有密钥、没有网络、模型限流的时候，仍然能把页面流程跑通。

可以把它想成餐厅的**样品菜**：真正的厨师（模型）还没上班，服务员先端一盘固定的样品，让你确认盘子怎么摆、菜怎么上。样品看起来像真的，但不能吃，也不能当成厨师的作品。

### 1.1 本项目的 Mock 具体假在哪里

| 接口 | 当前行为 | 说明 |
|---|---|---|
| `POST /api/tryon` | 优先调百炼 `qwen-image-3.0-pro`：把人物、上装、下装三张 data URL 和提示词提交为异步图像编辑任务 → 轮询 → 下载结果到 `data/results/`。模型不可用或调用失败时，自动返回 `mock-...` 任务和固定 SVG `/media/mock-tryon.svg` | 真实路径已实测；`qwen-image-3.0-pro` 在模型广场可选，旧的 `aitryon-plus` 已下线 |
| `POST /api/vision` | 没配 `ZHIPU_API_KEY` 时返回固定“浅蓝牛津纺衬衫 / 上装 / 雾蓝 / #9eb3c4 / 2 / campus” | `kind:"item"`/`"style"`/`"style-custom"` 走智谱 `glm-4.6v-flash`，繁忙降级 `glm-4v-flash`；`kind:"outfit"` 优先百炼 `qwen3-vl-plus` 批量拆衣，失败回退智谱 |
| `POST /api/recommend` | 已接真实：`qwen4-max` 从候选里选 3 套并写理由，失败回退 `qwen3.7-plus`，再失败回退规则 | 不再是 Mock；健康检查里 `recommend: "live"` |
| `POST /api/avatar` | 优先调 `qwen-image-2.1-pro`，按五围和可选参考照生成插画；失败回退 SVG 比例图 | 同一人物参数 + 模型名走缓存，换模型不会误用旧图 |

另外两类“示例数据”不是接口 Mock，但演示时也要知道：

- **示例天气**：Open-Meteo 请求失败时，前端用 `sampleWeather()` 回退，页面会标“示例天气”。
- **示例衣物 / 示例搭配**：前端内置 `seedItems`、`demoFit`，第一次打开衣橱就有衣服可点；这些是演示数据，不是用户上传的真实衣橱。`seedItems` 目前 28 件，覆盖六个风格，包含 12 件本轮新增的风格代表单品和羽绒服/加绒防寒单品；旧浏览器数据按 `seedVersion=8` 合并一次，会先删掉 10 件旧默认基础款（tee、blue、polo、blazer、jean、trouser、skirt、bag、cap、bomber），再补入新款，不覆盖用户自己上传的单品。

### 1.2 怎么一眼判断当前是不是 Mock

1. 打开 `http://127.0.0.1:8000/api/health`，当前正常应返回：

```json
{
  "ai": true,
  "mock": false,
  "mockServices": [],
  "provider": "zhipu+dashscope",
  "vision": "live",
  "recommend": "live",
  "tryon": "live",
  "tryonFallbackReason": "",
  "tryonModel": "qwen-image-3.0-pro",
  "tryonProvider": "qwen-image"
}
```

- `vision: "live"`：识别是真实模型。
- `recommend: "live"`：推荐已接真实文本模型；失败时会回退规则。
- `mock: false`：当前没有 Mock 服务；如果试衣失败，`tryon` 会变 `mock`、`mockServices` 会出现 `tryon`。
- `tryonFallbackReason`：试衣为什么回退；为空且 `tryon:"live"` 说明真实模型可用。

注意：qwen 图像模型不在启动时探测额度，避免空请求也扣额度；`tryon:"live"` 只代表配置可用，免费额度是否还有效要以第一次真实出图为准。当前试衣 `qwen-image-3.0-pro`、形象 `qwen-image-2.1-pro` 各有约 10 张免费额度；`qwen-image-3.0` 已耗尽，`qwen-image-2.0` 虽有 100 张但不接受当前 Base64 输入，`qwen-image-2.1-turbo` 约 4 分钟偏慢。额度有限，演示前先用缓存结果或只跑一次。

2. 页面右上角：
   - `联机演示 · 示例`：连上了后端，但还有 Mock 服务（试衣失败时会出现）。
   - `联机演示`：全部真实（当前就是这个）。
   - `本地演示`：没连上后端，走纯前端离线数据。
   - 注意：前端用一个全局 `mock` 标志控制所有“示例”标签。试衣回退时标志变 `true`，推荐卡片也会跟着显示“示例”；当前 `tryon:"live"`、`mock:false`，所以标签是“联机演示”。

3. 衣物识别弹窗：
   - “将照片发送给智谱视觉模型……”：真实识别。
   - “未配置识别 Key，将返回本地示例标签”：Mock 识别。

4. 试衣面板：
   - “Mock 模式用示例结果演示换装流程，不会上传真实照片”：当前就是 Mock 试衣。
   - 真实接入后会改成“会将这三张图片发送给试衣服务”。

5. 推荐卡片：已接真实模型，正常情况下是模型写出的标题和理由；模型超时/返回不合法时，接口自动回退规则推荐，页面仍能出 3 套。

### 1.3 为什么保留 Mock

- **演示保险**：模型限流、断网、没带密钥时，页面不至于开天窗。
- **前端先行**：做页面的人不用等后端和密钥，就能把上传、保存、推荐、试衣的交互全部调通。
- **成本可控**：试衣按张计费，彩排时不应反复烧真实额度。

### 1.4 什么时候应该去掉 Mock

真实试衣接完并稳定后，删除 `server/server.mjs` 里对应的 Mock 分支，或者把它改成“真实失败后的降级”，同时把页面上的“示例”标签去掉。**只要还有 Mock，就必须在界面和讲解里标出来，不能把示例说成模型生成。**

## 1.5 本轮风格化衣橱与自定义风格

- 默认衣橱从旧版基础款升级为 28 件风格化种子，`seedVersion=8`。新增 12 件：橄榄球衫、卡其长风衣、奶油短款开衫、灰蓝机能夹克、棕格针织马甲、黑色立体大衣、黑色短款羽绒服、米白长款羽绒服、驼色双面呢大衣、黑色高领加绒打底、深灰加绒直筒裤、黑色防滑雪地靴；同时删除 `tee/blue/polo/blazer/jean/trouser/skirt/bag/cap/bomber` 这 10 件旧默认基础款。用户自己上传的单品不会被自动删除。
- 推荐把保暖分为 1–4 级，按体感温度设定目标：25°C 以上 1 级、17°C 以上 2 级、8°C 以上 3 级、8°C 以下 4 级。8°C 以下过滤短袖/无袖上装，5°C 以下对内搭和鞋履加罚并过滤薄底运动鞋，0°C 以下要求厚外套；推荐理由会写明体感温度和外套。
- 北京实时 -6°C、体感 -10°C 实测：三套主推都不再出现短袖或薄底运动鞋，卡片主图直接展示上装、下装、米白长款羽绒服和黑色厚底/雪地靴；另搭配饰放在“另搭”一行。
- 数字形象页新增年龄输入（默认 22），推荐请求会带 `age`；后端提示词明确面向 19–35 岁大学生和上班族，避免老气或过度成熟。
- 风格库支持上传一张穿搭图，调用 `POST /api/vision` 的 `kind:"style-custom"`：模型返回 `name`、`note`、`summary`、`keywords`、`baseStyle`，前端展示可修改的名称，用户确认后生成 `custom-...` 风格并持久化到浏览器本地数据；风格库和推荐下拉框都会出现，推荐评分按关键词和 `baseStyle` 匹配。
- 首次实测用浅粉衬衫、深蓝牛仔裤、白鞋的全身图生成了“简约优雅”，刷新后仍在；后端关键词为空时会从名称/描述中兜底提取颜色、材质和单品词，复测返回了衬衫、牛仔、运动鞋、浅粉、深蓝等关键词。

## 2. 真实 / 模拟对照表

| 功能 | 当前状态 | 实现位置 | 说明 |
|---|---|---|---|
| 五个页面与导航 | 真实可用 | `public/yixu-offline.html` | 今日穿搭、我的衣橱、我的风格库、我的数字形象、虚拟试衣间 |
| 衣橱增删改查 | 真实可用 | 前端 IndexedDB / localStorage | 数据在浏览器本地，换电脑或清缓存会丢 |
| 上传图片与压缩 | 真实可用 | 前端 `imageFile()` | 压缩成 JPEG data URL，再送识别 |
| 当天天气 | 真实 | 前端调 Open-Meteo | 免费、免 Key；失败回退示例天气 |
| 单品识别 | 真实 | `server.mjs` → 智谱 | `glm-4.6v-flash` 主模型，`glm-4v-flash` 备用；返回风格多标签、版型、长度、材质、图案、正式度、张扬度、细节 |
| 风格识别 | 真实 | 同上 | 返回 6 类风格之一 + 配色/版型/材质摘要 |
| 今日推荐 | 真实（失败回退规则） | `server.mjs /api/recommend` | 规则先筛 12 套候选，`qwen4-max` 选 3 套写理由，失败回退 `qwen3.7-plus`；候选带版型/材质/图案/正式度/张扬度 |
| AI 试衣 | 真实（qwen-image-3.0-pro） | `server.mjs /api/tryon` | 默认人物/上装/下装三张 data URL；勾选搭配板后改成人+搭配板两张；异步图像编辑 → 轮询 → 保存到 `data/results/`；推荐后自动给第一套生成一张 |
| AI 数字形象 | 真实（风格化示意） | `server.mjs /api/avatar` + 前端 | 按性别和五围尺寸生成形象插画，可选参考全身照；同参数缓存；SVG 比例图保留 |
| 数字形象 | 真实（示意级） | 前端 SVG `avatarSvg()` | 按性别、身高、肩宽、腰围等画二维比例图，不是照片级 3D |
| 男女选项 | 真实可用 | 前端 `#avatar` + `/api/avatar` | 女/男切换会载入基础尺寸，推荐男性会过滤裙装；AI 形象提示词带性别 |

## 3. 怎么运行

### 3.1 环境

- 需要 Node.js 18 或更高版本（服务端用了内置 `fetch`）。
- 不需要 `npm install`，`server.mjs` 是零依赖。
- 没有 Node 时，`启动演示.bat` 会退回 Python 静态服务器；这时只能看页面，`/api/*` 不可用，识别、推荐、试衣都会退化成离线演示。

### 3.2 启动

双击项目根目录的 `启动演示.bat`，或在 PowerShell 里：

```powershell
Set-Location 'E:\yuanr\深圳理工大学\大二上\大模型'
node server\server.mjs
```

启动后窗口会打印：

```text
本机:   http://127.0.0.1:8000/
主机名: http://yuanyi.local:8000/
局域网: http://10.17.253.211:8000/
```

优先用 `YUANYI.local`，因为校园网是 DHCP，IP 会变。队友必须连同一个 Wi-Fi；手机打不开时先关移动数据，再考虑校园 Wi-Fi 是否开了客户端隔离。

### 3.3 密钥

根目录 `.env`：

```dotenv
PORT=8000
ZHIPU_API_KEY=你的完整Key
RECOMMEND_MODEL=qwen4-max
DASHSCOPE_API_KEY=你的百炼Key
DASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com
TRYON_PROVIDER=qwen-image
TRYON_MODEL=qwen-image-3.0-pro
TRYON_DAILY_LIMIT=20
```

`.env` 已在 `.gitignore` 里，不会进仓库；不要把它复制到 `public/`，也不要把 Key 写进前端。没有 Key 时，识别会走 Mock，推荐会回退规则，试衣会回退示例图，页面仍然能演示。百炼 Key 必须与**华北2（北京）**业务空间匹配；当前 `qwen-image-3.0-pro` 已实测可出图。`DASHSCOPE_BASE_URL` 用标准 `https://dashscope.aliyuncs.com`，不要填 `ws-....maas.aliyuncs.com` 工作空间地址（实测 403）。

## 4. 目录结构

```text
大模型/
├─ public/                    只对浏览器开放
│  ├─ yixu-offline.html       主页面，五个页面和前端逻辑都在这一个文件
│  └─ index.html              根路径跳转到主页面
├─ server/
│  └─ server.mjs              Node 零依赖静态服务 + API
├─ data/
│  ├─ uploads/                预留上传目录，不对外
│  ├─ cache/                  推荐/识别/试衣缓存与试衣额度（不对外）
│  └─ results/                真实试衣结果图，经 /media/results/ 提供
├─ .env                       真实密钥，绝不提交
├─ .env.example               密钥模板
├─ .gitignore
├─ 启动演示.bat
├─ AGENTS.md                  给 AI 协作者的项目说明
├─ 分工与接口说明.md          A/B 分工、接口契约、API 申请方式
└─ HANDOFF.md                 本文
```

只把 `public/` 暴露给浏览器；`server/`、`.env`、`data/`、备份文件都不应该能通过 URL 访问。

## 5. 本地接口契约

### `GET /api/health`

```json
{
  "ai": true,
  "mock": false,
  "mockServices": [],
  "provider": "zhipu+dashscope",
  "vision": "live",
  "recommend": "live",
  "tryon": "live",
  "tryonFallbackReason": "",
  "tryonModel": "qwen-image-3.0-pro",
  "tryonProvider": "qwen-image"
}
```

### `POST /api/vision`

请求：

```json
{
  "kind": "item",
  "image": "data:image/jpeg;base64,..."
}
```

`kind` 为 `item` 时返回：

```json
{
  "result": {
    "name": "蓝色衬衫",
    "category": "上装",
    "color": "浅蓝",
    "hex": "#87CEEB",
    "warmth": 2,
    "style": "campus"
  },
  "source": "zhipu"
}
```

`kind` 为 `style` 时返回：

```json
{
  "result": {
    "style": "campus",
    "summary": "浅蓝色衬衫，简约设计，适合校园风……"
  },
  "source": "zhipu"
}
```

### 穿搭照批量拆衣（`kind: "outfit"`）

衣橱页“从穿搭照添加”只调一次 `/api/vision`，`kind` 传 `outfit`；支持真人全身照和平铺穿搭图。后端优先用 `qwen3-vl-plus` 双通道拆分（上装/下装/外套 + 鞋履/配饰），千问不可用时回退智谱双通道：

```json
{
  "result": {
    "items": [
      {
        "name": "灰白细条纹长袖衬衫",
        "category": "上装",
        "color": "灰白",
        "hex": "#D8D8D2",
        "warmth": 2,
        "styles": ["campus", "retro"],
        "box": { "x": 0.3, "y": 0.232, "w": 0.372, "h": 0.358 }
      }
    ]
  },
  "source": "zhipu"
}
```

- 最多 8 件，按外到内、上到下；同一件只出现一次，鞋履一双算一件。
- `box` 是 0–1000 的归一化坐标 `[x1,y1,x2,y2]`，也接受 `{x,y,w,h}`；后端统一转成 `{x,y,w,h}`（0–1）。
- 前端用 `cropImage()` 按框裁切，生成列表支持勾选、改名、改分类、全选，确认后一次性写入 `state.data.items` 和 IndexedDB。
- 模型偶尔不给鞋履/配饰返回有效框，前端按分类回退裁切；配饰回退可能带上半身，属于已知限制。
- 缓存键 `outfit:v3:<sha256(image)>`；prompt 固定“不要思考”，否则推理文字会截断 JSON。

固定枚举：

- `category`：`上装 / 下装 / 外套 / 鞋履 / 配饰`
- `styles`：`campus / formal / romantic / street / retro / avant`（多选，1–3 个）
- `silhouette`：`修身 / 常规 / 宽松 / 廓形`
- `length`：`短款 / 常规 / 长款`
- `material`：`棉 / 牛仔 / 针织 / 西装面料 / 皮革 / 尼龙 / 雪纺 / 其他`
- `pattern`：`纯色 / 条纹 / 格纹 / 印花 / 拼接 / 其他`
- `formality` / `boldness`：`1–5`
- `warmth`：`1 / 2 / 3`
- `hex`：`#RRGGBB`

### `POST /api/recommend`

请求里有 `candidates`、`style`、`scene`、`weather`；返回：

```json
{
  "results": [
    { "id": "候选里的 id", "title": "短标题", "reason": "搭配理由" }
  ]
}
```

已接真实模型：规则先筛出最多 12 套候选，服务端把候选 id、单品、天气、场景、风格交给 `qwen4-max`，要求只返回 3 个候选 id + 标题 + 理由；服务端校验 id 必须存在。`qwen4-max` 超时或返回不合法时先试 `qwen3.7-plus`，仍失败才回退 `ruleRecommendations()`，仍然返回 3 套。

### `POST /api/tryon`

默认请求：

```json
{ "person": "data:image/...", "top": "data:image/...", "bottom": "data:image/..." }
```

勾选“搭配板”后请求：

```json
{
  "person": "data:image/...",
  "board": "data:image/jpeg;base64,...",
  "boardItems": [
    {"category":"上装","name":"奶油白基础 T 恤"},
    {"category":"下装","name":"靛蓝直筒牛仔裤"},
    {"category":"鞋履","name":"奶白帆布鞋"},
    {"category":"配饰","name":"橘色灯芯绒棒球帽"}
  ]
}
```

返回 `{ "taskId": "mock-..." }`（回退）或 `{ "taskId": "tryon-...", "model": "qwen-image-3.0-pro" }`（真实任务）；轮询 `GET /api/tryon/:id`：

```json
{ "status": "SUCCEEDED", "image": "/media/results/tryon-xxxx.png" }
```

默认模式把人物/上装/下装三张 data URL 放进 `qwen-image-3.0-pro` 的异步图像编辑请求；搭配板模式把“人物 + 五格搭配板”两张图送进去，仍然是**一次调用**。`qwen-image-3.0` 系列最多 3 张输入图，搭配板就是为了绕开这个限制。相同请求 30 天内复用缓存；每日最多 `TRYON_DAILY_LIMIT` 张，同时只允许 1 个活跃任务。失败会退回额度。

实测说明：默认三图模式约 20 秒、稳定；搭配板模式能带上鞋履，但配饰位置不稳，曾把棒球帽生成成斜挎包。演示时默认不勾选，需要展示鞋包时再勾选。

### 缓存、合并与额度

- 推荐：`data/cache/recommend.json`，真实结果 6 小时、规则结果 10 分钟；相同请求第二次直接命中，不再调模型。
- 识别：`data/cache/vision.json`，7 天，最多 80 条；按图片 SHA-256 命中。
- 试衣：`data/cache/tryon.json`，30 天，最多 60 条；默认三图和搭配板分别缓存。
- 额度：`data/cache/usage.json` 按天记录已用张数，失败/模型不存在会退回。
- 合并：同一推荐或识别请求并发进来时只打一次模型，其余请求等同一个 Promise。
- 结果图：真实试衣保存到 `data/results/`，通过 `/media/results/<文件名>` 访问；`.gitignore` 已忽略 `data/cache/`、`data/results/`。

## 5.5 AI 数字形象

`POST /api/avatar`：

```json
{
  "profile": {"gender":"female","height":165,"shoulder":39,"chest":84,"waist":68,"hips":92},
  "photo": "data:image/... 可选",
  "style": "清爽学院"
}
```

返回：

```json
{ "image": "/media/results/avatar-xxxx.png", "source": "dashscope", "cached": false }
```

- `gender` 取 `female` 或 `male`；前端切性别会载入该性别的基础尺寸，之后仍可逐项修改。
- 有 photo 时用参考图做图生图，保持脸型、发型、性别和大致体型；没有 photo 时生成虚构人物插画。
- 生成结果保存在 `data/results/`，按“模型 + 性别 + 尺寸 + 照片 + 风格”哈希缓存 30 天，同一套参数不会重复扣图片额度；换 `AVATAR_MODEL` 会生成新图，不会误用旧模型结果。
- 这是风格化示意，不是严格人体建模；SVG 比例图继续保留，可随时切回。

## 6. 真实识别是怎么接的

- 接口：`https://open.bigmodel.cn/api/paas/v4/chat/completions`
- 鉴权：`Authorization: Bearer <ZHIPU_API_KEY>`
- 主模型：`glm-4.6v-flash`
- 备用模型：`glm-4v-flash`
- 图片：Base64 data URL，单张控制在 5 MB 以内
- 超时：前端 45 秒；服务端单模型 45 秒
- 主模型返回 `429 / 1305` 时，服务端自动换备用模型；两个都繁忙时返回 502，前端提示“模型当前访问量过大，请 30 秒后再试”

免费视觉模型并发很低，彩排时不要连续快速点“AI 识别”。如果主模型一直 429，备用模型通常还能用；两个都不行就等 30–90 秒。

## 7. 已知问题与下一步

### 已知问题

- 今日推荐已接 `qwen4-max`，实测同一请求约 2–3 秒返回合法 3 套；失败时先回退 `qwen3.7-plus`，仍失败才用规则文案。
- AI 试衣已从下线的 `aitryon-plus` 切到 `qwen-image-3.0-pro`，实测约 20 秒出图；它是图像编辑模型，不是专用试衣模型，极少数复杂图案/宽松版型可能不够准，演示前要用实际衣物图试一次。
- `qwen-image-3.0-pro` 的计费按输出图片像素档位，和旧试衣按张计费不同；不要连续快速点，缓存和每日 20 张限额仍然生效。
- 搭配板模式把外套、上装、下装、鞋履、配饰拼成一张图，只占一次调用；鞋履能进图，但配饰位置不稳，实测出现过“棒球帽生成成斜挎包”。默认不勾选，演示时先确认效果。
- 数字形象有两层：SVG 二维比例图用于看尺寸比例；AI 形象按性别和尺寸生成风格化插画，不是照片级 3D，也不能保证肩宽/腿长和真人完全一致。
- AI 形象每次生成会消耗一张图片额度；代码按“模型+性别+尺寸+照片+风格”缓存，建议演示前只生成一次，不要连续点。`qwen-image-2.1-pro` 速度可能慢于 3.0-pro，形象是一次性生成，可以接受；若嫌慢可临时改回 `qwen-image-3.0-pro`，但会和试衣共用 10 张额度。
- 批量拆衣一次最多 8 件；鞋履、颈链等小件经常拿不到有效框，前端会按分类回退裁切，配饰可能带进上半身。演示时优先展示上装/下装的拆分结果。
- 批量拆衣默认关闭思考；如果重新打开 `thinking`，推理文字会把 JSON 截断，表现为“模型没有返回可用的 JSON”。
- 真实试衣不再依赖公网图片 URL：默认模式传三张 data URL，搭配板模式传人物 + 搭配板两张；失败会退回额度。
- 智谱免费视觉模型高峰期会 429；代码已做降级，但演示前仍要提前试一次。
- 校园网 IP 会变，优先记 `YUANYI.local`。
- Key 曾在聊天中出现，正式提交或公开展示前建议去智谱后台重置，再把新 Key 填进 `.env`。

### 建议优先级

1. **P0**：保证“上传照片 → 真实识别回填 → 保存 → 真实推荐 → 真实试衣”全流程稳定，彩排 3 次。
2. **P1**：用真实全身照彩排“女/男切换 → 二维比例 → AI 形象”，并各试一次默认试衣和搭配板试衣，确认配饰位置可接受。
3. **P2**：如果 `qwen-image-3.0-pro` 对某些衣物效果不稳，可试 `qwen-image-2.1-pro`（免费额度另算，速度更慢）或 Aidge 的 `AiTryOn` 专用试穿接口；后者需要单独开通电商经营助手，不要和百炼 Key 混用。

## 8. 演示前检查清单

- [ ] `node server\server.mjs` 启动成功，窗口没有报错。
- [ ] `http://YUANYI.local:8000/api/health` 返回 `vision: "live"`、`recommend: "live"`、`tryon: "live"`。
- [ ] 打开 `http://YUANYI.local:8000/`，右上角显示“联机演示”。
- [ ] 上传一张衣服照片，点“AI 识别”，名称、类别、颜色、色号、厚薄、风格能回填。
- [ ] 衣橱点“从穿搭照添加”，上传一张全身照或平铺穿搭图，能看到多件结果、可勾选改名，加入后刷新仍在。
- [ ] 保存后刷新页面，衣物还在（浏览器本地存储）。
- [ ] 今日穿搭能出 3 套推荐；正常应看到模型标题和理由，模型繁忙时自动回退规则。
- [ ] 虚拟试衣间点“生成 AI 试穿图”，等约 20 秒出真实结果并保存到 `data/results/`；失败时才出现带“Mock 数据”字样的 SVG。
- [ ] 我的数字形象能切“女/男”，切男会载入 175/44/94/80/92 的基础尺寸，刷新后仍是男。
- [ ] 虚拟试衣间默认能出上装+下装试穿图；勾选搭配板后能出鞋履，配饰位置按当次结果确认。
- [ ] 手机连同一 Wi-Fi，能打开 `http://YUANYI.local:8000/`；打不开就换当前 IP 再试。
- [ ] `.env` 没有被提交，`git status` 里看不到它。
- [ ] 讲解时明确说：识别、推荐、试衣、AI 形象都已是真实模型；旧 `aitryon-plus` 已下线，现在试衣用 `qwen-image-3.0-pro`，形象用 `qwen-image-2.1-pro`；全身照拆衣是文字模型 + 框选坐标，不是把图片存进标签。

## 9. 给接手人的一句话

先跑起来，再看 `/api/health` 和页面标签，确认哪些是真的；不要把 Mock 当成模型，也不要把示例数据删掉——它是演示失败时的保险。旧的 `aitryon-plus` 不要再找，当前真实试衣走 `qwen-image-3.0-pro`。
