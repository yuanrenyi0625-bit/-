"""Build the self-contained YIXU Windows launcher from the public tree only."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
BUILD = HERE / "build"
CSC = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
# Signed Windows x64 binary supplied by OpenJS Foundation, Node.js 24.20.0.
NODE_SHA256 = "5c976096e04e5c2c1f091938926234cc9fbebfe9787ddd149351b3b0ecc707b5"
SERVER_FILES = ("clip.mjs", "clip.py", "inspiration.mjs", "outfit-prompts.mjs",
                "reference.py", "styling.mjs", "traits.py")
SETTINGS = """ZHIPU_API_KEY=
DASHSCOPE_API_KEY=
RECOMMEND_MODEL=qwen4-max
TRYON_MODEL=qwen-image-3.0
AVATAR_MODEL=qwen-image-3.0
OUTFIT_VISION_MODEL=qwen3-vl-plus
TRYON_DAILY_LIMIT=5
"""


def compile_exe(name, source, *extra):
    subprocess.run([str(CSC), "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
                    "/codepage:65001", "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll",
                    "/out:" + str(BUILD / name), *extra, str(source)], cwd=HERE, check=True)


def desktop_server():
    server = (ROOT / "server/server.mjs").read_text("utf8")
    handler = "const server = http.createServer(async (req, res) => {"
    changes = {
        "const dataDir = path.join(rootDir, 'data');": "const dataDir = path.join(process.env.YIXU_HOME, 'Data');",
        "const envPath = path.join(rootDir, '.env');": "const envPath = process.env.YIXU_ENV;",
        handler: (HERE / "session.mjs").read_text("utf8") + "\n" + handler + "\n  if (!allowDesktop(req, res, server)) return;",
    }
    for old, new in changes.items():
        if server.count(old) != 1:
            raise RuntimeError(f"Review launcher integration after server change: {old}")
        server = server.replace(old, new)
    start = server.index("server.listen(PORT, '127.0.0.1'")
    end = server.index("server.on('error'", start)
    return server[:start] + """process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
server.listen(PORT, '127.0.0.1', () => console.log('YIXU_PORT=' + server.address().port));
""" + server[end:]


def build():
    node = os.environ.get("YIXU_NODE") or shutil.which("node.exe")
    if not node or hashlib.sha256(Path(node).read_bytes()).hexdigest() != NODE_SHA256:
        raise SystemExit("Set YIXU_NODE to the official Node.js v24.20.0 Windows x64 node.exe.")
    BUILD.mkdir(exist_ok=True)
    compile_exe("Wardrobe.exe", HERE / "Wardrobe.cs")
    archive = BUILD / "payload.zip"
    # Never sweep the build directory, user profile, .env, uploads, or model caches.
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=4) as z:
        z.write(node, "node.exe")
        z.write(HERE / "NODE-LICENSE.txt", "NODE-LICENSE.txt")
        z.write(BUILD / "Wardrobe.exe", "Wardrobe.exe")
        z.writestr("settings.example", SETTINGS)
        z.writestr("server/server.mjs", desktop_server())
        for name in SERVER_FILES:
            z.write(ROOT / "server" / name, "server/" + name)
        for name in PUBLIC_FILES:
            z.write(ROOT / "public" / name, "public/" + name)
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()[:20]
    source = BUILD / "Release.cs"
    source.write_text((HERE / "Boot.cs").read_text("utf8").replace("VERSION_HASH", digest), encoding="utf8")
    compile_exe("Yixu-Open.exe", source, "/r:System.IO.Compression.dll",
                "/r:System.IO.Compression.FileSystem.dll", "/resource:" + str(archive) + ",app.zip")
    exe = BUILD / "Yixu-Open.exe"
    print(exe, hashlib.sha256(exe.read_bytes()).hexdigest(), flush=True)
    subprocess.run([str(exe), "--self-test"], cwd=BUILD, check=True, timeout=60)
    print("Desktop API self-test passed.")


PUBLIC_FILES = ("index.html", "yixu-offline.html", "editorial.css", "inspiration.css",
                "inspiration.js", "typography.css", "wear-plan.js", "garments.js", "outline.js")
if __name__ == "__main__":
    build()
