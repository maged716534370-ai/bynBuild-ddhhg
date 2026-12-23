import * as THREE from "three";
import { buildGun } from "../combat/guns";
import { clamp, damp, dampAngle, lerp, sat, wrapAngle } from "../core/math";
import { FOES, type FoeDef, type FoeType } from "../data/missions";
import { WEAPONS } from "../data/weapons";
import type { Arena } from "../systems/arena";
import { SOFT, type Mover, type Surface } from "../world/collision";
import { Body, type Drive } from "./body";

export type AiState = "patrol" | "suspect" | "chase" | "attack" | "cover" | "search" | "dead";

const from = new THREE.Vector3();
const dir = new THREE.Vector3();
const eye = new THREE.Vector3();

/**
 * خصم بآلة حالات صريحة:
 * دورية ← اشتباه ← اشتباك ← (ساتر/مطاردة) ← بحث ← عودة للدورية.
 * الرؤية بمخروط وشعاع فعلي، والسمع بنصف قطر، والطلقات تصطدم بالجدران.
 */
export class Enemy implements Mover {
  x: number;
  y: number;
  z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  r = 0.3;
  h = 1.72;
  ground = true;
  kind: Surface = "soil";
  land = 0;

  yaw: number;
  pitch = 0;
  private look = 0;
  state: AiState = "patrol";
  t = 0;
  hp: number;
  readonly max: number;
  readonly def: FoeDef;
  readonly body: Body;
  sees = false;
  sus = 0;
  lastX = 0;
  lastY = 0;
  lastZ = 0;
  lastT = 99;
  crouch = false;
  private mag: number;
  private cool = 0;
  private burst = 0;
  private pause = 0.4;
  private react = 0;
  private aimT = 0;
  private reload = -1;
  private bolt = -1;
  private path: Float32Array | null = null;
  private pi = 0;
  private want = 0;
  private repath = 0;
  private stuckT = 0;
  private sx = 0;
  private sz = 0;
  private stuck = 0;
  private senseT: number;
  private wait = 0;
  private ri = 0;
  private moveT = 0;
  private strafe = 0;
  private advance = 0;
  private spots = 0;
  private firing = false;
  private called = 0;
  private doorT = 0;
  private wx = 0;
  private wz = 0;
  /** يعرف وجهته منذ البداية (موجات وتعزيزات) */
  hunt = false;
  gone = false;
  private drive: Drive = { vx: 0, vz: 0, ground: true, crouch: false, aim: false, pitch: 0, yaw: 0, sprint: false, reload: -1, bolt: -1 };

  constructor(
    readonly k: number,
    readonly type: FoeType,
    a: Arena,
    pos: { x: number; y: number; z: number },
    private route: readonly (readonly [number, number])[] | null,
    readonly stay: boolean,
  ) {
    this.def = FOES[type];
    this.x = pos.x;
    this.y = pos.y;
    this.z = pos.z;
    this.max = this.hp = this.def.hp * a.scale.hp;
    this.mag = WEAPONS[this.def.weapon].mag;
    this.yaw = a.rng.range(-3, 3);
    this.senseT = a.rng.range(0, 0.2);
    this.body = new Body(this.def.outfit, a.mats, this.def.scale);
    this.body.hold(buildGun(this.def.weapon, a.mats));
    this.body.equip = 1;
    this.home.x = pos.x;
    this.home.y = pos.y;
    this.home.z = pos.z;
    a.world.scene.add(this.body.root);
    this.sync();
  }
  private home = { x: 0, y: 0, z: 0 };

  get alive(): boolean {
    return this.state !== "dead";
  }
  get combat(): boolean {
    return this.state === "attack" || this.state === "chase" || this.state === "cover";
  }
  eyeY(): number {
    return this.y + (this.crouch ? 1.12 : 1.58) * this.def.scale;
  }

  private sync() {
    this.body.root.position.set(this.x, this.y, this.z);
    this.body.root.rotation.y = this.yaw;
  }

  enter(s: AiState) {
    if (this.state === "dead") return;
    this.state = s;
    this.t = 0;
    this.path = null;
    this.repath = 0;
    this.spots = 0;
    this.crouch = false;
    if (s === "attack") this.moveT = 0;
    if (s !== "attack") this.stopFire(null);
  }

