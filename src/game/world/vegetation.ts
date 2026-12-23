import * as THREE from "three";
import { DEG, Rng, TAU, noise2, smooth } from "../core/math";
import { Geo } from "../render/geo";
import type { MatName, Materials, Tier } from "../render/materials";
import { SEE, SOFT, type Collision } from "./collision";
import { FIELDS, HOUSES } from "./layout";
import type { Terrain } from "./terrain";

/** بطاقات أوراق بنواظم موجهة للخارج لإضاءة ناعمة على شكل تاج الشجرة. */
class LeafGeo {
  p: number[] = [];
  n: number[] = [];
  u: number[] = [];
  c: number[] = [];
  i: number[] = [];

  strip(pts: THREE.Vector3[], side: THREE.Vector3, w: number[], cell: number, nor: (p: THREE.Vector3) => THREE.Vector3, tint: number, along: "u" | "v") {
    const cu = (cell % 4) / 4;
    const cv = cell < 4 ? 0.5 : 0;
    const base = this.p.length / 3;
    const L = pts.length - 1;
    pts.forEach((q, k) => {
      for (const s of [-1, 1]) {
        const v = q.clone().addScaledVector(side, (s * w[Math.min(k, w.length - 1)]) / 2);
        this.p.push(v.x, v.y, v.z);
        const m = nor(v);
        this.n.push(m.x, m.y, m.z);
        const t = 0.02 + (k / L) * 0.96;
        const o = s > 0 ? 0.98 : 0.02;
        this.u.push(cu + (along === "u" ? t : o) * 0.25, cv + (along === "u" ? o : t) * 0.5);
        this.c.push(tint, tint, tint);
      }
    });
    for (let k = 0; k < L; k++) {
      const a = base + k * 2;
      this.i.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }

  card(x: number, y: number, z: number, s: number, rng: Rng, cell: number, cx: number, cy: number, cz: number, tint: number, flat = false) {
    const e = new THREE.Euler(flat ? -Math.PI / 2 + rng.range(-0.45, 0.45) : rng.range(-0.6, 0.6), rng.range(0, TAU), rng.range(-0.5, 0.5), "YXZ");
    const up = new THREE.Vector3(0, 1, 0).applyEuler(e);
    const sd = new THREE.Vector3(1, 0, 0).applyEuler(e);
    const c = new THREE.Vector3(x, y, z);
    this.strip(
      [c.clone().addScaledVector(up, -s / 2), c.clone().addScaledVector(up, s / 2)],
      sd,
      [s],
      cell,
      (v) => new THREE.Vector3(v.x - cx, (v.y - cy) * 1.2 + 0.5, v.z - cz).normalize(),
      tint,
      "v",
    );
  }

  cross(n: number, w: number, h: number, cell: number, tint: number, x = 0, z = 0, r = 0) {
    for (let k = 0; k < n; k++) {
      const a = r + (k / n) * Math.PI;
      this.strip(
        [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, h, z)],
        new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
        [w],
        cell,
        () => new THREE.Vector3(0, 1, 0.15),
        tint,
        "v",
      );
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}

type Kind = "sidr" | "acacia" | "palm" | "coffee" | "sorghum" | "grass" | "aloe" | "bush";

interface Part {
  mat: MatName;
  geo: THREE.BufferGeometry;
}

function tree(kind: "sidr" | "acacia" | "palm", far: boolean): Part[] {
  const g = new Geo();
  const l = new LeafGeo();
  const r = new Rng(kind === "sidr" ? 3 : kind === "acacia" ? 8 : 5);
  const parts: Part[] = [];
  g.tint(0.86, 0.84, 0.8);
  const seg = far ? 4 : 7;
  if (kind === "palm") {
    const H = 7.4;
    const tr: [number, number, number][] = [];
    for (let i = 0; i <= 5; i++) tr.push([0.55 * (i / 5) ** 2, -0.3 + (H * i) / 5, 0.12 * Math.sin(i)]);
    g.tint(0.7, 0.6, 0.5);
    g.tube("bark", tr, [0.27, 0.21, 0.18, 0.17, 0.17, 0.19], seg, 0.9, 1.4);
    const [tx, , tz] = tr[5];
    const n = far ? 9 : 19;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU * (far ? 1 : 2.02) + r.range(-0.15, 0.15);
      const rise = far ? 0.45 : i % 2 ? 0.95 : 0.25;
      const len = 3.3 * r.range(0.88, 1.08);
      const pts: THREE.Vector3[] = [];
      const S = far ? 2 : 4;
      for (let k = 0; k <= S; k++) {
        const t = k / S;
        pts.push(new THREE.Vector3(tx + Math.cos(a) * len * t * (1 - 0.12 * t), H - 0.35 + rise * len * 0.62 * t - 2.7 * t * t, tz + Math.sin(a) * len * t * (1 - 0.12 * t)));
      }
      const side = new THREE.Vector3(-Math.sin(a), i % 3 ? 0.25 : -0.2, Math.cos(a)).normalize();
      l.strip(pts, side, [1.25], 4, (v) => new THREE.Vector3((v.x - tx) * 0.3, 1, (v.z - tz) * 0.3).normalize(), r.range(0.8, 1), "u");
    }
    if (!far) {
      g.paint(0xb8691d);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + 0.4;
        g.lathe("paint", tx + Math.cos(a) * 0.36, H - 1.25, tz + Math.sin(a) * 0.36, [[0.02, 0], [0.14, 0.18], [0.15, 0.4], [0.04, 0.6]], 6, 0.9);
      }
    }
  } else {
    const flat = kind === "acacia";
    const H = flat ? 2.5 : 2.1;
    const R = flat ? 2.7 : 2.3;
    const cy = flat ? 4 : 4.3;
    g.tube("bark", [[0, -0.4, 0], [0.12, H * 0.5, 0.05], [0.05, H, -0.05]], [0.3, 0.2, 0.17], seg, 0.85, 1);
    const br = far ? 3 : 6;
    for (let i = 0; i < br; i++) {
      const a = (i / br) * TAU + r.range(-0.3, 0.3);
      const d = R * r.range(0.55, 0.8);
      g.tube("bark", [[0.05, H - 0.1, -0.05], [Math.cos(a) * d * 0.45, H + (cy - H) * 0.55, Math.sin(a) * d * 0.45], [Math.cos(a) * d, cy + (flat ? 0.1 : r.range(-0.5, 0.7)), Math.sin(a) * d]], [0.12, 0.075, 0.03], far ? 3 : 5, 0.75, 1);
    }
    const n = far ? 13 : flat ? 46 : 56;
    const size = far ? 2.5 : flat ? 1.5 : 1.5;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, TAU);
      if (flat) {
        const d = Math.sqrt(r.next()) * R;
        const y = cy + r.range(-0.16, 0.34) - (d / R) ** 2 * 0.35;
        l.card(Math.cos(a) * d, y, Math.sin(a) * d, size, r, 1, 0, cy - 2.2, 0, r.range(0.75, 1), r.chance(0.72));
      } else {
        const b = Math.acos(r.range(-0.72, 1));
        const d = R * Math.cbrt(r.range(0.3, 1));
        const x = Math.sin(b) * Math.cos(a) * d;
        const y = cy + Math.cos(b) * d * 0.78;
        l.card(x, y, Math.sin(b) * Math.sin(a) * d, size, r, 0, 0, cy - 0.4, 0, r.range(0.7, 1) * (0.78 + 0.22 * smooth(-1, 1, Math.cos(b))));
      }
    }
  }
  const bark = g.geometry("bark");
  if (bark) parts.push({ mat: "bark", geo: bark });
  const paint = g.geometry("paint");
  if (paint) parts.push({ mat: "paint", geo: paint });
  parts.push({ mat: "leaf", geo: l.build() });
  return parts;
}

