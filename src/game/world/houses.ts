import * as THREE from "three";
import { DEG, Rng, clamp, lerp, smooth } from "../core/math";
import { FACE, Geo } from "../render/geo";
import type { MatName } from "../render/materials";
import { Group, NAV_PASS, SEE, type Solid, type Surface } from "./collision";
import * as F from "./furniture";
import type { HouseSpec, HouseStyle } from "./layout";

export const FLOOR0 = 0.12;
const SLAB = 0.24;
const FW = 1.25;
const CW = 1.3;
const RUN = 0.28;
const NS = 16;

interface Style {
  t: number;
  H: number;
  low: MatName;
  up: MatName;
  top: MatName;
  taper: number;
  par: number;
  winW: number;
  winH: number;
  sill: number;
  kind: Surface;
  step: MatName;
  roof: MatName;
}

const STYLES: Record<HouseStyle, Style> = {
  sanaa: { t: 0.46, H: 3.2, low: "ashlar", up: "brick", top: "brick", taper: 0, par: 1, winW: 0.92, winH: 1.3, sill: 0.78, kind: "stone", step: "ashlar", roof: "plaster" },
  shibam: { t: 0.5, H: 3.2, low: "mud", up: "mud", top: "plaster", taper: 0.017, par: 1.05, winW: 0.8, winH: 1.35, sill: 0.6, kind: "mud", step: "mud", roof: "mud" },
  stone: { t: 0.5, H: 3.2, low: "rubble", up: "ashlar", top: "ashlar", taper: 0.006, par: 0.85, winW: 0.75, winH: 1.05, sill: 0.95, kind: "stone", step: "ashlar", roof: "mud" },
  farm: { t: 0.46, H: 3.2, low: "ashlar", up: "mud", top: "mud", taper: 0.008, par: 0.85, winW: 0.8, winH: 1.1, sill: 0.9, kind: "mud", step: "mud", roof: "mud" },
  rural: { t: 0.42, H: 3, low: "mud", up: "mud", top: "mud", taper: 0.01, par: 0.6, winW: 0.75, winH: 0.95, sill: 1, kind: "mud", step: "rubble", roof: "mud" },
  barn: { t: 0.45, H: 4, low: "rubble", up: "mud", top: "mud", taper: 0.008, par: 0.6, winW: 0.7, winH: 0.6, sill: 2.5, kind: "mud", step: "rubble", roof: "mud" },
  nawba: { t: 0.5, H: 3.2, low: "rubble", up: "rubble", top: "rubble", taper: 0.025, par: 1.05, winW: 0.45, winH: 0.9, sill: 1.2, kind: "stone", step: "rubble", roof: "mud" },
  keep: { t: 0.6, H: 3.2, low: "rubble", up: "ashlar", top: "ashlar", taper: 0.012, par: 1.1, winW: 0.62, winH: 1.15, sill: 0.95, kind: "stone", step: "ashlar", roof: "ashlar" },
};

export interface Door {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  dir: number;
  w: number;
  h: number;
  solid: Solid;
  open: number;
  target: number;
  tint: number;
  inner: boolean;
  /** منتصف الفتحة في العالم */
  cx: number;
  cz: number;
}

export interface Lamp {
  x: number;
  y: number;
  z: number;
  inner: boolean;
  power: number;
}

export interface Spot {
  floor: number;
  x: number;
  y: number;
  z: number;
}

export interface House {
  spec: HouseSpec;
  y: number;
  group: Group;
  detail: Geo;
  inner: Geo;
  rooms: Spot[];
  roof: Spot;
  door: Spot;
  height: number;
}

interface Op {
  a: number;
  b: number;
  y0: number;
  y1: number;
  door?: boolean;
  /** فتحة ضيقة بلا زخرفة */
  slit?: boolean;
}
type Side = 0 | 1 | 2 | 3;
const SIDES: Side[] = [0, 1, 2, 3];
const SIDE_YAW = [0, Math.PI, Math.PI / 2, -Math.PI / 2];

const m4 = new THREE.Matrix4();
const cache = new Map<string, THREE.BufferGeometry>();

/** إطار جصي بقوس نصف دائري يحوي فتحة النافذة وفتحة القمرية. */
function surround(w: number, h: number, sillDrop: number): THREE.BufferGeometry {
  const key = `${w.toFixed(2)}|${h.toFixed(2)}|${sillDrop}`;
  let g = cache.get(key);
  if (g) return g;
  const m = 0.16;
  const top = h + 0.13;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 - m, -sillDrop);
  s.lineTo(w / 2 + m, -sillDrop);
  s.lineTo(w / 2 + m, top);
  s.absarc(0, top, w / 2 + m, 0, Math.PI, false);
  s.closePath();
  const a = new THREE.Path();
  a.moveTo(-w / 2, 0);
  a.lineTo(-w / 2, h);
  a.lineTo(w / 2, h);
  a.lineTo(w / 2, 0);
  a.closePath();
  const b = new THREE.Path();
  b.absarc(0, top, w / 2 - 0.02, 0, Math.PI, false);
  b.closePath();
  s.holes.push(a, b);
  g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false, curveSegments: 7 });
  cache.set(key, g);
  return g;
}

/** نصف قرص القمرية بإحداثيات خامة الخلية k. */
function moon(r: number, k: number): THREE.BufferGeometry {
  const key = `moon${r.toFixed(2)}|${k}`;
  let g = cache.get(key);
  if (g) return g;
  g = new THREE.CircleGeometry(r, 12, 0, Math.PI);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const px = (k % 2) * 256 + 128 + (p.getX(i) / r) * 118;
    const py = Math.floor(k / 2) * 128 + 126 - (p.getY(i) / r) * 118;
    uv.setXY(i, px / 512, 1 - py / 256);
  }
  cache.set(key, g);
  return g;
}

