"""Convert all Deluxe episodes and their sprites to browser assets."""
import json
import re
import sys
from pathlib import Path
from functools import cache

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'bd2-web-original'
sys.path.insert(0, str(SOURCE / 'tools'))
from bd2 import anim, elements, level

DATA = SOURCE / 'Data'
OUT = ROOT / 'web/public/game'
OUT.mkdir(parents=True, exist_ok=True)
paths = {p.relative_to(DATA).as_posix().lower(): p for p in DATA.rglob('*') if p.is_file()}


def resolve(name):
    return paths[name.replace('\\', '/').lower()]


@cache
def bitmap(name):
    pixels = np.array(Image.open(resolve(name)).convert('RGBA'))
    r, g, b = pixels[:, :, :3].transpose(2, 0, 1)
    pixels[(r >= 248) & (g < 8) & (b >= 248), 3] = 0
    return Image.fromarray(pixels)


textures = {}


def texture(lib, name):
    info = lib.get(name)
    key = info['image'].lower()
    if key not in textures:
        img = Image.open(resolve(key)).convert('RGBA')
        if info['has_alpha']:
            img.putalpha(Image.open(resolve(info['alpha_image'])).convert('L'))
        textures[key] = f'tile{len(textures)}'
        img.save(OUT / (textures[key] + '.png'))
    return textures[key]


def rgb(color):
    return [color[c] for c in 'rgb']


def export_episode(index, name):
    folder = 'Levels/' + name + '/'
    ini = resolve(folder + 'episode.ini').read_text('cp1251')
    def setting(key):
        return re.search(r'(?im)^' + key + r'\s*=\s*(.+)', ini)[1].strip()
    def pair(key):
        return list(map(int, setting(key).split(',')))

    lib = elements.library_for_level(str(DATA / 'Elements'), str(resolve(folder+'episode.ini')))
    opened, closed = setting('Gate Opened'), setting('Gate Closed')
    if name == 'Last1' and not lib.get(opened):
        opened, closed = 'Openwodgate0012', 'Openwodgate0000'
    rooms = {}
    for path in sorted(resolve(folder+'episode.ini').parent.iterdir()):
        match = re.fullmatch(r'level_(\d{3})_(\d{3})', path.name, re.I)
        if not match:
            continue
        x, y = map(int, match.groups())
        room = level.load_level_file(str(path))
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
            tile = texture(lib, obj['name'])
            kind = ''
            if obj['name'].lower() == opened.lower():
                kind = 'gate'
                tile = texture(lib, closed)
            elif obj['faith']:
                kind = 'faith'
            elif obj['breakable']:
                kind = 'break'
            layers.append([tile, obj['x'], obj['y'], obj['flip_x'], kind])
        for enemy in room['creatures']:
            enemy['type_name'] = enemy['type_name'].replace('\\', '_')
            enemies.add(enemy['type_name'])
        items.update(i['name'] for i in room['items'])
        head = room['header']
        rooms[str(x + y*80)] = dict(
            grid=rows, items=room['items'], enemies=room['creatures'],
            messages=room.get('messages', []), layers=layers,
            background=texture(lib, head['background']), ambient=rgb(head['ambient']),
            mode=head['light_mode'], lights=[[i['x'],i['y'],i['radius'],rgb(i['color'])]
                                             for i in room['lights']])
    x,y = pair('World start')
    assert str(x+y*80) in rooms
    points, portals, routes = {}, [], []
    for kind, body in re.findall(r'(?im)^\[(Waypoint|Teleport|Lift) \d+\]([^\[]*)', ini):
        fields = {k.strip().lower():int(v) for k,v in
                  re.findall(r'(?im)^([\w ]+)\s*=\s*(-?\d+)\s*$',body)}
        if kind.lower() == 'lift':
            routes.append([v for k,v in fields.items() if k.startswith('waypoint')])
            continue
        wx,wy,px,py = (fields[k] for k in ('worldx','worldy','positionx','positiony'))
        if kind.lower() == 'waypoint':
            points[fields['uin']] = [wx*800+px,wy*544+py]
        else:
            portals.append(dict(id=fields['uin'],room=wx+80*wy,x=px,y=py,
                                disabled=bool(fields.get('disabled')),dest=fields.get('dest',0),
                                kind=fields.get('activation type',0)))
    routes = [[points[i] for i in route if i in points] for route in routes]
    lift = setting('Lift name')
    bitmap('Lifts/'+lift+'.bmp').save(OUT / (lift+'.png'))
    payload = dict(name=name, rooms=rooms, start=x+y*80, player=pair('Player start'),
                   routes=[r for r in routes if r],lift=lift,portals=portals,
                   head=bool(int(setting('Check head'))), keys=int(setting('Main keys')),
                   opened=texture(lib, opened))
    (OUT / f'episode{index}.json').write_text(json.dumps(payload,separators=(',',':')), 'utf8')
    return dict(name=name, count=len(rooms))


