import * as THREE from "three";
import { buildGun } from "../combat/guns";
import { TAU } from "../core/math";
import { WEAPONS, type WeaponId } from "../data/weapons";
import { FACE, Geo } from "../render/geo";
import type { Materials } from "../render/materials";
import { crate } from "../world/furniture";
import type { World } from "../world/world";

export type LootKind = "weapon" | "ammo" | "med" | "agate" | "scroll";

export interface Loot {
  id: string;
  kind: LootKind;
  x: number;
  y: number;
  z: number;
  w?: WeaponId;
  mag: number;
  reserve: number;
  obj: THREE.Object3D;
  t: number;
  dropped: boolean;
}

const GLOW: Record<LootKind, readonly [number, number, number]> = {
  weapon: [1.6, 1.1, 0.4],
  ammo: [1.5, 0.9, 0.3],
  med: [0.4, 1.4, 0.8],
  agate: [2, 0.4, 0.25],
  scroll: [1.6, 1.3, 0.8],
};

const models = new Map<string, THREE.Object3D>();

/** نموذج واحد لكل نوع، ونسخ خفيفة تشترك في المجسم. */
function model(kind: Exclude<LootKind, "weapon">, mats: Materials): THREE.Object3D {
  let m = models.get(kind);
  if (!m) models.set(kind, (m = makeModel(kind, mats)));
  const c = m.clone();
  mats.reassign(c);
  return c;
}

function makeModel(kind: Exclude<LootKind, "weapon">, mats: Materials): THREE.Object3D {
  const g = new Geo();
  if (kind === "ammo") {
    g.paint(0x5f6b3f, 1.3);
    g.box("paint", -0.19, 0, -0.12, 0.19, 0.2, 0.12, { a0: 0.7, a1: 1 });
    g.paint(0x3a4228);
    g.box("paint", -0.2, 0.15, -0.13, 0.2, 0.18, 0.13);
    g.paint(0xc9a14a);
    for (let i = 0; i < 6; i++) g.tube("metal", [[-0.14 + i * 0.056, 0.2, 0], [-0.14 + i * 0.056, 0.27, 0]], [0.016, 0.009], 6);
  } else if (kind === "med") {
    g.paint(0xeee7d6);
    g.lathe("cloth", 0, 0, 0, [[0.02, 0], [0.15, 0.01], [0.17, 0.09], [0.13, 0.18], [0.02, 0.2]], 12);
    g.paint(0x2f8f62);
    g.lathe("cloth", 0, 0.07, 0, [[0.172, 0], [0.176, 0.02], [0.168, 0.045]], 12);
  } else if (kind === "agate") {
    const o = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({ color: 0xa81e14, roughness: 0.12, metalness: 0.1, emissive: 0x7a0f08, emissiveIntensity: 1.1, flatShading: true }),
    );
    o.scale.set(1, 1.25, 1);
    const s = new THREE.Group();
    o.position.y = 0.42;
    s.add(o);
    return s;
  } else {
    g.paint(0xe2d2a6);
    g.tube("paint", [[-0.19, 0.07, 0], [0.19, 0.07, 0]], [0.052], 12);
    g.paint(0x6b1f1c);
    g.tube("cloth", [[-0.05, 0.07, 0], [0.05, 0.07, 0]], [0.06], 12);
    g.paint(0xc9a14a);
    for (const s of [-1, 1]) g.tube("paint", [[s * 0.19, 0.07, 0], [s * 0.23, 0.07, 0]], [0.028, 0.02], 8);
  }
  return g.meshes(mats);
}

/** الغنائم على الأرض: أسلحة وذخيرة وضمادات وأهداف قابلة للالتقاط. */
export class LootField {
  items: Loot[] = [];
  private n = 0;
  private t = 0;

  constructor(
    private world: World,
    private mats: Materials,
  ) {}

  add(kind: LootKind, x: number, y: number, z: number, o: { id?: string; w?: WeaponId; mag?: number; reserve?: number; dropped?: boolean } = {}): Loot {
    let obj: THREE.Object3D;
    if (kind === "weapon" && o.w) {
      const gun = buildGun(o.w, this.mats);
      obj = new THREE.Group();
      gun.root.rotation.set(0, this.n * 1.7, Math.PI / 2 - 0.12);
      gun.root.position.y = 0.045;
      obj.add(gun.root);
    } else obj = model(kind as "ammo", this.mats);
    obj.position.set(x, y, z);
    obj.updateMatrix();
    this.world.scene.add(obj);
    const d = o.w ? WEAPONS[o.w] : null;
    const it: Loot = { id: o.id ?? `d${this.n++}`, kind, x, y, z, w: o.w, mag: o.mag ?? d?.mag ?? 0, reserve: o.reserve ?? (d ? d.mag * 2 : 0), obj, t: 0, dropped: !!o.dropped };
    this.items.push(it);
    return it;
  }

  remove(it: Loot) {
    it.obj.removeFromParent();
    this.items = this.items.filter((q) => q !== it);
  }

  clear() {
    for (const it of this.items) it.obj.removeFromParent();
    this.items = [];
  }

