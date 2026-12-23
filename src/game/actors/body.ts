import * as THREE from "three";
import { TAU, clamp, damp, frac, lerp, smooth } from "../core/math";
import type { Gun } from "../combat/guns";
import type { Materials } from "../render/materials";
import { B, type OutfitId, PARENT, REST, bodyGeometry, makeSkeleton } from "./rig";

/** مدخلات التحريك كل إطار، في إطار الشخصية المحلي (z+ أمام، x+ يسار). */
export interface Drive {
  vx: number;
  vz: number;
  ground: boolean;
  crouch: boolean;
  aim: boolean;
  /** زاوية النظر للأعلى موجبة */
  pitch: number;
  /** انحراف التصويب عن اتجاه الجسم */
  yaw: number;
  sprint: boolean;
  /** تقدم التلقيم 0..1 أو -1 */
  reload: number;
  bolt: number;
  /** فرق ارتفاع الأرض عند نقطة محلية (للقدمين) */
  foot?: (x: number, z: number) => number;
}

const L1 = REST[B.armL][1] - REST[B.foreL][1];
const L2 = REST[B.foreL][1] - REST[B.handL][1];
const K1 = REST[B.thighL][1] - REST[B.shinL][1];
const K2 = REST[B.shinL][1] - REST[B.footL][1];

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const v5 = new THREE.Vector3();
const bx = new THREE.Vector3();
const by = new THREE.Vector3();
const bz = new THREE.Vector3();
const mt = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const eu = new THREE.Euler(0, 0, 0, "YXZ");

const rot = (yaw: number, pitch: number, roll = 0, out = new THREE.Quaternion()) => out.setFromEuler(eu.set(pitch, yaw, roll));

// اتجاه اليدين بالنسبة للسلاح: اليمنى على القبضة، واليسرى تحت المقبض الأمامي
const HAND_R = new THREE.Quaternion().setFromAxisAngle(X, -1.98);
const HAND_L = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0.8, 0, -0.6), new THREE.Vector3(0.6, 0, 0.8)),
);
const HAND_LP = new THREE.Quaternion().setFromAxisAngle(X, -1.75).multiply(new THREE.Quaternion().setFromAxisAngle(Y, 0.35));

/**
 * جسم متحرك: هيكل من 17 عظمة، ومزج أوضاع مستمر (وقوف، مشي، جري، ركض، انحناء، قفز، سقوط)
 * مع IK للقدمين على الأرض ولليدين على السلاح. يعادل AnimationTree لكنه محسوب من السرعة الفعلية
 * فلا تنزلق القدمان.
 */
export class Body {
  readonly root = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: THREE.Bone[];
  private wp = REST.map((r) => new THREE.Vector3(r[0], r[1], r[2]));
  private wq = REST.map(() => new THREE.Quaternion());
  gun: Gun | null = null;
  readonly gunPos = new THREE.Vector3();
  readonly gunRot = new THREE.Quaternion();

  phase = 0;
  private sp = 0;
  private dx = 0;
  private dz = 1;
  crouch = 0;
  aim = 0;
  private sprint = 0;
  private air = 0;
  private dip = 0;
  private dipV = 0;
  kick = 0;
  private hitP = 0;
  private hitR = 0;
  private hitVp = 0;
  private hitVr = 0;
  equip = 1;
  dead = -1;
  private fall = -1;
  private fallYaw = 0;
  private bend = 0;
  private legOff = [0, 0];
  private t = Math.random() * 9;
  /** يصبح صحيحاً في الإطار الذي تلمس فيه إحدى القدمين الأرض */
  step = false;
  private lastStep = 0;

