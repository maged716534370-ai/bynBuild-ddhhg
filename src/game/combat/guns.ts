import * as THREE from "three";
import type { WeaponId } from "../data/weapons";
import { Geo } from "../render/geo";
import type { MatName, Materials } from "../render/materials";

/**
 * مجسمات الأسلحة. الإطار المحلي: z+ باتجاه الفوهة، y+ للأعلى، والأصل مركز القبضة.
 * نقاط الإمساك تُستخدم في IK حتى تبقى اليدان على السلاح في كل حركة.
 */
export interface Gun {
  id: WeaponId;
  root: THREE.Group;
  mag: THREE.Object3D | null;
  muzzle: THREE.Vector3;
  left: THREE.Vector3;
  magAt: THREE.Vector3;
  bolt: THREE.Vector3;
  port: THREE.Vector3;
  /** المسافة من القبضة إلى نهاية الأخمص */
  stock: number;
}

interface Proto {
  parts: { mat: MatName; geo: THREE.BufferGeometry }[];
  mag: { mat: MatName; geo: THREE.BufferGeometry }[];
  muzzle: [number, number, number];
  left: [number, number, number];
  magAt: [number, number, number];
  bolt: [number, number, number];
  stock: number;
}

const STEEL = 0x3b3d40;
const DARK = 0x232426;
const WOOD = 0x7c4522;
const WOOD2 = 0x5e3319;

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2);
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();

const protos = new Map<WeaponId, Proto>();

function kit() {
  const g = new Geo();
  const box = (m: MatName, hex: number, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, k = 1) => {
    g.paint(hex, k);
    g.stamp(m, BOX, m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, 0, 0)), new THREE.Vector3(w, h, d)), 1);
  };
  const cyl = (m: MatName, hex: number, x: number, y: number, z0: number, z1: number, r: number, r2 = r) => {
    g.paint(hex);
    g.stamp(m, CYL, m4.compose(new THREE.Vector3(x, y, (z0 + z1) / 2), q.identity(), new THREE.Vector3(r, r2, z1 - z0)), 1);
  };
  const done = () => (["metal", "gunwood"] as MatName[]).flatMap((mat) => {
    const geo = g.geometry(mat);
    return geo ? [{ mat, geo }] : [];
  });
  return { g, box, cyl, done };
}