  update(dt: number, px: number, pz: number) {
    this.t += dt;
    const spark = this.t > 0.7;
    if (spark) this.t = 0;
    for (const it of [...this.items]) {
      it.t += dt;
      const d = Math.hypot(it.x - px, it.z - pz);
      it.obj.visible = d < 60;
      if (it.kind === "agate") {
        it.obj.rotation.y += dt * 1.4;
        it.obj.updateMatrix();
      }
      if (spark && d < 32)
        this.world.fx.emit({ x: it.x + Math.cos(it.t * 9) * 0.16, y: it.y + 0.12, z: it.z + Math.sin(it.t * 9) * 0.16, vy: 0.55, life: 1.1, s0: 0.09, s1: 0.02, col: GLOW[it.kind], a: 0.9, cell: 1, add: 1 });
      if (it.dropped && it.t > 90) this.remove(it);
    }
  }
}

/** أهداف المهمات القابلة للاستخدام: صناديق ذخيرة وقناديل. */
export class UseSpot {
  readonly root = new THREE.Group();
  done = false;
  private lit: THREE.Object3D | null = null;

  constructor(
    readonly look: "cache" | "lantern",
    readonly x: number,
    readonly y: number,
    readonly z: number,
    private world: World,
    private mats: Materials,
  ) {
    const g = new Geo();
    if (look === "cache") {
      crate(g, null, -0.32, 0, 0, 0.6, 0x8c8a55, 0.8);
      crate(g, null, 0.34, 0, 0.06, 0.6, 0x8c8a55, 0.8);
      crate(g, null, 0.02, 0.6, 0.02, 0.56, 0x8c8a55, 0.9);
      g.paint(0xb5522b);
      g.box("paint", -0.27, 0.78, 0.305, 0.3, 0.94, 0.312, { faces: FACE.pz });
    } else {
      g.paint(0x4a3626);
      g.tube("bark", [[0, 0, 0], [0, 0.95, 0]], [0.05, 0.035], 6);
      g.lathe("paint", 0, 0, 0, [[0.24, 0], [0.22, 0.05], [0.05, 0.09]], 10);
      g.paint(0xb98a3c);
      g.lathe("paint", 0, 0.95, 0, [[0.03, 0], [0.14, 0.03], [0.15, 0.07], [0.11, 0.1]], 10);
      g.lathe("paint", 0, 1.32, 0, [[0.15, 0], [0.17, 0.03], [0.05, 0.16], [0.02, 0.2]], 10);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        g.tube("paint", [[Math.cos(a) * 0.12, 1.02, Math.sin(a) * 0.12], [Math.cos(a) * 0.13, 1.34, Math.sin(a) * 0.13]], [0.01], 4);
      }
      const f = new Geo();
      f.tint(1, 0.7, 0.32);
      f.lathe("lamp", 0, 1.06, 0, [[0.05, 0], [0.1, 0.08], [0.09, 0.2], [0.02, 0.25]], 9);
      this.lit = f.meshes(mats);
      this.lit.visible = false;
      this.root.add(this.lit);
    }
    this.root.add(g.meshes(mats));
    this.root.position.set(x, y, z);
    world.scene.add(this.root);
  }

  finish(silent = false) {
    this.done = true;
    if (this.look === "lantern") {
      if (this.lit) this.lit.visible = true;
      this.world.lamps.push({ x: this.x, y: this.y + 1.3, z: this.z, inner: true, power: 1.9 });
      return;
    }
    this.root.clear();
    const g = new Geo();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.3;
      const d = 0.15 + (i % 4) * 0.16;
      g.at(Math.cos(a) * d, 0.02 + (i % 3) * 0.06, Math.sin(a) * d, a);
      g.paint(i % 2 ? 0x8c8a55 : 0xa8905c, 1.6);
      g.box("wood", -0.3, 0, -0.05, 0.3, 0.035, 0.06, { s: 1 });
    }
    this.root.add(g.meshes(this.mats));
    if (!silent)
      for (let i = 0; i < 9; i++)
        this.world.fx.emit({ x: this.x, y: this.y + 0.5, z: this.z, vx: Math.cos(i) * 1.6, vy: 1.4, vz: Math.sin(i) * 1.6, life: 1.1, s0: 0.3, s1: 1.3, col: [0.42, 0.32, 0.22], a: 0.5, cell: 0, drag: 2.4, spin: 1 });
  }

  dispose() {
    this.root.removeFromParent();
    if (this.look === "lantern") {
      const i = this.world.lamps.findIndex((l) => l.x === this.x && l.z === this.z && l.power === 1.9);
      if (i >= 0) this.world.lamps.splice(i, 1);
    }
  }
}

/** حلقة أرضية تحدد منطقة الهدف وتتبع التضاريس. */
export function zoneRing(world: World, x: number, z: number, r: number, y?: number): THREE.Mesh {
  const N = 72;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU;
    for (const [k, rr] of [
      [0, r - 0.16],
      [1, r + 0.16],
    ]) {
      const px = x + Math.cos(a) * rr;
      const pz = z + Math.sin(a) * rr;
      pos.push(px, (y ?? world.terrain.height(px, pz)) + 0.09, pz);
      uv.push(i / N, k);
    }
    if (i) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(1, 0.66, 0.2) } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
      // خط متعرج مثل زخارف الجص
      fragmentShader: `varying vec2 vUv; uniform float uT; uniform vec3 uC;
        void main() {
          float z = abs( fract( vUv.x * 60.0 + uT * 0.4 ) - 0.5 ) * 2.0;
          float l = smoothstep( 0.3, 0.1, abs( vUv.y - z * 0.7 - 0.15 ) );
          gl_FragColor = vec4( uC, 0.25 + l * 0.75 );
        }`,
    }),
  );
  m.renderOrder = 8;
  return m;
}
