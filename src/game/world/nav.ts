import type { Rng } from "../core/math";
import { NAV_PASS, type Collision } from "./collision";

const CELL = 0.5;
const HALF = 122;
const W = (HALF * 2) / CELL;
const AGENT = 0.21;
/** ضمن هذه المسافة من عائق تُعد الخلية ضيقة، فلا يُختصر المسار عبرها. */
const TIGHT = 0.37;
const CLIMB = 0.5;

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * شبكة ملاحة متعددة الطبقات (مكافئ NavigationMesh): كل عمود قد يحوي عدة أسطح،
 * فتعمل المسارات داخل البيوت وعلى الدرج والأسطح كما تعمل في الأزقة.
 */
export class Nav {
  private head = new Int32Array(W * W).fill(-1);
  private next: Int32Array;
  private ys: Float32Array;
  private cols: Int32Array;
  private pen: Uint8Array;
  private tight: Uint8Array;
  n = 0;

  private gs: Float32Array;
  private from: Int32Array;
  private stamp: Uint32Array;
  private closed: Uint32Array;
  private tick = 0;
  private heap: Int32Array;
  private keys: Float32Array;
  private hn = 0;

  constructor(col: Collision) {
    const cap = W * W + 90000;
    this.next = new Int32Array(cap);
    this.ys = new Float32Array(cap);
    this.cols = new Int32Array(cap);
    const tight = new Uint8Array(cap);

    // لكل عمود: [أسفل، أعلى، 1 إن كان العائق يمنع المشي أو 0 إن كان قريباً فقط]
    const blk = new Map<number, number[]>();
    const cov = new Map<number, number[]>();
    for (const g of col.groups) {
      for (const b of g.solids) {
        if (b.flags & NAV_PASS) continue;
        const x0 = b.x0 - TIGHT;
        const x1 = b.x1 + TIGHT;
        const z0 = b.z0 - TIGHT;
        const z1 = b.z1 + TIGHT;
        let wx0 = 1e9;
        let wx1 = -1e9;
        let wz0 = 1e9;
        let wz1 = -1e9;
        for (const lx of [x0, x1])
          for (const lz of [z0, z1]) {
            const wx = g.x + lx * g.c + lz * g.s;
            const wz = g.z - lx * g.s + lz * g.c;
            if (wx < wx0) wx0 = wx;
            if (wx > wx1) wx1 = wx;
            if (wz < wz0) wz0 = wz;
            if (wz > wz1) wz1 = wz;
          }
        const i0 = Math.max(0, Math.floor((wx0 + HALF) / CELL));
        const i1 = Math.min(W - 1, Math.floor((wx1 + HALF) / CELL));
        const j0 = Math.max(0, Math.floor((wz0 + HALF) / CELL));
        const j1 = Math.min(W - 1, Math.floor((wz1 + HALF) / CELL));
        const lo = g.y + b.y0;
        const hi = g.y + b.y1;
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const dx = (i + 0.5) * CELL - HALF - g.x;
            const dz = (j + 0.5) * CELL - HALF - g.z;
            const lx = dx * g.c - dz * g.s;
            const lz = dx * g.s + dz * g.c;
            if (lx < x0 || lx > x1 || lz < z0 || lz > z1) continue;
            const k = j * W + i;
            let l = blk.get(k);
            if (!l) blk.set(k, (l = []));
            const core = lx > b.x0 - AGENT && lx < b.x1 + AGENT && lz > b.z0 - AGENT && lz < b.z1 + AGENT;
            l.push(lo, hi, core ? 1 : 0);
            if (lx >= b.x0 && lx <= b.x1 && lz >= b.z0 && lz <= b.z1) {
              let c = cov.get(k);
              if (!c) cov.set(k, (c = []));
              c.push(hi);
            }
          }
      }
    }

