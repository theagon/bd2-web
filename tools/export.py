"""Convert all Deluxe episodes and their sprites to browser assets."""
import json
import hashlib
import random
import re
import struct
import sys
from pathlib import Path
from functools import cache

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'bd2-web-original'
sys.path.insert(0, str(SOURCE / 'tools'))
from bd2 import anim, elements, level, weapons

DATA = SOURCE / 'Data'
OUT = ROOT / 'web/public/game'
OUT.mkdir(parents=True, exist_ok=True)
paths = {p.relative_to(DATA).as_posix().lower(): p for p in DATA.rglob('*') if p.is_file()}


def resolve(name):
    return paths[name.replace('\\', '/').lower()]


@cache
def bitmap(name, black_key=False):
    pixels = np.array(Image.open(resolve(name)).convert('RGBA'))
    r, g, b = pixels[:, :, :3].transpose(2, 0, 1)
    if black_key:
        # The engine compares the color key after RGB565 conversion.
        pixels[(r < 8) & (g < 4) & (b < 8), 3] = 0
    else:
        pixels[(r >= 248) & (g < 4) & (b >= 248), 3] = 0
    return Image.fromarray(pixels)


textures = {}


@cache
def element_registry():
    groups = {}
    elements = {}
    for ini in sorted((DATA / 'Elements').glob('*.ini')):
        text = ini.read_text('cp1251')
        for match in re.finditer(r'\*GROUP\s+([^\r\n]+?)\s*\{(.*?)\}', text, re.S | re.I):
            name, body = match.group(1).strip(), match.group(2)
            path = re.search(r'\*PATH\s+([^\r\n]+)', body, re.I)
            groups[name.lower()] = path.group(1).strip() if path else ''
    for ini in sorted((DATA / 'Elements').glob('*.ini')):
        text = ini.read_text('cp1251')
        for match in re.finditer(r'\*ELEMENT\s+([^\r\n]+?)\s*\{(.*?)\}', text, re.S | re.I):
            name, body = match.group(1).strip(), match.group(2)
            belongs = re.search(r'\*BELONGS_TO_GROUP\s+([^\r\n]+)', body, re.I)
            if not belongs:
                continue
            group = groups.get(belongs.group(1).strip().lower())
            if group is None:
                continue
            base = f'Elements/{group}/{name}'
            key = (base + '.jpg').replace('\\', '/').lower()
            alpha = (base + 'a.jpg').replace('\\', '/').lower()
            elements[name.lower()] = dict(
                image=key,
                has_alpha=alpha in paths,
                alpha_image=alpha,
            )
    return elements


def element_info(name):
    info = element_registry().get(name.lower())
    if info and info['image'] in paths:
        return info
    return None


def element_available(name, lib):
    if element_info(name) is not None:
        return True
    if name.lower() in element_registry():
        return False
    return bool(lib.get(name))


def alpha_mask(path):
    return Image.open(resolve(path)).convert('RGB').getchannel('R')


def texture(lib, name):
    info = lib.get(name) or element_info(name)
    if not info:
        raise KeyError(name)
    key = info['image'].lower()
    if key not in textures:
        img = Image.open(resolve(key)).convert('RGBA')
        if info['has_alpha']:
            img.putalpha(alpha_mask(info['alpha_image']))
        textures[key] = f'tile{len(textures)}'
        img.save(OUT / (textures[key] + '.png'))
    return textures[key]


def rgb(color):
    return [color[c] for c in 'rgb']


SECRET_GEMS = ('GemWhite', 'GemRed', 'GemGreen', 'GemBlue', 'GemPurple')


@cache
def item_scores():
    scores = {}
    ini = resolve('Items/items.ini').read_text('cp1251')
    for name, block in re.findall(r'\*ITEM\s+(\w+)\s*\{([^}]+)\}', ini):
        match = re.search(r'\*SCORE\s+(\d+)', block, re.I)
        scores[name.lower()] = int(match.group(1)) if match else 0
    return scores


