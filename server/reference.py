"""CPU-only text/image matching of clothing categories. No attention to faces."""
from io import BytesIO
from PIL import Image, ImageOps
import numpy as np
from pathlib import Path
from functools import lru_cache
from traits import palette
VOCAB={
 'top':{'衬衫':'a button-up collared shirt or blouse','针织':'a knitted sweater or cardigan','T恤':'a crew neck casual T-shirt','背心':'a sleeveless tank top','西装':'a business suit blazer','卫衣':'a hoodie or sweatshirt','夹克':'a jacket','':'a dress'},
 'bottom':{'裙':'a skirt with a flowing hem','短裤':'shorts','长裤':'full-length trousers or jeans','':'a one-piece dress'},
 'shoe':{'乐福':'black leather loafers or dress shoes','运动鞋':'white sneakers or sports shoes','靴':'a pair of boots','高跟':'high heels','':'no visible shoes'}
}
@lru_cache(maxsize=1)
def texts():
    import clip
    path=Path(__file__).resolve().parents[1]/'data/clip-runtime/reference-v1.npy'
    if path.exists():return np.load(path,allow_pickle=False)
    arr=clip.encode_texts(['a fashion photo of a woman wearing '+word for choices in VOCAB.values() for word in choices.values()])
    np.save(path,arr)
    return arr

def detect(data,vector):
    import clip
    im=ImageOps.exif_transpose(Image.open(BytesIO(data))).convert('RGB')
    colors,contrast=palette(im)
    result={'colors':colors,'relation':contrast}
    mat=texts()
    start=0
    for key,(y1,y2) in zip(VOCAB,[(.12,.51),(.40,.86),(.73,1.)]):
        w,h=im.size
        part=im.crop((int(.16*w),int(y1*h),int(.84*w),int(y2*h)))
        if min(part.size)<8: continue
        sample=BytesIO();part.save(sample,'PNG');sample.seek(0)
        local=clip.encode_image(sample)
        labels=list(VOCAB[key])
        sim=mat[start:start+len(labels)]@(.62*local+.38*vector)
        start+=len(labels)
        best=np.argsort(-sim)
        margin=sim[best[0]]-sim[best[1]]
        result[key]=labels[best[0]] if margin>.0025 else ''
    return result
