#!/usr/bin/env python3
"""Search and download free music and sound effects for edits.

Sources (no API key needed):
  openverse  Openverse audio API (api.openverse.org). --kind sfx searches its
             Freesound index, --kind music searches Jamendo and ccMixter.
             (Openverse leaves Freesound's category field empty, so the provider
             filter is what actually separates SFX from music.)
  commons    Wikimedia Commons audio files (commons.wikimedia.org).

Every download is saved next to a .json with its licence and attribution, and a
line is appended to CREDITS.md in the output folder. By default only licences that
allow commercial use AND editing are returned (CC0, PDM, CC BY, CC BY-SA); ND tracks
can't legally be cut or remixed, so they are excluded. --any-license includes NC/ND.

Usage:
  sfx.py search "whoosh" [--source openverse|commons] [--kind sfx|music] [-n 10]
  sfx.py get <id> [--source openverse|commons] [-o assets/sfx] [--name whoosh-1]
  sfx.py fetch "keyboard typing" -o assets/sfx      # search + download the best hit

Standard library only.
"""
import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

# Wikimedia asks for a descriptive User-Agent: name/version (contact) library.
UA = "MonoSessionMediaTool/1.0 (local video editing; no-reply@example.invalid) python-urllib"
KIND_SOURCES = {"sfx": "freesound", "music": "jamendo,ccmixter"}
OPENVERSE = "https://api.openverse.org/v1/audio/"
COMMONS = "https://commons.wikimedia.org/w/api.php"
COMMERCIAL = {"cc0", "pdm", "by", "by-sa"}


def open_url(url, timeout, accept=None, tries=4):
    """GET with backoff on 429/5xx (both APIs rate-limit anonymous clients)."""
    headers = {"User-Agent": UA}
    if accept:
        headers["Accept"] = accept
    for attempt in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise
            wait = int(e.headers.get("Retry-After") or 0) or 2 ** (attempt + 1)
            print(f"  HTTP {e.code}, retrying in {wait}s", file=sys.stderr)
            time.sleep(wait)


def http_json(url, params=None):
    if params:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    with open_url(url, 30, "application/json") as r:
        return json.load(r)


def download(url, dest):
    url = re.sub(r"\?utm_[^#]*$", "", url)  # Commons appends tracking params
    with open_url(url, 120) as r, open(dest, "wb") as f:
        while chunk := r.read(1 << 16):
            f.write(chunk)


def strip_html(s):
    return re.sub(r"<[^>]+>", "", s or "").strip()


# ---------------------------------------------------------------- openverse

def openverse_norm(r):
    return {
        "source": "openverse",
        "provider": r.get("source"),
        "id": r["id"],
        "title": r.get("title") or "",
        "creator": r.get("creator") or "",
        "license": (r.get("license") or "").lower(),
        "license_version": r.get("license_version") or "",
        "license_url": r.get("license_url") or "",
        "duration_s": round((r.get("duration") or 0) / 1000, 2),
        "url": r.get("url"),
        # Jamendo reports "mp32" (MPEG layer 2/3); the files are plain MP3.
        "filetype": re.sub(r"^mp3\d$", "mp3", r.get("filetype") or Path(urllib.parse.urlparse(r.get("url") or "").path).suffix.lstrip(".")),
        "landing": r.get("foreign_landing_url"),
        "attribution": r.get("attribution") or "",
    }


def openverse_search(q, kind, n, any_license):
    params = {"q": q, "page_size": n if any_license else min(50, n * 3)}
    if kind:
        params["source"] = KIND_SOURCES[kind]
    if not any_license:
        params["license_type"] = "commercial"
    data = http_json(OPENVERSE, params)
    out = [openverse_norm(r) for r in data.get("results", [])]
    if not any_license:
        out = [r for r in out if r["license"] in COMMERCIAL]
    return out[:n]


def openverse_get(id_):
    return openverse_norm(http_json(f"{OPENVERSE}{urllib.parse.quote(id_)}/"))


# ---------------------------------------------------------------- commons

LICENSE_MAP = [
    (r"^cc0|public domain|^pd", "cc0"),
    (r"cc[- ]by[- ]sa", "by-sa"),
    (r"cc[- ]by[- ]nc", "by-nc"),
    (r"cc[- ]by", "by"),
]


def commons_license(short):
    s = (short or "").lower()
    for pat, lic in LICENSE_MAP:
        if re.search(pat, s):
            return lic
    return s or "unknown"


