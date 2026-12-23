import * as THREE from "three";
import { TAU, clamp, lerp, noise2, smooth } from "../core/math";

/** ترتيب العظام في الهيكل. الوضع المرجعي: واقف والذراعان للأسفل، والوجه باتجاه z+ (اليسار x+). */
export const B = {
  hips: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  armL: 5,
  foreL: 6,
  handL: 7,
  armR: 8,
  foreR: 9,
  handR: 10,
  thighL: 11,
  shinL: 12,
  footL: 13,
  thighR: 14,
  shinR: 15,
  footR: 16,
} as const;

export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];

export const REST: [number, number, number][] = [
  [0, 0.95, 0],
  [0, 1.06, 0],
  [0, 1.24, 0],
  [0, 1.475, -0.012],
  [0, 1.56, 0.004],
  [0.19, 1.42, -0.01],
  [0.19, 1.135, -0.01],
  [0.19, 0.885, -0.01],
  [-0.19, 1.42, -0.01],
  [-0.19, 1.135, -0.01],
  [-0.19, 0.885, -0.01],
  [0.095, 0.91, 0],
  [0.095, 0.49, 0.004],
  [0.095, 0.085, -0.012],
  [-0.095, 0.91, 0],
  [-0.095, 0.49, 0.004],
  [-0.095, 0.085, -0.012],
];

export interface Outfit {
  skin: number;
  hair: number;
  shirt: number;
  vest: number | null;
  trim: number;
  lower: "futa" | "pants";
  low1: number;
  low2: number;
  belt: number;
  jambiya: boolean;
  head: "turban" | "shemagh" | "hood";
  head1: number;
  head2: number;
  /** لثام يغطي الوجه عدا العينين */
  veil: boolean;
  sash: number | null;
  coat: number | null;
  armor: boolean;
  cape: number | null;
  bandolier: boolean;
  boots: boolean;
  bulk: number;
}

export type OutfitId = "guard" | "scout" | "gunman" | "raider" | "sniper" | "heavy" | "chief" | "villager";

export const OUTFITS: Record<OutfitId, Outfit> = {
  // حارس الوادي: معوز نيلي وصديرية وجنبية وعمامة
  guard: { skin: 0x8f5f41, hair: 0x1b1310, shirt: 0xe6dcc6, vest: 0x243b5c, trim: 0xd9a441, lower: "futa", low1: 0x1f5a5e, low2: 0xe3c37a, belt: 0x8a6a22, jambiya: true, head: "turban", head1: 0xe9e0cc, head2: 0xb03a2e, veil: false, sash: null, coat: null, armor: false, cape: null, bandolier: true, boots: false, bulk: 1 },
  scout: { skin: 0x8a5c40, hair: 0x181210, shirt: 0x8d867b, vest: 0x5b5148, trim: 0x3b332c, lower: "pants", low1: 0x5e564c, low2: 0x3a332b, belt: 0x3b2a1c, jambiya: false, head: "shemagh", head1: 0xc99a3f, head2: 0x8d6a26, veil: true, sash: 0xc99a3f, coat: null, armor: false, cape: null, bandolier: false, boots: true, bulk: 0.97 },
  gunman: { skin: 0x855a3e, hair: 0x181210, shirt: 0x6e675f, vest: 0x4a3a30, trim: 0x2a221c, lower: "pants", low1: 0x4b453e, low2: 0x2e2822, belt: 0x33241a, jambiya: false, head: "shemagh", head1: 0xb4552c, head2: 0x6f2f18, veil: true, sash: 0xb4552c, coat: null, armor: false, cape: null, bandolier: true, boots: true, bulk: 1.02 },
  raider: { skin: 0x80563b, hair: 0x181210, shirt: 0x5b4a42, vest: null, trim: 0x2a221c, lower: "pants", low1: 0x3f3a35, low2: 0x2b2622, belt: 0x5b3a20, jambiya: false, head: "turban", head1: 0x7b1f24, head2: 0x3f1013, veil: true, sash: 0x8f2529, coat: 0x4c3329, armor: false, cape: null, bandolier: true, boots: true, bulk: 1.05 },
  sniper: { skin: 0x85593f, hair: 0x181210, shirt: 0x5d6152, vest: null, trim: 0x2a221c, lower: "pants", low1: 0x4f5144, low2: 0x34352c, belt: 0x33241a, jambiya: false, head: "hood", head1: 0x4c6a68, head2: 0x2d4442, veil: true, sash: 0x4c6a68, coat: null, armor: false, cape: 0x59654f, bandolier: false, boots: true, bulk: 0.98 },
  heavy: { skin: 0x7e543a, hair: 0x181210, shirt: 0x4b453f, vest: null, trim: 0x2a221c, lower: "pants", low1: 0x3c3732, low2: 0x2a2622, belt: 0x2b2019, jambiya: false, head: "shemagh", head1: 0x5a2f63, head2: 0x33183a, veil: true, sash: 0x5a2f63, coat: 0x3f3830, armor: true, cape: null, bandolier: true, boots: true, bulk: 1.18 },
  chief: { skin: 0x8a5d42, hair: 0x2a2421, shirt: 0x3a3531, vest: 0x5b1518, trim: 0xd2a23a, lower: "pants", low1: 0x2c2825, low2: 0x1d1a18, belt: 0xa67c24, jambiya: true, head: "turban", head1: 0x26211f, head2: 0xd2a23a, veil: false, sash: 0xd2a23a, coat: 0x292422, armor: false, cape: 0x6b1b1c, bandolier: true, boots: true, bulk: 1.12 },
  villager: { skin: 0x90613f, hair: 0x3a332e, shirt: 0xeae2d0, vest: 0x6a5a44, trim: 0x4a3d2c, lower: "futa", low1: 0x6a4a2c, low2: 0xd8c08a, belt: 0x6a4a22, jambiya: true, head: "turban", head1: 0xe9e4d8, head2: 0xcabf9f, veil: false, sash: null, coat: null, armor: false, cape: null, bandolier: false, boots: false, bulk: 0.98 },
};

