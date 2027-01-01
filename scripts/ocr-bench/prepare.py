"""Download the photos of the OCR benchmark: python3 prepare.py <folder>

Writes dev.json for choosing settings and test.json for reporting results.
Needs Pillow and about 1.5 GB. The photos stay out of the repository.
"""
import base64
import csv
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

from PIL import Image

CC_OCR = 'https://huggingface.co/datasets/wulipc/CC-OCR/resolve/main/'
# file, language, photos, keep every n-th
SETS = [
    ('multi_lan_ocr/Japanese/Japanese_150', 'ja', 150, 1),
    ('multi_lan_ocr/Korean/Korean_150', 'ko', 150, 1),
    ('multi_lan_ocr/French/French_150', 'fr', 150, 1),
    ('multi_lan_ocr/Spanish/Spanish_150', 'es', 150, 1),
    ('multi_scene_ocr/scene_text/zh_scene_450', 'zh', 150, 3),
    ('multi_scene_ocr/ugc_text/zh_dense_50', 'zh', 50, 1),
    ('multi_scene_ocr/document_text/CORD_100', 'en', 50, 2),
    ('multi_scene_ocr/scene_text/IC15_500', 'en', 100, 5),
]
# Japanese signs and receipts, photographed with phones.
JAWILDTEXT = 'https://datasets-server.huggingface.co/rows?dataset=llm-jp/jawildtext&config={}&split=train&offset=0&length={}'
JAWILDTEXT_SETS = [('board_vqa', 80), ('receipt_kie', 50)]


def fetch(url):
    with urlopen(url, timeout=120) as response:
        return response.read()


def save(folder, name, data):
    path = folder / f'{name}.jpg'
    with Image.open(BytesIO(data)) as image:
        if image.format == 'JPEG':
            path.write_bytes(data)
        else:
            image.convert('RGB').save(path, quality=95)
    return str(path)


def main(folder):
    photos_dir = folder / 'photos'
    photos_dir.mkdir(parents=True, exist_ok=True)
    csv.field_size_limit(1 << 30)
    photos = []
    with ThreadPoolExecutor(8) as pool:
        tables = pool.map(lambda s: fetch(f'{CC_OCR}{s[0]}.tsv'), SETS)
        for (path, lang, count, step), table in zip(SETS, tables):
            name = path.rsplit('/', 1)[1]
            for row in list(csv.DictReader(table.decode('utf-8').splitlines(), delimiter='\t'))[::step][:count]:
                key = f"{name}_{row['index']}"
                photos.append({'id': key, 'set': name, 'lang': lang, 'text': row['answer'],
                               'file': save(photos_dir, key, base64.b64decode(row['image']))})
        for name, count in JAWILDTEXT_SETS:
            rows = [item['row'] for item in json.loads(fetch(JAWILDTEXT.format(name, count)))['rows']]
            for row, data in zip(rows, pool.map(lambda r: fetch(r['image']['src']), rows)):
                key = f"{name}_{Path(str(row['image_id'])).name}"
                photos.append({'id': key, 'set': name, 'lang': 'ja', 'file': save(photos_dir, key, data),
                               'text': '\n'.join(line['text'] or '' for line in row['polygons'])})
    seen, splits = {}, {'dev': [], 'test': []}
    for photo in photos:
        seen[photo['set']] = index = seen.get(photo['set'], -1) + 1
        splits['dev' if index % 2 == 0 else 'test'].append(photo)
    for name, part in splits.items():
        (folder / f'{name}.json').write_text(json.dumps(part, ensure_ascii=False), encoding='utf-8')
        print(name, len(part), 'photos')


main(Path(sys.argv[1]).resolve())
