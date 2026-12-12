#!/usr/bin/env python3
"""Tell IndexNow search engines (Bing, Yandex, Seznam, Naver and others)
that sverkaus.com pages are new or changed.

Run after a deploy, once the live site serves the key file:
    python3 tools/indexnow.py            # every URL in sitemap.xml
    python3 tools/indexnow.py /methodology /ru/methodology

The key below must match the file <key>.txt in the site root.
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

HOST = "www.sverkaus.com"
KEY = "d4bd7085365f983c5303a3d699828104"
ROOT = Path(__file__).resolve().parent.parent


def sitemap_urls():
    text = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    return re.findall(r"<loc>([^<]+)</loc>", text)


def main(args):
    if args:
        urls = [f"https://{HOST}{a if a.startswith('/') else '/' + a}" for a in args]
    else:
        urls = sitemap_urls()
    body = json.dumps({
        "host": HOST,
        "key": KEY,
        "keyLocation": f"https://{HOST}/{KEY}.txt",
        "urlList": urls,
    }).encode()
    req = urllib.request.Request(
        "https://api.indexnow.org/indexnow",
        data=body,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        # 200 = accepted, 202 = accepted, key check pending
        print(resp.status, f"{len(urls)} URLs sent")


if __name__ == "__main__":
    main(sys.argv[1:])