@cache
def gem_elements():
    elements = {}
    for ini in sorted((DATA / 'Elements').glob('*.ini')):
        text = ini.read_text('cp1251')
        groups = {}
        for match in re.finditer(r'\*GROUP\s+([^\r\n]+?)\s*\{(.*?)\}', text, re.S):
            name, body = match.group(1).strip(), match.group(2)
            path = re.search(r'\*PATH\s+([^\r\n]+)', body)
            groups[name.lower()] = (
                path.group(1).strip() if path else '',
                bool(re.search(r'\*GEM_INSIDE\b', body, re.I)),
            )
        for match in re.finditer(r'\*ELEMENT\s+([^\r\n]+?)\s*\{(.*?)\}', text, re.S):
            name, body = match.group(1).strip(), match.group(2)
            belongs = re.search(r'\*BELONGS_TO_GROUP\s+([^\r\n]+)', body)
            if not belongs:
                continue
            group = groups.get(belongs.group(1).strip().lower())
            if not group or not (
                group[1] or re.search(r'\*GEM_INSIDE\b', body, re.I)
            ):
                continue
            for ext in ('.jpg', '.bmp', '.png'):
                key = f'elements/{group[0]}/{name}{ext}'.lower().replace('\\', '/')
                if key in paths:
                    with Image.open(resolve(key)) as image:
                        elements[name.lower()] = image.size
                    break
    return elements


def level_elements(path):
    data = path.read_bytes()
    lights = struct.unpack_from('<I', data, 4)[0]
    count = struct.unpack_from('<I', data, 0x14)[0]
    offset = 0x58 + lights * 24
    for _ in range(count):
        name = data[offset:offset + 32].split(b'\0', 1)[0].decode('latin1')
        x, y, flags, _ = struct.unpack_from('<iiii', data, offset + 32)
        yield name, x, y, flags
        offset += 60


def level_lights(path):
    data = path.read_bytes()
    if data[:3] != b'LVL':
        raise ValueError(f'Not a LVL file: {path}')
    count = struct.unpack_from('<I', data, 4)[0]
    lights = []
    for i in range(count):
        color, x, y, radius, kind, color2 = struct.unpack_from('<IiiiiI', data, 0x58 + i * 24)
        channels = lambda c: [(c >> 16) & 255, (c >> 8) & 255, c & 255]
        lights.append([x, y, radius, channels(color), kind, channels(color2)])
    return lights


def level_sounds(path):
    data = path.read_bytes()
    if data[:3] != b'LVL':
        raise ValueError(f'Not a LVL file: {path}')
    lights = struct.unpack_from('<I', data, 0x04)[0]
    creatures = struct.unpack_from('<I', data, 0x10)[0]
    elements = struct.unpack_from('<I', data, 0x14)[0]
    items = struct.unpack_from('<I', data, 0x38)[0]
    objects = struct.unpack_from('<I', data, 0x3c)[0]
    link_count = struct.unpack_from('<I', data, 0x40)[0]
    offset = 0x58 + lights * 24 + elements * 60 + creatures * 10 + items * 26
    sounds = []
    for _ in range(objects):
        name = data[offset:offset + 64].split(b'\0', 1)[0].decode('latin1')
        x, y, param, a, b = struct.unpack_from('<hhHii', data, offset + 64)
        sounds.append([name, x, y, param, a, b])
        offset += 78
    links = []
    for _ in range(link_count):
        links.append(struct.unpack_from('<i', data, offset)[0])
        offset += 4
    if offset != len(data):
        raise ValueError(f'Parsed {offset} bytes of {len(data)}: {path}')
    return sounds, links


def parse_ini(path):
    sections = {}
    current = None
    for raw_line in path.read_text('cp1251').splitlines():
        line = raw_line.strip()
        if not line or line.startswith(';'):
            continue
        section = re.fullmatch(r'\[(.+)\]', line)
        if section:
            current = sections.setdefault(section[1].strip(), {})
            continue
        if current is None or '=' not in line:
            continue
        key, value = line.split('=', 1)
        current[key.strip()] = value.strip()
    return sections


