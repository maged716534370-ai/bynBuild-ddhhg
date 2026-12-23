import * as THREE from "three";
import { DEG, clamp, fbm, lerp, noise2, ridged, sat, smooth } from "../core/math";
import type { Materials, Tier } from "../render/materials";
import type { Surface } from "./collision";
import { FIELDS, HOUSES, ROADS, WADI, ZONES, curve } from "./layout";

export const HALF = 128;
const N = HALF * 2 + 1;
const CH = 32;

/** ارتفاع قاع الوادي: ينحدر من الشمال إلى الجنوب. */
export const wadiBed = (z: number) => 2.2 - z * 0.018;

const mountainPlane = (x: number, z: number) =>
  6 + 0.3 * Math.max(0, -z - 40) + 0.09 * Math.max(0, -x - 52) + fbm(x * 0.03, z * 0.03, 2) * 2.4;

const TERRACE = 1.9;

export class Terrain {
  readonly h = new Float32Array(N * N);
  /** R صخر، G زراعة، B طريق/حصى، A جدار مدرج */
  readonly splat = new Uint8Array(N * N * 4);
  private ao = new Uint8Array(N * N).fill(255);
  private wd = new Float32Array(N * N).fill(1e6);
  readonly wadi = curve(WADI, 4);
  readonly group = new THREE.Group();
  private chunks: { near: THREE.Mesh; far: THREE.Mesh; x: number; z: number }[] = [];
  private mat: THREE.Material | null = null;

  constructor() {
    this.generate();
  }

