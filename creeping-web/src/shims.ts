const g = globalThis as any;
g.global = g;
const noop = () => {};
const sink = { fd: 1, write: noop };
if (!g.process) {
  g.process = {
    env: {}, argv: [], cwd: () => '/', platform: 'browser',
    versions: { node: '14.0.0' }, version: 'v14.0.0',
    stdin: { fd: 0 }, stdout: sink, stderr: { fd: 2, write: noop },
    uptime: () => 0, exit: noop, on: noop, nextTick: (fn: any) => setTimeout(fn, 0),
  };
}
if (typeof g.Buffer === 'undefined') {
  class MiniBuffer extends Uint8Array {
    static from(v: any) { if (typeof v === 'string') return new TextEncoder().encode(v) as any; return new MiniBuffer(v); }
    static alloc(n: number) { return new MiniBuffer(n); }
    static isBuffer(x: any) { return x instanceof MiniBuffer; }
    toString() { return new TextDecoder().decode(this as any); }
  }
  g.Buffer = MiniBuffer;
}
