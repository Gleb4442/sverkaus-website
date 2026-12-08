"""Find translatable units in a v3 page.

A unit is either the inner HTML of the outermost element that holds text and
no block-level descendants (so a sentence with an inline <a>/<strong> stays
one unit), a bare text node inside a block container, or a translatable
attribute (alt, aria-label, placeholder, title, data-tag).
Returns (start, end, text) offsets into the source, non-overlapping.
"""
from html.parser import HTMLParser
import re

INLINE = {'a', 'strong', 'em', 'b', 'i', 'span', 'br', 'code', 'sup', 'sub', 'small', 'abbr'}
VOID = {'br', 'img', 'input', 'meta', 'link', 'hr', 'source', 'wbr', 'path', 'circle', 'rect',
        'line', 'polyline', 'polygon', 'ellipse', 'stop', 'feGaussianBlur', 'feImage',
        'feDisplacementMap', 'feColorMatrix', 'feBlend', 'use'}
SKIP = {'script', 'style', 'svg', 'head', 'title'}
ATTRS = ('alt', 'aria-label', 'placeholder', 'title', 'data-tag', 'data-prompt-one', 'data-prompt-buyer', 'data-prompt-site', 'data-copied')


class P(HTMLParser):
    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src = src
        self.lines = [0]
        for m in re.finditer('\n', src):
            self.lines.append(m.end())
        self.stack = []   # dicts: tag, inner_start, has_block, has_text, texts
        self.units = []
        self.skip = 0

    def off(self):
        l, c = self.getpos()
        return self.lines[l - 1] + c

    def handle_starttag(self, tag, attrs):
        start = self.off()
        text = self.get_starttag_text()
        end = start + len(text)
        if self.skip:
            if tag in SKIP and not text.endswith('/>'):
                self.skip += 1
            return
        for name, val in attrs:
            if name in ATTRS and val and re.search('[A-Za-z]', val) and name != 'aria-label' or (name == 'aria-label' and val and ' ' in val or name == 'aria-label' and val and val[0].isupper()):
                if not (val and re.search('[A-Za-z]', val)):
                    continue
                m = re.search(r'\s%s="([^"]*)"' % re.escape(name), text)
                if m:
                    self.units.append((start + m.start(1), start + m.end(1), m.group(1), 'attr'))
        if tag in SKIP:
            if not text.endswith('/>'):
                self.skip = 1
            return
        if tag in VOID or text.endswith('/>'):
            if tag not in INLINE:
                for s in self.stack:
                    s['has_block'] = True
            return
        if tag not in INLINE:
            for s in self.stack:
                s['has_block'] = True
        self.stack.append({'tag': tag, 'inner': end, 'has_block': False, 'has_text': False, 'texts': [], 'cands': []})

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        pos = self.off()
        if self.skip:
            if tag in SKIP:
                self.skip -= 1
            return
        if tag in VOID:
            return
        # pop to matching tag
        while self.stack:
            node = self.stack.pop()
            if node['tag'] == tag:
                break
        else:
            return
        parent = self.stack[-1] if self.stack else None
        if not node['has_block'] and node['has_text']:
            unit = (node['inner'], pos, self.src[node['inner']:pos], 'html')
            if parent is not None:
                parent['has_text'] = True
                parent['cands'].append(unit)
            else:
                self.units.append(unit)
        else:
            # block container: its bare texts and candidate children become units
            self.units.extend(node['texts'])
            self.units.extend(node['cands'])
            if parent is not None:
                parent['has_block'] = True

    def handle_data(self, data):
        if self.skip or not self.stack:
            return
        if not data.strip() or not re.search(r'[A-Za-z]', data):
            if data.strip():
                self.stack[-1]['has_text'] = True
            return
        start = self.off()
        lead = len(data) - len(data.lstrip())
        trail = len(data.rstrip())
        node = self.stack[-1]
        node['has_text'] = True
        node['texts'].append((start + lead, start + trail, data.strip(), 'text'))

    def handle_entityref(self, name):
        if self.stack and not self.skip:
            self.stack[-1]['has_text'] = True

    handle_charref = handle_entityref


def extract(src, body_only=True):
    p = P(src)
    p.feed(src)
    p.close()
    units = []
    b0 = src.index('<body') if body_only else 0
    for s, e, t, kind in p.units:
        if s < b0:
            continue
        txt = t.strip()
        if not re.search(r'[A-Za-z]', re.sub(r'<[^>]+>', '', txt)):
            continue
        # trim surrounding whitespace into offsets
        ls = len(t) - len(t.lstrip())
        units.append((s + ls, s + ls + len(txt), txt, kind))
    units.sort()
    out, last = [], -1
    for u in units:
        if u[0] >= last:
            out.append(u); last = u[1]
    return out


if __name__ == '__main__':
    import sys
    src = open(sys.argv[1]).read()
    for s, e, t, k in extract(src):
        print(k, '|', t[:110].replace('\n', ' '))


# The footer language row differs per page (DE links to /de/<page>, ...). Before
# extracting, put it back in one canonical form so the footer stays a single string.
LANG_ROW = re.compile(r'<a href="/de[^"]*"[^>]*>DE</a>.*?<a href="/ko[^"]*"[^>]*>한국어</a>', re.S)
CANON_ROW = '\n            <span class="footer-dot">·</span>\n            '.join(
    f'<a href="/{l}">{t}</a>' for l, t in [('de', 'DE'), ('pl', 'PL'), ('uk', 'UA'), ('zh', '中文'), ('ko', '한국어')])


def canonical(src):
    return LANG_ROW.sub(lambda m: CANON_ROW, src, count=1)
