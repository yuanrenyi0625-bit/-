## 2026-12-12 衣序 · 第三轮交接（参考图按部位配色）

先打开 http://127.0.0.1:8000/yixu-offline.html#style 。若未启动，在项目根目录运行 `node server/server.mjs`（端口 8000）。额度紧张，本轮全程只用本机 CLIP 与规则，未调用付费试衣、视觉接口。上一轮的五条已全部处理，工作区改动已提交并推送。

### 上一轮五条的落地结果

- [x] 第 4 张 w0401 在 12°C、日常上课不再跑色。做法：`public/inspiration.js` 把参考图拆成“部位→颜色”（`slotColors` / `catalogGuide` / `catalogAdjust`），`layerBonus`、`referenceBonus` 按部位比对颜色，参考图没穿的部位不给同名单品加分；`public/yixu-offline.html` 的 `buildCandidates`、`styleComposition` 接这份 slots，跑出参考色盘的那一件单独扣分。同时补了浅蓝棉质衬衫、宽松灰针织开衫、墨黑加厚阔腿裤三件单品，衣橱 95 → 98，种子版本 13 → 14。现在 12°C 首选：浅蓝棉质衬衫 ＋ 墨黑加厚阔腿裤 ＋ 奶白帆布鞋 ＋ 奶油白翻领羊羔绒短夹克 ＋ 灰白条纹针织开衫 ＋ 米白做旧棒球帽。
- [x] 5/12/17/22/30°C 逐档验收已完成，30 行对照表与 16 张前后截图在 `artifacts/温度验收对照表.md`、`artifacts/shots/`。低温薄裤 0 行、无候选 0 行，30 行里 28 行首选相对改动前发生变化。
- [x] 试穿与种子迁移写成自动测试：`node tests/fit-flow.mjs`（12°C 图库 → 试穿这套 → 中层保留、刷新保留、手动改选后仍指向自己这套）、`node tests/migration.mjs`（旧版种子升级时补件、不覆盖用户上传与改名、不复活已删除项）。
- [x] 素材许可已核查：`素材来源与授权核查.md`，并在 `public/evaluation.html` 加了“素材来源与展示边界”一节与截图。可公开展示的是 21 条 CC BY 4.0 合成图与用户自有素材；27 件第三方商品图、11 条晚霞网络直链只限课程内演示。
- [x] CLIP 索引已重建（152 向量，含三件新品），`python server/traits.py` 与 `node tests/gallery-coverage.mjs` 复跑一致。本机 `python` 没有 numpy，`.env` 已写 `CLIP_PYTHON=E:\miniconda\python.exe`，换机器要重新指定。

### 下一轮按优先级

- [ ] 外套候选不足：30 行里有 6 行出现“同一案例三套主推共用同一件外套”或“相邻温度首选外套相同”（w0501 5/12°C 燕麦大衣，w0604 5/12°C 莓红与酒红大衣、棒球夹克，w0801 5/12°C 驼棕羊羔绒大衣）。去重权重已从 2.1 提到 4.6，再往上抬会干扰 `tests/catalog-fit.mjs` 的锁定组合。根本解法是补 4–6 件不同色系的大衣/短夹克，或在前端给“同一件外套配不同内搭”的说明。
- [ ] w0604（美式街头）30°C 首选上装仍是雾粉真丝衬衫。气质扣罚（street / retro 参考里纯 romantic 单品 −4）已修掉 17°C、22°C，30°C 因为街头短袖候选太少还是压不住。建议补 2–3 件街头短袖/格纹衬衫，再复跑 `node tests/temperature-sweep.mjs`。
- [ ] 通勤上班与正式汇报在 12°C、w0702 与 w0801 上的首选集合完全相同。正式汇报没混进牛仔、棒球帽、运动鞋，但区分偏弱。可在 `itemScore` 给正式汇报单独提 formality 门槛（≥4 才进候选），并把这条写进 `tests/scenes.mjs` 的断言。
- [ ] 三件补货单品的图是从 `public/assets/inspiration/lookbook4.png` 左侧平铺直接裁的近似借用：衬衫是水洗款不是府绸合身款，开衫是灰底白藏青横条纹不是纯色，裤子是弯刀阔腿配腰带。若要更贴描述，需找真实平铺图替换，并同步改 `data/winter-extra.json` 与前端 `winterExtraItems`。
- [ ] 公开仓库的素材风险仍在：27 件商品图与 11 条直链未取得再分发许可。若仓库要保持公开，下一步替换为自有图或从 `public/assets/winter`、`public/assets/sunset` 下架，并更新 `public/evaluation.html` 的来源表。
- [x] 若改素材，运行 `python server/clip.py index` 与 `python server/traits.py`，再跑 `node tests/gallery-coverage.mjs`；改服务端需重启，浏览器测试需要本地 8000 服务在跑。

### 当前已验证

衣橱 98 件（44 基础 + 24 晚霞 + 27 秋冬 + 3 补货），48 套图库案例（六类 9/7/11/9/8/4），CLIP 向量 152 条。

`tests` 下 layers、styling、inspiration、catalog-fit、ranking（2808）、scenes（1188）、gallery-coverage、clip-ranking、temperature-sweep 全部通过；浏览器侧 fit-flow、migration、white-set、feedback-browser、outfit-import、retrieval-browser 通过。`node tests/clip.mjs` 需 `.env` 里的 `CLIP_PYTHON` 指向带 numpy 的解释器，本机用 `E:\miniconda\python.exe` 通过（wardrobe 104、photos 48）。全程未消耗项目付费模型额度。

改动前的页面与灵感脚本留在 `artifacts/before-src/`，用于复现温度对照的前后两版；`public/before-compare.html` 与 `public/inspiration-before.js` 是改动前对照页（页面带 noindex 注释，只给截图脚本用，演示只看 `yixu-offline.html`）。`衣服/` 的原始微信照片已 gitignore，只在本地保留。
