#!/usr/bin/env python3
"""Tell IndexNow search engines (Bing, Yandex, Seznam, Naver and others)
that sverkaus.com pages are new or changed.

Run after a deploy, once the live site serves the key file:
    python3 tools/indexnow.py            # every URL in sitemap.xml
    python3 tools/indexnow.py /methodology /ru/methodology
    python3 tools/indexnow.py --files ru/index.html careers.html
        # changed files from the repo; only pages in sitemap.xml are sent
    python3 tools/indexnow.py --files --old-sitemap old.xml sitemap.xml
        # also sends pages that are new in sitemap.xml or got a new lastmod

The GitHub workflow .github/workflows/indexnow.yml runs this after each
push to main.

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


def sitemap_entries(text):
    """{url: lastmod} for each <url> block in a sitemap."""
    entries = {}
    for block in re.findall(r"<url>(.*?)</url>", text, re.S):
        loc = re.search(r"<loc>([^<]+)</loc>", block)
        mod = re.search(r"<lastmod>([^<]+)</lastmod>", block)
        if loc:
            entries[loc.group(1)] = mod.group(1) if mod else ""
    return entries


def sitemap_changes(old_path):
    """Pages that are new in sitemap.xml or have a new lastmod."""
    new = sitemap_entries((ROOT / "sitemap.xml").read_text(encoding="utf-8"))
    old_file = Path(old_path)
    old = sitemap_entries(old_file.read_text(encoding="utf-8")) if old_file.exists() else {}
    return {u for u, mod in new.items() if old.get(u) != mod}


def file_to_url(path):
    path = path.strip().lstrip("./")
    if not path.endswith(".html"):
        return None
    path = path[: -len(".html")]
    if path == "index":
        return f"https://{HOST}/"
    if path.endswith("/index"):
        path = path[: -len("/index")]
    return f"https://{HOST}/{path}"


def main(args):
    if args and args[0] == "--files":
        # --files [--old-sitemap PATH] FILE...
        rest = args[1:]
        extra = set()
        if rest[:1] == ["--old-sitemap"]:
            extra = sitemap_changes(rest[1])
            rest = rest[2:]
        listed = set(sitemap_urls())
        urls = sorted({u for u in map(file_to_url, rest) if u in listed} | extra)
        if not urls:
            print("No sitemap pages changed, nothing to send")
            return
    elif args:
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
