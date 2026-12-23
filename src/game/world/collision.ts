import { clamp } from "../core/math";
import type { Terrain } from "./terrain";

export type Surface =
  | "soil"
  | "gravel"
  | "rock"
  | "grass"
  | "stone"
  | "mud"
  | "plaster"
  | "wood"
  | "metal"
  | "cloth"
  | "water";

/** الأبواب: يتجاهلها مخطط المسارات لأن الخصوم يفتحونها. */
export const NAV_PASS = 1;
/** سور منخفض أو شبك: ساتر للمنحني، ومعبر للنظر من فوقه. */
export const SEE = 2;
/** لا يوقف الرصاص. */
export const SOFT = 4;
/** تتجاهله الكاميرا. */
export const NO_CAM = 8;

export class Solid {
  on = true;
  constructor(
    public x0: number,
    public y0: number,
    public z0: number,
    public x1: number,
    public y1: number,
    public z1: number,
    public kind: Surface,
    public flags = 0,
  ) {}
}

/** مجموعة صناديق تشترك في موضع ودوران؛ كل بيت مجموعة واحدة. */
export class Group {
  readonly solids: Solid[] = [];
  readonly c: number;
  readonly s: number;
  lx0 = 1e9;
  lx1 = -1e9;
  lz0 = 1e9;
  lz1 = -1e9;
  ly0 = 1e9;
  ly1 = -1e9;
  wx0 = 0;
  wx1 = 0;
  wz0 = 0;
  wz1 = 0;
  rad = 0;
  mx = 0;
  mz = 0;
  /** بيت مسقوف: يستخدم لمعرفة وجود اللاعب في الداخل */
  house = false;

  constructor(
    public x: number,
    public y: number,
    public z: number,
    public yaw: number,
    private mirror = false,
  ) {
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
  }

  add(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: Surface, flags = 0): Solid {
    const b = this.mirror ? new Solid(-x1, y0, z0, -x0, y1, z1, kind, flags) : new Solid(x0, y0, z0, x1, y1, z1, kind, flags);
    this.solids.push(b);
    this.lx0 = Math.min(this.lx0, b.x0);
    this.lx1 = Math.max(this.lx1, b.x1);
    this.lz0 = Math.min(this.lz0, b.z0);
    this.lz1 = Math.max(this.lz1, b.z1);
    this.ly0 = Math.min(this.ly0, b.y0);
    this.ly1 = Math.max(this.ly1, b.y1);
    return b;
  }

  world(lx: number, lz: number): [number, number] {
    const m = this.mirror ? -lx : lx;
    return [this.x + m * this.c + lz * this.s, this.z - m * this.s + lz * this.c];
  }

  finish() {
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const lx of [this.lx0, this.lx1])
      for (const lz of [this.lz0, this.lz1]) {
        const wx = this.x + lx * this.c + lz * this.s;
        const wz = this.z - lx * this.s + lz * this.c;
        x0 = Math.min(x0, wx);
        x1 = Math.max(x1, wx);
        z0 = Math.min(z0, wz);
        z1 = Math.max(z1, wz);
      }
    this.wx0 = x0;
    this.wx1 = x1;
    this.wz0 = z0;
    this.wz1 = z1;
    this.mx = (x0 + x1) / 2;
    this.mz = (z0 + z1) / 2;
    this.rad = Math.hypot(x1 - x0, z1 - z0) / 2;
  }
}

export interface Hit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  kind: Surface;
  solid: Solid | null;
}

export interface Mover {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  h: number;
  ground: boolean;
  kind: Surface;
  /** سرعة الارتطام عند آخر هبوط */
  land: number;
}

export const STEP = 0.47;
export const GRAVITY = 15.5;
const CELL = 8;
const LIMIT = 122.5;

const near0: Group[] = [];

export class Collision {
  readonly groups: Group[] = [];
  private grid = new Map<number, Group[]>();
  readonly hit: Hit = { t: 0, nx: 0, ny: 0, nz: 0, kind: "soil", solid: null };
  private sup = { y: 0, kind: "soil" as Surface };

  constructor(readonly terrain: Terrain) {}

