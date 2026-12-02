"""Build tools/i18n/strings.en.json: every unique translatable string of the
three production pages (+ head meta and JS UI strings), with context."""
import json, re, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from extract import extract

PAGES = {'index': 'index.html', 'methodology': 'methodology.html', 'partners': 'partners.html'}
JS = ['object', 'wrist cam', 'Close', 'Details', 'Please fill in all fields.', 'Please enter a valid email.',
      'Sending…', 'Sent. We’ll get back to you shortly.', 'Couldn’t send — please', 'Network error — please',
      'email us', 'Diagnose', 'Identify', 'Collect', 'Validate', 'Evaluate', 'Iterate', 'Data Engine', 'BATCH AFTER BATCH']
NOTES = {
    'Couldn’t send — please': 'followed by a link "email us" and a period',
    'Network error — please': 'followed by a link "email us" and a period',
    'email us': 'link text inside the two error messages above',
    'Diagnose': 'one of six stage names on a circular "Data Engine" diagram (short, one word if possible)',
    'BATCH AFTER BATCH': 'small uppercase caption under "Data Engine"',
    'object': 'tiny lowercase label on a diagram next to an object the hand grasps',
    'wrist cam': 'tiny lowercase label on a diagram next to the wrist camera',
}

def meta(src):
    out = {}
    m = re.search(r'<title>(.*?)</title>', src, re.S); out['title'] = m.group(1)
    for key, pat in [('description', r'<meta name="description" content="([^"]*)"'),
                     ('og:title', r'<meta property="og:title" content="([^"]*)"'),
                     ('og:description', r'<meta property="og:description" content="([^"]*)"')]:
        m = re.search(pat, src)
        if m: out[key] = m.group(1)
    return out

table, seen = [], {}
def add(en, where, kind, note=None):
    if en in seen:
        seen[en]['where'].append(where); return
    item = {'id': 's%03d' % (len(table) + 1), 'en': en, 'kind': kind, 'where': [where]}
    if note: item['note'] = note
    seen[en] = item; table.append(item)

for page, f in PAGES.items():
    src = open(f).read()
    for k, v in meta(src).items():
        add(v, f'{page}:head:{k}', 'head')
    for s, e, t, kind in extract(src):
        add(t, f'{page}:body', kind)
for s in JS:
    add(s, 'js', 'js', NOTES.get(s))
json.dump(table, open(os.path.join(os.path.dirname(__file__), 'strings.en.json'), 'w'), ensure_ascii=False, indent=1)
print(len(table), 'strings,', sum(len(re.sub('<[^>]+>', '', x['en']).split()) for x in table), 'words')
