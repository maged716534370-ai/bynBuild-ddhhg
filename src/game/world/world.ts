import * as THREE from "three";
import { DEG, damp } from "../core/math";
import { FACE, Geo } from "../render/geo";
import { Materials, type Tier } from "../render/materials";
import { Sky, buildWater } from "./atmos";
import { Collision } from "./collision";
import { Fx } from "./fx";
import { Herd } from "./herd";
import { type Door, type House, type Lamp, type Spot, buildHouse } from "./houses";
import { HOUSES } from "./layout";
import { Nav } from "./nav";
import { type Clusters, type PropOut, buildProps } from "./props";
import { Terrain } from "./terrain";
import { Vegetation, buildRocks } from "./vegetation";

interface HouseView {
  h: House;
  detail: THREE.Group;
  inner: THREE.Group;
  i: number;
}

export type Progress = (t: number, label: string) => void | Promise<void>;

const DOOR_TINT = [0xc9a27c, 0x7fa99a, 0x86a7c2, 0xb58a66, 0x9db38a];
const LAMPS: Record<Tier, number> = { low: 2, medium: 3, high: 5 };

export class World {
  readonly terrain: Terrain;
  col!: Collision;
  nav!: Nav;
  sky!: Sky;
  fx!: Fx;
  veg!: Vegetation;
  props!: PropOut;
  herd!: Herd;
  readonly houses = new Map<string, HouseView>();
  readonly doors: Door[] = [];
  readonly lamps: Lamp[] = [];
  map!: HTMLCanvasElement;
  private doorMesh!: THREE.InstancedMesh;
  private pool: { light: THREE.PointLight; lamp: Lamp | null; k: number }[] = [];
  private lampT = 0;
  private viewT = 0;
  onDoor: (d: Door, opening: boolean) => void = () => {};

  private constructor(
    readonly scene: THREE.Scene,
    readonly mats: Materials,
  ) {
    this.terrain = new Terrain();
  }

  static async create(scene: THREE.Scene, mats: Materials, step: Progress): Promise<World> {
    await step(0.04, "نحت الجبال والوادي");
    const w = new World(scene, mats);
    for (let i = 0; i < Materials.warm.length; i++) {
      await step(0.08 + (i / Materials.warm.length) * 0.32, "خلط الآجر والطين والجص");
      mats.lab.get(Materials.warm[i]);
    }
    await step(0.42, "رصف الطرق والمدرجات");
    w.terrain.build(mats);
    scene.add(w.terrain.group, w.terrain.farMountains(mats));
    w.col = new Collision(w.terrain);

    const geos: Clusters = { town: new Geo(), shibam: new Geo(), mountain: new Geo(), farm: new Geo(), fort: new Geo(), misc: new Geo() };
    const pick = (id: string): Geo =>
      id[0] === "s" ? geos.town : id[0] === "h" ? geos.shibam : id[0] === "m" ? geos.mountain : id[0] === "r" ? geos.farm : id[0] === "f" ? geos.fort : geos.misc;
    const plugs = new Geo();
    for (let i = 0; i < HOUSES.length; i++) {
      if (i % 4 === 0) await step(0.46 + (i / HOUSES.length) * 0.22, "بناء البيوت طابقاً طابقاً");
      const spec = HOUSES[i];
      const h = buildHouse(spec, i, w.terrain.padHeight(spec), pick(spec.id), plugs, w.doors, w.lamps);
      w.col.addGroup(h.group);
      const view: HouseView = {
        h,
        detail: h.detail.meshes(mats, false),
        inner: h.inner.meshes(mats, false),
        i,
      };
      w.houses.set(spec.id, view);
      scene.add(view.detail, view.inner);
    }
    scene.add(plugs.meshes(mats, false, false));
    await step(0.7, "نصب البوابة والجسر والحصن");
    w.props = buildProps(geos, w.col, w.terrain, w.lamps);
    for (const g of Object.values(geos)) scene.add(g.meshes(mats));
    w.buildDoors();

    await step(0.76, "غرس السدر والنخيل والبن");
    scene.add(buildRocks(w.terrain, w.col, mats));
    w.veg = new Vegetation(w.terrain, w.col, mats);
    scene.add(w.veg.group, buildWater(w.terrain, mats));
    w.herd = new Herd(scene, mats, w.terrain, w.props.pens);

    await step(0.84, "رسم مسارات الحراس");
    w.nav = new Nav(w.col);

    await step(0.93, "إشعال الفوانيس");
    w.sky = new Sky(scene, mats);
    w.fx = new Fx(mats, w.col, w.topMap(), w.props.banners, w.props.smoke);
    scene.add(w.fx.group);
    w.map = w.drawMap();
    w.setTier(mats.tier);
    await step(0.97, "تجهيز المشهد");
    return w;
  }

