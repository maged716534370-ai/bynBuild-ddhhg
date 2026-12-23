import * as THREE from "three";
import { Rng, TAU, lerp, sat, smooth } from "../core/math";

/**
 * مختبر الخامات: كل الخامات مولّدة برمجياً داخل الجهاز (لا ملفات خارجية ولا تراخيص).
 * كل خامة تعطي Albedo وعند الحاجة Normal وRoughness محسوبة من نفس خريطة الارتفاع.
 */

export interface TexSet {
  map: THREE.Texture;
  normal?: THREE.Texture;
  rough?: THREE.Texture;
}

interface Px {
  h: number;
  r: number;
  g: number;
  b: number;
  k: number;
}
type Painter = (u: number, v: number, o: Px) => void;

const LAT = new Float32Array(65536);
{
  const r = new Rng(7);
  for (let i = 0; i < 65536; i++) LAT[i] = r.next();
}

/** ضجيج قيم دوري (قابل للتكرار دون حواف ظاهرة). */
function pn(x: number, y: number, p: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % p) + p) % p;
  const y0 = ((yi % p) + p) % p;
  const x1 = x0 + 1 === p ? 0 : x0 + 1;
  const y1 = y0 + 1 === p ? 0 : y0 + 1;
  const o = p * 977;
  const a = LAT[(y0 * 157 + x0 + o) & 65535];
  const b = LAT[(y0 * 157 + x1 + o) & 65535];
  const c = LAT[(y1 * 157 + x0 + o) & 65535];
  const d = LAT[(y1 * 157 + x1 + o) & 65535];
  const t = a + (b - a) * sx;
  return t + (c + (d - c) * sx - t) * sy;
}

function pf(u: number, v: number, base: number, oct: number): number {
  let s = 0;
  let a = 0.5;
  let p = base;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * pn(u * p, v * p, p);
    n += a;
    a *= 0.5;
    p *= 2;
  }
  return s / n;
}

const cell = (i: number, j: number, k: number) => LAT[(i * 73 + j * 419 + k * 6151) & 65535];

/** خلايا فورونوي دورية: أقرب مسافتين ورقم الخلية. */
function voro(u: number, v: number, n: number, out: { a: number; b: number; id: number }) {
  const x = u * n;
  const y = v * n;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (((xi + dx) % n) + n) % n;
      const cy = (((yi + dy) % n) + n) % n;
      const px = xi + dx + 0.15 + 0.7 * cell(cx, cy, n);
      const py = yi + dy + 0.15 + 0.7 * cell(cx, cy, n + 1);
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = cx + cy * n;
      } else if (d < f2) f2 = d;
    }
  }
  out.a = f1;
  out.b = f2;
  out.id = id;
}

const vo = { a: 0, b: 0, id: 0 };

