"""YIXU catalogue trait extraction. Offline after local CLIP setup.
From repo root:
  python server/traits.py --self-test
  python server/traits.py --prepare
  python server/traits.py
Input: public/assets/inspiration/catalog.json and data/clip-index.json.
--palette-only is a clearly labelled fallback. No network or paid model calls.
"""
import argparse
import json
import hashlib
from pathlib import Path
from collections import Counter

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
DATA = ROOT / 'data'
CATALOG = PUBLIC / 'assets/inspiration/catalog.json'
INDEX = DATA / 'clip-index.json'
OUTPUT = DATA / 'traits.json'
# Candidate labels describe visible appearance, not physical composition.
# The empty key acts as an explicit abstention candidate.
GROUPS = {
    'silhouette': {
        '短上衣配高腰下装': 'a cropped top with high waist bottoms, short top and long legs',
        '宽上装配窄下装': 'an oversized loose top and slim fitted pants',
        '合身上衣配宽下装': 'a fitted slim top with wide bottoms or a full flared skirt',
        '上下装均宽松': 'an oversized baggy top with loose baggy trousers',
        '长外套叠穿': 'a long coat layered over an outfit extending below the knees',
        '连身廓形': 'a one piece dress, continuous silhouette',
        '': 'a regular fit outfit, the waistline is unclear',
    },
    'material': {
        '牛仔': 'faded denim jeans or a denim jacket with visible seams',
        '针织': 'ribbed knitted sweater or chunky cable knit texture',
        '皮革': 'glossy black leather or faux leather clothing',
        '蕾丝': 'sheer lace, embroidered eyelet or tulle clothing',
        '缎面': 'silky shiny satin fabric with a soft sheen',
        '绗缝': 'padded puffer jacket or quilted fabric',
        '': 'plain matte smooth clothing with no visible texture',
    },
    'top': {
        '衬衫': 'a button down collared shirt or blouse',
        'T恤': 'a short sleeved crew neck T shirt',
        '背心': 'a sleeveless tank top or camisole',
        '针织衫': 'a knitted sweater or cardigan',
        '卫衣': 'a casual hoodie or sweatshirt',
        '西装': 'a tailored blazer suit jacket with lapels',
        '大衣': 'a long trench coat or winter overcoat',
        '夹克': 'a short zip front bomber or biker jacket',
        '': 'a one piece dress with no separate top',
    },
    'bottom': {
        '牛仔裤': 'blue denim jeans',
        '阔腿裤': 'wide leg trousers',
        '直筒裤': 'straight leg tailored pants',
        '短裤': 'shorts above the knee',
        '短裙': 'a short skirt above the knee',
        '中长裙': 'a long skirt below the knee',
        '连衣裙': 'a one piece dress',
        '': 'pants or skirt not visible in the photograph',
    },
    'pattern': {
        '条纹': 'striped clothing',
        '格纹': 'plaid checkered clothing',
        '印花': 'colorful floral or graphic printed clothing',
        '波点': 'polka dot clothing',
        '': 'solid plain color clothing without patterns',
    }
}
PROMPTS = ['a fashion photograph of a woman wearing ' + text + '.'
           for group in GROUPS.values() for text in group.values()]
SIGNATURE = hashlib.sha256(json.dumps(PROMPTS).encode()).hexdigest()[:12]
CACHE = DATA / 'clip-runtime' / ('traits-text-' + SIGNATURE + '.npy')


def normalized(matrix):
    arr = np.asarray(matrix, dtype=np.float32)
    lens = np.linalg.norm(arr, axis=-1, keepdims=True)
    if not np.isfinite(lens).all() or (lens < 1e-7).any():
        raise ValueError('Invalid CLIP vector')
    return arr / lens


def prototypes():
    if CACHE.exists():
        mat = np.load(CACHE, allow_pickle=False)
    else:
        import clip
        mat = normalized(clip.encode_texts(PROMPTS))
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        np.save(CACHE, mat)
    if mat.ndim != 2 or len(mat) != len(PROMPTS):
        raise ValueError('Text vector count differs from trait vocabulary')
    return normalized(mat)


