"""Score OCR results: python3 score.py photos.json result.jsonl...

F1 compares characters in Chinese, Japanese and Korean and whole words in
other languages, without regard to order, case or punctuation.
"""
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict

BY_CHARACTER = {'zh', 'zh-Hant', 'yue', 'ja', 'ko'}


def parts(text, lang):
    text = unicodedata.normalize('NFKC', text).replace('’', "'").lower()
    if lang in BY_CHARACTER:
        return Counter(c for c in text if c.isalnum())
    return Counter(w for w in (re.sub(r'^\W+|\W+$', '', w) for w in text.split()) if w)


def main(photo_list, results):
    photos = {p['id']: p for p in json.load(open(photo_list, encoding='utf8'))}
    sets = list(dict.fromkeys(p['set'] for p in photos.values()))
    width = max(len(s) for s in sets) + 2
    print(' ' * 24 + ''.join(f'{s:>{width}}' for s in sets) + '    mean  median ms  p90 ms')
    for path in results:
        totals, times = defaultdict(lambda: [0, 0, 0]), []
        rows = {r['id']: r for r in map(json.loads, open(path, encoding='utf8'))}
        for key, photo in photos.items():
            want = parts(photo['text'], photo['lang'])
            # A photo without a result counts as nothing read.
            got = parts(' '.join(rows[key]['lines']) if key in rows else '', photo['lang'])
            total = totals[photo['set']]
            total[0] += sum((want & got).values())
            total[1] += sum(got.values())
            total[2] += sum(want.values())
        times = sorted(r['ms'] for r in rows.values())
        f1 = [200 * totals[s][0] / max(1, totals[s][1] + totals[s][2]) for s in sets]
        print(f"{path.split('/')[-1].removesuffix('.jsonl')[:23]:24}" + ''.join(f'{v:{width}.1f}' for v in f1)
              + f'{sum(f1) / len(f1):8.1f}{times[len(times) // 2]:11.0f}{times[int(len(times) * .9)]:8.0f}')


main(sys.argv[1], sys.argv[2:])