const PAINT: Record<string, { fn: Painter; bump: number }> = {
  /** آجر صنعاء المحروق */
  brick: {
    bump: 3.2,
    fn: (u, v, o) => {
      const rows = 26;
      const n = 9;
      const ry = v * rows;
      const row = Math.floor(ry);
      const fy = ry - row;
      const bx = u * n + (row % 2) * 0.5 + 0.06 * (cell(row, 3, 1) - 0.5);
      const col = ((Math.floor(bx) % n) + n) % n;
      const fx = bx - Math.floor(bx);
      const d = Math.min(Math.min(fx, 1 - fx) * 0.222, Math.min(fy, 1 - fy) * 0.077);
      const wob = pf(u, v, 32, 2);
      const m = smooth(0.003, 0.0105, d + (wob - 0.5) * 0.006);
      const tone = 0.8 + 0.34 * cell(col, row, 2) + (wob - 0.5) * 0.22;
      const dirt = 0.86 + 0.28 * pf(u, v, 4, 3);
      const warm = cell(col, row, 5);
      o.r = lerp(176, lerp(168, 186, warm) * tone, m) * dirt;
      o.g = lerp(152, lerp(118, 130, warm) * tone, m) * dirt;
      o.b = lerp(122, lerp(84, 94, warm) * tone, m) * dirt;
      o.h = m * (0.72 + 0.22 * cell(row, col, 9)) + wob * 0.16;
      o.k = lerp(0.98, 0.84, m);
    },
  },
  /** حجر مقطوع للطوابق السفلية وبيوت الجبل */
  ashlar: {
    bump: 4.5,
    fn: (u, v, o) => {
      const rows = 6;
      const ry = v * rows;
      const row = Math.floor(ry) % rows;
      const fy = ry - Math.floor(ry);
      const n = 3 + (row % 3 === 1 ? 2 : row % 2);
      const bx = u * n + cell(row, 11, 4);
      const base = Math.floor(bx);
      const c0 = ((base % n) + n) % n;
      const e0 = 0.16 * (cell(c0, row, 21) - 0.5);
      const e1 = 0.16 * (cell((c0 + 1) % n, row, 21) - 0.5);
      let fx = bx - base;
      let id = c0;
      if (fx < e0) id = (c0 + n - 1) % n;
      if (fx > 1 + e1) id = (c0 + 1) % n;
      fx = Math.min(Math.abs(fx - e0), Math.abs(1 + e1 - fx));
      const w = pf(u, v, 12, 3);
      const d = Math.min((fx * 2.4) / n, Math.min(fy, 1 - fy) * 0.4) + (w - 0.5) * 0.022;
      const m = smooth(0.004, 0.022, d);
      const grain = pf(u, v, 48, 2);
      const t = 0.74 + 0.42 * cell(id, row, 33) + (grain - 0.5) * 0.3 + (w - 0.5) * 0.25;
      const pink = cell(id, row, 35);
      o.r = lerp(92, lerp(150, 164, pink) * t, m);
      o.g = lerp(80, lerp(138, 132, pink) * t, m);
      o.b = lerp(66, lerp(120, 108, pink) * t, m);
      o.h = m * (0.55 + 0.3 * smooth(0.01, 0.09, d)) + grain * 0.2 + w * 0.12;
      o.k = lerp(1, 0.82, m);
    },
  },
  /** جدار حجارة غير منتظمة للمدرجات والأسوار */
  rubble: {
    bump: 5.5,
    fn: (u, v, o) => {
      const w = pf(u, v, 10, 2) - 0.5;
      voro(u + w * 0.03, v + w * 0.03, 9, vo);
      const m = smooth(0.03, 0.2, vo.b - vo.a);
      const g = pf(u, v, 40, 2);
      const t = 0.7 + 0.45 * cell(vo.id, 5, 8) + (g - 0.5) * 0.3;
      const p = cell(vo.id, 9, 3);
      o.r = lerp(74, lerp(146, 162, p) * t, m);
      o.g = lerp(60, lerp(128, 130, p) * t, m);
      o.b = lerp(46, lerp(106, 100, p) * t, m);
      o.h = m * (0.8 - vo.a * 0.35) + g * 0.18;
      o.k = 0.95;
    },
  },
  /** لياسة طين مع تبن */
  mud: {
    bump: 2.2,
    fn: (u, v, o) => {
      const big = pf(u, v, 3, 4);
      const fine = pf(u, v, 64, 2);
      const trowel = pf(u * 0.5, v * 3, 8, 2);
      const straw = pn(u * 128, v * 30, 32) > 0.86 && fine > 0.52 ? 1 : 0;
      const crack = Math.abs(pf(u, v, 6, 3) - 0.5) < 0.0075 ? 1 : 0;
      const t = 0.8 + big * 0.24 + (fine - 0.5) * 0.18 + (trowel - 0.5) * 0.14;
      o.r = (196 * t + straw * 30) * (1 - crack * 0.25);
      o.g = (156 * t + straw * 26) * (1 - crack * 0.28);
      o.b = (112 * t + straw * 14) * (1 - crack * 0.3);
      o.h = big * 0.4 + fine * 0.22 + trowel * 0.3 + straw * 0.12 - crack * 0.4;
      o.k = 0.97;
    },
  },
  /** جص أبيض */
  plaster: {
    bump: 1.3,
    fn: (u, v, o) => {
      const big = pf(u, v, 4, 3);
      const fine = pf(u, v, 48, 2);
      const t = 0.9 + big * 0.1 + (fine - 0.5) * 0.07;
      o.r = 240 * t;
      o.g = 231 * t;
      o.b = 214 * t;
      o.h = big * 0.5 + fine * 0.4;
      o.k = 0.88;
    },
  },
  wood: {
    bump: 2.6,
    fn: (u, v, o) => {
      const n = 8;
      const p = Math.floor(u * n);
      const fx = u * n - p;
      const seed = cell(p, 3, 17);
      const grain = pf(u * 6 + seed, v * 0.5 + seed, 16, 3);
      const line = pn(u * 128, v * 4 + seed * 4, 128);
      const m = smooth(0.01, 0.055, Math.min(fx, 1 - fx));
      const t = (0.66 + 0.3 * seed + (grain - 0.5) * 0.55 + (line - 0.5) * 0.25) * lerp(0.4, 1, m);
      o.r = 178 * t;
      o.g = 136 * t;
      o.b = 94 * t;
      o.h = m * 0.7 + grain * 0.25 + line * 0.18;
      o.k = 0.78;
    },
  },
  soil: {
    bump: 2.4,
    fn: (u, v, o) => {
      const big = pf(u, v, 4, 4);
      const fine = pf(u, v, 48, 2);
      voro(u, v, 18, vo);
      const peb = cell(vo.id, 2, 6) > 0.72 ? smooth(0.32, 0.18, vo.a) : 0;
      const t = 0.76 + big * 0.32 + (fine - 0.5) * 0.3;
      o.r = lerp(178 * t, 168, peb * 0.7);
      o.g = lerp(142 * t, 148, peb * 0.7);
      o.b = lerp(103 * t, 124, peb * 0.7);
      o.h = big * 0.4 + fine * 0.3 + peb * 0.5;
      o.k = 0.98;
    },
  },
  gravel: {
    bump: 4.2,
    fn: (u, v, o) => {
      voro(u, v, 26, vo);
      const m = smooth(0.02, 0.26, vo.b - vo.a);
      const c = cell(vo.id, 7, 4);
      const big = pf(u, v, 4, 3);
      const sand = smooth(0.26, 0.5, big);
      const t = 0.66 + 0.5 * c;
      o.r = lerp(lerp(140, 184 * t, m), 188 * (0.8 + big * 0.3), sand * 0.86);
      o.g = lerp(lerp(117, 160 * t, m), 156 * (0.8 + big * 0.3), sand * 0.86);
      o.b = lerp(lerp(90, 130 * t, m), 116 * (0.8 + big * 0.3), sand * 0.86);
      o.h = lerp(m * (0.6 + 0.4 * c), 0.35 + big * 0.2, sand * 0.8);
      o.k = 0.94;
    },
  },
  rock: {
    bump: 5.2,
    fn: (u, v, o) => {
      const a = pf(u, v, 4, 5);
      const strata = pf(u * 0.5, v * 2.5, 8, 3);
      const cr = Math.abs(pf(u, v, 5, 4) - 0.5);
      const crack = 1 - smooth(0.004, 0.028, cr);
      const t = 0.6 + a * 0.5 + strata * 0.28;
      o.r = 154 * t * (1 - crack * 0.45);
      o.g = 124 * t * (1 - crack * 0.48);
      o.b = 98 * t * (1 - crack * 0.5);
      o.h = a * 0.7 + strata * 0.5 - crack * 0.5;
      o.k = 0.93;
    },
  },
  grass: {
    bump: 2.2,
    fn: (u, v, o) => {
      const big = pf(u, v, 4, 3);
      const bl = pf(u * 2, v, 64, 2);
      const dry = smooth(0.35, 0.7, big);
      const t = 0.62 + bl * 0.62;
      o.r = lerp(104, 156, dry) * t;
      o.g = lerp(124, 142, dry) * t;
      o.b = lerp(58, 82, dry) * t;
      o.h = bl;
      o.k = 0.97;
    },
  },
  /** نسيج محايد يُلوَّن من المجسم نفسه */
  fabric: {
    bump: 1.6,
    fn: (u, v, o) => {
      const s = 120;
      const wx = Math.sin(u * TAU * s) * 0.5 + 0.5;
      const wy = Math.sin(v * TAU * s) * 0.5 + 0.5;
      const over = (Math.floor(u * s) + Math.floor(v * s)) % 2 ? wx : wy;
      const fold = pf(u, v, 3, 3);
      const t = 0.82 + over * 0.07 + fold * 0.2;
      o.r = 246 * t;
      o.g = 244 * t;
      o.b = 240 * t;
      o.h = over * 0.09 + fold * 1.6;
      o.k = 0.95;
    },
  },
  lattice: {
    bump: 3,
    fn: (u, v, o) => {
      const n = 10;
      const a = Math.abs(((u + v) * n) % 1);
      const b = Math.abs((((u - v) * n) % 1) + 1) % 1;
      const bar = Math.max(smooth(0.3, 0.22, Math.min(a, 1 - a)), smooth(0.3, 0.22, Math.min(b, 1 - b)));
      const g = pf(u, v, 32, 2);
      const t = (0.75 + g * 0.4) * lerp(0.1, 1, bar);
      o.r = 134 * t;
      o.g = 92 * t;
      o.b = 58 * t;
      o.h = bar;
      o.k = 0.8;
    },
  },
};

