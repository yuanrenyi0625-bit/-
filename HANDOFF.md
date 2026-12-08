# 衣序 YIXU · AI 穿搭库交接文档

更新：2026-12-08
仓库：https://github.com/yuanrenyi0625-bit/-.git

## 0. 一句话现状

五个页面的前端、衣橱管理、天气、单品识别、风格识别、今日推荐已经能跑；AI 试衣后端也已经接上真实百炼异步接口、结果落盘和缓存，但当前账号/业务空间没有开通 `aitryon-plus`，实测返回 `Model not exist.`，所以运行时自动回退示例图。课程展示时打开 `http://YUANYI.local:8000/`，讲解时说明“识别和推荐是真实模型，试衣当前是示例回退”，并打开 `/api/health` 佐证。

## 1. Mock 是什么（先看这一节）

**Mock 就是“假后端”或“模拟接口”。** 它不是一个 AI 模型，也不会真的分析图片、搭配衣服或生成试衣图；它收到请求后，直接返回提前写死的示例数据。目的是让前端在没有密钥、没有网络、模型限流的时候，仍然能把页面流程跑通。

可以把它想成餐厅的**样品菜**：真正的厨师（模型）还没上班，服务员先端一盘固定的样品，让你确认盘子怎么摆、菜怎么上。样品看起来像真的，但不能吃，也不能当成厨师的作品。

### 1.1 本项目的 Mock 具体假在哪里

| 接口 | 当前行为 | 说明 |
|---|---|---|
| `POST /api/tryon` | 优先调百炼 `aitryon-plus`：临时上传三张图 → 创建异步任务 → 轮询 → 下载结果到 `data/results/`。启动探测到 `Model not exist.` 时，自动返回 `mock-...` 任务和固定 SVG `/media/mock-tryon.svg` | 真实路径已实现；当前 Key 未开通该模型，所以实际走回退。开通后重启服务即可切换 |
| `POST /api/vision` | 没配 `ZHIPU_API_KEY` 时返回固定“浅蓝牛津纺衬衫 / 上装 / 雾蓝 / #9eb3c4 / 2 / campus” | 配了 Key 就是真实智谱视觉模型：`glm-4.6v-flash`，繁忙自动降级 `glm-4v-flash` |
| `POST /api/recommend` | 已接真实：`glm-4v-flash` 从候选里选 3 套并写理由，失败/超时回退规则 | 不再是 Mock；健康检查里 `recommend: "live"` |

另外两类“示例数据”不是接口 Mock，但演示时也要知道：

- **示例天气**：Open-Meteo 请求失败时，前端用 `sampleWeather()` 回退，页面会标“示例天气”。
- **示例衣物 / 示例搭配**：前端内置 `seedItems`、`demoFit`，第一次打开衣橱就有衣服可点；这些是演示数据，不是用户上传的真实衣橱。

### 1.2 怎么一眼判断当前是不是 Mock

1. 打开 `http://127.0.0.1:8000/api/health`，当前正常应返回：

```json
{
  "ai": true,
  "mock": true,
  "mockServices": ["tryon"],
  "provider": "zhipu+dashscope",
  "vision": "live",
  "recommend": "live",
  "tryon": "mock",
  "tryonFallbackReason": "百炼账号未开通 aitryon-plus，已回退示例图"
}
```

- `vision: "live"`：识别是真实模型。
- `recommend: "live"`：推荐已接真实文本模型；失败时会回退规则。
- `mock: true`：还有 Mock 服务；看 `mockServices`，当前只剩试衣是 Mock。
- `tryonFallbackReason`：试衣为什么回退；如果为空且 `tryon:"live"`，说明启动探测通过。

2. 页面右上角：
   - `联机演示 · 示例`：连上了后端，但还有 Mock 服务（当前就是这个）。
   - `联机演示`：全部真实（目前不会出现）。
   - `本地演示`：没连上后端，走纯前端离线数据。
   - 注意：前端目前用一个全局 `mock` 标志控制所有“示例”标签。只要试衣还是回退状态，标志就是 `true`，推荐卡片也会跟着显示“AI 推荐 · 示例”。后端 `recommend` 实际已经是 `live`，讲解时按 `/api/health` 说明即可；等 `aitryon-plus` 开通、`tryon` 变回 `live`，再把标志改为 `false`。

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

