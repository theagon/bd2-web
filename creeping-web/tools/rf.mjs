// Reader for "GameOverGames' Resource File" archives (.dat) used by Brave Dwarves: Creeping Shadows.
// Format (little-endian), verified against all six original archives:
//   0x00  char[32]  "GameOverGames' Resource File\0\0\0\0"
//   0x20  u32       version (0x01000003)
//   0x24  u16       0
//   0x26  u16       record count
//   0x28  u16       0
//   0x2a  char[214] cp1251 archive title, NUL padded
//   0x100 records, chained by "next":
//     +0  u32 f0, +4 u32 f1 (record tag, constant per archive build)
//     +8  u32 nameOffset (recordStart + 30)
//     +12 u32 0
//     +16 u32 nextRecordOffset (0 on the last record)
//     +20 u32 contentSize - 1  (= next - contentStart, or fileSize - contentStart on the last record)
//     +24 u32 same as +20
//     +28 u16 0
//     +30 char[] NUL-terminated path (cp1251, backslash separators), then raw content
import fs from 'node:fs';

export const MAGIC = "GameOverGames' Resource File";

export function parseArchive(file) {
  const fd = fs.openSync(file, 'r');
  const size = fs.fstatSync(fd).size;
  const hdr = Buffer.alloc(0x100);
  fs.readSync(fd, hdr, 0, 0x100, 0);
  if (hdr.toString('latin1', 0, 28) !== MAGIC) { fs.closeSync(fd); throw new Error(`${file}: not a GameOverGames resource file`); }
  const count = hdr.readUInt16LE(0x26);
  const title = new TextDecoder('windows-1251').decode(hdr.subarray(0x2a, 0x100)).replace(/\0.*$/, '');
  const hb = Buffer.alloc(30), nb = Buffer.alloc(1024);
  const entries = [];
  let rec = 0x100;
  for (let i = 0; i < count; i++) {
    if (rec + 30 > size) throw new Error(`${file}: record ${i} out of range`);
    fs.readSync(fd, hb, 0, 30, rec);
    const nameOff = hb.readUInt32LE(8), next = hb.readUInt32LE(16), sz = hb.readUInt32LE(20);
    if (nameOff !== rec + 30) throw new Error(`${file}: record ${i} at ${rec} has name offset ${nameOff}`);
    const n = fs.readSync(fd, nb, 0, nb.length, nameOff);
    let e = nb.indexOf(0); if (e < 0 || e >= n) throw new Error(`${file}: unterminated name at ${nameOff}`);
    const path = new TextDecoder('windows-1251').decode(nb.subarray(0, e));
    const dataStart = nameOff + e + 1;
    const dataEnd = next || size;
    if (dataEnd < dataStart) throw new Error(`${file}: bad size for ${path}`);
    entries.push({ path, rec, dataStart, size: dataEnd - dataStart, next });
    if (!next) break;
    rec = next;
  }
  fs.closeSync(fd);
  return { count, title, entries, size };
}

export function readEntry(fd, entry) {
  const b = Buffer.alloc(entry.size);
  fs.readSync(fd, b, 0, entry.size, entry.dataStart);
  return b;
}

// Convenience: stream every entry of an archive.
export function* entries(file) {
  const a = parseArchive(file);
  const fd = fs.openSync(file, 'r');
  try { for (const e of a.entries) yield { ...e, data: readEntry(fd, e) }; } finally { fs.closeSync(fd); }
}