  addGroup(g: Group): Group {
    g.finish();
    this.groups.push(g);
    const i0 = Math.floor((g.wx0 - 1 + 160) / CELL);
    const i1 = Math.floor((g.wx1 + 1 + 160) / CELL);
    const j0 = Math.floor((g.wz0 - 1 + 160) / CELL);
    const j1 = Math.floor((g.wz1 + 1 + 160) / CELL);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * 64 + i;
        const l = this.grid.get(k);
        if (l) l.push(g);
        else this.grid.set(k, [g]);
      }
    return g;
  }

  /** صندوق مفرد: المركز على الأرض، الأبعاد، والدوران. */
  addBox(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, kind: Surface, flags = 0): Group {
    const g = new Group(x, y, z, yaw);
    g.add(-w / 2, 0, -d / 2, w / 2, h, d / 2, kind, flags);
    return this.addGroup(g);
  }

  near(x: number, z: number): Group[] {
    return this.grid.get(Math.floor((z + 160) / CELL) * 64 + Math.floor((x + 160) / CELL)) ?? near0;
  }

  /** أعلى سطح يمكن الوقوف عليه تحت الارتفاع المسموح. */
  support(x: number, z: number, maxY: number, r: number): { y: number; kind: Surface } {
    const s = this.sup;
    s.y = this.terrain.height(x, z);
    let solid = false;
    const rr = r * r;
    for (const g of this.near(x, z)) {
      if (g.y + g.ly0 > maxY) continue;
      const dx = x - g.x;
      const dz = z - g.z;
      const lx = dx * g.c - dz * g.s;
      const lz = dx * g.s + dz * g.c;
      if (lx < g.lx0 - r || lx > g.lx1 + r || lz < g.lz0 - r || lz > g.lz1 + r) continue;
      for (const b of g.solids) {
        if (!b.on) continue;
        const top = g.y + b.y1;
        if (top > maxY || top <= s.y) continue;
        const ex = lx < b.x0 ? b.x0 - lx : lx > b.x1 ? lx - b.x1 : 0;
        const ez = lz < b.z0 ? b.z0 - lz : lz > b.z1 ? lz - b.z1 : 0;
        if (ex * ex + ez * ez > rr) continue;
        s.y = top;
        s.kind = b.kind;
        solid = true;
      }
    }
    if (!solid) s.kind = this.terrain.kind(x, z);
    return s;
  }

  /** أخفض سقف فوق الرأس، أو Infinity. */
  ceiling(x: number, z: number, y: number, r: number): number {
    let c = Infinity;
    for (const g of this.near(x, z)) {
      if (g.y + g.ly1 < y) continue;
      const dx = x - g.x;
      const dz = z - g.z;
      const lx = dx * g.c - dz * g.s;
      const lz = dx * g.s + dz * g.c;
      if (lx < g.lx0 - r || lx > g.lx1 + r || lz < g.lz0 - r || lz > g.lz1 + r) continue;
      for (const b of g.solids) {
        if (!b.on) continue;
        const by = g.y + b.y0;
        if (by < y || by >= c) continue;
        if (lx < b.x0 - r || lx > b.x1 + r || lz < b.z0 - r || lz > b.z1 + r) continue;
        c = by;
      }
    }
    return c;
  }

  /** هل النقطة داخل بيت مسقوف؟ */
  indoors(x: number, y: number, z: number): boolean {
    for (const g of this.near(x, z)) {
      if (!g.house) continue;
      const dx = x - g.x;
      const dz = z - g.z;
      const lx = dx * g.c - dz * g.s;
      const lz = dx * g.s + dz * g.c;
      if (lx > g.lx0 && lx < g.lx1 && lz > g.lz0 && lz < g.lz1 && this.ceiling(x, z, y + 1.2, 0.05) < y + 6) return true;
    }
    return false;
  }

  private resolve(p: Mover, step: number): boolean {
    let touched = false;
    const { r, h } = p;
    for (let it = 0; it < 4; it++) {
      let any = false;
      for (const g of this.near(p.x, p.z)) {
        if (p.y + h < g.y + g.ly0 || p.y + step > g.y + g.ly1) continue;
        const dx = p.x - g.x;
        const dz = p.z - g.z;
        let lx = dx * g.c - dz * g.s;
        let lz = dx * g.s + dz * g.c;
        if (lx < g.lx0 - r || lx > g.lx1 + r || lz < g.lz0 - r || lz > g.lz1 + r) continue;
        let moved = false;
        for (const b of g.solids) {
          if (!b.on || g.y + b.y1 <= p.y + step || g.y + b.y0 >= p.y + h) continue;
          const qx = clamp(lx, b.x0, b.x1);
          const qz = clamp(lz, b.z0, b.z1);
          const ex = lx - qx;
          const ez = lz - qz;
          const d2 = ex * ex + ez * ez;
          if (d2 >= r * r) continue;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2);
            const k = (r - d) / d + 1e-4;
            lx += ex * k;
            lz += ez * k;
          } else {
            const l = lx - b.x0;
            const R = b.x1 - lx;
            const n = lz - b.z0;
            const f = b.z1 - lz;
            const m = Math.min(l, R, n, f);
            if (m === l) lx = b.x0 - r;
            else if (m === R) lx = b.x1 + r;
            else if (m === n) lz = b.z0 - r;
            else lz = b.z1 + r;
          }
          moved = true;
        }
        if (moved) {
          p.x = g.x + lx * g.c + lz * g.s;
          p.z = g.z - lx * g.s + lz * g.c;
          any = touched = true;
        }
      }
      if (!any) break;
    }
    return touched;
  }

  /** حركة جسم أسطواني مع الجدران والدرج والمنحدرات والجاذبية. */
  move(p: Mover, dt: number): boolean {
    const n = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vz) * dt) / 0.2));
    const t = this.terrain;
    let touched = false;
    p.land = 0;
    for (let i = 0; i < n; i++) {
      const px = p.x;
      const pz = p.z;
      p.x += (p.vx * dt) / n;
      p.z += (p.vz * dt) / n;
      const h1 = t.height(p.x, p.z);
      // منحدر حاد: نلغي مركبة الصعود ونبقي الانزلاق الجانبي
      if (h1 > p.y - 0.05) {
        const e = 0.35;
        const gx = (t.height(p.x + e, p.z) - t.height(p.x - e, p.z)) / (2 * e);
        const gz = (t.height(p.x, p.z + e) - t.height(p.x, p.z - e)) / (2 * e);
        const g = Math.hypot(gx, gz);
        if (g > 1.12) {
          const mx = p.x - px;
          const mz = p.z - pz;
          const up = (mx * gx + mz * gz) / g;
          if (up > 0) {
            p.x -= (gx / g) * up;
            p.z -= (gz / g) * up;
            touched = true;
          }
          if (p.ground) {
            p.x -= ((gx / g) * 2.2 * dt) / n;
            p.z -= ((gz / g) * 2.2 * dt) / n;
          }
        }
      }
      if (this.resolve(p, p.ground ? STEP : 0.3)) touched = true;
      p.x = clamp(p.x, -LIMIT, LIMIT);
      p.z = clamp(p.z, -LIMIT, LIMIT);
      if (p.ground) {
        const s = this.support(p.x, p.z, p.y + STEP, p.r * 0.7);
        if (p.vy <= 0 && p.y - s.y < 0.52) p.y = s.y;
      }
    }
    p.vy -= GRAVITY * dt;
    const ny = p.y + p.vy * dt;
    const s = this.support(p.x, p.z, p.y + (p.ground ? STEP : 0.28), p.r * 0.7);
    if (p.vy <= 0 && (ny <= s.y + 0.001 || (p.ground && p.y - s.y < 0.52))) {
      if (!p.ground) p.land = -p.vy;
      p.y = s.y;
      p.vy = 0;
      p.ground = true;
      p.kind = s.kind;
    } else {
      p.y = ny;
      p.ground = false;
      if (p.vy > 0) {
        const c = this.ceiling(p.x, p.z, p.y + p.h * 0.7, p.r * 0.7);
        if (p.y + p.h > c) {
          p.y = c - p.h;
          p.vy = 0;
        }
      }
    }
    return touched;
  }

  /**
   * أقرب إصابة لشعاع مع المباني والتضاريس. mask: الأعلام التي نتجاهلها.
   * النتيجة في this.hit، والقيمة المعادة صحيحة عند وجود إصابة.
   */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, mask = SOFT): boolean {
    const hit = this.hit;
    hit.t = max;
    hit.solid = null;
    let found = false;
    for (const g of this.groups) {
      // استبعاد سريع بدائرة المجموعة
      const cx = g.mx - ox;
      const cz = g.mz - oz;
      const along = cx * dx + cz * dz;
      const flat = dx * dx + dz * dz;
      const tt = flat > 1e-9 ? clamp(along / flat, 0, hit.t) : 0;
      const qx = cx - dx * tt;
      const qz = cz - dz * tt;
      if (qx * qx + qz * qz > g.rad * g.rad) continue;
      const rx = ox - g.x;
      const rz = oz - g.z;
      const lx = rx * g.c - rz * g.s;
      const lz = rx * g.s + rz * g.c;
      const ly = oy - g.y;
      const vx = dx * g.c - dz * g.s;
      const vz = dx * g.s + dz * g.c;
      const ix = 1 / (Math.abs(vx) < 1e-9 ? 1e-9 : vx);
      const iy = 1 / (Math.abs(dy) < 1e-9 ? 1e-9 : dy);
      const iz = 1 / (Math.abs(vz) < 1e-9 ? 1e-9 : vz);
      // داخل حدود البيت نفحص كل جدرانه؛ وخارجها نستبعده إن لم يمر الشعاع به
      const within = lx >= g.lx0 && lx <= g.lx1 && ly >= g.ly0 && ly <= g.ly1 && lz >= g.lz0 && lz <= g.lz1;
      if (!within && slab(lx, ly, lz, ix, iy, iz, g.lx0, g.ly0, g.lz0, g.lx1, g.ly1, g.lz1, hit.t) < 0) continue;
      for (const b of g.solids) {
        if (!b.on || b.flags & mask) continue;
        const t = slab(lx, ly, lz, ix, iy, iz, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, hit.t);
        if (t < 0) continue;
        found = true;
        hit.t = t;
        hit.solid = b;
        hit.kind = b.kind;
        const px = lx + vx * t;
        const py = ly + dy * t;
        const pz = lz + vz * t;
        const e = 0.004;
        let nx = 0;
        let nz = 0;
        hit.ny = 0;
        if (Math.abs(px - b.x0) < e) nx = -1;
        else if (Math.abs(px - b.x1) < e) nx = 1;
        else if (Math.abs(pz - b.z0) < e) nz = -1;
        else if (Math.abs(pz - b.z1) < e) nz = 1;
        else hit.ny = py > (b.y0 + b.y1) / 2 ? 1 : -1;
        hit.nx = nx * g.c + nz * g.s;
        hit.nz = -nx * g.s + nz * g.c;
      }
    }
    const t = this.terrain.ray(ox, oy, oz, dx, dy, dz, hit.t);
    if (t >= 0 && t < hit.t) {
      found = true;
      hit.t = t;
      hit.solid = null;
      const x = ox + dx * t;
      const z = oz + dz * t;
      hit.kind = this.terrain.kind(x, z);
      const e = 0.5;
      const nx = this.terrain.height(x - e, z) - this.terrain.height(x + e, z);
      const nz = this.terrain.height(x, z - e) - this.terrain.height(x, z + e);
      const l = Math.hypot(nx, 2 * e, nz);
      hit.nx = nx / l;
      hit.ny = (2 * e) / l;
      hit.nz = nz / l;
    }
    return found;
  }

  /** هل الخط بين نقطتين مكشوف؟ */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number, mask = SOFT): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l = Math.hypot(dx, dy, dz);
    if (l < 0.05) return true;
    return !this.ray(ax, ay, az, dx / l, dy / l, dz / l, l - 0.05, mask);
  }
}

/** مسافة دخول الشعاع إلى صندوق، أو -1 إن أخطأه أو بدأ من داخله. */
function slab(
  ox: number,
  oy: number,
  oz: number,
  ix: number,
  iy: number,
  iz: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  max: number,
): number {
  let a = (x0 - ox) * ix;
  let b = (x1 - ox) * ix;
  let n = a < b ? a : b;
  let f = a < b ? b : a;
  a = (y0 - oy) * iy;
  b = (y1 - oy) * iy;
  if (a > b) {
    const t = a;
    a = b;
    b = t;
  }
  if (a > n) n = a;
  if (b < f) f = b;
  a = (z0 - oz) * iz;
  b = (z1 - oz) * iz;
  if (a > b) {
    const t = a;
    a = b;
    b = t;
  }
  if (a > n) n = a;
  if (b < f) f = b;
  if (f < 0 || n > f || n > max) return -1;
  return n < 0 ? -1 : n;
}