## 2. 真实 / 模拟对照表

| 功能 | 当前状态 | 实现位置 | 说明 |
|---|---|---|---|
| 五个页面与导航 | 真实可用 | `public/yixu-offline.html` | 今日穿搭、我的衣橱、我的风格库、我的数字形象、虚拟试衣间 |
| 衣橱增删改查 | 真实可用 | 前端 IndexedDB / localStorage | 数据在浏览器本地，换电脑或清缓存会丢 |
| 上传图片与压缩 | 真实可用 | 前端 `imageFile()` | 压缩成 JPEG data URL，再送识别 |
| 当天天气 | 真实 | 前端调 Open-Meteo | 免费、免 Key；失败回退示例天气 |
| 单品识别 | 真实 | `server.mjs` → 智谱 | `glm-4.6v-flash` 主模型，`glm-4v-flash` 备用 |
| 风格识别 | 真实 | 同上 | 返回 `campus / formal / playful / bold` + 一句说明 |
| 今日推荐 | 真实（失败回退规则） | `server.mjs /api/recommend` | 规则先筛 12 套候选，`glm-4v-flash` 选 3 套写理由；超时/JSON 不合法回退规则 |
| AI 试衣 | 已接真实，当前回退 | `server.mjs /api/tryon` | 真实路径：临时上传 → `aitryon-plus` 异步任务 → 轮询 → 保存到 `data/results/`；模型未开通时 4 秒返回固定 SVG |
| 数字形象 | 真实（示意级） | 前端 SVG `avatarSvg()` | 按身高、肩宽、腰围等画二维比例图，不是照片级 3D |
| 男女选项 | 未完成 | — | 课程要求里有，当前页面还没有独立男女切换 |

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
RECOMMEND_MODEL=glm-4v-flash
DASHSCOPE_API_KEY=你的百炼Key
DASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com
TRYON_MODEL=aitryon-plus
TRYON_DAILY_LIMIT=20
```

`.env` 已在 `.gitignore` 里，不会进仓库；不要把它复制到 `public/`，也不要把 Key 写进前端。没有 Key 时，识别会走 Mock，推荐会回退规则，试衣会回退示例图，页面仍然能演示。百炼 Key 必须与**华北2（北京）**业务空间匹配，且模型广场已开通 `aitryon-plus`；否则会返回 `Model not exist.`。`DASHSCOPE_BASE_URL` 用标准 `https://dashscope.aliyuncs.com`，不要填 `ws-....maas.aliyuncs.com` 工作空间地址（实测 403）。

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
  "mock": true,
  "mockServices": ["tryon"],
  "provider": "zhipu+dashscope",
  "vision": "live",
  "recommend": "live",
  "tryon": "mock",
  "tryonFallbackReason": "百炼账号未开通 aitryon-plus，已回退示例图"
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

固定枚举：

- `category`：`上装 / 下装 / 外套 / 鞋履 / 配饰`
- `style`：`campus / formal / playful / bold`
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

已接真实模型：规则先筛出最多 12 套候选，服务端把候选 id、单品、天气、场景、风格交给 `glm-4v-flash`，要求只返回 3 个候选 id + 标题 + 理由；服务端校验 id 必须存在。超时、模型报错或返回不合法时，自动回退 `ruleRecommendations()`，仍然返回 3 套。

### `POST /api/tryon`

请求：

```json
{ "person": "data:image/...", "top": "data:image/...", "bottom": "data:image/..." }
```

返回 `{ "taskId": "mock-..." }`（回退）或 `{ "taskId": "tryon-...", "model": "aitryon-plus" }`（真实任务）；轮询 `GET /api/tryon/:id`：

```json
{ "status": "SUCCEEDED", "image": "/media/results/tryon-xxxx.jpg" }
```

真实路径会先把三张 data URL 通过百炼临时上传换成 `oss://`，再创建异步任务，轮询到成功后把图下载到 `data/results/`。相同三张图 30 天内直接复用缓存，不重复扣额度；每日最多 `TRYON_DAILY_LIMIT` 张，同时只允许 1 个活跃任务。失败会退回额度，不会连点就重复烧。

