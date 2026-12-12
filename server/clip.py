"""CPU-only local CLIP inference. No model calls or network access at runtime."""
import base64, hashlib, io, json, os, sys, time
from functools import lru_cache
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'data'
PUBLIC=ROOT/'public'
RUNTIME=DATA/'clip-runtime'
sys.path.insert(0,str(RUNTIME/'lib'))
os.environ['TOKENIZERS_PARALLELISM']='false'
import numpy as np
from PIL import Image, ImageOps
import onnxruntime as ort

MODEL='Xenova/clip-vit-base-patch32-int8-v1'
PROMPTS={
 'campus': ['a casual preppy college campus outfit with a polo shirt and white sneakers','a relaxed everyday outfit with a striped shirt and loose blue jeans','a college outfit with a cardigan, pleated skirt and loafers'],
 'formal': ['a minimalist office outfit with tailored trousers and a white shirt','a professional business outfit with a blazer and smart shoes','a smart neutral outfit for a formal presentation'],
 'romantic': ['a soft romantic pastel outfit with a floral dress','a graceful feminine outfit with lace and a flowy skirt','a delicate feminine outfit with a soft pink knit and mary janes'],
 'street': ['a sporty urban streetwear outfit with oversized hoodie and sneakers','street style with baggy denim and a baseball cap','a technical streetwear outfit with cargo pants and a cropped bomber jacket'],
 'retro': ['a vintage outfit with earthy brown plaid tweed and corduroy','a retro seventies outfit with flared jeans and boots','a nostalgic vintage outfit with a knitted vest and a long skirt'],
 'americana': ['an American vintage outfit with a varsity jacket and blue jeans','an Americana outfit with a graphic sweatshirt, denim and sneakers','a casual American retro outfit with a plaid shirt and faded denim']
}
def normalized(x):
    norm=np.linalg.norm(x,axis=-1,keepdims=True)
    if not np.isfinite(norm).all() or np.any(norm<1e-8):
        raise ValueError('Invalid CLIP vector')
    return x/norm

@lru_cache(maxsize=2)
def model(kind):
    cfg=ort.SessionOptions()
    cfg.intra_op_num_threads=min(os.cpu_count() or 2,4)
    cfg.inter_op_num_threads=1
    cfg.add_session_config_entry('session.intra_op.allow_spinning','0')
    return ort.InferenceSession(str(RUNTIME/(kind+'_model_quantized.onnx')),cfg,providers=['CPUExecutionProvider'])

@lru_cache(maxsize=1)
def tokenizer():
    from tokenizers import Tokenizer
    tok=Tokenizer.from_file(str(RUNTIME/'tokenizer.json'))
    tok.enable_truncation(max_length=77)
    return tok

def encode_texts(texts):
    if not texts: return np.empty((0,512),dtype=np.float32)
    # No attention-mask argument in this CLIP export. Causal attention and EOS pooling
    # make right padding invisible to pooled states. Keep the first EOS maximal.
    vectors=[]
    for start in range(0,len(texts),16):
        rows=[r.ids for r in tokenizer().encode_batch(texts[start:start+16])]
        ids=np.zeros((len(rows),max(map(len,rows))),dtype=np.int64)
        for i,row in enumerate(rows): ids[i,:len(row)]=row
        vectors.append(model('text').run(['text_embeds'],{'input_ids':ids})[0])
    return normalized(np.concatenate(vectors))

MEAN=np.array([.48145466,.4578275,.40821073],np.float32)
STD=np.array([.26862954,.26130258,.27577711],np.float32)
def encode_image(source):
    with Image.open(source) as raw:
        w,h=raw.size
        if w*h>24_000_000 or w<8 or h<8 or raw.format not in ('JPEG','PNG','WEBP','BMP'):
            raise ValueError('Unsupported image size or encoding')
        img=ImageOps.exif_transpose(raw)
        if 'A' in img.getbands():
            rgba=img.convert('RGBA')
            img=Image.new('RGB',rgba.size,'white')
            img.paste(rgba,mask=rgba.getchannel('A'))
        else:
            img=img.convert('RGB')
    # Keep head, hem and footwear on portrait photographs. Grey padding becomes
    # near-zero after CLIP normalization. Infer one image per run for stable int8 scales.
    tile=ImageOps.pad(img,(224,224),method=Image.Resampling.BICUBIC,color=(123,117,104))
    pixels=(np.asarray(tile,dtype=np.float32)/255.-MEAN)/STD
    x=np.ascontiguousarray(pixels.transpose(2,0,1)[None,:,:,:])
    return normalized(model('vision').run(['image_embeds'],{'pixel_values':x})[0][0])

