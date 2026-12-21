"""Build the web asset package inside tools/assets.Dockerfile."""
import gzip
import hashlib
import json
import tarfile
from pathlib import Path

root = Path('/game')
files = sorted(p for p in root.rglob('*') if p.is_file())
for p in files:
    if p.is_symlink() or p.suffix not in {'.json', '.png', '.jpg', '.ogg', '.ttf'}:
        raise ValueError(f'Unexpected file: {p}')
world = json.loads((root / 'world.json').read_bytes())
for name, (digest, size) in world['assets'].items():
    data = (root / name).read_bytes()
    if len(data) != size or hashlib.sha256(data).hexdigest()[:16] != digest:
        raise ValueError(name)
if len(world['episodes']) != 26 or len(list((root / 'music').glob('*.ogg'))) != 20:
    raise ValueError('Incomplete episode or music collection')
for i in range(len(world['episodes'])):
    json.loads((root / f'episode{i}.json').read_bytes())

out = Path('/out')
out.mkdir()
archive = out / 'bd2-assets-v1.tar.gz'
with gzip.GzipFile(str(archive), 'wb', mtime=0) as stream, tarfile.open(fileobj=stream, mode='w|') as tar:
    for p in [Path('/ASSETS-LICENSE.md'), *files]:
        info = tarfile.TarInfo(p.relative_to('/').as_posix())
        info.size = p.stat().st_size
        with p.open('rb') as src:
            tar.addfile(info, src)
with archive.open('rb') as src:
    sha = hashlib.file_digest(src, 'sha256').hexdigest()
(out / 'SHA256SUMS').write_text(f'{sha}  {archive.name}\n', encoding='ascii')
with (out / 'ci.sha256').open('w', encoding='ascii', newline='\n') as manifest:
    for path in files:
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        manifest.write(f'{digest}  {path.relative_to(root).as_posix()}\n')
print(len(files), 'assets, SHA-256', sha)
