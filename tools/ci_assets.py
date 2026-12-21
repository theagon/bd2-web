"""Fetch only published game files pinned by the CI manifest."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from http.client import HTTPSConnection, HTTPException
from pathlib import Path
import re
import threading
import time
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local-dist" / "ci-game"
MANIFEST = ROOT / "assets" / "ci.sha256"
local = threading.local()


def read_manifest():
    entries = {}
    for line in MANIFEST.read_text(encoding="ascii").splitlines():
        match = re.fullmatch(r"([0-9a-f]{64})  ((?:music/)?[\w .-]+\.(?:json|ogg|jpg|png|ttf))", line, re.ASCII)
        if not match or match[2] in entries:
            raise ValueError(f"Invalid manifest entry: {line}")
        entries[match[2]] = match[1]
    if "world.json" not in entries:
        raise ValueError("Missing world.json")
    return entries


def verify_or_download(entry):
    name, expected = entry
    path = CACHE / name
    if path.is_file() and sha256(path.read_bytes()).hexdigest() == expected:
        return 0
    for attempt in range(3):
        if not hasattr(local, "connection"):
            local.connection = HTTPSConnection("bravedwarves.com", timeout=30)
        conn = local.connection
        try:
            conn.request("GET", "/game/" + quote(name), headers={"User-Agent": "bd2-web-ci/1"})
            response = conn.getresponse()
            if response.status != 200:
                raise OSError(f"{name}: HTTP {response.status}")
            data = response.read(32 * 1024 * 1024)
            if sha256(data).hexdigest() != expected:
                raise ValueError(f"Published file differs from the CI manifest: {name}")
            path.write_bytes(data)
            return 1
        except (HTTPException, OSError):
            conn.close()
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def main():
    entries = read_manifest()
    if CACHE.parent.is_symlink() or CACHE.is_symlink():
        raise ValueError("Unexpected cache symlink")
    CACHE.mkdir(parents=True, exist_ok=True)
    for path in CACHE.rglob("*"):
        name = path.relative_to(CACHE).as_posix()
        if path.is_symlink() or not ((name == "music" and path.is_dir()) or (name in entries and path.is_file())):
            raise ValueError(f"Unexpected cache entry: {name}")
    (CACHE / "music").mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        count = sum(pool.map(verify_or_download, entries.items()))
    print(f"Verified {len(entries)} game files, downloaded {count}.")


if __name__ == "__main__":
    main()