function make(id: WeaponId): Proto {
  const a = kit();
  const b = kit();
  const { box, cyl } = a;
  const grip = (hex: number, m: MatName = "metal", h = 0.1) => {
    box(m, hex, 0, -0.018, -0.006, 0.03, h, 0.042, 0.32);
    box("metal", DARK, 0, 0.016, 0.058, 0.008, 0.006, 0.07);
    box("metal", DARK, 0, 0.03, 0.092, 0.008, 0.034, 0.006);
    box("metal", STEEL, 0, 0.034, 0.05, 0.006, 0.026, 0.007, -0.3);
  };
  switch (id) {
    case "pistol": {
      grip(0x4a2c1a, "gunwood", 0.105);
      box("metal", STEEL, 0, 0.058, 0.06, 0.028, 0.034, 0.19);
      box("metal", DARK, 0, 0.036, 0.055, 0.026, 0.018, 0.16);
      box("metal", 0x55585c, 0, 0.058, -0.012, 0.03, 0.03, 0.03);
      cyl("metal", DARK, 0, 0.06, 0.15, 0.17, 0.008);
      box("metal", DARK, 0, 0.08, 0.14, 0.005, 0.01, 0.008);
      box("metal", DARK, 0, 0.08, -0.02, 0.014, 0.01, 0.008);
      b.box("metal", DARK, 0, -0.045, -0.018, 0.02, 0.075, 0.03, 0.32);
      return { parts: a.done(), mag: b.done(), muzzle: [0, 0.06, 0.175], left: [0.012, -0.03, 0.012], magAt: [0, -0.06, -0.02], bolt: [0, 0.07, -0.01], stock: 0 };
    }
    case "ak": {
      grip(WOOD2, "gunwood");
      box("metal", STEEL, 0, 0.066, 0.055, 0.034, 0.05, 0.24);
      box("metal", DARK, 0, 0.094, 0.035, 0.03, 0.018, 0.2);
      cyl("metal", DARK, 0, 0.1, -0.06, 0.13, 0.015, 0.012);
      box("gunwood", WOOD, 0, 0.062, 0.265, 0.042, 0.038, 0.17);
      box("gunwood", WOOD, 0, 0.094, 0.255, 0.032, 0.026, 0.13);
      cyl("metal", STEEL, 0, 0.07, 0.34, 0.56, 0.0085);
      cyl("metal", STEEL, 0, 0.096, 0.31, 0.42, 0.0075);
      box("metal", DARK, 0, 0.085, 0.42, 0.014, 0.036, 0.022);
      box("metal", DARK, 0, 0.094, 0.52, 0.012, 0.05, 0.016);
      cyl("metal", DARK, 0, 0.07, 0.55, 0.6, 0.0125);
      box("metal", DARK, 0, 0.112, 0.13, 0.016, 0.012, 0.04);
      box("metal", 0x6a6d70, -0.024, 0.086, 0.06, 0.018, 0.01, 0.012);
      box("gunwood", WOOD, 0, 0.044, -0.125, 0.036, 0.058, 0.13, 0.1);
      box("gunwood", WOOD, 0, 0.026, -0.225, 0.038, 0.084, 0.12, 0.13);
      box("metal", DARK, 0, 0.016, -0.288, 0.039, 0.1, 0.012, 0.1);
      const bend = [0, 0.13, 0.26, 0.38];
      bend.forEach((r, i) => b.box("metal", i % 2 ? 0x4a3a2c : 0x51402f, 0, 0.026 - i * 0.04, 0.094 + i * i * 0.0046 + i * 0.004, 0.026, 0.047, 0.056, -r));
      return { parts: a.done(), mag: b.done(), muzzle: [0, 0.07, 0.61], left: [0, 0.034, 0.255], magAt: [0, -0.04, 0.1], bolt: [-0.035, 0.088, 0.06], stock: 0.27 };
    }
    case "german": {
      box("gunwood", WOOD, 0, 0.0, -0.05, 0.034, 0.05, 0.12, 0.42);
      box("gunwood", WOOD, 0, -0.012, -0.17, 0.038, 0.076, 0.16, 0.14);
      box("gunwood", WOOD, 0, -0.026, -0.27, 0.042, 0.106, 0.1, 0.1);
      box("metal", STEEL, 0, -0.032, -0.322, 0.043, 0.112, 0.012, 0.08);
      box("gunwood", WOOD, 0, 0.044, 0.16, 0.042, 0.044, 0.36);
      box("gunwood", WOOD2, 0, 0.05, 0.42, 0.036, 0.034, 0.2);
      box("metal", DARK, 0, 0.018, 0.03, 0.008, 0.006, 0.07);
      box("metal", STEEL, 0, 0.034, 0.028, 0.006, 0.026, 0.007, -0.3);
      cyl("metal", STEEL, 0, 0.074, -0.04, 0.17, 0.0155);
      cyl("metal", STEEL, 0, 0.074, 0.15, 0.8, 0.0092);
      cyl("metal", DARK, 0, 0.074, 0.79, 0.805, 0.0105);
      for (const z of [0.33, 0.5]) box("metal", 0x6d6a62, 0, 0.055, z, 0.044, 0.045, 0.014);
      box("metal", DARK, 0, 0.09, 0.77, 0.004, 0.022, 0.012);
      box("metal", DARK, 0, 0.092, 0.2, 0.018, 0.014, 0.05);
      box("metal", 0x8a8d90, -0.034, 0.07, -0.005, 0.044, 0.01, 0.01, 0.2);
      a.g.paint(0x9a9da0);
      a.g.lathe("metal", -0.058, 0.056, -0.004, [[0, 0], [0.011, 0.006], [0.011, 0.014], [0, 0.021]], 7);
      // أطواق فضية على الأخمص
      for (const z of [-0.12, -0.2]) box("metal", 0xb9b3a4, 0, -0.006 + (z + 0.12) * 0.12, z, 0.041, 0.07, 0.007, 0.14);
      b.box("metal", 0xb08d4a, 0, 0.09, 0.05, 0.012, 0.05, 0.05);
      return { parts: a.done(), mag: b.done(), muzzle: [0, 0.074, 0.81], left: [0, 0.018, 0.26], magAt: [0, 0.1, 0.05], bolt: [-0.055, 0.075, -0.01], stock: 0.31 };
    }
    case "shotgun": {
      box("gunwood", WOOD2, 0, 0.0, -0.05, 0.034, 0.05, 0.12, 0.45);
      box("gunwood", WOOD2, 0, -0.018, -0.17, 0.038, 0.08, 0.17, 0.14);
      box("gunwood", WOOD2, 0, -0.03, -0.265, 0.04, 0.1, 0.09, 0.1);
      box("metal", 0x6b3020, 0, -0.036, -0.316, 0.041, 0.108, 0.016, 0.08);
      box("metal", STEEL, 0, 0.055, 0.045, 0.036, 0.062, 0.2);
      box("metal", DARK, 0, 0.016, 0.042, 0.008, 0.006, 0.07);
      cyl("metal", STEEL, 0, 0.078, 0.13, 0.58, 0.0135);
      cyl("metal", DARK, 0, 0.044, 0.13, 0.5, 0.0125);
      box("gunwood", WOOD, 0, 0.044, 0.28, 0.044, 0.042, 0.15);
      for (let i = 0; i < 5; i++) box("gunwood", WOOD2, 0, 0.044, 0.225 + i * 0.028, 0.047, 0.044, 0.008);
      box("metal", 0xb08d4a, 0, 0.094, 0.565, 0.006, 0.008, 0.008);
      b.box("metal", 0xa52d22, 0, 0.026, 0.05, 0.018, 0.018, 0.06);
      return { parts: a.done(), mag: b.done(), muzzle: [0, 0.078, 0.59], left: [0, 0.018, 0.28], magAt: [0, 0.01, 0.06], bolt: [0, 0.018, 0.22], stock: 0.31 };
    }
    case "smg": {
      grip(DARK);
      cyl("metal", STEEL, 0, 0.068, -0.08, 0.2, 0.021);
      cyl("metal", DARK, 0, 0.068, 0.19, 0.3, 0.017);
      for (let i = 0; i < 4; i++) box("metal", 0x111213, 0, 0.068, 0.21 + i * 0.024, 0.036, 0.008, 0.01);
      cyl("metal", STEEL, 0, 0.068, 0.29, 0.34, 0.0085);
      box("metal", DARK, 0, 0.04, 0.06, 0.028, 0.03, 0.18);
      box("metal", DARK, 0, 0.094, 0.28, 0.006, 0.018, 0.01);
      box("metal", 0x6a6d70, -0.028, 0.076, 0.05, 0.02, 0.01, 0.01);
      for (const s of [-1, 1]) cyl("metal", STEEL, s * 0.012, 0.05, -0.28, -0.07, 0.0052);
      box("metal", STEEL, 0, 0.026, -0.28, 0.034, 0.085, 0.01);
      b.box("metal", DARK, 0, -0.03, 0.115, 0.02, 0.17, 0.034, 0.03);
      return { parts: a.done(), mag: b.done(), muzzle: [0, 0.068, 0.35], left: [0, 0.02, 0.175], magAt: [0, -0.06, 0.115], bolt: [-0.03, 0.078, 0.05], stock: 0.26 };
    }
  }
}

export function buildGun(id: WeaponId, mats: Materials): Gun {
  let p = protos.get(id);
  if (!p) protos.set(id, (p = make(id)));
  const root = new THREE.Group();
  const add = (to: THREE.Object3D, l: Proto["parts"]) => {
    for (const { mat, geo } of l) {
      const m = new THREE.Mesh(geo, mats.get(mat));
      m.userData.m = mat;
      m.castShadow = true;
      to.add(m);
    }
  };
  add(root, p.parts);
  let mag: THREE.Object3D | null = null;
  if (p.mag.length) {
    mag = new THREE.Group();
    add(mag, p.mag);
    root.add(mag);
  }
  const v = (a: [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2]);
  return { id, root, mag, muzzle: v(p.muzzle), left: v(p.left), magAt: v(p.magAt), bolt: v(p.bolt), port: new THREE.Vector3(-0.025, 0.08, 0.06), stock: p.stock };
}