  private stopFire(a: Arena | null) {
    if (!this.firing) return;
    this.firing = false;
    this.burst = 0;
    if (a) a.shooters = Math.max(0, a.shooters - 1);
    else this.release = true;
  }
  private release = false;

  /** يُستدعى عند سماع صوت أو نداء. */
  hear(x: number, y: number, z: number, strength: number) {
    if (!this.alive || this.combat) return;
    this.sus = Math.max(this.sus, strength);
    this.lastX = x;
    this.lastY = y;
    this.lastZ = z;
    this.lastT = 1.5;
  }

  /** يبدأ ملاحقة اللاعب مباشرة. */
  charge(p: { x: number; y: number; z: number }) {
    this.hunt = true;
    this.lastX = p.x;
    this.lastY = p.y;
    this.lastZ = p.z;
    this.lastT = 2;
    this.sus = 1;
    this.enter("chase");
  }

  hurt(dmg: number, head: boolean, dx: number, dz: number, a: Arena) {
    if (!this.alive) return;
    this.hp -= dmg;
    const lx = dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw);
    const lz = dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw);
    this.body.hit(lx, lz, clamp(dmg / 40, 0.35, 1.3));
    this.lastX = a.player.x;
    this.lastY = a.player.y;
    this.lastZ = a.player.z;
    this.lastT = 0;
    if (this.hp <= 0) {
      this.stopFire(a);
      this.state = "dead";
      this.t = 0;
      this.body.hold(null);
      this.body.die(lx, lz);
      a.audio.play("foedie", { at: this, gain: 0.75, ref: 5, rate: this.type === "chief" ? 0.82 : 1 });
      a.foeDown(this, head);
      return;
    }
    a.audio.play("foehurt", { at: this, gain: 0.5, ref: 4 });
    // الزعيم يستدعي حرسه عند ثلثي صحته ثم ثلثها
    if (!this.combat) this.alert(a, 0.35);
    else if (this.state === "attack" && !this.stay && this.hp < this.max * 0.55 && a.rng.chance(this.def.cover * 0.5)) this.seekCover(a);
  }

  private alert(a: Arena, quick = 1) {
    this.sus = 1;
    this.enter("attack");
    this.react = this.def.react * a.scale.react * a.rng.range(0.8, 1.25) * quick;
    this.aimT = 0;
    if (a.world.sky.time - this.called > 0.02 || this.called === 0) {
      this.called = a.world.sky.time;
      a.audio.play(a.rng.chance(0.5) ? "whistle" : "shout", { at: this, gain: 0.7, ref: 9, verb: 0.3 });
    }
    for (const f of a.foes) {
      if (f === this || !f.alive || f.combat) continue;
      const d = Math.hypot(f.x - this.x, f.z - this.z);
      if (d < 26 && Math.abs(f.y - this.y) < 7) f.hear(this.lastX, this.lastY, this.lastZ, f.stay ? 0.6 : 0.85);
    }
  }

  private sense(dt: number, a: Arena) {
    const p = a.player;
    let vis = false;
    if (!p.dead) {
      const ey = this.eyeY();
      const dx = p.x - this.x;
      const dz = p.z - this.z;
      const dy = p.y + p.eye() - ey;
      const d = Math.hypot(dx, dy, dz);
      const range = this.def.sight * a.visibility * (p.crouch ? 0.7 : 1) * (this.combat ? 1.35 : 1);
      if (d < range) {
        const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw - this.look));
        const cone = this.combat ? 2.5 : d < 2.6 ? 2.2 : 1.08;
        if (ang < cone) {
          const c = a.world.col;
          vis = c.clear(this.x, ey, this.z, p.x, p.y + p.eye(), p.z, SOFT) || c.clear(this.x, ey, this.z, p.x, p.y + 0.8, p.z, SOFT);
        }
        if (vis) {
          const near = lerp(5.5, 0.7, sat(d / range));
          this.sus = Math.min(1.2, this.sus + dt * near * (p.crouch ? 0.65 : 1) * (p.speed < 0.6 ? 0.8 : 1));
        }
      }
    }
    this.sees = vis;
    if (vis) {
      this.lastX = p.x;
      this.lastY = p.y;
      this.lastZ = p.z;
      this.lastT = 0;
    } else if (this.state === "patrol" || this.state === "suspect") this.sus = Math.max(0, this.sus - dt * 0.12);
  }

  // ------------------------------------------------------------------ الحركة

  private goTo(a: Arena, x: number, y: number, z: number): boolean {
    const p = a.path(this.x, this.y, this.z, x, y, z);
    if (p === undefined) {
      this.repath = 0.12;
      return false;
    }
    this.path = p;
    this.pi = 1;
    this.stuckT = 1;
    this.sx = this.x;
    this.sz = this.z;
    this.repath = a.rng.range(0.9, 1.4);
    return !!p;
  }

  /** يتبع المسار؛ يعيد true عند الوصول أو عند انقطاع المسار. */
  private follow(dt: number, speed: number, a: Arena): boolean {
    const p = this.path;
    if (!p || this.pi * 3 >= p.length) {
      this.path = null;
      return true;
    }
    const tx = p[this.pi * 3];
    const ty = p[this.pi * 3 + 1];
    const tz = p[this.pi * 3 + 2];
    const dx = tx - this.x;
    const dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.34 && Math.abs(ty - this.y) < 1.2) {
      this.pi++;
      if (this.pi * 3 >= p.length) {
        this.path = null;
        return true;
      }
    }
    this.wx = (dx / (d || 1)) * speed;
    this.wz = (dz / (d || 1)) * speed;
    this.stuckT -= dt;
    if (this.stuckT < 0) {
      this.stuckT = 0.9;
      if (Math.hypot(this.x - this.sx, this.z - this.sz) < 0.22) {
        this.stuck++;
        if (this.stuck > 1) {
          this.stuck = 0;
          this.path = null;
          return true;
        }
        if (this.ground) this.vy = 3.6;
      } else this.stuck = 0;
      this.sx = this.x;
      this.sz = this.z;
    }
    this.doorT -= dt;
    if (this.doorT < 0) {
      this.doorT = 0.16;
      for (const q of a.world.doors) {
        if (q.target > 0.5 || Math.abs(q.y - this.y) > 1) continue;
        const ex = q.cx - this.x;
        const ez = q.cz - this.z;
        if (ex * ex + ez * ez < 1.9 && ex * this.wx + ez * this.wz > 0) a.world.toggleDoor(q, true);
      }
    }
    return false;
  }

  private seekCover(a: Arena) {
    if (this.stay) return;
    const p = a.player;
    const { nav, col } = a.world;
    let best = -1;
    let bs = 1e9;
    for (let i = 0; i < 18; i++) {
      const n = nav.random(this.x, this.y, this.z, 2, 11, a.rng, 1.2);
      if (n < 0) continue;
      const x = nav.nx(n);
      const y = nav.ny(n);
      const z = nav.nz(n);
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 4.5) continue;
      if (col.clear(x, y + 0.8, z, p.x, p.y + 1.45, p.z, SOFT)) continue;
      const peek = col.clear(x, y + 1.55, z, p.x, p.y + 1.3, p.z, SOFT);
      const s = Math.hypot(x - this.x, z - this.z) + (peek ? 0 : 3.5) + Math.abs(d - (this.def.pref[0] + this.def.pref[1]) / 2) * 0.15;
      if (s < bs) {
        bs = s;
        best = n;
      }
    }
    if (best < 0) return;
    this.enter("cover");
    if (!this.goTo(a, nav.nx(best), nav.ny(best), nav.nz(best))) this.enter("attack");
    this.wait = a.rng.range(1.1, 2.4);
  }

  // ------------------------------------------------------------------ الحالات

  private think(dt: number, a: Arena) {
    const p = a.player;
    const D = this.def;
    const dist = Math.hypot(p.x - this.x, p.z - this.z);
    this.wx = this.wz = 0;
    this.want = 0;
    let face: number | null = null;
    const toLast = Math.atan2(this.lastX - this.x, this.lastZ - this.z);
    this.look = damp(this.look, 0, 5, dt);
    this.repath -= dt;
    this.lastT += dt;

    switch (this.state) {
      case "patrol": {
        if (this.sus >= 1) {
          this.alert(a);
          break;
        }
        if (this.sus > 0.36) {
          this.enter("suspect");
          break;
        }
        if (this.stay || this.wait > 0) {
          this.wait -= dt;
          this.look = Math.sin(this.t * 0.75) * 0.85;
          if (this.stay && this.wait < -5) {
            this.wait = 0;
            this.yaw += a.rng.range(-0.9, 0.9);
          }
        } else if (!this.path) {
          if (this.repath <= 0) {
            if (this.route) {
              const [x, z] = this.route[this.ri % this.route.length];
              this.ri++;
              this.goTo(a, x, a.world.terrain.height(x, z), z);
            } else {
              const n = a.world.nav.random(this.home.x, this.home.y, this.home.z, 0.8, 7, a.rng, 0.6);
              if (n >= 0) this.goTo(a, a.world.nav.nx(n), a.world.nav.ny(n), a.world.nav.nz(n));
              else this.repath = 1;
            }
          }
        } else if (this.follow(dt, D.walk, a)) this.wait = a.rng.range(1.4, 4);
        break;
      }
      case "suspect": {
        face = toLast;
        if (this.sus >= 1) {
          this.alert(a);
          break;
        }
        if (this.stay) {
          if (this.sus < 0.15 && this.t > 4) this.enter("patrol");
          break;
        }
        if (this.t > 1.1 && !this.path && this.spots === 0 && this.repath <= 0 && this.goTo(a, this.lastX, this.lastY, this.lastZ)) this.spots = 1;
        if (this.path) {
          face = null;
          if (this.follow(dt, D.walk * 1.35, a)) this.wait = 2.6;
        } else if (this.spots === 1) {
          this.wait -= dt;
          this.look = Math.sin(this.wait * 2.4) * 1.1;
          face = null;
          if (this.wait < 0) {
            this.sus = 0;
            this.enter("patrol");
          }
        }
        if (this.t > 16) this.enter("patrol");
        break;
      }
      case "chase": {
        if (this.stay) {
          face = toLast;
          if (this.sees) this.enter("attack");
          else if (this.lastT > 9) {
            this.sus = 0.2;
            this.enter("patrol");
          }
          break;
        }
        // يتوقع حركة اللاعب للحظة بعد اختفائه
        if (this.lastT < 1.6 || (this.hunt && this.t > 7)) {
          this.lastX = p.x;
          this.lastY = p.y;
          this.lastZ = p.z;
          if (this.hunt) this.t = 0;
        }
        if (this.sees && dist < D.pref[1] * 1.15) {
          this.enter("attack");
          if (this.react <= 0) this.react = 0.28;
          break;
        }
        if (this.repath <= 0) this.goTo(a, this.lastX, this.lastY, this.lastZ);
        if (this.path) this.follow(dt, dist > D.pref[1] ? D.run : D.run * 0.82, a);
        else if (Math.hypot(this.lastX - this.x, this.lastZ - this.z) < 2.4 || this.t > 12) this.enter("search");
        break;
      }
      case "attack": {
        face = Math.atan2(p.x - this.x, p.z - this.z);
        if (!this.sees) face = toLast;
        if (!this.sees && this.lastT > 1.3) {
          this.enter("chase");
          break;
        }
        if (this.mag <= 0 && this.reload < 0) {
          this.reload = 0;
          a.audio.play("magout", { at: this, gain: 0.5, ref: 3 });
          if (a.rng.chance(D.cover)) {
            this.seekCover(a);
            break;
          }
        }
        this.moveT -= dt;
        if (this.moveT < 0 && !this.stay) {
          this.moveT = a.rng.range(0.7, 1.7);
          this.crouch = false;
          this.advance = dist > D.pref[1] ? 1 : dist < D.pref[0] ? -0.8 : 0;
          const roll = a.rng.next();
          this.strafe = roll < 0.36 ? -1 : roll < 0.72 ? 1 : 0;
          if (!this.strafe && !this.advance && dist > 9 && a.rng.chance(0.55)) this.crouch = true;
        }
        if (!this.stay) {
          const f = face;
          const sp = this.advance > 0 ? D.run * 0.75 : 1.7;
          if (this.advance > 0) {
            if (!this.path && this.repath <= 0) this.goTo(a, this.lastX, this.lastY, this.lastZ);
            if (this.path) this.follow(dt, sp, a);
          } else {
            this.path = null;
            this.wx = Math.sin(f) * this.advance * sp + Math.cos(f) * this.strafe * 1.5;
            this.wz = Math.cos(f) * this.advance * sp - Math.sin(f) * this.strafe * 1.5;
            // لا يتراجع أو ينزلق إلى حافة
            const ny = a.world.col.support(this.x + this.wx * 0.4, this.z + this.wz * 0.4, this.y + 0.6, 0.1).y;
            if (this.y - ny > 0.9) this.wx = this.wz = 0;
          }
        }
        this.fire(dt, a, dist);
        break;
      }
      case "cover": {
        if (this.path) {
          this.follow(dt, D.run, a);
        } else {
          this.crouch = true;
          face = toLast;
          if (this.mag < WEAPONS[D.weapon].mag * 0.5 && this.reload < 0) this.reload = 0;
          this.wait -= dt;
          if (this.wait < 0 && this.reload < 0) {
            this.enter(this.sees ? "attack" : "chase");
            this.react = 0.22;
          }
        }
        if (dist < 4 && this.sees) this.enter("attack");
        break;
      }
      case "search": {
        if (this.sus >= 1 && this.sees) {
          this.alert(a, 0.5);
          break;
        }
        if (this.path) {
          if (this.follow(dt, D.walk * 1.7, a)) this.wait = 1.4;
        } else if (this.wait > 0) {
          this.wait -= dt;
          this.look = Math.sin(this.wait * 4) * 1.2;
        } else if (this.repath <= 0) {
          if (this.spots++ >= 4) {
            this.sus = 0.15;
            this.enter("patrol");
            break;
          }
          const n = a.world.nav.random(this.lastX, this.lastY, this.lastZ, 3, 13, a.rng, 3.5);
          if (n >= 0) this.goTo(a, a.world.nav.nx(n), a.world.nav.ny(n), a.world.nav.nz(n));
        }
        if (this.hunt && this.t > 5) this.charge(p);
        break;
      }
    }

    // تباعد بين الحلفاء
    for (const f of a.foes) {
      if (f === this || !f.alive || Math.abs(f.y - this.y) > 1.5) continue;
      const dx = this.x - f.x;
      const dz = this.z - f.z;
      const d = dx * dx + dz * dz;
      if (d < 1.1 && d > 1e-4) {
        const k = (1.1 - d) * 1.4;
        this.wx += (dx / Math.sqrt(d)) * k;
        this.wz += (dz / Math.sqrt(d)) * k;
      }
    }
    const sp = Math.hypot(this.wx, this.wz);
    this.want = sp;
    if (face === null && sp > 0.25) face = Math.atan2(this.wx, this.wz);
    if (face !== null) this.yaw = dampAngle(this.yaw, face, this.combat ? 9 : 5.5, dt);
    this.yaw = wrapAngle(this.yaw);
  }

  private fire(dt: number, a: Arena, dist: number) {
    const w = WEAPONS[this.def.weapon];
    const p = a.player;
    if (this.sees) this.aimT += dt;
    else this.aimT = Math.max(0, this.aimT - dt * 2);
    const ty = p.y + (p.crouch ? 0.75 : 1.12);
    this.pitch = damp(this.pitch, Math.atan2(ty - (this.y + 1.42), dist), 12, dt);
    if (this.react > 0) {
      this.react -= dt;
      return;
    }
    if (this.reload >= 0 || p.dead) return;
    if (this.burst > 0) {
      if (this.cool <= 0) this.shoot(a, dist);
      return;
    }
    this.pause -= dt;
    // القناص يكشف نفسه بخيط ضوئي قبل الطلقة
    if (this.type === "sniper" && this.sees && this.pause < 1.15) {
      this.body.muzzle(from);
      dir.set(p.x - from.x, ty - from.y, p.z - from.z).normalize();
      a.world.col.ray(from.x, from.y, from.z, dir.x, dir.y, dir.z, dist + 1, SOFT);
      const l = Math.min(a.world.col.hit.t, dist);
      a.world.fx.beam(from.x, from.y, from.z, from.x + dir.x * l, from.y + dir.y * l, from.z + dir.z * l, 0.012, 0.75 * sat(1.3 - this.pause), 0.03, 1, 0.22, 0.12);
    }
    if (this.pause <= 0 && this.sees && !this.firing && a.shooters < a.scale.shooters) {
      this.firing = true;
      a.shooters++;
      this.burst = Math.min(this.mag, Math.round(a.rng.range(this.def.burst[0], this.def.burst[1])));
    }
    void w;
  }

  private shoot(a: Arena, dist: number) {
    const w = WEAPONS[this.def.weapon];
    const p = a.player;
    this.cool = (60 / w.rpm) * (this.type === "scout" ? 1.7 : 1.12);
    this.mag--;
    this.burst--;
    this.body.kick = 1;
    if (w.bolt) this.bolt = 0;
    this.body.muzzle(from);
    const ty = p.y + (p.crouch ? 0.72 : a.rng.chance(0.12) ? 1.5 : 1.08);
    // الطلقات الأولى أقل دقة، والحركة تصعّب الإصابة
    const spread = this.def.acc * a.scale.acc * lerp(2.1, 1, sat(this.aimT / 1.6)) * (1 + p.speed * 0.085) * (1 + dist * 0.004);
    eye.set(this.x, this.y + 1.42, this.z);
    dir.set(p.x - eye.x, ty - eye.y, p.z - eye.z).normalize();
    for (let i = 0; i < w.pellets; i++) {
      const g = () => (a.rng.next() + a.rng.next() + a.rng.next() - 1.5) * 1.15 * (spread + (w.pellets > 1 ? 0.045 : 0));
      const d = new THREE.Vector3(dir.x + g(), dir.y + g() * 0.7, dir.z + g()).normalize();
      a.foeShot(this, from, d);
    }
    a.audio.shot(w.id, { x: from.x, y: from.y, z: from.z }, a.audio.indoors && !this.sees);
    a.world.fx.muzzle(from.x, from.y, from.z, dir.x, dir.y, dir.z, 0.9);
    if (this.burst <= 0) {
      this.stopFire(a);
      this.pause = a.rng.range(this.def.pause[0], this.def.pause[1]) * a.scale.react;
      if (!this.stay && a.rng.chance(this.def.cover * 0.3)) this.seekCover(a);
    }
  }

  // ------------------------------------------------------------------ إطار

  update(dt: number, a: Arena) {
    if (this.release) {
      this.release = false;
      a.shooters = Math.max(0, a.shooters - 1);
    }
    const p = a.player;
    const far = Math.hypot(p.x - this.x, p.z - this.z);
    const d = this.drive;
    if (!this.alive) {
      this.t += dt;
      if (this.t < 1.4) {
        this.vx = damp(this.vx, 0, 4, dt);
        this.vz = damp(this.vz, 0, 4, dt);
        a.world.col.move(this, dt);
      }
      if (this.t > 16) this.y -= dt * 0.25;
      if (this.t > 21) this.gone = true;
      d.vx = d.vz = 0;
      if (this.body.dead < 1) this.body.update(dt, d);
      this.sync();
      return;
    }
    this.t += dt;
    this.cool -= dt;
    this.senseT -= dt;
    if (this.senseT <= 0) {
      const s = far > 70 ? 0.3 : 0.14;
      this.senseT = s;
      this.sense(s, a);
    }
    this.think(dt, a);
    if (this.reload >= 0) {
      this.reload += dt / (WEAPONS[this.def.weapon].shells ? 2.4 : WEAPONS[this.def.weapon].reload * 1.15);
      if (this.reload >= 1) {
        this.reload = -1;
        this.mag = WEAPONS[this.def.weapon].mag;
        a.audio.play("bolt", { at: this, gain: 0.5, ref: 3 });
      }
    }
    if (this.bolt >= 0) {
      this.bolt += dt / 0.8;
      if (this.bolt >= 1) this.bolt = -1;
    }

    const k = this.ground ? 9 : 2;
    this.vx = damp(this.vx, this.wx, k, dt);
    this.vz = damp(this.vz, this.wz, k, dt);
    this.h = this.crouch ? 1.25 : 1.72;
    a.world.col.move(this, dt);
    this.y = Math.max(this.y, a.world.terrain.height(this.x, this.z) - 3);

    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    d.vx = this.vx * c - this.vz * s;
    d.vz = this.vx * s + this.vz * c;
    d.ground = this.ground;
    d.crouch = this.crouch;
    d.aim = this.combat && this.state !== "chase" && !(this.state === "cover" && this.path !== null) && this.reload < 0;
    d.pitch = d.aim ? this.pitch : 0;
    d.yaw = d.aim ? 0 : this.look;
    d.sprint = this.want > this.def.run * 0.9 && !d.aim;
    d.reload = this.reload;
    d.bolt = this.bolt;
    const near = far < 105;
    this.body.root.visible = near;
    if (near) {
      this.body.update(dt, d);
      if (this.body.step && far < 30) a.audio.step(this.kind, this, this.want > 2.5 ? 0.62 : 0.34);
    }
    this.sync();
  }

  dispose(a: Arena | null) {
    this.stopFire(a);
    this.body.dispose();
  }
}