def export_episode(index, name):
    title = episode_titles.get(('episode_' + name).lower(), name)
    folder = 'Levels/' + name + '/'
    ini = resolve(folder + 'episode.ini').read_text('cp1251')
    def setting(key):
        return re.search(r'(?im)^' + key + r'\s*=\s*(.+)', ini)[1].strip()
    def pair(key):
        return list(map(int, setting(key).split(',')))

    lib = elements.library_for_level(str(DATA / 'Elements'), str(resolve(folder+'episode.ini')))
    opened, closed = setting('Gate Opened'), setting('Gate Closed')
    rooms = {}
    secret_index = 0
    gems = gem_elements()
    gem_scores = item_scores()
    room_paths = []
    for path in resolve(folder+'episode.ini').parent.iterdir():
        match = re.fullmatch(r'level_(\d{3})_(\d{3})', path.name, re.I)
        if not match:
            continue
        x, y = map(int, match.groups())
        room_paths.append((y, x, path))
    for y, x, path in sorted(room_paths):
        room = level.load_level_file(str(path))
        sounds, links = level_sounds(path)
        hidden_items = []
        for element_name, element_x, element_y, flags in level_elements(path):
            if flags & 64:
                continue
            size = gems.get(element_name.lower())
            if not size:
                continue
            width, height = size
            left, top = element_x + 8, element_y + 8
            right, bottom = element_x + width - 16, element_y + height - 16
            if right <= left or bottom <= top:
                continue
            seed = int.from_bytes(
                hashlib.sha256(
                    f'{name}:{path.name}:{element_name}:{element_x}:{element_y}'.encode('utf8')
                ).digest()[:8],
                'big',
            )
            rng = random.Random(seed)
            gem = SECRET_GEMS[secret_index % len(SECRET_GEMS)]
            hidden_items.append(dict(
                name=gem,
                x=rng.randrange(left, right),
                y=rng.randrange(top, bottom),
                score=gem_scores[gem.lower()],
            ))
            secret_index += 1
        grid = elements.collision_grid(room, lib)
        rows = [''.join(elements.cell_char(c, grid['special'][j][i])
                        for i,c in enumerate(row)) for j,row in enumerate(grid['cells'])]
        placed, warnings = elements.place_elements(room, lib)
        if warnings:
            raise ValueError((path, warnings))
        layers = []
        for obj in placed:
            if not (obj['visible'] or obj['faith']):
                continue
            if not element_available(obj['name'], lib):
                continue
            tile = texture(lib, obj['name'])
            kind = ''
            if obj['name'].lower() == opened.lower():
                kind = 'gate'
                tile = texture(lib, closed)
            elif obj['faith']:
                kind = 'faith'
            elif obj['breakable']:
                kind = 'break'
            layer = [tile, obj['x'], obj['y'], obj['flip_x'], kind]
            if kind in ('faith','break'):
                layer.extend([obj['sx'],obj['sy'],5])
            element = obj.get('name', '')
            terrific = bool(obj.get('terrific'))
            if terrific or element.lower().startswith('cage'):
                while len(layer) < 8:
                    layer.append(None)
                layer.append(element or None)
                if terrific:
                    layer.append(True)
            layers.append(layer)
        for enemy in room['creatures']:
            enemy['type_name'] = enemy['type_name'].replace('\\', '_')
            enemies.add(enemy['type_name'])
        items.update(i['name'] for i in room['items'])
        head = room['header']
        data = dict(
            grid=rows, items=room['items'], enemies=room['creatures'],
            hazards={j*50+i:c['hostile'] for j,row in enumerate(grid['cells'])
                     for i,c in enumerate(row) if c['hostile']},
            water={j*50+i:c.get('water', 0) for j,row in enumerate(grid['cells'])
                   for i,c in enumerate(row) if c.get('water', 0)},
            messages=room.get('messages', []), layers=layers,
            background=texture(lib, head['background']), ambient=rgb(head['ambient']),
            clear=head['on_clear_event'],mode=head['light_mode'], lights=level_lights(path),
            sounds=sounds, links=links)
        if hidden_items:
            data['hiddenItems'] = hidden_items
        rooms[str(x + y*80)] = data
    x,y = pair('World start')
    assert str(x+y*80) in rooms
    points, portals, routes = {}, [], []
    for kind, body in re.findall(r'(?im)^\[(Waypoint|Teleport|Lift) \d+\]([^\[]*)', ini):
        fields = {k.strip().lower():int(v) for k,v in
                  re.findall(r'(?im)^([\w ]+)\s*=\s*(-?\d+)\s*$',body)}
        if kind.lower() == 'lift':
            routes.append([v for k,v in sorted(((k, v) for k, v in fields.items() if k.startswith('waypoint')), key=lambda item: int(item[0].split()[-1]))])
            continue
        wx,wy,px,py = (fields[k] for k in ('worldx','worldy','positionx','positiony'))
        if kind.lower() == 'waypoint':
            points[fields['uin']] = [wx*800+px,wy*544+py]
        else:
            portals.append(dict(id=fields['uin'],room=wx+80*wy,x=px,y=py,
                                disabled=fields.get('disabled',1) != 0,dest=fields.get('dest',0),
                                kind=fields.get('activation type',0)))
    routes = [[points[i] for i in route if i in points] for route in routes]
    lift = setting('Lift name')
    bitmap('Lifts/'+lift+'.bmp').save(OUT / (lift+'.png'))
    playlist = [(n.lower(),int(d)) for n,d in re.findall(r'\*TRACK\s+([\w]+)[, ]+(\d+)',
                resolve(folder+'music_list.ini').read_text('cp1251'), re.I)]
    hp = {k.strip().replace('\\','_'):int(v) for k,v in re.findall(r'(?m)^([^=\n]+)=\s*(\d+)',
          resolve(folder+'CreaturesHP.ini').read_text('cp1251'))}
    global_path = folder + 'global_sounds.ini'
    global_sounds = parse_ini(resolve(global_path)) if global_path.lower() in paths else {}
    payload = dict(name=name, title=title, playlist=playlist,hp=hp,rooms=rooms, start=x+y*80, player=pair('Player start'),
                   routes=[r for r in routes if r],lift=lift,portals=portals,
                   head=bool(int(setting('Check head'))), keys=int(setting('Main keys')),
                   opened=texture(lib, opened), globalSounds=global_sounds)
    (OUT / f'episode{index}.json').write_text(json.dumps(payload,separators=(',',':')), 'utf8')
    return dict(name=name, title=title, count=len(rooms))


