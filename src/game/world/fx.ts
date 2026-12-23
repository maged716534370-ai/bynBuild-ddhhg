import * as THREE from "three";
import { Rng, TAU, damp } from "../core/math";
import type { Materials, Tier } from "../render/materials";
import { AIR_GLSL, ENV, envUniforms } from "../render/patch";
import type { Collision, Surface } from "./collision";
import type { Banner } from "./props";

const CAP = 420;
/** حقول كل جسيم: موضع، سرعة، عمر، أحجام، لون، دوران، شكل، جاذبية، مقاومة */
const F = 19;

interface Emit {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  s0: number;
  s1: number;
  col: readonly [number, number, number];
  a: number;
  cell: number;
  add?: number;
  g?: number;
  drag?: number;
  spin?: number;
}

const DUST: Record<Surface, readonly [number, number, number]> = {
  soil: [0.42, 0.3, 0.19],
  gravel: [0.44, 0.37, 0.28],
  rock: [0.36, 0.29, 0.23],
  grass: [0.27, 0.27, 0.13],
  stone: [0.4, 0.35, 0.29],
  mud: [0.47, 0.33, 0.21],
  plaster: [0.72, 0.68, 0.6],
  wood: [0.3, 0.19, 0.11],
  metal: [0.3, 0.3, 0.3],
  cloth: [0.38, 0.3, 0.22],
  water: [0.55, 0.65, 0.7],
};

/** كل المؤثرات المرئية: جسيمات، خطوط رصاص، آثار إصابة، فوارغ، مطر، طيور ورايات. */
export class Fx {
  readonly group = new THREE.Group();
  private rng = new Rng(Date.now() & 0xffff);

  // جسيمات
  private n = 0;
  private f = new Float32Array(CAP * F);
  private pPos: THREE.InstancedBufferAttribute;
  private pCol: THREE.InstancedBufferAttribute;
  private pMisc: THREE.InstancedBufferAttribute;
  private pGeo: THREE.InstancedBufferGeometry;

  // أشعة
  private beams: { t: number; life: number; w: number; a: number; d: Float32Array }[] = [];
  private bGeo: THREE.InstancedBufferGeometry;
  private bA: THREE.InstancedBufferAttribute;
  private bB: THREE.InstancedBufferAttribute;
  private bC: THREE.InstancedBufferAttribute;

  private decals: THREE.InstancedMesh;
  private dNext = 0;
  private shells: THREE.InstancedMesh;
  private sh: { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; t: number; floor: number }[] = [];
  private sNext = 0;

  readonly rain: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private birds: THREE.InstancedMesh;
  readonly flashLight = new THREE.PointLight(0xffb060, 0, 13, 1.8);
  private smokeT = 0;
  private dustT = 0;
  tier: Tier = "medium";

  constructor(
    mats: Materials,
    private col: Collision,
    top: THREE.DataTexture,
    banners: Banner[],
    private smoke: { x: number; y: number; z: number }[],
  ) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const inst = (g: THREE.InstancedBufferGeometry, name: string, cap: number, size: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    const base = () => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = quad.index;
      g.setAttribute("position", quad.attributes.position);
      g.setAttribute("uv", quad.attributes.uv);
      g.instanceCount = 0;
      return g;
    };

