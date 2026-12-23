import * as THREE from "three";
import { Rng, TAU } from "../core/math";
import { FACE, Geo } from "../render/geo";
import type { Group } from "./collision";

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const SPHERE = new THREE.SphereGeometry(1, 9, 6);
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();

const xf = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) =>
  m4.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(sx, sy, sz));

const IN = 0.62;

export function jar(g: Geo, grp: Group | null, x: number, y: number, z: number, k = 1, hex = 0xa8623c) {
  g.paint(hex);
  g.lathe(
    "paint",
    x,
    y,
    z,
    [
      [0.1 * k, 0],
      [0.2 * k, 0.12 * k],
      [0.25 * k, 0.3 * k],
      [0.19 * k, 0.48 * k],
      [0.1 * k, 0.56 * k],
      [0.13 * k, 0.63 * k],
      [0.09 * k, 0.62 * k],
      [0.07 * k, 0.5 * k],
    ],
    9,
    IN,
  );
  grp?.add(x - 0.17 * k, y, z - 0.17 * k, x + 0.17 * k, y + 0.6 * k, z + 0.17 * k, "stone", 2);
}

export function sack(g: Geo, x: number, y: number, z: number, ry: number, k = 1, hex = 0xb79a6b) {
  g.paint(hex);
  g.stamp("cloth", SPHERE, xf(x, y + 0.17 * k, z, 0.42 * k, 0.19 * k, 0.27 * k, ry), IN, 2);
}

export function crate(g: Geo, grp: Group | null, x: number, y: number, z: number, k = 0.6, hex = 0xc8a271, ao = IN) {
  const h = k / 2;
  g.paint(hex, 1.9);
  g.box("wood", x - h, y, z - h, x + h, y + k, z + h, { s: 1, a0: ao * 0.8, a1: ao });
  g.paint(0x9c7446, 1.7);
  for (const [a, b] of [
    [y, y + 0.07],
    [y + k - 0.07, y + k + 0.012],
  ])
    g.box("wood", x - h - 0.02, a, z - h - 0.02, x + h + 0.02, b, z + h + 0.02, { s: 1, a0: ao });
  grp?.add(x - h, y, z - h, x + h, y + k, z + h, "wood");
}

export function hay(g: Geo, grp: Group | null, x: number, y: number, z: number, ry = 0) {
  g.paint(0xc9a853);
  const w = 0.55;
  if (ry) g.box("cloth", x - 0.35, y, z - w, x + 0.35, y + 0.5, z + w, { s: 0.8, a0: 0.5, a1: 0.8 });
  else g.box("cloth", x - w, y, z - 0.35, x + w, y + 0.5, z + 0.35, { s: 0.8, a0: 0.5, a1: 0.8 });
  if (ry) grp?.add(x - 0.35, y, z - w, x + 0.35, y + 0.5, z + w, "cloth");
  else grp?.add(x - w, y, z - 0.35, x + w, y + 0.5, z + 0.35, "cloth");
}

/** فانوس معلّق؛ يعيد موضع الضوء. */
export function lamp(g: Geo, x: number, y: number, z: number, drop = 0.7): [number, number, number] {
  g.paint(0x3a2a1a);
  g.tube("paint", [[x, y, z], [x, y - drop, z]], [0.012], 4, 0.5);
  const b = y - drop;
  g.paint(0xb98a3c);
  g.lathe("paint", x, b - 0.3, z, [[0.02, 0], [0.09, 0.02], [0.1, 0.05], [0.07, 0.07]], 8, 0.8);
  g.lathe("paint", x, b - 0.08, z, [[0.1, 0], [0.11, 0.02], [0.03, 0.1], [0.012, 0.12]], 8, 0.8);
  g.tint(1, 0.72, 0.36);
  g.lathe("lamp", x, b - 0.24, z, [[0.06, 0], [0.085, 0.07], [0.07, 0.16]], 8);
  return [x, b - 0.18, z];
}

