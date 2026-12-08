# 衣序 YIXU · 个人 AI 穿搭库

大模型课程期末展示 Demo。用户可以上传自己的衣物与配饰，管理个人衣橱，按风格、场景和天气查看搭配建议，并用二维数字形象预览上身效果。

## 当前状态

- 真实：五个页面、衣橱增删改查、图片上传压缩、Open-Meteo 实时天气、智谱视觉单品识别与风格识别、今日推荐（失败回退规则）。
- Mock：AI 试衣。接口返回示例 SVG，页面会标“示例”。
- 未完成：男女选项、真实 AI 试衣。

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
```

`.env` 已被 `.gitignore` 忽略，不会进入仓库。没有 Key 时，识别会回退到 Mock、推荐会回退到本地规则，页面仍可演示。

## 目录

```text
public/          前端页面（只暴露这一层）
server/          Node 零依赖静态服务 + API
data/uploads/    预留上传目录，不对外
HANDOFF.md       交接文档与 Mock 说明
分工与接口说明.md  A/B 分工、接口契约、API 申请方式
```

## 接口

- `GET /api/health`
- `POST /api/vision`（真实智谱识别）
- `POST /api/recommend`（真实 `glm-4v-flash`，失败回退规则）
- `POST /api/tryon`（Mock）