    const g = (this.pGeo = base());
    this.pPos = inst(g, "iPos", CAP, 4);
    this.pCol = inst(g, "iCol", CAP, 4);
    this.pMisc = inst(g, "iMisc", CAP, 3);
    const pm = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { ...envUniforms(), tS: { value: mats.spriteTex } },
        vertexShader: /* glsl */ `
          attribute vec4 iPos; attribute vec4 iCol; attribute vec3 iMisc;
          varying vec2 vUv; varying vec4 vC; varying float vAdd; varying vec3 vR;
          void main() {
            float c = cos( iMisc.x ), s = sin( iMisc.x );
            vec2 q = mat2( c, s, - s, c ) * position.xy * iPos.w;
            vec4 mv = viewMatrix * vec4( iPos.xyz, 1.0 );
            mv.xy += q;
            vUv = vec2( ( uv.x * 0.98 + 0.01 + iMisc.y ) * 0.25, uv.y );
            vC = iCol; vAdd = iMisc.z; vR = iPos.xyz - cameraPosition;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          ${AIR_GLSL}
          uniform sampler2D tS;
          varying vec2 vUv; varying vec4 vC; varying float vAdd; varying vec3 vR;
          void main() {
            float a = texture2D( tS, vUv ).a * vC.a;
            if ( a < 0.004 ) discard;
            vec3 lit = vC.rgb * mix( uEnvD.z * 1.25, 1.0, vAdd );
            gl_FragColor = vec4( mix( applyAir( lit, vR ), lit, vAdd ), 1.0 );
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor = vec4( gl_FragColor.rgb * a, a * ( 1.0 - vAdd ) );
          }`,
      }),
    );
    pm.frustumCulled = false;
    pm.renderOrder = 30;
    this.group.add(pm);

    const b = (this.bGeo = base());
    this.bA = inst(b, "iA", 48, 4);
    this.bB = inst(b, "iB", 48, 4);
    this.bC = inst(b, "iC", 48, 3);
    const bm = new THREE.Mesh(
      b,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec4 iA; attribute vec4 iB; attribute vec3 iC;
          varying vec2 vUv; varying vec4 vC;
          void main() {
            vec3 d = iB.xyz - iA.xyz;
            vec3 p = mix( iA.xyz, iB.xyz, uv.x );
            vec3 s = normalize( cross( d, p - cameraPosition ) );
            float w = iA.w * ( 1.0 + distance( p, cameraPosition ) * 0.045 );
            vUv = uv; vC = vec4( iC, iB.w );
            gl_Position = projectionMatrix * viewMatrix * vec4( p + s * ( uv.y - 0.5 ) * w, 1.0 );
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; varying vec4 vC;
          void main() {
            float e = 1.0 - abs( vUv.y - 0.5 ) * 2.0;
            gl_FragColor = vec4( vC.rgb, vC.a * e * e );
          }`,
      }),
    );
    bm.frustumCulled = false;
    bm.renderOrder = 31;
    this.group.add(bm);

    // ثقوب الرصاص
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(8,6,5,1)");
    gr.addColorStop(0.24, "rgba(20,15,12,0.95)");
    gr.addColorStop(0.34, "rgba(150,132,110,0.6)");
    gr.addColorStop(1, "rgba(120,100,80,0)");
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    this.decals = new THREE.InstancedMesh(
      quad,
      new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
      90,
    );
    this.decals.frustumCulled = false;
    this.decals.count = 0;
    this.group.add(this.decals);

    this.shells = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.035, 6),
      new THREE.MeshStandardMaterial({ color: 0xc79a45, roughness: 0.4, metalness: 0.4 }),
      26,
    );
    this.shells.frustumCulled = false;
    this.shells.count = 0;
    this.group.add(this.shells);

    // المطر: قطرات تتوقف عند الأسقف باستخدام خريطة ارتفاع علوية
    const rg = base();
    const seeds = new Float32Array(2600 * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = this.rng.next();
    rg.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
    this.rain = new THREE.Mesh(
      rg,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...envUniforms(), tTop: { value: top }, uAmt: { value: 0 } },
        vertexShader: /* glsl */ `
          #include <common>
          attribute vec4 seed; uniform sampler2D tTop; uniform float uAmt;
          varying float vA;
          void main() {
            vec3 box = vec3( 30.0, 17.0, 30.0 );
            vec3 vel = vec3( 1.2 + uEnvD.y * 3.4, - 18.0, uEnvD.y * 1.3 );
            vec3 p = mod( seed.xyz * box + vel * uEnvD.x - cameraPosition + box * 0.5, box ) - box * 0.5 + cameraPosition;
            p.y += 3.0;
            float top = texture2D( tTop, ( p.xz + 128.0 ) / 256.0 ).r;
            vec3 dir = normalize( vel );
            vec3 s = normalize( cross( dir, p - cameraPosition ) );
            vec3 w = p - dir * position.y * ( 0.45 + seed.w * 0.4 ) + s * position.x * 0.013;
            vA = ( 0.16 + 0.16 * seed.w ) * smoothstep( 15.0, 6.0, distance( p, cameraPosition ) + 0.0 );
            gl_Position = ( p.y > top + 0.05 && seed.w < uAmt ) ? projectionMatrix * viewMatrix * vec4( w, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          varying float vA;
          void main() { gl_FragColor = vec4( uEnvA.rgb * 1.35 + 0.08, vA ); 
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.renderOrder = 32;
    this.group.add(this.rain);

    // سرب طيور
    const wing = new THREE.BufferGeometry();
    wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.16, 0, 0, -0.16, 0.62, 0, -0.05, 0, 0, -0.16, 0, 0, 0.16, -0.62, 0, -0.05], 3));
    const bmat = new THREE.MeshBasicMaterial({ color: 0x241d1a, side: THREE.DoubleSide });
    bmat.onBeforeCompile = (s) => {
      s.uniforms.uEnvD = { value: ENV.d };
      s.vertexShader = s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        transformed.y += abs( position.x ) * ( 0.25 + 0.75 * sin( uEnvD.x * 7.0 + instanceMatrix[3].x * 3.0 ) * step( 0.0, sin( uEnvD.x * 0.7 + instanceMatrix[3].z ) + 0.3 ) );`,
      );
    };
    this.birds = new THREE.InstancedMesh(wing, bmat, 11);
    this.birds.frustumCulled = false;
    this.group.add(this.birds);

    // رايات العصابة
    const fc = document.createElement("canvas");
    fc.width = 192;
    fc.height = 128;
    const fx = fc.getContext("2d")!;
    // راية خيالية مشقوقة الطرف: خطوط متعرجة عمودية بلون الجمر على رماد داكن
    fx.clearRect(0, 0, 192, 128);
    fx.beginPath();
    fx.moveTo(0, 0);
    fx.lineTo(192, 0);
    fx.lineTo(140, 64);
    fx.lineTo(192, 128);
    fx.lineTo(0, 128);
    fx.closePath();
    fx.fillStyle = "#4d463f";
    fx.fill();
    fx.save();
    fx.clip();
    fx.lineWidth = 11;
    for (const [x, c] of [[30, "#c8662a"], [62, "#8f8779"], [94, "#c8662a"]] as const) {
      fx.strokeStyle = c;
      fx.beginPath();
      for (let y = -16; y <= 144; y += 16) fx.lineTo(x + ((y / 16) % 2 ? 11 : -11), y);
      fx.stroke();
    }
    fx.restore();
    const ft = new THREE.CanvasTexture(fc);
    ft.colorSpace = THREE.SRGBColorSpace;
    const fm = new THREE.MeshLambertMaterial({ map: ft, side: THREE.DoubleSide, alphaTest: 0.5 });
    fm.onBeforeCompile = (s) => {
      s.uniforms.uEnvD = { value: ENV.d };
      s.vertexShader = s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float fw = position.x / 1.9;
        transformed.z += sin( position.x * 3.4 - uEnvD.x * ( 3.5 + uEnvD.y * 5.0 ) + instanceMatrix[3].x ) * 0.17 * fw * ( 0.5 + uEnvD.y );
        transformed.y -= fw * fw * 0.32 * ( 1.0 - min( uEnvD.y, 1.0 ) * 0.7 );`,
      );
    };
    const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 1.15, 10, 3).translate(0.95, 3.2, 0), fm, banners.length);
    const m = new THREE.Matrix4();
    banners.forEach((q, i) => flags.setMatrixAt(i, m.makeRotationY(q.yaw).setPosition(q.x, q.y, q.z)));
    flags.castShadow = true;
    flags.frustumCulled = false;
    this.group.add(flags, this.flashLight);
  }

  emit(e: Emit) {
    const cap = this.tier === "low" ? 170 : CAP;
    if (this.n >= cap) return;
    this.f.set(
      [e.x, e.y, e.z, e.vx ?? 0, e.vy ?? 0, e.vz ?? 0, 0, e.life, e.s0, e.s1, e.col[0], e.col[1], e.col[2], e.a, this.rng.range(0, TAU), e.spin ?? 0, e.cell + (e.add ? 10 : 0), e.g ?? 0, e.drag ?? 0],
      this.n++ * F,
    );
  }

  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, a: number, life: number, r = 1, g = 0.75, b = 0.4) {
    if (this.beams.length >= 48) this.beams.shift();
    this.beams.push({ t: 0, life, w, a, d: new Float32Array([ax, ay, az, bx, by, bz, r, g, b]) });
  }

  muzzle(x: number, y: number, z: number, dx: number, dy: number, dz: number, k = 1) {
    this.emit({ x: x + dx * 0.12, y: y + dy * 0.12, z: z + dz * 0.12, life: 0.05, s0: 0.42 * k, s1: 0.62 * k, col: [6, 3.4, 1.3], a: 1, cell: 2, add: 1 });
    this.emit({ x: x + dx * 0.1, y: y + dy * 0.1, z: z + dz * 0.1, life: 0.07, s0: 0.7 * k, s1: 1.2 * k, col: [2, 0.9, 0.3], a: 0.5, cell: 1, add: 1 });
    for (let i = 0; i < 2; i++)
      this.emit({ x: x + dx * 0.2, y: y + dy * 0.2, z: z + dz * 0.2, vx: dx * 1.6 + this.rng.range(-0.3, 0.3), vy: dy * 1.6 + 0.35, vz: dz * 1.6 + this.rng.range(-0.3, 0.3), life: 0.6, s0: 0.12, s1: 0.65 * k, col: [0.5, 0.48, 0.45], a: 0.2, cell: 0, drag: 3, spin: 1 });
    this.flashLight.position.set(x, y, z);
    this.flashLight.intensity = 16 * k;
  }

  impact(x: number, y: number, z: number, nx: number, ny: number, nz: number, kind: Surface, decal = true) {
    const r = this.rng;
    const c = DUST[kind];
    const n = this.tier === "low" ? 2 : 4;
    for (let i = 0; i < n; i++)
      this.emit({ x, y, z, vx: nx * r.range(0.6, 2) + r.range(-0.6, 0.6), vy: ny * 1.4 + r.range(0, 1.1), vz: nz * r.range(0.6, 2) + r.range(-0.6, 0.6), life: r.range(0.45, 0.95), s0: 0.09, s1: r.range(0.4, 0.75), col: c, a: 0.5, cell: 0, drag: 3.2, g: 0.6, spin: r.range(-2, 2) });
    if (kind === "metal" || kind === "stone" || kind === "rock")
      for (let i = 0; i < 4; i++)
        this.emit({ x, y, z, vx: nx * 3 + r.range(-2.4, 2.4), vy: ny * 3 + r.range(0, 2.6), vz: nz * 3 + r.range(-2.4, 2.4), life: r.range(0.15, 0.35), s0: 0.05, s1: 0.02, col: [5, 2.8, 1], a: 1, cell: 1, add: 1, g: 9 });
    if (kind === "water") return;
    if (decal) {
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(nx, ny, nz), new THREE.Vector3(), Math.abs(ny) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
      const s = 0.1 + r.next() * 0.05;
      m.scale(new THREE.Vector3(s, s, s)).setPosition(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006);
      this.decals.setMatrixAt(this.dNext, m);
      this.dNext = (this.dNext + 1) % 90;
      this.decals.count = Math.max(this.decals.count, this.dNext === 0 ? 90 : this.dNext);
      this.decals.instanceMatrix.needsUpdate = true;
    }
  }

  /** إصابة شخصية: غبار قماش خفيف دون مشاهد دموية. */
  hitCloth(x: number, y: number, z: number, head: boolean) {
    const r = this.rng;
    for (let i = 0; i < 3; i++)
      this.emit({ x, y, z, vx: r.range(-1, 1), vy: r.range(0.1, 1.2), vz: r.range(-1, 1), life: 0.4, s0: 0.1, s1: head ? 0.5 : 0.4, col: head ? [0.55, 0.42, 0.3] : [0.34, 0.24, 0.2], a: 0.55, cell: 0, drag: 4, spin: 2 });
  }

  puff(x: number, y: number, z: number, kind: Surface, k = 1) {
    if (kind === "water") {
      for (let i = 0; i < 3; i++)
        this.emit({ x, y: y + 0.05, z, vx: this.rng.range(-0.9, 0.9), vy: this.rng.range(1, 2), vz: this.rng.range(-0.9, 0.9), life: 0.4, s0: 0.05, s1: 0.1, col: [0.8, 0.9, 1], a: 0.6, cell: 1, g: 8 });
      return;
    }
    if (kind !== "soil" && kind !== "gravel" && kind !== "mud" && k < 2) return;
    if (ENV.c[3] > 0.5) return;
    this.emit({ x, y: y + 0.06, z, vx: this.rng.range(-0.2, 0.2), vy: 0.25, vz: this.rng.range(-0.2, 0.2), life: 0.9, s0: 0.12, s1: 0.55 * k, col: DUST[kind], a: 0.2, cell: 0, drag: 2, spin: 0.6 });
  }

  shell(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number) {
    this.sh[this.sNext] = { x, y, z, vx, vy, vz, r: this.rng.range(0, 6), t: 0, floor };
    this.sNext = (this.sNext + 1) % 26;
  }

  sparkle(x: number, y: number, z: number, col: readonly [number, number, number]) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      this.emit({ x, y, z, vx: Math.cos(a) * 1.5, vy: this.rng.range(0.6, 2.4), vz: Math.sin(a) * 1.5, life: 0.75, s0: 0.12, s1: 0.02, col, a: 1, cell: 1, add: 1, g: 3 });
    }
  }

  update(dt: number, cam: THREE.Vector3, px: number, py: number, pz: number, rain: number, dust: number, indoors: boolean) {
    const f = this.f;
    const P = this.pPos.array as Float32Array;
    const C = this.pCol.array as Float32Array;
    const M = this.pMisc.array as Float32Array;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * F;
      const t = f[o + 6] + dt;
      const L = f[o + 7];
      if (t >= L) continue;
      const k = Math.exp(-f[o + 18] * dt);
      const vx = f[o + 3] * k;
      const vy = f[o + 4] * k - f[o + 17] * dt;
      const vz = f[o + 5] * k;
      const q = w * F;
      if (q !== o) f.copyWithin(q, o, o + F);
      f[q + 3] = vx;
      f[q + 4] = vy;
      f[q + 5] = vz;
      f[q] += vx * dt;
      f[q + 1] += vy * dt;
      f[q + 2] += vz * dt;
      f[q + 6] = t;
      f[q + 14] += f[q + 15] * dt;
      const a = t / L;
      const cell = f[q + 16];
      const add = cell >= 10;
      P[w * 4] = f[q];
      P[w * 4 + 1] = f[q + 1];
      P[w * 4 + 2] = f[q + 2];
      P[w * 4 + 3] = f[q + 8] + (f[q + 9] - f[q + 8]) * (add ? a : Math.sqrt(a));
      C[w * 4] = f[q + 10];
      C[w * 4 + 1] = f[q + 11];
      C[w * 4 + 2] = f[q + 12];
      C[w * 4 + 3] = f[q + 13] * (add ? 1 - a * a : Math.min(1, a * 8) * (1 - a));
      M[w * 3] = f[q + 14];
      M[w * 3 + 1] = add ? cell - 10 : cell;
      M[w * 3 + 2] = add ? 1 : 0;
      w++;
    }
    this.n = w;
    this.pGeo.instanceCount = w;
    this.pPos.needsUpdate = this.pCol.needsUpdate = this.pMisc.needsUpdate = true;

    this.beams = this.beams.filter((b) => (b.t += dt) < b.life);
    this.beams.forEach((b, i) => {
      const k = 1 - b.t / b.life;
      this.bA.setXYZW(i, b.d[0], b.d[1], b.d[2], b.w);
      this.bB.setXYZW(i, b.d[3], b.d[4], b.d[5], b.a * k);
      this.bC.setXYZ(i, b.d[6], b.d[7], b.d[8]);
    });
    this.bGeo.instanceCount = this.beams.length;
    this.bA.needsUpdate = this.bB.needsUpdate = this.bC.needsUpdate = true;

    if (this.sh.length) {
      const m = new THREE.Matrix4();
      const e = new THREE.Euler();
      this.sh.forEach((s, i) => {
        s.t += dt;
        if (s.t < 2.2) {
          s.vy -= 13 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.z += s.vz * dt;
          s.r += dt * 16 * Math.min(1, Math.abs(s.vy));
          if (s.y < s.floor + 0.012) {
            s.y = s.floor + 0.012;
            s.vy *= -0.32;
            s.vx *= 0.5;
            s.vz *= 0.5;
          }
        }
        m.makeRotationFromEuler(e.set(s.r, s.r * 0.6, Math.PI / 2));
        if (s.t > 7) m.scale(new THREE.Vector3(0, 0, 0));
        this.shells.setMatrixAt(i, m.setPosition(s.x, s.y, s.z));
      });
      this.shells.count = this.sh.length;
      this.shells.instanceMatrix.needsUpdate = true;
    }

    this.flashLight.intensity = damp(this.flashLight.intensity, 0, 26, dt);
    if (this.flashLight.intensity < 0.05) this.flashLight.intensity = 0;

    // المطر ورذاذه
    this.rain.visible = rain > 0.02;
    if (this.rain.visible) {
      this.rain.geometry.instanceCount = this.tier === "low" ? 700 : this.tier === "medium" ? 1500 : 2600;
      this.rain.material.uniforms.uAmt.value = rain;
      if (!indoors && this.rng.chance(dt * 40 * rain)) {
        const x = px + this.rng.range(-6, 6);
        const z = pz + this.rng.range(-6, 6);
        const s = this.col.support(x, z, py + 2.4, 0.02);
        this.emit({ x, y: s.y + 0.03, z, vy: 0.7, life: 0.22, s0: 0.04, s1: 0.16, col: [0.9, 1, 1.1], a: 0.35, cell: 1 });
      }
    }

    // غبار العاصفة ودخان البيوت والمشاعل
    this.dustT -= dt;
    if (dust > 0.1 && this.dustT < 0) {
      this.dustT = this.tier === "low" ? 0.4 : 0.16;
      const x = cam.x + this.rng.range(-24, 6);
      const z = cam.z + this.rng.range(-15, 15);
      this.emit({ x, y: this.col.terrain.height(x, z) + this.rng.range(0, 3.5), z, vx: this.rng.range(6, 11), vy: this.rng.range(-0.1, 0.5), vz: this.rng.range(1, 3), life: 2.8, s0: 3, s1: 7.5, col: [0.66, 0.44, 0.25], a: 0.17 * dust, cell: 0, spin: 0.3 });
    }
    this.smokeT -= dt;
    if (this.smokeT < 0) {
      this.smokeT = 0.28;
      for (const s of this.smoke) {
        if (Math.hypot(s.x - cam.x, s.z - cam.z) > 95 || !this.rng.chance(0.6)) continue;
        this.emit({ x: s.x, y: s.y, z: s.z, vx: 0.25 + ENV.d[1] * 0.7, vy: this.rng.range(0.7, 1.1), vz: 0.15, life: 4.6, s0: 0.35, s1: 2.6, col: [0.36, 0.34, 0.33], a: 0.24, cell: 0, spin: 0.25, drag: 0.1 });
      }
    }

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const T = ENV.d[0] * 0.09;
    const on = ENV.d[3] < 0.5 && rain < 0.3;
    for (let i = 0; i < 11; i++) {
      const a = T * (1 + (i % 3) * 0.03) + i * 0.11 + (i % 2) * 0.05;
      const R = 52 + (i % 4) * 4;
      q.setFromAxisAngle(up, -a);
      m.compose(new THREE.Vector3(20 + Math.cos(a) * R, 44 + Math.sin(a * 3 + i) * 3 + (i % 3) * 1.4, -18 + Math.sin(a) * R), q, new THREE.Vector3(1, 1, 1).multiplyScalar(on ? 1.15 : 0));
      this.birds.setMatrixAt(i, m);
    }
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
