import * as THREE from "three";
import { type Gun, buildGun } from "../combat/guns";
import { clamp, damp, dampAngle, wrapAngle } from "../core/math";
import type { Input } from "../core/input";
import { MAX_SLOTS, WEAPONS, type WeaponDef, type WeaponId } from "../data/weapons";
import type { Arena } from "../systems/arena";
import type { Settings } from "../systems/save";
import type { Mover, Surface } from "../world/collision";
import { Body, type Drive } from "./body";

export interface Slot {
  id: WeaponId;
  mag: number;
  reserve: number;
}

const RUN = 4.3;
const SPRINT = 6.5;
const WALK = 1.75;
const CROUCH = 2.05;
const HEAL_TIME = 1.7;
const v = new THREE.Vector3();

export class Player implements Mover {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  r = 0.3;
  h = 1.74;
  ground = true;
  kind: Surface = "soil";
  land = 0;
  /** اتجاه الكاميرا؛ الأمام = (sin yaw, cos yaw) */
  yaw = Math.PI;
  pitch = 0;
  bodyYaw = Math.PI;
  hp = 100;
  stamina = 100;
  bandages = 1;
  dead = false;
  crouch = false;
  aim = false;
  sprint = false;
  heal = -1;
  slots: Slot[] = [];
  cur = 0;
  reload = -1;
  bloom = 0;
  /** ثوانٍ منذ آخر طلقة */
  since = 99;
  hurtT = 99;
  readonly body: Body;
  private guns = new Map<WeaponId, Gun>();
  private cool = 0;
  private bolt = -1;
  private rp = 0;
  private ry = 0;
  private heldFire = 0;
  private stage = 0;
  private tired = false;
  private coyote = 0;
  private drive: Drive;

  constructor(private a: Arena) {
    this.body = new Body("guard", a.mats);
    a.world.scene.add(this.body.root);
    this.drive = {
      vx: 0,
      vz: 0,
      ground: true,
      crouch: false,
      aim: false,
      pitch: 0,
      yaw: 0,
      sprint: false,
      reload: -1,
      bolt: -1,
      foot: (lx, lz) => {
        const s = Math.sin(this.bodyYaw);
        const c = Math.cos(this.bodyYaw);
        const wx = this.x + lx * c + lz * s;
        const wz = this.z - lx * s + lz * c;
        return this.a.world.col.support(wx, wz, this.y + 0.45, 0.04).y - this.y;
      },
    };
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }
  get slot(): Slot | undefined {
    return this.slots[this.cur];
  }
  get weapon(): WeaponDef | null {
    const s = this.slot;
    return s ? WEAPONS[s.id] : null;
  }
  eye(): number {
    return this.crouch ? 1.06 : 1.56;
  }

  spawn(x: number, y: number, z: number, yaw: number) {
    Object.assign(this, { x, y, z, yaw, bodyYaw: yaw, vx: 0, vy: 0, vz: 0, pitch: -0.04, hp: 100, stamina: 100, dead: false, crouch: false, heal: -1, reload: -1, bolt: -1, since: 99, hurtT: 99, bloom: 0, rp: 0, ry: 0, ground: true, cool: 0 });
    this.body.revive();
    this.body.root.visible = true;
    this.sync();
  }

  equipAll(gear: Slot[], cur = 0) {
    this.slots = gear.map((g) => ({ ...g }));
    this.cur = clamp(cur, 0, Math.max(0, this.slots.length - 1));
    this.show();
  }

  private gun(id: WeaponId): Gun {
    let g = this.guns.get(id);
    if (!g) this.guns.set(id, (g = buildGun(id, this.a.mats)));
    return g;
  }

  private show() {
    const s = this.slot;
    this.body.hold(s ? this.gun(s.id) : null);
    this.reload = -1;
    this.bolt = -1;
    this.bloom = 0;
    this.cool = Math.max(this.cool, 0.3);
  }

  swap(i: number) {
    if (i === this.cur || i < 0 || i >= this.slots.length) return;
    this.cur = i;
    this.show();
    this.a.audio.play("equip", { gain: 0.5 });
  }

  /** يضيف سلاحاً؛ يعيد السلاح الذي أُخلي مكانه عند امتلاء الحمولة. */
  give(s: Slot): Slot | null {
    const have = this.slots.find((q) => q.id === s.id);
    if (have) {
      have.reserve = Math.min(WEAPONS[s.id].reserve, have.reserve + s.mag + s.reserve);
      return null;
    }
    let out: Slot | null = null;
    if (this.slots.length >= MAX_SLOTS) {
      out = this.slots[this.cur];
      this.slots[this.cur] = s;
    } else {
      this.slots.push(s);
      this.cur = this.slots.length - 1;
    }
    this.show();
    return out;
  }

