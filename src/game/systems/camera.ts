import type * as THREE from "three";
import type { Player } from "../actors/player";
import { clamp, damp } from "../core/math";
import { type Collision, NO_CAM, SOFT } from "../world/collision";
import type { Settings } from "./save";

/** كاميرا منظور ثالث من فوق الكتف: تتبع ناعم، ولا تعبر الجدران، وتقترب عند التصويب. */
export class Rig {
  dist = 3.3;
  private cur = 3.3;
  private side = 0.45;
  private py = 0;
  private hy = 1.6;
  private fov = 66;
  trauma = 0;
  private t = 0;
  /** الكاميرا داخل جسم اللاعب تقريباً فنخفيه */
  hide = false;
  calm = false;

  constructor(
    private cam: THREE.PerspectiveCamera,
    private col: Collision,
  ) {}

  snap(p: Player) {
    this.py = p.y;
    this.cur = this.dist;
    this.trauma = 0;
  }

  zoom(d: number) {
    this.dist = clamp(this.dist + d, 1.9, 5.6);
  }

  /** زاوية الرؤية العمودية مع ضمان مجال أفقي كافٍ في الوضع الطولي. */
  static vfov(base: number, aspect: number): number {
    if (aspect >= 1.25) return base;
    const h = Math.tan((base * Math.PI) / 360) * 1.25;
    return Math.min(96, (Math.atan(h / aspect) * 360) / Math.PI);
  }

  update(dt: number, p: Player, s: Settings, indoors: boolean) {
    this.t += dt;
    const w = p.weapon;
    const aim = p.aim && !!w;
    this.py = Math.abs(this.py - p.y) > 1.6 ? p.y : damp(this.py, p.y, p.ground ? 15 : 40, dt);
    this.hy = damp(this.hy, p.dead ? 0.7 : p.crouch ? 1.16 : 1.6, 9, dt);
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    const cp = Math.cos(p.pitch);
    const fx = sy * cp;
    const fy = Math.sin(p.pitch);
    const fz = cy * cp;
    const rx = -cy;
    const rz = sy;
    const hx = p.x;
    const hy = this.py + this.hy;
    const hz = p.z;
    const mask = NO_CAM | SOFT;

    let side = p.dead ? 0 : aim ? 0.5 : indoors ? 0.36 : 0.46;
    if (side > 0 && this.col.ray(hx, hy, hz, rx, 0, rz, side + 0.24, mask)) side = Math.max(0, this.col.hit.t - 0.22);
    this.side = side < this.side ? side : damp(this.side, side, 6, dt);
    const px = hx + rx * this.side;
    const pz = hz + rz * this.side;

    let want = aim ? (w.fov < 30 ? 0.85 : 1.35) : Math.min(this.dist, indoors ? 2.35 : 9) * (p.sprint ? 1.08 : 1);
    if (p.dead) want = 3.6;
    let free = want;
    // عدة أشعة حول المحور حتى لا يقطع مستوى القص القريب زوايا الجدران
    const ux = -sy * fy;
    const uy = cp;
    const uz = -cy * fy;
    for (const [a, b] of [
      [0, 0],
      [0.17, 0.1],
      [-0.17, 0.1],
      [0.17, -0.1],
      [-0.17, -0.1],
    ]) {
      if (this.col.ray(px + rx * a + ux * b, hy + uy * b, pz + rz * a + uz * b, -fx, -fy, -fz, want + 0.2, mask)) free = Math.min(free, this.col.hit.t - 0.16);
    }
    free = Math.max(0.12, free);
    if (free < want) this.cur = Math.min(this.cur, free) < free - 0.02 ? damp(this.cur, free, 7, dt) : free;
    else this.cur = damp(this.cur, want, want < this.cur ? 16 : 5.5, dt);

    let x = px - fx * this.cur;
    let y = hy - fy * this.cur;
    let z = pz - fz * this.cur;
    y = Math.max(y, this.col.terrain.height(x, z) + 0.16);

    this.trauma = Math.max(0, this.trauma - dt * 2.4);
    const q = this.calm ? 0 : this.trauma * this.trauma * 0.045;
    const T = this.t * 34;
    x += Math.sin(T) * q;
    y += Math.sin(T * 1.31 + 2) * q;
    z += Math.cos(T * 0.87) * q;
    this.cam.position.set(x, y, z);
    this.cam.lookAt(x + fx, y + fy + Math.sin(T * 0.7) * q * 0.3, z + fz);

    const base = aim ? w.fov : s.fov + (p.sprint ? 5 : 0) + (indoors ? 5 : 0);
    this.fov = damp(this.fov, base, aim ? 13 : 8, dt);
    const v = Rig.vfov(this.fov, this.cam.aspect);
    if (Math.abs(this.cam.fov - v) > 0.01) {
      this.cam.fov = v;
      this.cam.updateProjectionMatrix();
    }
    this.cam.updateMatrixWorld();
    this.hide = this.cur < 0.55 && !p.dead;
  }
}