def color_name(rgb):
    import colorsys
    r, g, b = rgb
    hue, sat, value = colorsys.rgb_to_hsv(r, g, b)
    h = hue * 360
    light = .21*r + .72*g + .07*b
    if value < 52:
        return '黑色'
    if max(rgb) - min(rgb) < 16 or sat < .095:
        return '白色' if light >= 215 else '深灰' if light < 96 else '灰色'
    if h >= 342 or h < 16:
        return '粉色' if light > 146 else '酒红' if light < 85 else '红色'
    if h < 49:
        return '米色' if sat < .3 and light > 160 else '橙色' if value > 197 and sat > .58 else '棕色'
    if h < 71:
        return '米色' if sat < .3 else '黄色'
    if h < 170:
        return '绿色'
    if h < 258:
        return '深蓝' if light < 100 else '浅蓝' if light > 155 else '蓝色'
    return '粉色' if h > 305 and light > 140 else '紫色'


def palette(image):
    # Centre-weighted torso / hip samples. Reject strong edge-background matches
    # where possible. This is not segmentation and may include hair, skin or props.
    im = ImageOps.exif_transpose(image)
    if 'A' in im.getbands():
        bg = Image.new('RGB', im.size, 'white')
        bg.paste(im, mask=im.getchannel('A'))
        im = bg
    pixels = np.asarray(im.convert('RGB').resize((72, 108)), dtype='f')
    x = np.arange(72)[None, :]
    center = np.exp(-((x-35.5)/11.5)**2)
    pairs = []
    for start, stop in [(20,34), (47,66)]:
        roi = pixels[start:stop]
        sides = np.concatenate([roi[:,:5],roi[:,-5:]], axis=1)
        near = np.min([np.linalg.norm(roi - np.median(edge,axis=1,keepdims=True), axis=2)
                       for edge in (sides[:,:5], sides[:,-5:])], axis=0)
        weights = center * np.where(near < 22, .18, 1.0)
        keys, inv = np.unique((roi.reshape(-1,3)/22).astype(int), axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        bins = np.bincount(inv, weights=weights.ravel())
        colors = Counter()
        for num, key in enumerate(keys):
            colors[color_name(key*22+10)] += bins[num]
        name, score = colors.most_common(1)[0]
        mean_light = float((roi.mean(axis=2)*weights).sum()/weights.sum())
        pairs.append((name, score/weights.sum(), mean_light))
    colors = list(dict.fromkeys(c for c, support, _ in pairs if support >= .22))
    diff = pairs[0][2] - pairs[1][2]
    relation = '中部色块接近' if len(colors) == 1 else '上下色块明度接近'
    if abs(diff) > 45:
        relation = '上浅下深' if diff > 0 else '上深下浅'
    elif not colors:
        relation = '配色待确认'
    return colors, relation


def classify(scores):
    # Scores are cosine similarities, never probabilities. The gap is a heuristic.
    result, margins = {}, {}
    offset = 0
    for kind, group in GROUPS.items():
        vals = scores[offset:offset + len(group)]
        offset += len(group)
        first, second = np.argsort(-vals)[:2]
        margin = float(vals[first] - vals[second])
        margins[kind] = round(margin, 4)
        if margin >= (.012 if kind in ('pattern','material') else .006):
            result[kind] = list(group)[first]
    return result, margins


def describe(image, scores=None):
    colors, tone = palette(image)
    labels, gaps = classify(scores) if scores is not None else ({}, {})
    top, bottom = labels.get('top'), labels.get('bottom')
    shape = labels.get('silhouette')
    material = labels.get('material')
    links = []
    if bottom == '连衣裙' and top not in ('外套','大衣','夹克','西装'):
        top = None
        shape = '连身廓形'
    if shape == '连身廓形' and bottom and bottom != '连衣裙':
        shape = None
    if bottom in ('短裙','短裤') and shape == '短上衣配高腰下装':
        shape = None
    if top and bottom:
        links.append(top + '配' + bottom)
    links.append(tone)
    keywords = [v for v in [top, bottom, labels.get('pattern'), material] + colors if v]
    if shape:
        for cue in ['短上衣','高腰','宽松','合身','宽上装','长外套']:
            if cue in shape:
                keywords.append(cue)
    return dict(colors=colors, silhouette=shape or '版型待确认',
                material=material+'质感' if material else '待确认',
                relation='，'.join(links), keywords=list(dict.fromkeys(keywords)),
                method='clip+palette' if scores is not None else 'palette',
                evidence=dict(margins=gaps, colorMethod='中心分区估色'))


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def reviews():
    path = Path(__file__).with_name('traits-review.txt')
    result = {}
    if path.exists():
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            if not line or line.startswith('#'):
                continue
            key, top, bottom, shape, texture, pattern, colors = line.split()
            if key in result:
                raise ValueError('Duplicate review ' + key)
            result[key] = (top, bottom, shape, texture, pattern, colors.split(','))
    return result


def refine(prediction, review):
    # Synthetic photos are visually checked on the source contact sheets.
    # Keep raw model proposals for auditing and promote matching terms first.
    top, bottom, shape, texture, pattern, colors = review
    data = prediction.copy()
    terms = [x for x in (top, bottom, texture, pattern, *colors) if x != '-']
    for cue in ['短上衣', '高腰', '宽松', '合身', '宽上装', '长外套']:
        if cue in shape:
            terms.append(cue)
    matches = [x for x in prediction['keywords'] if any(x in y for y in terms)]
    data['keywords'] = list(dict.fromkeys(matches + terms))
    data['colors'] = colors
    data['silhouette'] = shape
    data['material'] = (texture if texture.endswith('感') else texture+'质感') if texture != '-' else '待确认'
    data['relation'] = top + '配' + bottom if bottom != '-' else top
    if len(colors) == 1:
        data['relation'] += '，同色呼应'
    data['method'] += '+review'
    data['evidence']['beforeReview'] = {k:v for k,v in prediction.items()
                                        if k not in ('evidence', 'method')}
    return data


def build(entries, index, text, output=OUTPUT):
    traits = {}
    reviewed = reviews()
    keys = [str(x['id']) for x in entries if str(x['id']) in index]
    # Reduce prompt bias across this gallery, keeping some absolute similarity.
    bias = 0
    if text is not None and len(keys) >= 15:
        vectors = normalized([index[key]['vector'] for key in keys])
        bias = .85 * (text @ vectors.mean(axis=0))
    for item in entries:
        key = str(item['id'])
        if key in traits:
            raise ValueError('Duplicate catalogue id ' + key)
        src = (PUBLIC / item['src'].split('?')[0].lstrip('/')).resolve()
        if not src.is_relative_to(PUBLIC.resolve()):
            raise ValueError('Asset outside public directory')
        scores = None
        if text is not None and key in index:
            scores = text @ normalized(index[key]['vector']) - bias
        with Image.open(src) as image:
            if item.get('region'):
                x,y,w,h=item['region']
                image=image.crop((x,y,x+w,y+h))
            traits[key] = describe(image, scores)
        if key in reviewed:
            traits[key] = refine(traits[key], reviewed[key])
            if item.get('layerNames'):
                traits[key]['keywords']=list(dict.fromkeys(item['layerNames']+traits[key]['keywords']))
                traits[key]['relation']=item['title']
    if not traits:
        raise ValueError('Empty catalogue')
    # Atomically replace the local snapshot. Reload the route after rebuilding.
    tmp = output.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(traits, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    tmp.replace(output)
    print('Items:', len(traits), 'methods:', dict(Counter(x['method'] for x in traits.values())))
    for name in ['material','silhouette']:
        print(name, dict(Counter(x[name] for x in traits.values())))
    return traits


def self_test():
    # Pixel fixtures exercise sampling only; no demonstration images are overwritten.
    import tempfile
    garment = Image.new('RGB', (72,108), 'white')
    garment.paste((244,242,238), (21,20,50,50))
    garment.paste((23,43,90), (20,51,52,92))
    x = describe(garment)
    assert x['colors'] == ['白色','深蓝'], x
    assert x['relation'] == '上浅下深' and x['method'] == 'palette'
    no_signal = np.zeros(len(PROMPTS))
    assert describe(garment, no_signal)['material'] == '待确认'
    evidence = no_signal.copy()
    chosen = ['短上衣配高腰下装','牛仔','衬衫','牛仔裤','条纹']
    offset = 0
    for group, label in zip(GROUPS.values(), chosen):
        evidence[offset + list(group).index(label)] = .1
        offset += len(group)
    x = describe(garment, evidence)
    assert x['material']=='牛仔质感' and '衬衫配牛仔裤' in x['relation']
    assert '高腰' in x['keywords'] and '条纹' in x['keywords']
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / 'traits.json'
        sample = [dict(id='one', src='assets/style/wideDenim.jpg')] if (PUBLIC/'assets/style/wideDenim.jpg').is_file() else [dict(id='one', src='assets/sunset/wideDenim.jpg')]
        build(sample, {}, None, path)
        assert read(path)['one']['method'] == 'palette'
    print('PASS palette, low-margin abstention, semantic cues, fallback export')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--self-test', action='store_true')
    action.add_argument('--prepare', action='store_true')
    action.add_argument('--palette-only', action='store_true')
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.prepare:
        print('Local text vectors:', prototypes().shape)
    else:
        catalog = read(CATALOG)
        if args.palette_only:
            build(catalog, {}, None)
        else:
            build(catalog, read(INDEX), prototypes())