/** سقف بعوارض خشبية */
export function beams(g: Geo, r: Rect, y: number) {
  const along = r.x1 - r.x0 > r.z1 - r.z0;
  const len = along ? r.x1 - r.x0 : r.z1 - r.z0;
  const n = Math.max(3, Math.round(len / 0.75));
  g.tint(0.72, 0.62, 0.52);
  for (let i = 0; i < n; i++) {
    const c = (along ? r.x0 : r.z0) + ((i + 0.5) * len) / n;
    if (along) g.box("wood", c - 0.06, y - 0.15, r.z0, c + 0.06, y, r.z1, { faces: FACE.px | FACE.nx | FACE.ny, s: 1.5, a0: 0.42 });
    else g.box("wood", r.x0, y - 0.15, c - 0.06, r.x1, y, c + 0.06, { faces: FACE.pz | FACE.nz | FACE.ny, s: 1.5, a0: 0.42 });
  }
}

/** المفرج/الديوان: مجلس أرضي بالفرش والمتكآت حول الغرفة. */
export function mafraj(g: Geo, grp: Group, r: Rect, y: number, rng: Rng) {
  const seat = 0.72;
  const tint = rng.pick([
    [1, 1, 1],
    [0.8, 0.95, 1],
    [1, 0.92, 0.72],
  ]);
  const put = (x0: number, z0: number, x1: number, z1: number, h0: number, h1: number) => {
    g.tint(tint[0], tint[1], tint[2]);
    g.box("carpet", x0, y + h0, z0, x1, y + h1, z1, { faces: FACE.noBottom, s: 1.3, a0: 0.42, a1: 0.62 });
  };
  const zs: [number, number][] = [
    [r.z0, r.z0 + seat],
    [r.z1 - seat, r.z1],
  ];
  for (const [a, b] of zs) {
    put(r.x0 + 1.15, a, r.x1, b, 0, 0.17);
    grp.add(r.x0 + 1.15, y, a, r.x1, y + 0.17, b, "cloth", 2);
    const back = a === r.z0;
    put(r.x0 + 1.15, back ? a : b - 0.13, r.x1, back ? a + 0.13 : b, 0.17, 0.6);
    for (let x = r.x0 + 1.9; x < r.x1 - 0.8; x += 1.35) {
      g.paint(0x5b1f1c);
      g.box("cloth", x - 0.1, y + 0.17, a + 0.12, x + 0.1, y + 0.42, b - 0.08, { faces: FACE.noBottom, s: 1, a0: 0.55 });
    }
  }
  put(r.x1 - seat, r.z0 + seat, r.x1, r.z1 - seat, 0, 0.17);
  put(r.x1 - 0.13, r.z0 + seat, r.x1, r.z1 - seat, 0.17, 0.6);
  grp.add(r.x1 - seat, y, r.z0 + seat, r.x1, y + 0.17, r.z1 - seat, "cloth", 2);
  // سجادة وطاولة شاي
  const cx = (r.x0 + 0.6 + r.x1 - seat) / 2;
  const cz = (r.z0 + r.z1) / 2;
  const w = (r.x1 - r.x0) * 0.3;
  const d = Math.max(0.7, (r.z1 - r.z0) / 2 - seat - 0.15);
  g.tint(0.95, 0.9, 0.9);
  g.box("carpet", cx - w, y, cz - d, cx + w, y + 0.014, cz + d, { faces: FACE.py, s: 1.7, a1: 0.62 });
  g.paint(0xb48a3f);
  g.lathe("paint", cx, y, cz, [[0.13, 0], [0.09, 0.12], [0.36, 0.24], [0.38, 0.27], [0, 0.27]], 14, 0.75);
  g.paint(0xd8d2c4);
  g.lathe("paint", cx - 0.08, y + 0.27, cz, [[0.05, 0], [0.09, 0.06], [0.07, 0.13], [0.03, 0.17], [0.012, 0.2]], 8, 0.8);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.3 + 0.5;
    g.paint(0xeee6d2);
    g.lathe("paint", cx + Math.cos(a) * 0.23, y + 0.27, cz + Math.sin(a) * 0.23, [[0.02, 0], [0.032, 0.05], [0.026, 0.048]], 6, 0.8);
  }
  grp.add(cx - 0.32, y, cz - 0.32, cx + 0.32, y + 0.27, cz + 0.32, "wood", 2);
}