function small(kind: Kind): Part[] {
  const l = new LeafGeo();
  const r = new Rng(77);
  if (kind === "coffee") for (let i = 0; i < 11; i++) {
    const a = r.range(0, TAU);
    const y = r.range(0.35, 1.45);
    const d = (0.55 - Math.abs(y - 0.75) * 0.3) * r.range(0.4, 1);
    l.card(Math.cos(a) * d, y, Math.sin(a) * d, 0.95, r, 2, 0, 0.3, 0, r.range(0.75, 1));
  }
  else if (kind === "sorghum") {
    l.cross(2, 1.15, 2.15, 5, 0.95, 0.12, 0.1, 0.3);
    l.cross(2, 1.05, 1.9, 5, 0.85, -0.3, -0.25, 1.1);
  } else if (kind === "grass") l.cross(2, 0.85, 0.42, 3, 1, 0, 0, 0.4);
  else if (kind === "aloe") l.cross(3, 0.95, 0.7, 6, 1);
  else l.cross(3, 1.15, 0.8, 7, 1);
  return [{ mat: "leaf", geo: l.build() }];
}

const RANGE: Record<Kind, [number, number, number]> = {
  sidr: [30, 62, 95],
  acacia: [30, 62, 95],
  palm: [36, 70, 105],
  coffee: [30, 58, 80],
  sorghum: [30, 60, 85],
  grass: [0, 34, 55],
  aloe: [24, 48, 70],
  bush: [24, 48, 70],
};

