"""Download the quantized CLIP tower files and optionally install isolated wheels."""
import concurrent.futures as cf
from pathlib import Path
import hashlib, json, os, shutil, subprocess, sys, urllib.request

RUNTIME = Path(__file__).resolve().parents[1] / 'data/clip-runtime'
RUNTIME.mkdir(parents=True,exist_ok=True)
SOURCES = [
 'https://modelscope.cn/models/Xenova/clip-vit-base-patch32/resolve/master/',
 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/',
]
FILES = {'onnx/vision_model_quantized.onnx':89117001, 'onnx/text_model_quantized.onnx':64504507, 'tokenizer.json':2224119}
def get_file(name):
    dest=RUNTIME/Path(name).name
    part=dest.with_suffix('.partial')
    if not dest.exists() or dest.stat().st_size!=FILES[name]:
        for base in SOURCES:
            try:
                with urllib.request.urlopen(base+name,timeout=45) as response,part.open('wb') as out:
                    shutil.copyfileobj(response,out,length=1024*1024)
                if part.stat().st_size!=FILES[name]:
                    raise ValueError('Wrong download size')
                part.replace(dest)
                print('Downloaded',name,flush=True)
                break
            except Exception as exc:
                print('Retry',name,str(exc)[:120],flush=True)
        else:
            raise RuntimeError('Cannot download '+name)
    digest=hashlib.sha256(dest.read_bytes()).hexdigest()
    print(name,digest,flush=True)
    return digest

if __name__=='__main__':
    if '--models-only' not in sys.argv:
        subprocess.check_call([sys.executable,'-m','pip','install','--target',str(RUNTIME/'lib'),'--no-deps','onnxruntime==1.22.1','tokenizers==0.21.4','numpy==2.2.6','Pillow==11.3.0'])
    with cf.ThreadPoolExecutor(max_workers=3) as executor:
        digests=dict(zip(FILES,executor.map(get_file,FILES)))
    (RUNTIME/'hashes.json').write_text(json.dumps(digests,indent=2))
