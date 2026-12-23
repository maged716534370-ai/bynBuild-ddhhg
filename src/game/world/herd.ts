import * as THREE from "three";
import { Rng, damp, dampAngle, frac } from "../core/math";
import { Geo } from "../render/geo";
import type { Materials } from "../render/materials";
import type { PropOut } from "./props";
import type { Terrain } from "./terrain";

interface Goat {
  root: THREE.Group;
  legs: THREE.Object3D[];
  head: THREE.Object3D;
  x: number;
  z: number;
  yaw: number;
  tx: number;
  tz: number;
  wait: number;
  ph: number;
  sp: number;
  pen: { x: number; z: number; w: number; d: number };
}

/** قطيع ماعز يتجول داخل الحظائر ويرعى، ويبتعد إذا اقترب اللاعب. */
export class Herd {
  private list: Goat[] = [];
  private rng = new Rng(88);

  constructor(
    scene: THREE.Scene,
    mats: Materials,
    private terrain: Terrain,
    pens: PropOut["pens"],
  ) {
    const coats = [0x2b221c, 0xd9cdb8, 0x6b4427, 0xb9a88c];
    pens.forEach((pen, pi) => {
      for (let i = 0; i < (pi ? 3 : 4); i++) {
        const hex = coats[(i + pi) % 4];
        const b = new Geo();
        b.paint(hex);
        b.tube("cloth", [[0, 0.56, -0.36], [0, 0.6, -0.3], [0, 0.6, 0], [0, 0.6, 0.24], [0, 0.62, 0.36]], [0.06, 0.16, 0.18, 0.165, 0.09], 9, 0.85);
        b.tube("cloth", [[0, 0.66, 0.28], [0, 0.82, 0.44]], [0.095, 0.07], 7, 0.95);
        b.tube("cloth", [[0, 0.62, -0.34], [0, 0.72, -0.43]], [0.04, 0.015], 5);
        const h = new Geo();
        h.paint(hex, 0.92);
        h.tube("cloth", [[0, 0.06, -0.06], [0, 0.05, 0.04], [0, 0, 0.17], [0, -0.03, 0.22]], [0.05, 0.078, 0.052, 0.03], 7);
        h.paint(hex, 0.7);
        for (const s of [-1, 1]) {
          h.tube("cloth", [[s * 0.06, 0.05, -0.02], [s * 0.15, -0.02, -0.03]], [0.03, 0.02], 5);
          h.paint(0x4a4034);
          h.tube("paint", [[s * 0.03, 0.11, -0.02], [s * 0.05, 0.2, -0.08], [s * 0.07, 0.21, -0.17]], [0.02, 0.015, 0.005], 5);
        }
        h.paint(0x2a221c);
        h.tube("cloth", [[0, -0.05, 0.14], [0, -0.15, 0.13]], [0.02, 0.005], 5);
        const root = new THREE.Group();
        root.add(b.meshes(mats));
        const head = h.meshes(mats);
        head.matrixAutoUpdate = true;
        head.position.set(0, 0.84, 0.47);
        root.add(head);
        const legs = [[-0.09, 0.24], [0.09, 0.24], [-0.09, -0.27], [0.09, -0.27]].map(([x, z]) => {
          const l = new Geo();
          l.paint(hex, 0.8);
          l.tube("cloth", [[0, 0.05, 0], [0, -0.24, 0.01], [0, -0.5, 0]], [0.055, 0.032, 0.026], 6, 0.75);
          const m = l.meshes(mats);
          m.matrixAutoUpdate = true;
          m.position.set(x, 0.5, z);
          root.add(m);
          return m;
        });
        root.scale.setScalar(this.rng.range(0.82, 1.08));
        scene.add(root);
        const x = pen.x + this.rng.range(-0.4, 0.4) * pen.w;
        const z = pen.z + this.rng.range(-0.4, 0.4) * pen.d;
        this.list.push({ root, legs, head, x, z, yaw: this.rng.range(0, 6), tx: x, tz: z, wait: this.rng.range(0, 4), ph: 0, sp: 0, pen });
      }
    });
  }

  update(dt: number, px: number, pz: number) {
    for (const g of this.list) {
      const near = Math.hypot(px - g.x, pz - g.z);
      g.root.visible = near < 62;
      if (!g.root.visible) continue;
      const scared = near < 3.2;
      g.wait -= dt;
      const dx = g.tx - g.x;
      const dz = g.tz - g.z;
      const d = Math.hypot(dx, dz);
      if ((d < 0.25 && g.wait < 0) || (scared && g.wait < 2)) {
        g.tx = g.pen.x + this.rng.range(-0.5, 0.5) * g.pen.w;
        g.tz = g.pen.z + this.rng.range(-0.5, 0.5) * g.pen.d;
        g.wait = this.rng.range(3, 9);
      }
      const go = d > 0.25 ? (scared ? 2.4 : 0.6) : 0;
      g.sp = damp(g.sp, go, 5, dt);
      if (d > 0.25) {
        g.yaw = dampAngle(g.yaw, Math.atan2(dx, dz), 4, dt);
        g.x += Math.sin(g.yaw) * g.sp * dt;
        g.z += Math.cos(g.yaw) * g.sp * dt;
      }
      g.ph = frac(g.ph + g.sp * dt * 1.25);
      const a = Math.sin(g.ph * 6.283) * Math.min(0.5, g.sp * 0.5);
      g.legs[0].rotation.x = g.legs[3].rotation.x = a;
      g.legs[1].rotation.x = g.legs[2].rotation.x = -a;
      const graze = g.sp < 0.15 ? 1 : 0;
      g.head.position.y = damp(g.head.position.y, 0.84 - graze * 0.42, 2.4, dt);
      g.head.rotation.x = damp(g.head.rotation.x, graze * (0.85 + Math.sin(g.wait * 7) * 0.08), 3, dt);
      g.root.position.set(g.x, this.terrain.height(g.x, g.z), g.z);
      g.root.rotation.y = g.yaw;
    }
  }
}
