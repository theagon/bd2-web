#!/usr/bin/env python3
"""Convert the original Brave Dwarves data files into browser assets."""
import argparse
import json
import re
import shutil
import struct
import subprocess
from pathlib import Path

from PIL import Image

MAGENTA = (255, 0, 255)


def key_magenta(im):
    im = im.convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if r > 245 and g < 10 and b > 245:
                px[x, y] = (r, g, b, 0)
    return im


def convert_images(src, out):
    img_dir = out / 'img'
    img_dir.mkdir(parents=True, exist_ok=True)
    for path in sorted(src.rglob('*')):
        if path.suffix.lower() not in ('.pcx', '.tga'):
            continue
        rel = path.relative_to(src).with_suffix('.png').as_posix().lower()
        target = img_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            im = Image.open(path)
            im = key_magenta(im)
            im.save(target)
        except Exception as exc:
            print('image failed', path, exc)


def parse_level(path):
    d = path.read_bytes()
    w, h, third = struct.unpack_from('<III', d, 0)
    hdr = struct.unpack_from('<8I', d, 0x14c)
    num = int(path.stem[5:])
    cells = []
    for i in range(w * h):
        cells.append(list(struct.unpack_from('<6I', d, 0x800 + i * 24)))
    off = 0x800 + w * h * 24
    items = []
    for i in range(hdr[2]):
        t, x, y, p1, p2 = struct.unpack_from('<HHHHH', d, off + i * 10)
        items.append([t, x, y])
    off += hdr[2] * 10
    lifts = []
    for i in range(hdr[5]):
        k, x, y = struct.unpack_from('<HHH', d, off + i * 6)
        lifts.append([k, x, y])
    off += hdr[5] * 6
    monsters = []
    for i in range(hdr[6]):
        t, f, x, y = struct.unpack_from('<HHHH', d, off + i * 8)
        monsters.append([t, f, x, y])
    messages = []
    for i in range(5):
        raw = d[12 + i * 64:12 + (i + 1) * 64].split(b'\0', 1)[0]
        messages.append(raw.decode('cp1251', 'replace'))
    for c in cells:
        if c[3] >= 0x80000000:
            c[3] = -1
    return {
        'id': num,
        'w': w,
        'h': h,
        'third': third,
        'theme': hdr[7],
        'start': [hdr[0], hdr[1]],
        'hdr3': hdr[3],
        'hdr4': hdr[4],
        'messages': messages,
        'cells': cells,
        'items': items,
        'lifts': lifts,
        'monsters': monsters,
    }


def parse_anm(path):
    text = path.read_text(encoding='cp1251', errors='replace')
    frames = {}
    m = re.search(r'\*ALL_FRAMES\s*\{(.*?)\}', text, re.S)
    if m:
        for fm in re.finditer(r'\*FRAME\s+(\S+)\s+(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)', m.group(1)):
            frames[fm.group(1)] = [int(fm.group(i)) for i in range(2, 6)]
    anims = {}
    for am in re.finditer(r'\*ANIMATION\s+(\S+)\s*\{(.*?)\}', text, re.S):
        entries = []
        loop = False
        for line in am.group(2).splitlines():
            fm = re.search(r'\*FRAME\s+([^,]+?)\s*,\s*(\d+)', line)
            if fm:
                entries.append([fm.group(1).strip(), int(fm.group(2))])
            if '*LOOP' in line:
                loop = True
        anims[am.group(1)] = {'frames': entries, 'loop': loop}
    return {'frames': frames, 'animations': anims}


def convert_music(src, out):
    music_dir = out / 'audio' / 'music'
    music_dir.mkdir(parents=True, exist_ok=True)
    files = sorted(list((src / 'Music').glob('*.it')) + list((src / 'Music').glob('*.IT')))
    for path in files:
        target = music_dir / (path.stem.lower() + '.ogg')
        if target.exists() and target.stat().st_size > 0:
            continue
        cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(path),
               '-c:a', 'libvorbis', '-q:a', '5', str(target)]
        subprocess.run(cmd, check=True)
        print('music', target.name, target.stat().st_size)


def copy_sounds(src, out):
    sfx_dir = out / 'audio' / 'sfx'
    sfx_dir.mkdir(parents=True, exist_ok=True)
    for path in sorted((src / 'Sound').glob('*')):
        if path.suffix.lower() == '.wav':
            shutil.copyfile(path, sfx_dir / (path.stem.lower() + '.wav'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(Path(__file__).resolve().parents[3] / 'bd1-web-original' / 'Data'))
    ap.add_argument('--out', default=str(Path(__file__).resolve().parents[1] / 'web' / 'public' / 'game'))
    ap.add_argument('--skip-images', action='store_true')
    args = ap.parse_args()
    src = Path(args.src)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    if not args.skip_images:
        convert_images(src, out)

    levels_dir = out / 'levels'
    levels_dir.mkdir(exist_ok=True)
    manifest = []
    for path in sorted((src / 'Levels').glob('Level*.dat')):
        lv = parse_level(path)
        num = lv['id']
        (levels_dir / f'{num}.json').write_text(json.dumps(lv, separators=(',', ':')))
        manifest.append({'id': num, 'w': lv['w'], 'h': lv['h'], 'theme': lv['theme'], 'start': lv['start']})
    print('levels', len(manifest))

    anims = {}
    for path in sorted((src / 'Creatures').glob('*')):
        if path.suffix.lower() == '.anm':
            anims[path.stem.lower()] = parse_anm(path)
    (out / 'anims.json').write_text(json.dumps(anims))

    help_data = []
    for i in range(4):
        help_data.append((src / 'Help' / f'help{i}.txt').read_text(encoding='cp1251').replace('\r\n', '\n'))

    themes = {
        '1': {'name': 'Living quarters', 'tiles': 'img/blocks1.png', 'anim': 'img/animate1.png'},
        '2': {'name': 'Mines', 'tiles': 'img/blocks2.png', 'anim': 'img/animate2.png'},
        '3': {'name': 'Misterious forest', 'tiles': 'img/blocks3.png', 'anim': 'img/animate3.png'},
        '4': {'name': 'Inferno', 'tiles': 'img/blocks4.png', 'anim': 'img/animate4.png'},
        '5': {'name': 'Clay caves', 'tiles': 'img/blocks5.png', 'anim': 'img/animate5.png'},
    }
    fonts_dir = out / 'fonts'
    fonts_dir.mkdir(exist_ok=True)
    for name in ('AVGARDM.TTF', 'VIKINGN.TTF'):
        shutil.copyfile(src / name, fonts_dir / (name.lower()))

    convert_music(src, out)
    copy_sounds(src, out)
    world = {
        'levels': manifest,
        'themes': themes,
        'help': help_data,
        'anims': anims,
        'music': sorted(p.stem.lower() for p in (out / 'audio' / 'music').glob('*.ogg')),
        'sounds': sorted(p.stem.lower() for p in (out / 'audio' / 'sfx').glob('*.wav')),
        'fonts': ['avgardm', 'vikingn'],
    }
    (out / 'world.json').write_text(json.dumps(world))
    print('done')


if __name__ == '__main__':
    main()
