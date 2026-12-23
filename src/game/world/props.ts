import * as THREE from "three";
import { Rng, clamp } from "../core/math";
import { FACE, Geo } from "../render/geo";
import type { MatName } from "../render/materials";
import { Group, SEE, SOFT, type Collision, type Surface } from "./collision";
import { crate, hay, jar, lamp, sack } from "./furniture";
import type { Lamp } from "./houses";
import { BRIDGE_Y, FIELDS, FORT, type Pt } from "./layout";
import { type Terrain, wadiBed } from "./terrain";

export interface Banner {
  x: number;
  y: number;
  z: number;
  yaw: number;
  k: number;
}

export interface PropOut {
  wells: { x: number; y: number; z: number }[];
  banners: Banner[];
  pens: { x: number; z: number; w: number; d: number }[];
  smoke: { x: number; y: number; z: number }[];
}

export interface Clusters {
  town: Geo;
  shibam: Geo;
  mountain: Geo;
  farm: Geo;
  fort: Geo;
  misc: Geo;
}

const m4 = new THREE.Matrix4();
const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx);

export function buildProps(c: Clusters, col: Collision, terrain: Terrain, lamps: Lamp[]): PropOut {
  const out: PropOut = { wells: [], banners: [], pens: [], smoke: [] };
  const rng = new Rng(4242);
  const H = (x: number, z: number) => terrain.height(x, z);

  /** جدار يتبع التضاريس على مسار من النقاط. */
  const wall = (g: Geo, pts: Pt[], h: number, th: number, mat: MatName, kind: Surface, tint: [number, number, number], ragged = 0) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 3.2));
      const yaw = yawOf(bx - ax, bz - az);
      for (let k = 0; k < n; k++) {
        const x0 = ax + ((bx - ax) * k) / n;
        const z0 = az + ((bz - az) * k) / n;
        const x1 = ax + ((bx - ax) * (k + 1)) / n;
        const z1 = az + ((bz - az) * (k + 1)) / n;
        const cx = (x0 + x1) / 2;
        const cz = (z0 + z1) / 2;
        const lo = Math.min(H(x0, z0), H(x1, z1), H(cx, cz));
        const hi = Math.max(H(x0, z0), H(x1, z1));
        const top = hi - lo + h - rng.next() * ragged;
        const L = len / n / 2 + th * 0.3;
        g.at(cx, lo, cz, yaw).tint(tint[0], tint[1], tint[2]);
        g.box(mat, -L, -0.7, -th / 2, L, top, th / 2, { faces: FACE.noBottom, a0: 0.5, a1: 1 });
        const gr = new Group(cx, lo, cz, yaw);
        gr.add(-L, -0.7, -th / 2, L, top, th / 2, kind, top < 1.35 ? SEE : 0);
        col.addGroup(gr);
      }
    }
  };

  // ------------------------------------------------------------------ بوابة المدينة القديمة
  {
    const g = c.town;
    const x = 46;
    const z = 2.6;
    const y = H(x, z);
    const yaw = Math.atan2(-0.36, 0.93);
    g.at(x, y, z, yaw);
    const grp = new Group(x, y, z, yaw);
    for (const s of [-1, 1]) {
      const cx = s * 3.75;
      g.tint(0.86, 0.8, 0.74);
      g.lathe("ashlar", cx, 0, 0, [[2, -1], [1.95, 0.4], [1.8, 3], [1.72, 3.05]], 18, 0.85, 2);
      g.tint(0.96, 0.92, 0.88);
      g.lathe("brick", cx, 0, 0, [[1.72, 3], [1.6, 7.4]], 18, 1, 2);
      g.tint(1, 0.98, 0.94);
      for (const h of [3, 5.1, 6.9]) g.lathe("plaster", cx, h, 0, [[1.72, 0], [1.8, 0.04], [1.8, 0.2], [1.7, 0.24]], 18, 1);
      g.lathe("plaster", cx, 7.4, 0, [[1.6, 0], [1.74, 0.05], [1.74, 0.28], [0, 0.3]], 18, 1);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const px = cx + Math.cos(a) * 1.5;
        const pz = Math.sin(a) * 1.5;
        g.box("plaster", px - 0.16, 7.68, pz - 0.16, px + 0.16, 8.1, pz + 0.16, { faces: FACE.noBottom });
      }
      grp.add(cx - 1.55, -1, -1.55, cx + 1.55, 8, 1.55, "stone");
      // مصراع البوابة مفتوحاً
      g.tint(0.7, 0.62, 0.55);
      g.box("wood", s * 1.86 - 0.07, 0, -3.1, s * 1.86 + 0.07, 3.6, -1, { s: 1.2, a0: 0.6, a1: 0.9 });
      grp.add(s * 1.86 - 0.08, 0, -3.1, s * 1.86 + 0.08, 3.6, -1, "wood");
    }
    const sh = new THREE.Shape();
    sh.moveTo(-2.4, 0);
    sh.lineTo(-1.8, 0);
    sh.lineTo(-1.8, 2.9);
    sh.absarc(0, 2.9, 1.8, Math.PI, 0, true);
    sh.lineTo(1.8, 0);
    sh.lineTo(2.4, 0);
    sh.lineTo(2.4, 6.4);
    sh.lineTo(-2.4, 6.4);
    sh.closePath();
    const arch = new THREE.ExtrudeGeometry(sh, { depth: 1.9, bevelEnabled: false, curveSegments: 12 });
    g.tint(0.95, 0.9, 0.86);
    g.stamp("brick", arch, m4.makeTranslation(0, 0, -0.95), 0.95, 0.5);
    const rim = new THREE.Shape();
    rim.moveTo(-1.8, 0);
    rim.lineTo(-1.8, 2.9);
    rim.absarc(0, 2.9, 1.8, Math.PI, 0, true);
    rim.lineTo(1.8, 0);
    rim.lineTo(2.08, 0);
    rim.lineTo(2.08, 2.9);
    rim.absarc(0, 2.9, 2.08, 0, Math.PI, false);
    rim.lineTo(-2.08, 0);
    rim.closePath();
    const rg = new THREE.ExtrudeGeometry(rim, { depth: 2.06, bevelEnabled: false, curveSegments: 12 });
    g.tint(1, 0.98, 0.94);
    g.stamp("plaster", rg, m4.makeTranslation(0, 0, -1.03), 1, 0.5);
    for (const fz of [0.96, -0.96]) {
      const s = Math.sign(fz);
      const u0 = -2.4 * s;
      const u1 = 2.4 * s;
      g.quad("frieze", [u0, 5.3, fz, u1, 5.3, fz, u1, 5.85, fz, u0, 5.85, fz], [0, 0.744, 2.4, 0.744, 2.4, 0.506, 0, 0.506], 1);
    }
    for (let i = 0; i < 6; i++) {
      const u = -2 + i * 0.8;
      g.box("plaster", u - 0.2, 6.4, -0.8, u + 0.2, 6.9, 0.8, { faces: FACE.noBottom });
    }
    grp.add(-2.4, 4.3, -0.95, 2.4, 6.6, 0.95, "stone");
    grp.add(-2.4, 0, -0.95, -1.8, 4.3, 0.95, "stone");
    grp.add(1.8, 0, -0.95, 2.4, 4.3, 0.95, "stone");
    col.addGroup(grp);
    for (const s of [-1, 1]) {
      const [lx, lz] = grp.world(s * 1.5, 1.5);
      const p = lamp(g, s * 1.5, 3.2, 1.45, 0.35);
      lamps.push({ x: lx, y: y + p[1], z: lz, inner: false, power: 1.1 });
    }
    wall(g, [[41.1, 1], [39.6, -7.2]], 3.4, 0.6, "ashlar", "stone", [0.86, 0.8, 0.74]);
    wall(g, [[51.2, 5.6], [52.4, 6.4]], 3.4, 0.6, "ashlar", "stone", [0.86, 0.8, 0.74]);
  }

  // ------------------------------------------------------------------ الجسر الحجري
  {
    const g = c.misc;
    const cx = -17.2;
    const cz = -8.2;
    const yaw = yawOf(20.4, -0.4);
    const bed = wadiBed(cz);
    g.at(cx, 0, cz, yaw);
    const L = 11.4;
    const top = BRIDGE_Y;
    const sh = new THREE.Shape();
    sh.moveTo(-L, bed - 1.2);
    let u = -L;
    const spring = bed + 0.35;
    for (const c0 of [-5.7, 0, 5.7]) {
      sh.lineTo(c0 - 2.25, bed - 1.2);
      sh.lineTo(c0 - 2.25, spring);
      sh.absarc(c0, spring, 2.25, Math.PI, 0, true);
      sh.lineTo(c0 + 2.25, bed - 1.2);
      u = c0 + 2.25;
    }
    sh.lineTo(L, bed - 1.2);
    sh.lineTo(L, top - 0.02);
    sh.lineTo(-L, top - 0.02);
    sh.closePath();
    void u;
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 3.9, bevelEnabled: false, curveSegments: 12 });
    g.tint(0.98, 0.92, 0.84);
    g.stamp("ashlar", eg, m4.makeTranslation(0, 0, -1.95), 0.9, 0.42);
    g.tint(0.9, 0.84, 0.76);
    g.box("rubble", -L, top - 0.02, -1.95, L, top + 0.02, 1.95, { faces: FACE.py });
    const grp = new Group(cx, 0, cz, yaw);
    grp.add(-L, top - 0.5, -1.95, L, top + 0.02, 1.95, "stone");
    for (const [a, b] of [[-L, -7.95], [-3.45, -2.25], [2.25, 3.45], [7.95, L]]) grp.add(a, bed - 1.5, -1.95, b, top - 0.4, 1.95, "stone");
    for (const s of [-1, 1]) {
      const z0 = s > 0 ? 1.6 : -1.95;
      g.tint(0.98, 0.92, 0.84);
      g.box("ashlar", -L, top, z0, L, top + 0.72, z0 + 0.35, { faces: FACE.noBottom, a0: 0.75, a1: 1 });
      g.tint(0.9, 0.85, 0.78);
      g.box("ashlar", -L - 0.05, top + 0.72, z0 - 0.05, L + 0.05, top + 0.84, z0 + 0.4);
      grp.add(-L, top, z0, L, top + 0.84, z0 + 0.35, "stone", SEE);
      for (const e of [-L, L]) {
        g.box("ashlar", e - 0.32, top - 1.4, z0 - 0.14, e + 0.32, top + 1.35, z0 + 0.49, { faces: FACE.noBottom });
        grp.add(e - 0.32, top - 1.4, z0 - 0.14, e + 0.32, top + 1.35, z0 + 0.49, "stone");
      }
    }
    col.addGroup(grp);
  }

  // ------------------------------------------------------------------ حصن الرماد
  {
    const g = c.fort;
    const y = 21;
    const { x0, x1, z0, z1, gate } = FORT;
    const T = 1.1;
    const h = 4.7;
    g.at(0, y, 0);
    const box = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number, mat: MatName = "rubble", flags = 0) => {
      g.tint(0.86, 0.79, 0.72);
      g.box(mat, ax, y0, az, bx, y1, bz, { faces: FACE.noBottom, a0: 0.55, a1: 1 });
      col.addBox((ax + bx) / 2, y + y0, (az + bz) / 2, bx - ax, y1 - y0, bz - az, 0, "stone", flags);
    };
    const merl = (ax: number, az: number, bx: number, bz: number, yy: number) => {
      const len = Math.max(bx - ax, bz - az);
      const n = Math.floor(len / 1.1);
      g.tint(0.9, 0.83, 0.76);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const cx = ax + (bx - ax) * t;
        const cz = az + (bz - az) * t;
        g.box("ashlar", cx - 0.3, yy, cz - 0.3, cx + 0.3, yy + 0.62, cz + 0.3, { faces: FACE.noBottom });
      }
    };
    const seg = (ax: number, az: number, bx: number, bz: number) => {
      const wx = bx - ax > bz - az;
      box(wx ? ax : ax - T / 2, wx ? az - T / 2 : az, wx ? bx : bx + T / 2, wx ? bz + T / 2 : bz, -1.5, h);
      merl(ax, az, bx, bz, h);
    };
    seg(x0, z1, gate - 2.1, z1);
    seg(gate + 2.1, z1, x1, z1);
    seg(x0, z0, x1, z0);
    seg(x0, z0, x0, z1);
    seg(x1, z0, x1, z1);
    for (const [tx, tz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      box(tx - 2.1, tz - 2.1, tx + 2.1, tz + 2.1, -1.5, 6.9);
      for (const s of [-1, 1]) {
        merl(tx - 2, tz + s * 1.75, tx + 2, tz + s * 1.75, 6.9);
        merl(tx + s * 1.75, tz - 1.2, tx + s * 1.75, tz + 1.2, 6.9);
      }
    }
    // بوابة الحصن
    for (const s of [-1, 1]) {
      box(gate + s * 2.7 - 0.9, z1 - 1.3, gate + s * 2.7 + 0.9, z1 + 1.3, -1, 6, "ashlar");
      g.tint(0.5, 0.4, 0.32);
      g.box("wood", gate + s * 1.75 - 0.08, 0, z1 - 3.1, gate + s * 1.75 + 0.08, 3.5, z1 - 1.1, { s: 1.2, a0: 0.6 });
      out.banners.push({ x: gate + s * 2.7, y: y + 6, z: z1 + 1, yaw: 0, k: 1 });
    }
    box(gate - 1.9, z1 - 0.7, gate + 1.9, z1 + 0.7, 3.7, 5.4, "ashlar");
    // ممشى خلف السور الجنوبي مع درج
    const wz = z1 - T / 2;
    for (const s of [-1, 1]) {
      const a = s < 0 ? x0 + 2.2 : gate + 3.7;
      const b = s < 0 ? gate - 3.7 : x1 - 2.2;
      g.tint(0.84, 0.76, 0.68);
      g.box("rubble", a, 0, wz - 1.6, b, 2.9, wz, { faces: FACE.noBottom, a0: 0.55, a1: 0.95 });
      col.addBox((a + b) / 2, y, wz - 0.8, b - a, 2.9, 1.6, 0, "stone");
      for (let i = 0; i < 14; i++) {
        const sx0 = s < 0 ? b - 0.3 - (i + 1) * 0.3 : a + 0.3 + i * 0.3;
        const top = 0.2 * (i + 1) + 0.1;
        g.box("rubble", sx0, 0, wz - 2.8, sx0 + 0.3, top, wz - 1.6, { faces: FACE.noBottom, a0: 0.6, a1: 0.95 });
        col.addBox(sx0 + 0.15, y, wz - 2.2, 0.3, top, 1.2, 0, "stone");
      }
      const px = s < 0 ? b - 0.3 - 14 * 0.3 : a + 0.3 + 14 * 0.3;
      const pa = s < 0 ? px - 1.2 : px;
      g.box("rubble", pa, 0, wz - 2.8, pa + 1.2, 2.9, wz - 1.6, { faces: FACE.noBottom, a0: 0.6, a1: 0.95 });
      col.addBox(pa + 0.6, y, wz - 2.2, 1.2, 2.9, 1.2, 0, "stone");
    }
    // عتاد في الساحة
    const put = (dx: number, dz: number, k: number, up = 0) => {
      g.at(0, y, 0);
      crate(g, null, dx, up, dz, k, 0x9a8a5a, 0.95);
      col.addBox(dx, y + up, dz, k, k, k, 0, "wood", k + up < 1.3 ? SEE : 0);
    };
    for (const [dx, dz, k, up] of [
      [48, -98, 0.95, 0], [49, -98.1, 0.8, 0], [48.3, -98, 0.7, 0.95], [68, -97, 0.95, 0], [68.9, -97.4, 0.9, 0], [66, -101, 0.9, 0], [51.5, -104, 0.95, 0], [50.4, -104.2, 0.9, 0], [73, -112, 0.95, 0], [72, -112, 0.8, 0], [43, -112, 0.95, 0], [43.2, -113, 0.95, 0],
    ])
      put(dx, dz, k, up);
    for (const [px, pz, w, yaw] of [[54, -95.5, 3, 0.2], [63, -96, 3, -0.3], [47, -108, 2.6, 1.3], [70, -106, 2.8, 1.5]]) {
      g.at(px, y, pz, yaw).tint(0.88, 0.8, 0.72);
      g.box("rubble", -w / 2, -0.4, -0.35, w / 2, 1.05, 0.35, { faces: FACE.noBottom, a0: 0.55, a1: 1 });
      col.addBox(px, y, pz, w, 1.05, 0.7, yaw, "stone", SEE);
    }
    // مشاعل
    for (const [fx, fz] of [[gate - 4.2, z1 - 3.4], [gate + 4.2, z1 - 3.4], [52, -103.5], [64, -103.5]]) {
      g.at(fx, y, fz);
      g.paint(0x3a2c20);
      g.tube("bark", [[-0.3, 0, 0], [0, 1.3, 0]], [0.04], 5);
      g.tube("bark", [[0.3, 0, 0.1], [0, 1.3, 0]], [0.04], 5);
      g.tube("bark", [[0, 0, -0.3], [0, 1.3, 0]], [0.04], 5);
      g.paint(0x2a2522);
      g.lathe("paint", 0, 1.25, 0, [[0.1, 0], [0.3, 0.15], [0.32, 0.3], [0.26, 0.28]], 10);
      g.tint(1, 0.45, 0.1);
      g.lathe("lamp", 0, 1.42, 0, [[0.28, 0], [0.18, 0.2], [0.08, 0.42], [0, 0.62]], 7);
      lamps.push({ x: fx, y: y + 1.9, z: fz, inner: false, power: 1.6 });
      out.smoke.push({ x: fx, y: y + 2, z: fz });
    }
  }

  // ------------------------------------------------------------------ الآبار
  const well = (g: Geo, x: number, z: number) => {
    const y = H(x, z);
    g.at(x, y, z, 0.4);
    g.tint(0.95, 0.9, 0.84);
    g.lathe("rubble", 0, 0, 0, [[1.05, -0.4], [1, 0.1], [0.96, 0.82], [0.9, 0.9], [0.68, 0.9], [0.66, 0.82], [0.66, 0.1]], 16, 0.85, 1.6);
    g.paint(0x16323a);
    g.lathe("paint", 0, 0.24, 0, [[0.67, 0], [0, 0.005]], 12, 0.7);
    g.tint(0.75, 0.64, 0.52);
    for (const s of [-1, 1]) g.tube("bark", [[s * 0.95, 0, 0], [s * 0.82, 1.2, 0], [s * 0.72, 2.25, 0]], [0.075, 0.065], 6);
    g.tube("bark", [[-0.95, 2.2, 0], [0.95, 2.2, 0]], [0.065], 6);
    g.paint(0x3a3027);
    g.lathe("paint", 0, 2, 0, [[0.03, 0], [0.13, 0.03], [0.13, 0.12], [0.03, 0.15]], 9);
    g.paint(0xb7a077);
    g.tube("paint", [[0.13, 2.08, 0], [0.14, 1.12, 0.02]], [0.016], 4);
    g.paint(0x5a4634);
    g.lathe("paint", 0.14, 0.86, 0.02, [[0.1, 0], [0.15, 0.24], [0.13, 0.23], [0.09, 0.04]], 9);
    col.addBox(x, y - 0.3, z, 1.75, 1.2, 1.75, 0.4, "stone", SEE);
    out.wells.push({ x, y, z });
  };
  well(c.town, 55.2, -9.4);
  well(c.farm, 54, 75);
  well(c.shibam, -55, 27.5);

  // ------------------------------------------------------------------ سوق الساحة
  const stall = (g: Geo, x: number, z: number, yaw: number, col1: number, col2: number, goods: number[]) => {
    const y = H(x, z);
    g.at(x, y, z, yaw);
    g.tint(0.75, 0.64, 0.52);
    for (const a of [-1.25, 1.25]) for (const b of [-0.8, 0.8]) g.tube("bark", [[a, -0.2, b], [a, b < 0 ? 2.5 : 2.1, b]], [0.045], 5);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const u0 = -1.4 + (2.8 * i) / n;
      const u1 = -1.4 + (2.8 * (i + 1)) / n;
      g.paint(i % 2 ? col1 : col2);
      const sag = (u: number) => -0.1 * (1 - (u / 1.4) ** 2);
      g.quad("cloth", [u0, 2.1 + sag(u0), 1.1, u1, 2.1 + sag(u1), 1.1, u1, 2.56 + sag(u1), -0.95, u0, 2.56 + sag(u0), -0.95], [u0, 0, u1, 0, u1, 2, u0, 2], 1);
      g.quad("cloth", [u0, 1.86 + sag(u0), 1.13, u1, 1.86 + sag(u1), 1.13, u1, 2.1 + sag(u1), 1.1, u0, 2.1 + sag(u0), 1.1], [u0, 0, u1, 0, u1, 0.3, u0, 0.3], 1);
    }
    g.tint(0.85, 0.74, 0.62);
    g.box("wood", -1.2, 0, -0.2, 1.2, 0.86, 0.62, { s: 1.2, a0: 0.55, a1: 0.85 });
    col.addBox(x, y, z, 2.4, 0.86, 1.1, yaw, "wood", SEE);
    goods.forEach((hex, i) => {
      const u = -0.9 + i * 0.6;
      g.paint(0x9a7a4c);
      g.lathe("paint", u, 0.86, 0.2, [[0.17, 0], [0.24, 0.12], [0.22, 0.12]], 9, 0.8);
      g.paint(hex);
      g.lathe("paint", u, 0.94, 0.2, [[0.21, 0], [0.16, 0.09], [0.07, 0.15], [0, 0.17]], 9, 0.95);
    });
  };
  stall(c.town, 51.4, -13.2, 1.45, 0xb5382e, 0xefe5d0, [0xa8231f, 0xd98a1f, 0x5a3417, 0xd8c04a]);
  stall(c.town, 52.4, -23.4, 0.5, 0x2c5d8a, 0xefe5d0, [0x6b8f3a, 0xb8862c, 0x7a2f1c, 0xe0cf9a]);
  stall(c.town, 61.8, -3.6, 3.3, 0x2f7a58, 0xefe5d0, [0xc7591f, 0xa8231f, 0xe0b030, 0x4d2c16]);
  stall(c.town, 63.2, -25.4, -0.7, 0xc98a22, 0x7d2a24, [0x5a3417, 0x8f6a35, 0xd8c04a, 0x6b8f3a]);
  stall(c.shibam, -57.2, 18.8, Math.PI, 0x2c5d8a, 0xefe5d0, [0xd98a1f, 0xa8231f, 0x5a3417, 0xb8862c]);

  // ------------------------------------------------------------------ أسوار ومتارس
  wall(c.shibam, [[-52, 14], [-52.4, 4], [-64.5, 3.4]], 2.7, 0.55, "mud", "mud", [0.95, 0.9, 0.84]);
  wall(c.shibam, [[-69.6, 3.2], [-92, 3], [-94.5, 20], [-93, 42.5], [-72.4, 43.2]], 2.7, 0.55, "mud", "mud", [0.95, 0.9, 0.84]);
  wall(c.shibam, [[-65, 43], [-57, 39.5], [-52, 30], [-52, 21]], 2.7, 0.55, "mud", "mud", [0.95, 0.9, 0.84]);

  for (const f of FIELDS) {
    const a = f.x - f.w / 2 - 0.6;
    const b = f.x + f.w / 2 + 0.6;
    const e = f.z - f.d / 2 - 0.6;
    const d = f.z + f.d / 2 + 0.6;
    const t: [number, number, number] = [0.98, 0.93, 0.86];
    wall(c.farm, [[a, e], [f.x - 1.6, e]], 0.85, 0.5, "rubble", "stone", t, 0.25);
    wall(c.farm, [[f.x + 1.6, e], [b, e], [b, f.z + 2]], 0.85, 0.5, "rubble", "stone", t, 0.25);
    wall(c.farm, [[f.x + 2, d], [a, d], [a, f.z - 1]], 0.85, 0.5, "rubble", "stone", t, 0.25);
  }
  wall(c.farm, [[29, 53], [41.5, 52.6]], 1.05, 0.5, "rubble", "stone", [0.95, 0.9, 0.84], 0.2);
  wall(c.farm, [[61, 50], [73, 49]], 1.05, 0.5, "rubble", "stone", [0.95, 0.9, 0.84], 0.2);
  wall(c.farm, [[62, 74], [66, 88]], 1.05, 0.5, "rubble", "stone", [0.95, 0.9, 0.84], 0.2);
  // متارس على الطرق
  for (const [x, z, w, yaw, h] of [
    [74.6, -55, 2.6, 0.3, 1.05], [70.5, -57.5, 2.4, 1.2, 1.05], [61, -66, 2.6, 0.2, 1.05], [48, -74, 2.4, 1.1, 1.05],
    [-60, -20, 2.4, 0.5, 1.05], [-49, -40, 2.4, 1.2, 1], [-66, -54.4, 2.2, 0.2, 1], [2, -5, 2.6, 0.4, 1], [-34, 3, 2.6, 0.9, 1],
    [40, 22, 2.6, 0.2, 1], [44.8, 36, 2.4, 1.1, 1], [44, 66, 2.2, 1.2, 1],
  ]) {
    const y = H(x, z);
    c.misc.at(x, y, z, yaw).tint(0.96, 0.9, 0.83);
    c.misc.box("rubble", -w / 2, -0.5, -0.32, w / 2, h, 0.32, { faces: FACE.noBottom, a0: 0.55, a1: 1 });
    col.addBox(x, y - 0.3, z, w, h + 0.3, 0.64, yaw, "stone", SEE);
  }

  // ------------------------------------------------------------------ حظيرة وعربة وتبن وأغراض
  const pen = (x: number, z: number, w: number, d: number) => {
    const g = c.farm;
    const pts: Pt[] = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x - w / 2, z - d / 2]];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const n = Math.round(Math.hypot(bx - ax, bz - az) / 1.5);
      for (let k = 0; k < n; k++) {
        const x0 = ax + ((bx - ax) * k) / n;
        const z0 = az + ((bz - az) * k) / n;
        const x1 = ax + ((bx - ax) * (k + 1)) / n;
        const z1 = az + ((bz - az) * (k + 1)) / n;
        const y0 = H(x0, z0);
        const y1 = H(x1, z1);
        g.at(0, 0, 0).tint(0.72, 0.62, 0.52);
        g.tube("bark", [[x0, y0 - 0.2, z0], [x0, y0 + 1.15, z0]], [0.06, 0.05], 5);
        for (const h of [0.45, 0.85]) g.tube("bark", [[x0, y0 + h, z0], [(x0 + x1) / 2, (y0 + y1) / 2 + h + 0.04, (z0 + z1) / 2], [x1, y1 + h - 0.03, z1]], [0.035], 5);
      }
      const y = H((ax + bx) / 2, (az + bz) / 2);
      col.addBox((ax + bx) / 2, y, (az + bz) / 2, Math.hypot(bx - ax, bz - az), 1.05, 0.12, yawOf(bx - ax, bz - az), "wood", SEE | SOFT);
    }
    out.pens.push({ x, z, w: w - 1.4, d: d - 1.4 });
  };
  pen(16, 93, 9, 7);
  pen(80.5, 66, 7, 6);

  const cart = (g: Geo, x: number, z: number, yaw: number) => {
    const y = H(x, z);
    g.at(x, y, z, yaw);
    g.tint(0.8, 0.68, 0.55);
    g.box("wood", -1.1, 0.62, -0.62, 1.1, 0.72, 0.62, { s: 1.2 });
    for (const s of [-1, 1]) {
      g.box("wood", -1.1, 0.72, s * 0.6 - 0.03, 1.1, 1.02, s * 0.6 + 0.03, { s: 1.2 });
      const wheel = new THREE.TorusGeometry(0.46, 0.05, 5, 16);
      g.stamp("bark", wheel, m4.makeTranslation(-0.2, 0.47, s * 0.74), 0.9);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        g.tube("bark", [[-0.2 - Math.cos(a) * 0.45, 0.47 - Math.sin(a) * 0.45, s * 0.74], [-0.2 + Math.cos(a) * 0.45, 0.47 + Math.sin(a) * 0.45, s * 0.74]], [0.025], 4);
      }
      g.tube("bark", [[1.1, 0.68, s * 0.45], [2.5, 0.35, s * 0.4]], [0.04], 5);
    }
    sack(g, -0.55, 0.72, 0.2, 0.3);
    sack(g, 0.2, 0.72, -0.15, 1.2);
    sack(g, -0.2, 1, 0, 0.7);
    col.addBox(x, y, z, 2.3, 1.15, 1.6, yaw, "wood", SEE);
  };
  cart(c.farm, 41, 72.5, 0.6);
  cart(c.town, 59.6, -23.2, 2.2);
  cart(c.shibam, -60, 30.2, 1.7);

  const pile = (g: Geo, x: number, z: number, kind: "hay" | "crate" | "jar", n: number) => {
    const y = H(x, z);
    g.at(x, y, z, 0);
    for (let i = 0; i < n; i++) {
      const a = i * 2.2 + x;
      const dx = i ? Math.cos(a) * 0.95 : 0;
      const dz = i ? Math.sin(a) * 0.95 : 0;
      if (kind === "hay") {
        hay(g, null, dx, -0.03, dz, i % 2);
        col.addBox(x + dx, y, z + dz, i % 2 ? 0.7 : 1.1, 0.5, i % 2 ? 1.1 : 0.7, 0, "cloth", SEE);
      } else if (kind === "crate") {
        const k = 0.95 - (i % 2) * 0.2;
        crate(g, null, dx, -0.03, dz, k, 0xc8a271, 0.95);
        col.addBox(x + dx, y, z + dz, k, k, k, 0, "wood", SEE);
      } else {
        jar(g, null, dx * 0.55, 0, dz * 0.55, 1.2 + (i % 3) * 0.15);
        if (!i) col.addBox(x, y, z, 1, 0.75, 1, 0, "stone", SEE);
      }
    }
    if (kind === "hay" && n > 2) {
      hay(g, null, 0.2, 0.47, 0.1, 0);
      col.addBox(x + 0.2, y + 0.47, z + 0.1, 1.1, 0.5, 0.7, 0, "cloth", SEE);
    }
  };
  for (const [x, z, n] of [[42.6, 78, 4], [52, 62, 3], [24, 82, 4], [76, 72, 3], [62, 88, 3], [35, 98, 3], [20, 70, 3]]) pile(c.farm, x, z, "hay", n);
  for (const [x, z, n] of [[40.8, 58, 3], [59.6, 60.5, 2], [47, 92, 2]]) pile(c.farm, x, z, "crate", n);
  for (const [x, z, n] of [[49.4, -8, 2], [64.6, -9.8, 2], [74, -14.4, 2], [66, -43, 2], [52.4, -40.6, 2]]) pile(c.town, x, z, "crate", n);
  for (const [x, z, n] of [[-79, 17.4, 2], [-68.4, 28.6, 2], [-90.4, 30, 2], [-56, 14, 2], [-74.6, 39.6, 2]]) pile(c.shibam, x, z, "crate", n);
  for (const [x, z, n] of [[61.4, -9.2, 3], [47.5, -19.2, 3], [73.8, -28.2, 3]]) pile(c.town, x, z, "jar", n);
  for (const [x, z, n] of [[-66.4, -64, 3], [-80, -72.5, 2], [-73.5, -86, 2]]) pile(c.mountain, x, z, "crate", n);
  for (const [x, z, n] of [[-68.5, -70, 3], [-84, -75.5, 3]]) pile(c.mountain, x, z, "jar", n);

  // حافة خزان الماء في الجبل
  {
    const g = c.mountain;
    const y = H(-67, -70.5);
    wall(g, [[-66.4, -75], [-54.8, -75]], 0.55, 0.45, "ashlar", "stone", [0.95, 0.9, 0.85]);
    wall(g, [[-66.4, -66], [-54.8, -66]], 0.55, 0.45, "ashlar", "stone", [0.95, 0.9, 0.85]);
    wall(g, [[-54.8, -75], [-54.8, -66]], 0.55, 0.45, "ashlar", "stone", [0.95, 0.9, 0.85]);
    void y;
  }

  // أعمدة إنارة بسيطة في الأزقة
  for (const [g, x, z] of [
    [c.town, 53.6, -18.2], [c.town, 60.6, -19.6], [c.town, 74.4, -9.6], [c.town, 66.2, -26.8], [c.town, 50.8, -30.6],
    [c.shibam, -79, 16], [c.shibam, -67.4, 28.4], [c.shibam, -57.6, 16], [c.farm, 47.6, 77.5], [c.farm, 40, 66],
    [c.mountain, -70.6, -59], [c.mountain, -79, -76],
  ] as [Geo, number, number][]) {
    const y = H(x, z);
    g.at(x, y, z, 0.3);
    g.tint(0.7, 0.6, 0.5);
    g.tube("bark", [[0, -0.2, 0], [0, 2.7, 0], [0.4, 2.85, 0]], [0.055, 0.045, 0.03], 5);
    const p = lamp(g, 0.4, 2.85, 0, 0.12);
    lamps.push({ x: x + p[0], y: y + p[1], z, inner: false, power: 1.2 });
    col.addBox(x, y, z, 0.14, 2.7, 0.14, 0, "wood", SEE);
  }

  // رايات العصابة
  for (const [x, z] of [[49.5, 57], [-50, 14], [-49.6, 22.5], [-71.6, -52.5], [66.8, -61]] as Pt[]) {
    const y = H(x, z);
    out.banners.push({ x, y, z, yaw: rng.range(0, 6), k: 1 });
    c.misc.at(x, y, z).tint(0.6, 0.5, 0.42);
    c.misc.tube("bark", [[0, -0.3, 0], [0, 3.9, 0]], [0.05, 0.035], 5);
  }
  for (const s of [-1, 1]) {
    c.misc.at(FORT.gate + s * 2.7, 27, FORT.z1 + 1).tint(0.6, 0.5, 0.42);
    c.misc.tube("bark", [[0, -0.3, 0], [0, 3.9, 0]], [0.05, 0.035], 5);
  }

  out.smoke.push({ x: 58.5, y: H(57.5, -34) + 19, z: -36 }, { x: -74, y: H(-75, -65) + 13, z: -66 }, { x: 68, y: H(67, 58) + 9.5, z: 57 });
  void clamp;
  return out;
}