export function storage(g: Geo, grp: Group, r: Rect, y: number, rng: Rng) {
  const n = rng.int(3, 5);
  for (let i = 0; i < n; i++) jar(g, grp, r.x1 - 0.35 - i * 0.55, y, r.z0 + 0.34, rng.range(0.9, 1.3), rng.pick([0xa8623c, 0x9a5532, 0x8a6a4c]));
  const bx = r.x1 - 0.5;
  for (let i = 0; i < 3; i++)
    for (let k = 0; k < 3 - i; k++) sack(g, bx, y + i * 0.3, r.z1 - 0.55 - k * 0.62 - i * 0.3, rng.range(-0.15, 0.15) + Math.PI / 2 * 0, 1, rng.pick([0xb79a6b, 0xa88a5a, 0xc4aa7c]));
  grp.add(bx - 0.42, y, r.z1 - 2.1, bx + 0.42, y + 0.5, r.z1 - 0.2, "cloth");
  if (r.x1 - r.x0 > 3.4) {
    const c = r.x0 + 1.5;
    crate(g, grp, c, y, r.z0 + 0.45, 0.62);
    if (rng.chance(0.6)) crate(g, grp, c + 0.06, y + 0.62, r.z0 + 0.45, 0.5, 0xb98f5d);
  }
}

export function kitchen(g: Geo, grp: Group, r: Rect, y: number, rng: Rng): [number, number, number] {
  // تنور الخبز
  const tx = r.x1 - 0.6;
  const tz = r.z0 + 0.6;
  g.tint(0.86, 0.72, 0.6);
  g.lathe("mud", tx, y, tz, [[0.48, 0], [0.46, 0.45], [0.36, 0.85], [0.3, 0.9], [0.25, 0.86], [0.24, 0.5]], 14, 0.55, 1.4);
  g.tint(1, 0.34, 0.08);
  g.lathe("lamp", tx, y + 0.5, tz, [[0.24, 0], [0, 0.03]], 10);
  grp.add(tx - 0.42, y, tz - 0.42, tx + 0.42, y + 0.9, tz + 0.42, "mud");
  // مصطبة وأوانٍ
  const x0 = r.x0 + 1.6;
  const x1 = r.x1 - 1.25;
  if (x1 - x0 > 0.7) {
    g.tint(0.86, 0.78, 0.7);
    g.box("mud", x0, y, r.z0, x1, y + 0.78, r.z0 + 0.55, { faces: FACE.noBottom, a0: 0.4, a1: 0.6 });
    g.tint(0.9);
    g.box("plaster", x0 - 0.03, y + 0.78, r.z0, x1 + 0.03, y + 0.84, r.z0 + 0.6, { a0: 0.62 });
    grp.add(x0, y, r.z0, x1, y + 0.84, r.z0 + 0.58, "stone");
    for (let x = x0 + 0.25; x < x1 - 0.1; x += 0.42) {
      g.paint(rng.pick([0x3b3733, 0x7a4a2c, 0x8d6b3a]));
      const k = rng.range(0.7, 1.1);
      g.lathe("paint", x, y + 0.84, r.z0 + 0.28, [[0.08 * k, 0], [0.14 * k, 0.07 * k], [0.13 * k, 0.15 * k], [0.1 * k, 0.17 * k]], 9, 0.65);
    }
  }
  // حطب
  for (let i = 0; i < 7; i++) {
    g.paint(0x6b4a2e);
    const yy = y + 0.06 + Math.floor(i / 4) * 0.1;
    g.tube("bark", [[r.x1 - 0.95, yy, r.z1 - 0.2 - (i % 4) * 0.12], [r.x1 - 0.1, yy, r.z1 - 0.18 - (i % 4) * 0.12]], [0.05, 0.045], 5, 0.5);
  }
  jar(g, grp, r.x0 + 1.5, y, r.z1 - 0.35, 1.25);
  return [tx, y + 0.95, tz];
}