class Pool {
  readonly mats: Float32Array;
  readonly xs: Float32Array;
  readonly zs: Float32Array;
  near: THREE.InstancedMesh[] = [];
  far: THREE.InstancedMesh[] = [];

  constructor(
    readonly kind: Kind,
    list: { x: number; y: number; z: number; s: number; r: number }[],
    mats: Materials,
    root: THREE.Group,
  ) {
    const n = list.length;
    this.mats = new Float32Array(n * 16);
    this.xs = new Float32Array(n);
    this.zs = new Float32Array(n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    list.forEach((p, i) => {
      q.setFromAxisAngle(up, p.r);
      m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
      m.toArray(this.mats, i * 16);
      this.xs[i] = p.x;
      this.zs[i] = p.z;
    });
    const isTree = kind === "sidr" || kind === "acacia" || kind === "palm";
    const mk = (parts: Part[], cast: boolean) =>
      parts.map((p) => {
        const im = new THREE.InstancedMesh(p.geo, mats.get(p.mat), Math.max(1, n));
        im.userData.m = p.mat;
        im.frustumCulled = false;
        im.castShadow = cast;
        im.receiveShadow = kind !== "grass";
        im.count = 0;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        root.add(im);
        return im;
      });
    this.near = mk(isTree ? tree(kind, false) : small(kind), kind !== "grass" && kind !== "sorghum");
    if (isTree) this.far = mk(tree(kind, true), true);
  }

  update(cx: number, cz: number, tier: Tier) {
    const t = tier === "low" ? 0 : tier === "medium" ? 1 : 2;
    const R = RANGE[this.kind][t];
    const R2 = R * R;
    const dens = tier === "low" ? 2 : 1;
    let a = 0;
    let b = 0;
    const nb = this.near[0].instanceMatrix.array as Float32Array;
    const fb = this.far[0]?.instanceMatrix.array as Float32Array | undefined;
    for (let i = 0; i < this.xs.length; i++) {
      const dx = this.xs[i] - cx;
      const dz = this.zs[i] - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < R2) {
        if (!fb && dens > 1 && i % dens) continue;
        nb.set(this.mats.subarray(i * 16, i * 16 + 16), a++ * 16);
      } else if (fb) fb.set(this.mats.subarray(i * 16, i * 16 + 16), b++ * 16);
    }
    const flush = (l: THREE.InstancedMesh[], n: number) =>
      l.forEach((m, k) => {
        if (k) (m.instanceMatrix.array as Float32Array).set((l[0].instanceMatrix.array as Float32Array).subarray(0, n * 16));
        m.count = n;
        m.visible = n > 0;
        m.instanceMatrix.needsUpdate = true;
      });
    flush(this.near, a);
    flush(this.far, b);
  }
}

export class Vegetation {
  readonly group = new THREE.Group();
  private pools: Pool[] = [];
  private lx = 1e9;
  private lz = 1e9;
  private lt: Tier | null = null;
  readonly trees: { x: number; z: number }[] = [];

