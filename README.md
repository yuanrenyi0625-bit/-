# 衣序 YIXU · 个人 AI 穿搭库

大模型课程期末展示 Demo。用户可以上传自己的衣物与配饰，管理个人衣橱，按风格、场景和天气查看搭配建议，并用二维数字形象预览上身效果。

## 当前状态

- 真实：五个页面、衣橱增删改查、图片上传压缩、Open-Meteo 实时天气、智谱视觉单品识别与风格识别、今日推荐（失败回退规则）。
- 已实现真实 AI 试衣后端：百炼 `aitryon-plus` 异步任务、临时上传、轮询、结果落盘、30 天缓存、每日 20 张限额；启动时会探测模型权限。
- 当前这台机器上的百炼 Key 返回 `Model not exist.`，说明账号/业务空间尚未开通 `aitryon-plus`。后端自动回退示例 SVG，`/api/health` 会显示 `tryon:"mock"` 和 `tryonFallbackReason`，不会反复消耗额度。
- 未完成：男女选项；等 `aitryon-plus` 开通后重启服务即可切换为真实试衣。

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
RECOMMEND_MODEL=glm-4v-flash
DASHSCOPE_API_KEY=你的百炼Key
DASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com
TRYON_MODEL=aitryon-plus
TRYON_DAILY_LIMIT=20
```

`.env` 已被 `.gitignore` 忽略，不会进入仓库。没有 Key 时，识别会回退到 Mock、推荐会回退到本地规则、试衣会回退示例图，页面仍可演示。百炼 Key 需在**华北2（北京）**业务空间创建，并在模型广场开通 `aitryon-plus`；否则会返回 `Model not exist.`。

## 目录

```text
public/          前端页面（只暴露这一层）
server/          Node 零依赖静态服务 + API
data/uploads/    预留上传目录，不对外
data/cache/      推荐 / 识别 / 试衣 / 额度缓存（不对外）
data/results/    真实试衣结果图（通过 /media/results/ 访问）
HANDOFF.md       交接文档与 Mock 说明
分工与接口说明.md  A/B 分工、接口契约、API 申请方式
```

## 接口

- `GET /api/health`
- `POST /api/vision`（真实智谱识别）
- `POST /api/recommend`（真实 `glm-4v-flash`，失败回退规则）
- `POST /api/tryon`（优先真实 `aitryon-plus`；模型未开通时回退示例图）
