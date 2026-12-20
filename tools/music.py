"""Render one loop of each original module, checking the decoded PCM before encoding."""
import ctypes as c
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import re
import subprocess

out = Path('/music')
out.mkdir(exist_ok=True)
root = Path('/modules')
files = {p.name.lower(): p for p in root.iterdir()}
lib = c.CDLL('libopenmpt.so.0')
lib.openmpt_module_create_from_memory2.restype = c.c_void_p
lib.openmpt_module_read_interleaved_stereo.restype = c.c_size_t


def convert(entry):
    name, file = entry
    data = files[file.lower()].read_bytes()
    mod = c.c_void_p(lib.openmpt_module_create_from_memory2(
        data, c.c_size_t(len(data)), None, None, None, None, None, None, None))
    if not mod:
        raise ValueError(file)
    lib.openmpt_module_set_render_param(mod, 3, 2)
    lib.openmpt_module_ctl_set_text(mod, b'play.at_end', b'stop')
    pcm = (c.c_int16 * 16384)()
    frames = peak = 0
    with subprocess.Popen(['oggenc', '-Q', '-r', '-R', '44100', '-C', '2', '-q', '5',
                           '-o', str(out / (name.lower()+'.ogg')), '-'], stdin=subprocess.PIPE) as encoder:
        while True:
            n = lib.openmpt_module_read_interleaved_stereo(mod, 44100, 8192, pcm)
            if not n:
                break
            if peak < 512:
                peak = max(peak, max(pcm[:n*2]))
            frames += n
            encoder.stdin.write(bytes(pcm)[:n*4])
    lib.openmpt_module_destroy(mod)
    if encoder.returncode or peak < 512 or frames < 44100:
        raise ValueError((file, frames, peak))
    print(name, frames, peak, flush=True)


if __name__ == '__main__':
    entries = re.findall(r'\*MUSIC\s+(\w+)\s*\{\s*\*FILE\s+(\S+)', files['music.ini'].read_text('cp1251'), re.I)
    assert len(entries) == 20
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(convert, entries))
