import * as THREE from "three";
import type { MatName, Materials } from "./materials";

class Buf {
  pos = new Float32Array(3 * 1024);
  nor = new Int8Array(4 * 1024);
  uv = new Float32Array(2 * 1024);
  col = new Uint8Array(4 * 1024);
  idx = new Uint32Array(6 * 1024);
  nv = 0;
  ni = 0;

  room(v: number, i: number) {
    if ((this.nv + v) * 3 > this.pos.length) {
      const n = Math.max(this.nv + v, (this.pos.length / 3) * 2);
      const grow = <T extends Float32Array | Int8Array | Uint8Array>(a: T, k: number): T => {
        const b = new (a.constructor as new (n: number) => T)(n * k);
        b.set(a);
        return b;
      };
      this.pos = grow(this.pos, 3);
      this.nor = grow(this.nor, 4);
      this.uv = grow(this.uv, 2);
      this.col = grow(this.col, 4);
    }
    if (this.ni + i > this.idx.length) {
      const b = new Uint32Array(Math.max(this.ni + i, this.idx.length * 2));
      b.set(this.idx);
      this.idx = b;
    }
  }
}

export const FACE = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32, all: 63, sides: 51, noBottom: 55 } as const;

export interface BoxOpt {
  faces?: number;
  /** عدد الأمتار لكل تكرار للخامة */
  s?: number;
  /** انسداد الضوء أسفل/أعلى */
  a0?: number;
  a1?: number;
}

const tmpV = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const nm = new THREE.Matrix3();

/**
 * باني مجسمات: يجمع الأوجه حسب المادة في مخازن مضغوطة (28 بايت للرأس)
 * ثم يخرج مجسماً واحداً لكل مادة لتقليل عدد نداءات الرسم.
 */
export class Geo {
  private bufs = new Map<MatName, Buf>();
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private cs = 1;
  private sn = 0;
  private mir = 1;
  private r = 255;
  private g = 255;
  private b = 255;