  constructor(terrain: Terrain, col: Collision, mats: Materials) {
    const rng = new Rng(909);
    const lists: Record<Kind, { x: number; y: number; z: number; s: number; r: number }[]> = {
      sidr: [],
      acacia: [],
      palm: [],
      coffee: [],
      sorghum: [],
      grass: [],
      aloe: [],
      bush: [],
    };
    const free = (x: number, z: number, m: number) => {
      if (Math.abs(x) > 122 || Math.abs(z) > 122) return false;
      for (const h of HOUSES) {
        const dx = x - h.x;
        const dz = z - h.z;
        const a = h.yaw * DEG;
        const lx = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - h.w / 2;
        const lz = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - h.d / 2;
        if (Math.max(lx, lz) < m) return false;
      }
      return true;
    };
    const slope = (x: number, z: number) => Math.hypot(terrain.height(x + 1, z) - terrain.height(x - 1, z), terrain.height(x, z + 1) - terrain.height(x, z - 1)) / 2;
    const inTown = (x: number, z: number) => Math.hypot(x - 61, z + 16) < 31 || Math.hypot(x + 73, z - 22) < 24 || (x > 38 && x < 78 && z < -88);
    const put = (k: Kind, x: number, z: number, s: number, sink = 0) => {
      lists[k].push({ x, y: terrain.height(x, z) - sink, z, s, r: rng.range(0, TAU) });
    };
    const trees = this.trees;
    const plant = (k: "sidr" | "acacia" | "palm", x: number, z: number, s = rng.range(0.8, 1.2)) => {
      if (!free(x, z, 3.2) || terrain.splatAt(x, z, 2) > 0.25 || slope(x, z) > 0.55) return;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.4)) return;
      put(k, x, z, s, 0.1);
      trees.push({ x, z });
      const w = k === "palm" ? 0.4 : 0.45;
      col.addBox(x, terrain.height(x, z) - 0.2, z, w * s, k === "palm" ? 6.5 : 2.6, w * s, 0.4, "wood", SEE);
    };

    // ضفاف الوادي
    for (const [wx, wz] of terrain.wadi)
      for (const s of [-1, 1]) {
        if (Math.abs(wz) > 118) continue;
        const o = s * rng.range(9.5, 16);
        const roll = rng.next();
        if (roll < 0.62) plant(wz > 8 && roll < 0.36 ? "palm" : rng.chance(0.55) ? "sidr" : "acacia", wx + o, wz + rng.range(-2, 2));
      }
    // بساتين النخيل قرب أبراج الطين والوادي
    for (let i = 0; i < 26; i++) plant("palm", rng.range(-48, -26), rng.range(18, 60), rng.range(0.75, 1.15));
    for (const [x, z] of [[58.6, -12.6], [48.5, -5.6], [57, -26.4]]) {
      put("sidr", x, z, 0.85, 0.1);
      trees.push({ x, z });
      col.addBox(x, terrain.height(x, z) - 0.2, z, 0.4, 2.6, 0.4, 0, "wood", SEE);
    }
    for (let i = 0; i < 70; i++) {
      const x = rng.range(2, 112);
      const z = rng.range(26, 116);
      if (FIELDS.some((f) => Math.abs(x - f.x) < f.w / 2 + 1.5 && Math.abs(z - f.z) < f.d / 2 + 1.5)) continue;
      if (rng.chance(0.42)) plant(rng.chance(0.55) ? "sidr" : "acacia", x, z);
    }
    for (let i = 0; i < 90; i++) {
      const x = rng.range(-118, 118);
      const z = rng.range(-118, 10);
      if (!inTown(x, z) && rng.chance(0.4)) plant(rng.chance(0.75) ? "acacia" : "sidr", x, z, rng.range(0.6, 1));
    }

    // المحاصيل
    for (const f of FIELDS) {
      const [sx, sz] = f.crop === "sorghum" ? [1.05, 0.95] : f.crop === "coffee" ? [1.9, 1.7] : [1.1, 1];
      for (let z = f.z - f.d / 2 + 0.8; z < f.z + f.d / 2 - 0.5; z += sz)
        for (let x = f.x - f.w / 2 + 0.8; x < f.x + f.w / 2 - 0.5; x += sx) {
          const jx = x + rng.range(-0.2, 0.2);
          const jz = z + rng.range(-0.2, 0.2);
          if (terrain.splatAt(jx, jz, 2) > 0.3) continue;
          if (f.crop === "sorghum") {
            if (Math.abs(jx - f.x) < 0.95) continue;
            put("sorghum", jx, jz, rng.range(0.8, 1.12), 0.05);
          } else if (f.crop === "coffee") put("coffee", jx, jz, rng.range(0.85, 1.2));
          else put("grass", jx, jz, rng.range(0.7, 1.1));
        }
    }
    // البن على مدرجات الجبل
    for (let i = 0; i < 1500; i++) {
      const x = rng.range(-122, -40);
      const z = rng.range(-118, -36);
      if (terrain.splatAt(x, z, 1) < 0.62 || terrain.splatAt(x, z, 3) > 0.1 || !free(x, z, 2.2) || slope(x, z) > 0.4) continue;
      if (noise2(x * 0.09, z * 0.09) > -0.08) put("coffee", x, z, rng.range(0.7, 1.1));
      else if (rng.chance(0.5)) put("sorghum", x, z, rng.range(0.6, 0.85), 0.05);
    }
    // حشائش وصبّار وشجيرات جافة
    for (let i = 0; i < 9000; i++) {
      const x = rng.range(-121, 121);
      const z = rng.range(-121, 121);
      const gr = terrain.splatAt(x, z, 1);
      if (terrain.splatAt(x, z, 2) > 0.35 || terrain.splatAt(x, z, 3) > 0.2) continue;
      if (!free(x, z, 0.9) || inTown(x, z)) continue;
      const roll = rng.next();
      if (gr > 0.3 && roll < 0.55) put("grass", x, z, rng.range(0.7, 1.4), 0.03);
      else if (slope(x, z) < 0.9 && roll > 0.93) put(roll > 0.965 ? "aloe" : "bush", x, z, rng.range(0.6, 1.25), 0.05);
    }
    for (const k of Object.keys(lists) as Kind[]) if (lists[k].length) this.pools.push(new Pool(k, lists[k], mats, this.group));
    void SOFT;
  }

  update(x: number, z: number, tier: Tier) {
    if (tier === this.lt && Math.hypot(x - this.lx, z - this.lz) < 3) return;
    this.lx = x;
    this.lz = z;
    this.lt = tier;
    for (const p of this.pools) p.update(x, z, tier);
  }
}

