# 衣序 YIXU · 个人 AI 穿搭库

大模型课程期末展示 Demo。用户可以上传自己的衣物与配饰，管理个人衣橱，按风格、场景和天气查看搭配建议，并用二维比例图或 AI 形象预览上身效果。

## 当前状态

- 真实：五个页面、衣橱增删改查、图片压缩与浏览器本地存储、Open-Meteo 实时天气、智谱视觉单品识别与风格识别、今日推荐（失败回退规则）。
- 单品识别已扩展为结构化特征：风格多标签、版型、长度、材质、图案、正式度、张扬度、细节；推荐提示词会带上这些字段，不再只看名称和颜色。
- 支持从真人全身穿搭照或平铺穿搭图批量拆分衣物：模型按外到内、上到下识别最多 8 件，返回归一化框选坐标，前端逐件裁切、勾选、改名/改分类后一次性加入衣橱。
- 风格库改为 6 类：清爽学院、极简通勤、温柔知性、街头机能、复古文艺、前卫实验；旧的 `playful/bold` 会自动迁移。
- 衣橱内置 28 件风格化示例单品，覆盖六个风格；本轮新增橄榄球衫、长风衣、短款开衫、机能夹克、针织马甲、立体大衣、短/长羽绒服、双面呢大衣、加绒打底、加绒直筒裤、雪地靴等，并清理旧版基础款（tee、blue、polo、blazer、jean、trouser、skirt、bag、cap、bomber）。默认种子版本为 `seedVersion=8`，旧浏览器数据会自动删旧款、补新款，不删除用户自己上传的单品。
- 推荐增加厚度约束：按体感温度目标 1–4 级保暖，8°C 以下过滤短袖/无袖，5°C 以下内搭和鞋履加罚，0°C 以下要求厚外套；北京零下会优先羽绒服/加绒打底/雪地靴，不再出现短袖。
- 推荐请求会带上年龄（默认 22），提示词面向 19–35 岁大学生和上班族；风格库支持上传一张穿搭图，由视觉模型提炼风格、拟一个可修改的名称并生成新的自定义风格，创建后会出现在风格库和推荐下拉框中。
- 风格匹配支持自定义风格关键词，自定义风格会参考 `baseStyle` 和从名称/描述中提取的关键词参与单品打分。
- 已实现真实 AI 试衣后端：百炼 `qwen-image-3.0-pro` 多图试穿、异步轮询、结果落盘、30 天缓存、每日 20 张限额；推荐生成后会自动为第一套生成一张形象试穿图。实测约 20 秒出图。
- 试衣支持两种模式：默认只用人物 + 上装 + 下装；手动勾选“搭配板”后，把外套、上装、下装、鞋履、配饰拼成一张图，仍然只调用一次，鞋履能进图，配饰位置仍可能不稳。
- AI 数字形象：支持女/男切换和身高/肩宽/胸围/腰围/臀围，按性别和尺寸生成形象插画，可选参考全身照；模型为 `qwen-image-2.1-pro`，同一性别、尺寸和照片走缓存，不会每次打开都调用。
- 推荐会带上性别：男性候选会过滤掉裙装；试衣和形象按各自模型额度计费。
- 模型选型：`qwen-image-3.0` 免费额度已耗尽；`qwen-image-2.0` 有 100 张额度但不接受当前 Base64 图片输入；`qwen-image-2.1-turbo` 实测约 4 分钟，偏慢。当前试衣用 `qwen-image-3.0-pro`，形象用 `qwen-image-2.1-pro`，两者各有约 10 张免费额度，实际剩余以百炼控制台为准。
- 模型不可用或网络失败时自动回退示例 SVG，`/api/health` 会显示 `tryon:"mock"` 和 `tryonFallbackReason`，不会反复消耗额度。
- 未完成：账号与云同步；推荐仍以文字标签为主，没有把衣物原图直接交给推荐模型。

Mock 的具体含义、哪些接口是假的、怎么判断，见 [HANDOFF.md](HANDOFF.md) 第 1 节。

## 运行

需要 Node.js 18+，无需 `npm install`。

```powershell
node server\server.mjs
```

或双击 `启动演示.bat`。然后打开：

- <http://YUANYI.local:8000/>
- <http://127.0.0.1:8000/>

## 配置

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
AVATAR_MODEL=qwen-image-2.1-pro
```

`.env` 已被 `.gitignore` 忽略，不会进入仓库。没有 Key 时，识别会回退到 Mock、推荐会回退到本地规则、试衣会回退示例图，页面仍可演示。百炼 Key 需在**华北2（北京）**业务空间创建；当前 `qwen-image-3.0-pro` 已实测可出图。`aitryon-plus` 已下线，不要再填它。

## 目录

```text
public/          前端页面（只暴露这一层）
server/          Node 零依赖静态服务 + API
data/uploads/    预留上传目录，不对外
data/cache/      推荐 / 识别 / 试衣 / AI 形象 / 额度缓存（不对外）
data/results/    试衣图和 AI 形象图（通过 /media/results/ 访问）
HANDOFF.md       交接文档与 Mock 说明
分工与接口说明.md  A/B 分工、接口契约、API 申请方式
```

## 接口

- `GET /api/health`
- `POST /api/vision`（真实视觉识别；`kind:"item"` 单品、`kind:"style"` 风格、`kind:"style-custom"` 从穿搭图生成自定义风格、`kind:"outfit"` 全身照/平铺图批量拆分，优先 `qwen3-vl-plus`，回退智谱，最多 8 件）
- `POST /api/recommend`（真实 `qwen4-max`，失败回退 `qwen3.7-plus`，再失败回退规则）
- `POST /api/tryon`（真实 `qwen-image-3.0-pro` 多图试穿；默认人物+上装+下装，搭配板模式为人物+搭配板；失败回退示例图）
- `POST /api/avatar`（`qwen-image-2.1-pro` 按性别和尺寸生成 AI 形象，可选参考全身照；同参数走缓存）
