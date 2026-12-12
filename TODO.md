## 2026-12-12 衣序 · 第四轮交接（外套扩容 / 前卫撞色 / 默认模特）

先打开 http://127.0.0.1:8000/yixu-offline.html 。若未启动，在项目根目录运行 `node server/server.mjs`（端口 8000）。额度：试衣每日 20 次，本轮只用了 1 次。工作区改动已提交并推送。

### 上一轮五条的落地结果

- [x] 外套扩容：外套 30 → 36 件，新增墨绿双排扣中长大衣、明黄短款立领棉服、灰紫双面呢中长大衣、钴蓝撞色拼接长大衣、炭黑长款羊毛大衣、正红拼黑机能短外套，色系覆盖绿/黄/灰/蓝/黑/红，含深冬 w4 与过渡季 w2–3。外套重复从 6 行降到 4 行，没有再加重复惩罚权重。
- [x] 前卫撞色：`styleComposition` 新增 avant 专用通道（色相跨度、明度对撞、大色块计分，同色系不再给协调分），配饰改为跳色加分；补了钴蓝拼接大衣、正红拼黑外套、红蓝撞色针织衫、酒红亮面皮裤、荧光绿印花短袖 T。`node tests/avant-palette.mjs`：5 温 × 4 场景 20 组，首选撞色命中 20/20；其余五风格首选配色仍只有白/灰这类低彩度组合。
- [x] 街头暖温：30°C w0604 首选从雾粉真丝衬衫改为红黑格纹短袖衬衫，前三套不再出现真丝/雪纺；street / avant 下真丝雪纺上装直接从候选里剔除。
- [x] 正式汇报：加了正式度硬门槛、图案最多一处、中层只留纯色、配饰必须带包；w0702 与 w0801 的正式汇报首选与通勤上班不再相同（已写进 `tests/catalog-fit.mjs` 断言）。
- [x] 默认试衣模特：`assets/model/tryon-model.jpg` 接成默认模特，base64 示例图只在 `file:` 离线降级时使用；两处图注写明 AI 生成。真实出图跑了一次：SUCCEEDED、18.5 秒、qwen-image-2.1-pro，结果在 `public/assets/tryon/verified-w0401-12c.jpg`，虚拟试衣间以「已验证缓存」单独展示。

### 下一轮按优先级

- [ ] 剩下 4 行外套重复里，3 行是参考图把外层颜色锁死了：w0501（白）只有燕麦、米白羽绒、奶油白短夹克三件白外套，w0604（红）只有莓红大衣、酒红长大衣、酒红棒球夹克。要彻底消掉，得补同色不同廓形的外套（例如奶白系带长款羊毛大衣、正红中长呢外套），或允许"参考外层色"在 3 套里各用一次不同的廓形。改完复跑 `node tests/temperature-sweep.mjs`。
- [ ] 前卫的 22°C 首选里上装还是基础款浅蓝衬衫（靠外套撞色撑场），街头/前卫的暖温上装候选偏少。可再补 2 件前卫上装（大色块短袖、解构衬衫），并让 avant 在暖温段的撞色权重再高一点。
- [ ] 正式汇报的 w0702 上装退到「奶油米高领针织打底」（`formality=3`）：衣橱里 formality≥4 的上装不足 2 件时会退回原候选。建议补 1–2 件正式度更高的上装（正装衬衫、细针织高领），再把 `catalog-fit.mjs` 那段门槛断言从 ≥3 收紧到 ≥4。
- [ ] 试衣缓存只有一张。若额度允许，可再补一套 22°C 与一套前卫组合的已验证缓存，让演示能覆盖"通勤"和"前卫"两种气质；每套仍只生成一次，失败不重试超过一次。
- [ ] 素材许可：第二轮遗留的 27 件第三方商品图与 11 条网络直链仍未取得再分发许可，公开仓库有风险。本轮新增的 12 个文件都是 AI 生成，不受影响。

### 当前已验证

衣橱 108 件（外套 36），图库 48 套（六类 9/7/11/9/8/4），CLIP 向量 162 条。

`tests` 下 layers、styling、inspiration、avant-palette、catalog-fit、ranking（2808）、scenes（108）、gallery-coverage、clip-ranking、temperature-sweep 通过；浏览器侧 fit-flow、migration、white-set、feedback-browser、outfit-import、retrieval-browser 通过；`node tests/clip.mjs` 需 `.env` 的 `CLIP_PYTHON=E:\miniconda\python.exe`。真实试衣用 `node tests/tryon-live.mjs`（会消耗一次额度，跑之前先看 `/api/health` 的 `tryonUsedToday`）。

温度对照表与截图在 `artifacts/温度验收对照表.md`、`artifacts/shots/`（16 张前后对照 + `tryon-1366.png`、`tryon-390.png`、`avatar-1366.png`）。`public/before-compare.html` 是上一轮基线的对照页，带 noindex，只给截图脚本用。
