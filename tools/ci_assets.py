"""Verify the pinned GitHub release pack and stage the exact CI file set."""
from hashlib import file_digest, sha256
from pathlib import Path
import re
import subprocess
import tarfile
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local-dist" / "ci-game"
MANIFEST = ROOT / "assets" / "ci.sha256"
PACKS = CACHE.parent / "ci-packs"
RELEASES = "https://github.com/theagon/bd2-web/releases/download"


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


def digest(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def release_pack():
    tag = (MANIFEST.parent / "RELEASE").read_text("ascii").strip()
    checksum, name = (MANIFEST.parent / "SHA256SUMS").read_text("ascii").split()
    if not (re.fullmatch(r"web-v[0-9]+\.[0-9]+\.[0-9]+", tag)
            and re.fullmatch(r"bd2-assets-v[0-9]+\.tar\.gz", name)
            and re.fullmatch(r"[a-f0-9]{64}", checksum)):
        raise ValueError("Invalid asset release metadata")
    local = MANIFEST.parent / name
    cached = PACKS / name
    for path in (local, cached):
        if path.is_file() and not path.is_symlink() and digest(path) == checksum:
            print(f"Verified {name} from {path.parent.name}")
            return path
    PACKS.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=PACKS) as tmp:
        download = Path(tmp) / name
        url = f"{RELEASES}/{tag}/{name}"
        print(f"Downloading {url}", flush=True)
        subprocess.run(["curl", "--disable", "--fail", "--silent", "--show-error",
                        "--location", "--proto", "=https", "--proto-redir", "=https",
                        "--retry", "3", "--max-time", "180", "--output", str(download), url],
                       check=True)
        if digest(download) != checksum:
            raise ValueError(f"Release archive checksum mismatch: {name}")
        download.replace(cached)
    return cached


def unpack(pack, entries, destination):
    remaining = {"game/" + name for name in entries} | {"ASSETS-LICENSE.md"}
    with tarfile.open(pack, "r|gz") as archive:
        for member in archive:
            if member.name not in remaining or not member.isfile() or member.size > 32 * 1024**2:
                raise ValueError(f"Unexpected archive entry: {member.name}")
            remaining.remove(member.name)
            if member.name == "ASSETS-LICENSE.md":
                continue
            name = member.name.removeprefix("game/")
            data = archive.extractfile(member).read()
            if sha256(data).hexdigest() != entries[name]:
                raise ValueError(f"File checksum mismatch: {name}")
            output = destination / name
            output.parent.mkdir(exist_ok=True)
            # LiftForest.png and liftForest.png alias on Windows and macOS.
            if output.exists() and digest(output) == entries[name]:
                continue
            with output.open("xb") as stream:
                stream.write(data)
    if remaining:
        raise ValueError(f"Missing archive entry: {min(remaining)}")


def main():
    entries = read_manifest()
    if any(path.is_symlink() for path in (CACHE.parent, CACHE, PACKS)):
        raise ValueError("Unexpected cache symlink")
    pack = release_pack()
    CACHE.mkdir(parents=True, exist_ok=True)
    for path in CACHE.rglob("*"):
        name = path.relative_to(CACHE).as_posix()
        if path.is_symlink() or not ((name == "music" and path.is_dir()) or (name in entries and path.is_file())):
            raise ValueError(f"Unexpected cache entry: {name}")
    with TemporaryDirectory(dir=CACHE.parent) as tmp:
        stage = Path(tmp)
        unpack(pack, entries, stage)
        (CACHE / "music").mkdir(exist_ok=True)
        for path in list(stage.rglob("*")):
            if path.is_file():
                path.replace(CACHE / path.relative_to(stage))
    print(f"Verified {len(entries)} game files.")


if __name__ == "__main__":
    main()
