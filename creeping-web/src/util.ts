export const BASE = (import.meta as any).env?.BASE_URL || './';

export function assetUrl(path: string): string {
  return BASE + path.replace(/^\/+/, '');
}

export async function fetchGzJson<T>(url: string): Promise<T> {
  const res = await fetch(assetUrl(url));
  if (!res.ok) throw new Error(`failed to load ${url}: ${res.status}`);
  if (url.endsWith('.gzdata')) {
    const stream = res.body!.pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    return JSON.parse(text) as T;
  }
  return res.json() as Promise<T>;
}

export async function fetchGzBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(assetUrl(url));
  if (!res.ok) throw new Error(`failed to load ${url}: ${res.status}`);
  if (url.endsWith('.gzdata')) {
    const stream = res.body!.pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  return res.arrayBuffer();
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function angleLerp(a: number, b: number, t: number): number {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx, dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}

export function decodeBase64Float32(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