def commons_norm(page):
    ii = (page.get("imageinfo") or [{}])[0]
    meta = ii.get("extmetadata") or {}
    short = meta.get("LicenseShortName", {}).get("value", "")
    title = page["title"].removeprefix("File:")
    creator = strip_html(meta.get("Artist", {}).get("value", ""))
    lic_url = meta.get("LicenseUrl", {}).get("value", "")
    return {
        "source": "commons",
        "provider": "wikimedia commons",
        "id": page["title"],
        "title": title,
        "creator": creator,
        "license": commons_license(short),
        "license_version": short,
        "license_url": lic_url,
        "duration_s": round(float(ii.get("duration") or 0), 2),
        "url": ii.get("url"),
        "filetype": Path(title).suffix.lstrip(".").lower(),
        "landing": ii.get("descriptionurl"),
        "attribution": f'"{title}" by {creator or "unknown"}, {short} ({lic_url}), via Wikimedia Commons',
    }


def commons_query(params):
    base = {"action": "query", "format": "json", "prop": "imageinfo",
            "iiprop": "url|extmetadata|mime|size", "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist"}
    data = http_json(COMMONS, {**base, **params})
    pages = (data.get("query") or {}).get("pages") or {}
    return [p for p in pages.values() if p.get("imageinfo")]


def commons_search(q, n, any_license):
    pages = commons_query({"generator": "search", "gsrsearch": f"{q} filetype:audio",
                           "gsrnamespace": 6, "gsrlimit": max(n * 2, 10)})
    out = [commons_norm(p) for p in pages]
    if not any_license:
        out = [r for r in out if r["license"] in COMMERCIAL]
    return out[:n]


def commons_get(title):
    if not title.startswith("File:"):
        title = "File:" + title
    pages = commons_query({"titles": title})
    if not pages:
        raise SystemExit(f"not found on Commons: {title}")
    return commons_norm(pages[0])


# ---------------------------------------------------------------- commands

def search(args):
    if args.source == "commons":
        return commons_search(args.query, args.n, args.any_license)
    return openverse_search(args.query, args.kind, args.n, args.any_license)


def print_results(results):
    if not results:
        print("no results")
    for i, r in enumerate(results, 1):
        print(f"{i:>2}. [{r['license']}] {r['title'][:60]}  ({r['duration_s']}s, {r['filetype']}, {r['provider']})")
        print(f"    by {r['creator'][:50]}  id: {r['id']}")


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:50] or "sound"


def save(r, out_dir, name=None):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    ext = r["filetype"] or "mp3"
    dest = out / f"{name or slug(r['title'])}.{ext}"
    download(r["url"], dest)
    dest.with_suffix(".json").write_text(json.dumps(r, indent=2))
    with open(out / "CREDITS.md", "a") as f:
        f.write(f"- `{dest.name}`: {r['attribution']} ({r['landing']})\n")
    print(f"saved {dest}  [{r['license']}]")
    return dest


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    for name in ("search", "fetch"):
        s = sub.add_parser(name)
        s.add_argument("query")
        s.add_argument("--source", choices=["openverse", "commons"], default="openverse")
        s.add_argument("--kind", choices=["sfx", "music"], help="openverse only: sfx = Freesound, music = Jamendo/ccMixter")
        s.add_argument("-n", type=int, default=10)
        s.add_argument("--any-license", action="store_true", help="include NC and ND licences")
        if name == "fetch":
            s.add_argument("-o", "--out", default="assets/sfx")
            s.add_argument("--name")
            s.add_argument("--max-duration", type=float, default=0, help="skip results longer than this (s); default 20 for sfx")
    g = sub.add_parser("get")
    g.add_argument("id")
    g.add_argument("--source", choices=["openverse", "commons"], default="openverse")
    g.add_argument("-o", "--out", default="assets/sfx")
    g.add_argument("--name")
    args = p.parse_args()

    if args.cmd == "search":
        print_results(search(args))
    elif args.cmd == "get":
        r = commons_get(args.id) if args.source == "commons" else openverse_get(args.id)
        save(r, args.out, args.name)
    else:
        results = [r for r in search(args) if r["url"]]
        limit = args.max_duration or (20 if args.kind == "sfx" or args.source == "commons" else 0)
        if limit:
            results = [r for r in results if 0 < r["duration_s"] <= limit]
        if not results:
            raise SystemExit("no downloadable results")
        save(results[0], args.out, args.name)


if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as e:
        sys.exit(f"HTTP {e.code} from {e.url}")