  setTier(tier: Tier) {
    this.sky.setTier(tier);
    this.fx.tier = tier;
    const n = LAMPS[tier];
    while (this.pool.length > n) {
      const p = this.pool.pop()!;
      this.scene.remove(p.light);
      p.light.dispose();
    }
    while (this.pool.length < n) {
      const light = new THREE.PointLight(0xffa14d, 0, 11, 1.7);
      this.scene.add(light);
      this.pool.push({ light, lamp: null, k: 0 });
    }
  }

  /** يبدّل الجودة أثناء التشغيل. */
  retier(tier: Tier) {
    this.mats.setTier(tier);
    this.mats.reassign(this.scene);
    this.terrain.retier(this.mats);
    this.setTier(tier);
    this.viewT = 0;
  }

  private buildDoors() {
    const g = new Geo();
    const d = 0.032;
    for (const [z, s] of [[d, 1], [-d, -1]] as const) {
      const a = s > 0 ? 0 : 1;
      g.quad("door", [a, 0, z, a + s, 0, z, a + s, 1, z, a, 1, z], [a, 0, a + s, 0, a + s, 1, a, 1], 0.9);
    }
    g.box("door", 0, 0, -d, 1, 1, d, { faces: FACE.px | FACE.nx | FACE.py, s: 40, a0: 0.8 });
    const im = new THREE.InstancedMesh(g.geometry("door")!, this.mats.get("door"), this.doors.length);
    im.userData.m = "door";
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;
    const c = new THREE.Color();
    this.doors.forEach((q, i) => im.setColorAt(i, c.setHex(DOOR_TINT[q.tint])));
    this.doorMesh = im;
    this.scene.add(im);
    this.doors.forEach((_, i) => this.poseDoor(i));
  }

  private poseDoor(i: number) {
    const d = this.doors[i];
    const m = new THREE.Matrix4().makeRotationY(d.yaw + d.dir * d.open * 100 * DEG);
    m.scale(new THREE.Vector3(d.w, d.h, 1)).setPosition(d.x, d.y + 0.01, d.z);
    this.doorMesh.setMatrixAt(i, m);
    this.doorMesh.instanceMatrix.needsUpdate = true;
  }

  toggleDoor(d: Door, open = d.target < 0.5) {
    if (open === d.target > 0.5) return;
    d.target = open ? 1 : 0;
    if (open) d.solid.on = false;
    this.onDoor(d, open);
  }

  resetDoors(state?: string[]) {
    this.doors.forEach((d, i) => {
      const open = state?.includes(d.id) ?? false;
      d.open = d.target = open ? 1 : 0;
      d.solid.on = !open;
      this.poseDoor(i);
    });
  }

  /** ارتفاع أعلى سطح في كل متر لمنع المطر من دخول البيوت. */
  private topMap(): THREE.DataTexture {
    const S = 512;
    const d = new Float32Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) d[j * S + i] = this.terrain.height((i + 0.5) / 2 - 128, (j + 0.5) / 2 - 128);
    for (const g of this.col.groups)
      for (const b of g.solids) {
        if ((b.x1 - b.x0) * (b.z1 - b.z0) < 0.8) continue;
        const cx = (b.x0 + b.x1) / 2;
        const cz = (b.z0 + b.z1) / 2;
        const wx = g.x + cx * g.c + cz * g.s;
        const wz = g.z - cx * g.s + cz * g.c;
        const R = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2;
        const top = g.y + b.y1;
        for (let j = Math.max(0, Math.floor((wz - R + 128) * 2)); j <= Math.min(S - 1, (wz + R + 128) * 2); j++)
          for (let i = Math.max(0, Math.floor((wx - R + 128) * 2)); i <= Math.min(S - 1, (wx + R + 128) * 2); i++) {
            const dx = (i + 0.5) / 2 - 128 - g.x;
            const dz = (j + 0.5) / 2 - 128 - g.z;
            const lx = dx * g.c - dz * g.s;
            const lz = dx * g.s + dz * g.c;
            if (lx < b.x0 - 0.1 || lx > b.x1 + 0.1 || lz < b.z0 - 0.1 || lz > b.z1 + 0.1) continue;
            if (top > d[j * S + i]) d[j * S + i] = top;
          }
      }
    const t = new THREE.DataTexture(d, S, S, THREE.RedFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }

  private drawMap(): HTMLCanvasElement {
    const S = 512;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    const img = g.createImageData(S, S);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const x = (i + 0.5) / 2 - 128;
        const z = (j + 0.5) / 2 - 128;
        let [r, gg, b] = this.terrain.sample(x, z);
        const wd = this.terrain.wadiDist(x, z);
        if (wd < 2) [r, gg, b] = [70, 124, 132];
        const k = (j * S + i) * 4;
        img.data[k] = r;
        img.data[k + 1] = gg;
        img.data[k + 2] = b;
        img.data[k + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    g.scale(2, 2);
    g.translate(128, 128);
    g.fillStyle = "rgba(52,66,34,0.75)";
    for (const t of this.veg.trees) {
      g.beginPath();
      g.arc(t.x, t.z, 1.7, 0, 7);
      g.fill();
    }
    for (const grp of this.col.groups) {
      const w = grp.lx1 - grp.lx0;
      const d = grp.lz1 - grp.lz0;
      if (grp.house || Math.max(w, d) < 1.9 || grp.ly1 < 0.6 || (w < 2.4 && d < 2.4)) continue;
      g.save();
      g.translate(grp.x, grp.z);
      g.rotate(-grp.yaw);
      g.fillStyle = "#4b392c";
      g.fillRect(grp.lx0, grp.lz0, w, d);
      g.restore();
    }
    for (const { h } of this.houses.values()) {
      const s = h.spec;
      g.save();
      g.translate(s.x, s.z);
      g.rotate(-s.yaw * DEG);
      g.fillStyle = "rgba(20,14,10,0.45)";
      g.fillRect(-s.w / 2 + 1, -s.d / 2 + 1.2, s.w, s.d);
      g.fillStyle = s.style === "sanaa" ? "#a5623f" : s.style === "shibam" ? "#d3a878" : "#a8937a";
      g.fillRect(-s.w / 2, -s.d / 2, s.w, s.d);
      g.strokeStyle = "#f6eedd";
      g.lineWidth = 0.7;
      g.strokeRect(-s.w / 2, -s.d / 2, s.w, s.d);
      g.fillStyle = "#3a2417";
      g.fillRect((s.mirror ? 1 : -1) * (s.w / 2 - 2.4) - 0.7, s.d / 2 - 0.9, 1.4, 1.2);
      g.restore();
    }
    return c;
  }

  spot(id: string, floor: number, which = 0): Spot {
    const h = this.houses.get(id)?.h;
    if (!h) throw new Error(`مبنى غير معروف: ${id}`);
    if (floor >= h.spec.floors) return h.roof;
    const l = h.rooms.filter((r) => r.floor === floor);
    return l[Math.min(which, l.length - 1)];
  }

  update(dt: number, cam: THREE.Vector3, focus: { x: number; y: number; z: number }, indoors: boolean, tier: Tier) {
    this.sky.update(dt, focus, indoors, tier);
    this.sky.dome.position.copy(cam);
    this.mats.setNight(this.sky.night, this.sky.day);
    this.fx.update(dt, cam, focus.x, focus.y, focus.z, this.sky.w.rain, this.sky.w.dust, indoors);

    // الأبواب
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i];
      if (Math.abs(d.open - d.target) < 0.002) continue;
      d.open = damp(d.open, d.target, 6.5, dt);
      if (Math.abs(d.open - d.target) < 0.004) d.open = d.target;
      d.solid.on = d.target < 0.5 && d.open < 0.12;
      this.poseDoor(i);
    }

    // تفاصيل البيوت حسب المسافة: الداخل يُحمَّل للعرض فقط عند الاقتراب
    this.viewT -= dt;
    if (this.viewT < 0) {
      this.viewT = 0.22;
      const rd = tier === "high" ? 92 : tier === "medium" ? 66 : 38;
      const ri = tier === "high" ? 40 : tier === "medium" ? 28 : 19;
      for (const v of this.houses.values()) {
        const s = v.h.spec;
        const d = Math.min(Math.hypot(s.x - cam.x, s.z - cam.z), Math.hypot(s.x - focus.x, s.z - focus.z));
        v.detail.visible = d < rd;
        v.inner.visible = d < ri;
        this.mats.open[v.i] = v.inner.visible ? 1 : 0;
      }
      this.terrain.lod(cam.x, cam.z, tier);
      this.veg.update(cam.x, cam.z, tier);
    }

    // إضاءة ديناميكية: أقرب الفوانيس فقط
    this.lampT -= dt;
    const night = this.sky.night;
    const dim = Math.max(night, this.sky.w.dust * 0.4, this.sky.w.rain * 0.4);
    const want = (l: Lamp) => (l.inner ? 5 + night * 4.5 : 15 * dim) * l.power;
    if (this.lampT < 0) {
      this.lampT = 0.25;
      const best = this.lamps
        .map((l) => ({ l, d: Math.hypot(l.x - focus.x, (l.y - focus.y - 1.4) * 1.9, l.z - focus.z) + (l.inner || dim > 0.1 ? 0 : 999) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, this.pool.length)
        .filter((b) => b.d < 26)
        .map((b) => b.l);
      const used = new Set(this.pool.map((p) => p.lamp));
      const free = best.filter((l) => !used.has(l));
      for (const p of this.pool) {
        if (p.lamp && !best.includes(p.lamp)) p.k = -1;
        if ((!p.lamp || (p.k < 0 && p.light.intensity < 0.15)) && free.length) {
          p.lamp = free.shift()!;
          p.k = 1;
          p.light.position.set(p.lamp.x, p.lamp.y, p.lamp.z);
        }
      }
    }
    for (const p of this.pool) {
      const t = p.lamp && p.k > 0 ? want(p.lamp) : 0;
      p.light.intensity = damp(p.light.intensity, t * (0.94 + 0.06 * Math.sin(this.sky.time * 9000 + p.light.position.x)), p.k < 0 ? 12 : 5, dt);
    }
  }
}
