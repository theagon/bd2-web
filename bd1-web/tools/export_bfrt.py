#!/usr/bin/env python3
import argparse
import json
import re
import shutil
import struct
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw


def key_magenta(im):
    im = im.convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if r > 245 and g < 12 and b > 245:
                px[x, y] = (r, g, b, 0)
    return im


def save_image(src, target, resize=None):
    target.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(src)
    if im.format == 'JPEG':
        im = im.convert('RGB')
    else:
        im = key_magenta(im)
    if resize:
        im = im.resize(resize, Image.LANCZOS)
    im.save(target)
    return im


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


def parse_creature(path):
    text = path.read_text(encoding='cp1251', errors='replace')
    params = re.search(r'\*PARAMS\s*\{(.*?)\}', text, re.S)
    size = re.search(r'\*BITMAP_SIZE\s+(\d+)\s*,\s*(\d+)', params.group(1) if params else text)
    surfaces = {}
    for sm in re.finditer(r'\*SURFACE\s+(\S+)\s*\{(.*?)\}', text, re.S):
        files = []
        for fm in re.finditer(r'\*FILES\s+([^\n]*)', sm.group(2)):
            for name in fm.group(1).split(','):
                name = name.strip().lower()
                if name:
                    files.append(name)
        surfaces[sm.group(1).upper()] = files
    anims = {}
    for am in re.finditer(r'\*ANIMATION\s+(\S+)\s*\{(.*?)\}', text, re.S):
        frames = []
        for fm in re.finditer(r'\*FRAME\s+(\w+)\s*,\s*(\d+)', am.group(2)):
            files = surfaces.get(fm.group(1).upper(), [])
            idx = int(fm.group(2))
            if 0 <= idx < len(files):
                frames.append(files[idx])
        if frames:
            anims[am.group(1).upper()] = frames
    return {
        'fw': int(size.group(1)),
        'fh': int(size.group(2)),
        'surfaces': surfaces,
        'anims': anims,
    }


def creature_files(directory):
    files = {}
    for p in directory.glob('*.bmp'):
        files[p.stem.lower()] = p
    return files


