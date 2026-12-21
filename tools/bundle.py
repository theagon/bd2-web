"""Create a self-hosting ZIP from committed sources plus the locked asset pack."""
import hashlib
from pathlib import Path
import subprocess
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
dist = root / '.local-dist'
dist.mkdir(exist_ok=True)
bundle = dist / 'bd2-web.zip'
tmp = bundle.with_suffix('.zip.tmp')
subprocess.run(['git', 'archive', '--format=zip', '--prefix=bd2-web/', '-o', tmp, 'HEAD'],
               check=True, cwd=root)
with ZipFile(tmp, 'a') as z:
    digest, filename = z.read('bd2-web/assets/SHA256SUMS').decode('ascii').split()
    if Path(filename).name != filename or not filename.startswith('bd2-assets-'):
        raise ValueError('Invalid asset filename')
    src = root / 'assets' / filename
    with src.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != digest:
            raise ValueError('Asset pack differs from the committed checksum')
    z.write(src, 'bd2-web/assets/' + filename)
tmp.replace(bundle)
print(bundle)