export function bedroom(g: Geo, grp: Group, r: Rect, y: number, rng: Rng) {
  const col = rng.pick([0x2f5d7c, 0x7a2f2a, 0x3d6b4e, 0x8a6a2a]);
  const x1 = r.x1 - 0.12;
  const x0 = x1 - 1.9;
  const z0 = r.z0 + 0.12;
  g.paint(0xe9dfca);
  g.box("cloth", x0, y, z0, x1, y + 0.18, z0 + 1, { faces: FACE.noBottom, s: 1, a0: 0.45, a1: 0.6 });
  g.paint(col);
  g.box("cloth", x0 - 0.01, y + 0.17, z0 - 0.01, x1 - 0.55, y + 0.23, z0 + 1.02, { faces: FACE.noBottom, s: 1, a0: 0.6 });
  g.stamp("cloth", SPHERE, xf(x1 - 0.25, y + 0.23, z0 + 0.5, 0.17, 0.08, 0.36), 0.6, 2);
  grp.add(x0, y, z0, x1, y + 0.2, z0 + 1, "cloth", 2);
  // صندوق العروس المزخرف
  const cx = r.x1 - 0.7;
  const cz = r.z1 - 0.32;
  g.paint(0x7a3b20);
  g.box("wood", cx - 0.5, y, cz - 0.27, cx + 0.5, y + 0.55, cz + 0.27, { s: 1, a0: 0.45, a1: 0.62 });
  g.paint(0xc9a03c);
  for (const k of [-0.38, 0, 0.38]) g.box("paint", cx + k - 0.025, y, cz - 0.285, cx + k + 0.025, y + 0.56, cz + 0.285, { a0: 0.6 });
  grp.add(cx - 0.5, y, cz - 0.27, cx + 0.5, y + 0.55, cz + 0.27, "wood");
  g.tint(0.95, 0.9, 0.88);
  g.box("carpet", r.x0 + 1.1, y, r.z0 + 1.35, r.x1 - 1.3, y + 0.013, r.z1 - 0.5, { faces: FACE.py, s: 1.8, a1: 0.6 });
}

/** غرفة عتاد في الحصن */
export function armory(g: Geo, grp: Group, r: Rect, y: number, rng: Rng) {
  for (let i = 0; i < 3; i++) crate(g, grp, r.x1 - 0.5, y, r.z0 + 0.5 + i * 0.75, 0.66, 0x9a8a5a);
  crate(g, grp, r.x1 - 0.5, y + 0.66, r.z0 + 0.85, 0.55, 0x8c7b4c);
  const cx = (r.x0 + r.x1) / 2 + 0.3;
  const cz = r.z1 - 0.8;
  g.paint(0x7a5a38);
  g.box("wood", cx - 0.9, y + 0.72, cz - 0.42, cx + 0.9, y + 0.8, cz + 0.42, { s: 1.2, a0: 0.55 });
  for (const a of [-0.8, 0.8]) for (const b of [-0.34, 0.34]) g.box("wood", cx + a - 0.05, y, cz + b - 0.05, cx + a + 0.05, y + 0.72, cz + b + 0.05, { faces: FACE.sides, s: 1.2, a0: 0.4 });
  g.paint(0xd9cba4);
  g.box("paint", cx - 0.5, y + 0.8, cz - 0.28, cx + 0.35, y + 0.808, cz + 0.26, { faces: FACE.py, a1: 0.7 });
  grp.add(cx - 0.9, y, cz - 0.42, cx + 0.9, y + 0.8, cz + 0.42, "wood", 2);
  jar(g, grp, r.x0 + 1.4, y, r.z1 - 0.4, 1, 0x4a423a);
  void rng;
}

