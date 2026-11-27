import os
import json
import re
import sys
import tempfile
from pathlib import Path
from io import BytesIO
from datetime import datetime, timezone
from urllib.parse import urlparse

import requests
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
IMAGE_DIR = ROOT / "assets/images/instagram"
DATA_FILE = ROOT / "data/instagram.json"
API_VERSION = "v23.0"
POST_LIMIT = 15
IMAGE_MAX_SIZE = 1080
IMAGE_QUALITY = 85
MAX_DOWNLOAD_BYTES = 30 * 1024 * 1024


def fetch_posts():
    token = os.environ.get("META_ACCESS_TOKEN")
    account_id = os.environ.get("INSTAGRAM_ACCOUNT_ID")
    if not token or not account_id or not account_id.isdigit():
        raise RuntimeError("Missing or invalid Instagram credentials")
    url = f"https://graph.facebook.com/{API_VERSION}/{account_id}/media"
    try:
        response = requests.get(url, headers={"Authorization": f"Bearer {token}"},
            params={"fields": "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp", "limit": POST_LIMIT}, timeout=30, allow_redirects=False)
        if response.status_code != 200:
            raise RuntimeError(f"Meta API HTTP {response.status_code}")
        posts = response.json().get("data")
    except (requests.RequestException, ValueError):
        raise RuntimeError("Meta API request failed") from None
    if not isinstance(posts, list) or not posts:
        raise RuntimeError("No Instagram posts received")
    return posts[:POST_LIMIT]


def download_image(url):
    if not isinstance(url, str) or urlparse(url).scheme != "https":
        raise RuntimeError("Invalid image URL")
    buffer = BytesIO()
    try:
        with requests.get(url, stream=True, timeout=(10, 60)) as response:
            if not response.ok:
                raise RuntimeError(f"Image download HTTP {response.status_code}")
            if any(urlparse(r.url).scheme != "https" for r in [*response.history, response]):
                raise RuntimeError("Unsafe image redirect")
            for chunk in response.iter_content(chunk_size=65536):
                if buffer.tell() + len(chunk) > MAX_DOWNLOAD_BYTES:
                    raise RuntimeError("Image exceeds download limit")
                buffer.write(chunk)
    except requests.RequestException:
        raise RuntimeError("Image download failed") from None
    if not buffer.tell():
        raise RuntimeError("Empty image response")
    buffer.seek(0)
    return buffer


def convert_to_webp(buffer):
    buffer.seek(0)
    with Image.open(buffer) as source:
        if source.width * source.height > 40_000_000:
            raise RuntimeError("Image pixel limit exceeded")
        image = ImageOps.exif_transpose(source).convert("RGB")
        image.thumbnail((IMAGE_MAX_SIZE, IMAGE_MAX_SIZE), Image.Resampling.LANCZOS)
        output = BytesIO()
        image.save(output, format="WEBP", quality=IMAGE_QUALITY, method=6)
        output.seek(0)
        return output


def image_url(post):
    kind = post.get("media_type")
    if kind == "VIDEO":
        return post.get("thumbnail_url")
    if kind in ("IMAGE", "CAROUSEL_ALBUM"):
        return post.get("media_url")
    raise RuntimeError("Unsupported media type")


def image_size(path):
    with Image.open(path) as image:
        if image.format != "WEBP" or max(image.size) > IMAGE_MAX_SIZE:
            raise ValueError("Invalid cached image")
        image.load()
        return image.size


def sync():
    posts = fetch_posts()
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    records = []
    seen = set()
    # Stage every download before touching published files.
    with tempfile.TemporaryDirectory(dir=IMAGE_DIR) as temp:
        staged = Path(temp)
        for post in posts:
            ident = post.get("id")
            if not isinstance(ident, str) or not re.fullmatch(r"[0-9]+", ident) or ident in seen:
                raise RuntimeError("Invalid or duplicate post ID")
            seen.add(ident)
            url = image_url(post)
            link = post.get("permalink", "")
            if not isinstance(link, str) or urlparse(link).scheme != "https" or urlparse(link).hostname not in ("instagram.com", "www.instagram.com"):
                raise RuntimeError("Invalid Instagram permalink")
            name = ident + ".webp"
            target = IMAGE_DIR / name
            try:
                width, height = image_size(target)
            except (OSError, ValueError):
                converted = convert_to_webp(download_image(url))
                (staged / name).write_bytes(converted.getvalue())
                width, height = image_size(staged / name)
            records.append({"id": ident, "media_type": post["media_type"],
                "caption": post.get("caption") or "", "permalink": link,
                "timestamp": post.get("timestamp") or "", "image": "assets/images/instagram/" + name,
                "width": width, "height": height})
        payload = {"schema_version": 1, "posts": records}
        encoded = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        # New files first; old JSON remains usable until atomic replacement.
        for path in staged.iterdir():
            os.replace(path, IMAGE_DIR / path.name)
        if not DATA_FILE.exists() or DATA_FILE.read_bytes() != encoded:
            temp_json = None
            try:
                with tempfile.NamedTemporaryFile(dir=DATA_FILE.parent, suffix=".tmp", delete=False) as handle:
                    temp_json = Path(handle.name)
                    handle.write(encoded)
                os.replace(temp_json, DATA_FILE)
            finally:
                if temp_json is not None:
                    temp_json.unlink(missing_ok=True)
    # Only remove managed image names after JSON publication.
    for path in IMAGE_DIR.iterdir():
        if path.is_file() and re.fullmatch(r"[0-9]+\.webp", path.name) and path.stem not in seen:
            path.unlink()
    print(f"SYNC SUCCESS: {len(records)} posts")


if __name__ == "__main__":
    try:
        sync()
    except Exception as exc:
        print(f"SYNC FAILED: {type(exc).__name__}", file=sys.stderr)
        sys.exit(1)
