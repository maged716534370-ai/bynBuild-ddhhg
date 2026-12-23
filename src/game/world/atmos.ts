import * as THREE from "three";
import { clamp, damp, lerp, sat, smooth } from "../core/math";
import type { Materials, Tier } from "../render/materials";
import { AIR_GLSL, ENV, envUniforms } from "../render/patch";
import { HALF, type Terrain, wadiBed } from "./terrain";

export type WeatherName = "clear" | "cloudy" | "fog" | "dust" | "rain" | "storm";

interface Weather {
  cloud: number;
  fog: number;
  dust: number;
  rain: number;
  wind: number;
}

const WEATHER: Record<WeatherName, Weather> = {
  clear: { cloud: 0.3, fog: 0, dust: 0, rain: 0, wind: 0.3 },
  cloudy: { cloud: 0.78, fog: 0.08, dust: 0, rain: 0, wind: 0.5 },
  fog: { cloud: 0.5, fog: 1, dust: 0, rain: 0, wind: 0.12 },
  dust: { cloud: 0.35, fog: 0, dust: 1, rain: 0, wind: 1.35 },
  rain: { cloud: 1, fog: 0.25, dust: 0, rain: 0.75, wind: 0.7 },
  storm: { cloud: 1, fog: 0.3, dust: 0, rain: 1, wind: 1.3 },
};

export const WEATHER_AR: Record<WeatherName, string> = {
  clear: "صحو",
  cloudy: "غائم",
  fog: "ضباب",
  dust: "عاصفة غبار",
  rain: "مطر",
  storm: "عاصفة ممطرة",
};

type V3 = [number, number, number];
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** السماء والشمس والقمر والضباب والإضاءة المحيطة، كلها من ساعة اليوم وحالة الطقس. */
export class Sky {
  time = 7.5;
  /** ساعات اللعبة لكل ثانية حقيقية */
  speed = 1 / 110;
  readonly w: Weather = { ...WEATHER.clear };
  private goal: WeatherName = "clear";
  readonly near = new THREE.DirectionalLight(0xffffff, 1);
  readonly far = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly dir = new THREE.Vector3(0.4, 0.8, 0.4);
  exposure = 1;
  night = 0;
  day = 1;
  wet = 0;
  flash = 0;
  private lastFar = new THREE.Vector3();
  private farAge = 99;
  farDue = true;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envTime = -99;
  private radius = 24;