clips = {}


BLACK_KEY_ANIMS = {'items/gempurple.anm', 'items/unknown.anm'}


def uses_black_key(source):
    if source.lower() in BLACK_KEY_ANIMS:
        return True
    raw = resolve(source).read_bytes()
    return bool(re.search(rb'(?im)^[ \t]*\*?COLORKEY[ \t]*[=:]?[ \t]*0[ \t]*\r?$', raw))


def clip_collision_size(source, bitmap_width, bitmap_height):
    text = resolve(source).read_text('cp1251', errors='ignore')
    params = re.search(r'\*PARAMS\b[^{]*\{(.*?)\}', text, re.S | re.I)
    width, height = 16, bitmap_height
    if params:
        body = params.group(1)
        match = re.search(r'(?im)^\s*\*WIDTH\s+(\d+)', body)
        if match:
            width = int(match.group(1))
        match = re.search(r'(?im)^\s*\*HEIGHT\s+(\d+)', body)
        if match:
            height = int(match.group(1))
    return width, height


def export_clips(name, source, actions=None):
    data = anim.parse_file(str(resolve(source)))
    black_key = uses_black_key(source)
    folder = source.rsplit('/', 1)[0]
    width, height = data['params']['bitmap_size']
    collision_width, collision_height = clip_collision_size(source, width, height)
    offset_x = data['params'].get('offset_x', 0)
    frames = []
    seen = {}
    timeline = {}
    for action in data['animations']:
        key = action['name'].lower()
        if actions and not any(key.startswith(prefix) for prefix in actions):
            continue
        for direction in ('left', 'right'):
            seq = []
            for frame in action['frames']:
                entry = frame['by_direction'].get(direction)
                if not entry and direction == 'right':
                    entry = frame['by_direction'].get('left')
                if not entry:
                    continue
                ident = (entry['file'],entry['flip'])
                if ident not in seen:
                    img = bitmap(folder + '/' + entry['file'], black_key)
                    if 'x' in entry['flip']:
                        img = ImageOps.mirror(img)
                    if 'y' in entry['flip']:
                        img = ImageOps.flip(img)
                    seen[ident] = len(frames)
                    frames.append(img)
                seq.append([seen[ident], frame['delay_ms'], frame['event'].lower()])
            if seq:
                timeline[key + direction] = seq
        if not actions and timeline:
            break
    assert frames, name
    sheet = Image.new('RGBA', (width * 10, height * ((len(frames)+9)//10)))
    for i, img in enumerate(frames):
        sheet.paste(img, (i % 10 * width, i // 10 * height))
    sheet.save(OUT / (name + '.png'))
    # One idle frame per guide, without fetching either shop animation sheet.
    if name in ('Dwarf1Shop', 'Dwarf2Shop'):
        pose = 'stayright' if name == 'Dwarf1Shop' else 'stayleft'
        frames[timeline[pose][0][0]].save(OUT / ('guide-' + pose + '.png'))
    clips[name] = dict(
        width=width,
        height=height,
        collisionWidth=collision_width,
        collisionHeight=collision_height,
        offsetX=offset_x,
        timeline=timeline,
    )


items = set()
enemies = set()
raw_strings = resolve('Texts/eng/str_eng.txt').read_text('utf-16')
strings = {
    key.strip(): value.strip().replace('\\n', '\n')
    for key, value in re.findall(r'^:>\s*([^=\r\n]+?)\s*=(.*)$', raw_strings, re.M)
}
episode_titles = {key.lower(): value for key, value in strings.items()}
names = re.findall(r'\*PATH\s+(\S+)', resolve('Levels/Levels.txt').read_text('cp1251'))
episodes = [export_episode(i, name) for i, name in enumerate(names)]
assert len(episodes) == 26 and sum(e['count'] for e in episodes) == 2738

ini = resolve('Items/items.ini').read_text('cp1251')
files = dict(re.findall(r'\*ITEM\s+(\w+)\s*\{\s*\*ANIMATION_FILE\s+(\w+)', ini))
item_meta = {}
for item_name, block in re.findall(r'\*ITEM\s+(\w+)\s*\{([^}]+)\}', ini):
    def item_number(key):
        match = re.search(r'\*' + key + r'\s+(\d+)', block, re.I)
        return int(match.group(1)) if match else 0
    item_meta[item_name.lower()] = dict(fly=item_number('FLY'), shine=item_number('SHINE'))
arsenal = {}
for name, data in weapons.load_weapons(str(DATA)).items():
    path = f'Weapon/Images/{name}.anm'
    script = anim.parse_file(str(resolve(path)))
    if script['animations']:
        export_clips(name,path,{'go'})
    arsenal[name] = dict(size=script['params']['bitmap_size'], levels=data['levels'])
    if f'weapon/icons/{name}.bmp' in paths:
        bitmap(f'Weapon/Icons/{name}.bmp').save(OUT / (name+'Icon.png'))
defaults = {k.replace('/','_'):v for k,v in weapons.load_default_weapons(str(DATA)).items()
            if 'dupes' not in k}
goods = []
for name,block in re.findall(r'\*PRODUCT\s+(\w+)\s*\{([^}]+)\}',resolve('Shop/Shop.ini').read_text('cp1251')):
    fields = dict(re.findall(r'\*(\w+)\s+([\w,]+)',block))
    icon = fields['IMAGE']+'.bmp'
    bitmap('Shop/'+icon).save(OUT/(name+'.png'))
    if 'TIME' in fields:
        bitmap('Shop/Icons/'+icon).save(OUT/(name+'Icon.png'))
    goods.append(dict(name=name,title=strings.get(name,name).strip(),price=int(fields['PRICE']),
                      quantity=int(fields.get('QUANTITY',1)),time=int(fields.get('TIME',0)),
                      hero=int(fields.get('WHO_CAN_BUY',0)),weapon=fields['BUY_EVENT'].partition(',')[2]))
for source in ('Shop/board.bmp','Shop/Shelf.bmp'):
    bitmap(source).save(OUT/(Path(source).stem+'.png'))
for name in ('Shop1','Shop2','boss_hp','boss_hpmax'):
    (OUT/(name+'.jpg')).write_bytes(resolve('Pics/'+name+'.jpg').read_bytes())
(OUT/'slot.jpg').write_bytes(resolve('Pics/Slot.jpg').read_bytes())
bitmap('Shop/SlotMachine/chain.bmp').save(OUT / 'chain.png')
for i in range(1, 7):
    bitmap(f'Shop/SlotMachine/pic0{i}.bmp').save(OUT / f'pic0{i}.png')
samples = {}
terrific_samples = []
sample_max_sources = {}
for ini in sorted((DATA / 'Sound').glob('*.ini')):
    group = ini.stem
    for name, body in re.findall(r'\*SOUND\s+(\w+)\s*\{(.*?)\}', ini.read_text('cp1251'), re.S):
        file = re.search(r'\*FILE\s+([^\s]+)', body)
        if not file:
            continue
        key = (group + '.' + name).lower()
        if key in samples:
            continue
        samples[key] = key + '.ogg'
        (OUT / samples[key]).write_bytes(resolve('Sound/' + file.group(1)).read_bytes())
        if re.search(r'\*TERRIFIC\b', body, re.I):
            terrific_samples.append(key)
        limit = re.search(r'\*MAX_SOURCES\s+(\d+)', body, re.I)
        if limit:
            sample_max_sources[key] = int(limit.group(1))
for name in sorted(items):
    # Teleport's help page uses both the gameplay GO animation and GO_HELP.
    export_clips(name, 'Items/' + files[name] + '.anm', {'go'} if name == 'Teleport' else None)
for name in sorted(enemies | {'Helicopter'}):
    path = name.replace('-bb-_','-bb-/')
    export_clips(name, f'Creatures/{path}/Creature.ini', {'stay','go','strike','jump','fall','block','bonus','wait','rise','attack','explode','eye','empty','hang','down','hide'})
for hero, icon in [('Dwarf1','bt_charge'),('Dwarf2','bt_axe')]:
    export_clips(hero+'Shop',f'Creatures/{hero}/InShop.ini',{'stay','go'})
    export_clips(hero, f'Creatures/{hero}/Creature.ini', {'stay1','bonus','go','jump','fall','strike'})
    bitmap(f'Weapon/Icons/{icon}.bmp').save(OUT / (hero+'Icon.png'))
export_clips('Trader','Creatures/Vivarus/Creature.ini',{'stay','ask'})
export_clips('TraderLeft','Creatures/Vivarus/CreatureLeft.ini',{'stay','ask'})
bitmap('Panel/PanelSprites.bmp').crop((51,0,95,44)).save(OUT / 'select.png')
bitmap('Panel/Panel.bmp').save(OUT / 'panel.png')
bitmap('Map/message.bmp').save(OUT / 'message.png')
# Sprites/sprites.frm: message rectsx = 0,0,48,50
bitmap('Sprites/sprites.bmp').crop((0, 0, 48, 50)).save(OUT / 'scroll.png')
bitmap('particles.pcx').save(OUT/'particles.png')
bitmap('Stars.bmp').save(OUT/'stars.png')
bitmap('D3D/Corona32.bmp').save(OUT/'corona.png')
for size,x,y in [(64,0,0),(32,384,0),(16,384,32)]:
    bitmap('Explode.pcx').crop((x,y,x+6*size,y+size)).save(OUT/f'explode{size}.png')
bitmap('Panel/PanelSprites.bmp').crop((0, 0, 50, 41)).save(OUT / 'heart.png')
bitmap('Fonts/Digits.pcx').crop((0, 0, 100, 20)).save(OUT / 'digits.png')
bitmap('Fonts/Digits.pcx').crop((0, 40, 100, 60)).save(OUT / 'digitsRed.png')
bitmap('Fonts/Digits.pcx').crop((0,60,80,71)).save(OUT / 'smallDigits.png')
(OUT / 'world.json').write_text(json.dumps(dict(
            menuPlaylist=[(n.lower(),int(d)) for n,d in re.findall(
                r'\*TRACK\s+([\w]+)[, ]+(\d+)', resolve('music_list.ini').read_text('cp1251'), re.I)],
            episodes=episodes,clips=clips,goods=goods,items=item_meta,
            arsenal=arsenal,defaults=defaults,samples=samples,
            terrificSamples=terrific_samples,
            sampleMaxSources=sample_max_sources,
            strings=strings)), 'utf8')

for sound in ('Charge','Sabre'):
    filename = sound + '.ogg'
    (OUT / filename).write_bytes(resolve('Sound/Weapon/' + filename).read_bytes())
for sound in ('GoldenCoins','BlueGem','GreenGem','PurpleGem','RedGem','WhiteGem','KeyPickup','Bottle'):
    filename = sound + '.ogg'
    (OUT / filename).write_bytes(resolve('Sound/Items/' + filename).read_bytes())

for path in ('Pics/title1.jpg','Pics/menu1.jpg','Sound/Level/Teleport.ogg','Fonts/zepplin.ttf'):
    (OUT / Path(path).name).write_bytes(resolve(path).read_bytes())

# Per-file versions keep unchanged art reusable across deployments.
manifest = OUT / 'world.json'
world = json.loads(manifest.read_text('utf8'))
world['assets'] = {
    p.name: [hashlib.sha256(p.read_bytes()).hexdigest()[:16], p.stat().st_size]
    for p in sorted(OUT.iterdir()) if p.suffix in ('.png','.jpg','.ogg','.ttf')
}
manifest.write_text(json.dumps(world, separators=(',',':')), 'utf8')