/** المخزن الكبير في المزرعة */
export function barn(g: Geo, grp: Group, r: Rect, y: number, rng: Rng) {
  for (const x of [r.x0 + (r.x1 - r.x0) / 3, r.x0 + ((r.x1 - r.x0) * 2) / 3]) {
    g.tint(0.75, 0.66, 0.56);
    g.box("wood", x - 0.13, y, -0.13, x + 0.13, y + 3.9, 0.13, { faces: FACE.sides, s: 1.4, a0: 0.45, a1: 0.5 });
    grp.add(x - 0.13, y, -0.13, x + 0.13, y + 3.9, 0.13, "wood");
  }
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 4 - j; i++) {
      sack(g, r.x0 + 0.6 + i * 0.88 + j * 0.44, y + j * 0.31, r.z0 + 0.45, rng.range(-0.1, 0.1), 1.08, rng.pick([0xb79a6b, 0xc4aa7c]));
      sack(g, r.x0 + 0.6 + i * 0.88 + j * 0.44, y + j * 0.31, r.z0 + 1.0, rng.range(-0.1, 0.1), 1.08, rng.pick([0xb79a6b, 0xa88a5a]));
    }
  grp.add(r.x0 + 0.1, y, r.z0 + 0.1, r.x0 + 3.6, y + 0.7, r.z0 + 1.35, "cloth");
  for (let i = 0; i < 4; i++) hay(g, grp, r.x1 - 0.65 - (i % 2) * 1.15, y + Math.floor(i / 2) * 0.5, r.z0 + 0.45);
  hay(g, grp, r.x1 - 0.5, y, r.z0 + 1.6, 1);
  crate(g, grp, r.x1 - 0.6, y, r.z1 - 0.6, 0.75);
  crate(g, grp, r.x1 - 1.5, y, r.z1 - 0.55, 0.62);
  crate(g, grp, r.x1 - 0.65, y + 0.75, r.z1 - 0.6, 0.55);
  for (let i = 0; i < 4; i++) jar(g, grp, r.x0 + 0.45 + i * 0.6, y, r.z1 - 0.45, 1.35, 0x9a5532);
}

/** أغراض على السطح */
export function roofBits(g: Geo, grp: Group, r: Rect, y: number, rng: Rng) {
  jar(g, grp, r.x1 - 0.5, y, r.z0 + 0.5, 1.2);
  if (rng.chance(0.6)) crate(g, grp, r.x1 - 0.6, y, r.z1 - 0.7, 0.66, 0xb08a58, 0.9);
  if (rng.chance(0.55)) {
    // حبل غسيل
    const z = r.z0 + (r.z1 - r.z0) * 0.62;
    g.paint(0x5c4a36);
    for (const x of [r.x0 + 0.5, r.x1 - 0.4]) g.tube("bark", [[x, y, z], [x, y + 1.9, z]], [0.035, 0.03], 5);
    g.tube("paint", [[r.x0 + 0.5, y + 1.85, z], [(r.x0 + r.x1) / 2, y + 1.74, z], [r.x1 - 0.4, y + 1.85, z]], [0.008], 3);
    let x = r.x0 + 0.8;
    while (x < r.x1 - 1) {
      const w = rng.range(0.45, 0.8);
      const h = rng.range(0.6, 1);
      g.paint(rng.pick([0xf0eadb, 0x8d2f2a, 0x2f5d7c, 0xd4a03a, 0x4d7a58]));
      g.box("cloth", x, y + 1.78 - h, z - 0.012, x + w, y + 1.79, z + 0.012, { faces: FACE.pz | FACE.nz, s: 1, a0: 1 });
      x += w + rng.range(0.12, 0.3);
    }
  }
}

export const ring = (n: number, fn: (a: number, i: number) => void) => {
  for (let i = 0; i < n; i++) fn((i / n) * TAU, i);
};