    const t = col.terrain;
    const cand: number[] = [];
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        const x = (i + 0.5) * CELL - HALF;
        const z = (j + 0.5) * CELL - HALF;
        const ty = t.height(x, z);
        const bl = blk.get(k);
        cand.length = 0;
        const gx = t.height(x + 0.4, z) - t.height(x - 0.4, z);
        const gz = t.height(x, z + 0.4) - t.height(x, z - 0.4);
        if (gx * gx + gz * gz < 0.72) cand.push(ty);
        const cv = cov.get(k);
        if (cv) for (const y of cv) if (y > ty - 0.05) cand.push(y);
        for (let a = 0; a < cand.length; a++) {
          const y = cand[a];
          let ok = true;
          let near = 0;
          if (bl) {
            for (let q = 0; q < bl.length; q += 3) {
              if (bl[q + 1] > y + 0.56 && bl[q] < y + 1.68) {
                if (bl[q + 2]) {
                  ok = false;
                  break;
                }
                near = 1;
              }
            }
          }
          if (ok) for (let q = 0; q < cand.length; q++) if (q !== a && cand[q] > y + 0.001 && cand[q] < y + 0.56) ok = false;
          if (ok) for (let q = 0; q < a; q++) if (Math.abs(cand[q] - y) < 0.001) ok = false;
          if (!ok || this.n >= cap) continue;
          const id = this.n++;
          this.ys[id] = y;
          this.cols[id] = k;
          tight[id] = near;
          this.next[id] = this.head[k];
          this.head[k] = id;
        }
      }
    this.ys = this.ys.slice(0, this.n);
    this.cols = this.cols.slice(0, this.n);
    this.next = this.next.slice(0, this.n);
    this.tight = tight.slice(0, this.n);
    this.pen = new Uint8Array(this.n).fill(255);
    this.gs = new Float32Array(this.n);
    this.from = new Int32Array(this.n);
    this.stamp = new Uint32Array(this.n);
    this.closed = new Uint32Array(this.n);
    this.heap = new Int32Array(60000);
    this.keys = new Float32Array(60000);
  }

  nx(id: number): number {
    return ((this.cols[id] % W) + 0.5) * CELL - HALF;
  }
  nz(id: number): number {
    return (Math.floor(this.cols[id] / W) + 0.5) * CELL - HALF;
  }
  ny(id: number): number {
    return this.ys[id];
  }

  private at(i: number, j: number, y: number, tol: number): number {
    if (i < 0 || j < 0 || i >= W || j >= W) return -1;
    let best = -1;
    let bd = tol;
    for (let n = this.head[j * W + i]; n >= 0; n = this.next[n]) {
      const d = Math.abs(this.ys[n] - y);
      if (d <= bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /** جار في الاتجاه d أو -1. */
  private step(id: number, d: number): number {
    const k = this.cols[id];
    const i = k % W;
    const j = (k - i) / W;
    const y = this.ys[id];
    const n = this.at(i + DX[d], j + DZ[d], y, CLIMB);
    if (n < 0) return -1;
    if (d > 3 && (this.at(i + DX[d], j, y, CLIMB) < 0 || this.at(i, j + DZ[d], y, CLIMB) < 0)) return -1;
    return n;
  }

  /** كلفة إضافية قرب الجدران حتى تمشي الشخصيات في منتصف الأزقة. */
  private penalty(id: number): number {
    let p = this.pen[id];
    if (p === 255) {
      p = this.tight[id] * 3;
      for (let d = 0; d < 8; d++) if (this.step(id, d) < 0) p += d < 4 ? 2 : 1;
      this.pen[id] = p;
    }
    return p;
  }

  nearest(x: number, y: number, z: number, reach = 3): number {
    const ci = Math.floor((x + HALF) / CELL);
    const cj = Math.floor((z + HALF) / CELL);
    const R = Math.ceil(reach / CELL);
    let best = -1;
    let bd = 1e9;
    for (let r = 0; r <= R; r++) {
      for (let j = cj - r; j <= cj + r; j++)
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= W || j >= W) continue;
          for (let n = this.head[j * W + i]; n >= 0; n = this.next[n]) {
            const dy = this.ys[n] - y;
            const d = r * r * CELL * CELL + dy * dy * 4;
            if (d < bd) {
              bd = d;
              best = n;
            }
          }
        }
      if (best >= 0 && bd < (r + 1) * (r + 1) * CELL * CELL) break;
    }
    return best;
  }

  /** نقطة عشوائية قابلة للمشي قرب موضع. */
  random(x: number, y: number, z: number, r0: number, r1: number, rng: Rng, dyMax = 2.5): number {
    for (let k = 0; k < 14; k++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(r0, r1);
      const n = this.at(
        Math.floor((x + Math.cos(a) * r + HALF) / CELL),
        Math.floor((z + Math.sin(a) * r + HALF) / CELL),
        y,
        dyMax,
      );
      if (n >= 0 && this.penalty(n) < 6) return n;
    }
    return -1;
  }

  private push(id: number, key: number) {
    if (this.hn >= this.heap.length) return;
    let i = this.hn++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.heap[i] = this.heap[p];
      this.keys[i] = this.keys[p];
      i = p;
    }
    this.heap[i] = id;
    this.keys[i] = key;
  }

  private pop(): number {
    const top = this.heap[0];
    const n = --this.hn;
    const id = this.heap[n];
    const key = this.keys[n];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= key) break;
      this.heap[i] = this.heap[c];
      this.keys[i] = this.keys[c];
      i = c;
    }
    this.heap[i] = id;
    this.keys[i] = key;
    return top;
  }

  /**
   * A* مع تنعيم المسار. يعيد نقاطاً متتالية [x,y,z,...] أو null.
   * عند تعذر الوصول يعيد المسار إلى أقرب نقطة ممكنة.
   */
  path(a: number, b: number, limit = 14000): Float32Array | null {
    if (a < 0 || b < 0) return null;
    const tick = ++this.tick;
    const gx = this.nx(b);
    const gz = this.nz(b);
    const gy = this.ys[b];
    const est = (id: number) => {
      const dx = Math.abs(this.nx(id) - gx);
      const dz = Math.abs(this.nz(id) - gz);
      return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.abs(this.ys[id] - gy) * 1.4) * 1.18;
    };
    this.hn = 0;
    this.gs[a] = 0;
    this.from[a] = -1;
    this.stamp[a] = tick;
    this.push(a, est(a));
    let best = a;
    let bh = est(a);
    let count = 0;
    while (this.hn > 0 && count < limit) {
      const cur = this.pop();
      if (this.closed[cur] === tick) continue;
      this.closed[cur] = tick;
      count++;
      if (cur === b) {
        best = b;
        break;
      }
      const e = est(cur);
      if (e < bh) {
        bh = e;
        best = cur;
      }
      for (let d = 0; d < 8; d++) {
        const n = this.step(cur, d);
        if (n < 0 || this.closed[n] === tick) continue;
        const g = this.gs[cur] + (d < 4 ? CELL : CELL * 1.414) * (1 + this.penalty(n) * 0.07) + Math.abs(this.ys[n] - this.ys[cur]) * 0.6;
        if (this.stamp[n] !== tick || g < this.gs[n]) {
          this.stamp[n] = tick;
          this.gs[n] = g;
          this.from[n] = cur;
          this.push(n, g + est(n));
        }
      }
    }
    if (best === a) return null;
    const chain: number[] = [];
    for (let n = best; n >= 0; n = this.from[n]) chain.push(n);
    chain.reverse();
    const keep: number[] = [chain[0]];
    let i = 0;
    while (i < chain.length - 1) {
      let j = Math.min(chain.length - 1, i + 28);
      while (j > i + 1 && !this.straight(chain[i], chain[j])) j--;
      keep.push(chain[j]);
      i = j;
    }
    const out = new Float32Array(keep.length * 3);
    keep.forEach((n, k) => {
      out[k * 3] = this.nx(n);
      out[k * 3 + 1] = this.ys[n];
      out[k * 3 + 2] = this.nz(n);
    });
    return out;
  }

  /** هل يمكن المشي بخط مستقيم بين عقدتين؟ */
  straight(a: number, b: number): boolean {
    const ka = this.cols[a];
    const kb = this.cols[b];
    let i = ka % W;
    let j = (ka - i) / W;
    const i1 = kb % W;
    const j1 = (kb - i1) / W;
    const dx = Math.abs(i1 - i);
    const dz = Math.abs(j1 - j);
    const sx = i1 > i ? 1 : -1;
    const sz = j1 > j ? 1 : -1;
    let err = dx - dz;
    let y = this.ys[a];
    let guard = dx + dz + 2;
    while ((i !== i1 || j !== j1) && guard-- > 0) {
      const e2 = err * 2;
      const mx = e2 > -dz;
      const mz = e2 < dx;
      if (mx && mz) {
        if (this.at(i + sx, j, y, CLIMB) < 0 || this.at(i, j + sz, y, CLIMB) < 0) return false;
      }
      if (mx) {
        err -= dz;
        i += sx;
      }
      if (mz) {
        err += dx;
        j += sz;
      }
      const n = this.at(i, j, y, CLIMB);
      if (n < 0 || (this.tight[n] && n !== b) || this.penalty(n) > 5) return false;
      y = this.ys[n];
    }
    return Math.abs(y - this.ys[b]) < 0.3;
  }
}
