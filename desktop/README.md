# 衣序开源版 Windows 客户端

将 `Yixu-Open.exe` 复制到另一台 Windows 10/11 x64 电脑并双击。电脑需要 .NET Framework 4.8 和 Edge 或 Chrome。首次运行会解压本地服务，浏览器以独立应用窗口显示。关闭窗口后服务退出。无需连接作者的电脑或另装 Node.js。未签名的构建可能触发 Windows 信誉提示，请仅运行可信来源的文件。

客户端固定监听 `127.0.0.1:18764`，校验本机地址和会话。配置和用户数据独立于原版客户端，位于 `%LOCALAPPDATA%\YixuOpen`。`Profile` 存储浏览器本地数据，`Data` 存储上传、缓存和结果。重装或升级前可在退出应用后备份这两个目录。

本地功能无需 API Key。需要云端功能时，在首次启动后关闭窗口，编辑 `%LOCALAPPDATA%\YixuOpen\settings.env` 填入自己的密钥，再重启应用。请勿分享该文件或整个用户数据目录。客户端未捆绑 Python、模型权重或第三方 Python 包。需要 Python 的辅助功能需自行安装相应依赖，可在同一文件配置 `CLIP_PYTHON` 为本机解释器绝对路径。

## 从源码构建

在 Windows x64 安装 .NET Framework 4.8、Python 3.10+ 和 [Node.js v24.20.0 Windows x64](https://nodejs.org/dist/v24.20.0/win-x64/node.exe)。在仓库根目录运行以下 PowerShell 命令。如 `node.exe` 已在 PATH 中且版本正确，可省去第一行。

```powershell
$env:YIXU_NODE = 'C:\Program Files\nodejs\node.exe'
python desktop\build.py
```

输出为 `desktop\build\Yixu-Open.exe`。脚本校验 Node 二进制哈希，按文件白名单打包，并用临时目录和随机本机端口自动测试启动、健康检查、页面、灵感接口、无会话请求拦截和一次性启动链接。可用 `Start-Process .\desktop\build\Yixu-Open.exe -ArgumentList '--self-test' -Wait -PassThru` 单独复测，退出码 0 表示通过。日志位于 `%TEMP%\YixuOpen-self.txt`。编译时间和归档时间可导致每次生成的 EXE 哈希不同。

`NODE-LICENSE.txt` 来自 OpenJS Foundation 的 Node.js 24.20.0 Windows x64 官方 MSI 许可页，随程序解压到 `%LOCALAPPDATA%\YixuOpen\app\<版本>\`。升级 Node 时需同步更新二进制哈希及许可。请勿将测试数据、个人配置或整个工作目录加入分发包。