  at(x: number, y: number, z: number, yaw = 0, mirror = false): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.cs = Math.cos(yaw);
    this.sn = Math.sin(yaw);
    this.mir = mirror ? -1 : 1;
    return this;
  }

  tint(r = 1, g = r, b = r): this {
    this.r = Math.min(255, Math.max(0, r * 255));
    this.g = Math.min(255, Math.max(0, g * 255));
    this.b = Math.min(255, Math.max(0, b * 255));
    return this;
  }

  paint(hex: number, k = 1): this {
    const c = tmpColor.setHex(hex);
    return this.tint(c.r * k, c.g * k, c.b * k);
  }

  private buf(m: MatName): Buf {
    let b = this.bufs.get(m);
    if (!b) this.bufs.set(m, (b = new Buf()));
    return b;
  }

  private v(b: Buf, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, ao: number) {
    const i = b.nv++;
    const lx = x * this.mir;
    const mx = nx * this.mir;
    b.pos[i * 3] = this.ox + lx * this.cs + z * this.sn;
    b.pos[i * 3 + 1] = this.oy + y;
    b.pos[i * 3 + 2] = this.oz - lx * this.sn + z * this.cs;
    b.nor[i * 4] = (mx * this.cs + nz * this.sn) * 127;
    b.nor[i * 4 + 1] = ny * 127;
    b.nor[i * 4 + 2] = (-mx * this.sn + nz * this.cs) * 127;
    b.uv[i * 2] = u;
    b.uv[i * 2 + 1] = w;
    b.col[i * 4] = this.r;
    b.col[i * 4 + 1] = this.g;
    b.col[i * 4 + 2] = this.b;
    b.col[i * 4 + 3] = ao * 255;
    return i;
  }

  private tri(b: Buf, i: number, j: number, k: number) {
    if (this.mir > 0) {
      b.idx[b.ni++] = i;
      b.idx[b.ni++] = j;
      b.idx[b.ni++] = k;
    } else {
      b.idx[b.ni++] = i;
      b.idx[b.ni++] = k;
      b.idx[b.ni++] = j;
    }
  }

  /** رباعي من أربع نقاط بعكس عقارب الساعة عند النظر إلى الوجه. */
  quad(m: MatName, p: ArrayLike<number>, uv: ArrayLike<number>, ao: number | ArrayLike<number> = 1) {
    const b = this.buf(m);
    b.room(4, 6);
    const ux = p[3] - p[0];
    const uy = p[4] - p[1];
    const uz = p[5] - p[2];
    const vx = p[9] - p[0];
    const vy = p[10] - p[1];
    const vz = p[11] - p[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const s = b.nv;
    for (let i = 0; i < 4; i++) {
      this.v(b, p[i * 3], p[i * 3 + 1], p[i * 3 + 2], nx, ny, nz, uv[i * 2], uv[i * 2 + 1], typeof ao === "number" ? ao : ao[i]);
    }
    this.tri(b, s, s + 1, s + 2);
    this.tri(b, s, s + 2, s + 3);
  }

  box(m: MatName, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: BoxOpt = {}) {
    const f = o.faces ?? 63;
    const k = 1 / (o.s ?? 2);
    const a0 = o.a0 ?? 1;
    const a1 = o.a1 ?? a0;
    const aa = [a0, a0, a1, a1];
    const V0 = y0 * k;
    const V1 = y1 * k;
    if (f & 1) this.quad(m, [x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1], [-z1 * k, V0, -z0 * k, V0, -z0 * k, V1, -z1 * k, V1], aa);
    if (f & 2) this.quad(m, [x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], [z0 * k, V0, z1 * k, V0, z1 * k, V1, z0 * k, V1], aa);
    if (f & 4) this.quad(m, [x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0], [x0 * k, -z1 * k, x1 * k, -z1 * k, x1 * k, -z0 * k, x0 * k, -z0 * k], a1);
    if (f & 8) this.quad(m, [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], [x0 * k, z0 * k, x1 * k, z0 * k, x1 * k, z1 * k, x0 * k, z1 * k], a0 * 0.75);
    if (f & 16) this.quad(m, [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], [x0 * k, V0, x1 * k, V0, x1 * k, V1, x0 * k, V1], aa);
    if (f & 32) this.quad(m, [x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0], [-x1 * k, V0, -x0 * k, V0, -x0 * k, V1, -x1 * k, V1], aa);
  }

  /** جسم دوراني (جرار، مصابيح، أبراج أسطوانية) من مقطع [نصف القطر، الارتفاع]. */
  lathe(m: MatName, x: number, y: number, z: number, prof: ReadonlyArray<readonly [number, number]>, seg = 10, ao = 1, uvS = 0) {
    const b = this.buf(m);
    const n = prof.length;
    b.room(n * (seg + 1), (n - 1) * seg * 6);
    const s = b.nv;
    let len = 0;
    for (let i = 0; i < n; i++) {
      const p = prof[Math.max(0, i - 1)];
      const q = prof[Math.min(n - 1, i + 1)];
      let nr = q[1] - p[1];
      let ny = -(q[0] - p[0]);
      const l = Math.hypot(nr, ny) || 1;
      nr /= l;
      ny /= l;
      if (i) len += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const c = Math.cos(a);
        const d = Math.sin(a);
        const u = uvS ? (j / seg) * ((Math.PI * 2 * prof[0][0]) / uvS) : j / seg;
        this.v(b, x + c * prof[i][0], y + prof[i][1], z + d * prof[i][0], c * nr, ny, d * nr, u, uvS ? (y + prof[i][1]) / uvS : len, ao);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < seg; j++) {
        const a = s + i * (seg + 1) + j;
        const c = a + seg + 1;
        this.tri(b, a, c, c + 1);
        this.tri(b, a, c + 1, a + 1);
      }
  }

  /** أنبوب يمر بنقاط متتالية (جذوع، حبال، مقابض). */
  tube(m: MatName, pts: ReadonlyArray<readonly [number, number, number]>, rad: ArrayLike<number>, seg = 6, ao = 1, vS = 1) {
    const b = this.buf(m);
    const n = pts.length;
    b.room(n * (seg + 1), (n - 1) * seg * 6);
    const s = b.nv;
    let len = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[Math.max(0, i - 1)];
      const q = pts[Math.min(n - 1, i + 1)];
      tmpV.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
      tmpN.set(Math.abs(tmpV.y) > 0.9 ? 1 : 0, Math.abs(tmpV.y) > 0.9 ? 0 : 1, 0);
      const ax = tmpA.crossVectors(tmpN, tmpV).normalize();
      const ay = tmpB.crossVectors(tmpV, ax);
      if (i) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const c = Math.cos(a);
        const d = Math.sin(a);
        const nx = ax.x * c + ay.x * d;
        const ny = ax.y * c + ay.y * d;
        const nz = ax.z * c + ay.z * d;
        const r = rad[Math.min(i, rad.length - 1)];
        this.v(b, pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz, j / seg, len * vS, ao);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < seg; j++) {
        const a = s + i * (seg + 1) + j;
        const c = a + seg + 1;
        this.tri(b, a, a + 1, c + 1);
        this.tri(b, a, c + 1, c);
      }
  }

  /** نسخ مجسم جاهز بعد تحويله. */
  stamp(m: MatName, g: THREE.BufferGeometry, mat: THREE.Matrix4, ao = 1, uvK = 1) {
    const b = this.buf(m);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const t = g.attributes.uv;
    const ix = g.index;
    const cnt = ix ? ix.count : p.count;
    b.room(p.count, cnt);
    nm.getNormalMatrix(mat);
    const s = b.nv;
    for (let i = 0; i < p.count; i++) {
      tmpV.fromBufferAttribute(p, i).applyMatrix4(mat);
      tmpN.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.v(b, tmpV.x, tmpV.y, tmpV.z, tmpN.x, tmpN.y, tmpN.z, t ? t.getX(i) * uvK : 0, t ? t.getY(i) * uvK : 0, ao);
    }
    for (let i = 0; i < cnt; i += 3) {
      if (ix) this.tri(b, s + ix.getX(i), s + ix.getX(i + 1), s + ix.getX(i + 2));
      else this.tri(b, s + i, s + i + 1, s + i + 2);
    }
  }

  get tris(): number {
    let n = 0;
    for (const b of this.bufs.values()) n += b.ni / 3;
    return n;
  }

  geometry(m: MatName): THREE.BufferGeometry | null {
    const b = this.bufs.get(m);
    if (!b || !b.ni) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(b.pos.slice(0, b.nv * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(b.nor.slice(0, b.nv * 4), 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(b.uv.slice(0, b.nv * 2), 2));
    g.setAttribute("color", new THREE.BufferAttribute(b.col.slice(0, b.nv * 4), 4, true));
    const idx = b.idx.subarray(0, b.ni);
    g.setIndex(new THREE.BufferAttribute(b.nv < 65536 ? new Uint16Array(idx) : idx.slice(), 1));
    g.computeBoundingSphere();
    return g;
  }

  meshes(mats: Materials, cast = true, receive = true): THREE.Group {
    const out = new THREE.Group();
    for (const m of this.bufs.keys()) {
      const g = this.geometry(m);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mats.get(m));
      mesh.userData.m = m;
      mesh.castShadow = cast && m !== "glassOut" && m !== "glassIn" && m !== "plug" && m !== "lamp";
      mesh.receiveShadow = receive && m !== "plug" && m !== "lamp";
      mesh.matrixAutoUpdate = false;
      out.add(mesh);
    }
    out.matrixAutoUpdate = false;
    this.bufs.clear();
    return out;
  }
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpColor = new THREE.Color();