  private stampLine(line: [number, number][], reach: number, fn: (i: number, d: number, seg: number, t: number) => void) {
    for (let s = 0; s < line.length - 1; s++) {
      const [ax, az] = line[s];
      const [bx, bz] = line[s + 1];
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach + HALF));
      const x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx) + reach + HALF));
      const z0 = Math.max(0, Math.floor(Math.min(az, bz) - reach + HALF));
      const z1 = Math.min(N - 1, Math.ceil(Math.max(az, bz) + reach + HALF));
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz || 1;
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) {
          const px = i - HALF - ax;
          const pz = j - HALF - az;
          const t = sat((px * dx + pz * dz) / l2);
          const ex = px - dx * t;
          const ez = pz - dz * t;
          const d = Math.sqrt(ex * ex + ez * ez);
          if (d <= reach) fn(j * N + i, d, s, t);
        }
    }
  }

  private generate() {
    const { h } = this;
    this.stampLine(this.wadi, 34, (i, d) => {
      if (d < this.wd[i]) this.wd[i] = d;
    });
    const terr = new Float32Array(N * N);

    for (let j = 0; j < N; j++) {
      const z = j - HALF;
      for (let i = 0; i < N; i++) {
        const x = i - HALF;
        const k = j * N + i;
        let y = 5 + fbm(x * 0.013, z * 0.013, 3) * 4.5 + fbm(x * 0.06, z * 0.06, 2) * 0.7;
        const rg = ridged(x * 0.017 + 4, z * 0.017, 4);
        y += smooth(-46, -120, z) * (12 + 24 * rg);
        y += smooth(94, 126, x) * (9 + 20 * rg);
        y += smooth(-100, -127, x) * (10 + 20 * rg);
        y += smooth(108, 127, z) * (3 + 12 * rg);

        // قرية الجبل: سفح منتظم مقسّم إلى مدرجات زراعية
        const md = Math.hypot((x + 78) / 1.05, z + 74);
        const mk = 1 - smooth(34, 50, md);
        if (mk > 0) {
          const p = mountainPlane(x, z);
          const q = p / TERRACE;
          const f = q - Math.floor(q);
          const riser = smooth(0.78, 1, f);
          const ty = (Math.floor(q) + riser) * TERRACE;
          y = lerp(y, ty, mk);
          terr[k] = mk > 0.55 ? (f > 0.76 ? 1 : 0.5) : 0;
        }

        // مجرى الوادي
        const w = this.wd[k];
        if (w < 34) {
          const bed = wadiBed(z) + fbm(x * 0.11, z * 0.11, 2) * 0.55;
          const width = 6.5 + fbm(x * 0.02 + 9, z * 0.02, 2) * 3;
          y = lerp(bed, y, smooth(width, width + 13, w));
          if (w < 2.4) y -= 0.5 * (1 - smooth(0.7, 2.4, w));
        }

        for (const o of ZONES) {
          const d = Math.hypot(x - o.x, z - o.z);
          if (d < o.r1) y = lerp(o.h + fbm(x * 0.05, z * 0.05, 2) * 0.28, y, smooth(o.r0, o.r1, d));
        }
        h[k] = y;
      }
    }

    // الطرق: ارتفاع كل نقطة تحكم من التضاريس قبل الحفر، ثم تنعيم على طول المسار
    const road = new Float32Array(N * N);
    for (const r of ROADS) {
      const line = curve(r.p, 3);
      const ys = line.map(([x, z]) => {
        const md = Math.hypot((x + 78) / 1.05, z + 74);
        const base = this.height(x, z);
        return lerp(mountainPlane(x, z) - 0.6, base, smooth(38, 50, md));
      });
      for (let pass = 0; pass < 4; pass++)
        for (let i = 1; i < ys.length - 1; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
      if (r.ys)
        for (let i = 0; i < ys.length; i++) {
          const [a, b] = r.ys;
          if (a !== null) ys[i] = lerp(a, ys[i], smooth(1, 7, i));
          if (b !== null) ys[i] = lerp(b, ys[i], smooth(1, 7, ys.length - 1 - i));
        }
      const best = new Map<number, { d: number; y: number }>();
      this.stampLine(line, r.w + 3, (i, d, s, t) => {
        const b = best.get(i);
        if (!b || d < b.d) best.set(i, { d, y: lerp(ys[s], ys[s + 1], t) });
      });
      for (const [i, b] of best) {
        const m = 1 - smooth(r.w, r.w + 3, b.d);
        h[i] = lerp(h[i], b.y - 0.05, m);
        road[i] = Math.max(road[i], 1 - smooth(r.w * 0.75, r.w + 0.7, b.d));
        if (b.d < r.w + 1.4) terr[i] = 0;
      }
    }

    // منصات المباني
    for (const s of HOUSES) {
      const y = this.padHeight(s);
      const c = Math.cos(s.yaw * DEG);
      const n = Math.sin(s.yaw * DEG);
      const R = Math.max(s.w, s.d) / 2 + 6;
      for (let z = Math.floor(s.z - R); z <= s.z + R; z++)
        for (let x = Math.floor(s.x - R); x <= s.x + R; x++) {
          if (Math.abs(x) > HALF || Math.abs(z) > HALF) continue;
          const dx = x - s.x;
          const dz = z - s.z;
          const lx = Math.abs(dx * c - dz * n) - s.w / 2;
          const lz = Math.abs(dx * n + dz * c) - s.d / 2;
          const d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
          const k = (z + HALF) * N + x + HALF;
          h[k] = lerp(y, h[k], smooth(1.7, 4.2, d));
          this.ao[k] = Math.min(this.ao[k], lerp(120, 255, smooth(-0.3, 2.2, Math.max(lx, lz) < 0 ? -0.3 : d)));
          if (d < 1.6 && terr[k] > 0) terr[k] = 0;
        }
    }

    // خزان الماء (ماجل) في قرية الجبل
    this.dig(-60.5, -70.5, 5.2, 4, 2.1);

    // خامات السطح
    for (let j = 0; j < N; j++) {
      const z = j - HALF;
      for (let i = 0; i < N; i++) {
        const x = i - HALF;
        const k = j * N + i;
        const hx = h[j * N + Math.min(N - 1, i + 1)] - h[j * N + Math.max(0, i - 1)];
        const hz = h[Math.min(N - 1, j + 1) * N + i] - h[Math.max(0, j - 1) * N + i];
        const slope = Math.hypot(hx, hz) * 0.5;
        const nz = fbm(x * 0.07, z * 0.07, 3);
        const rock = terr[k] > 0 ? 0 : smooth(0.5, 0.95, slope + nz * 0.35 + smooth(18, 34, h[k]) * 0.3);
        let green = 0;
        for (const f of FIELDS) {
          const d = Math.max(Math.abs(x - f.x) - f.w / 2, Math.abs(z - f.z) - f.d / 2);
          green = Math.max(green, 1 - smooth(-0.4, 1.2, d));
        }
        if (terr[k] === 0.5) green = Math.max(green, 0.75 + nz * 0.5);
        const w = this.wd[k];
        if (w < 20) green = Math.max(green, smooth(4, 8, w) * smooth(18, 10, w) * sat(0.5 + nz * 1.6) * 0.85);
        green = Math.max(green, smooth(0.18, 0.45, nz) * 0.42 * (1 - rock));
        const bed = w < 14 ? 1 - smooth(5.5, 9, w) : 0;
        const wall = terr[k] === 1 && slope > 0.6 ? 1 : 0;
        const s = this.splat;
        s[k * 4] = rock * 255;
        s[k * 4 + 1] = sat(green) * (1 - road[k]) * (1 - bed) * 255;
        s[k * 4 + 2] = Math.max(road[k], bed) * 255;
        s[k * 4 + 3] = wall * 255;
      }
    }
  }

  /** حفرة مستطيلة بدرج جانبي. */
  private dig(cx: number, cz: number, w: number, d: number, depth: number) {
    const y = this.height(cx, cz);
    for (let z = Math.floor(cz - d - 3); z <= cz + d + 3; z++)
      for (let x = Math.floor(cx - w - 3); x <= cx + w + 3; x++) {
        const o = Math.max(Math.abs(x - cx) - w, Math.abs(z - cz) - d);
        const k = (z + HALF) * N + x + HALF;
        if (o > 0) this.h[k] = lerp(y, this.h[k], smooth(0, 3, o));
        else {
          const ramp = smooth(cx - w, cx + w * 0.55, x);
          this.h[k] = y - depth * ramp;
        }
      }
  }

  padHeight(s: { x: number; z: number }): number {
    let y = 0;
    let n = 0;
    for (let dz = -3; dz <= 3; dz += 3)
      for (let dx = -3; dx <= 3; dx += 3) {
        y += this.height(s.x + dx, s.z + dz);
        n++;
      }
    return y / n;
  }

  height(x: number, z: number): number {
    const gx = clamp(x + HALF, 0, N - 1.001);
    const gz = clamp(z + HALF, 0, N - 1.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const k = j * N + i;
    const h = this.h;
    if (fx + fz < 1) return h[k] + (h[k + 1] - h[k]) * fx + (h[k + N] - h[k]) * fz;
    const d = h[k + N + 1];
    return d + (h[k + N] - d) * (1 - fx) + (h[k + 1] - d) * (1 - fz);
  }

  normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const e = 0.6;
    return out
      .set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e))
      .normalize();
  }

  waterY(z: number): number {
    return wadiBed(z) - 0.16;
  }

  wadiDist(x: number, z: number): number {
    const i = Math.round(clamp(x + HALF, 0, N - 1));
    const j = Math.round(clamp(z + HALF, 0, N - 1));
    return this.wd[j * N + i];
  }

  splatAt(x: number, z: number, c: 0 | 1 | 2 | 3): number {
    const i = Math.round(clamp(x + HALF, 0, N - 1));
    const j = Math.round(clamp(z + HALF, 0, N - 1));
    return this.splat[(j * N + i) * 4 + c] / 255;
  }

  kind(x: number, z: number): Surface {
    if (this.wadiDist(x, z) < 1.8 && this.height(x, z) < this.waterY(z) + 0.02) return "water";
    if (this.splatAt(x, z, 2) > 0.5) return "gravel";
    if (this.splatAt(x, z, 0) > 0.5) return "rock";
    if (this.splatAt(x, z, 1) > 0.5) return "grass";
    return "soil";
  }

  /** مسار شعاع على التضاريس؛ يعيد المسافة أو -1. */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
    let t = 0;
    let prev = 0;
    for (let i = 0; i < 400 && t < max; i++) {
      const c = oy + dy * t - this.height(ox + dx * t, oz + dz * t);
      if (c < 0) {
        let a = prev;
        let b = t;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          if (oy + dy * m - this.height(ox + dx * m, oz + dz * m) < 0) b = m;
          else a = m;
        }
        return b;
      }
      prev = t;
      t += clamp(c * 0.55, 0.35, 5);
    }
    return -1;
  }

  // ------------------------------------------------------------------ العرض

  private material(mats: Materials): THREE.Material {
    const lab = mats.lab;
    const low = mats.tier === "low";
    const names = ["soil", "rock", "grass", "gravel", "rubble"] as const;
    const t = Object.fromEntries(names.map((n) => [n, lab.get(n)]));
    const m = low
      ? new THREE.MeshLambertMaterial({ vertexColors: true })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    m.name = "terrain";
    m.shadowSide = THREE.DoubleSide;
    m.onBeforeCompile = (s) => {
      s.uniforms.tSoil = { value: t.soil.map };
      s.uniforms.tRock = { value: t.rock.map };
      s.uniforms.tGrass = { value: t.grass.map };
      s.uniforms.tGravel = { value: t.gravel.map };
      s.uniforms.tRubble = { value: t.rubble.map };
      if (!low) {
        s.uniforms.nSoil = { value: t.gravel.normal };
        s.uniforms.nRock = { value: t.rock.normal };
      }
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 splat;\nvarying vec4 vSplat;\nvarying vec3 vWPos;\nvarying vec3 vWNor;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n vSplat = splat; vWPos = position; vWNor = normal;");
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec4 vSplat; varying vec3 vWPos; varying vec3 vWNor;
          uniform sampler2D tSoil, tRock, tGrass, tGravel, tRubble;
          ${low ? "" : "uniform sampler2D nSoil, nRock;"}
          vec3 sideTex( sampler2D t, float s ) {
            vec2 w = vWNor.xz * vWNor.xz + 0.0001;
            w /= w.x + w.y;
            return texture2D( t, vWPos.zy * s ).rgb * w.x + texture2D( t, vWPos.xy * s ).rgb * w.y;
          }
          float edgeMix( float w, float l ) { return smoothstep( 0.32, 0.68, w + ( l - 0.3 ) * 0.55 ); }`,
        )
        .replace(
          "#include <map_fragment>",
          `
          vec2 q = vWPos.xz;
          float macro = texture2D( tSoil, q * 0.017 ).g;
          vec3 cSoil = texture2D( tSoil, q * 0.31 ).rgb;
          ${low ? "" : "cSoil = mix( cSoil, texture2D( tSoil, mat2( 0.8, 0.6, -0.6, 0.8 ) * q * 0.097 ).rgb * 1.06, 0.55 );"}
          vec3 cGrass = texture2D( tGrass, q * 0.36 ).rgb;
          vec3 cGravel = texture2D( tGravel, q * 0.29 ).rgb;
          vec3 cRock = ${low ? "texture2D( tRock, vec2( q.x + q.y, vWPos.y ) * 0.17 ).rgb" : "mix( sideTex( tRock, 0.19 ), sideTex( tRock, 0.047 ), 0.5 )"};
          vec3 g = cSoil;
          g = mix( g, cGrass, edgeMix( vSplat.g, cGrass.g ) );
          g = mix( g, cGravel, edgeMix( vSplat.b, cGravel.g ) );
          g = mix( g, cRock, edgeMix( vSplat.r, cRock.g ) );
          ${low ? "" : "if ( vSplat.a > 0.02 )"} g = mix( g, ${low ? "cRock" : "sideTex( tRubble, 0.42 )"}, smoothstep( 0.25, 0.6, vSplat.a ) );
          g *= 0.72 + macro * 0.85;
          diffuseColor.rgb *= g;`,
        );
      if (!low)
        s.fragmentShader = s.fragmentShader.replace(
          "#include <normal_fragment_maps>",
          `
          vec2 dn = texture2D( nSoil, vWPos.xz * 0.29 ).xy * 2.0 - 1.0;
          vec2 dr = texture2D( nRock, vec2( dot( vWPos.xz, vec2( 0.7, 0.7 ) ), vWPos.y ) * 0.16 ).xy * 2.0 - 1.0;
          float flat_ = smoothstep( 0.55, 0.85, vWNor.y );
          vec3 wn = normalize( vWNor );
          wn += vec3( dn.x, 0.0, - dn.y ) * 0.8 * flat_ * ( 0.35 + vSplat.b * 0.65 );
          wn += vec3( dr.x * 0.7, dr.y, dr.x * 0.7 ) * ( 1.0 - flat_ );
          normal = normalize( ( viewMatrix * vec4( wn, 0.0 ) ).xyz );`,
        );
    };
    m.customProgramCacheKey = () => (low ? "terrain-low" : "terrain");
    return m;
  }

  build(mats: Materials) {
    const { h, splat } = this;
    this.mat = this.material(mats);
    const nor = new Int8Array(N * N * 4);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        const hx = h[j * N + Math.max(0, i - 1)] - h[j * N + Math.min(N - 1, i + 1)];
        const hz = h[Math.max(0, j - 1) * N + i] - h[Math.min(N - 1, j + 1) * N + i];
        const l = 127 / Math.hypot(hx, 2, hz);
        nor[k * 4] = hx * l;
        nor[k * 4 + 1] = 2 * l;
        nor[k * 4 + 2] = hz * l;
      }

    // فهارس مشتركة بين كل القطع: دقة كاملة ونصف دقة، مع تنورة تخفي الشقوق
    const S = CH + 1;
    const ring: number[] = [];
    for (let i = 0; i < CH; i++) ring.push(i);
    for (let j = 0; j < CH; j++) ring.push(j * S + CH);
    for (let i = CH; i > 0; i--) ring.push(CH * S + i);
    for (let j = CH; j > 0; j--) ring.push(j * S);
    const makeIndex = (st: number) => {
      const a: number[] = [];
      for (let j = 0; j < CH; j += st)
        for (let i = 0; i < CH; i += st) {
          const p = j * S + i;
          const q = p + st;
          const r = p + st * S;
          a.push(p, r, q, q, r, r + st);
        }
      const L = ring.length;
      for (let i = 0; i < L; i += st) {
        const u = ring[i];
        const v = ring[(i + st) % L];
        const su = S * S + i;
        const sv = S * S + ((i + st) % L);
        a.push(u, v, su, v, sv, su);
      }
      return new THREE.BufferAttribute(new Uint16Array(a), 1);
    };
    const full = makeIndex(1);
    const half = makeIndex(2);

    const nc = (N - 1) / CH;
    for (let cz = 0; cz < nc; cz++)
      for (let cx = 0; cx < nc; cx++) {
        const total = S * S + ring.length;
        const pos = new Float32Array(total * 3);
        const nn = new Int8Array(total * 4);
        const sp = new Uint8Array(total * 4);
        const co = new Uint8Array(total * 4);
        const put = (dst: number, local: number, drop: number) => {
          const i = (local % S) + cx * CH;
          const j = Math.floor(local / S) + cz * CH;
          const k = j * N + i;
          pos[dst * 3] = i - HALF;
          pos[dst * 3 + 1] = h[k] - drop;
          pos[dst * 3 + 2] = j - HALF;
          for (let c = 0; c < 4; c++) {
            nn[dst * 4 + c] = nor[k * 4 + c];
            sp[dst * 4 + c] = splat[k * 4 + c];
          }
          const mx = i - HALF;
          const mz = j - HALF;
          const v = 0.84 + 0.24 * fbm(mx * 0.021 + 3, mz * 0.021, 3) + 0.1 * noise2(mx * 0.17, mz * 0.17);
          const hue = 0.07 * noise2(mx * 0.013 - 7, mz * 0.013);
          co[dst * 4] = sat(v + hue) * 255;
          co[dst * 4 + 1] = sat(v) * 255;
          co[dst * 4 + 2] = sat(v - hue) * 255;
          co[dst * 4 + 3] = this.ao[k];
        };
        for (let v = 0; v < S * S; v++) put(v, v, 0);
        const edge = cx === 0 || cz === 0 || cx === nc - 1 || cz === nc - 1;
        for (let v = 0; v < ring.length; v++) put(S * S + v, ring[v], edge ? 14 : 1.6);
        const attrs = {
          position: new THREE.BufferAttribute(pos, 3),
          normal: new THREE.BufferAttribute(nn, 4, true),
          splat: new THREE.BufferAttribute(sp, 4, true),
          color: new THREE.BufferAttribute(co, 4, true),
        };
        const mk = (index: THREE.BufferAttribute) => {
          const g = new THREE.BufferGeometry();
          for (const [n, a] of Object.entries(attrs)) g.setAttribute(n, a);
          g.setIndex(index);
          g.computeBoundingSphere();
          const m = new THREE.Mesh(g, this.mat!);
          m.receiveShadow = true;
          m.castShadow = true;
          m.matrixAutoUpdate = false;
          this.group.add(m);
          return m;
        };
        this.chunks.push({
          near: mk(full),
          far: mk(half),
          x: (cx + 0.5) * CH - HALF,
          z: (cz + 0.5) * CH - HALF,
        });
      }
    this.group.matrixAutoUpdate = false;
  }

  retier(mats: Materials) {
    const old = this.mat;
    this.mat = this.material(mats);
    for (const c of this.chunks) c.near.material = c.far.material = this.mat;
    old?.dispose();
  }

  lod(x: number, z: number, tier: Tier) {
    const r = tier === "high" ? 90 : tier === "medium" ? 62 : 40;
    for (const c of this.chunks) {
      const near = Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) < r;
      c.near.visible = near;
      c.far.visible = !near;
    }
  }

  /** سلاسل جبال بعيدة تحيط بالخريطة. */
  farMountains(mats: Materials): THREE.Mesh {
    const A = 168;
    const R = 24;
    const pos = new Float32Array((A + 1) * (R + 1) * 3);
    const uv = new Float32Array((A + 1) * (R + 1) * 2);
    const col = new Uint8Array((A + 1) * (R + 1) * 4);
    const idx: number[] = [];
    for (let j = 0; j <= R; j++) {
      const r = 116 + 900 * Math.pow(j / R, 1.7);
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const k = j * (A + 1) + i;
        const inside = Math.max(Math.abs(x), Math.abs(z)) < 126;
        const ax = Math.cos(a) * 2.6;
        const az = Math.sin(a) * 2.6;
        const big = ridged(ax + r * 0.0021, az - r * 0.0016, 5);
        const south = smooth(-0.2, 0.9, Math.sin(a));
        const y = inside ? -22 : 7 + smooth(118, 520, r) * (52 + 205 * big) * lerp(1, 0.55, south) + ridged(x * 0.012, z * 0.012, 3) * 14 * smooth(118, 180, r);
        pos.set([x, y, z], k * 3);
        uv.set([(i / A) * 24, y * 0.011], k * 2);
        const t = 0.5 + 0.42 * big + 0.12 * Math.sin(y * 0.16 + big * 5);
        col.set([sat(t) * 226, sat(t) * 196, sat(t) * 176, 255], k * 4);
      }
    }
    for (let j = 0; j < R; j++)
      for (let i = 0; i < A; i++) {
        const a = j * (A + 1) + i;
        const b = a + A + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.BufferAttribute(col, 4, true));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mats.get("ridge"));
    m.userData.m = "ridge";
    m.matrixAutoUpdate = false;
    return m;
  }

  /** ارتفاعات وخامات للخريطة المصغرة. */
  sample(x: number, z: number): [number, number, number] {
    const s = (c: 0 | 1 | 2 | 3) => this.splatAt(x, z, c);
    const e = this.height(x + 1, z) - this.height(x - 1, z) + (this.height(x, z + 1) - this.height(x, z - 1)) * 0.6;
    const l = clamp(1 - e * 0.22, 0.55, 1.4);
    let c: [number, number, number] = [150, 121, 88];
    const mix = (o: [number, number, number], t: number) => {
      c = [lerp(c[0], o[0], t), lerp(c[1], o[1], t), lerp(c[2], o[2], t)];
    };
    mix([104, 116, 66], s(1));
    mix([196, 176, 142], s(2));
    mix([110, 90, 72], s(0));
    mix([92, 76, 60], s(3) * 0.8);
    return [c[0] * l, c[1] * l, c[2] * l];
  }
}