@lru_cache(maxsize=1)
def style_vectors():
    return normalized(np.stack([encode_texts(['a fashion photo of a woman wearing '+p for p in prompts]).mean(axis=0) for prompts in PROMPTS.values()]))

def style_scores(vector):
    logits=style_vectors()@vector
    weights=np.exp((logits-logits.max())*65.)
    return dict(zip(PROMPTS,np.round(weights/weights.sum(),6).astype(float).tolist()))

def read_json(path,default=None):
    p=Path(path)
    return json.loads(p.read_text(encoding='utf-8-sig')) if p.exists() else default

def write_json(path,obj):
    p=Path(path)
    temp=p.with_name(p.name+'.'+str(os.getpid())+'.tmp')
    temp.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf8')
    temp.replace(p)

def discover():
    inputs={}
    for directory in ('style','sunset','winter'):
        for p in sorted((PUBLIC/'assets'/directory).glob('*')):
            if p.suffix.lower() in ('.jpg','.jpeg','.webp','.png'): inputs[p.stem]=p
    # Two legacy shoe images are embedded in the HTML rather than stored as files.
    html=(PUBLIC/'yixu-offline.html').read_text(encoding='utf8')
    assets=json.JSONDecoder().raw_decode(html.split('const assets = ',1)[1])[0]
    for key in ('canvas','loafer'):
        uri=assets.get(key,'')
        if uri.startswith('data:image/'):
            inputs[key]=io.BytesIO(base64.b64decode(uri.split(',',1)[1]))
    # Decode each atlas cell as a standalone CLIP input, without modifying the source.
    with Image.open(PUBLIC/'assets/ivory-set.png') as sheet:
        for i in range(6):
            x,y=(i%3)*512,(i//3)*512
            buf=io.BytesIO()
            sheet.crop((x,y,x+512,y+512)).save(buf,format='PNG')
            buf.seek(0)
            inputs['ivory'+str(i)]=buf
    catalog=read_json(PUBLIC/'assets/inspiration/catalog.json',[])
    if isinstance(catalog,dict): catalog=catalog['items']
    for item in catalog:
        src=item['src'].split('?')[0].lstrip('/')
        p=(PUBLIC/src).resolve()
        if not p.is_relative_to(PUBLIC.resolve()) or not p.is_file():
            raise ValueError('Unavailable local inspiration '+item['id'])
        if item['id'] in inputs: raise ValueError('Duplicate catalog id '+item['id'])
        if item.get('region'):
            x,y,w,h=item['region']
            with Image.open(p) as src_image:
                crop=src_image.crop((x,y,x+w,y+h))
                buf=io.BytesIO();crop.save(buf,format='PNG');buf.seek(0)
                inputs[item['id']]=buf
        else:
            inputs[item['id']]=p
    return inputs

def index():
    started=time.monotonic()
    file=DATA/'clip-index.json'
    old=read_json(file,{})
    meta=DATA/'clip-runtime/index-hashes.json'
    previous=read_json(meta,{})
    index,hashes={},{}
    computed=0
    for key,path in discover().items():
        digest=hashlib.sha256((path.getvalue() if isinstance(path,io.BytesIO) else path.read_bytes())+MODEL.encode()).hexdigest()
        hashes[key]=digest
        if key in old and previous.get(key)==digest:
            vec=np.array(old[key]['vector'],dtype=np.float32)
        else:
            vec=encode_image(path)
            computed+=1
        index[key]={'vector':[round(float(v),7) for v in vec],'scores':{k:round(v,6) for k,v in style_scores(vec).items()}}
        if len(index)%40==0: print('Embedded',len(index),flush=True)
    write_json(DATA/'clip-prompts.json',dict(zip(PROMPTS,style_vectors().astype(float).tolist())))
    write_json(file,index)
    write_json(meta,hashes)
    print('Total',len(index),'encoded',computed,'seconds',round(time.monotonic()-started,2))

if __name__=='__main__':
    cmd=sys.argv[1]
    if cmd=='index': index()
    elif cmd=='text':
        texts=read_json(sys.argv[2])
        write_json(sys.argv[3],encode_texts(texts).tolist())
    elif cmd=='image':
        data=base64.b64decode(sys.stdin.buffer.read(17_000_000),validate=True)
        vec=encode_image(io.BytesIO(data))
        from reference import detect
        info=detect(data,vec)
        print(json.dumps({'vector':vec.tolist(),'hints':info},allow_nan=False))
    else: raise ValueError('Expected image, text or index')
