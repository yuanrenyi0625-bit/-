# 衣序 · YIXU AI Wardrobe

从自己的衣橱里选出适合今天的搭配。可按城市、年龄（15–35 岁）、出门场景和风格调整女装推荐，查看叠穿、衣领、衣摆和配色建议。

## Windows 用户

[下载 Yixu-Open.exe](https://github.com/yuanrenyi0625-bit/YIXU-AI-Wardrobe/releases/latest/download/Yixu-Open.exe) · [版本与校验信息](https://github.com/yuanrenyi0625-bit/YIXU-AI-Wardrobe/releases/latest)

双击运行，关闭应用窗口即可退出。Windows 10/11 x64 需要 Edge 或 Chrome 和 .NET Framework 4.8。程序自带 Node.js，仅在本机启动服务，无需连接开发者的电脑。程序未签名，请核对发布页的 SHA-256。系统要求、备份与构建步骤见 [桌面说明](desktop/README.md)。

## 第一次使用

1. 打开「今日穿搭」，试试同一城市和年龄下的清爽学院与温柔知性，比较单品和穿法。
2. 在衣橱加入自己的衣物。内置 106 件示意单品供体验搭配，生成真实试衣图需要服装实拍图和试衣照片。
3. 将自己的灵感图片存进风格库，标注风格、填写描述并收藏。开源版根据这些信息匹配，未附带私人图库、预计算 CLIP 索引或模型权重。

## 本地与联网功能

本地衣橱、风格库和规则搭配可以不填密钥。天气查询需要联网，会向 Open-Meteo 请求所选城市的天气。AI 识别、模型推荐和生成试衣图需要相应的服务权限，可能产生费用。桌面版首次运行后关闭窗口，在 `%LOCALAPPDATA%\YixuOpen\settings.env` 填写自己的智谱或阿里云百炼密钥并重启。密钥为本地明文，请勿分享。

使用云端功能时，对应的图片、搭配信息或描述会发送到所用服务。仅上传自己有权使用的照片。公开版不提供共享密钥。不要将本地服务暴露到公网。

## 从源码运行

使用 Node.js 24，在仓库根目录执行以下命令，无需安装 npm 依赖。

```sh
node tests/smoke.mjs
node server/server.mjs
```

浏览器访问 http://127.0.0.1:8000/ 。需要模型时将 `.env.example` 复制为 `.env`，填写配置并重启。源码版缓存和结果位于 `data/`，浏览器数据与桌面版分开。桌面版构建使用独立的配置模板。

## 授权范围

本次开源版本的原创代码和示意图使用 [MIT](LICENSE)。随 Windows 包分发的 Node.js 及相关组件遵循[各自许可](desktop/NODE-LICENSE.txt)。第三方服务、用户上传素材及早期历史中的第三方图片不在本次 MIT 授权范围内。
