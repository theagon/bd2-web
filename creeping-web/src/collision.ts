import type { BarrierData } from './types';

const CELL = 6;

export class CollisionWorld {
  private tris: Float32Array;
  private normals: Float32Array;
  private minY: Float32Array;
  private maxY: Float32Array;
  private cells = new Map<string, number[]>();
  private stamps: Int32Array;
  private stamp = 0;
  private nearBuf: number[] = [];
  private barrierTris: { name: string; v: number[]; minx: number; maxx: number; minz: number; maxz: number; miny: number; maxy: number; ny: number }[] = [];
  private disabledBarriers = new Set<string>();

  get trisCount(): number { return this.tris.length / 9; }

  constructor(tris: Float32Array, barriers: Record<string, BarrierData>) {
    this.tris = tris;
    const n = tris.length / 9;
    this.normals = new Float32Array(n * 3);
    this.minY = new Float32Array(n);
    this.maxY = new Float32Array(n);
    this.stamps = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 9;
      const ax = tris[o], ay = tris[o + 1], az = tris[o + 2];
      const bx = tris[o + 3], by = tris[o + 4], bz = tris[o + 5];
      const cx = tris[o + 6], cy = tris[o + 7], cz = tris[o + 8];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      this.normals[i * 3] = nx; this.normals[i * 3 + 1] = ny; this.normals[i * 3 + 2] = nz;
      const y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      this.minY[i] = y0; this.maxY[i] = y1;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx);
      const z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      const cx0 = Math.floor(x0 / CELL), cx1 = Math.floor(x1 / CELL);
      const cz0 = Math.floor(z0 / CELL), cz1 = Math.floor(z1 / CELL);
      if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) > 400) {
        for (let gx = cx0; gx <= cx1; gx++) for (let gz = cz0; gz <= cz1; gz++) {
          const key = gx + ',' + gz;
          let arr = this.cells.get(key);
          if (!arr) { arr = []; this.cells.set(key, arr); }
          arr.push(i);
        }
      } else {
        for (let gx = cx0; gx <= cx1; gx++) for (let gz = cz0; gz <= cz1; gz++) {
          const key = gx + ',' + gz;
          let arr = this.cells.get(key);
          if (!arr) { arr = []; this.cells.set(key, arr); }
          arr.push(i);
        }
      }
    }
    for (const [name, b] of Object.entries(barriers)) {
      const pts = b.points;
      const height = 4.5;
      const segs = b.loop ? pts.length : pts.length - 1;
      for (let i = 0; i < segs; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const y0 = Math.min(p[1], q[1]) - 0.8, y1 = Math.max(p[1], q[1]) + height;
        const tri1 = [p[0], y0, p[2], q[0], y0, q[2], q[0], y1, q[2]];
        const tri2 = [p[0], y0, p[2], q[0], y1, q[2], p[0], y1, p[2]];
        for (const v of [tri1, tri2]) {
          const ux = v[3] - v[0], uz = v[5] - v[2];
          const wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2];
          const nx = -uz * wy, ny = uz * wx - ux * wz, nz = ux * wy;
          const l = Math.hypot(nx, ny, nz) || 1;
          this.barrierTris.push({
            name, v,
            minx: Math.min(v[0], v[3], v[6]) - 1, maxx: Math.max(v[0], v[3], v[6]) + 1,
            minz: Math.min(v[2], v[5], v[8]) - 1, maxz: Math.max(v[2], v[5], v[8]) + 1,
            miny: Math.min(v[1], v[4], v[7]), maxy: Math.max(v[1], v[4], v[7]),
            ny: Math.abs(ny / l),
          });
        }
      }
    }
  }

  setBarrier(name: string, enabled: boolean) {
    if (enabled) this.disabledBarriers.delete(name);
    else this.disabledBarriers.add(name);
  }

  private gather(x: number, z: number, r: number) {
    this.stamp++;
    const out = this.nearBuf;
    out.length = 0;
    const cx0 = Math.floor((x - r) / CELL), cx1 = Math.floor((x + r) / CELL);
    const cz0 = Math.floor((z - r) / CELL), cz1 = Math.floor((z + r) / CELL);
    for (let gx = cx0; gx <= cx1; gx++) for (let gz = cz0; gz <= cz1; gz++) {
      const arr = this.cells.get(gx + ',' + gz);
      if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const i = arr[k];
        if (this.stamps[i] === this.stamp) continue;
        this.stamps[i] = this.stamp;
        out.push(i);
      }
    }
    return out;
  }

  private pointInTriXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number) {
    const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
    const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
    const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
    const neg = d1 < 0 || d2 < 0 || d3 < 0;
    const pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  }

  findGround(x: number, z: number, radius: number, fromY: number, maxStepUp: number, maxDrop: number): number | null {
    const r = radius + 0.15;
    let best: number | null = null;
    const samples = [[0, 0], [r * 0.55, 0], [-r * 0.55, 0], [0, r * 0.55], [0, -r * 0.55]];
    const indices = this.gather(x, z, r + 1);
    for (const i of indices) {
      const ny = this.normals[i * 3 + 1];
      if (Math.abs(ny) < 0.45) continue;
      const o = i * 9;
      const ax = this.tris[o], ay = this.tris[o + 1], az = this.tris[o + 2];
      const bx = this.tris[o + 3], by = this.tris[o + 4], bz = this.tris[o + 5];
      const cx = this.tris[o + 6], cy = this.tris[o + 7], cz = this.tris[o + 8];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
      if (Math.abs(ny) < 1e-4) continue;
      for (const [ox, oz] of samples) {
        const px = x + ox, pz = z + oz;
        if (!this.pointInTriXZ(px, pz, ax, az, bx, bz, cx, cz)) continue;
        const y = ay - (nx * (px - ax) + nz * (pz - az)) / ny;
        if (y > fromY + maxStepUp) continue;
        if (y < fromY - maxDrop) continue;
        if (best === null || y > best) best = y;
      }
    }
    for (const b of this.barrierTris) {
      if (this.disabledBarriers.has(b.name)) continue;
      if (x < b.minx || x > b.maxx || z < b.minz || z > b.maxz) continue;
      if (fromY > b.maxy || fromY + 1.5 < b.miny) continue;
      if (b.ny > 0.55) {
        const v = b.v;
        if (!this.pointInTriXZ(x, z, v[0], v[2], v[3], v[5], v[6], v[8])) continue;
        const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2];
        const wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        if (Math.abs(ny) < 1e-4) continue;
        const y = v[1] - (nx * (x - v[0]) + nz * (z - v[2])) / ny;
        if (y <= fromY + maxStepUp && y >= fromY - maxDrop && (best === null || y > best)) best = y;
      }
    }
    return best;
  }

  resolveHorizontal(pos: { x: number; y: number; z: number }, radius: number, height: number, stepUp: number) {
    for (let pass = 0; pass < 3; pass++) {
      let pushed = false;
      const indices = this.gather(pos.x, pos.z, radius + 0.6);
      for (const i of indices) {
        if (Math.abs(this.normals[i * 3 + 1]) > 0.55) continue;
        if (this.maxY[i] <= pos.y + stepUp || this.minY[i] >= pos.y + height) continue;
        const o = i * 9;
        this.pushFromTri(pos, radius, this.tris[o], this.tris[o + 1], this.tris[o + 2], this.tris[o + 3], this.tris[o + 4], this.tris[o + 5], this.tris[o + 6], this.tris[o + 7], this.tris[o + 8]);
      }
      for (const b of this.barrierTris) {
        if (this.disabledBarriers.has(b.name)) continue;
        if (b.ny > 0.55) continue;
        if (pos.x < b.minx - radius || pos.x > b.maxx + radius || pos.z < b.minz - radius || pos.z > b.maxz + radius) continue;
        if (b.maxy <= pos.y + stepUp || b.miny >= pos.y + height) continue;
        const v = b.v;
        this.pushFromTri(pos, radius, v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8]);
      }
      if (!pushed) break;
    }
  }

  private pushFromTri(pos: { x: number; z: number }, radius: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
    const edges = [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]];
    let bestDist = Infinity, bestX = 0, bestZ = 0;
    for (const [x1, z1, x2, z2] of edges) {
      const dx = x2 - x1, dz = z2 - z1;
      const len2 = dx * dx + dz * dz;
      let t = len2 > 1e-9 ? ((pos.x - x1) * dx + (pos.z - z1) * dz) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const qx = x1 + dx * t, qz = z1 + dz * t;
      const d = Math.hypot(pos.x - qx, pos.z - qz);
      if (d < bestDist) { bestDist = d; bestX = qx; bestZ = qz; }
    }
    if (bestDist < radius) {
      let nx = pos.x - bestX, nz = pos.z - bestZ;
      let l = Math.hypot(nx, nz);
      if (l < 1e-5) {
        nx = -(bz - az); nz = bx - ax;
        l = Math.hypot(nx, nz) || 1;
      }
      const push = radius - bestDist + 0.001;
      pos.x += (nx / l) * push;
      pos.z += (nz / l) * push;
    }
  }

  move(pos: { x: number; y: number; z: number }, vx: number, vy: number, vz: number, dt: number, radius: number, height: number, grounded: boolean, jump: boolean, jumpSpeed: number, gravity: number) {
    if (this.tris.length === 0) {
      pos.x += vx * dt;
      pos.z += vz * dt;
      return { vy: 0, grounded: true };
    }
    const stepUp = grounded ? 0.55 : 0.12;
    const dx = vx * dt, dz = vz * dt;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
    for (let s = 0; s < steps; s++) {
      pos.x += dx / steps;
      pos.z += dz / steps;
      this.resolveHorizontal(pos, radius, height, stepUp);
    }
    let newVy = vy;
    let newGrounded = grounded;
    if (grounded) {
      if (jump) { newVy = jumpSpeed; newGrounded = false; }
    }
    if (newGrounded) {
      const g = this.findGround(pos.x, pos.z, radius, pos.y, 0.55, 0.75);
      if (g !== null) { pos.y = g; newVy = 0; }
      else { newGrounded = false; }
    }
    if (!newGrounded) {
      newVy -= gravity * dt;
      const prevY = pos.y;
      pos.y += newVy * dt;
      const drop = Math.max(0.25, Math.abs(newVy * dt) + 0.35);
      const g = this.findGround(pos.x, pos.z, radius, prevY, 0.1, drop);
      if (g !== null && newVy <= 0 && pos.y <= g + 0.05) {
        pos.y = g; newVy = 0; newGrounded = true;
      }
      if (pos.y < prevY - 0.1 && g === null && prevY > pos.y + 0.2) {
        const g2 = this.findGround(pos.x, pos.z, radius, pos.y, 0.6, 0.6);
        if (g2 !== null && g2 <= pos.y + 0.1) { pos.y = g2; newVy = 0; newGrounded = true; }
      }
    }
    return { vy: newVy, grounded: newGrounded };
  }
}