def write_sheet(directory, files, sequence, fw, fh, target):
    cols = min(8, max(1, len(sequence)))
    rows = (len(sequence) + cols - 1) // cols
    sheet = Image.new('RGBA', (cols * fw, rows * fh), (0, 0, 0, 0))
    for i, name in enumerate(sequence):
        src = files.get(name)
        if not src:
            continue
        im = key_magenta(Image.open(src))
        if im.size != (fw, fh):
            im = im.resize((fw, fh))
        sheet.paste(im, ((i % cols) * fw, (i // cols) * fh), im)
    target.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(target)
    return {'fw': fw, 'fh': fh, 'cols': cols, 'rows': rows, 'count': len(sequence)}


def export_creatures(src, out, world):
    enemy_map = {
        'worm': ('Worm', 'GO'),
        'bat': ('Bat', 'GO'),
        'skel': ('Skel', 'GO'),
        'minoskel': ('Minoskel', 'GO'),
        'crawler': ('Crawler', 'GO'),
        'boss_spider': ('boss_spider', 'GO'),
        'boss_worm': ('Boss_worm', 'GO'),
        'boss_mino': ('boss_mino', 'GO'),
        'fire_elemental': ('fire_elemental', 'GO'),
        'lich': ('lich', 'GO'),
    }
    sheets = {}
    for key, (folder, anim) in enemy_map.items():
        directory = src / 'Creatures' / folder
        info = parse_creature(directory / 'creature.ini')
        files = creature_files(directory)
        anims = info['anims']
        sequence = anims.get(anim) or anims.get('STAY') or next(iter(anims.values()))
        sheets[key] = write_sheet(directory, files, sequence, info['fw'], info['fh'], out / 'img' / 'creatures' / f'{key}.png')
    heroes = {}
    hero_map = {'1': ('Gnome1', {'idle': ['STAY'], 'walk': ['GO'], 'climb': ['LADDER_UP', 'LADDER_DOWN', 'CLIMB'], 'jump': ['FALL', 'JUMP'], 'fire': ['FIRE', 'HIT']}),
                '2': ('Gnome2', {'idle': ['STAY'], 'walk': ['GO'], 'climb': ['LADDER_UP', 'LADDER_DOWN', 'CLIMB'], 'jump': ['FALL', 'JUMP'], 'fire': ['FIRE', 'HIT']})}
    for hero, (folder, anim_map) in hero_map.items():
        directory = src / 'Creatures' / folder
        info = parse_creature(directory / 'creature.ini')
        files = creature_files(directory)
        anims = info['anims']
        order = []
        index = {}
        refs = {}
        for state, names in anim_map.items():
            seq = []
            for name in names:
                frames = anims.get(name)
                if frames:
                    seq = frames
                    break
            ids = []
            for name in seq:
                if name not in index:
                    index[name] = len(order)
                    order.append(name)
                ids.append(index[name])
            refs[state] = ids
        tex = 'gnome1' if hero == '1' else 'gnome2'
        sheets[tex] = write_sheet(directory, files, order, info['fw'], info['fh'], out / 'img' / 'creatures' / f'{tex}.png')
        heroes[hero] = {'texture': tex, 'anims': refs}
    world['sheets'] = sheets
    world['heroes'] = heroes


def convert_music(src, out):
    music_dir = out / 'audio' / 'music'
    music_dir.mkdir(parents=True, exist_ok=True)
    for path in sorted((src / 'Music').glob('*.mo3')):
        target = music_dir / (path.stem.lower() + '.ogg')
        if target.exists() and target.stat().st_size > 0:
            continue
        cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(path),
               '-c:a', 'libvorbis', '-q:a', '4', str(target)]
        subprocess.run(cmd, check=True)
        print('music', target.name, target.stat().st_size)


def copy_sounds(src, out):
    sfx_dir = out / 'audio' / 'sfx'
    sfx_dir.mkdir(parents=True, exist_ok=True)
    for path in sorted((src / 'Sound').glob('*.ogg')):
        shutil.copyfile(path, sfx_dir / (path.stem.lower() + '.ogg'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(Path(__file__).resolve().parents[3] / 'bfrt-web-original' / 'Data'))
    ap.add_argument('--out', default=str(Path(__file__).resolve().parents[1] / 'web' / 'public' / 'game-bfrt'))
    ap.add_argument('--skip-images', action='store_true')
    ap.add_argument('--skip-music', action='store_true')
    args = ap.parse_args()
    src = Path(args.src)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    if not args.skip_images:
        for path in sorted(src.glob('*.pcx')):
            save_image(path, out / 'img' / (path.stem.lower() + '.png'))
        save_image(src / 'Pics' / 'title.jpg', out / 'img' / 'front.png')
        save_image(src / 'Pics' / 'menu.jpg', out / 'img' / 'menu' / 'menu.png')
        save_image(src / 'Pics' / 'Scores.jpg', out / 'img' / 'scores.png')
        save_image(src / 'Pics' / 'select1.bmp', out / 'img' / 'menu' / 'select1.png')
        save_image(src / 'Pics' / 'select2.bmp', out / 'img' / 'menu' / 'select2.png')
        save_image(src / 'Pics' / 'end1.jpg', out / 'img' / 'ending.png')
        for i in range(5):
            save_image(src / 'Help' / f'help{i}.pcx', out / 'img' / 'help' / f'help{i}.png')
        sel1 = Image.open(out / 'img' / 'menu' / 'select1.png').convert('RGBA')
        sel2 = Image.open(out / 'img' / 'menu' / 'select2.png').convert('RGBA')
        (out / 'img' / 'heads').mkdir(parents=True, exist_ok=True)
        mask = Image.new('L', (64, 64), 0)
        ImageDraw.Draw(mask).ellipse((2, 2, 61, 61), fill=255)
        for name, im, box in [('head1', sel2, (215, 64, 343, 192)), ('head2', sel1, (26, 64, 154, 192))]:
            head = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
            head.paste(im.crop(box).resize((64, 64), Image.LANCZOS), (0, 0), mask)
            head.save(out / 'img' / 'heads' / f'{name}.png')

    levels_dir = out / 'levels'
    levels_dir.mkdir(exist_ok=True)
    manifest = []
    for path in sorted((src / 'Levels').glob('Level*.dat')):
        lv = parse_level(path)
        num = lv['id']
        (levels_dir / f'{num}.json').write_text(json.dumps(lv, separators=(',', ':')))
        manifest.append({'id': num, 'w': lv['w'], 'h': lv['h'], 'theme': lv['theme'], 'start': lv['start']})
    print('levels', len(manifest))

    help_data = []
    for i in range(5):
        raw = (src / 'Help' / f'help{i}.txt').read_bytes().decode('utf-16')
        help_data.append(raw.replace('\r\n', '\n'))

    world = {
        'variant': 'bfrt',
        'maxLevel': 100,
        'saveKey': 'bfrt.save',
        'soundExt': '.ogg',
        'levels': manifest,
        'themes': {
            '1': {'name': 'Living quarters', 'tiles': 'img/blocks1.png', 'anim': 'img/animate1.png'},
            '2': {'name': 'Mines', 'tiles': 'img/blocks2.png', 'anim': 'img/animate2.png'},
            '3': {'name': 'Misterious forest', 'tiles': 'img/blocks3.png', 'anim': 'img/animate3.png'},
            '4': {'name': 'Inferno', 'tiles': 'img/blocks4.png', 'anim': 'img/animate4.png'},
            '5': {'name': 'Clay caves', 'tiles': 'img/blocks5.png', 'anim': 'img/animate5.png'},
        },
        'help': help_data,
        'anims': {},
        'music': [],
        'sounds': [],
        'fonts': ['zepplin', 'tahoma'],
    }
    if not args.skip_images:
        export_creatures(src, out, world)
    if not args.skip_music:
        convert_music(src, out)
    copy_sounds(src, out)
    world['music'] = sorted(p.stem.lower() for p in (out / 'audio' / 'music').glob('*.ogg'))
    world['sounds'] = sorted(p.stem.lower() for p in (out / 'audio' / 'sfx').glob('*.ogg'))
    if not world.get('sheets'):
        prev = out / 'world.json'
        if prev.exists():
            old = json.loads(prev.read_text())
            world['sheets'] = old.get('sheets', {})
            world['heroes'] = old.get('heroes', {})
    (out / 'world.json').write_text(json.dumps(world))
    (out / 'anims.json').write_text('{}')
    print('done')


if __name__ == '__main__':
    main()
