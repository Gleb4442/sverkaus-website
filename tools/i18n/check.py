"""Validate tools/i18n/<lang>.json against strings.en.json.
usage: python3 tools/i18n/check.py <lang>"""
import json, re, sys, os, collections
D = os.path.dirname(os.path.abspath(__file__))
lang = sys.argv[1]
src = json.load(open(os.path.join(D, 'strings.en.json')))
tr = json.load(open(os.path.join(D, f'{lang}.json')))
errs, warns = [], []
tag = re.compile(r'<[^>]+>')
SCRIPT = {'uk': r'[Ѐ-ӿ]', 'ru': r'[Ѐ-ӿ]', 'zh': r'[一-鿿]', 'ko': r'[가-힯]'}
for it in src:
    i, en = it['id'], it['en']
    if i not in tr: errs.append(f'{i}: missing'); continue
    t = tr[i]
    if not isinstance(t, str) or not t.strip(): errs.append(f'{i}: empty'); continue
    a, b = collections.Counter(tag.findall(en)), collections.Counter(tag.findall(t))
    if a != b: errs.append(f'{i}: HTML tags differ\n   en: {sorted(a.elements())}\n   {lang}: {sorted(b.elements())}')
    if re.search(r'&(?!amp;|lt;|gt;|quot;|nbsp;|#\d+;|#x[0-9a-fA-F]+;)', t) and it['kind'] != 'js':
        errs.append(f'{i}: raw "&" — write &amp; in HTML strings')
    if it['kind'] == 'attr' and '"' in t: errs.append(f'{i}: attribute value must not contain a double quote')
    plain_en = tag.sub('', en).strip()
    if t.strip() == en.strip() and len(plain_en.split()) > 2:
        warns.append(f'{i}: identical to English: {plain_en[:70]}')
    if lang in SCRIPT and len(plain_en.split()) > 2 and not re.search(SCRIPT[lang], tag.sub('', t)):
        warns.append(f'{i}: no {lang} script characters: {tag.sub("", t)[:70]}')
extra = set(tr) - {x['id'] for x in src}
if extra: warns.append(f'unknown ids: {sorted(extra)}')
for w in warns: print('WARN', w)
for e in errs: print('ERROR', e)
print(f'{lang}: {len(src)} strings, {len(errs)} errors, {len(warns)} warnings')
sys.exit(1 if errs else 0)
