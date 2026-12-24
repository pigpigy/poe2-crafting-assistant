#!/usr/bin/env python3
"""Build an offline, ad-free static mirror of poe2db.tw/cn (PoE2 only).

Only Python's standard library is required. The crawl is resumable: downloads are
content-addressed in --cache-dir and indexed by SQLite; rebuilding from cache is
possible with --build-only.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import html
import http.client
import json
import os
import posixpath
import re
import shutil
import socket
import sqlite3
import sys
import threading
import time
from collections import Counter, deque
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import datetime, timezone
from pathlib import Path
from urllib import error, parse, request

try:
    import requests
    from requests.adapters import HTTPAdapter
except Exception:  # pragma: no cover - fallback to urllib
    requests = None
    HTTPAdapter = None

ORIGIN = "https://poe2db.tw"
CDN = "https://cdn.poe2db.tw"
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
ALLOWED_HOSTS = {
    "poe2db.tw",
    "www.poe2db.tw",
    "cdn.poe2db.tw",
    "cdn.poedb.tw",
    "cdnjs.cloudflare.com",
    "cdn.jsdelivr.net",
    "web.poecdn.com",
    "i.imgur.com",
    "imgur.com",
    "www.imgur.com",
    "i.ytimg.com",
    "img.youtube.com",
    "game.gtimg.cn",
    "poecdn.game.qq.com",
}
ASSET_HOSTS = {
    "cdn.poe2db.tw",
    "cdn.poedb.tw",
    "cdnjs.cloudflare.com",
    "cdn.jsdelivr.net",
    "web.poecdn.com",
    "i.imgur.com",
    "imgur.com",
    "www.imgur.com",
    "i.ytimg.com",
    "img.youtube.com",
    "game.gtimg.cn",
    "poecdn.game.qq.com",
}
SKIP_PAGE_SLUGS = {
    "marked",
    "markdown_history",
    "search",
    "hover",
    "login",
    "logout",
    "register",
    "api",
    "patreon",
}
LOCALE_PREFIXES = ("us", "tw", "kr", "ru", "jp", "fr", "de", "th", "pt", "sp", "tr")
MAX_OBJECT_BYTES = 80 * 1024 * 1024
TRANSPARENT_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="

KNOWN_PAGE_LABELS = {
    "/cn/": "家园（首页）",
    "/cn/Items": "物品总览",
    "/cn/Unique_item": "传奇物品",
    "/cn/Reforging_Bench": "重塑台",
    "/cn/Gem": "宝石总览",
    "/cn/Skill_Gems": "技能宝石",
    "/cn/Support_Gems": "辅助宝石",
    "/cn/Spirit_Gems": "精神宝石",
    "/cn/Lineage_Supports": "血脉辅助",
    "/cn/Modifiers": "词缀",
    "/cn/Keywords": "关键字",
    "/cn/Desecrated_Modifiers": "渎灵词缀",
    "/cn/Crafting": "工艺",
    "/cn/Liquid_Emotions": "液化情感",
    "/cn/Quest": "任务",
    "/cn/Ascendancy_class": "升华职业",
    "/cn/passive-skill-tree/": "天赋树",
    "/cn/atlas-skill-tree/": "异界天赋树",
    "/cn/Act": "章节",
    "/cn/Waystones": "引路石",
    "/cn/EndGame": "终局内容",
    "/cn/Monster": "怪物",
    "/cn/news": "新闻",
    "/cn/League": "赛季",
}

SEEDS = [
    f"{ORIGIN}/cn/",
    f"{ORIGIN}/cn/Items",
    f"{ORIGIN}/cn/Unique_item",
    f"{ORIGIN}/cn/Reforging_Bench",
    f"{ORIGIN}/cn/Gem",
    f"{ORIGIN}/cn/Skill_Gems",
    f"{ORIGIN}/cn/Support_Gems",
    f"{ORIGIN}/cn/Spirit_Gems",
    f"{ORIGIN}/cn/Lineage_Supports",
    f"{ORIGIN}/cn/Modifiers",
    f"{ORIGIN}/cn/Keywords",
    f"{ORIGIN}/cn/Desecrated_Modifiers",
    f"{ORIGIN}/cn/Crafting",
    f"{ORIGIN}/cn/Liquid_Emotions",
    f"{ORIGIN}/cn/Quest",
    f"{ORIGIN}/cn/Ascendancy_class",
    f"{ORIGIN}/cn/passive-skill-tree/",
    f"{ORIGIN}/cn/atlas-skill-tree/",
    f"{ORIGIN}/cn/Act",
    f"{ORIGIN}/cn/Waystones",
    f"{ORIGIN}/cn/EndGame",
    f"{ORIGIN}/cn/Monster",
    f"{ORIGIN}/cn/news",
    f"{ORIGIN}/cn/League",
]

# Supported files: mirrored first, then referenced through local URLs.
EXTRA_ASSETS = [
    f"{CDN}/json/autocompletecb_cn.988207daeefba15b.json",
    f"{CDN}/json/i18ncb_cn.e0e36c3d9afa6c4e.json",
    f"{CDN}/json/autocomplete_cn.3d3a19c2e8ead263.json",
    f"{CDN}/json/i18n_cn.b055e95897413b54.json",
    f"{ORIGIN}/data/passive-skill-tree/1.0/data_cn.json?29",
    f"{ORIGIN}/data/atlas-skill-tree/1.0/data_cn.json?29",
    f"{ORIGIN}/js/ModsCurrency.js",
    f"{ORIGIN}/favicon2.png",
]

RE_HREF = re.compile(r'href=["\']([^"\']+)["\']', re.I)
RE_TITLE = re.compile(r'<title[^>]*>(.*?)</title>', re.I | re.S)
RE_DESC = re.compile(
    r'<meta\s+[^>]*name=["\']description["\'][^>]*content=["\']([^"\']*)["\']', re.I
)
RE_DESC_ALT = re.compile(
    r'<meta\s+[^>]*content=["\']([^"\']*)["\'][^>]*name=["\']description["\']', re.I
)
RE_OG_TITLE_A = re.compile(
    r'<meta\s+[^>]*property=["\']og:title["\'][^>]*content=["\']([^"\']+)["\']', re.I
)
RE_OG_TITLE_B = re.compile(
    r'<meta\s+[^>]*content=["\']([^"\']+)["\'][^>]*property=["\']og:title["\']', re.I
)
CJK_RE = re.compile(r"[\u3400-\u9fff]")
RE_HOVER_ATTR = re.compile(r'(\bdata-hover2?\s*=\s*)(["\'])(.*?)\2', re.I | re.S)
RE_ABS_ASSET = re.compile(
    r'(?:https?:)?//(?:cdn\.poe2db\.tw|cdn\.poedb\.tw|cdnjs\.cloudflare\.com|'
    r'cdn\.jsdelivr\.net|web\.poecdn\.com|i\.imgur\.com|(?:www\.)?imgur\.com|'
    r'i\.ytimg\.com|img\.youtube\.com|game\.gtimg\.cn|poecdn\.game\.qq\.com)/'
    r'[^\s"\'<>()\\]+',
    re.I,
)
RE_CSS_URL = re.compile(r'url\(\s*(?:"([^"]*)"|\'([^\']*)\'|([^)]*))\s*\)', re.I)
RE_CSS_IMPORT = re.compile(
    r'@import\s+(?:url\(\s*)?["\']?([^"\')\s;]+)["\']?\s*\)?', re.I
)
RE_VIDEO_ID = re.compile(r'data-video-id\s*=\s*["\']([A-Za-z0-9_-]+)["\']', re.I)
RE_SRCSET = re.compile(r'srcset\s*=\s*["\']([^"\']+)["\']', re.I)
RE_REL_IMAGE_ATTR = re.compile(
    r'(?:src|href|data-src|data-bg|poster)\s*=\s*["\'](/image/[^"\']+)["\']', re.I
)
RE_CSS_IN_HTML = re.compile(r'(?:style\s*=\s*["\'][^"\']*?url\([^)]*\)[^"\']*?["\']|<style[^>]*>.*?</style>)', re.I | re.S)
RE_REL_CSS_URL = re.compile(r'url\(\s*["\']?((?:/image/|/cache[12]/)[^)"\']+)', re.I)

AD_REMOVALS = [
    r'<script[^>]*>\s*window\.nitroAds\s*=\s*window\.nitroAds\s*\|\|[\s\S]*?</script>\s*',
    r'<script[^>]*src=["\'](?:https?:)?//s\.nitropay\.com/[^"\']*["\'][^>]*>\s*</script>\s*',
    r'<div id="consent-box"[^>]*>[\s\S]*?</div>\s*<script>[\s\S]*?</script>\s*',
    r'<!--\s*Global site tag \(gtag\.js\) - Google Analytics\s*-->\s*',
    r'<script[^>]*src=["\']https://www\.googletagmanager\.com/[^"\']*["\'][^>]*>\s*</script>\s*',
    r'<script[^>]*>\s*window\.dataLayer\s*=\s*window\.dataLayer[\s\S]*?</script>\s*',
    r'<script[^>]*src=["\'](?:https?:)?//static\.cloudflareinsights\.com/[^"\']*["\'][^>]*>\s*</script>\s*',
    r'<div[^>]*id=["\'](?:topbanner970|bottom_banner|leftside_banner|rightside_banner)["\'][^>]*>\s*</div>\s*',
    r'<script[^>]*>\s*(?:sidebar160|topbanner970)\([^<]*?\);\s*</script>\s*',
    r'<script[^>]*>[^<]*window\.location\.hostname[^<]*</script>\s*',
]
AD_REMOVALS_COMPILED = [re.compile(p, re.S | re.I) for p in AD_REMOVALS]
MARKED_ANCHOR_RE = re.compile(
    r'<a\b[^>]*href=["\']/cn/(?:marked|markdown_history)[^>]*>.*?</a>',
    re.I | re.S,
)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def canonical_path(path: str) -> str:
    """Normalize a URL path without decoding reserved characters.

    poe2db routes on raw percent-encoded names (e.g. %2C cannot be sent as a
    literal comma), so only unreserved percent escapes are decoded and all
    existing reserved escapes are preserved in uppercase.
    """
    path = path or "/"

    def pct(match: re.Match) -> str:
        hx = match.group(1).upper()
        b = int(hx, 16)
        ch = chr(b) if b < 128 else ""
        if ch and (ch.isalnum() or ch in "-._~"):
            return ch
        return "%" + hx

    path = re.sub(r"%([0-9A-Fa-f]{2})", pct, path)
    parts = re.split(r"(%[0-9A-F]{2})", path)
    path = "".join(
        part if re.fullmatch(r"%[0-9A-F]{2}", part) else parse.quote(part, safe="/")
        for part in parts
    )
    path = re.sub(r"/{2,}", "/", path)
    if not path.startswith("/"):
        path = "/" + path
    return path


def normalize_asset_path(path: str) -> str:
    """Normalize CDN paths while preserving characters such as '@' literally."""
    path = path or "/"

    def pct(match: re.Match) -> str:
        hx = match.group(1).upper()
        b = int(hx, 16)
        ch = chr(b) if b < 128 else ""
        if ch and (ch.isalnum() or ch in "-._~"):
            return ch
        return "%" + hx

    path = re.sub(r"%([0-9A-Fa-f]{2})", pct, path)
    return parse.quote(path, safe="/@!$&'()*+,;=:%-._~")


def safe_segments(path: str) -> list[str]:
    segs: list[str] = []
    for raw in canonical_path(path).split("/"):
        if not raw:
            continue
        seg = parse.unquote(raw)
        if seg in (".", ".."):
            seg = seg.replace(".", "%2E")
        seg = seg.replace("/", "%2F").replace("\x00", "")
        segs.append(seg)
    return segs


def hover_local_url(token: str) -> str:
    digest = hashlib.sha1(token.encode("utf-8")).hexdigest()[:24]
    return f"/hover/{digest}.html"


def hover_local_rel(token: str) -> str:
    return hover_local_url(token).lstrip("/")


def local_page_rel(url: str) -> str | None:
    u = parse.urlsplit(url)
    host = (u.hostname or "").lower()
    if host not in ("poe2db.tw", "www.poe2db.tw"):
        return None
    path = canonical_path(u.path or "/")
    if not path.startswith("/cn/"):
        return None
    segs = safe_segments(path)
    if not segs or segs[0] != "cn":
        return None
    if path.endswith("/"):
        return "/".join(segs + ["index.html"])
    return "/".join(segs) + ".html"


def asset_local_rel(url: str) -> str | None:
    u = parse.urlsplit(url)
    host = (u.hostname or "").lower()
    if host in ("www.poe2db.tw", "www.imgur.com"):
        host = host[4:] if host == "www.imgur.com" else "poe2db.tw"
    segs = safe_segments(u.path or "/")
    if not segs:
        return None
    base = {
        "cdn.poe2db.tw": "cdn",
        "cdn.poedb.tw": "cdn-poedb",
        "cdnjs.cloudflare.com": "vendor/cdnjs",
        "cdn.jsdelivr.net": "vendor/jsdelivr",
        "web.poecdn.com": "vendor/poecdn",
        "i.imgur.com": "vendor/imgur",
        "imgur.com": "vendor/imgur-web",
        "i.ytimg.com": "vendor/ytimg",
        "img.youtube.com": "vendor/ytimg",
        "game.gtimg.cn": "vendor/gtimg",
        "poecdn.game.qq.com": "vendor/qqcdn",
    }.get(host)
    if base:
        return base + "/" + "/".join(segs)
    if host == "poe2db.tw":
        if segs[0] in ("data", "js"):
            return "/".join(segs)
        if len(segs) == 1 and segs[0].startswith("favicon"):
            return segs[0]
    return None


def asset_local_url(url: str) -> str | None:
    rel = asset_local_rel(url)
    return "/" + rel if rel else None


def normalize_page_url(full_url: str) -> str | None:
    try:
        u = parse.urlsplit(full_url)
    except ValueError:
        return None
    if u.scheme not in ("http", "https"):
        return None
    host = (u.hostname or "").lower()
    if host not in ("poe2db.tw", "www.poe2db.tw"):
        return None
    path = canonical_path(u.path or "/")
    if path == "/cn":
        path = "/cn/"
    if not path.startswith("/cn/"):
        return None
    decoded = parse.unquote(path)
    if any(
        bad in decoded
        for bad in ("${", "{{", "}}", "://", "](http", "cdn.poe2db.tw", "cdn.poedb.tw", "<", ">", "\n", "\r")
    ):
        return None
    if decoded.startswith("[](") or decoded.startswith("$"):
        return None
    sub = path[len("/cn/") :]
    parts = [p.lower() for p in sub.split("/") if p]
    if any(p in SKIP_PAGE_SLUGS for p in parts):
        return None
    if re.search(r"\.(?:png|jpe?g|gif|webp|svg|ico|css|js|json|zip|mp4|webm|woff2?|ttf)$", path, re.I):
        return None
    return parse.urlunsplit(("https", "poe2db.tw", path, "", ""))


def normalize_asset_url(ref: str, base_url: str) -> str | None:
    if not ref:
        return None
    ref = html.unescape(ref).strip().strip("\"'")
    if not ref or ref.startswith(("data:", "#", "javascript:", "mailto:", "tel:")):
        return None
    try:
        full = parse.urljoin(base_url, ref)
        u = parse.urlsplit(full)
    except ValueError:
        return None
    if u.scheme not in ("http", "https"):
        return None
    host = (u.hostname or "").lower()
    if host == "www.poe2db.tw":
        host = "poe2db.tw"
    elif host == "www.imgur.com":
        host = "imgur.com"
    if host not in ASSET_HOSTS and host != "poe2db.tw":
        return None
    path = normalize_asset_path(u.path or "/")
    scheme = "https"
    cand = parse.urlunsplit((scheme, host, path, u.query, ""))
    if asset_local_rel(cand) is None:
        return None
    return cand


def extract_page_links(text: str, base_url: str) -> set[str]:
    out: set[str] = set()
    # Links inside inline JS templates / CSS are not navigable pages.
    html_only = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", "", text, flags=re.I | re.S)
    for href in RE_HREF.findall(html_only):
        href = html.unescape(href).strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:", "data:")):
            continue
        try:
            full = parse.urljoin(base_url, href)
        except ValueError:
            continue
        norm = normalize_page_url(full)
        if norm:
            out.add(norm)
    return out


def extract_hover_tokens(text: str) -> set[str]:
    out: set[str] = set()
    for m in RE_HOVER_ATTR.finditer(text):
        val = html.unescape(m.group(3)).strip()
        if val.startswith("?s="):
            token = val[3:]
            if token:
                out.add(token)
    return out


def extract_asset_urls(text: str, base_url: str) -> set[str]:
    out: set[str] = set()
    scan = text.replace("\\/", "/") if "\\/" in text else text
    for m in RE_ABS_ASSET.finditer(scan):
        raw = m.group(0).rstrip(".,;:")
        norm = normalize_asset_url(raw, base_url)
        if norm:
            out.add(norm)
    # Relative image attributes (rare; avoid a full regex scan when absent).
    if '"/image/' in text or "'/image/" in text:
        for m in RE_REL_IMAGE_ATTR.finditer(text):
            norm = normalize_asset_url(m.group(1), CDN + "/")
            if norm:
                out.add(norm)
    # srcset entries (rare).
    if "srcset" in text:
        for m in RE_SRCSET.finditer(text):
            for part in m.group(1).split(","):
                ref = part.strip().split(" ")[0]
                if ref:
                    norm = normalize_asset_url(ref, base_url)
                    if norm:
                        out.add(norm)
    # Relative CDN paths inside inline CSS (e.g. url(/image/...)).
    if "url(/" in text or "url('/" in text or 'url("/' in text:
        for m in RE_REL_CSS_URL.finditer(text):
            norm = normalize_asset_url(m.group(1), CDN + "/")
            if norm:
                out.add(norm)
    # data-hover values pointing at cached hover files relative to the CDN.
    if "/cache1/" in text or "/cache2/" in text:
        for m in re.finditer(
            r'data-hover2?\s*=\s*["\'](/cache[12]/[^"\']+)["\']', text, re.I
        ):
            norm = normalize_asset_url(CDN + m.group(1), CDN + "/")
            if norm:
                out.add(norm)
    # YouTube thumbnails generated by the site's JS.
    if "data-video-id" in text:
        for vid in RE_VIDEO_ID.findall(text):
            norm = normalize_asset_url(
                f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg", CDN + "/"
            )
            if norm:
                out.add(norm)
    return out


def extract_css_assets(text: str, css_url: str) -> set[str]:
    out: set[str] = set()
    for groups in RE_CSS_URL.findall(text):
        ref = next((g for g in groups if g), "").strip()
        if not ref or ref.startswith("data:"):
            continue
        norm = normalize_asset_url(ref, css_url)
        if norm:
            out.add(norm)
    for ref in RE_CSS_IMPORT.findall(text):
        norm = normalize_asset_url(ref, css_url)
        if norm:
            out.add(norm)
    return out


def extract_json_refs(text: str, json_url: str) -> tuple[set[str], set[str]]:
    """Return (asset_urls, hover_tokens) found in JSON data such as skill-tree data."""
    unescaped = text.replace('\\"', '"').replace("\\/", "/")
    assets = extract_asset_urls(unescaped, json_url)
    hovers = extract_hover_tokens(unescaped)
    # Also catch raw absolute URLs in JSON text directly.
    for m in RE_ABS_ASSET.finditer(unescaped):
        norm = normalize_asset_url(m.group(0).rstrip(".,;:"), json_url)
        if norm:
            assets.add(norm)
    # Relative /data or /js files named in JSON strings.
    for m in re.finditer(r'"(/data/[^"]+|/js/[^"]+|/favicon[^"]*)"', unescaped):
        norm = normalize_asset_url(m.group(1), ORIGIN + "/")
        if norm:
            assets.add(norm)
    return assets, hovers


def rewrite_urls(text: str) -> str:
    replacements = [
        (r"(?:https?:)?//cdn\.poe2db\.tw/", "/cdn/"),
        (r"(?:https?:)?//cdn\.poedb\.tw/", "/cdn-poedb/"),
        (r"(?:https?:)?//cdnjs\.cloudflare\.com/ajax/libs/", "/vendor/cdnjs/ajax/libs/"),
        (r"(?:https?:)?//cdn\.jsdelivr\.net/npm/", "/vendor/jsdelivr/npm/"),
        (r"(?:https?:)?//web\.poecdn\.com/", "/vendor/poecdn/"),
        (r"(?:https?:)?//i\.imgur\.com/", "/vendor/imgur/"),
        (r"(?:https?:)?//(?:www\.)?imgur\.com/", "/vendor/imgur-web/"),
        (r"(?:https?:)?//i\.ytimg\.com/", "/vendor/ytimg/"),
        (r"(?:https?:)?//img\.youtube\.com/", "/vendor/ytimg/"),
        (r"(?:https?:)?//game\.gtimg\.cn/", "/vendor/gtimg/"),
        (r"(?:https?:)?//poecdn\.game\.qq\.com/", "/vendor/qqcdn/"),
        (r"(?:https?:)?//poe2db\.tw/cn/", "/cn/"),
        (r"(?:https?:)?//poe2db\.tw/data/", "/data/"),
        (r"(?:https?:)?//poe2db\.tw/js/", "/js/"),
        (r"(?:https?:)?//poe2db\.tw/favicon2\.png", "/favicon2.png"),
    ]
    for pattern, repl in replacements:
        text = re.sub(pattern, repl, text, flags=re.I)
    return text


def rewrite_urls_json(text: str) -> str:
    """Rewrite URLs inside JSON while also handling escaped-slash strings."""
    text = rewrite_urls(text)
    esc = [
        (r"https:\\/\\/cdn\.poe2db\.tw\\/", "/cdn/"),
        (r"https:\\/\\/cdn\.poedb\.tw\\/", "/cdn-poedb/"),
        (r"https:\\/\\/cdnjs\.cloudflare\.com\\/ajax\\/libs\\/", "/vendor/cdnjs/ajax/libs/"),
        (r"https:\\/\\/cdn\.jsdelivr\.net\\/npm\\/", "/vendor/jsdelivr/npm/"),
        (r"https:\\/\\/web\.poecdn\.com\\/", "/vendor/poecdn/"),
        (r"https:\\/\\/i\.imgur\.com\\/", "/vendor/imgur/"),
        (r"https:\\/\\/(?:www\.)?imgur\.com\\/", "/vendor/imgur-web/"),
        (r"https:\\/\\/i\.ytimg\.com\\/", "/vendor/ytimg/"),
        (r"https:\\/\\/img\.youtube\.com\\/", "/vendor/ytimg/"),
        (r"https:\\/\\/game\.gtimg\.cn\\/", "/vendor/gtimg/"),
        (r"https:\\/\\/poecdn\.game\.qq\.com\\/", "/vendor/qqcdn/"),
        (r"https:\\/\\/poe2db\.tw\\/cn\\/", "/cn/"),
        (r"https:\\/\\/poe2db\.tw\\/data\\/", "/data/"),
        (r"https:\\/\\/poe2db\.tw\\/js\\/", "/js/"),
    ]
    for pattern, repl in esc:
        text = re.sub(pattern, repl, text, flags=re.I)
    return text


def rewrite_hover_attrs(text: str) -> str:
    def repl(m: re.Match) -> str:
        attr, quote, raw = m.group(1), m.group(2), m.group(3)
        val = html.unescape(raw).strip()
        if val.startswith("?s="):
            token = val[3:]
            return f"{attr}{quote}{hover_local_url(token)}{quote}"
        if val.startswith(("/cache1/", "/cache2/")):
            return f"{attr}{quote}/cdn{val}{quote}"
        return m.group(0)

    return RE_HOVER_ATTR.sub(repl, text)


def rewrite_hover_attrs_json(text: str) -> str:
    """Rewrite escaped data-hover="?s=..." attributes inside JSON HTML strings."""
    def repl(m: re.Match) -> str:
        attr, esc_quote, token = m.group(1), m.group(2), m.group(3)
        return f"{attr}{esc_quote}{hover_local_url(token)}{esc_quote}"

    # JSON strings escape double quotes as \". The token itself is URL-encoded.
    return re.sub(
        r'(data-hover2?=)(\\?")\?s=([A-Za-z0-9_%.\-+/=]+)\2',
        repl,
        text,
    )


def rewrite_css(text: str, css_url: str) -> str:
    def repl(m: re.Match) -> str:
        raw = next((g for g in m.groups() if g is not None), "")
        ref = raw.strip()
        if not ref:
            return m.group(0)
        if ref.startswith("data:"):
            return m.group(0)
        # Known dead/hotlink backgrounds in the theme: do not request externally.
        if re.match(r"https?://(?:www\.)?imgur\.com/", ref, re.I):
            return f'url("{TRANSPARENT_GIF}")'
        norm = normalize_asset_url(ref, css_url)
        if norm:
            local = asset_local_url(norm)
            if local:
                return f'url("{local}")'
        return m.group(0)

    text = RE_CSS_URL.sub(repl, text)

    def import_repl(m: re.Match) -> str:
        ref = m.group(1).strip()
        norm = normalize_asset_url(ref, css_url)
        if norm:
            local = asset_local_url(norm)
            if local:
                return f'@import url("{local}");'
        return m.group(0)

    return RE_CSS_IMPORT.sub(import_repl, text)


def strip_ads(text: str) -> str:
    for pat in AD_REMOVALS_COMPILED:
        text = pat.sub("", text)
    return text


def rewrite_html_fragment(text: str, base_url: str, strip_marked: bool = False) -> str:
    text = strip_ads(text)
    text = rewrite_urls(text)
    if strip_marked:
        text = MARKED_ANCHOR_RE.sub("", text)
    text = re.sub(r'(["\'(=])/image/', r'\1/cdn/image/', text, flags=re.I)
    text = re.sub(r'(["\'(=])/cache([12])/', r'\1/cdn/cache\2/', text, flags=re.I)
    text = rewrite_hover_attrs(text)
    return text


def rewrite_html_page(text: str, url: str) -> str:
    text = rewrite_html_fragment(text, url, strip_marked=True)
    # Only CN is mirrored; send the other languages to the upstream site.
    locales = "|".join(LOCALE_PREFIXES)
    text = re.sub(
        rf'(href\s*=\s*["\'])/((?:{locales})/)',
        r'\1https://poe2db.tw/\2',
        text,
        flags=re.I,
    )
    # Patreon is not part of the mirror; keep the nav link useful online.
    text = text.replace('href="/cn/patreon"', 'href="https://poe2db.tw/cn/patreon"')
    text = text.replace("href='/cn/patreon'", "href='https://poe2db.tw/cn/patreon'")
    return text


def rewrite_js_file(rel: str, text: str) -> str:
    name = rel.rsplit("/", 1)[-1]
    if name.startswith("poedb_header."):
        # Remove the whole blocked ad-stack + anti-adblock + ad placement block.
        start = text.find("function sidebar160")
        end = text.find("function arrayIndexOf")
        if start != -1 and end > start:
            text = text[:start] + text[end:]
        text = text.replace(
            'function detectHostValid() {\n'
            '  if (window.location.hostname != "poedb.tw" && window.location.hostname != "poe2db.tw") {\n'
            '    window.location.href = "https://poedb.tw/";\n'
            '  }\n'
            '}',
            "function detectHostValid() {}",
        )
        text = text.replace(
            "function getCdnDir() {\n"
            "  return isBeta() ? 'https://cdn.poe2db.tw/' : 'https://cdn.poedb.tw/';\n"
            "}",
            "function getCdnDir() {\n  return '/cdn/';\n}",
        )
        text = text.replace(
            "function isBeta() {\n"
            "  if (document.location.host == 'ptr.poedb.tw' || document.location.host == 'poe2db.tw') {\n"
            "    return true;\n"
            "  }\n"
            "  return false;\n"
            "}",
            "function isBeta() {\n  return true;\n}",
        )
        text = text.replace("'https://i.ytimg.com/vi/'", "'/vendor/ytimg/vi/'")
    elif name.startswith("poedb_footer."):
        for call in ("  fixAdPlacement();\n", "  fixAdLeftPlacement();\n", "  detectHostValid();\n"):
            text = text.replace(call, "")
        text = text.replace("fixAdPlacement();", "").replace("fixAdLeftPlacement();", "")
        text = text.replace("detectHostValid();", "")
    elif "passive-skill-tree-canvas" in name:
        text = text.replace(
            'isBeta(){return"poe2db.tw"===document.location.host}',
            "isBeta(){return!0}",
        )
        text = text.replace(
            'poe2prevPassive:{url:"https://poe2db.tw/data/passive-skill-tree/0.5/data_us.json",ver:"0.5"},',
            "",
        )
    return rewrite_urls(text)


def rewrite_json_file(rel: str, text: str) -> str:
    text = rewrite_urls_json(text)
    return rewrite_hover_attrs_json(text)


def rewrite_cached_hover_file(text: str) -> str:
    # Cached CDN hover fragments are HTML fragments too.
    return rewrite_html_fragment(text, ORIGIN + "/cn/")


def clean_search_text(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(value or "")).strip()


def add_search_terms(entry: dict, *terms: str) -> None:
    current = entry.get("s", "")
    low = current.lower()
    parts = [current] if current else []
    for term in terms:
        term = clean_search_text(term)
        if not term or term.lower() in low:
            continue
        parts.append(term)
        low += " " + term.lower()
    entry["s"] = " ".join(parts)[:500]


def page_search_entry(url: str, raw_html: str) -> dict:
    path = parse.urlsplit(url).path or "/cn/"
    slug = parse.unquote(path[len("/cn/") :]).replace("_", " ").strip("/")
    title_label = ""
    m = RE_TITLE.search(raw_html)
    if m:
        title_label = clean_search_text(m.group(1))
        for suffix in (
            " - 流亡2编年史, Path of Exile Wiki cn",
            " - 流亡2编年史",
            " - PoE2DB",
        ):
            if title_label.endswith(suffix):
                title_label = title_label[: -len(suffix)].strip()
    label = title_label or slug or "家园"
    if path in KNOWN_PAGE_LABELS:
        label = KNOWN_PAGE_LABELS[path]
    og_label = ""
    om = RE_OG_TITLE_A.search(raw_html) or RE_OG_TITLE_B.search(raw_html)
    if om:
        og_label = clean_search_text(om.group(1))
    terms: list[str] = [slug] if slug else []
    if title_label and title_label != label:
        terms.append(title_label)
    if og_label and og_label != label:
        if not CJK_RE.search(label) and CJK_RE.search(og_label):
            terms.append(label)
            label = og_label
        else:
            terms.append(og_label)
    desc = ""
    dm = RE_DESC.search(raw_html) or RE_DESC_ALT.search(raw_html)
    if dm:
        desc = clean_search_text(dm.group(1))
        if desc.startswith("流亡编年史提供全面的物品"):
            desc = ""
    return {"l": label, "u": path, "d": desc[:120], "s": " ".join(dict.fromkeys(t for t in terms if t))}


class SafeRedirectHandler(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        host = (parse.urlsplit(newurl).hostname or "").lower()
        if host not in ALLOWED_HOSTS:
            raise error.HTTPError(newurl, code, f"blocked offsite redirect to {host}", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class RateGate:
    def __init__(self, delay: float):
        self.delay = delay
        self.lock = threading.Lock()
        self.pause_until = 0.0

    def wait(self) -> None:
        while True:
            with self.lock:
                now = time.monotonic()
                until = self.pause_until
            if until > now:
                time.sleep(min(until - now, 5.0))
            else:
                break
        if self.delay > 0:
            time.sleep(self.delay)

    def pause(self, seconds: float) -> None:
        with self.lock:
            self.pause_until = max(self.pause_until, time.monotonic() + seconds)


_thread_local = threading.local()


def get_opener() -> request.OpenerDirector:
    opener = getattr(_thread_local, "opener", None)
    if opener is None:
        opener = request.build_opener(SafeRedirectHandler())
        _thread_local.opener = opener
    return opener


def get_session():
    if requests is None:
        return None
    session = getattr(_thread_local, "session", None)
    if session is None:
        session = requests.Session()
        adapter = HTTPAdapter(pool_connections=8, pool_maxsize=8, max_retries=0)
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        session.headers.update(
            {
                "User-Agent": UA,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
            }
        )
        _thread_local.session = session
    return session


class Fetcher:
    RETRY_CODES = {408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 525}

    def __init__(self, gate: RateGate, retries: int = 4, timeout: float = 35.0):
        self.gate = gate
        self.retries = retries
        self.timeout = timeout
        self.lock = threading.Lock()
        self.retry_counts: Counter = Counter()

    def fetch(self, url: str) -> tuple[int, dict, str, bytes, str]:
        if requests is not None:
            return self._fetch_requests(url)
        return self._fetch_urllib(url)

    def _fetch_requests(self, url: str) -> tuple[int, dict, str, bytes, str]:
        session = get_session()
        last_err = ""
        for attempt in range(self.retries):
            self.gate.wait()
            try:
                resp = session.get(url, timeout=(10, self.timeout), allow_redirects=True)
            except requests.RequestException as e:
                last_err = f"{type(e).__name__}: {e}"
                with self.lock:
                    self.retry_counts[type(e).__name__] += 1
                time.sleep(min(4.0, 0.5 * (2 ** attempt)))
                continue
            code = int(resp.status_code)
            headers = {k.lower(): v for k, v in resp.headers.items()}
            if code == 200:
                host = (parse.urlsplit(resp.url).hostname or "").lower()
                if host not in ALLOWED_HOSTS:
                    return 0, {}, url, b"", f"blocked offsite redirect ({host})"
                body = resp.content
                if len(body) > MAX_OBJECT_BYTES:
                    return 0, {}, url, b"", "object too large"
                return code, headers, resp.url, body, ""
            if code in self.RETRY_CODES:
                with self.lock:
                    self.retry_counts[f"http{code}"] += 1
                self.gate.pause(min(30.0, 3.0 * (2 ** attempt)))
                time.sleep(min(8.0, 1.0 * (2 ** attempt)))
                continue
            return code, headers, url, b"", f"HTTP {code}"
        return 0, {}, url, b"", last_err or "fetch failed"

    def _fetch_urllib(self, url: str) -> tuple[int, dict, str, bytes, str]:
        last_err = ""
        for attempt in range(self.retries):
            self.gate.wait()
            req = request.Request(
                url,
                headers={
                    "User-Agent": UA,
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
                    "Accept-Encoding": "gzip",
                },
            )
            try:
                with get_opener().open(req, timeout=self.timeout) as resp:
                    data = resp.read(MAX_OBJECT_BYTES + 1)
                    if len(data) > MAX_OBJECT_BYTES:
                        return 0, {}, url, b"", "object too large"
                    enc = (resp.headers.get("Content-Encoding") or "").lower()
                    if "gzip" in enc:
                        try:
                            data = gzip.decompress(data)
                        except OSError:
                            pass
                    return (
                        int(getattr(resp, "status", resp.getcode())),
                        {k.lower(): v for k, v in resp.headers.items()},
                        resp.geturl(),
                        data,
                        "",
                    )
            except error.HTTPError as e:
                last_err = f"HTTP {e.code}"
                if e.code in self.RETRY_CODES:
                    with self.lock:
                        self.retry_counts[f"http{e.code}"] += 1
                    self.gate.pause(min(30.0, 3.0 * (2 ** attempt)))
                    time.sleep(min(10.0, 1.5 * (2 ** attempt)))
                    continue
                return int(e.code), {}, url, b"", last_err
            except (error.URLError, http.client.HTTPException, socket.timeout, TimeoutError, OSError, ValueError) as e:
                last_err = f"{type(e).__name__}: {e}"
                with self.lock:
                    self.retry_counts[type(e).__name__] += 1
                time.sleep(min(4.0, 0.5 * (2 ** attempt)))
                continue
        return 0, {}, url, b"", last_err or "fetch failed"


class Cache:
    def __init__(self, root: Path):
        self.root = root
        self.obj_dir = root / "objects"
        ensure_dir(self.obj_dir)
        self.lock = threading.RLock()
        self.con = sqlite3.connect(
            root / "mirror.sqlite3", timeout=30, check_same_thread=False
        )
        self.con.row_factory = sqlite3.Row
        with self.lock:
            self.con.execute("PRAGMA journal_mode=WAL")
            self.con.execute("PRAGMA synchronous=NORMAL")
            self.con.executescript(
                """
                CREATE TABLE IF NOT EXISTS pages(
                  url TEXT PRIMARY KEY, status INTEGER, object_sha TEXT, content_type TEXT,
                  final_url TEXT, bytes INTEGER, error TEXT, fetched_at TEXT);
                CREATE TABLE IF NOT EXISTS hovers(
                  token TEXT PRIMARY KEY, status INTEGER, object_sha TEXT, content_type TEXT,
                  bytes INTEGER, error TEXT, fetched_at TEXT);
                CREATE TABLE IF NOT EXISTS assets(
                  url TEXT PRIMARY KEY, status INTEGER, object_sha TEXT, content_type TEXT,
                  bytes INTEGER, error TEXT, fetched_at TEXT);
                CREATE TABLE IF NOT EXISTS page_deps(
                  url TEXT PRIMARY KEY, hovers TEXT, assets TEXT);
                CREATE INDEX IF NOT EXISTS idx_pages_status ON pages(status);
                CREATE INDEX IF NOT EXISTS idx_hovers_status ON hovers(status);
                CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);
                """
            )
            self.con.commit()

    def save_object(self, data: bytes) -> str:
        sha = hashlib.sha256(data).hexdigest()
        p = self.obj_dir / sha[:2] / sha
        if not p.exists():
            ensure_dir(p.parent)
            p.write_bytes(data)
        return sha

    def read_object(self, sha: str | None) -> bytes | None:
        if not sha:
            return None
        p = self.obj_dir / sha[:2] / sha
        try:
            return p.read_bytes()
        except OSError:
            return None

    @staticmethod
    def key_col(table: str) -> str:
        return "token" if table == "hovers" else "url"

    def get(self, table: str, key: str) -> dict | None:
        col = self.key_col(table)
        with self.lock:
            row = self.con.execute(
                f"SELECT * FROM {table} WHERE {col}=?", (key,)
            ).fetchone()
            return dict(row) if row else None

    def put(
        self,
        table: str,
        key: str,
        status: int,
        content_type: str,
        data: bytes,
        final_url: str = "",
        error: str = "",
    ) -> None:
        sha = self.save_object(data) if status == 200 and data else None
        col = self.key_col(table)
        with self.lock:
            if table == "pages":
                self.con.execute(
                    "INSERT INTO pages(url,status,object_sha,content_type,final_url,bytes,error,fetched_at)"
                    " VALUES(?,?,?,?,?,?,?,?)"
                    " ON CONFLICT(url) DO UPDATE SET status=excluded.status,object_sha=excluded.object_sha,"
                    " content_type=excluded.content_type,final_url=excluded.final_url,bytes=excluded.bytes,"
                    " error=excluded.error,fetched_at=excluded.fetched_at",
                    (key, status, sha, content_type, final_url, len(data) if data else 0, error, utc_now()),
                )
            else:
                self.con.execute(
                    f"INSERT INTO {table}({col},status,object_sha,content_type,bytes,error,fetched_at)"
                    " VALUES(?,?,?,?,?,?,?)"
                    f" ON CONFLICT({col}) DO UPDATE SET status=excluded.status,object_sha=excluded.object_sha,"
                    " content_type=excluded.content_type,bytes=excluded.bytes,error=excluded.error,"
                    " fetched_at=excluded.fetched_at",
                    (key, status, sha, content_type, len(data) if data else 0, error, utc_now()),
                )
            self.con.commit()

    def get_page_deps(self, url: str) -> tuple[set[str], set[str]] | None:
        with self.lock:
            row = self.con.execute(
                "SELECT hovers, assets FROM page_deps WHERE url=?", (url,)
            ).fetchone()
        if not row:
            return None
        try:
            return set(json.loads(row["hovers"] or "[]")), set(json.loads(row["assets"] or "[]"))
        except (ValueError, TypeError):
            return None

    def put_page_deps(self, url: str, hovers: set[str], assets: set[str]) -> None:
        with self.lock:
            self.con.execute(
                "INSERT INTO page_deps(url,hovers,assets) VALUES(?,?,?)"
                " ON CONFLICT(url) DO UPDATE SET hovers=excluded.hovers, assets=excluded.assets",
                (
                    url,
                    json.dumps(sorted(hovers), separators=(",", ":")),
                    json.dumps(sorted(assets), separators=(",", ":")),
                ),
            )
            self.con.commit()

    def rows(self, table: str, only_ok: bool = True) -> list[dict]:
        q = f"SELECT * FROM {table}"
        if only_ok:
            q += " WHERE status=200"
        with self.lock:
            return [dict(r) for r in self.con.execute(q).fetchall()]

    def count(self, table: str) -> int:
        with self.lock:
            return int(self.con.execute(f"SELECT COUNT(*) FROM {table} WHERE status=200").fetchone()[0])

    def close(self) -> None:
        with self.lock:
            self.con.close()


class Mirror:
    def __init__(self, args: argparse.Namespace):
        self.args = args
        self.cache_root = Path(args.cache_dir).expanduser().resolve()
        self.site_dir = Path(args.site_dir).expanduser().resolve()
        self.cache = Cache(self.cache_root)
        self.gate = RateGate(args.delay)
        self.fetcher = Fetcher(self.gate, retries=args.retries, timeout=args.timeout)

        self.seen_pages: set[str] = set()
        self.seen_hovers: set[str] = set()
        self.seen_assets: set[str] = set()
        self.q_pages: deque[str] = deque()
        self.q_hovers: deque[str] = deque()
        self.q_assets: deque[str] = deque()
        self.inflight: dict = {}
        self.stats = Counter()
        self.errors = 0
        self.started = time.time()
        self.last_log = 0.0

    # ---------- scheduling ----------
    def add_page(self, url: str | None) -> None:
        if not url:
            return
        url = normalize_page_url(url) or url
        if not url.startswith(ORIGIN + "/cn/"):
            return
        if url in self.seen_pages:
            return
        if self.args.limit_pages and len(self.seen_pages) >= self.args.limit_pages:
            return
        self.seen_pages.add(url)
        self.q_pages.append(url)

    def add_hover(self, token: str) -> None:
        if self.args.no_hovers or not token or token in self.seen_hovers:
            return
        if self.args.limit_hovers and len(self.seen_hovers) >= self.args.limit_hovers:
            return
        self.seen_hovers.add(token)
        self.q_hovers.append(token)

    def add_asset(self, url: str | None) -> None:
        if self.args.no_assets or not url or url in self.seen_assets:
            return
        if self.args.limit_assets and len(self.seen_assets) >= self.args.limit_assets:
            return
        self.seen_assets.add(url)
        self.q_assets.append(url)

    def preload_cache(self) -> None:
        """Schedule everything already present in the cache so restarts never lose work."""
        n_pages = n_hovers = n_assets = 0
        for row in self.cache.rows("pages", only_ok=False):
            self.add_page(row["url"])
            n_pages += 1
        if not self.args.no_hovers:
            for row in self.cache.rows("hovers", only_ok=False):
                self.add_hover(row["token"])
                n_hovers += 1
        if not self.args.no_assets:
            for row in self.cache.rows("assets", only_ok=False):
                self.add_asset(row["url"])
                n_assets += 1
        if n_pages or n_hovers or n_assets:
            print(
                f"preloaded cache: pages={n_pages} hovers={n_hovers} assets={n_assets}",
                flush=True,
            )

    # ---------- workers ----------
    @staticmethod
    def _empty_result(
        kind: str, key: str, status: int, ctype: str, err: str, final: str = "", from_cache: bool = False
    ) -> dict:
        return {
            "kind": kind, "key": key, "status": status, "ctype": ctype,
            "final": final, "data": b"", "error": err,
            "pages": set(), "hovers": set(), "assets": set(),
            "save_deps": False, "from_cache": from_cache,
        }

    def work_page(self, url: str) -> dict:
        row = None if self.args.refresh else self.cache.get("pages", url)
        data = b""
        cached = False
        if row:
            if row["status"] == 200:
                data = self.cache.read_object(row["object_sha"])
                if data is not None:
                    ctype = row["content_type"] or ""
                    final_url = row["final_url"] or url
                    status, err = 200, ""
                    cached = True
                else:
                    row = None
            elif row["status"] != 0:
                return self._empty_result(
                    "page", url, int(row["status"]), row["content_type"] or "",
                    row["error"] or "", row["final_url"] or url, from_cache=True,
                )
            else:
                row = None
        if not row:
            status, headers, final_url, data, err = self.fetcher.fetch(url)
            ctype = headers.get("content-type", "")
        if status != 200:
            return self._empty_result("page", url, status, ctype, err, final_url or url)
        text = data.decode("utf-8", "replace") if self._is_text(ctype, url) else ""
        deps_cached = None
        if text and not (self.args.no_hovers or self.args.no_assets) and not self.args.refresh:
            deps_cached = self.cache.get_page_deps(url)
        save_deps = False
        if deps_cached is not None:
            hovers, assets = deps_cached
            pages = set()
        else:
            # A cached page was already link-crawled in an earlier pass; re-scan its
            # links only when freshly downloaded (or --refresh is used).
            pages = extract_page_links(text, final_url or url) if (text and not cached) else set()
            hovers = set() if self.args.no_hovers else (extract_hover_tokens(text) if text else set())
            assets = set() if self.args.no_assets else (extract_asset_urls(text, final_url or url) if text else set())
            save_deps = bool(text) and not self.args.no_hovers and not self.args.no_assets
        # Follow a same-site redirect target as a page too.
        f_norm = normalize_page_url(final_url or "")
        if f_norm and f_norm != url:
            pages.add(f_norm)
        return {
            "kind": "page", "key": url, "status": 200, "ctype": ctype,
            "final": final_url or url, "data": b"" if cached else data, "error": "",
            "pages": pages, "hovers": hovers, "assets": assets,
            "save_deps": save_deps, "from_cache": cached,
        }

    def work_hover(self, token: str) -> dict:
        row = None if self.args.refresh else self.cache.get("hovers", token)
        data = b""
        if row:
            if row["status"] == 200:
                data = self.cache.read_object(row["object_sha"])
                if data is not None:
                    ctype = row["content_type"] or ""
                    text = data.decode("utf-8", "replace")
                    return {
                        "kind": "hover", "key": token, "status": 200, "ctype": ctype,
                        "final": "", "data": b"", "error": "",
                        "pages": extract_page_links(text, ORIGIN + "/cn/"),
                        "hovers": extract_hover_tokens(text),
                        "assets": extract_asset_urls(text, ORIGIN + "/cn/"),
                        "from_cache": True,
                    }
                row = None
            elif row["status"] != 0:
                return self._empty_result(
                    "hover", token, int(row["status"]), row["content_type"] or "", row["error"] or "",
                    from_cache=True,
                )
            else:
                row = None
        url = f"{ORIGIN}/cn/hover?s={token}"
        status, headers, final_url, data, err = self.fetcher.fetch(url)
        ctype = headers.get("content-type", "")
        if status != 200:
            return self._empty_result("hover", token, status, ctype, err)
        text = data.decode("utf-8", "replace")
        return {
            "kind": "hover", "key": token, "status": 200, "ctype": ctype,
            "final": "", "data": data, "error": "",
            "pages": extract_page_links(text, ORIGIN + "/cn/"),
            "hovers": extract_hover_tokens(text),
            "assets": extract_asset_urls(text, ORIGIN + "/cn/"),
        }

    def work_asset(self, url: str) -> dict:
        row = None if self.args.refresh else self.cache.get("assets", url)
        if row:
            if row["status"] == 200:
                ctype = row["content_type"] or ""
                path = parse.urlsplit(url).path.lower()
                needs_parse = (
                    "/cache1/" in path
                    or "/cache2/" in path
                    or path.endswith(".css")
                    or "text/css" in ctype.lower()
                    or path.endswith(".json")
                    or "json" in ctype.lower()
                )
                if not needs_parse:
                    return self._empty_result("asset", url, 200, ctype, "", from_cache=True)
                data = self.cache.read_object(row["object_sha"])
                if data is not None:
                    return self._asset_result(url, 200, ctype, data, "", from_cache=True)
            elif row["status"] != 0:
                return self._asset_result(
                    url, int(row["status"]), row["content_type"] or "", b"", row["error"] or "",
                    from_cache=True,
                )
        status, headers, final_url, data, err = self.fetcher.fetch(url)
        ctype = headers.get("content-type", "")
        return self._asset_result(url, status, ctype, data if status == 200 else b"", err)

    def _asset_result(
        self, url: str, status: int, ctype: str, data: bytes, err: str, from_cache: bool = False
    ) -> dict:
        pages: set[str] = set()
        hovers: set[str] = set()
        assets: set[str] = set()
        if status == 200 and data:
            path = parse.urlsplit(url).path.lower()
            if "/cache1/" in path or "/cache2/" in path:
                text = data.decode("utf-8", "replace")
                pages = extract_page_links(text, ORIGIN + "/cn/")
                hovers = extract_hover_tokens(text)
                assets = extract_asset_urls(text, url)
            elif path.endswith(".css") or "text/css" in ctype.lower():
                assets = extract_css_assets(data.decode("utf-8", "replace"), url)
            elif path.endswith(".json") or "json" in ctype.lower():
                a, h = extract_json_refs(data.decode("utf-8", "replace"), url)
                assets |= a
                hovers |= h
        return {
            "kind": "asset", "key": url, "status": status, "ctype": ctype,
            "final": "", "data": b"" if from_cache else data, "error": err,
            "pages": pages, "hovers": hovers, "assets": assets,
            "from_cache": from_cache,
        }

    @staticmethod
    def _is_text(ctype: str, url: str) -> bool:
        c = ctype.lower()
        if "text/html" in c or "application/xhtml" in c or "text/plain" in c:
            return True
        if not c and not re.search(r"\.(?:webp|png|jpe?g|gif|ico|woff2?|ttf|mp4|webm|zip)$", url, re.I):
            return True
        return False

    def _submit_next(self, pool: ThreadPoolExecutor) -> None:
        while len(self.inflight) < self.args.concurrency:
            if self.q_pages:
                kind, key, fn = "page", self.q_pages.popleft(), self.work_page
            elif self.q_hovers:
                kind, key, fn = "hover", self.q_hovers.popleft(), self.work_hover
            elif self.q_assets:
                kind, key, fn = "asset", self.q_assets.popleft(), self.work_asset
            else:
                break
            fut = pool.submit(fn, key)
            self.inflight[fut] = (kind, key)

    def _handle(self, res: dict) -> None:
        kind = res["kind"]
        key = res["key"]
        status = res["status"]
        data = res.get("data", b"")
        err = res.get("error", "")
        from_cache = bool(res.get("from_cache"))
        if kind == "page":
            if not from_cache:
                self.cache.put("pages", key, status, res.get("ctype", ""), data, res.get("final", ""), err)
            if status == 200 and res.get("save_deps"):
                self.cache.put_page_deps(key, res.get("hovers", set()), res.get("assets", set()))
            self.stats["pages_done"] += 1
        elif kind == "hover":
            if not from_cache:
                self.cache.put("hovers", key, status, res.get("ctype", ""), data, "", err)
            self.stats["hovers_done"] += 1
        else:
            if not from_cache:
                self.cache.put("assets", key, status, res.get("ctype", ""), data, "", err)
            self.stats["assets_done"] += 1
        if status != 200:
            self.errors += 1
            if self.errors <= 30:
                print(f"[warn] {kind} HTTP {status}: {key} {err}", flush=True)
        for p in res.get("pages", ()):
            self.add_page(p)
        for t in res.get("hovers", ()):
            self.add_hover(t)
        for a in res.get("assets", ()):
            self.add_asset(a)

    def _log(self, force: bool = False) -> None:
        now = time.time()
        if not force and now - self.last_log < 10:
            return
        self.last_log = now
        elapsed = max(1.0, now - self.started)
        done = self.stats["pages_done"] + self.stats["hovers_done"] + self.stats["assets_done"]
        retries = dict(self.fetcher.retry_counts)
        retry_str = f" | retries {retries}" if retries else ""
        print(
            f"[{elapsed:6.0f}s] pages {self.stats['pages_done']} (q {len(self.q_pages)}) | "
            f"hovers {self.stats['hovers_done']} (q {len(self.q_hovers)}) | "
            f"assets {self.stats['assets_done']} (q {len(self.q_assets)}) | "
            f"done {done} ({done/elapsed:.1f}/s) | errors {self.errors}{retry_str}",
            flush=True,
        )

    def crawl_and_build(self) -> None:
        for u in SEEDS:
            self.add_page(normalize_page_url(u))
        for a in EXTRA_ASSETS:
            self.add_asset(normalize_asset_url(a, ORIGIN + "/"))
        self.preload_cache()
        print(
            f"crawl start: cache={self.cache_root} concurrency={self.args.concurrency} "
            f"limit_pages={self.args.limit_pages or 'none'}",
            flush=True,
        )
        pool = ThreadPoolExecutor(max_workers=self.args.concurrency)
        try:
            self._submit_next(pool)
            while self.inflight:
                done, _ = wait(self.inflight.keys(), timeout=5, return_when=FIRST_COMPLETED)
                for fut in done:
                    kind, key = self.inflight.pop(fut)
                    try:
                        res = fut.result()
                    except Exception as exc:  # defensive: keep crawl alive
                        res = {
                            "kind": kind, "key": key, "status": 0, "ctype": "", "final": "",
                            "data": b"", "error": f"{type(exc).__name__}: {exc}",
                            "pages": set(), "hovers": set(), "assets": set(),
                        }
                    self._handle(res)
                self._submit_next(pool)
                self._log()
        finally:
            pool.shutdown(wait=True, cancel_futures=True)
            self._log(force=True)
            print(
                f"crawl finished: pages={self.stats['pages_done']} hovers={self.stats['hovers_done']} "
                f"assets={self.stats['assets_done']} errors={self.errors}",
                flush=True,
            )
        if not self.args.no_build:
            self.build()

    # ---------- build ----------
    def build(self) -> None:
        self.cache.con.commit()
        if self.site_dir.exists():
            shutil.rmtree(self.site_dir)
        ensure_dir(self.site_dir)
        print(f"build: writing static site to {self.site_dir}", flush=True)
        self._build_assets()
        self._build_hovers()
        page_entries = self._build_pages()
        self._build_search(page_entries)
        self._write_root_extras()
        self._verify_site()
        print("build complete", flush=True)

    def _build_assets(self) -> None:
        count = 0
        for row in self.cache.rows("assets"):
            rel = asset_local_rel(row["url"])
            data = self.cache.read_object(row["object_sha"])
            if not rel or data is None:
                continue
            out = self.site_dir / rel
            ensure_dir(out.parent)
            low = row["url"].split("?", 1)[0].lower()
            ctype = (row["content_type"] or "").lower()
            if "/cache1/" in low or "/cache2/" in low:
                text = data.decode("utf-8", "replace")
                out.write_text(rewrite_cached_hover_file(text), encoding="utf-8")
            elif low.endswith(".css") or "text/css" in ctype:
                text = data.decode("utf-8", "replace")
                out.write_text(rewrite_css(text, row["url"]), encoding="utf-8")
            elif low.endswith(".js") or "javascript" in ctype:
                text = data.decode("utf-8", "replace")
                out.write_text(rewrite_js_file(rel, text), encoding="utf-8")
            elif low.endswith(".json") or "json" in ctype:
                text = data.decode("utf-8", "replace")
                out.write_text(rewrite_json_file(rel, text), encoding="utf-8")
            else:
                out.write_bytes(data)
            count += 1
        print(f"  assets written: {count}", flush=True)

    def _build_hovers(self) -> None:
        count = 0
        for row in self.cache.rows("hovers"):
            data = self.cache.read_object(row["object_sha"])
            if data is None:
                data = b""
            text = data.decode("utf-8", "replace") if data else ""
            out = self.site_dir / hover_local_rel(row["token"])
            ensure_dir(out.parent)
            out.write_text(rewrite_html_fragment(text, ORIGIN + "/cn/"), encoding="utf-8")
            count += 1
        print(f"  hover fragments written: {count}", flush=True)

    def _build_pages(self) -> list[dict]:
        entries: list[dict] = []
        seen_urls: set[str] = set()
        count = 0
        for row in self.cache.rows("pages"):
            rel = local_page_rel(row["url"])
            data = self.cache.read_object(row["object_sha"])
            if not rel or data is None:
                continue
            raw = data.decode("utf-8", "replace")
            out = self.site_dir / rel
            ensure_dir(out.parent)
            out.write_text(rewrite_html_page(raw, row["url"]), encoding="utf-8")
            count += 1
            if row["url"] not in seen_urls:
                seen_urls.add(row["url"])
                entries.append(page_search_entry(row["url"], raw))
        print(f"  pages written: {count}", flush=True)
        return entries

    def _build_search(self, entries: list[dict]) -> None:
        by_url: dict[str, dict] = {}
        for e in entries:
            by_url.setdefault(e["u"], e)
        # Merge the site's own autocomplete vocabulary; labels become search aliases,
        # and a localized label replaces an English-only title where available.
        ac_url = f"{CDN}/json/autocompletecb_cn.988207daeefba15b.json"
        row = self.cache.get("assets", ac_url)
        if row and row["status"] == 200:
            data = self.cache.read_object(row["object_sha"])
            if data:
                try:
                    ac = json.loads(data.decode("utf-8", "replace"))
                    for item in ac:
                        val = (item.get("value") or "").strip()
                        if not val:
                            continue
                        if val.startswith("http"):
                            full = val
                        elif val.startswith("/"):
                            full = ORIGIN + val
                        else:
                            full = ORIGIN + "/cn/" + val
                        norm = normalize_page_url(full)
                        if not norm:
                            continue
                        rel = local_page_rel(norm)
                        if not rel or not (self.site_dir / rel).exists():
                            continue
                        path = parse.urlsplit(norm).path
                        ac_label = clean_search_text(item.get("label") or "")
                        ac_desc = clean_search_text(item.get("desc") or "")
                        slug = parse.unquote(path[len("/cn/") :]).replace("_", " ").strip("/")
                        if path not in by_url:
                            if not ac_label:
                                ac_label = slug
                            by_url[path] = {
                                "l": ac_label,
                                "u": path,
                                "d": ac_desc[:120],
                                "s": slug if slug and slug.lower() != ac_label.lower() else "",
                            }
                            continue
                        entry = by_url[path]
                        old_label = entry.get("l", "")
                        if ac_label:
                            same_as_slug = old_label.lower().replace("_", " ").strip() == slug.lower()
                            if (not CJK_RE.search(old_label) or same_as_slug) and CJK_RE.search(ac_label):
                                add_search_terms(entry, old_label)
                                entry["l"] = ac_label
                            else:
                                add_search_terms(entry, ac_label)
                        if ac_desc and not entry.get("d"):
                            entry["d"] = ac_desc[:120]
                except (ValueError, TypeError) as exc:
                    print(f"[warn] autocomplete merge failed: {exc}", flush=True)
        index = sorted(by_url.values(), key=lambda e: (e["l"], e["u"]))
        (self.site_dir / "search-index.json").write_text(
            json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
        search_dir = self.site_dir / "cn" / "search"
        ensure_dir(search_dir)
        (search_dir / "index.html").write_text(SEARCH_PAGE_HTML, encoding="utf-8")
        print(f"  search index entries: {len(index)}", flush=True)

    def rebuild_search_only(self) -> None:
        entries: list[dict] = []
        for row in self.cache.rows("pages"):
            data = self.cache.read_object(row["object_sha"])
            if data is None:
                continue
            raw = data.decode("utf-8", "replace")
            entries.append(page_search_entry(row["url"], raw))
        self._build_search(entries)

    def _write_root_extras(self) -> None:
        (self.site_dir / "404.html").write_text(ERROR_PAGE_HTML, encoding="utf-8")
        pages = self.cache.con.execute("SELECT COUNT(*) FROM pages WHERE status=200").fetchone()[0]
        hovers = self.cache.con.execute("SELECT COUNT(*) FROM hovers WHERE status=200").fetchone()[0]
        assets = self.cache.con.execute("SELECT COUNT(*) FROM assets WHERE status=200").fetchone()[0]
        meta = {
            "source": ORIGIN + "/cn/",
            "built_at": utc_now(),
            "pages": pages,
            "hovers": hovers,
            "assets": assets,
            "note": "Personal offline mirror of poe2db.tw/cn (PoE2). Ads/analytics/anti-adblock removed; original CC BY-NC-SA 3.0 attribution retained in page footers.",
        }
        (self.site_dir / "mirror-info.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    def _local_url_exists(self, ref: str) -> bool:
        ref = ref.split("?", 1)[0].split("#", 1)[0].strip()
        if not ref or ref.startswith(("data:", "http:", "https:")):
            return False
        ref = ref.replace("\\", "")
        segs: list[str] = []
        for raw in ref.split("/"):
            if not raw:
                continue
            seg = parse.unquote(raw).replace("/", "%2F").replace("\x00", "")
            if seg in (".", ".."):
                seg = seg.replace(".", "%2E")
            segs.append(seg)
        return bool(segs) and self.site_dir.joinpath(*segs).exists()

    def _verify_site(self) -> None:
        html_files = list(self.site_dir.rglob("*.html"))
        js_files = list(self.site_dir.rglob("*.js"))
        css_files = list(self.site_dir.rglob("*.css"))
        bad_tokens = (
            "nitropay", "nitroAds", "googletagmanager", "googlesyndication",
            "adsbygoogle", "static.cloudflareinsights.com", "google-analytics.com",
            "doubleclick.net",
        )
        leftover = Counter()
        missing_assets: list[str] = []
        missing_asset_set: set[str] = set()
        missing_pages: list[str] = []
        missing_page_set: set[str] = set()
        external_loads: list[str] = []
        external_load_set: set[str] = set()
        missing_assets_count = 0
        missing_pages_count = 0
        external_loads_count = 0
        missing_asset_counts: Counter = Counter()
        missing_page_counts: Counter = Counter()
        external_load_counts: Counter = Counter()
        asset_ref = re.compile(r"""["'](/(?:cdn(?:-poedb)?|vendor|data|js|hover)/[^"'<>\s]+)""")
        page_ref = re.compile(r"""href=["'](/cn/[^"'#?]+)["']""", re.I)
        html_ext_attr = re.compile(r"""(?:src|poster)=["'](https?://[^"']+)""", re.I)
        link_tag_re = re.compile(r"<link\b[^>]*>", re.I)
        link_rel_re = re.compile(
            r"""rel=["'](?:stylesheet|preload|modulepreload|prefetch|icon|shortcut icon|apple-touch-icon|manifest)["']""",
            re.I,
        )
        link_href_re = re.compile(r"""href=["'](https?://[^"']+)""", re.I)
        css_local = re.compile(r"""url\(\s*["']?(/[^"')\s]+)""", re.I)
        css_ext = re.compile(r"""url\(\s*["']?(https?://[^"')\s]+)""", re.I)
        for p in html_files + js_files:
            try:
                text = p.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            low = text.lower()
            for tok in bad_tokens:
                if tok.lower() in low:
                    leftover[tok] += 1
            if p.suffix != ".html":
                continue
            for m in asset_ref.finditer(text):
                ref = m.group(1).split("?", 1)[0].split("#", 1)[0].rstrip("\\")
                if not ref or self._local_url_exists(ref):
                    continue
                missing_assets_count += 1
                missing_asset_set.add(ref)
                missing_asset_counts[ref] += 1
                if len(missing_assets) < 30:
                    missing_assets.append(f"{p.relative_to(self.site_dir)} -> {ref}")
            for m in page_ref.finditer(text):
                href = m.group(1)
                norm = normalize_page_url(ORIGIN + href)
                rel = local_page_rel(norm) if norm else None
                if not rel:
                    continue
                if not (self.site_dir / rel).exists():
                    missing_pages_count += 1
                    missing_page_set.add(href)
                    missing_page_counts[href] += 1
                    if len(missing_pages) < 30:
                        missing_pages.append(f"{p.relative_to(self.site_dir)} -> {href}")
            for m in html_ext_attr.finditer(text):
                u = m.group(1)
                external_loads_count += 1
                external_load_set.add(u)
                external_load_counts[u] += 1
                if len(external_loads) < 30:
                    external_loads.append(f"{p.relative_to(self.site_dir)} -> {u}")
            for m in link_tag_re.finditer(text):
                tag = m.group(0)
                if not link_rel_re.search(tag):
                    continue
                hm = link_href_re.search(tag)
                if hm:
                    u = hm.group(1)
                    external_loads_count += 1
                    external_load_set.add(u)
                    external_load_counts[u] += 1
                    if len(external_loads) < 30:
                        external_loads.append(f"{p.relative_to(self.site_dir)} -> {u}")
        for p in css_files:
            text = p.read_text(encoding="utf-8", errors="ignore")
            for m in css_local.finditer(text):
                ref = m.group(1).split("?", 1)[0].split("#", 1)[0]
                if ref and not self._local_url_exists(ref):
                    missing_assets_count += 1
                    missing_asset_set.add(ref)
                    missing_asset_counts[ref] += 1
                    if len(missing_assets) < 30:
                        missing_assets.append(f"{p.relative_to(self.site_dir)} -> {ref}")
            for m in css_ext.finditer(text):
                u = m.group(1)
                external_loads_count += 1
                external_load_set.add(u)
                external_load_counts[u] += 1
                if len(external_loads) < 30:
                    external_loads.append(f"{p.relative_to(self.site_dir)} -> {u}")
        print(
            f"  verify: {len(html_files)} html, {len(js_files)} js, {len(css_files)} css; "
            f"leftover-ad-tokens={dict(leftover)}; "
            f"missing-assets={missing_assets_count} (unique {len(missing_asset_set)}); "
            f"missing-pages={missing_pages_count} (unique {len(missing_page_set)}); "
            f"external-loads={external_loads_count} (unique {len(external_load_set)})",
            flush=True,
        )
        print(f"  missing assets (unique, top 80):", flush=True)
        for ref, n in missing_asset_counts.most_common(80):
            print(f"    {n:6d}  {ref}", flush=True)
        print(f"  missing pages (unique, top 80):", flush=True)
        for ref, n in missing_page_counts.most_common(80):
            print(f"    {n:6d}  {ref}", flush=True)
        if external_load_counts:
            print(f"  external loads (unique, top 40):", flush=True)
            for ref, n in external_load_counts.most_common(40):
                print(f"    {n:6d}  {ref}", flush=True)


SEARCH_PAGE_HTML = r'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>搜索 - PoE2 本地资料库</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0;background:#121212;color:#d8d8d8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
header{border-bottom:1px solid #2b2b2b;background:#181818;padding:14px 20px;display:flex;gap:18px;align-items:center}
header a{color:#f0c674;text-decoration:none;font-weight:700;font-size:18px}
header a.home{color:#aaa;font-weight:400;font-size:14px}
main{max-width:980px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:22px;margin:8px 0 18px}
form{display:flex;gap:10px;margin-bottom:10px}
input{flex:1;min-width:0;padding:13px 15px;border-radius:8px;border:1px solid #3a3a3a;background:#1d1d1d;color:#eee;font-size:16px;outline:none}
input:focus{border-color:#c9a04e;box-shadow:0 0 0 2px rgba(201,160,78,.18)}
button{padding:0 22px;border-radius:8px;border:1px solid #c9a04e;background:#c9a04e;color:#151515;font-weight:700;font-size:15px;cursor:pointer}
#meta{color:#888;font-size:13px;margin:10px 0 18px;min-height:18px}
.result{display:block;padding:12px 14px;margin:8px 0;border:1px solid #2b2b2b;border-radius:8px;background:#181818;text-decoration:none;transition:border-color .12s,background .12s}
.result:hover{border-color:#c9a04e;background:#1e1b15}
.result .t{color:#f0c674;font-size:16px;font-weight:600}
.result .d{color:#aaa;font-size:13px;margin-top:4px}
.result .u{color:#6b8fb5;font-size:12px;margin-top:5px;word-break:break-all}
.empty{color:#999;padding:28px 8px;line-height:1.7}
.tip{color:#666;font-size:12px;margin-top:20px;line-height:1.6}
</style>
</head>
<body>
<header>
  <a href="/cn/">PoE2 本地资料库</a>
  <a class="home" href="/cn/">返回首页</a>
</header>
<main>
  <h1>搜索本地镜像</h1>
  <form id="sf" action="/cn/search" method="get">
    <input id="q" name="q" type="search" autocomplete="off" autofocus placeholder="输入物品、技能、词缀、关键字名（中文或英文）">
    <button type="submit">搜索</button>
  </form>
  <div id="meta"></div>
  <div id="results"></div>
  <div class="tip">这是保存于 NAS 的 PoE2 静态镜像，不连接 poe2db.tw，也不会加载广告或统计脚本。当前为抓取快照；更新内容需重新运行镜像工具。</div>
</main>
<script>
(function(){
  var INDEX = [];
  var loaded = false;
  var input = document.getElementById('q');
  var meta = document.getElementById('meta');
  var box = document.getElementById('results');
  var form = document.getElementById('sf');
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function parseQ(){try{return (new URLSearchParams(location.search).get('q')||'').trim();}catch(e){return '';}}
  function render(){
    var q = (input.value||'').trim();
    var ql = q.toLowerCase();
    try{history.replaceState(null,'', q ? '/cn/search?q='+encodeURIComponent(q) : '/cn/search');}catch(e){}
    if(!loaded){meta.textContent='正在加载本地索引…';return;}
    if(!ql){meta.textContent='共 '+INDEX.length+' 条本地索引。输入关键字开始搜索。';box.innerHTML='';return;}
    var terms = ql.split(/\s+/).filter(Boolean);
    var out = [];
    for(var i=0;i<INDEX.length;i++){
      var e = INDEX[i];
      var l = (e.l||'').toLowerCase(), s=(e.s||'').toLowerCase(), d=(e.d||'').toLowerCase(), u=(e.u||'').toLowerCase();
      var hay = l+' '+s+' '+d+' '+u;
      var ok = true;
      for(var j=0;j<terms.length;j++){ if(hay.indexOf(terms[j])===-1){ok=false;break;} }
      if(!ok) continue;
      var score = 0;
      if(l===ql) score += 120; else if(l.indexOf(ql)===0) score += 70; else if(l.indexOf(ql)!==-1) score += 35;
      if(s===ql) score += 60; else if(s.indexOf(ql)===0) score += 30; else if(s.indexOf(ql)!==-1) score += 12;
      if(u.indexOf(ql)!==-1) score += 8;
      if(d.indexOf(ql)!==-1) score += 5;
      score -= Math.min(20, (e.l||'').length/12);
      out.push({e:e,score:score});
    }
    out.sort(function(a,b){return b.score-a.score || a.e.l.localeCompare(b.e.l,'zh');});
    var total = out.length;
    out = out.slice(0,100);
    meta.textContent = '找到 '+total+' 条结果' + (total>100?'（显示前 100 条）':'');
    if(!out.length){box.innerHTML='<div class="empty">没有找到匹配“'+esc(q)+'”的本地页面。<br>可以尝试更短的中文名、英文内部名，或返回 <a href="/cn/" style="color:#f0c674">首页</a> 浏览分类。</div>';return;}
    box.innerHTML = out.map(function(o){
      var e=o.e;
      return '<a class="result" href="'+esc(e.u)+'"><div class="t">'+esc(e.l)+'</div>'+
        (e.d?'<div class="d">'+esc(e.d)+'</div>':'')+
        '<div class="u">'+esc(e.u)+'</div></a>';
    }).join('');
  }
  function run(){ input.value = parseQ(); if(input.value){render();} }
  fetch('/search-index.json').then(function(r){return r.json();}).then(function(data){
    INDEX = Array.isArray(data)?data:[]; loaded = true; render();
  }).catch(function(){
    meta.textContent='无法加载本地搜索索引 /search-index.json'; loaded = true;
  });
  input.addEventListener('input', function(){ clearTimeout(window.__t); window.__t=setTimeout(render,70); });
  form.addEventListener('submit', function(ev){ ev.preventDefault(); render(); });
  run();
})();
</script>
</body>
</html>
'''

ERROR_PAGE_HTML = r'''<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>404 - PoE2 本地资料库</title>
<style>body{background:#121212;color:#ddd;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;max-width:720px;margin:80px auto;padding:0 20px;line-height:1.8}a{color:#f0c674}input{padding:10px;background:#1d1d1d;border:1px solid #444;color:#eee;border-radius:6px;width:70%}button{padding:10px 16px;background:#c9a04e;border:0;border-radius:6px;font-weight:700;cursor:pointer}</style></head>
<body><h1>没有找到这个页面</h1>
<p>该地址不在本地镜像中。你可以回到 <a href="/cn/">PoE2 首页</a>，或在本地镜像里搜索：</p>
<form action="/cn/search" method="get"><input name="q" placeholder="搜索物品、技能、词缀…" autofocus> <button>搜索</button></form>
<p style="color:#777;font-size:13px">本地镜像仅包含 poe2db.tw/cn 的 PoE2 内容。</p></body></html>
'''


def parse_args(argv: list[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Mirror poe2db.tw/cn into a static, ad-free site.")
    p.add_argument("--cache-dir", default="cache", help="download cache / sqlite directory")
    p.add_argument("--site-dir", default="site", help="generated static site directory")
    p.add_argument("--concurrency", type=int, default=6, help="parallel HTTP requests (default 6)")
    p.add_argument("--delay", type=float, default=0.05, help="small delay per request (seconds)")
    p.add_argument("--retries", type=int, default=4, help="HTTP retries on throttling/network errors")
    p.add_argument("--timeout", type=float, default=35.0, help="HTTP timeout seconds")
    p.add_argument("--limit-pages", type=int, default=0, help="stop discovering pages after N (0=unlimited)")
    p.add_argument("--limit-hovers", type=int, default=0, help="stop discovering hovers after N (0=unlimited)")
    p.add_argument("--limit-assets", type=int, default=0, help="stop discovering assets after N (0=unlimited)")
    p.add_argument("--refresh", action="store_true", help="re-download cached objects from the origin")
    p.add_argument("--no-hovers", action="store_true", help="do not fetch hover fragments (page discovery phase)")
    p.add_argument("--no-assets", action="store_true", help="do not fetch assets (page discovery phase)")
    p.add_argument("--no-build", action="store_true", help="skip building site/ (crawl only)")
    p.add_argument("--build-only", action="store_true", help="skip network entirely and rebuild site/ from cache")
    p.add_argument("--verify-only", action="store_true", help="only verify an existing site/ directory")
    p.add_argument("--search-only", action="store_true", help="rebuild search-index.json from cached pages only")
    return p.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    mirror = Mirror(args)
    try:
        if args.verify_only:
            mirror._verify_site()
        elif args.search_only:
            mirror.rebuild_search_only()
        elif args.build_only:
            mirror.build()
        else:
            mirror.crawl_and_build()
    finally:
        mirror.cache.close()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