  drop(): Slot | null {
    if (this.slots.length < 2) return null;
    const [s] = this.slots.splice(this.cur, 1);
    this.cur = Math.min(this.cur, this.slots.length - 1);
    this.show();
    return s;
  }

  ammo(): boolean {
    let any = false;
    for (const s of this.slots) {
      const d = WEAPONS[s.id];
      if (s.reserve < d.reserve) {
        s.reserve = Math.min(d.reserve, s.reserve + Math.ceil(d.mag * (d.mag > 10 ? 1.5 : 2.4)));
        any = true;
      }
    }
    return any;
  }

  hurt(amount: number, fx: number, fz: number) {
    if (this.dead) return;
    this.hp -= amount;
    this.hurtT = 0;
    this.heal = -1;
    const dx = this.x - fx;
    const dz = this.z - fz;
    const l = Math.hypot(dx, dz) || 1;
    const s = Math.sin(this.bodyYaw);
    const c = Math.cos(this.bodyYaw);
    const lx = (dx * c - dz * s) / l;
    const lz = (dx * s + dz * c) / l;
    this.body.hit(lx, lz, clamp(amount / 28, 0.3, 1));
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.aim = this.sprint = false;
      this.body.hold(null);
      this.body.die(lx, lz);
      this.a.playerDown();
    }
  }

  // ------------------------------------------------------------------ السلاح

  private startReload() {
    const s = this.slot;
    const d = this.weapon;
    if (!s || !d || this.reload >= 0 || s.mag >= d.mag || s.reserve <= 0) return;
    this.reload = 0;
    this.stage = 0;
    this.heal = -1;
  }

  private tickReload(dt: number) {
    const s = this.slot!;
    const d = this.weapon!;
    this.reload += dt / d.reload;
    const au = this.a.audio;
    if (d.shells) {
      if (this.reload >= 1) {
        s.mag++;
        s.reserve--;
        au.play("shellin", { gain: 0.6 });
        this.reload = s.mag < d.mag && s.reserve > 0 ? 0.001 : -1;
        if (this.reload < 0) au.play("bolt", { gain: 0.6 });
      }
      return;
    }
    if (this.stage === 0 && this.reload > 0.18) {
      this.stage = 1;
      au.play("magout", { gain: 0.6 });
    }
    if (this.stage === 1 && this.reload > 0.7) {
      this.stage = 2;
      au.play("magin", { gain: 0.7 });
      const n = Math.min(d.mag - s.mag, s.reserve);
      s.mag += n;
      s.reserve -= n;
    }
    if (this.stage === 2 && this.reload > 0.88) {
      this.stage = 3;
      au.play("bolt", { gain: 0.6 });
    }
    if (this.reload >= 1) this.reload = -1;
  }

  private trigger(dt: number, inp: Input, auto: boolean) {
    const s = this.slot;
    const d = this.weapon;
    if (!s || !d) return;
    const held = inp.is("fire") || auto;
    const press = inp.hit("fire");
    this.heldFire = held ? this.heldFire + dt : 0;
    if (!held && !press) return;
    if (this.heal >= 0) this.heal = -1;
    // الأسلحة النصف آلية تكرر عند استمرار الضغط بوتيرة أبطأ (مناسب للمس)
    const go = press || d.auto || this.heldFire > (60 / d.rpm) * 1.25;
    if (!go || this.cool > 0 || this.body.equip < 0.85) return;
    if (this.reload >= 0) {
      if (d.shells && s.mag > 0) this.reload = -1;
      else return;
    }
    if (s.mag <= 0) {
      if (press) this.a.audio.play("dry", { gain: 0.6 });
      this.cool = 0.25;
      this.startReload();
      return;
    }
    s.mag--;
    this.cool = 60 / d.rpm;
    this.since = 0;
    this.body.kick = 1;
    if (d.bolt) this.bolt = 0;
    const k = (this.aim ? 0.78 : 1) * (this.crouch ? 0.8 : 1);
    const r = this.a.rng;
    const up = d.kick * k * r.range(0.85, 1.15);
    const sd = d.side * k * r.range(-1, 1);
    this.pitch += up;
    this.yaw += sd;
    this.rp += up * 0.62;
    this.ry += sd * 0.5;
    this.a.playerShot(d);
    this.bloom = Math.min(d.bloomMax, this.bloom + d.bloom);
    this.a.noise(this.x, this.y, this.z, d.noise);
    this.a.audio.shot(d.id, null);
    if (d.bolt) setTimeout(() => this.a.audio.play("bolt", { gain: 0.45 }), 330);
    this.a.shake(d.kick * 7);
    if (s.mag === 0 && s.reserve > 0) this.since = 0;
  }

  /** نصف زاوية التشتت الحالية */
  spread(): number {
    const d = this.weapon;
    if (!d) return 0.03;
    const move = clamp(this.speed / RUN, 0, 1.4);
    return (this.aim ? d.aim : d.hip) * (1 + move * (this.aim ? 1.1 : 0.55)) * (this.crouch ? 0.72 : 1) + this.bloom * (this.aim ? 0.55 : 1) + (this.ground ? 0 : 0.05);
  }

  // ------------------------------------------------------------------ إطار

  update(dt: number, inp: Input, s: Settings, autoFire: boolean) {
    const a = this.a;
    const key = inp.poll();
    if (this.dead) {
      this.vx = damp(this.vx, 0, 5, dt);
      this.vz = damp(this.vz, 0, 5, dt);
      a.world.col.move(this, dt);
      this.drive.vx = this.drive.vz = 0;
      this.drive.reload = -1;
      this.body.update(dt, this.drive);
      this.sync();
      return;
    }
    this.since += dt;
    this.hurtT += dt;
    this.cool -= dt;
    const d = this.weapon;

    // النظر
    const sens = 0.0023 * s.sens * (this.aim ? s.aimSens * (d ? d.fov / 60 : 1) + 0.12 : 1) * (inp.touch ? 1.9 : 1);
    this.yaw -= inp.lx * sens + key.turn * dt * (this.aim ? 1.1 : 2.3) * s.sens;
    this.pitch += (inp.ly * sens * (s.invertY ? 1 : -1)) + key.tilt * dt * 1.2;
    inp.lx = inp.ly = 0;
    // عودة جزئية للارتداد
    const back = 1 - Math.exp(-7 * dt);
    if (this.since > 0.09) {
      this.pitch -= this.rp * back;
      this.yaw -= this.ry * back;
      this.rp -= this.rp * back;
      this.ry -= this.ry * back;
    }
    this.pitch = clamp(this.pitch, -1.25, 1.2);
    this.yaw = wrapAngle(this.yaw);

    // الوضعيات
    if (inp.hit("crouch")) {
      if (!this.crouch) this.crouch = true;
      else if (a.world.col.ceiling(this.x, this.z, this.y + 0.9, 0.2) > this.y + 1.8) this.crouch = false;
      a.audio.play("cloth", { gain: 0.18 });
    }
    const mag = Math.min(1, Math.hypot(inp.mx, inp.my));
    this.aim = inp.is("aim") && this.ground && this.heal < 0 && !!d;
    const wantRun = (inp.is("sprint") || (inp.touch && mag > 0.98 && inp.my > 0.82)) && inp.my > 0.35 && !this.aim && this.since > 0.35 && this.heal < 0;
    if (this.stamina < 1) this.tired = true;
    if (this.stamina > 25) this.tired = false;
    this.sprint = wantRun && !this.tired && this.ground && mag > 0.4;
    if (this.sprint) {
      this.crouch = false;
      if (this.reload >= 0 && d && !d.shells) this.reload = this.stage >= 2 ? this.reload : -1;
    }
    this.stamina = clamp(this.stamina + dt * (this.sprint ? -11 : this.since > 1 ? 15 : 9), 0, 100);

    // الحركة نسبة إلى الكاميرا
    let sp = this.sprint ? SPRINT : this.crouch ? CROUCH : inp.is("walk") ? WALK : mag < 0.55 ? WALK * (mag / 0.55) : RUN;
    if (this.aim && d) sp = Math.min(sp, 2.35) * d.move;
    else if (d) sp *= 0.55 + 0.45 * d.move;
    if (this.kind === "water") sp *= 0.72;
    if (this.heal >= 0) sp *= 0.6;
    const n = mag > 0.05 ? 1 / Math.max(mag, 0.001) : 0;
    const ix = inp.mx * n;
    const iy = inp.my * n;
    const sn = Math.sin(this.yaw);
    const cs = Math.cos(this.yaw);
    const wx = (sn * iy - cs * ix) * sp * (mag > 0.05 ? 1 : 0);
    const wz = (cs * iy + sn * ix) * sp * (mag > 0.05 ? 1 : 0);
    const k = this.ground ? 11 : 2.2;
    this.vx = damp(this.vx, wx, k, dt);
    this.vz = damp(this.vz, wz, k, dt);

    this.coyote = this.ground ? 0.12 : this.coyote - dt;
    if (inp.hit("jump") && this.coyote > 0) {
      if (this.crouch) {
        if (a.world.col.ceiling(this.x, this.z, this.y + 0.9, 0.2) > this.y + 1.8) this.crouch = false;
      } else if (this.stamina > 6) {
        this.vy = 5.85;
        this.ground = false;
        this.coyote = 0;
        this.stamina -= 7;
        a.audio.play("cloth", { gain: 0.35 });
      }
    }
    this.h = this.crouch ? 1.2 : 1.74;
    a.world.col.move(this, dt);
    if (this.land > 2.5) {
      this.body.landed(this.land);
      a.audio.step(this.kind, null, clamp(this.land * 0.09, 0.2, 0.9));
      a.world.fx.puff(this.x, this.y, this.z, this.kind, 1.6);
      if (this.land > 10.4) a.playerHurt((this.land - 10.4) * 9, this.x - this.vx, this.z - this.vz);
      else if (this.land > 7) a.shake(0.25);
    }

    // السلاح
    if (inp.hit("reload")) this.startReload();
    if (inp.hit("next") && this.slots.length > 1) this.swap((this.cur + 1) % this.slots.length);
    for (const i of [0, 1, 2]) if (inp.hit(`slot${i + 1}` as "slot1")) this.swap(i);
    this.trigger(dt, inp, autoFire);
    if (this.reload >= 0) this.tickReload(dt);
    else if (this.slot && this.slot.mag === 0 && this.slot.reserve > 0 && this.since > 0.45 && this.cool <= 0) this.startReload();
    if (this.bolt >= 0) {
      this.bolt += dt / 0.75;
      if (this.bolt >= 1) this.bolt = -1;
    }
    this.bloom = damp(this.bloom, 0, 5.5, dt);

    // العلاج
    if (inp.hit("heal")) {
      if (this.bandages > 0 && this.hp < 96 && this.heal < 0) {
        this.heal = 0;
        this.reload = -1;
        a.audio.play("cloth", { gain: 0.5 });
      } else if (this.bandages <= 0) a.toast("لا توجد ضمادات", "warn");
    }
    if (this.heal >= 0) {
      this.heal += dt / HEAL_TIME;
      if (this.heal >= 1) {
        this.heal = -1;
        this.bandages--;
        this.hp = Math.min(100, this.hp + 45);
        a.audio.jingle("pick");
      }
    } else if (this.hurtT > 6 && this.hp < 50) this.hp = Math.min(50, this.hp + dt * 5);

    // اتجاه الجسم: يواجه الكاميرا في القتال، واتجاه السير في غيره
    const fight = this.aim || this.since < 1.6 || autoFire;
    const v2 = this.speed;
    if (fight) this.bodyYaw = dampAngle(this.bodyYaw, this.yaw, 18, dt);
    else if (v2 > 0.5) this.bodyYaw = dampAngle(this.bodyYaw, Math.atan2(this.vx, this.vz), 10, dt);
    this.bodyYaw = wrapAngle(this.bodyYaw);

    const g = this.drive;
    const bs = Math.sin(this.bodyYaw);
    const bc = Math.cos(this.bodyYaw);
    g.vx = this.vx * bc - this.vz * bs;
    g.vz = this.vx * bs + this.vz * bc;
    g.ground = this.ground;
    g.crouch = this.crouch;
    g.aim = this.aim || (this.since < 1.1 && !this.sprint);
    const off = wrapAngle(this.yaw - this.bodyYaw);
    g.yaw = fight ? clamp(off, -1, 1) : Math.abs(off) < 1.9 ? clamp(off, -0.75, 0.75) * 0.6 : 0;
    g.pitch = fight ? this.pitch : clamp(this.pitch, -0.5, 0.5) * 0.4;
    g.sprint = this.sprint;
    g.reload = this.reload;
    g.bolt = this.bolt;
    this.body.update(dt, g);
    if (this.body.step) {
      const loud = this.crouch ? 0.13 : this.sprint ? 0.55 : v2 > 2.4 ? 0.36 : 0.18;
      a.audio.step(this.kind, null, loud);
      a.world.fx.puff(this.x, this.y, this.z, this.kind, this.sprint ? 1.2 : 0.7);
      a.noise(this.x, this.y, this.z, this.crouch ? 1.6 : this.sprint ? 12 : v2 > 2.4 ? 6.5 : 3);
    }
    this.sync();
  }

  /** وقفة ثابتة في القائمة وشاشات النهاية. */
  input0(dt: number) {
    const g = this.drive;
    g.vx = g.vz = 0;
    g.aim = g.crouch = g.sprint = false;
    g.pitch = 0;
    g.yaw = 0.12;
    g.reload = g.bolt = -1;
    g.ground = true;
    this.body.update(dt, g);
    this.sync();
  }

  private sync() {
    this.body.root.position.set(this.x, this.y, this.z);
    this.body.root.rotation.y = this.bodyYaw;
  }

  muzzle(): THREE.Vector3 {
    return this.body.muzzle(v);
  }
}