/** صخور متناثرة: ثلاثة أشكال، والكبيرة منها ساتر فعلي. */
export function buildRocks(terrain: Terrain, col: Collision, mats: Materials): THREE.Group {
  const root = new THREE.Group();
  const rng = new Rng(515);
  const shapes = [0, 1, 2].map((k) => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    const col4 = new Uint8Array(p.count * 4);
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const n = 1 + noise2(x * 1.3 + k * 9 + z, y * 1.3 + z * 0.8) * 0.36 + noise2(x * 3.1 + k, z * 3.1 + y) * 0.14;
      p.setXYZ(i, x * n * 1.1, y * n * 0.74, z * n);
      uv.setXY(i, (x + z) * 0.45, y * 0.45 + x * 0.1);
      const a = 0.5 + 0.5 * smooth(-0.5, 0.35, y);
      col4.set([238, 226, 214, a * 255], i * 4);
    }
    g.computeVertexNormals();
    // توحيد نواظم الرؤوس المتطابقة لمظهر أملس
    const map = new Map<string, THREE.Vector3>();
    const nr = g.attributes.normal;
    const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    for (let i = 0; i < p.count; i++) {
      const v = map.get(key(i)) ?? new THREE.Vector3();
      map.set(key(i), v.add(new THREE.Vector3().fromBufferAttribute(nr, i)));
    }
    for (let i = 0; i < p.count; i++) {
      const v = map.get(key(i))!.clone().normalize();
      nr.setXYZ(i, v.x, v.y, v.z);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col4, 4, true));
    return { g, list: [] as THREE.Matrix4[] };
  });
  const place = (x: number, z: number, s: number) => {
    const y = terrain.height(x, z);
    const yaw = rng.range(0, TAU);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y + s * 0.12, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.15, 0.15), yaw, rng.range(-0.15, 0.15))),
      new THREE.Vector3(s * rng.range(0.85, 1.25), s * rng.range(0.8, 1.15), s),
    );
    rng.pick(shapes).list.push(m);
    if (s > 0.55) col.addBox(x, y - 0.3, z, s * 1.7, s * 0.72 + 0.3, s * 1.55, yaw, "rock", s < 1.35 ? SEE : 0);
  };
  for (const [x, z, s] of [[-14, 24, 1.5], [-20, 30, 1.2], [-11, 36, 1.7], [-6, 50, 1.3], [-15, 57, 1.6], [-3, 62, 1.1], [-22, 2, 1.4], [-12, -22, 1.5], [-22, -30, 1.3], [-28, -46, 1.6], [-30, -60, 1.2], [-15, 82, 1.5], [-9, 94, 1.3], [-19, 14, 1.1], [-24, 40, 1.4]])
    place(x, z, s);
  for (let i = 0; i < 520; i++) {
    const x = rng.range(-122, 122);
    const z = rng.range(-122, 122);
    if (terrain.splatAt(x, z, 1) > 0.6 || HOUSES.some((h) => Math.hypot(h.x - x, h.z - z) < 9)) continue;
    const bed = terrain.wadiDist(x, z) < 9;
    const rocky = terrain.splatAt(x, z, 0) > 0.35;
    if (terrain.splatAt(x, z, 2) > 0.3 && !bed) continue;
    if (Math.hypot(x - 60, z + 15) < 30 || Math.hypot(x + 73, z - 22) < 25 || (x > 37 && x < 79 && z < -87)) continue;
    if (bed || rocky ? rng.chance(0.75) : rng.chance(0.18)) place(x, z, rng.chance(0.12) ? rng.range(0.8, 1.6) : rng.range(0.14, 0.5));
  }
  for (const s of shapes) {
    const im = new THREE.InstancedMesh(s.g, mats.get("rockm"), s.list.length);
    s.list.forEach((m, i) => im.setMatrixAt(i, m));
    im.userData.m = "rockm";
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;
    root.add(im);
  }
  return root;
}