type W = readonly (readonly [number, number])[];
type RGB = readonly [number, number, number];
type V = [number, number, number];

interface Ring {
  p: V;
  rx: number;
  rz: number;
  w: W;
  c: RGB;
  ax?: V;
  az?: V;
  /** نصف زاوية فتحة أمامية */
  gap?: number;
}

interface LoftOpt {
  ex?: number;
  capA?: boolean;
  capB?: boolean;
  skin?: (x: number, y: number, z: number) => W;
  color?: (ring: number, a: number, c: RGB) => RGB;
  radius?: (ring: number, a: number) => number;
  /** مدى زاوي ثابت بدل الفتحة */
  arc?: [number, number];
}

const tc = new THREE.Color();
const rgb = (hex: number, k = 1): RGB => {
  tc.setHex(hex);
  return [Math.min(1, tc.r * k), Math.min(1, tc.g * k), Math.min(1, tc.b * k)];
};

/** يبني مجسماً مغلفاً (Skinned) من مقاطع متتالية بأوزان عظام. */
class Skin {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: [number[], number[]] = [[], []];

  private vert(x: number, y: number, z: number, u: number, v: number, c: RGB, w: W): number {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.nor.push(0, 0, 0);
    this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2]);
    let s = 0;
    for (const q of w) s += q[1];
    for (let k = 0; k < 4; k++) {
      this.si.push(w[k]?.[0] ?? 0);
      this.sw.push((w[k]?.[1] ?? 0) / (s || 1));
    }
    return i;
  }

  loft(mat: 0 | 1, rings: Ring[], seg: number, o: LoftOpt = {}) {
    const start = this.pos.length / 3;
    const face0 = this.idx[mat].length;
    const ex = 2 / (o.ex ?? 2);
    const open = !!o.arc || rings.some((r) => r.gap !== undefined);
    const pw = (v: number) => Math.sign(v) * Math.abs(v) ** ex;
    rings.forEach((r, i) => {
      const ax = r.ax ?? [1, 0, 0];
      const az = r.az ?? [0, 0, 1];
      const a0 = o.arc ? o.arc[0] : r.gap !== undefined ? Math.PI / 2 + r.gap : 0;
      const a1 = o.arc ? o.arc[1] : r.gap !== undefined ? Math.PI / 2 - r.gap + TAU : TAU;
      for (let j = 0; j <= seg; j++) {
        const a = lerp(a0, a1, j / seg);
        const k = o.radius ? o.radius(i, a) : 1;
        const c = pw(Math.cos(a)) * r.rx * k;
        const s = pw(Math.sin(a)) * r.rz * k;
        const x = r.p[0] + ax[0] * c + az[0] * s;
        const y = r.p[1] + ax[1] * c + az[1] * s;
        const z = r.p[2] + ax[2] * c + az[2] * s;
        this.vert(x, y, z, (a * (r.rx + r.rz)) / 2 / 0.36, (r.p[1] + r.p[2]) / 0.36, o.color ? o.color(i, a, r.c) : r.c, o.skin ? o.skin(x, y, z) : r.w);
      }
    });
    const f = this.idx[mat];
    const S = seg + 1;
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i];
      const C = rings[i + 1];
      const ax = A.ax ?? [1, 0, 0];
      const az = A.az ?? [0, 0, 1];
      const d = [C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]];
      const det = (ax[1] * az[2] - ax[2] * az[1]) * d[0] + (ax[2] * az[0] - ax[0] * az[2]) * d[1] + (ax[0] * az[1] - ax[1] * az[0]) * d[2];
      for (let j = 0; j < seg; j++) {
        const a = start + i * S + j;
        const b = a + 1;
        const c = a + S;
        const e = c + 1;
        if (det < 0) f.push(a, c, e, a, e, b);
        else f.push(a, b, e, a, e, c);
      }
    }
    const cap = (i: number, flip: boolean) => {
      const r = rings[i];
      const m = this.vert(r.p[0], r.p[1], r.p[2], 0, 0, r.c, o.skin ? o.skin(r.p[0], r.p[1], r.p[2]) : r.w);
      const A = r.ax ?? [1, 0, 0];
      const Z = r.az ?? [0, 0, 1];
      const n = rings[i === 0 ? 1 : i - 1].p;
      const d = [r.p[0] - n[0], r.p[1] - n[1], r.p[2] - n[2]];
      const det = (A[1] * Z[2] - A[2] * Z[1]) * d[0] + (A[2] * Z[0] - A[0] * Z[2]) * d[1] + (A[0] * Z[1] - A[1] * Z[0]) * d[2];
      void flip;
      for (let j = 0; j < seg; j++) {
        const a = start + i * S + j;
        if (det > 0) f.push(m, a, a + 1);
        else f.push(m, a + 1, a);
      }
    };
    if (o.capA) cap(0, true);
    if (o.capB) cap(rings.length - 1, false);
    this.normals(face0, mat, start, open ? 0 : S, rings.length);
  }

  private normals(face0: number, mat: 0 | 1, start: number, S: number, rows: number) {
    const f = this.idx[mat];
    const p = this.pos;
    const n = this.nor;
    for (let i = face0; i < f.length; i += 3) {
      const [a, b, c] = [f[i] * 3, f[i + 1] * 3, f[i + 2] * 3];
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a];
      const vy = p[c + 1] - p[a + 1];
      const vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        n[k] += nx;
        n[k + 1] += ny;
        n[k + 2] += nz;
      }
    }
    if (S)
      for (let i = 0; i < rows; i++) {
        const a = (start + i * S) * 3;
        const b = (start + i * S + S - 1) * 3;
        for (let k = 0; k < 3; k++) n[a + k] = n[b + k] = n[a + k] + n[b + k];
      }
    for (let i = start * 3; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
      n[i] /= l;
      n[i + 1] /= l;
      n[i + 2] /= l;
    }
  }

  blob(mat: 0 | 1, p: V, r: V, c: RGB, w: W, seg = 10, rows = 6, shape?: (v: V) => V, color?: (v: V) => RGB) {
    const start = this.pos.length / 3;
    const f0 = this.idx[mat].length;
    for (let i = 0; i <= rows; i++) {
      const b = -Math.PI / 2 + (i / rows) * Math.PI;
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * TAU;
        let v: V = [Math.cos(b) * Math.cos(a) * r[0], Math.sin(b) * r[1], Math.cos(b) * Math.sin(a) * r[2]];
        if (shape) v = shape(v);
        this.vert(p[0] + v[0], p[1] + v[1], p[2] + v[2], a, b, color ? color(v) : c, w);
      }
    }
    const f = this.idx[mat];
    const S = seg + 1;
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < seg; j++) {
        const a = start + i * S + j;
        f.push(a, a + S, a + S + 1, a, a + S + 1, a + 1);
      }
    this.normals(f0, mat, start, S, rows + 1);
  }

  tube(mat: 0 | 1, pts: V[], r: number[], c: RGB | ((i: number) => RGB), w: W | ((i: number) => W), seg = 6, flat = 1) {
    const rings: Ring[] = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const x = new THREE.Vector3(0, 0, 1).cross(d);
      if (x.lengthSq() < 0.01) x.set(1, 0, 0);
      x.normalize();
      const z = new THREE.Vector3().crossVectors(d, x);
      const rr = r[Math.min(i, r.length - 1)];
      return { p, rx: rr, rz: rr * flat, ax: x.toArray() as V, az: z.toArray() as V, c: typeof c === "function" ? c(i) : c, w: typeof w === "function" ? w(i) : w };
    });
    this.loft(mat, rings, seg, { capA: true, capB: true });
  }

  /** طوق ملتف (لفات العمامة واللثام). */
  wrap(p: V, rx: number, rz: number, t: number, tilt: [number, number], col: (a: number) => RGB, w: W, seg = 22, flat = 1) {
    const e = new THREE.Euler(tilt[0], 0, tilt[1]);
    const rings: Ring[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyEuler(e);
      const up = new THREE.Vector3(0, 1, 0).applyEuler(e);
      const c = new THREE.Vector3(Math.cos(a) * rx, 0, Math.sin(a) * rz).applyEuler(e);
      const th = t * (0.9 + 0.2 * noise2(a * 2.2 + rx * 40, tilt[0] * 9));
      rings.push({ p: [p[0] + c.x, p[1] + c.y, p[2] + c.z], rx: th, rz: th * flat, ax: out.toArray() as V, az: up.toArray() as V, c: col(a), w });
    }
    this.loft(0, rings, 7);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(this.si, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex([...this.idx[0], ...this.idx[1]]);
    g.addGroup(0, this.idx[0].length, 0);
    g.addGroup(this.idx[0].length, this.idx[1].length, 1);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
    return g;
  }
}