clips = {}


def export_clips(name, source, actions=None):
    data = anim.parse_file(str(resolve(source)))
    folder = source.rsplit('/', 1)[0]
    width, height = data['params']['bitmap_size']
    frames = []
    timeline = {}
    for action in data['animations']:
        key = action['name'].lower()
        if actions and key not in actions:
            continue
        for direction in ('left', 'right'):
            seq = []
            for frame in action['frames']:
                entry = frame['by_direction'].get(direction)
                if not entry:
                    continue
                img = bitmap(folder + '/' + entry['file'])
                if entry['flip'] == 'x':
                    img = ImageOps.mirror(img)
                seq.append([len(frames), frame['delay_ms']])
                frames.append(img)
            if seq:
                timeline[key + direction] = seq
        if not actions and timeline:
            break
    assert frames, name
    sheet = Image.new('RGBA', (width * 10, height * ((len(frames)+9)//10)))
    for i, img in enumerate(frames):
        sheet.paste(img, (i % 10 * width, i // 10 * height))
    sheet.save(OUT / (name + '.png'))
    clips[name] = dict(width=width, height=height, timeline=timeline)


items = set()
enemies = set()
names = re.findall(r'\*PATH\s+(\S+)', resolve('Levels/Levels.txt').read_text('cp1251'))
episodes = [export_episode(i, name) for i, name in enumerate(names)]
assert len(episodes) == 26 and sum(e['count'] for e in episodes) == 2738

ini = resolve('Items/items.ini').read_text('cp1251')
files = dict(re.findall(r'\*ITEM\s+(\w+)\s*\{\s*\*ANIMATION_FILE\s+(\w+)', ini))
export_clips('charge','Weapon/Images/bt_charge.anm')
for name in sorted(items):
    export_clips(name, 'Items/' + files[name] + '.anm')
for name in sorted(enemies):
    path = name.replace('-bb-_','-bb-/')
    export_clips(name, f'Creatures/{path}/Creature.ini', {'stay1','stay0','go1','go0','strike1'})
for hero, icon in [('Dwarf1','bt_charge'),('Dwarf2','bt_axe')]:
    export_clips(hero, f'Creatures/{hero}/Creature.ini', {'stay1','go1','jump','fall','strike1'})
    bitmap(f'Weapon/Icons/{icon}.bmp').save(OUT / (hero+'Icon.png'))
bitmap('Panel/PanelSprites.bmp').crop((51,0,95,44)).save(OUT / 'select.png')
bitmap('Panel/Panel.bmp').save(OUT / 'panel.png')
bitmap('Panel/PanelSprites.bmp').crop((0, 0, 50, 41)).save(OUT / 'heart.png')
bitmap('Fonts/Digits.pcx').crop((0, 0, 100, 20)).save(OUT / 'digits.png')
(OUT / 'world.json').write_text(json.dumps(dict(episodes=episodes, clips=clips)), 'utf8')

for sound in ('Charge','Sabre'):
    filename = sound + '.ogg'
    (OUT / filename).write_bytes(resolve('Sound/Weapon/' + filename).read_bytes())
for sound in ('GoldenCoins','BlueGem','GreenGem','PurpleGem','RedGem','WhiteGem','KeyPickup','Bottle'):
    filename = sound + '.ogg'
    (OUT / filename).write_bytes(resolve('Sound/Items/' + filename).read_bytes())

for path in ('Pics/menu1.jpg','Sound/Level/Teleport.ogg','Fonts/zepplin.ttf'):
    (OUT / Path(path).name).write_bytes(resolve(path).read_bytes())