const canvas2d = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("canvas");
  return { c, g };
};

const GLASS = ["#c62f2b", "#f0a21e", "#1f8f62", "#2160bd", "#e8d8a6", "#7a2f86"];

export class TextureLab {
  private cache = new Map<string, TexSet>();

  constructor(
    readonly size: number,
    readonly aniso: number,
    readonly normals: boolean,
    readonly roughs: boolean,
  ) {}

  dispose() {
    for (const t of this.cache.values()) {
      t.map.dispose();
      t.normal?.dispose();
      t.rough?.dispose();
    }
    this.cache.clear();
  }

  private data(d: Uint8Array<ArrayBuffer>, w: number, h: number, srgb: boolean): THREE.DataTexture {
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = this.aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  private bakeNormal(h: Float32Array, w: number, ht: number, k: number): THREE.DataTexture {
    const d = new Uint8Array(w * ht * 4);
    const s = k * (w / 256);
    for (let y = 0; y < ht; y++) {
      const yu = (y + 1) % ht;
      const yd = (y + ht - 1) % ht;
      for (let x = 0; x < w; x++) {
        const xr = (x + 1) % w;
        const xl = (x + w - 1) % w;
        const nx = (h[y * w + xl] - h[y * w + xr]) * s;
        const ny = (h[yd * w + x] - h[yu * w + x]) * s;
        const il = 127 / Math.sqrt(nx * nx + ny * ny + 1);
        const i = (y * w + x) * 4;
        d[i] = 128 + nx * il;
        d[i + 1] = 128 + ny * il;
        d[i + 2] = 128 + il;
        d[i + 3] = 255;
      }
    }
    return this.data(d, w, ht, false);
  }

  get(name: string): TexSet {
    const hit = this.cache.get(name);
    if (hit) return hit;
    let set: TexSet;
    if (PAINT[name]) set = this.bake(name);
    else if (name === "frieze") set = this.frieze();
    else if (name === "carpet") set = this.carpet();
    else if (name === "door") set = this.door();
    else throw new Error(`خامة غير معروفة: ${name}`);
    this.cache.set(name, set);
    return set;
  }

  private bake(name: string): TexSet {
    const s = this.size;
    const { fn, bump } = PAINT[name];
    const col = new Uint8Array(s * s * 4);
    const h = new Float32Array(s * s);
    const rg = this.roughs ? new Uint8Array(s * s * 4) : null;
    const o: Px = { h: 0, r: 0, g: 0, b: 0, k: 1 };
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        fn((x + 0.5) / s, (y + 0.5) / s, o);
        const i = y * s + x;
        col[i * 4] = o.r < 0 ? 0 : o.r > 255 ? 255 : o.r;
        col[i * 4 + 1] = o.g < 0 ? 0 : o.g > 255 ? 255 : o.g;
        col[i * 4 + 2] = o.b < 0 ? 0 : o.b > 255 ? 255 : o.b;
        col[i * 4 + 3] = 255;
        h[i] = o.h;
        if (rg) {
          rg[i * 4 + 1] = sat(o.k) * 255;
          rg[i * 4 + 3] = 255;
        }
      }
    }
    return {
      map: this.data(col, s, s, true),
      normal: this.normals ? this.bakeNormal(h, s, s, bump) : undefined,
      rough: rg ? this.data(rg, s, s, false) : undefined,
    };
  }

  /** أربعة أشرطة زخرفية من الجص الأبيض فوق الآجر، كما في واجهات صنعاء القديمة. */
  private frieze(): TexSet {
    const s = this.size;
    const { c, g } = canvas2d(s, s);
    const q = s / 512;
    g.fillStyle = "#000";
    g.fillRect(0, 0, s, s);
    g.scale(q, q);
    g.strokeStyle = g.fillStyle = "#fff";
    g.lineJoin = "miter";
    const band = (k: number, fn: () => void) => {
      g.save();
      g.translate(0, k * 128);
      g.beginPath();
      g.rect(-10, 0, 532, 128);
      g.clip();
      fn();
      g.restore();
    };
    const line = (y: number, w: number) => g.fillRect(-10, y, 532, w);
    band(0, () => {
      line(4, 11);
      line(113, 11);
      g.lineWidth = 12;
      g.beginPath();
      for (let x = -64; x <= 576; x += 64) {
        g.lineTo(x, 104);
        g.lineTo(x + 32, 26);
      }
      g.stroke();
      for (let x = 0; x <= 512; x += 64) {
        g.beginPath();
        g.arc(x, 40, 8, 0, TAU);
        g.arc(x + 32, 90, 8, 0, TAU);
        g.fill();
      }
    });
    band(1, () => {
      line(4, 9);
      line(115, 9);
      for (let x = 0; x <= 512; x += 64) {
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(x, 20);
        g.lineTo(x + 32, 64);
        g.lineTo(x, 108);
        g.lineTo(x - 32, 64);
        g.closePath();
        g.stroke();
        g.beginPath();
        g.moveTo(x, 46);
        g.lineTo(x + 13, 64);
        g.lineTo(x, 82);
        g.lineTo(x - 13, 64);
        g.fill();
      }
    });
    band(2, () => {
      line(108, 14);
      for (let x = 0; x <= 512; x += 64) {
        g.fillRect(x - 26, 84, 52, 18);
        g.fillRect(x - 17, 62, 34, 18);
        g.fillRect(x - 8, 38, 16, 20);
        g.fillRect(x - 3, 16, 6, 18);
      }
    });
    band(3, () => {
      line(4, 8);
      line(116, 8);
      line(59, 9);
      g.lineWidth = 8;
      for (let x = -32; x <= 544; x += 32) {
        g.beginPath();
        g.moveTo(x, 18);
        g.lineTo(x + 20, 54);
        g.moveTo(x + 20, 74);
        g.lineTo(x, 110);
        g.stroke();
      }
    });
    const img = g.getImageData(0, 0, s, s).data;
    const col = new Uint8Array(s * s * 4);
    const h = new Float32Array(s * s);
    const o: Px = { h: 0, r: 0, g: 0, b: 0, k: 1 };
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        PAINT.brick.fn(u, v, o);
        const m = img[(y * s + x) * 4] / 255;
        const n = 0.88 + 0.16 * pf(u, v, 32, 2);
        const i = (y * s + x) * 4;
        col[i] = lerp(o.r * 0.92, 244 * n, m);
        col[i + 1] = lerp(o.g * 0.92, 236 * n, m);
        col[i + 2] = lerp(o.b * 0.92, 220 * n, m);
        col[i + 3] = 255;
        h[y * s + x] = lerp(o.h * 0.35, 0.9 + n * 0.1, m);
      }
    }
    return { map: this.data(col, s, s, true), normal: this.normals ? this.bakeNormal(h, s, s, 3.4) : undefined };
  }

  private fromCanvas(c: HTMLCanvasElement, repeat: boolean): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = this.aniso;
    return t;
  }

  /** سجاد وفُرش المجالس */
  private carpet(): TexSet {
    const s = 256;
    const { c, g } = canvas2d(s, s);
    g.fillStyle = "#7d1d1a";
    g.fillRect(0, 0, s, s);
    const stripe = (y: number, h: number, col: string) => {
      g.fillStyle = col;
      g.fillRect(0, y, s, h);
    };
    stripe(0, 10, "#1d1512");
    stripe(10, 5, "#e2c987");
    stripe(118, 6, "#e2c987");
    stripe(124, 12, "#17382f");
    stripe(136, 6, "#e2c987");
    stripe(246, 10, "#1d1512");
    for (let x = 0; x < s; x += 32) {
      for (const [cy, col, col2] of [
        [66, "#d99a2b", "#1d1512"],
        [194, "#ece0c4", "#1f3f77"],
      ] as const) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x + 16, cy - 34);
        g.lineTo(x + 31, cy);
        g.lineTo(x + 16, cy + 34);
        g.lineTo(x + 1, cy);
        g.fill();
        g.fillStyle = col2;
        g.beginPath();
        g.moveTo(x + 16, cy - 19);
        g.lineTo(x + 25, cy);
        g.lineTo(x + 16, cy + 19);
        g.lineTo(x + 7, cy);
        g.fill();
        g.fillStyle = "#a5281f";
        g.fillRect(x + 13, cy - 5, 6, 10);
      }
      g.fillStyle = "#e2c987";
      g.fillRect(x + 12, 127, 8, 6);
    }
    g.globalAlpha = 0.09;
    for (let y = 0; y < s; y += 2) {
      g.fillStyle = y % 4 ? "#000" : "#fff";
      g.fillRect(0, y, s, 1);
    }
    return { map: this.fromCanvas(c, true) };
  }

  /** باب خشبي منقوش بمسامير حديدية */
  private door(): TexSet {
    const w = 256;
    const h = 512;
    const { c, g } = canvas2d(w, h);
    g.fillStyle = "#6e4a2d";
    g.fillRect(0, 0, w, h);
    const r = new Rng(5);
    for (let x = 0; x < w; x += 2) {
      g.globalAlpha = 0.05 + r.next() * 0.16;
      g.fillStyle = r.chance(0.5) ? "#2b190d" : "#b98a58";
      g.fillRect(x, 0, 2, h);
    }
    g.globalAlpha = 1;
    const frame = (x: number, y: number, fw: number, fh: number) => {
      g.fillStyle = "#3c2515";
      g.fillRect(x, y, fw, fh);
      g.fillStyle = "#8a6039";
      g.fillRect(x + 6, y + 6, fw - 10, fh - 10);
      g.fillStyle = "#5b3b22";
      g.fillRect(x + 14, y + 14, fw - 28, fh - 28);
      g.strokeStyle = "#a77b4b";
      g.lineWidth = 3;
      const cx = x + fw / 2;
      const cy = y + fh / 2;
      for (let k = 1; k <= 3; k++) {
        g.beginPath();
        g.moveTo(cx, cy - k * (fh / 8));
        g.lineTo(cx + k * (fw / 8), cy);
        g.lineTo(cx, cy + k * (fh / 8));
        g.lineTo(cx - k * (fw / 8), cy);
        g.closePath();
        g.stroke();
      }
    };
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) frame(18 + j * 114, 22 + i * 120, 106, 108);
    g.fillStyle = "#1b1613";
    for (const y of [12, 136, 256, 376, 498]) {
      g.fillRect(0, y - 5, w, 10);
      for (let x = 14; x < w; x += 24) {
        g.beginPath();
        g.arc(x, y, 7, 0, TAU);
        g.fill();
        g.fillStyle = "#8d8272";
        g.beginPath();
        g.arc(x - 2, y - 2, 2.4, 0, TAU);
        g.fill();
        g.fillStyle = "#1b1613";
      }
    }
    g.strokeStyle = "#c9b27a";
    g.lineWidth = 6;
    g.beginPath();
    g.arc(214, 262, 15, 0, TAU);
    g.stroke();
    return { map: this.fromCanvas(c, false) };
  }

  /** زجاج القمريات الملوّن: أربعة أشكال في صورة واحدة + خريطة توهج. */
  qamariya(): { map: THREE.Texture; glow: THREE.Texture } {
    const W = 512;
    const H = 256;
    const a = canvas2d(W, H);
    const b = canvas2d(W, H);
    a.g.fillStyle = "#f1e9d8";
    a.g.fillRect(0, 0, W, H);
    b.g.fillStyle = "#15110d";
    b.g.fillRect(0, 0, W, H);
    const r = new Rng(44);
    for (let k = 0; k < 4; k++) {
      const cx = (k % 2) * 256 + 128;
      const cy = Math.floor(k / 2) * 128 + 126;
      const pane = (r0: number, r1: number, a0: number, a1: number, col: string) => {
        for (const g of [a.g, b.g]) {
          g.fillStyle = col;
          g.beginPath();
          g.arc(cx, cy, r1, a0, a1);
          g.arc(cx, cy, r0, a1, a0, true);
          g.closePath();
          g.fill();
        }
      };
      const disc = (x: number, y: number, rad: number, col: string) => {
        for (const g of [a.g, b.g]) {
          g.fillStyle = col;
          g.beginPath();
          g.arc(x, y, rad, 0, TAU);
          g.fill();
        }
      };
      const nOut = [9, 11, 7, 13][k];
      const nMid = [5, 7, 7, 5][k];
      const o = r.int(0, 5);
      for (let i = 0; i < nOut; i++) {
        const s = Math.PI / nOut;
        pane(80, 117, Math.PI + i * s + 0.035, Math.PI + (i + 1) * s - 0.035, GLASS[(i * 2 + o) % 6]);
      }
      for (let i = 0; i < nMid; i++) {
        const s = Math.PI / nMid;
        pane(38, 72, Math.PI + i * s + 0.06, Math.PI + (i + 1) * s - 0.06, GLASS[(i + o + 1) % 5]);
      }
      pane(0, 30, Math.PI + 0.08, TAU - 0.08, GLASS[(o + 3) % 4]);
      if (k % 2) for (let i = 0; i < 5; i++) {
        const t = Math.PI + ((i + 0.5) * Math.PI) / 5;
        disc(cx + Math.cos(t) * 55, cy + Math.sin(t) * 55, 7, GLASS[(i + o) % 6]);
      }
    }
    // نقلب الصورة عمودياً لأن DataTexture/Canvas يختلفان في الاتجاه؛ CanvasTexture يقلبها تلقائياً.
    return { map: this.fromCanvas(a.c, false), glow: this.fromCanvas(b.c, false) };
  }

  /** أوراق النباتات بقناة شفافية: 4×2 خلايا. */
  leaves(): THREE.Texture {
    const C = this.size >= 512 ? 256 : 128;
    const { c, g } = canvas2d(C * 4, C * 2);
    const r = new Rng(91);
    const leaf = (x: number, y: number, l: number, w: number, a: number, col: string) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(l * 0.45, -w, l, 0);
      g.quadraticCurveTo(l * 0.45, w, 0, 0);
      g.fill();
      g.restore();
    };
    const shade = (h: number, s: number, l0: number, l1: number) =>
      `hsl(${h + r.range(-7, 7)} ${s + r.range(-6, 6)}% ${r.range(l0, l1)}%)`;
    const at = (i: number, fn: (q: number) => void) => {
      g.save();
      g.translate((i % 4) * C, Math.floor(i / 4) * C);
      g.beginPath();
      g.rect(0, 0, C, C);
      g.clip();
      g.scale(C / 256, C / 256);
      fn(1);
      g.restore();
    };
    const cluster = (n: number, len: number, wid: number, hue: number, sa: number, l0: number, l1: number, rad: number) => {
      g.strokeStyle = "#4a3a24";
      g.lineWidth = 3;
      for (let i = 0; i < 9; i++) {
        const a = r.range(0, TAU);
        g.beginPath();
        g.moveTo(128, 128);
        g.lineTo(128 + Math.cos(a) * rad * 0.8, 128 + Math.sin(a) * rad * 0.8);
        g.stroke();
      }
      for (let i = 0; i < n; i++) {
        const a = r.range(0, TAU);
        const d = Math.sqrt(r.next()) * rad;
        const t = i / n;
        leaf(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, len * r.range(0.7, 1.2), wid, r.range(0, TAU), shade(hue, sa, lerp(l0, l1, t) - 5, lerp(l0, l1, t) + 5));
      }
    };
    at(0, () => cluster(260, 25, 9, 88, 36, 17, 38, 104));
    at(1, () => cluster(520, 13, 3.4, 74, 34, 22, 42, 108));
    at(2, () => {
      cluster(110, 48, 17, 118, 44, 14, 31, 92);
      for (let i = 0; i < 34; i++) {
        g.fillStyle = shade(4, 72, 34, 46);
        g.beginPath();
        g.arc(r.range(50, 206), r.range(50, 206), 6, 0, TAU);
        g.fill();
      }
    });
    at(3, () => {
      for (let i = 0; i < 70; i++) {
        const x = r.range(40, 216);
        leaf(x, 256, r.range(110, 235), 5, -Math.PI / 2 + r.range(-0.42, 0.42), shade(58, 30, 34, 52));
      }
    });
    at(4, () => {
      // سعفة نخيل أفقية: الجذر يساراً والطرف يميناً
      g.strokeStyle = "#8c7a3f";
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(0, 128);
      g.lineTo(250, 128);
      g.stroke();
      for (let i = 0; i < 46; i++) {
        const x = 18 + i * 5;
        const l = 92 * Math.sin(((i + 5) / 53) * Math.PI) + 16;
        leaf(x, 128, l, 6, -0.95 + i * 0.008, shade(84, 34, 24, 40));
        leaf(x, 128, l, 6, 0.95 - i * 0.008, shade(84, 34, 20, 34));
      }
    });
    at(5, () => {
      for (let k = 0; k < 5; k++) {
        const x = 52 + k * 38;
        g.strokeStyle = "#8d9a4c";
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(x, 256);
        g.lineTo(x + r.range(-8, 8), 40);
        g.stroke();
        for (let i = 0; i < 7; i++) {
          const y = 226 - i * 26;
          const s = i % 2 ? 1 : -1;
          leaf(x, y, r.range(60, 88), 9, s > 0 ? r.range(-0.7, 0.25) : Math.PI + r.range(-0.25, 0.7), shade(76, 40, 28, 46));
        }
        for (let i = 0; i < 26; i++) {
          g.fillStyle = shade(26, 52, 34, 54);
          g.beginPath();
          g.arc(x + r.range(-11, 11), 38 + r.range(-32, 26), 5, 0, TAU);
          g.fill();
        }
      }
    });
    at(6, () => {
      for (let i = 0; i < 17; i++) {
        const a = -Math.PI * (0.05 + (0.9 * i) / 16);
        leaf(128, 250, r.range(130, 205), 15, a, shade(140, 20, 28, 48));
      }
    });
    at(7, () => {
      for (let i = 0; i < 120; i++) {
        const a = -Math.PI * r.range(0.06, 0.94);
        g.strokeStyle = shade(38, 28, 34, 58);
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(128, 252);
        const l = r.range(70, 200);
        g.quadraticCurveTo(128 + Math.cos(a) * l * 0.4, 252 + Math.sin(a) * l * 0.8, 128 + Math.cos(a) * l, 252 + Math.sin(a) * l);
        g.stroke();
      }
    });
    // نملأ لون البكسلات الشفافة بمتوسط قريب حتى لا تظهر حواف سوداء عند التصغير.
    const img = g.getImageData(0, 0, C * 4, C * 2);
    const px = img.data;
    const out = new Uint8Array(px.length);
    const W = C * 4;
    for (let k = 0; k < 8; k++) {
      const x0 = (k % 4) * C;
      const y0 = Math.floor(k / 4) * C;
      let R = 0;
      let G = 0;
      let B = 0;
      let n = 1;
      for (let y = 0; y < C; y += 2)
        for (let x = 0; x < C; x += 2) {
          const i = ((y0 + y) * W + x0 + x) * 4;
          if (px[i + 3] > 200) {
            R += px[i];
            G += px[i + 1];
            B += px[i + 2];
            n++;
          }
        }
      for (let y = 0; y < C; y++)
        for (let x = 0; x < C; x++) {
          const i = ((y0 + y) * W + x0 + x) * 4;
          const j = ((C * 2 - 1 - y0 - y) * W + x0 + x) * 4;
          const full = px[i + 3] > 30;
          out[j] = full ? px[i] : R / n;
          out[j + 1] = full ? px[i + 1] : G / n;
          out[j + 2] = full ? px[i + 2] : B / n;
          out[j + 3] = px[i + 3];
        }
    }
    const t = this.data(out, W, C * 2, true);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /** ضجيج للغيوم والماء: قناتان مستقلتان. */
  noise(): THREE.Texture {
    const s = 256;
    const d = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const i = (y * s + x) * 4;
        d[i] = pf(u, v, 4, 5) * 255;
        d[i + 1] = pf(u + 0.37, v + 0.11, 8, 4) * 255;
        d[i + 2] = pf(u, v, 32, 2) * 255;
        d[i + 3] = 255;
      }
    return this.data(d, s, s, false);
  }

  /** صور الجسيمات: دخان، نقطة متوهجة، وميض فوهة، شرارة طويلة. */
  sprites(): THREE.Texture {
    const S = 128;
    const { c, g } = canvas2d(S * 4, S);
    const r = new Rng(12);
    const blob = (x: number, y: number, rad: number, a: number) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(255,255,255,${a})`);
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    };
    for (let i = 0; i < 26; i++) {
      const a = r.range(0, TAU);
      const d = r.range(0, 30);
      blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r.range(14, 30), 0.2);
    }
    blob(192, 64, 60, 1);
    blob(192, 64, 24, 1);
    g.save();
    g.translate(320, 64);
    for (let i = 0; i < 9; i++) {
      g.rotate(TAU / 9 + r.range(-0.2, 0.2));
      const l = r.range(34, 60);
      const gr = g.createLinearGradient(0, 0, l, 0);
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, -9);
      g.lineTo(l, 0);
      g.lineTo(0, 9);
      g.fill();
    }
    g.restore();
    blob(320, 64, 34, 1);
    const gl = g.createLinearGradient(384, 0, 512, 0);
    gl.addColorStop(0, "rgba(255,255,255,0)");
    gl.addColorStop(0.5, "rgba(255,255,255,1)");
    gl.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gl;
    g.fillRect(388, 58, 120, 12);
    const t = new THREE.CanvasTexture(c);
    t.premultiplyAlpha = false;
    return t;
  }
}