  constructor(outfit: OutfitId, mats: Materials, scale = 1) {
    this.bones = makeSkeleton();
    this.mesh = new THREE.SkinnedMesh(bodyGeometry(outfit), [mats.get("cloth"), mats.get("skin")]);
    this.mesh.userData.m = ["cloth", "skin"];
    this.mesh.add(this.bones[0]);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.7);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
    this.root.scale.setScalar(scale);
  }

  dispose() {
    this.mesh.skeleton.dispose();
    this.root.removeFromParent();
  }

  hold(gun: Gun | null) {
    if (this.gun) this.root.remove(this.gun.root);
    this.gun = gun;
    if (gun) this.root.add(gun.root);
    this.equip = 0;
  }

  /** ارتجاج عند تلقي إصابة. px,pz: اتجاه القوة محلياً */
  hit(px: number, pz: number, k = 1) {
    this.hitVp += pz * 6 * k;
    this.hitVr += -px * 6 * k;
  }

  landed(v: number) {
    this.dipV -= Math.min(2.4, v * 0.3);
  }

  die(px: number, pz: number) {
    if (this.dead >= 0) return;
    this.dead = 0;
    // نختار السقوط للأمام أو الخلف حسب اتجاه الضربة
    this.fall = pz >= 0 ? 1 : -1;
    this.fallYaw = clamp(px, -0.8, 0.8) * 0.8 * this.fall;
  }

  revive() {
    this.dead = -1;
    this.hitP = this.hitR = this.hitVp = this.hitVr = 0;
    this.dip = this.dipV = this.kick = 0;
  }

  private set(b: number, q: THREE.Quaternion) {
    this.wq[b].copy(q);
  }

  private place(b: number) {
    const p = PARENT[b];
    this.wp[b].set(REST[b][0] - REST[p][0], REST[b][1] - REST[p][1], REST[b][2] - REST[p][2]).applyQuaternion(this.wq[p]).add(this.wp[p]);
  }

  /** IK لعظمتين نحو هدف مع اتجاه انثناء. */
  private ik(a: number, l1: number, l2: number, target: THREE.Vector3, pole: THREE.Vector3, sg: number) {
    const s = this.wp[a];
    const d = v1.subVectors(target, s);
    const raw = d.length() || 1e-4;
    d.multiplyScalar(1 / raw);
    const dist = clamp(raw, Math.abs(l1 - l2) + 0.015, l1 + l2 - 0.004);
    const c = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - c * c));
    const p = v2.copy(pole).addScaledVector(d, -pole.dot(d));
    if (p.lengthSq() < 1e-6) p.set(0, 0, 1);
    p.normalize();
    const up = v3.copy(d).multiplyScalar(c).addScaledVector(p, h);
    const lo = v4.copy(d).multiplyScalar(dist).sub(up);
    bx.crossVectors(v5.copy(d).negate(), p).normalize().multiplyScalar(sg);
    for (const [b, dir, l] of [
      [a, up, l1],
      [a + 1, lo, l2],
    ] as const) {
      by.copy(dir).multiplyScalar(-1 / l);
      bz.crossVectors(bx, by).normalize();
      this.wq[b].setFromRotationMatrix(mt.makeBasis(bx, by, bz));
    }
    this.wp[a + 1].copy(s).add(up);
    this.wp[a + 2].copy(this.wp[a + 1]).add(lo);
  }

  update(dt: number, d: Drive) {
    this.t += dt;
    const alive = this.dead < 0;
    if (!alive) this.dead = Math.min(1, this.dead + dt / 0.85);
    const D = Math.max(0, this.dead);

    // -------------------------------------------------- تنعيم المتغيرات
    const sp = Math.hypot(d.vx, d.vz);
    this.sp = damp(this.sp, alive ? sp : 0, 12, dt);
    if (sp > 0.25) {
      const k = 1 - Math.exp(-10 * dt);
      this.dx = lerp(this.dx, d.vx / sp, k);
      this.dz = lerp(this.dz, d.vz / sp, k);
      const l = Math.hypot(this.dx, this.dz) || 1;
      this.dx /= l;
      this.dz /= l;
    }
    this.crouch = damp(this.crouch, d.crouch && alive ? 1 : 0, 9, dt);
    this.aim = damp(this.aim, d.aim && alive ? 1 : 0, d.aim ? 14 : 7, dt);
    this.sprint = damp(this.sprint, d.sprint ? 1 : 0, 8, dt);
    this.air = damp(this.air, d.ground ? 0 : 1, d.ground ? 14 : 8, dt);
    this.kick = damp(this.kick, 0, 13, dt);
    this.equip = Math.min(1, this.equip + dt / 0.32);
    this.dipV += (-this.dip * 190 - this.dipV * 20) * dt;
    this.dip += this.dipV * dt;
    this.hitVp += (-this.hitP * 150 - this.hitVp * 15) * dt;
    this.hitP += this.hitVp * dt;
    this.hitVr += (-this.hitR * 150 - this.hitVr * 15) * dt;
    this.hitR += this.hitVr * dt;

    const s = this.sp;
    const mv = smooth(0.08, 0.9, s);
    const run = smooth(1.9, 4.2, s);
    const f = 0.62 + 0.185 * s;
    if (mv > 0.01) this.phase = frac(this.phase + f * dt);
    const duty = s < 4.2 ? lerp(0.64, 0.36, s / 4.2) : lerp(0.36, 0.28, clamp((s - 4.2) / 2.3, 0, 1));
    const reach = Math.min(1.12, (s / f) * duty);
    const lift = lerp(0.075, 0.26, smooth(1.2, 5.6, s)) * (1 - this.crouch * 0.35);
    const ph = this.phase * TAU;

    // خطوة مسموعة عند ملامسة كل قدم
    const half = Math.floor(this.phase * 2);
    this.step = mv > 0.5 && half !== this.lastStep && this.air < 0.3 && alive;
    this.lastStep = half;

    // -------------------------------------------------- الحوض والجذع
    const cr = this.crouch;
    const breathe = Math.sin(this.t * 1.7) * 0.004 * (1 - mv);
    const mid = (duty / 2) * TAU;
    const bob = mv * lerp(0.016, -0.034, run) * Math.cos(2 * (ph - mid));
    const sway = mv * 0.016 * Math.cos(ph - mid);
    const twist = -mv * lerp(0.1, 0.2, run) * Math.cos(ph) * this.dz;
    const bladed = this.aim * (this.gun && this.gun.stock > 0 ? -0.5 : -0.12);

    const t1 = smooth(0, 0.5, D);
    const t2 = smooth(0.22, 1, D);
    const hips = this.wp[0];
    hips.set(sway, 0.95 - cr * 0.33 - run * 0.03 + bob + breathe + Math.max(-0.3, this.dip) + this.bend, -cr * 0.05 - this.aim * 0.02);
    if (!alive) {
      hips.y = lerp(lerp(hips.y, 0.62, t1), 0.13, t2);
      hips.z += this.fall * (0.08 * t1 + 0.2 * t2);
    }
    const fw = this.dz * mv;
    const lean = 0.03 + 0.1 * run * fw + this.sprint * 0.12 + cr * 0.42;
    const roll = -this.dx * mv * 0.05 * (0.4 + run);
    const deadPitch = this.fall * (0.35 * t1 + 1.2 * t2);
    rot(twist + bladed * 0.7 + this.fallYaw * t2, lean * 0.35 + (alive ? 0 : deadPitch), roll, q1);
    this.set(B.hips, q1);

    const pit = -d.pitch;
    const chestYaw = d.yaw * 0.85 + bladed - twist * 0.9;
    rot(chestYaw + this.fallYaw * t2, alive ? lean + pit * 0.42 * lerp(0.5, 1, this.aim) + this.hitP * 0.5 : deadPitch * 1.02, alive ? roll * 0.6 + this.hitR * 0.5 : 0.12 * t2, q2);
    this.place(B.spine);
    this.set(B.spine, q3.slerpQuaternions(q1, q2, 0.5));
    this.place(B.chest);
    this.set(B.chest, q2);

    const tilt = this.aim * (this.gun && this.gun.stock > 0 ? 0.13 : 0);
    rot(d.yaw * (alive ? 1 : 0.2), alive ? pit * 0.82 + cr * 0.06 + this.aim * 0.07 + this.hitP * 0.35 : deadPitch * 0.9 - this.fall * 0.25 * t2, alive ? tilt : 0.3 * t2, q3);
    this.place(B.neck);
    this.set(B.neck, q1.slerpQuaternions(q2, q3, 0.5));
    this.place(B.head);
    this.set(B.head, q3);

    // -------------------------------------------------- الساقان
    let low = 0;
    for (const i of [0, 1]) {
      const sd = i ? -1 : 1;
      const th = i ? B.thighR : B.thighL;
      const u = frac(this.phase + i * 0.5);
      let along: number;
      let up = 0;
      let toe: number;
      let hold = 1;
      if (u < duty) {
        const k = u / duty;
        along = reach * (0.5 - k);
        toe = k < 0.18 ? (1 - k / 0.18) * -0.26 : k > 0.62 ? ((k - 0.62) / 0.38) * 0.62 : 0;
        up = k > 0.62 ? ((k - 0.62) / 0.38) * 0.06 : 0;
      } else {
        const k = (u - duty) / (1 - duty);
        along = reach * (-0.5 + k * k * (3 - 2 * k));
        up = lift * Math.sin(Math.PI * Math.min(1, k * 1.04)) ** 0.9 + 0.06 * (1 - k);
        toe = lerp(0.72, -0.26, k);
        hold = 1 - Math.sin(Math.PI * k);
      }
      const st = this.aim * 0.55 + cr * 0.75;
      const baseZ = (i ? -0.15 : 0.13) * Math.min(1, st + 0.12) * (1 - mv * 0.6);
      const baseX = sd * lerp(lerp(0.105, 0.15, Math.max(cr, this.aim * 0.6)), 0.075, run);
      let fx = baseX + this.dx * along * mv;
      let fz = baseZ + this.dz * along * mv;
      let fy = 0.085 + up * mv;
      const tp = toe * mv * this.dz;
      if (this.air > 0.02) {
        fx = lerp(fx, sd * 0.12, this.air);
        fz = lerp(fz, i ? -0.24 : 0.16, this.air);
        fy = lerp(fy, i ? 0.24 : 0.33, this.air);
      }
      if (d.foot && alive && this.air < 0.5) {
        const g = clamp(d.foot(fx, fz), -0.34, 0.42);
        this.legOff[i] = damp(this.legOff[i], g * hold, 20, dt);
        fy += this.legOff[i];
        low = Math.min(low, this.legOff[i]);
      }
      const tgt = new THREE.Vector3(fx, fy, fz);
      if (!alive) tgt.lerp(new THREE.Vector3(sd * (0.13 + 0.06 * i) - this.fall * Math.sin(this.fallYaw) * 0.5, 0.075, hips.z - this.fall * (0.83 - 0.1 * i)), t2);
      this.place(th);
      const pole = alive ? new THREE.Vector3(sd * (0.12 + cr * 0.35), 0, 1) : new THREE.Vector3(sd * 0.4, 1, 0.3);
      this.ik(th, K1, K2, tgt, pole, 1);
      rot(sd * (0.12 + cr * 0.12) + bladed * 0.4, alive ? tp * 0.9 : lerp(0, this.fall > 0 ? 1.2 : -0.9, t2), 0, q1);
      this.set(th + 2, q1);
    }
    this.bend = damp(this.bend, low * 0.8, 9, dt);

    // -------------------------------------------------- السلاح واليدان
    if (this.gun && alive) this.poseGun(d);
    else {
      for (const i of [0, 1]) {
        const sd = i ? -1 : 1;
        const a = i ? B.armR : B.armL;
        this.place(a);
        const sw = -Math.cos(ph + (i ? Math.PI : 0)) * mv * lerp(0.18, 0.34, run);
        const tgt = new THREE.Vector3(this.wp[a].x + sd * 0.07, this.wp[a].y - lerp(0.5, 0.34, run), this.wp[a].z + 0.06 + sw * this.dz + run * 0.14);
        if (!alive) tgt.lerp(new THREE.Vector3(this.wp[B.chest].x + sd * (0.46 + i * 0.05), 0.06, this.wp[B.chest].z + this.fall * (i ? 0.24 : -0.1)), t2);
        this.ik(a, L1, L2, tgt, alive ? v5.set(sd * 0.3, -0.2, -1).clone() : new THREE.Vector3(sd, 0.6, 0), -1);
        this.set(a + 2, this.wq[a + 1]);
      }
    }

    // -------------------------------------------------- إلى عظام محلية
    for (let b = 0; b < 17; b++) {
      const p = PARENT[b];
      const bone = this.bones[b];
      if (p < 0) {
        bone.position.copy(this.wp[0]);
        bone.quaternion.copy(this.wq[0]);
      } else bone.quaternion.copy(q1.copy(this.wq[p]).invert()).multiply(this.wq[b]);
    }
  }

  private poseGun(d: Drive) {
    const g = this.gun!;
    const C = this.wp[B.chest];
    const long = g.stock > 0;
    const a = this.aim;
    const sp = this.sprint * (1 - a);
    const pos = this.gunPos;
    const q = this.gunRot;
    const swing = Math.cos(this.phase * TAU) * smooth(0.5, 5, this.sp);

    // وضع الاستعداد المنخفض
    const base = rot(d.yaw * 0.6, 0, 0, new THREE.Quaternion());
    const lowQ = rot(d.yaw * 0.6 + (long ? 0.62 : 0.25), long ? 0.5 : 0.72, long ? 0.12 : 0, new THREE.Quaternion());
    const low = new THREE.Vector3(long ? -0.14 : -0.07, long ? -0.03 : -0.05, long ? 0.18 : 0.25).applyQuaternion(base).add(C);
    // وضع الركض: السلاح مرفوع أمام الصدر
    const runQ = rot((long ? 1.0 : 0.3) + swing * 0.1, long ? -0.5 : 0.5, 0.1, new THREE.Quaternion());
    const runP = new THREE.Vector3((long ? -0.15 : -0.13) + swing * 0.03, -0.11 + Math.abs(swing) * 0.02, 0.21).add(C);
    // وضع التصويب
    const kick = this.kick;
    const aimQ = rot(d.yaw, -d.pitch - kick * 0.09, long ? 0.03 : 0, new THREE.Quaternion());
    const yawQ = rot(d.yaw, 0, 0, new THREE.Quaternion());
    const aimP = long
      ? new THREE.Vector3(-0.1, 0.2, 0.045).applyQuaternion(yawQ).add(C).add(new THREE.Vector3(0, -0.055, g.stock - kick * 0.055).applyQuaternion(aimQ))
      : new THREE.Vector3(-0.045, 0.235 + d.pitch * 0.1, 0.1).applyQuaternion(yawQ).add(C).add(new THREE.Vector3(0, 0, 0.37 - kick * 0.05).applyQuaternion(aimQ));

    pos.copy(low).lerp(runP, sp).lerp(aimP, a);
    q.copy(lowQ).slerp(runQ, sp).slerp(aimQ, a);

    // التلقيم: السلاح يميل واليد اليسرى تنتقل بين المخزن والحزام
    const r = d.reload;
    const leftHome = g.left.clone();
    const leftP = leftHome.clone().applyQuaternion(q).add(pos);
    let blendL = 0;
    if (r >= 0 && r <= 1) {
      const w = smooth(0, 0.12, r) * smooth(1, 0.9, r);
      const rq = rot(d.yaw * 0.6 + 0.35, -0.28, -0.42, new THREE.Quaternion());
      const rp = new THREE.Vector3(-0.12, 0.05, 0.24).applyQuaternion(base).add(C);
      pos.lerp(rp, w);
      q.slerp(rq, w);
      const mag = g.magAt.clone().applyQuaternion(q).add(pos);
      const belt = new THREE.Vector3(0.15, 0.02, 0.12).applyQuaternion(this.wq[0]).add(this.wp[0]);
      const bolt = g.bolt.clone().applyQuaternion(q).add(pos);
      const home = leftHome.applyQuaternion(q).add(pos);
      const seq: [number, THREE.Vector3][] = [
        [0, home],
        [0.14, mag],
        [0.2, mag],
        [0.4, belt],
        [0.48, belt],
        [0.68, mag],
        [0.76, mag],
        [0.86, bolt],
        [0.92, bolt.clone().add(new THREE.Vector3(0, 0, -0.06).applyQuaternion(q))],
        [1, home],
      ];
      let i = 1;
      while (i < seq.length - 1 && r > seq[i][0]) i++;
      leftP.copy(seq[i - 1][1]).lerp(seq[i][1], smooth(seq[i - 1][0], seq[i][0], r));
      blendL = w;
      if (g.mag) {
        const out = r > 0.2 && r < 0.68;
        g.mag.visible = r < 0.42 || r > 0.47;
        if (out) {
          const rel = leftP.clone().sub(mag).applyQuaternion(q1.copy(q).invert());
          g.mag.position.copy(rel);
        } else g.mag.position.set(0, 0, 0);
      }
    } else if (g.mag) {
      g.mag.visible = g.id !== "german" && g.id !== "shotgun";
      g.mag.position.set(0, 0, 0);
    }

    // إخراج السلاح عند التبديل
    if (this.equip < 1) {
      const e = 1 - smooth(0, 1, this.equip);
      pos.y -= e * 0.34;
      pos.z -= e * 0.08;
      q.multiply(rot(0, e * 0.9, 0, q1));
      leftP.y -= e * 0.34;
    }
    if (blendL === 0) leftP.copy(g.left).applyQuaternion(q).add(pos);

    g.root.position.copy(pos);
    g.root.quaternion.copy(q);

    // اليد اليمنى: على القبضة، أو على الترباس بعد كل طلقة
    const hr = q2.copy(q).multiply(HAND_R);
    const wr = v5.set(0, -1, 0).applyQuaternion(hr);
    const right = new THREE.Vector3(0, -0.012, 0).applyQuaternion(q).add(pos);
    if (d.bolt > 0 && d.bolt < 1) {
      const k = Math.sin(Math.PI * d.bolt);
      const bp = g.bolt.clone();
      bp.z -= 0.07 * smooth(0.25, 0.5, d.bolt) * smooth(0.8, 0.55, d.bolt);
      right.lerp(bp.applyQuaternion(q).add(pos), smooth(0, 0.5, k));
    }
    right.addScaledVector(wr, -0.066);
    this.place(B.armR);
    this.ik(B.armR, L1, L2, right.clone(), new THREE.Vector3(-0.62, -0.75, -0.3), -1);
    this.set(B.handR, q2.copy(q).multiply(HAND_R));

    const hl = q3.copy(q).multiply(long ? HAND_L : HAND_LP);
    const lw = v5.set(0, -1, 0).applyQuaternion(hl).clone();
    const left = leftP.clone().addScaledVector(lw, -0.06);
    this.place(B.armL);
    this.ik(B.armL, L1, L2, left, new THREE.Vector3(0.5, -0.85, -0.05), -1);
    this.set(B.handL, q3.copy(q).multiply(long ? HAND_L : HAND_LP));
  }

  /** موضع فوهة السلاح في العالم */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    if (!this.gun) return out.set(0, 1.4, 0.4).applyMatrix4(this.root.matrixWorld);
    this.root.updateMatrixWorld();
    this.gun.root.updateMatrixWorld(true);
    return out.copy(this.gun.muzzle).applyMatrix4(this.gun.root.matrixWorld);
  }

  headPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.wp[B.head]).add(v1.set(0, 0.1, 0.01).applyQuaternion(this.wq[B.head])).multiplyScalar(this.root.scale.x).applyAxisAngle(Y, this.root.rotation.y).add(this.root.position);
  }

  chestPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.wp[B.chest]).add(v1.set(0, 0.08, 0).applyQuaternion(this.wq[B.chest])).multiplyScalar(this.root.scale.x).applyAxisAngle(Y, this.root.rotation.y).add(this.root.position);
  }
}
void Z;
