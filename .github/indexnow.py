#!/usr/bin/env python3
"""Tell IndexNow (Bing, Yandex, Seznam, Naver ...) which pages changed.

  indexnow.py site   URLs in this repo's sitemap.xml (the portfolio itself)
  indexnow.py all    URLs in every sitemap that robots.txt lists (project sites too)
  add --dry-run to print the URLs without sending them

The key is the one <32 hex>.txt file at the repo root; IndexNow fetches it from
https://www.shafayat.bd/<key>.txt to check that the submission is ours.
"""
import glob
import json
import os
import re
import sys
import urllib.request

HOST = "www.shafayat.bd"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def key():
    files = [f for f in glob.glob(os.path.join(ROOT, "*.txt")) if re.fullmatch(r"[0-9a-f]{32}\.txt", os.path.basename(f))]
    if len(files) != 1:
        sys.exit(f"want exactly one IndexNow key file at the repo root, found {len(files)}")
    return os.path.basename(files[0])[:-4]


def locs(xml):
    return re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml)


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "indexnow-submit (github.com/shafayat1004/shafayat1004.github.io)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def urls(scope):
    if scope == "site":
        with open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8") as f:
            return locs(f.read())
    with open(os.path.join(ROOT, "robots.txt"), encoding="utf-8") as f:
        maps = re.findall(r"^Sitemap:\s*(\S+)", f.read(), re.M)
    out = []
    for m in maps:
        try:
            out += locs(fetch(m))
        except Exception as e:  # a project site may not have its sitemap yet
            print(f"skip {m}: {e}")
    return out


def main():
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    scope = args[0] if args else "site"
    if scope not in ("site", "all"):
        sys.exit(__doc__)
    k = key()
    todo = sorted({u for u in urls(scope) if u.startswith(f"https://{HOST}/")})
    print(f"{len(todo)} URLs ({scope})")
    for u in todo:
        print(" ", u)
    if "--dry-run" in sys.argv or not todo:
        return
    if fetch(f"https://{HOST}/{k}.txt").strip() != k:
        sys.exit("key file is not live yet")
    body = json.dumps({"host": HOST, "key": k, "keyLocation": f"https://{HOST}/{k}.txt", "urlList": todo}).encode()
    req = urllib.request.Request("https://api.indexnow.org/IndexNow", data=body,
                                 headers={"Content-Type": "application/json; charset=utf-8"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            print("IndexNow:", r.status)
    except urllib.error.HTTPError as e:
        # 200/202 = accepted; 403 = key not valid; 422 = URLs not on the host; 429 = too often
        sys.exit(f"IndexNow: {e.code} {e.read().decode(errors='replace')[:300]}")


if __name__ == "__main__":
    main()