const TY = [0.84, 0.92, 1.0, 1.08, 1.17, 1.26, 1.34, 1.41, 1.455, 1.49, 1.53];
const TX = [0.15, 0.163, 0.151, 0.143, 0.153, 0.172, 0.186, 0.184, 0.142, 0.076, 0.058];
const TZ = [0.108, 0.119, 0.108, 0.1, 0.109, 0.12, 0.122, 0.11, 0.088, 0.067, 0.056];
const TC = [0, -0.005, 0, 0.003, 0.006, 0.008, 0.004, -0.004, -0.008, -0.008, 0];

const at = (l: number[], y: number) => {
  if (y <= TY[0]) return l[0];
  for (let i = 1; i < TY.length; i++) if (y <= TY[i]) return lerp(l[i - 1], l[i], (y - TY[i - 1]) / (TY[i] - TY[i - 1]));
  return l[l.length - 1];
};

/** أوزان الجذع حسب الارتفاع */
const torsoW = (y: number): W => {
  if (y > 1.47) {
    const t = smooth(1.47, 1.54, y);
    return [
      [B.chest, 1 - t],
      [B.neck, t],
    ];
  }
  const c = smooth(1.08, 1.27, y);
  const h = 1 - smooth(0.94, 1.09, y);
  return [
    [B.chest, c],
    [B.hips, h * (1 - c)],
    [B.spine, (1 - h) * (1 - c)],
  ];
};

/** أوزان القماش أسفل الخصر: يتبع الفخذين ثم الساقين */
const skirtW = (x: number, y: number): W => {
  const t = smooth(1.0, 0.7, y) * 0.92;
  const s = smooth(0.56, 0.3, y) * 0.42;
  const L = smooth(-0.1, 0.1, x);
  if (y > 1.0) return torsoW(y);
  return [
    [B.hips, 1 - t],
    [B.thighL, t * L * (1 - s)],
    [B.thighR, t * (1 - L) * (1 - s)],
    L > 0.5 ? [B.shinL, t * s] : [B.shinR, t * s],
  ];
};