  constructor(
    private scene: THREE.Scene,
    mats: Materials,
  ) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        ...envUniforms(),
        tNoise: { value: mats.noiseTex },
        uZenith: { value: new THREE.Vector3() },
        uSunCol: { value: new THREE.Vector3() },
        uCloudLit: { value: new THREE.Vector3() },
        uCloudDark: { value: new THREE.Vector3() },
        uK: { value: new THREE.Vector4() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        varying vec3 vDir;
        uniform sampler2D tNoise;
        uniform vec3 uZenith, uSunCol, uCloudLit, uCloudDark;
        uniform vec4 uK;
        float h31( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
        void main() {
          vec3 d = normalize( vDir );
          float h = max( d.y, 0.0 );
          float sd = max( dot( d, uEnvC.xyz ), 0.0 );
          vec3 hor = mix( uEnvA.rgb, uEnvB.rgb, pow( sd, 8.0 ) * 0.7 );
          vec3 col = mix( hor, uZenith, 1.0 - exp( - h * 3.4 ) );
          col += uSunCol * ( 0.05 * pow( sd, 22.0 ) + 0.35 * pow( sd, 700.0 ) ) * uK.w;
          col += uSunCol * 7.0 * smoothstep( 0.99965, 0.9999, sd ) * uK.w;
          if ( uK.y > 0.01 ) {
            vec3 q = d * 170.0;
            float r = h31( floor( q ) );
            float s = smoothstep( 0.42, 0.0, length( fract( q ) - 0.5 ) );
            col += vec3( 0.75, 0.85, 1.0 ) * step( 0.9955, r ) * s * uK.y * ( 0.6 + 0.4 * sin( uEnvD.x * 2.0 + r * 900.0 ) ) * smoothstep( 0.0, 0.25, d.y );
          }
          float k = smoothstep( 0.015, 0.2, d.y );
          if ( k > 0.0 ) {
            vec2 p = d.xz / ( d.y + 0.17 ) * 0.17 + uEnvD.x * vec2( 0.0009, 0.0004 );
            float n = texture2D( tNoise, p ).r * 0.66 + texture2D( tNoise, p * 2.9 + 0.31 ).g * 0.34;
            float th = mix( 0.7, 0.26, uK.x );
            float c = smoothstep( th, th + 0.2, n );
            float n2 = texture2D( tNoise, p + uEnvC.xz * 0.028 ).r * 0.66 + texture2D( tNoise, ( p + uEnvC.xz * 0.028 ) * 2.9 + 0.31 ).g * 0.34;
            float lit = clamp( ( n - n2 ) * 4.0 + 0.62 - ( n - th ) * 0.9, 0.0, 1.0 );
            vec3 cc = mix( uCloudDark, uCloudLit, lit ) + uSunCol * 0.12 * pow( sd, 12.0 );
            col = mix( col, mix( hor, cc, 0.35 + 0.65 * smoothstep( 0.0, 0.4, d.y ) ), c * k * 0.94 );
          }
          col += uK.z * vec3( 0.7, 0.8, 1.0 );
          gl_FragColor = vec4( col, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 20;
    scene.add(this.dome, this.near, this.near.target, this.far, this.far.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xffffff, 0.001);
    this.far.shadow.autoUpdate = false;
  }

  setTier(tier: Tier) {
    const { near, far } = this;
    const conf = (l: THREE.DirectionalLight, size: number, R: number, dist: number, nb: number, bias: number, rad: number) => {
      l.shadow.map?.dispose();
      l.shadow.map = null;
      l.shadow.mapSize.set(size, size);
      const c = l.shadow.camera;
      c.left = c.bottom = -R;
      c.right = c.top = R;
      c.near = 1;
      c.far = dist * 2;
      c.updateProjectionMatrix();
      l.shadow.normalBias = nb;
      l.shadow.bias = bias;
      l.shadow.radius = rad;
    };
    this.radius = tier === "high" ? 30 : 23;
    near.castShadow = tier !== "low";
    near.visible = tier !== "low";
    far.castShadow = true;
    conf(near, tier === "high" ? 2048 : 1024, this.radius, 130, 0.035, -0.0006, tier === "high" ? 2.2 : 1.6);
    conf(far, tier === "low" ? 1024 : 2048, 140, 290, tier === "low" ? 0.5 : 0.3, -0.0009, 1.2);
    this.farDue = true;
    this.farAge = 99;
  }

  setWeather(w: WeatherName, instant = false) {
    this.goal = w;
    if (instant) {
      Object.assign(this.w, WEATHER[w]);
      this.wet = WEATHER[w].rain;
    }
  }

  get weather(): WeatherName {
    return this.goal;
  }

  private fit(l: THREE.DirectionalLight, x: number, y: number, z: number, R: number, dist: number, size: number) {
    const d = this.dir;
    const ax = new THREE.Vector3(0, 1, 0).cross(d).normalize();
    const ay = new THREE.Vector3().crossVectors(d, ax);
    const f = new THREE.Vector3(x, y, z);
    const tx = (2 * R) / size;
    const a = Math.round(f.dot(ax) / tx) * tx;
    const b = Math.round(f.dot(ay) / tx) * tx;
    const c = f.dot(d);
    f.set(0, 0, 0).addScaledVector(ax, a).addScaledVector(ay, b).addScaledVector(d, c);
    l.target.position.copy(f);
    l.position.copy(f).addScaledVector(d, dist);
    l.target.updateMatrixWorld();
    l.updateMatrixWorld();
  }

  update(dt: number, focus: { x: number; y: number; z: number }, indoors: boolean, tier: Tier) {
    this.time = (this.time + dt * this.speed) % 24;
    const g = WEATHER[this.goal];
    const w = this.w;
    for (const k of Object.keys(g) as (keyof Weather)[]) w[k] = damp(w[k], g[k], 0.16, dt);
    this.wet = damp(this.wet, w.rain > 0.3 ? 1 : 0, w.rain > 0.3 ? 0.14 : 0.03, dt);

    // موضع الشمس، ثم القمر ليلاً
    const a = ((this.time - 6) / 12) * Math.PI;
    const s = new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.86, 0.46).normalize();
    const e = s.y;
    const day = smooth(-0.04, 0.3, e);
    const gold = smooth(-0.16, 0.03, e) * (1 - smooth(0.1, 0.46, e));
    const night = 1 - smooth(-0.2, 0.02, e);
    this.day = day;
    this.night = night;
    const moon = e < -0.045;
    if (moon) s.set(-Math.cos(a) * 0.7, Math.abs(Math.sin(a)) * 0.8 + 0.25, 0.5).normalize();
    this.dir.copy(s);

    let zen: V3 = mix3(mix3([0.006, 0.013, 0.036], [0.15, 0.2, 0.42], gold), [0.085, 0.235, 0.6], day);
    let hor: V3 = mix3(mix3([0.02, 0.032, 0.066], [0.62, 0.36, 0.25], gold), [0.5, 0.64, 0.84], day * (1 - gold * 0.45));
    let glow: V3 = mix3(mix3([0.04, 0.055, 0.1], [1.35, 0.6, 0.22], gold), [0.98, 0.9, 0.74], day * (1 - gold * 0.6));
    let sun: V3 = moon ? mul3([0.42, 0.56, 0.95], 0.62 * night) : mix3([2.6, 1.15, 0.42], [3.5, 3.2, 2.75], smooth(0.05, 0.45, e));
    if (!moon) sun = mul3(sun, smooth(-0.045, 0.07, e));
    let hs: V3 = mix3(mix3([0.085, 0.135, 0.29], [0.62, 0.5, 0.56], gold), [0.62, 0.8, 1.16], day);
    let hg: V3 = mix3(mix3([0.035, 0.042, 0.07], [0.36, 0.23, 0.16], gold), [0.5, 0.39, 0.29], day);

    const lum = lerp(0.045, 1, Math.max(day, gold * 0.55));
    const gray = sat((w.cloud - 0.55) * 2.2) * (1 - w.dust);
    zen = mix3(zen, mul3([0.3, 0.35, 0.42], lum), gray * 0.85);
    hor = mix3(hor, mul3([0.5, 0.54, 0.6], lum), gray * 0.85);
    glow = mix3(glow, hor, gray * 0.8);
    sun = mul3(sun, 1 - gray * 0.72);
    hs = mul3(hs, 1 + gray * 0.12);
    const dst = mul3([0.74, 0.5, 0.29], lum);
    zen = mix3(zen, mul3(dst, 0.8), w.dust * 0.9);
    hor = mix3(hor, dst, w.dust * 0.95);
    glow = mix3(glow, mul3([0.95, 0.66, 0.38], lum), w.dust * 0.9);
    sun = [sun[0] * (1 - w.dust * 0.5), sun[1] * (1 - w.dust * 0.62), sun[2] * (1 - w.dust * 0.74)];
    hs = mix3(hs, mul3([0.86, 0.62, 0.4], lum), w.dust * 0.7);
    hor = mix3(hor, mul3([0.62, 0.66, 0.72], lum), w.fog * 0.7);
    if (w.rain > 0) {
      const k = 1 - w.rain * 0.38;
      zen = mul3(zen, k);
      hor = mul3(hor, k);
      hs = mul3(hs, 1 - w.rain * 0.2);
    }

    this.flash = Math.max(0, this.flash - dt * 3.2);
    ENV.a.set([hor[0], hor[1], hor[2], 0.0014 + w.fog * 0.02 + w.dust * 0.021 + w.rain * 0.005 + w.cloud * 0.0006 + gold * 0.0011]);
    ENV.b.set([glow[0], glow[1], glow[2], lerp(0.05, 0.085, w.fog)]);
    ENV.c.set([this.dir.x, this.dir.y, this.dir.z, this.wet]);
    ENV.d[0] += dt;
    ENV.d[1] = w.wind;
    ENV.d[2] = lerp(0.12, 1, Math.max(day, gold * 0.6)) * (1 - w.rain * 0.3);
    ENV.d[3] = night;

    for (const l of [this.near, this.far]) {
      l.color.setRGB(sun[0], sun[1], sun[2]);
      l.intensity = 1 + this.flash * 4;
    }
    this.hemi.color.setRGB(hs[0], hs[1], hs[2]);
    this.hemi.groundColor.setRGB(hg[0], hg[1], hg[2]);
    this.hemi.intensity = 1.55 + this.flash * 5;

    const u = this.dome.material.uniforms;
    u.uZenith.value.set(zen[0], zen[1], zen[2]);
    u.uSunCol.value.set(sun[0], sun[1], sun[2]);
    const cl = mix3(mix3([0.05, 0.07, 0.12], [1.15, 0.62, 0.42], gold), [1.05, 1.05, 1.06], day * (1 - gold * 0.5));
    const cd = mix3(mix3([0.012, 0.018, 0.035], [0.3, 0.2, 0.25], gold), [0.46, 0.52, 0.62], day);
    const dk = 1 - w.rain * 0.45;
    u.uCloudLit.value.set(cl[0] * dk, cl[1] * dk, cl[2] * dk);
    u.uCloudDark.value.set(cd[0] * dk, cd[1] * dk, cd[2] * dk);
    u.uK.value.set(w.cloud, night * (1 - w.cloud * 0.8), this.flash * 0.6, (1 - gray * 0.9) * (1 - w.dust * 0.75));

    const target = lerp(1.65, lerp(0.94, 0.72, day), Math.max(day, gold * 0.85)) * (indoors ? lerp(1.12, 1.55, day) : 1);
    this.exposure = damp(this.exposure, target, 2.2, dt);

    if (tier !== "low") this.fit(this.near, focus.x, focus.y, focus.z, this.radius, 130, this.near.shadow.mapSize.x);
    this.farAge += dt;
    if (this.farAge > 6 && this.lastFar.angleTo(this.dir) > 0.012) this.farDue = true;
    if (this.farDue) {
      this.lastFar.copy(this.dir);
      this.farAge = 0;
      this.fit(this.far, 0, 10, 0, 140, 290, this.far.shadow.mapSize.x);
    }
  }

  /** خريطة انعكاسات للمعادن من السماء الحالية. */
  bakeEnv(renderer: THREE.WebGLRenderer, mats: Materials, force = false) {
    if (mats.tier === "low") return;
    if (!force && Math.abs(this.time - this.envTime) < 1.2) return;
    this.envTime = this.time;
    const sc = new THREE.Scene();
    const parent = this.dome.parent;
    sc.add(this.dome);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(60, 16).rotateX(-Math.PI / 2).translate(0, -2, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(ENV.a[0] * 0.45, ENV.a[1] * 0.36, ENV.a[2] * 0.26), fog: false }),
    );
    sc.add(ground);
    const gen = new THREE.PMREMGenerator(renderer);
    const rt = gen.fromScene(sc, 0, 0.1, 200);
    gen.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    parent?.add(this.dome);
    mats.setEnv(rt.texture);
    this.envRT?.dispose();
    this.envRT = rt;
  }

