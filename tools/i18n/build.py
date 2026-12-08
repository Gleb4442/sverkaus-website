"""Generate the localized pages from the English sources.

    python3 tools/i18n/build.py            # all languages that have <lang>.json
    python3 tools/i18n/build.py de pl      # only these

Sources: the English pages listed in PAGES.
Strings: tools/i18n/strings.en.json + tools/i18n/<lang>.json (id -> text).
Output:  <lang>/<page>.html for every page in PAGES.
Also refreshes the hreflang links and the footer language picker in the English pages.
After changing English copy: run strings.py, translate the new ids, run build.py.
"""
import json, os, re, sys

D = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(D))
sys.path.insert(0, D)
from extract import extract  # noqa: E402

BASE = 'https://www.sverkaus.com'
PAGES = ['index', 'methodology', 'compare', 'domains', 'formats', 'privacy', 'partners']
LANGS = ['de', 'pl', 'uk', 'zh', 'ko']
LABEL = {'en': 'EN', 'de': 'DE', 'pl': 'PL', 'uk': 'UA', 'zh': '中文', 'ko': '한국어'}
OG_LOCALE = {'en': 'en_US', 'de': 'de_DE', 'pl': 'pl_PL', 'uk': 'uk_UA', 'zh': 'zh_CN', 'ko': 'ko_KR'}
FONTS = {
    'uk': 'https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800;900&family=Manrope:wght@400;500;600;700;800&display=swap',
    'zh': 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&display=swap',
    'ko': 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap',
}


def path(lang, page):
    p = '' if page == 'index' else '/' + page
    if lang == 'en':
        return p or '/'
    return '/' + lang + p


def url(lang, page):
    return BASE + path(lang, page) if path(lang, page) != '/' else BASE + '/'


def hreflang_block(page):
    lines = [f'    <link rel="alternate" hreflang="{l}" href="{url(l, page)}">' for l in ['en'] + LANGS]
    lines.append(f'    <link rel="alternate" hreflang="x-default" href="{url("en", page)}">')
    return '\n'.join(lines) + '\n'


def set_hreflang(head, page):
    head = re.sub(r'    <link rel="alternate" hreflang="[^"]+" href="[^"]*">\n', '', head)
    return head.replace('    <link rel="alternate" type="text/plain" href="/llms.txt"',
                        hreflang_block(page) + '    <link rel="alternate" type="text/plain" href="/llms.txt"', 1)


NATIVE = {'en': 'English', 'de': 'Deutsch', 'pl': 'Polski', 'uk': 'Українська', 'zh': '中文', 'ko': '한국어'}
LANG_WORD = {'en': 'Language', 'de': 'Sprache', 'pl': 'Język', 'uk': 'Мова', 'zh': '语言', 'ko': '언어'}
GLOBE = '<svg class="lp-globe" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9s1.3-6.2 3.9-9z"/></svg>'
CHEV = '<svg class="lp-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>'


def lang_pick(lang, page):
    """Footer language picker for <lang>/<page> (generated, never translated)."""
    items = []
    for l in ['en'] + LANGS:
        cur = ' aria-current="true"' if l == lang else ''
        items.append(f'                    <a href="{path(l, page)}" hreflang="{l}" lang="{l}"{cur}>{NATIVE[l]}</a>')
    return (f'<details class="lang-pick" translate="no">\n'
            f'                <summary aria-label="{LANG_WORD[lang]}: {NATIVE[lang]}">{GLOBE}<span>{NATIVE[lang]}</span>{CHEV}</summary>\n'
            f'                <div class="lang-menu">\n' + '\n'.join(items) + '\n                </div>\n            </details>')


LANG_PICK = re.compile(r'<details class="lang-pick".*?</details>', re.S)


def set_lang_pick(html, lang, page):
    assert LANG_PICK.search(html), f'language picker not found ({lang}/{page})'
    return LANG_PICK.sub(lambda m: lang_pick(lang, page), html, count=1)


def localize_links(html, lang):
    def fix(m):
        href = m.group(1)
        p, _, frag = href.partition('#')
        frag = '#' + frag if frag else ''
        if p in ('/', ''):
            if href.startswith('#'):
                return m.group(0)
            return f'href="/{lang}{frag}"'
        if p.lstrip('/') in PAGES:
            return f'href="/{lang}{p}{frag}"'
        return m.group(0)
    return re.sub(r'href="(/[^"]*|/)"', fix, html)


def esc_attr(s):
    return s.replace('"', '&quot;')


def plain(s):
    return re.sub(r'<[^>]+>', '', s).replace('&amp;', '&')