const cache = new Map<OutfitId, THREE.BufferGeometry>();

export function bodyGeometry(id: OutfitId): THREE.BufferGeometry {
  const hit = cache.get(id);
  if (hit) return hit;
  const o = OUTFITS[id];
  const g = new Skin();
  const k = o.bulk;
  const shirt = rgb(o.shirt);
  const skin = rgb(o.skin);
  const hair = rgb(o.hair);
  const leather = rgb(0x4a2f1c);
  const brass = rgb(0xc9a14a);

  // -------------------------------------------------------------- الجذع
  g.loft(
    0,
    TY.map((y, i) => {
      // أسفل القميص مخفي تحت المعوز: نضيّقه ونلوّنه بلونه حتى لا يبرز أثناء الجري
      const under = o.lower === "futa" && y < 1.03;
      const q = under ? 0.8 : 1;
      return { p: [0, y, TC[i]], rx: TX[i] * k * q, rz: TZ[i] * k * q, w: torsoW(y), c: under ? rgb(o.low1) : shirt };
    }),
    22,
    { ex: 2.35, capA: true, radius: (i, a) => 1 + 0.018 * Math.sin(a * 5 + i * 1.3) * (i > 2 && i < 8 ? 1 : 0) },
  );

  // قميص/صديرية مفتوحة من الأمام
  if (o.vest !== null) {
    const c = rgb(o.vest);
    const tr = rgb(o.trim);
    const ys = [1.01, 1.03, 1.1, 1.18, 1.26, 1.34, 1.4, 1.445, 1.462];
    g.loft(
      0,
      ys.map((y, i) => ({ p: [0, y, at(TC, y)], rx: at(TX, y) * k + 0.017, rz: at(TZ, y) * k + 0.017, w: torsoW(y), c: i === 0 ? tr : c, gap: lerp(0.14, 0.44, smooth(1.12, 1.45, y)) })),
      24,
      { ex: 2.35, color: (i, a, q) => (Math.abs(a - Math.PI / 2) < 0.34 || Math.abs(a - Math.PI / 2 - TAU) < 0.34 || i === 0 ? tr : q) },
    );
  }

  // -------------------------------------------------------------- الذراعان واليدان
  for (const s of [1, -1]) {
    const arm = s > 0 ? B.armL : B.armR;
    const fore = arm + 1;
    const hand = arm + 2;
    const x = 0.19 * s;
    const w = (a: number, b: number): W => [
      [arm, a],
      [fore, b],
    ];
    const ch = (c: number): W => [
      [B.chest, c],
      [arm, 1 - c],
    ];
    const kk = lerp(1, k, 0.8);
    const sl = o.coat !== null ? rgb(o.coat) : shirt;
    const rows: [number, number, W, number][] = [
      [1.482, 0.02, ch(0.7), 0.045],
      [1.47, 0.05, ch(0.55), 0.03],
      [1.44, 0.068, ch(0.3), 0.012],
      [1.39, 0.069, ch(0.08), 0],
      [1.3, 0.061, w(1, 0), 0],
      [1.2, 0.054, w(1, 0), 0],
      [1.16, 0.051, w(0.75, 0.25), 0],
      [1.135, 0.05, w(0.5, 0.5), 0],
      [1.11, 0.05, w(0.25, 0.75), 0],
      [1.04, 0.05, w(0, 1), 0],
      [0.97, 0.046, w(0, 1), 0],
      [0.925, 0.045, w(0, 1), 0],
      [0.915, 0.036, w(0, 1), 0],
    ];
    g.loft(
      0,
      rows.map(([y, r, ww, dx]) => ({ p: [x - s * dx, y, -0.01], rx: r * kk, rz: r * kk * 1.04, w: ww, c: sl })),
      12,
      { radius: (i, a) => 1 + 0.05 * Math.sin(a * 3 + i * 2.1) * (i > 5 ? 1 : 0.3) },
    );
    const n = -s;
    const hw: W = [[hand, 1]];
    const hc = o.boots && !o.jambiya ? rgb(0x3a2a1e) : skin;
    g.loft(
      1,
      [
        { p: [x, 0.93, -0.01], rx: 0.028, rz: 0.03, w: [[fore, 1]], c: skin },
        { p: [x, 0.895, -0.01], rx: 0.024, rz: 0.029, w: [[fore, 0.4], [hand, 0.6]], c: skin },
        { p: [x, 0.87, -0.008], rx: 0.019, rz: 0.037, w: hw, c: hc },
        { p: [x, 0.835, -0.006], rx: 0.018, rz: 0.043, w: hw, c: hc },
        { p: [x + n * 0.002, 0.808, -0.004], rx: 0.015, rz: 0.042, w: hw, c: hc },
      ],
      10,
      { capB: true },
    );
    for (let f = 0; f < 4; f++) {
      const z = -0.036 + f * 0.0215;
      g.tube(1, [[x, 0.815, z], [x + n * 0.012, 0.785, z], [x + n * 0.036, 0.768, z + 0.002], [x + n * 0.055, 0.78, z + 0.003]], [0.0115, 0.011, 0.0098, 0.008], hc, hw, 6);
    }
    g.tube(1, [[x + n * 0.004, 0.872, 0.022], [x + n * 0.02, 0.845, 0.048], [x + n * 0.038, 0.82, 0.05]], [0.014, 0.012, 0.009], hc, hw, 6);
  }

  // -------------------------------------------------------------- أسفل الجسم
  if (o.lower === "futa") {
    const a = rgb(o.low1);
    const b = rgb(o.low2);
    const d = rgb(o.low1, 0.55);
    const ys: [number, RGB][] = [
      [1.045, a], [0.98, a], [0.9, a], [0.82, a], [0.74, a], [0.66, a], [0.6, a], [0.598, b], [0.583, b], [0.581, a], [0.53, a],
      [0.528, d], [0.5, d], [0.498, b], [0.478, b], [0.476, a], [0.42, a], [0.418, b], [0.385, b], [0.383, d], [0.35, d],
    ];
    g.loft(
      0,
      ys.map(([y, c]) => {
        const t = (1.045 - y) / 0.695;
        return { p: [0, y, 0.004 * t], rx: lerp(0.158, 0.212, t ** 0.8) * k, rz: lerp(0.116, 0.186, t ** 0.75) * k, w: [], c };
      }),
      30,
      {
        skin: (x, y) => skirtW(x, y),
        radius: (i, q) => {
          const t = i / ys.length;
          const front = Math.exp(-(((q - 1.25) / 0.22) ** 2)) * 0.05;
          return 1 + t * (0.035 * Math.sin(q * 7 + 1) + 0.02 * Math.sin(q * 13)) + front;
        },
      },
    );
  }
  for (const s of [1, -1]) {
    const th = s > 0 ? B.thighL : B.thighR;
    const sh = th + 1;
    const ft = th + 2;
    const x = 0.095 * s;
    const lw = (a: number): W => [
      [th, 1 - a],
      [sh, a],
    ];
    const leg = (rows: [number, number, number, W, RGB][], mat: 0 | 1, folds = 0) =>
      g.loft(
        mat,
        rows.map(([y, r, dz, ww, c]) => ({ p: [x, y, dz], rx: r, rz: r * 1.06, w: ww, c })),
        12,
        { radius: (i, a) => 1 + folds * Math.sin(a * 4 + i * 1.7) },
      );
    if (o.lower === "futa")
      leg(
        [
          [0.66, 0.066, 0, lw(0), skin],
          [0.55, 0.055, 0.004, lw(0.15), skin],
          [0.49, 0.052, 0.008, lw(0.5), skin],
          [0.44, 0.05, 0.002, lw(0.85), skin],
          [0.36, 0.054, -0.012, lw(1), skin],
          [0.27, 0.047, -0.012, lw(1), skin],
          [0.17, 0.034, -0.008, lw(1), skin],
          [0.1, 0.032, -0.008, [[sh, 0.6], [ft, 0.4]], skin],
          [0.06, 0.034, -0.004, [[ft, 1]], skin],
        ],
        1,
      );
    else {
      const a = rgb(o.low1);
      leg(
        [
          [0.95, 0.09 * k, 0, [[B.hips, 0.75], [th, 0.25]], a],
          [0.86, 0.1 * k, 0, [[B.hips, 0.25], [th, 0.75]], a],
          [0.74, 0.092 * k, 0, lw(0), a],
          [0.62, 0.08 * k, 0.003, lw(0), a],
          [0.53, 0.072 * k, 0.006, lw(0.25), a],
          [0.49, 0.071 * k, 0.008, lw(0.5), a],
          [0.45, 0.071 * k, 0.004, lw(0.8), a],
          [0.36, 0.074 * k, -0.008, lw(1), a],
          [0.27, 0.064 * k, -0.008, lw(1), a],
        ],
        0,
        0.045,
      );
      const b = rgb(0x33241a);
      leg(
        [
          [0.31, 0.066 * k, -0.008, lw(1), rgb(o.low2)],
          [0.3, 0.061 * k, -0.008, lw(1), b],
          [0.2, 0.053, -0.008, lw(1), b],
          [0.12, 0.049, -0.006, [[sh, 0.6], [ft, 0.4]], b],
          [0.05, 0.05, -0.004, [[ft, 1]], b],
        ],
        1,
      );
    }
    const fw: W = [[ft, 1]];
    const boot = o.boots;
    const fc = boot ? rgb(0x33241a) : skin;
    const e = boot ? 1.22 : 1;
    const foot = (z: number, rx: number, ry: number, y: number): Ring => ({ p: [x, y, z], rx: rx * e, rz: ry * e, ax: [1, 0, 0], az: [0, 1, 0], w: fw, c: fc });
    g.loft(1, [foot(-0.072, 0.02, 0.02, 0.04), foot(-0.05, 0.032, 0.036, 0.046), foot(0.01, 0.037, 0.042, 0.05), foot(0.07, 0.042, 0.03, 0.038), foot(0.125, 0.043, 0.02, 0.028), foot(0.165, 0.026, 0.012, 0.022)], 10, { capA: true, capB: true });
    const sole = (z: number, rx: number): Ring => ({ p: [x, 0.009, z], rx: rx * e, rz: 0.01, ax: [1, 0, 0], az: [0, 1, 0], w: fw, c: rgb(0x2b1c12) });
    g.loft(1, [sole(-0.085, 0.026), sole(-0.06, 0.038), sole(0.02, 0.04), sole(0.09, 0.05), sole(0.15, 0.046), sole(0.18, 0.026)], 8, { capA: true, capB: true });
    if (!boot)
      for (const z of [0.055, -0.02])
        g.loft(1, [{ p: [x, 0.03, z], rx: 0.045, rz: 0.036, ax: [1, 0, 0], az: [0, 1, 0], w: fw, c: leather }, { p: [x, 0.031, z + 0.02], rx: 0.046, rz: 0.033, ax: [1, 0, 0], az: [0, 1, 0], w: fw, c: leather }], 10);
  }

  // -------------------------------------------------------------- معطف وعباءة
  if (o.coat !== null) {
    const c = rgb(o.coat);
    const ys = [0.5, 0.52, 0.62, 0.74, 0.86, 0.96, 1.04, 1.12, 1.2, 1.28, 1.36, 1.42, 1.455];
    g.loft(
      0,
      ys.map((y, i) => {
        const low = smooth(1.0, 0.5, y);
        return { p: [0, y, y > 0.98 ? at(TC, y) : 0], rx: at(TX, y) * k + 0.024 + low * 0.055, rz: at(TZ, y) * k + 0.024 + low * 0.07, w: [], c: i === 0 ? rgb(o.trim) : c, gap: lerp(0.42, 0.3, smooth(0.6, 1, y)) + smooth(1.2, 1.45, y) * 0.25 };
      }),
      26,
      { ex: 2.3, skin: (x, y) => skirtW(x, y), radius: (i, a) => 1 + (i < 5 ? 0.03 * Math.sin(a * 8) : 0) },
    );
  }
  if (o.cape !== null) {
    const c = rgb(o.cape);
    const d = rgb(o.cape, 0.6);
    const ys = [1.47, 1.45, 1.38, 1.26, 1.12, 0.98, 0.84, 0.7, 0.58, 0.56];
    g.loft(
      0,
      ys.map((y, i) => {
        const t = smooth(1.45, 0.56, y);
        return { p: [0, y, -0.01], rx: at(TX, y) * k + 0.04 + t * 0.075, rz: at(TZ, y) * k + 0.034 + t * 0.12, w: [], c: i > 7 ? d : c };
      }),
      18,
      {
        ex: 2.3,
        arc: [Math.PI * 0.92, Math.PI * 2.08],
        skin: (x, y) => {
          const t = smooth(1.05, 0.6, y) * 0.55;
          const L = smooth(-0.1, 0.1, x);
          const c0 = smooth(0.95, 1.3, y);
          return [[B.chest, c0], [B.hips, (1 - c0) * (1 - t)], [B.thighL, (1 - c0) * t * L], [B.thighR, (1 - c0) * t * (1 - L)]];
        },
        radius: (i, a) => 1 + (i / 10) * 0.07 * Math.sin(a * 9),
      },
    );
  }

  // -------------------------------------------------------------- درع
  if (o.armor) {
    const m = rgb(0x5b5f62);
    const m2 = rgb(0x3d4043);
    for (const arc of [[0.42, Math.PI - 0.42], [Math.PI + 0.42, TAU - 0.42]] as [number, number][])
      g.loft(
        1,
        [1.06, 1.08, 1.16, 1.25, 1.34, 1.4, 1.425].map((y, i) => ({ p: [0, y, at(TC, y)], rx: at(TX, y) * k + 0.046, rz: at(TZ, y) * k + 0.05, w: torsoW(y), c: i === 0 || i === 6 ? m2 : m })),
        12,
        { ex: 2.5, arc },
      );
    for (const s of [1, -1]) g.blob(1, [0.2 * s, 1.44, -0.01], [0.092, 0.062, 0.095], m, [[s > 0 ? B.armL : B.armR, 0.7], [B.chest, 0.3]], 10, 6);
  }

  // -------------------------------------------------------------- الحزام والجنبية والوشاح
  {
    const c1 = rgb(o.belt);
    const c2 = o.jambiya ? rgb(0x2f6b45) : rgb(o.belt, 0.6);
    const ex = o.coat !== null ? 0.03 : 0.022;
    g.loft(
      0,
      [0.985, 0.99, 1.02, 1.05, 1.055].map((y, i) => ({ p: [0, y, 0.002], rx: at(TX, y) * k + ex - (i === 0 || i === 4 ? 0.008 : 0), rz: at(TZ, y) * k + ex + 0.006 - (i === 0 || i === 4 ? 0.008 : 0), w: torsoW(1.0), c: c1 })),
      36,
      { ex: 2.2, color: (i, a, q) => (i === 2 && Math.floor((a / TAU) * 36) % 2 ? c2 : q) },
    );
    if (o.sash !== null) {
      const sc = rgb(o.sash);
      const sd = rgb(o.sash, 0.6);
      g.loft(0, [1.045, 1.055, 1.085, 1.115, 1.125].map((y, i) => ({ p: [0, y, 0.004], rx: at(TX, y) * k + ex + 0.004 - (i % 4 ? 0 : 0.008), rz: at(TZ, y) * k + ex + 0.008 - (i % 4 ? 0 : 0.008), w: torsoW(y), c: i % 2 ? sc : sd })), 24, { ex: 2.2 });
      g.tube(0, [[0.1, 1.08, 0.115], [0.125, 0.96, 0.13], [0.13, 0.82, 0.135], [0.125, 0.72, 0.13]], [0.035, 0.034, 0.04, 0.045], sc, (i) => skirtW(0.13, [1.0, 0.95, 0.82, 0.72][i]), 6, 0.35);
    }
    if (o.jambiya) {
      const z = 0.142 * k;
      const jw: W = [[B.hips, 0.6], [B.spine, 0.4]];
      const sheath = rgb(0x3c5a36);
      g.tube(1, [[0.012, 1.045, z], [0.01, 0.97, z + 0.012], [-0.004, 0.905, z + 0.014], [-0.045, 0.868, z + 0.01], [-0.095, 0.875, z], [-0.125, 0.915, z - 0.012]], [0.03, 0.028, 0.026, 0.022, 0.016, 0.009], (i) => (i === 0 || i === 3 || i === 5 ? brass : sheath), jw, 8, 0.45);
      g.tube(1, [[0.012, 1.045, z + 0.002], [0.013, 1.065, z + 0.004], [0.014, 1.09, z + 0.005], [0.014, 1.12, z + 0.005], [0.014, 1.14, z + 0.004]], [0.03, 0.016, 0.014, 0.017, 0.031], (i) => (i === 0 ? brass : rgb(0x6b4a2a)), jw, 8, 0.55);
      g.blob(1, [0.014, 1.112, z + 0.017], [0.009, 0.009, 0.004], brass, jw, 6, 4);
    }
  }
  if (o.bandolier) {
    const strap = leather;
    const off = (o.vest !== null ? 0.026 : 0.014) + (o.coat !== null ? 0.02 : 0) + (o.armor ? 0.036 : 0);
    for (const side of [1, -1]) {
      const N = 11;
      const pts: V[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const x = lerp(0.098, -0.148, t) * k;
        const y = lerp(1.468, 1.06, t);
        const rx = at(TX, y) * k + off;
        const rz = at(TZ, y) * k + off;
        const e = 2.35;
        const z = (rz * Math.max(0, 1 - Math.abs(x / rx) ** e) ** (1 / e) + 0.004) * side + at(TC, y);
        pts.push([x, y, z]);
      }
      const start = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(N, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / l;
        const ny = (b[0] - a[0]) / l;
        return { p, rx: 0.026, rz: 0.006, ax: [nx, ny, 0] as V, az: [0, 0, side] as V, w: torsoW(p[1]), c: strap };
      });
      g.loft(1, start, 6);
      if (side > 0)
        for (let i = 1; i < N; i++) {
          const p = pts[i];
          g.tube(1, [[p[0] - 0.012, p[1] - 0.022, p[2] + 0.008], [p[0] + 0.012, p[1] + 0.022, p[2] + 0.008]], [0.0075, 0.0075], brass, torsoW(p[1]), 5);
        }
    }
  }

  // -------------------------------------------------------------- الرأس والوجه
  const hw: W = [[B.head, 1]];
  const HY = 1.665;
  g.loft(1, [{ p: [0, 1.47, -0.008], rx: 0.058, rz: 0.058, w: [[B.neck, 0.7], [B.chest, 0.3]], c: skin }, { p: [0, 1.53, -0.004], rx: 0.052, rz: 0.054, w: [[B.neck, 1]], c: skin }, { p: [0, 1.6, 0.004], rx: 0.052, rz: 0.057, w: [[B.head, 0.7], [B.neck, 0.3]], c: skin }], 12);
  g.blob(
    1,
    [0, HY, 0.006],
    [0.077, 0.115, 0.096],
    skin,
    hw,
    22,
    14,
    ([x, y, z]) => {
      const j = smooth(0.005, -0.1, y);
      const f = z > 0 ? 1 : 0;
      let X = x * (1 - 0.27 * j);
      let Z = z * (1 - (f ? 0.02 : 0.32) * j);
      const ex = Math.abs(X) - 0.031;
      const ey = y - 0.012;
      if (f) Z -= 0.012 * Math.exp(-(ex * ex) / 0.0002 - (ey * ey) / 0.00018);
      if (f) Z += 0.006 * Math.exp(-((y - 0.034) ** 2) / 0.00012) * (Math.abs(X) < 0.055 ? 1 : 0);
      if (f && Math.abs(X) > 0.03) X *= 1 + 0.05 * Math.exp(-((y + 0.012) ** 2) / 0.0006);
      return [X, y, Z];
    },
    ([x, y, z]) => (z > 0.06 && y < -0.045 && y > -0.062 && Math.abs(x) < 0.026 ? rgb(o.skin, 0.62) : skin),
  );
  if (o.veil) g.tube(1, [[0, HY + 0.024, 0.093], [0, HY + 0.008, 0.099], [0, HY - 0.006, 0.1]], [0.007, 0.009, 0.007], rgb(o.skin, 1.04), hw, 7);
  else g.tube(1, [[0, HY + 0.024, 0.093], [0, HY + 0.002, 0.103], [0, HY - 0.016, 0.115], [0, HY - 0.026, 0.1]], [0.007, 0.0095, 0.0135, 0.009], rgb(o.skin, 1.04), hw, 7);
  for (const s of [1, -1]) {
    g.blob(1, [0.031 * s, HY + 0.012, 0.0815], [0.0135, 0.0088, 0.008], rgb(0xf2eadc), hw, 8, 5);
    g.blob(1, [0.031 * s, HY + 0.012, 0.0878], [0.0062, 0.0066, 0.0035], rgb(0x1c110b), hw, 7, 4);
    g.tube(1, [[0.014 * s, HY + 0.03, 0.0935], [0.033 * s, HY + 0.035, 0.09], [0.051 * s, HY + 0.029, 0.078]], [0.0045, 0.005, 0.003], hair, hw, 5);
    g.blob(1, [0.078 * s, HY - 0.004, 0.0], [0.012, 0.026, 0.016], skin, hw, 6, 5);
  }
  if (!o.veil) {
    // لحية وشارب
    g.loft(
      1,
      [
        { p: [0, HY - 0.118, 0.022], rx: 0.03, rz: 0.04, w: hw, c: hair },
        { p: [0, HY - 0.098, 0.014], rx: 0.053, rz: 0.076, w: hw, c: hair },
        { p: [0, HY - 0.07, 0.01], rx: 0.064, rz: 0.089, w: hw, c: hair },
        { p: [0, HY - 0.052, 0.008], rx: 0.071, rz: 0.088, w: hw, c: hair },
        { p: [0, HY - 0.015, 0.0], rx: 0.079, rz: 0.03, w: hw, c: hair },
      ],
      16,
      { arc: [-0.12, Math.PI + 0.12], capA: true, radius: (i, a) => 1 + 0.03 * Math.sin(a * 11 + i * 3) },
    );
    g.tube(1, [[-0.034, HY - 0.05, 0.088], [0, HY - 0.037, 0.103], [0.034, HY - 0.05, 0.088]], [0.005, 0.0085, 0.005], hair, hw, 6);
  }

  const h1 = rgb(o.head1);
  const h2 = rgb(o.head2);
  const pat = (a: number): RGB => (Math.sin(a * 9) > 0.45 ? h2 : h1);
  if (o.veil) {
    g.loft(
      0,
      [
        { p: [0, 1.49, 0.0], rx: 0.1, rz: 0.098, w: [[B.neck, 0.5], [B.chest, 0.5]], c: h2 },
        { p: [0, 1.53, 0.004], rx: 0.083, rz: 0.09, w: [[B.neck, 0.7], [B.head, 0.3]], c: h1 },
        { p: [0, 1.565, 0.012], rx: 0.079, rz: 0.1, w: hw, c: h1 },
        { p: [0, 1.61, 0.012], rx: 0.084, rz: 0.108, w: hw, c: h1 },
        { p: [0, 1.645, 0.01], rx: 0.087, rz: 0.108, w: hw, c: h1 },
        { p: [0, 1.66, 0.008], rx: 0.085, rz: 0.1, w: hw, c: h2 },
      ],
      20,
      { radius: (i, a) => 1 + 0.022 * Math.sin(a * 6 + i * 2.3) },
    );
    g.wrap([0, 1.485, 0], 0.095, 0.085, 0.028, [0.12, 0.05], pat, [[B.neck, 0.4], [B.chest, 0.6]], 20, 0.9);
  }
  if (o.head === "turban") {
    g.blob(0, [0, 1.735, -0.002], [0.088, 0.075, 0.104], h1, hw, 16, 8);
    g.wrap([0, 1.722, 0.002], 0.084, 0.101, 0.027, [0.2, 0.04], pat, hw);
    g.wrap([0, 1.752, -0.004], 0.078, 0.092, 0.027, [-0.12, 0.2], () => h1, hw);
    g.wrap([0, 1.772, -0.008], 0.062, 0.074, 0.026, [0.18, -0.24], pat, hw);
    g.tube(0, [[0.06, 1.74, -0.085], [0.085, 1.64, -0.105], [0.1, 1.52, -0.11], [0.112, 1.4, -0.135], [0.115, 1.29, -0.145]], [0.03, 0.036, 0.04, 0.044, 0.046], (i) => (i > 3 ? h2 : h1), (i) => (i < 2 ? hw : i === 2 ? [[B.neck, 0.5], [B.chest, 0.5]] : [[B.chest, 1]]), 7, 0.28);
  } else {
    const big = o.head === "hood" ? 1.12 : 1;
    const ys = [1.8, 1.79, 1.765, 1.73, 1.7, 1.66, 1.61, 1.55, 1.49, 1.44, 1.43];
    const rx = [0.012, 0.05, 0.082, 0.097, 0.1, 0.099, 0.1, 0.112, 0.15, 0.185, 0.187];
    const rz = [0.014, 0.06, 0.1, 0.117, 0.119, 0.114, 0.108, 0.108, 0.12, 0.14, 0.142];
    g.loft(
      0,
      ys.map((y, i) => ({ p: [0, y, -0.004], rx: rx[i] * (i < 7 ? big : 1) * (i > 7 ? k : 1), rz: rz[i] * (i < 7 ? big : 1), w: i < 6 ? hw : i === 6 ? [[B.head, 0.8], [B.neck, 0.2]] : i === 7 ? [[B.head, 0.3], [B.neck, 0.7]] : [[B.chest, 0.85], [B.neck, 0.15]], c: i > 8 ? h2 : h1, gap: i < 3 ? 0.02 : i === 3 ? 0.5 : lerp(0.86, 0.74, (i - 4) / 6) })),
      24,
      { color: (i, a, q) => (i > 2 && Math.sin(a * 7 + i * 1.1) > 0.72 ? h2 : q), radius: (i, a) => 1 + (i > 3 ? 0.035 * Math.sin(a * 8 + i) : 0.012 * Math.sin(a * 5)) },
    );
    g.wrap([0, 1.725, 0], 0.099 * big, 0.118 * big, 0.013, [0.1, 0], () => h2, hw, 22, 1.3);
  }

  const out = g.build();
  cache.set(id, out);
  return out;
}

export function makeSkeleton(): THREE.Bone[] {
  const bones = REST.map(() => new THREE.Bone());
  REST.forEach((r, i) => {
    const p = PARENT[i];
    if (p < 0) bones[i].position.set(r[0], r[1], r[2]);
    else {
      const q = REST[p];
      bones[i].position.set(r[0] - q[0], r[1] - q[1], r[2] - q[2]);
      bones[p].add(bones[i]);
    }
  });
  void clamp;
  return bones;
}