当前 Key 的 `aitryon-plus` 返回 `Model not exist.`，所以接口会回退：返回 `mock-...`，4 秒后给 `/media/mock-tryon.svg`，并在响应里带 `fallback` 原因。

### 缓存、合并与额度

- 推荐：`data/cache/recommend.json`，真实结果 6 小时、规则结果 10 分钟；相同请求第二次直接命中，不再调模型。
- 识别：`data/cache/vision.json`，7 天，最多 80 条；按图片 SHA-256 命中。
- 试衣：`data/cache/tryon.json`，30 天，最多 60 条；相同三张图直接复用结果。
- 额度：`data/cache/usage.json` 按天记录已用张数，失败/模型不存在会退回。
- 合并：同一推荐或识别请求并发进来时只打一次模型，其余请求等同一个 Promise。
- 结果图：真实试衣保存到 `data/results/`，通过 `/media/results/<文件名>` 访问；`.gitignore` 已忽略 `data/cache/`、`data/results/`。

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

- 今日推荐已接 `glm-4v-flash`，但免费池偶尔会 `fetch failed` 或超时；服务端会回退规则，页面仍出 3 套，只是理由变成规则文案。
- AI 试衣真实路径已接，但当前 Key/业务空间未开通 `aitryon-plus`，实测 `Model not exist.`；服务启动探测后自动回退示例 SVG，不会继续重复请求。
- 开通入口：百炼控制台 → 模型广场 → 搜 `aitryon-plus` → 开通/申请免费额度；同时确认 API Key 的可访问模型范围包含试衣，地域为华北2（北京）。开通后重启 `node server/server.mjs`，`/api/health` 的 `tryon` 应变回 `live`。
- 页面还没有男女选项。
- 数字形象是二维 SVG 比例示意，手部细节是示意级，不要承诺照片级效果。
- 真实试衣不再依赖本地公网 URL：后端用百炼临时上传，把三张图换成 `oss://` 再提交；校园网访问 OSS 偶尔会超时，代码会把额度退回。
- 智谱免费视觉模型高峰期会 429；代码已做降级，但演示前仍要提前试一次。
- 校园网 IP 会变，优先记 `YUANYI.local`。
- Key 曾在聊天中出现，正式提交或公开展示前建议去智谱后台重置，再把新 Key 填进 `.env`。

### 建议优先级

1. **P0**：保证“上传照片 → 真实识别回填 → 保存 → 真实推荐 → 试衣回退示例”全流程稳定，彩排 3 次。
2. **P1**：补男女选项，至少让数字形象的肩宽、胸围、腰围、臀围有几组预设。
3. **P2**：去百炼模型广场开通 `aitryon-plus`（华北2北京），确认 Key 的可访问模型范围包含试衣；重启后看 `/api/health` 是否 `tryon:"live"`。未开通前不要反复点真实试衣，避免白白等待。

## 8. 演示前检查清单

- [ ] `node server\server.mjs` 启动成功，窗口没有报错。
- [ ] `http://YUANYI.local:8000/api/health` 返回 `vision: "live"`。
- [ ] 打开 `http://YUANYI.local:8000/`，右上角显示“联机演示 · 示例”。
- [ ] 上传一张衣服照片，点“AI 识别”，名称、类别、颜色、色号、厚薄、风格能回填。
- [ ] 保存后刷新页面，衣物还在（浏览器本地存储）。
- [ ] 今日穿搭能出 3 套推荐；正常应看到模型标题和理由，模型繁忙时自动回退规则。
- [ ] 虚拟试衣间点“生成 AI 试穿图”，当前约 4 秒出带“Mock 数据”字样的 SVG；若 `tryon:"live"`，则等真实结果并保存到 `data/results/`。
- [ ] 手机连同一 Wi-Fi，能打开 `http://YUANYI.local:8000/`；打不开就换当前 IP 再试。
- [ ] `.env` 没有被提交，`git status` 里看不到它。
- [ ] 讲解时明确说：识别和推荐是真实模型；试衣后端已接真实接口，但当前 Key 未开通，所以展示的是回退示例。

## 9. 给接手人的一句话

先跑起来，再看 `/api/health` 和页面标签，确认哪些是真的；不要把 Mock 当成模型，也不要把示例数据删掉——它是演示失败时的保险。现在真正要补的是开通 `aitryon-plus`，不是再重写一遍页面。