export function buildHouse(spec: HouseSpec, index: number, baseY: number, shell: Geo, plug: Geo, doors: Door[], lamps: Lamp[]): House {
  const st = STYLES[spec.style];
  const { w: W, d: D, floors: N } = spec;
  const { t, H } = st;
  const yaw = spec.yaw * DEG;
  const mir = !!spec.mirror;
  const rng = new Rng(spec.seed * 7919 + 13);
  const mk = () => new Geo().at(spec.x, baseY, spec.z, yaw, mir);
  shell.at(spec.x, baseY, spec.z, yaw, mir);
  const det = mk();
  const inn = mk();
  plug.at(spec.x, baseY, spec.z, yaw, mir);
  const grp = new Group(spec.x, baseY, spec.z, yaw, mir);
  grp.house = true;
  const tone = rng.range(0.82, 0.98);
  const warm = rng.range(-0.02, 0.05);
  const wallTint = (g: Geo) => g.tint(Math.min(1, tone + warm), tone, tone - warm);
  const fl = (k: number) => FLOOR0 + k * H;
  const lean = (y: number) => st.taper * Math.max(0, y);
  const multi = N > 1;
  const sanaa = spec.style === "sanaa";
  const shibam = spec.style === "shibam";

  const xi0 = -W / 2 + t;
  const xi1 = W / 2 - t;
  const zi0 = -D / 2 + t;
  const zi1 = D / 2 - t;
  const zs = zi1 - 1.1;
  const ze = zs - NS * RUN;
  const xp = xi0 + FW + CW;
  const xr = multi ? xp + 0.16 : xi0;
  const xd = multi ? xi0 + FW + CW / 2 : spec.style === "barn" ? 0 : xi0 + 1.4;
  const zd = rng.range(-0.35, 0.35);

  // ---------------------------------------------------------------- أدوات محلية
  const P = (s: Side, u: number, w: number): [number, number] =>
    s === 0 ? [u, D / 2 - w] : s === 1 ? [u, -D / 2 + w] : s === 2 ? [W / 2 - w, u] : [-W / 2 + w, u];

  const face = (g: Geo, m: MatName, s: Side, u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, inward: boolean, a0: number, a1: number, k = 0.5, v?: [number, number]) => {
    const flip = (s === 1 || s === 2) !== inward;
    const [l, r] = flip ? [u1, u0] : [u0, u1];
    const A = P(s, l, w0);
    const B = P(s, r, w0);
    const C = P(s, r, w1);
    const E = P(s, l, w1);
    const f = flip ? -k : k;
    const v0 = v ? v[0] : y0 * k;
    const v1 = v ? v[1] : y1 * k;
    g.quad(m, [A[0], y0, A[1], B[0], y0, B[1], C[0], y1, C[1], E[0], y1, E[1]], [l * f, v0, r * f, v0, r * f, v1, l * f, v1], [a0, a0, a1, a1]);
  };

  const sbox = (g: Geo, m: MatName, s: Side, u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, a0 = 1, a1 = a0, sc = 2) => {
    const A = P(s, u0, w0);
    const B = P(s, u1, w1);
    g.box(m, Math.min(A[0], B[0]), y0, Math.min(A[1], B[1]), Math.max(A[0], B[0]), y1, Math.max(A[1], B[1]), { a0, a1, s: sc });
  };

  const solid = (s: Side, u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, kind: Surface, flags = 0) => {
    if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
    const A = P(s, u0, w0);
    const B = P(s, u1, w1);
    grp.add(Math.min(A[0], B[0]), y0, Math.min(A[1], B[1]), Math.max(A[0], B[0]), y1, Math.max(A[1], B[1]), kind, flags);
  };

  const stampAt = (g: Geo, m: MatName, geo: THREE.BufferGeometry, s: Side, u: number, y: number, w: number, inward = false, uvK = 0.5, ao = 1) => {
    const [x, z] = P(s, u, w);
    m4.makeRotationY(SIDE_YAW[s] + (inward ? Math.PI : 0)).setPosition(x, y, z);
    g.stamp(m, geo, m4, ao, uvK);
  };

  /** جدار مقسوم إلى شبكة خلايا تتجاوز الفتحات. */
  const grid = (g: Geo, m: MatName, s: Side, u0: number, u1: number, y0: number, y1: number, ops: Op[], w: (y: number) => number, inward: boolean, ao: (y: number) => number) => {
    const cut = (l: number[], a: number, b: number) =>
      [...new Set([a, b, ...l.filter((v) => v > a + 0.005 && v < b - 0.005)])].sort((p, q) => p - q);
    const xs = cut(ops.flatMap((o) => [o.a, o.b]), u0, u1);
    const ys = cut([...ops.flatMap((o) => [o.y0, o.y1]), ...(y0 < 0 ? [0, 1.1] : [])], y0, y1);
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = 0; j < ys.length - 1; j++) {
        const cx = (xs[i] + xs[i + 1]) / 2;
        const cy = (ys[j] + ys[j + 1]) / 2;
        if (ops.some((o) => cx > o.a && cx < o.b && cy > o.y0 && cy < o.y1)) continue;
        face(g, m, s, xs[i], xs[i + 1], ys[j], ys[j + 1], w(ys[j]), w(ys[j + 1]), inward, ao(ys[j]), ao(ys[j + 1]));
      }
  };

  const wallSolids = (s: Side, u0: number, u1: number, y0: number, y1: number, ops: Op[], w0: number, w1: number) => {
    let c = u0;
    for (const o of [...ops].sort((a, b) => a.a - b.a)) {
      solid(s, c, o.a, y0, y1, w0, w1, st.kind);
      solid(s, o.a, o.b, y0, o.y0, w0, w1, st.kind);
      solid(s, o.a, o.b, o.y1, y1, w0, w1, st.kind);
      c = o.b;
    }
    solid(s, c, u1, y0, y1, w0, w1, st.kind);
  };

  /** جدار داخلي من صناديق مع فتحات أبواب. along: محور الامتداد. */
  const inWall = (along: "x" | "z", c0: number, c1: number, u0: number, u1: number, y0: number, y1: number, ops: Op[], g = inn, m: MatName = "plaster", ao = 0.46) => {
    const put = (a: number, b: number, lo: number, hi: number, faces: number) => {
      if (b - a < 0.01 || hi - lo < 0.01) return;
      if (along === "z") {
        g.box(m, c0, lo, a, c1, hi, b, { faces, a0: ao, a1: ao * 0.92 });
        grp.add(c0, lo, a, c1, hi, b, st.kind);
      } else {
        g.box(m, a, lo, c0, b, hi, c1, { faces, a0: ao, a1: ao * 0.92 });
        grp.add(a, lo, c0, b, hi, c1, st.kind);
      }
    };
    let c = u0;
    for (const o of [...ops].sort((p, q) => p.a - q.a)) {
      put(c, o.a, y0, y1, FACE.sides);
      put(o.a, o.b, o.y1, y1, FACE.sides | FACE.ny);
      c = o.b;
    }
    put(c, u1, y0, y1, FACE.sides);
  };

  const addDoor = (id: string, hx: number, hz: number, y: number, leaf: number, h: number, closedYaw: number, dir: number, sol: Solid, inner: boolean, mx: number, mz: number) => {
    const [x, z] = grp.world(hx, hz);
    const [cx, cz] = grp.world(mx, mz);
    doors.push({ id: `${spec.id}.${id}`, x, y: baseY + y, z, yaw: closedYaw, dir, w: leaf, h, solid: sol, open: 0, target: 0, tint: rng.pick([0, 1, 2, 3, 4]), inner, cx, cz });
  };

  const addLamp = (r: F.Rect, y: number, power = 1) => {
    const [x, ly, z] = F.lamp(inn, (r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2);
    const [wx, wz] = grp.world(x, z);
    lamps.push({ x: wx, y: baseY + ly, z: wz, inner: true, power });
  };

  // ---------------------------------------------------------------- الفتحات
  const spread = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((i + 0.5) * (b - a)) / n);
  const ops: Op[][][] = [];
  const big = (k: number) => multi && k === N - 1 && spec.style !== "keep";
  for (let k = 0; k < N; k++) {
    const row: Op[][] = [[], [], [], []];
    const top = big(k);
    const ground = k === 0 && multi;
    const w = ground ? 0.46 : top ? st.winW * 1.22 : st.winW;
    const h = ground ? 0.5 : top ? st.winH + 0.18 : st.winH;
    const yb = fl(k) + (ground ? 2.05 : top ? 0.52 : st.sill);
    const add = (s: Side, u: number, ww = w, hh = h, yy = yb, slit = ground) =>
      row[s].push({ a: u - ww / 2, b: u + ww / 2, y0: yy, y1: yy + hh, slit });
    if (multi) {
      const nF = ground ? 1 : 2;
      for (const u of spread(xr + 0.25, xi1 - 0.15, nF)) {
        add(0, u);
        add(1, u);
      }
      if (k > 0) {
        add(0, xd, 0.6, h * 0.86);
        add(1, xd, 0.6, h * 0.86);
        add(3, zs + 0.5, 0.42, 0.9, fl(k) + 1.05, true);
        add(3, ze - 0.55, 0.42, 0.9, fl(k) + 1.05, true);
      }
      if (top) for (const u of spread(zi0 + 0.4, zi1 - 0.4, 3)) add(2, u);
      else {
        const n = ground ? 1 : zi1 - zi0 > 7 ? 2 : 1;
        for (const u of spread(zi0 + 0.25, zd - 0.2, n)) add(2, u);
        for (const u of spread(zd + 0.2, zi1 - 0.25, n)) add(2, u);
      }
    } else if (spec.style === "barn") {
      for (const u of spread(xi0 + 0.4, xi1 - 0.4, 4)) add(1, u, w, h, yb, true);
      for (const u of spread(zi0 + 0.6, zi1 - 0.6, 2)) add(3, u, w, h, yb, true);
    } else if (spec.style === "nawba") {
      add(1, 0, w, h, yb, true);
      add(3, 0, w, h, yb, true);
    } else {
      add(0, xi1 - 1.2);
      add(1, xi0 + 1.5);
      add(1, xi1 - 1.3);
      add(3, 0.2);
    }
    if (k === 0) {
      const dw = spec.style === "barn" ? 2.3 : 1.14;
      row[0].push({ a: xd - dw / 2, b: xd + dw / 2, y0: fl(0), y1: fl(0) + (spec.style === "barn" ? 2.6 : 2.14), door: true });
    }
    ops.push(row);
  }

  // ---------------------------------------------------------------- الجدران
  const aoExt = (y: number) => lerp(0.5, 1, smooth(-0.2, 2.6, y));
  const aoIn = (k: number) => (y: number) => lerp(0.5, 0.42, clamp((y - fl(k)) / H, 0, 1));
  const matAt = (k: number): MatName => {
    if (k === 0) return st.low;
    if (sanaa && k === 1 && N > 3) return "ashlar";
    if (shibam && k >= N - 1) return "plaster";
    return k === N - 1 && !shibam ? st.top : st.up;
  };

  for (let k = 0; k < N; k++) {
    const y0 = k === 0 ? -1.4 : fl(k);
    const y1 = fl(k + 1);
    for (const s of SIDES) {
      const L = s < 2 ? W : D;
      const o = ops[k][s];
      wallTint(shell);
      if (matAt(k) === "plaster") shell.tint(0.96);
      grid(shell, matAt(k), s, -L / 2 + 0, L / 2, y0, y1, o, lean, false, aoExt);
      inn.tint(0.97, 0.95, 0.92);
      grid(inn, shibam || spec.style === "rural" || spec.style === "barn" ? "mud" : "plaster", s, -L / 2 + t, L / 2 - t, fl(k), y1 - SLAB + 0.02, o, () => t, true, aoIn(k));
      wallSolids(s, s < 2 ? -L / 2 : -L / 2 + t, s < 2 ? L / 2 : L / 2 - t, y0, y1, o, 0, t);
      for (const p of o) {
        // جوانب الفتحة
        shell.tint(0.94, 0.92, 0.88);
        const rm: MatName = sanaa || matAt(k) === "plaster" ? "plaster" : matAt(k);
        const lo = lean(p.y0);
        const q = (u: number, dirU: number) => {
          const A = P(s, u, lo);
          const B = P(s, u, t);
          const plus = (s === 0 || s === 3 ? 1 : -1) * dirU;
          const v = [p.y0 * 0.5, p.y1 * 0.5];
          if (plus > 0) shell.quad(rm, [A[0], p.y0, A[1], B[0], p.y0, B[1], B[0], p.y1, B[1], A[0], p.y1, A[1]], [0, v[0], t / 2, v[0], t / 2, v[1], 0, v[1]], [0.8, 0.5, 0.5, 0.8]);
          else shell.quad(rm, [B[0], p.y0, B[1], A[0], p.y0, A[1], A[0], p.y1, A[1], B[0], p.y1, B[1]], [t / 2, v[0], 0, v[0], 0, v[1], t / 2, v[1]], [0.5, 0.8, 0.8, 0.5]);
        };
        q(p.a, 1);
        q(p.b, -1);
        const A = P(s, p.a, lo);
        const B = P(s, p.b, t);
        const bx = [Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[1], B[1])];
        shell.box(rm, bx[0], p.y0 - 0.02, bx[2], bx[1], p.y0, bx[3], { faces: FACE.py, a1: 0.75 });
        shell.box(rm, bx[0], p.y1, bx[2], bx[1], p.y1 + 0.02, bx[3], { faces: FACE.ny, a0: 0.75 });
        // سدّ داكن يظهر من بعيد عندما يكون الداخل مخفياً
        if (rng.chance(0.34)) plug.tint(1, 0.58, 0.24);
        else plug.tint(0.05, 0.055, 0.075);
        face(plug, "plug", s, p.a, p.b, p.y0, p.y1, t - 0.05, t - 0.05, false, 1, 1, 0, [index, index]);
      }
    }
  }

  // ---------------------------------------------------------------- الأرضيات والأسقف
  const slab = (x0: number, x1: number, z0: number, z1: number, k: number, topMat: MatName, ao = 0.5) => {
    const y = fl(k);
    inn.tint(0.86, 0.8, 0.72);
    shell.tint(0.92, 0.82, 0.7);
    (k === N ? shell : inn).box(topMat, x0, y - SLAB, z0, x1, y, z1, { faces: FACE.py, a1: ao });
    inn.tint(0.95, 0.9, 0.84);
    if (k > 0) inn.box("plaster", x0, y - SLAB, z0, x1, y, z1, { faces: FACE.ny, a0: 0.52 });
    grp.add(x0, k === 0 ? y - 1 : y - SLAB, z0, x1, y, z1, k === N && st.roof === "mud" ? "mud" : "stone");
  };
  wallTint(shell);
  for (let k = 0; k <= N; k++) {
    const roof = k === N;
    const m: MatName = roof ? st.roof : k === 0 ? "ashlar" : "plaster";
    if (!multi || k === 0) slab(xi0, xi1, zi0, zi1, k, m, roof ? 1 : 0.5);
    else {
      slab(xi0 + FW, roof ? xp : xi1, zi0, zi1, k, m, 0.5);
      if (roof) slab(xp, xi1, zi0, zi1, k, m, 0.96);
      slab(xi0, xi0 + FW, zs, zi1, k, m);
      slab(xi0, xi0 + FW, zi0, ze, k, m);
    }
  }

  // ---------------------------------------------------------------- الدرج الداخلي
  if (multi) {
    const rise = H / NS;
    const bx0 = xi0 + FW - 0.03;
    const bx1 = bx0 + 0.1;
    for (let k = 0; k < N; k++) {
      const y0 = fl(k);
      inn.tint(0.92, 0.88, 0.82);
      for (let i = 0; i < NS; i++) {
        const y = y0 + (i + 1) * rise;
        const z1 = zs - i * RUN;
        const z0 = z1 - RUN;
        const lo = k === 0 ? y0 - 0.1 : y - 0.38;
        inn.box(st.step, xi0, y - 0.02, z0, xi0 + FW, y, z1, { faces: FACE.py, s: 1.6, a1: 0.52 });
        inn.box(st.step, xi0, y - rise, z1 - 0.01, xi0 + FW, y, z1, { faces: FACE.pz, s: 1.6, a0: 0.3, a1: 0.46 });
        inn.box("plaster", xi0 + FW - 0.02, lo, z0, xi0 + FW, y, z1, { faces: FACE.px, a0: 0.4 });
        grp.add(xi0, lo, z0, xi0 + FW, y, z1, st.kind);
      }
      if (k > 0) {
        const a = y0 - 0.2;
        const b = y0 + H - 0.38;
        inn.quad("plaster", [xi0, a, zs, xi0, b, ze, xi0 + FW, b, ze, xi0 + FW, a, zs], [0, 0, 0, 2.7, 0.6, 2.7, 0.6, 0], 0.42);
      }
      // درابزين مائل
      const yb = (z: number) => y0 + ((zs - z) / RUN) * rise - (k ? 0.3 : 0);
      const yt = (z: number) => y0 + ((zs - z) / RUN) * rise + rise + 0.82;
      inn.tint(0.95, 0.93, 0.88);
      inn.quad("plaster", [bx1, yb(zs), zs, bx1, yb(ze), ze, bx1, yt(ze), ze, bx1, yt(zs), zs], [0, 0, 2.2, 1.6, 2.2, 2.1, 0, 0.5], 0.5);
      inn.quad("plaster", [bx0, yb(ze), ze, bx0, yb(zs), zs, bx0, yt(zs), zs, bx0, yt(ze), ze], [2.2, 1.6, 0, 0, 0, 0.5, 2.2, 2.1], 0.46);
      inn.quad("plaster", [bx0, yb(zs), zs, bx1, yb(zs), zs, bx1, yt(zs), zs, bx0, yt(zs), zs], [0, 0, 0.1, 0, 0.1, 0.5, 0, 0.5], 0.5);
      inn.quad("plaster", [bx1, yb(ze), ze, bx0, yb(ze), ze, bx0, yt(ze), ze, bx1, yt(ze), ze], [0, 0, 0.1, 0, 0.1, 0.5, 0, 0.5], 0.5);
      inn.tint(0.7, 0.6, 0.5);
      inn.quad("wood", [bx0 - 0.02, yt(zs), zs, bx1 + 0.02, yt(zs), zs, bx1 + 0.02, yt(ze), ze, bx0 - 0.02, yt(ze), ze], [0, 0, 0.1, 0, 0.1, 4, 0, 4], 0.6);
      for (let q = 0; q < 4; q++) {
        const a = zs - q * 4 * RUN;
        const b = a - 4 * RUN;
        grp.add(bx0, y0 + q * 4 * rise, b, bx1, y0 + (q + 1) * 4 * rise + 0.82, a, "plaster", SEE);
      }
      if (k > 0) {
        inn.tint(0.95, 0.93, 0.88);
        inn.box("plaster", bx0, y0, ze, bx1, y0 + 0.86, zs, { faces: FACE.noBottom, a0: 0.42, a1: 0.52 });
        grp.add(bx0, y0, ze, bx1, y0 + 0.86, zs, "plaster", SEE);
      }
    }
    // حواجز فتحة الدرج عند السطح
    const yr = fl(N);
    inn.tint(0.95, 0.93, 0.88);
    inn.box("plaster", bx0, yr, ze, bx1, yr + 0.88, zs + 0.1, { faces: FACE.noBottom, a0: 0.42, a1: 0.52 });
    inn.box("plaster", xi0, yr, zs, bx0, yr + 0.88, zs + 0.1, { faces: FACE.noBottom, a0: 0.42, a1: 0.52 });
    grp.add(bx0, yr, ze, bx1, yr + 0.88, zs + 0.1, "plaster", SEE);
    grp.add(xi0, yr, zs, bx0, yr + 0.88, zs + 0.1, "plaster", SEE);
  }

  // ---------------------------------------------------------------- التقسيم الداخلي والأثاث
  const rooms: Spot[] = [];
  const spot = (k: number, r: F.Rect) => {
    const [x, z] = grp.world((r.x0 + r.x1) / 2 + 0.35, (r.z0 + r.z1) / 2);
    rooms.push({ floor: k, x, y: baseY + fl(k), z });
  };
  for (let k = 0; k < N; k++) {
    const y = fl(k);
    const yt = y + H - SLAB;
    if (multi) {
      const front = (zd + zi1) / 2;
      const back = (zd + zi0) / 2;
      const single = big(k);
      const dh = 2.05;
      const dops: Op[] = single
        ? [{ a: front - 0.55, b: front + 0.55, y0: y, y1: y + dh }]
        : [
            { a: back - 0.52, b: back + 0.52, y0: y, y1: y + dh },
            { a: front - 0.52, b: front + 0.52, y0: y, y1: y + dh },
          ];
      inn.tint(0.97, 0.95, 0.91);
      inWall("z", xp, xp + 0.16, zi0, zi1, y, yt, dops);
      dops.forEach((o, i) => {
        inn.tint(0.72, 0.6, 0.48);
        for (const [a, b] of [
          [o.a - 0.06, o.a],
          [o.b, o.b + 0.06],
        ])
          inn.box("wood", xp - 0.03, y, a, xp + 0.19, o.y1, b, { faces: FACE.sides, s: 1.2, a0: 0.5 });
        inn.box("wood", xp - 0.03, o.y1, o.a - 0.06, xp + 0.19, o.y1 + 0.08, o.b + 0.06, { s: 1.2, a0: 0.5 });
        if ((k + i + spec.seed) % 2 === 0 || single) {
          const sol = grp.add(xp + 0.05, y, o.a, xp + 0.11, y + dh, o.b, "wood", NAV_PASS);
          addDoor(`${k}${i}`, xp + 0.08, o.b - 0.02, y, o.b - o.a - 0.05, dh - 0.02, yaw + Math.PI / 2, mir ? 1 : -1, sol, true, xp + 0.08, (o.a + o.b) / 2);
        }
      });
      const rects: F.Rect[] = single
        ? [{ x0: xr, x1: xi1, z0: zi0, z1: zi1 }]
        : [
            { x0: xr, x1: xi1, z0: zi0, z1: zd - 0.07 },
            { x0: xr, x1: xi1, z0: zd + 0.07, z1: zi1 },
          ];
      if (!single) {
        inn.tint(0.97, 0.95, 0.91);
        inWall("x", zd - 0.07, zd + 0.07, xr, xi1, y, yt, []);
      }
      rects.forEach((r, i) => {
        F.beams(inn, r, yt);
        spot(k, r);
        if (spec.style === "keep") F.armory(inn, grp, r, y, rng);
        else if (k === 0) F.storage(inn, grp, r, y, rng);
        else if (single) F.mafraj(inn, grp, r, y, rng);
        else if (k === 1 && i === 0) {
          const [fx, fy, fz] = F.kitchen(inn, grp, r, y, rng);
          const [wx, wz] = grp.world(fx, fz);
          lamps.push({ x: wx, y: baseY + fy + 0.3, z: wz, inner: true, power: 0.7 });
        } else if ((k + i) % 2 === 0) F.bedroom(inn, grp, r, y, rng);
        else F.mafraj(inn, grp, r, y, rng);
        addLamp(r, yt - 0.1);
      });
      if (k % 2 === 0) addLamp({ x0: xi0 + FW, x1: xp, z0: ze - 0.9, z1: ze }, yt, 0.8);
    } else {
      const r: F.Rect = { x0: xi0, x1: xi1, z0: zi0, z1: zi1 };
      F.beams(inn, r, yt);
      spot(k, r);
      if (spec.style === "barn") F.barn(inn, grp, r, y, rng);
      else if (spec.style === "nawba") {
        F.crate(inn, grp, xi1 - 0.5, y, zi0 + 0.5, 0.6);
        F.jar(inn, grp, xi0 + 0.4, y, zi0 + 0.4, 1.1);
      } else {
        F.mafraj(inn, grp, { x0: 0.4, x1: xi1, z0: zi0, z1: zi1 - 1.2 }, y, rng);
        F.jar(inn, grp, xi0 + 0.4, y, zi0 + 0.4, 1.2);
        F.jar(inn, grp, xi0 + 0.95, y, zi0 + 0.38, 1);
        F.crate(inn, grp, xi0 + 0.45, y, zi1 - 2.6, 0.6);
      }
      addLamp(r, yt - 0.1, 1.2);
    }
  }

  // ---------------------------------------------------------------- الباب الخارجي
  {
    const o = ops[0][0].find((q) => q.door)!;
    const barnD = spec.style === "barn";
    const dw = o.b - o.a;
    const y = fl(0);
    const h = o.y1 - o.y0 - 0.03;
    const zc = D / 2 - 0.24;
    if (barnD) {
      const mid = (o.a + o.b) / 2;
      const s1 = grp.add(o.a, y, zc - 0.05, mid, y + h, zc + 0.05, "wood", NAV_PASS);
      const s2 = grp.add(mid, y, zc - 0.05, o.b, y + h, zc + 0.05, "wood", NAV_PASS);
      addDoor("L", o.a + 0.03, zc, y, dw / 2 - 0.04, h, yaw, 1, s1, false, mid - dw / 4, zc);
      addDoor("R", o.b - 0.03, zc, y, dw / 2 - 0.04, h, yaw + Math.PI, -1, s2, false, mid + dw / 4, zc);
    } else {
      const sol = grp.add(o.a, y, zc - 0.05, o.b, y + h, zc + 0.05, "wood", NAV_PASS);
      addDoor("main", o.a + 0.03, zc, y, dw - 0.06, h, mir ? yaw + Math.PI : yaw, mir ? -1 : 1, sol, false, xd, zc);
    }
    // عتبة ودرجة
    shell.tint(0.8, 0.76, 0.7);
    shell.box("ashlar", o.a - 0.15, -0.5, D / 2 - 0.05, o.b + 0.15, 0.06, D / 2 + 0.38, { faces: FACE.noBottom, a0: 0.6, a1: 0.9 });
    const [lx, lz] = grp.world(xd, D / 2 + 0.5);
    lamps.push({ x: lx, y: baseY + 2.75, z: lz, inner: false, power: 0.9 });
    // فانوس خارجي على كتيفة
    det.paint(0x2c2118);
    det.box("paint", xd - 0.02, 2.95, D / 2, xd + 0.02, 2.99, D / 2 + 0.42, {});
    F.lamp(det, xd, 2.96, D / 2 + 0.4, 0.06);
  }

  // ---------------------------------------------------------------- زخارف الواجهات
  const farArch = (s: Side, u: number, y: number, w: number, h: number, wd: number) => {
    shell.tint(0.97, 0.95, 0.9);
    const m = 0.15;
    face(shell, "plaster", s, u - w / 2 - m, u - w / 2, y - 0.1, y + h + 0.13, wd, wd, false, 1, 1);
    face(shell, "plaster", s, u + w / 2, u + w / 2 + m, y - 0.1, y + h + 0.13, wd, wd, false, 1, 1);
    const [x, z] = P(s, u, wd);
    m4.makeRotationY(SIDE_YAW[s]).setPosition(x, y + h + 0.05, z);
    shell.stamp("plaster", archFan(w / 2 + m), m4, 1, 0.5);
  };

  for (let k = 0; k < N; k++) {
    for (const s of SIDES)
      for (const p of ops[k][s]) {
        const u = (p.a + p.b) / 2;
        const w = p.b - p.a;
        const h = p.y1 - p.y0;
        const o = lean(p.y0);
        if (p.slit) {
          det.tint(0.9, 0.87, 0.82);
          sbox(det, sanaa ? "plaster" : "ashlar", s, p.a - 0.12, p.b + 0.12, p.y1, p.y1 + 0.13, o - 0.05, o + 0.1);
          continue;
        }
        const wide = p.door && spec.style === "barn";
        if (sanaa || (p.door && !wide && spec.style !== "nawba" && spec.style !== "rural")) {
          det.tint(0.99, 0.97, 0.93);
          stampAt(det, "plaster", surround(w, h, p.door ? 0.02 : 0.13), s, u, p.y0, o);
          const c = rng.int(0, 3);
          stampAt(det, "glassOut", moon(w / 2 - 0.01, c), s, u, p.y1 + 0.13, o - 0.02, false, 1);
          stampAt(inn, "glassIn", moon(w / 2 - 0.01, c), s, u, p.y1 + 0.13, t + 0.012, true, 1, 0.7);
          farArch(s, u, p.y0, w, h, o - 0.007);
        } else if (shibam) {
          det.tint(0.97, 0.95, 0.9);
          if (k >= N - 2 || p.door) for (const [a, b] of [[p.a - 0.12, p.a], [p.b, p.b + 0.12]]) sbox(det, "plaster", s, a, b, p.y0 - 0.12, p.y1 + 0.12, o - 0.025, o + 0.05);
          det.tint(0.74, 0.62, 0.5);
          sbox(det, "wood", s, p.a, p.b, p.y1 - 0.2, p.y1, o + 0.08, o + 0.16, 0.8, 0.8, 1);
          sbox(det, "wood", s, u - 0.03, u + 0.03, p.y0, p.y1, o + 0.08, o + 0.15, 0.8, 0.8, 1);
          det.tint(0.95, 0.85, 0.75);
          sbox(det, "lattice", s, p.a, p.b, p.y0, p.y0 + h * 0.4, o + 0.1, o + 0.14, 0.8, 0.8, 0.8);
          solid(s, p.a, p.b, p.y0, p.y0 + h * 0.4, 0.08, 0.16, "wood", SEE);
          if (k >= N - 2) farArch(s, u, p.y0, w, h * 0.9, o - 0.007);
        } else if (!wide) {
          det.tint(0.97, 0.95, 0.9);
          for (const [a, b, c, d] of [
            [p.a - 0.13, p.a, p.y0 - 0.1, p.y1 + 0.16],
            [p.b, p.b + 0.13, p.y0 - 0.1, p.y1 + 0.16],
            [p.a, p.b, p.y1, p.y1 + 0.16],
          ])
            sbox(det, spec.style === "keep" || spec.style === "nawba" ? "ashlar" : "plaster", s, a, b, c, d, o - 0.035, o + 0.05);
          det.tint(0.7, 0.58, 0.46);
          sbox(det, "wood", s, p.a - 0.2, p.b + 0.2, p.y1 + 0.16, p.y1 + 0.28, o - 0.06, o + 0.1, 1, 1, 1);
          if (spec.style === "stone") farArch(s, u, p.y0, w, h, o - 0.007);
        }
        if (!p.door && !p.slit) {
          // إطار خشبي ودرفتان مفتوحتان للداخل
          det.tint(0.7, 0.58, 0.46);
          for (const [a, b] of [[p.a, p.a + 0.05], [p.b - 0.05, p.b]]) sbox(det, "wood", s, a, b, p.y0, p.y1, o + 0.17, o + 0.24, 0.75, 0.75, 1);
          sbox(det, "wood", s, p.a, p.b, p.y0, p.y0 + 0.05, o + 0.17, o + 0.24, 0.75, 0.75, 1);
          sbox(det, "wood", s, p.a, p.b, p.y1 - 0.05, p.y1, o + 0.17, o + 0.24, 0.75, 0.75, 1);
          if (!shibam) {
            inn.tint(...(rng.pick([[0.55, 0.62, 0.5], [0.7, 0.55, 0.42], [0.45, 0.58, 0.62]]) as [number, number, number]));
            for (const [a, b] of [[p.a - 0.01, p.a + 0.03], [p.b - 0.03, p.b + 0.01]]) sbox(inn, "wood", s, a, b, p.y0, p.y1, t - 0.02, t + Math.min(0.34, w * 0.42), 0.55, 0.55, 1);
          }
        }
      }

    // أشرطة زخرفية بين الطوابق
    if (sanaa) {
      const y = fl(k + 1);
      const row = k === 0 ? 3 : (k * 2 + spec.seed) % 3;
      for (const s of SIDES) {
        const L = (s < 2 ? W : D) / 2 + 0.05;
        shell.tint(0.99, 0.97, 0.94);
        face(shell, "frieze", s, -L, L, y - 0.3, y + 0.22, -0.05, -0.05, false, 0.95, 1, 0.5, [(row + 1) / 4 - 0.006, row / 4 + 0.006]);
        sbox(shell, "plaster", s, -L - 0.02, L + 0.02, y + 0.21, y + 0.27, -0.075, 0.02);
        sbox(shell, "plaster", s, -L - 0.02, L + 0.02, y - 0.35, y - 0.29, -0.075, 0.02, 0.8, 0.9);
      }
    } else if (shibam && k === N - 2) {
      for (const s of SIDES) {
        const L = (s < 2 ? W : D) / 2;
        const o = lean(fl(k + 1));
        shell.tint(0.97, 0.95, 0.9);
        sbox(shell, "plaster", s, -L + o - 0.04, L - o + 0.04, fl(k + 1) - 0.16, fl(k + 1) + 0.02, o - 0.04, o + 0.1);
      }
    } else if ((spec.style === "stone" || spec.style === "farm" || spec.style === "keep") && k < N) {
      for (const s of SIDES) {
        const L = (s < 2 ? W : D) / 2;
        const o = lean(fl(k + 1));
        shell.tint(0.82, 0.78, 0.72);
        sbox(shell, "ashlar", s, -L + o - 0.05, L - o + 0.05, fl(k + 1) - 0.1, fl(k + 1) + 0.06, o - 0.05, o + 0.1);
      }
    }
  }

  // نهايات العوارض الخشبية
  if (!sanaa && !shibam) {
    det.tint(0.62, 0.5, 0.4);
    for (const s of [0, 1] as Side[])
      for (let u = -W / 2 + 0.5; u < W / 2 - 0.3; u += 0.7) sbox(det, "wood", s, u - 0.06, u + 0.06, fl(N) - 0.32, fl(N) - 0.18, lean(fl(N)) - 0.26, 0.2, 1, 1, 1);
  }

  // ---------------------------------------------------------------- السطح
  const yr = fl(N);
  const extSteps = Math.round((H + FLOOR0) / 0.2);
  const extRun = spec.style === "nawba" ? 0.24 : 0.28;
  const extEnd = D / 2 - extSteps * extRun;
  const headX = xp + 0.3;
  const capTop = (s: Side, u0: number, u1: number, y0: number, h: number, open?: [number, number]) => {
    const o = lean(yr);
    const parts: [number, number][] = open ? [[u0, open[0]], [open[1], u1]] : [[u0, u1]];
    for (const [a, b] of parts) {
      if (b - a < 0.1) continue;
      wallTint(shell);
      const m: MatName = shibam ? "plaster" : st.top;
      if (shibam) shell.tint(0.97, 0.95, 0.9);
      face(shell, m, s, a, b, y0, y0 + h, o, o, false, 1, 1);
      face(shell, m, s, a, b, y0, y0 + h, o + 0.3, o + 0.3, true, 0.75, 0.95);
      const cap: MatName = sanaa || shibam ? "plaster" : m;
      shell.tint(0.98, 0.96, 0.91);
      if (cap !== "plaster") wallTint(shell);
      sbox(shell, cap, s, a, b, y0 + h, y0 + h + 0.08, o - 0.04, o + 0.34);
      solid(s, a, b, y0, y0 + h + 0.08, 0, o + 0.32, st.kind, SEE);
      const cnt = Math.max(1, Math.round((b - a) / 0.72));
      if (sanaa || spec.style === "keep" || shibam)
        for (let i = 0; i < cnt; i++) {
          const u = a + ((i + 0.5) * (b - a)) / cnt;
          if (sanaa) {
            sbox(shell, "plaster", s, u - 0.17, u + 0.17, y0 + h + 0.08, y0 + h + 0.24, o + 0.02, o + 0.2);
            sbox(shell, "plaster", s, u - 0.07, u + 0.07, y0 + h + 0.24, y0 + h + 0.44, o + 0.05, o + 0.17);
          } else if (shibam) sbox(shell, "plaster", s, u - 0.1, u + 0.1, y0 + h + 0.08, y0 + h + 0.2, o + 0.04, o + 0.24);
          else sbox(shell, m, s, u - 0.2, u + 0.2, y0 + h + 0.08, y0 + h + 0.5, o, o + 0.3);
        }
    }
  };

  if (multi) {
    // منظر فوق بيت الدرج
    const hh = 2.45;
    const o = lean(yr);
    const m: MatName = shibam ? "plaster" : st.top;
    const slit: Op = { a: xd - 0.3, b: xd + 0.3, y0: yr + 0.9, y1: yr + 1.9 };
    const inMat: MatName = shibam ? "mud" : "plaster";
    for (const s of [0, 1] as Side[]) {
      wallTint(shell);
      if (shibam) shell.tint(0.96);
      grid(shell, m, s, -W / 2, headX, yr, yr + hh, [slit], () => o, false, () => 1);
      inn.tint(0.97, 0.95, 0.91);
      grid(inn, inMat, s, xi0, xp, yr, yr + hh, [slit], () => t, true, () => 0.5);
      wallSolids(s, -W / 2, headX, yr, yr + hh, [slit], 0, t);
      if (sanaa) {
        det.tint(0.99, 0.97, 0.93);
        stampAt(det, "plaster", surround(0.6, 1, 0.1), s, xd, slit.y0, o);
        stampAt(det, "glassOut", moon(0.29, rng.int(0, 3)), s, xd, slit.y1 + 0.13, o - 0.02, false, 1);
        farArch(s, xd, slit.y0, 0.6, 1, o - 0.007);
      }
    }
    wallTint(shell);
    if (shibam) shell.tint(0.96);
    grid(shell, m, 3, -D / 2, D / 2, yr, yr + hh, [], () => o, false, () => 1);
    inn.tint(0.97, 0.95, 0.91);
    grid(inn, inMat, 3, zi0, zi1, yr, yr + hh, [], () => t, true, () => 0.5);
    solid(3, zi0, zi1, yr, yr + hh, 0, t, st.kind);
    wallTint(shell);
    if (shibam) shell.tint(0.96);
    inWall("z", xp, headX, zi0, zi1, yr, yr + hh, [{ a: -0.55, b: 0.55, y0: yr, y1: yr + 2.05 }], shell, m, 0.92);
    // سقف المنظر
    shell.tint(0.92, 0.84, 0.74);
    shell.box(st.roof, -W / 2 - 0.05, yr + hh, -D / 2 - 0.05, headX + 0.08, yr + hh + 0.2, D / 2 + 0.05, { a0: 1 });
    inn.box("plaster", xi0, yr + hh - 0.01, zi0, xp, yr + hh, zi1, { faces: FACE.ny, a0: 0.5 });
    grp.add(-W / 2, yr + hh, -D / 2, headX, yr + hh + 0.2, D / 2, "mud");
    if (sanaa)
      for (const s of SIDES) {
        shell.tint(0.99, 0.97, 0.93);
        const [a, b] = s < 2 ? [-W / 2, headX] : [-D / 2, D / 2];
        const wd = s === 2 ? W / 2 - headX - 0.05 : -0.05;
        face(shell, "frieze", s, a, b, yr + hh - 0.42, yr + hh, wd, wd, false, 1, 1, 0.5, [0.744, 0.506]);
        const n = Math.round((b - a) / 0.8);
        for (let i = 0; i < n; i++) {
          const u = a + ((i + 0.5) * (b - a)) / n;
          sbox(shell, "plaster", s, u - 0.16, u + 0.16, yr + hh + 0.2, yr + hh + 0.4, wd + 0.06, wd + 0.22);
          sbox(shell, "plaster", s, u - 0.06, u + 0.06, yr + hh + 0.4, yr + hh + 0.62, wd + 0.08, wd + 0.2);
        }
      }
    capTop(0, headX, W / 2, yr, st.par);
    capTop(1, headX, W / 2, yr, st.par);
    capTop(2, -D / 2, D / 2, yr, st.par);
    F.roofBits(det, grp, { x0: headX, x1: W / 2 - 0.35, z0: -D / 2 + 0.35, z1: D / 2 - 0.35 }, yr, rng);
  } else {
    capTop(0, -W / 2, W / 2, yr, st.par);
    capTop(1, -W / 2, W / 2, yr, st.par);
    capTop(2, -D / 2, D / 2, yr, st.par, [extEnd - 1.05, extEnd - 0.02]);
    capTop(3, -D / 2, D / 2, yr, st.par);
    // درج خارجي إلى السطح
    shell.tint(0.92, 0.88, 0.82);
    const x0 = W / 2 - 0.05;
    const x1 = W / 2 + 1.08;
    const rise = yr / extSteps;
    for (let i = 0; i < extSteps; i++) {
      const y = (i + 1) * rise;
      const z1 = D / 2 - i * extRun;
      shell.box(st.step, x0, -0.8, z1 - extRun, x1, y, z1, { faces: FACE.py | FACE.pz | FACE.px, a0: 0.62, a1: 0.95 });
      grp.add(x0, -0.8, z1 - extRun, x1, y, z1, "stone");
    }
    shell.box(st.step, x0, -0.8, extEnd - 1.1, x1, yr, extEnd, { faces: FACE.py | FACE.px | FACE.nz, a0: 0.62, a1: 0.95 });
    grp.add(x0 - 0.35, yr - 0.4, extEnd - 1.1, x1, yr, extEnd, "stone");
    grp.add(x0, -0.8, extEnd - 1.1, x1, yr, extEnd, "stone");
    // سطح تحت فتحة السور
    shell.box(st.roof, W / 2 - t, yr - 0.1, extEnd - 1.1, W / 2, yr, extEnd, { faces: FACE.py });
  }
  // حافة السطح فوق سماكة الجدار
  shell.tint(0.92, 0.89, 0.84);
  for (const s of SIDES) {
    const L = (s < 2 ? W : D) / 2;
    sbox(shell, st.roof, s, -L + 0.02, L - 0.02, yr - 0.03, yr - 0.002, lean(yr) + 0.02, t);
  }

  const [rx, rz] = grp.world(multi ? (headX + W / 2) / 2 : 0, 0.4);
  const [dx, dz] = grp.world(xd, D / 2 + 1.3);
  return {
    spec,
    y: baseY,
    group: grp,
    detail: det,
    inner: inn,
    rooms,
    roof: { floor: N, x: rx, y: baseY + yr, z: rz },
    door: { floor: 0, x: dx, y: baseY, z: dz },
    height: yr + 3,
  };
}

function archFan(r: number): THREE.BufferGeometry {
  const key = `fan${r.toFixed(2)}`;
  let g = cache.get(key);
  if (!g) {
    g = new THREE.CircleGeometry(r, 7, 0, Math.PI);
    cache.set(key, g);
  }
  return g;
}
