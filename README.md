# 衣序 YIXU · 个人 AI 穿搭库

面向 15–35 岁女学生与女性上班族的大模型课程展示 Demo。用户可以上传自己的衣物与配饰，管理个人衣橱，按风格、场景和天气查看搭配建议，并用本人全身照或示例模特预览上身效果。

## 灵感检索与测试

通过启动演示脚本打开 [灵感图库](http://127.0.0.1:8000/yixu-offline.html#style) 与 [实测结果](http://127.0.0.1:8000/evaluation.html)。照片找相似和案例搭配使用本地服务。原有拆衣、风格识别、AI 推荐和试衣接口依旧有各自的外部调用，展示检索时无需点击它们。

默认图库有六类各 20 张 Glance VTON Synthetic Pairs 合成女装图，来源和 CC BY 4.0 授权见 public/assets/inspiration/catalog.json。已知案例使用 CLIP 余弦相似度与标签加权，上传图用本机 CLIP 文本原型、分区识别与颜色分析。收藏、喜欢与不喜欢在 IndexedDB 保存并修正候选评分，未训练新模型。用户新录入的单品若没有预先建立的向量，则使用名称、标签、色系与版型参与匹配。

本机已装好 CPU 推理环境。迁移到新设备时，Python 3.11 或 3.12 下先运行 `python server/clip_setup.py` 安装本地模型与依赖，再执行 `python -B server/clip.py index` 和 `python -B server/traits.py`。预计算索引与标签保存在 data，原始模型和依赖位于未提交的 data/clip-runtime。离线双击 HTML 无法使用本地检索服务。

测试命令包括 `node tests/catalog-fit.mjs`（参考图部位配色、12/22°C 主推、街头暖温与正式汇报门槛）、`node tests/avant-palette.mjs`（前卫与 bold 单品、前卫风格已移除且未回流）、`node tests/aesthetic.mjs`（六风格 × 五温档 × 四场景的彩度 / 配色 / 材质 / 图案 / 场景得体 / 可区分性量化）、`node tests/temperature-sweep.mjs`（5–30°C 逐档对照）、`node tests/gallery-coverage.mjs`、`node tests/clip-ranking.mjs`、`node tests/clip.mjs`。真实试衣另有一条 `node tests/tryon-live.mjs`，会用默认 AI 模特走一次真实 `/api/tryon` 并消耗一次额度，跑之前先看 `/api/health` 的 `tryonUsedToday`。Windows 浏览器集成测试需要本地 Chrome 及 TEMP/yixu-qa 下的 playwright-core，启动服务后依次运行 tests/fit-flow.mjs（图库试穿落库与中层保留）、tests/migration.mjs（旧版种子升级不覆盖用户修改）、tests/retrieval-browser.mjs、tests/feedback-browser.mjs、tests/outfit-import.mjs 、tests/white-set.mjs 和 tests/style-audit.mjs（六风格 × 1366/390 截图验收，截图写到 %TEMP%/yixu-style-audit）。white-set 使用本机旧照片拆衣记录，其他机器不一定具备对应缓存。

本机 `python` 若指向没有 numpy 的解释器，用 `CLIP_PYTHON` 指定可用的解释器（本项目实测 `E:\miniconda\python.exe`），否则 `.env` 里留空即用 PATH 里的 python。

## 当前状态

- 真实：五个页面、衣橱增删改查、图片压缩与浏览器本地存储、Open-Meteo 实时天气、智谱视觉单品识别与风格识别、今日推荐（失败回退规则）。
- 单品识别已扩展为结构化特征：风格多标签、版型、长度、材质、图案、正式度、张扬度、细节；推荐提示词会带上这些字段，不再只看名称和颜色。
- 支持从真人全身穿搭照或平铺穿搭图批量拆分衣物：模型按外到内、上到下识别最多 8 件，返回归一化框选坐标，前端逐件裁切、勾选、改名/改分类后一次性加入衣橱。
- 风格库改为 6 类：清爽学院、极简通勤、温柔知性、街头机能、复古文艺、前卫实验；旧的 `playful/bold` 会自动迁移。
- 默认衣橱含 98 件单品（44 件风格化基础款 + 24 件本地精选 + 27 件秋冬商品 + 3 件本轮补货的浅蓝衬衫／宽松灰开衫／墨黑厚阔腿裤）。第 12 版新增 16 件本地精选、8 件外部单品，另有 3 件旧款更换图片。选图来源见 data/sunset-sources.json、data/winter-*.json 与 data/winter-extra.json，素材许可核查见 素材来源与授权核查.md。只在本地课堂演示使用，公开发布前需核实素材许可。
- 推荐增加厚度约束：按体感温度目标 1–4 级保暖，8°C 以下过滤短袖/无袖，5°C 以下内搭和鞋履加罚，0°C 以下要求厚外套；北京零下会优先羽绒服/加绒打底/雪地靴，不再出现短袖。
- 推荐请求会带上年龄（默认 22）和穿搭对象（女/男），提示词面向 19–35 岁大学生和上班族；今日页的场景扩展为 10 个：日常上课、通勤上班、正式汇报、周末出游、约会见面、聚会、运动健身、旅行出差、看展逛店、居家休息。风格库支持上传一张穿搭图，由视觉模型提炼风格、拟一个可修改的名称并生成新的自定义风格，创建后会出现在风格库和推荐下拉框中。
- 风格匹配支持自定义风格关键词，自定义风格会参考 `baseStyle` 和从名称/描述中提取的关键词参与单品打分。
- 已实现真实 AI 试衣后端：百炼 `qwen-image-2.1-pro` 多图试穿、异步轮询、结果落盘、30 天缓存、每日 20 张限额；推荐生成后会自动为第一套生成一张形象试穿图。实测约 20–30 秒出图。
- 试衣支持两种模式：默认只用人物 + 上装 + 下装；手动勾选“搭配板”后，把外套、上装、下装、鞋履、配饰拼成一张图，仍然只调用一次，鞋履能进图，配饰位置仍可能不稳。
- AI 数字形象：支持女/男切换和身高/肩宽/胸围/腰围/臀围；优先用用户上传的正面全身照生成写实摄影形象，保留脸型、发型、肤色和体型，不做二维矢量小人。没有照片时只能生成“参考模特”，不能代表本人；也可直接用原照片作为形象，不调用模型。模型为 `qwen-image-2.1-pro`，同一参数走缓存。
- 专注女装。可调整年龄（15–35 岁）、城市、场合及风格。未成年人和日常上课均排除高跟鞋。试衣按模型额度计费。
- 模型选型：`qwen-image-3.0-pro` 免费额度已用尽，试衣改用同账号有额度的 `qwen-image-2.1-pro`；`qwen-image-2.0-pro` 实测提交任务后失败，不支持当前 Base64 多图输入；`qwen-image-2.1-turbo` 实测约 4 分钟，偏慢。当前试衣和形象都用 `qwen-image-2.1-pro`，实际剩余以百炼控制台为准。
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
TRYON_MODEL=qwen-image-2.1-pro
TRYON_DAILY_LIMIT=20
AVATAR_MODEL=qwen-image-2.1-pro
# 可选：本机 CLIP 编码用的 Python 解释器
CLIP_PYTHON=
```

`.env` 已被 `.gitignore` 忽略，不会进入仓库。没有 Key 时，识别会回退到 Mock、推荐会回退到本地规则、试衣会回退示例图，页面仍可演示。百炼 Key 需在**华北2（北京）**业务空间创建；当前 `qwen-image-2.1-pro` 已实测可出图。`aitryon-plus` 已下线，不要再填它。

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
- `POST /api/tryon`（真实 `qwen-image-2.1-pro` 多图试穿；默认人物+上装+下装，搭配板模式为人物+搭配板；失败回退示例图）
- `POST /api/avatar`（`qwen-image-2.1-pro` 按尺寸生成女性形象，课堂版已隐藏该入口，可选参考全身照；同参数走缓存）