def build(lang, table, trans, by_en):
    T = lambda en: trans[by_en[en]] if en in by_en else en  # noqa: E731
    js = {it['en']: trans[it['id']] for it in table if it['kind'] == 'js'}
    for page in PAGES:
        src = open(os.path.join(ROOT, page + '.html')).read()
        b0 = src.index('<body')
        head, body = src[:b0], src[b0:]

        # ---- body: replace units back to front (offsets are relative to the full source)
        units = extract(src)
        out = src
        for s, e, text, kind in reversed(units):
            if text in by_en:
                out = out[:s] + trans[by_en[text]] + out[e:]
        head, body = out[:out.index('<body')], out[out.index('<body'):]
        head = src[:b0]  # head is rebuilt from the English source below
        body = localize_links(body, lang)
        body = set_lang_pick(body, lang, page)
        js_tag = '<script src="/assets/v3/v3.js'
        body = body.replace(js_tag, '<script>window.SVK_I18N = ' + json.dumps(js, ensure_ascii=False) + ';</script>\n' + js_tag, 1)

        # ---- head
        head = head.replace('<html lang="en">', f'<html lang="{lang}">', 1)
        title_en = re.search(r'<title>(.*?)</title>', head, re.S).group(1)
        title = T(title_en)
        head = head.replace(f'<title>{title_en}</title>', f'<title>{title}</title>', 1)
        for prop in ['name="description"', 'property="og:title"', 'property="og:description"',
                     'name="twitter:title"', 'name="twitter:description"']:
            m = re.search(r'<meta %s content="([^"]*)">' % re.escape(prop), head)
            if m:
                en = m.group(1)
                val = T(en) if en in by_en else (T(title_en) if 'title' in prop else T(re.search(r'<meta name="description" content="([^"]*)">', src).group(1)))
                head = head[:m.start(1)] + esc_attr(val) + head[m.end(1):]
        head = re.sub(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url(lang, page)}">', head)
        head = re.sub(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{url(lang, page)}">', head)
        head = re.sub(r'    <meta property="og:locale" content="[^"]*">\n', '', head)
        head = head.replace('    <meta property="og:title"', f'    <meta property="og:locale" content="{OG_LOCALE[lang]}">\n    <meta property="og:title"', 1)
        head = set_hreflang(head, page)
        # JSON-LD: a small localized graph built from this page's own translated text
        head = re.sub(r'    <script type="application/ld\+json">.*?</script>\n', '', head, flags=re.S)
        desc = plain(T(re.search(r'<meta name="description" content="([^"]*)">', src).group(1)))
        graph = [{
            '@type': 'WebPage', '@id': url(lang, page) + '#webpage', 'url': url(lang, page),
            'name': plain(title), 'description': desc, 'inLanguage': lang,
            'isPartOf': {'@id': BASE + '/#website'}, 'about': {'@id': BASE + '/#organization'},
        }]
        if page != 'index':
            graph.append({'@type': 'BreadcrumbList', 'itemListElement': [
                {'@type': 'ListItem', 'position': 1, 'name': 'Sverkaus', 'item': url(lang, 'index')},
                {'@type': 'ListItem', 'position': 2, 'name': plain(title).split(' — ')[0].split(' | ')[0], 'item': url(lang, page)}]})
        qa = re.findall(r'<details class="geo-faq-item">\s*<summary>(.*?)</summary>\s*<div class="geo-faq-answer">(.*?)</div>', body, re.S)
        if qa:
            graph.append({'@type': 'FAQPage', '@id': url(lang, page) + '#faq', 'inLanguage': lang, 'mainEntity': [
                {'@type': 'Question', 'name': plain(q).strip(), 'acceptedAnswer': {'@type': 'Answer', 'text': re.sub(r'\s+', ' ', plain(a)).strip()}}
                for q, a in qa]})
        blocks = [{'@context': 'https://schema.org', '@graph': graph}]
        ld = ''.join('    <script type="application/ld+json">\n' + json.dumps(b, ensure_ascii=False, indent=2) + '\n    </script>\n' for b in blocks)
        head = head.replace('    <link rel="icon"', ld + '    <link rel="icon"', 1)
        if lang in FONTS:
            head = head.replace('    <script>', f'    <link href="{FONTS[lang]}" rel="stylesheet">\n    <script>', 1)

        os.makedirs(os.path.join(ROOT, lang), exist_ok=True)
        open(os.path.join(ROOT, lang, page + '.html'), 'w').write(head + body)
        left = [t for s, e, t, k in units if t not in by_en]
        print(f'{lang}/{page}.html  units={len(units)} untranslated={len(left)}')


def refresh_english():
    for page in PAGES:
        f = os.path.join(ROOT, page + '.html')
        s = open(f).read()
        b0 = s.index('<body')
        open(f, 'w').write(set_hreflang(s[:b0], page) + set_lang_pick(s[b0:], 'en', page))


if __name__ == '__main__':
    table = json.load(open(os.path.join(D, 'strings.en.json')))
    by_en = {it['en']: it['id'] for it in table}
    langs = sys.argv[1:] or [l for l in LANGS if os.path.exists(os.path.join(D, l + '.json'))]
    refresh_english()
    for lang in langs:
        trans = json.load(open(os.path.join(D, lang + '.json')))
        build(lang, table, trans, by_en)