  clock(): string {
    const h = Math.floor(this.time);
    const m = Math.floor((this.time - h) * 60);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
  }
}

/** غيل الوادي وخزان الماء. */
export function buildWater(terrain: Terrain, mats: Materials): THREE.Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const line = terrain.wadi.filter(([, z]) => Math.abs(z) < HALF + 3);
  line.forEach(([x, z], i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    const y = wadiBed(z) - 0.16;
    for (const s of [-2.6, 2.6]) pos.push(x + (-dz / l) * s, y, z + (dx / l) * s);
    if (i) {
      const k = i * 2;
      idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  });
  const base = pos.length / 3;
  const cy = terrain.height(-67.2, -70.5) - 0.75;
  pos.push(-66, cy, -74.6, -55.2, cy, -74.6, -55.2, cy, -66.4, -66, cy, -66.4);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: { ...envUniforms(), tNoise: { value: mats.noiseTex }, uSun: { value: new THREE.Vector3(1, 1, 1) } },
      vertexShader: /* glsl */ `varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${AIR_GLSL}
        varying vec3 vW; uniform sampler2D tNoise; uniform vec3 uSun;
        void main() {
          vec2 q = vW.xz * 0.12;
          float t = uEnvD.x;
          vec2 n = texture2D( tNoise, q + vec2( 0.012, - 0.05 ) * t ).rg + texture2D( tNoise, q * 2.3 + vec2( - 0.02, - 0.08 ) * t ).gr - 1.0;
          vec3 nn = normalize( vec3( n.x * 0.55, 1.0, n.y * 0.55 ) );
          vec3 v = normalize( cameraPosition - vW );
          float fr = 0.05 + 0.95 * pow( 1.0 - max( dot( nn, v ), 0.0 ), 4.0 );
          vec3 sky = mix( uEnvA.rgb, uEnvA.rgb * vec3( 0.45, 0.62, 0.95 ), max( reflect( - v, nn ).y, 0.0 ) );
          vec3 deep = vec3( 0.05, 0.11, 0.1 ) * ( 0.15 + uEnvD.z );
          vec3 c = mix( deep, sky, fr );
          c += uSun * pow( max( dot( reflect( - v, nn ), uEnvC.xyz ), 0.0 ), 220.0 ) * 1.5;
          gl_FragColor = vec4( applyAir( c, vW - cameraPosition ), 0.62 + fr * 0.36 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  m.renderOrder = 5;
  m.matrixAutoUpdate = false;
  void clamp;
  return m;
}
