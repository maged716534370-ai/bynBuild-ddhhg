// أدوات رياضية مشتركة: توليد عشوائي ثابت البذرة، ضجيج، وتنعيم مستقل عن معدل الإطارات.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const frac = (v: number) => v - Math.floor(v);

/** منحنى ناعم بين a و b، ويعمل أيضاً عندما a > b. */
export const smooth = (a: number, b: number, v: number) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);

export const wrapAngle = (a: number) => {
  let r = (a + Math.PI) % TAU;
  if (r < 0) r += TAU;
  return r - Math.PI;
};

export const dampAngle = (a: number, b: number, k: number, dt: number) =>
  a + wrapAngle(b - a) * (1 - Math.exp(-k * dt));

export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length) % list.length];
  }
}

const PERM = new Uint8Array(512);
{
  const r = new Rng(20260);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = base[i & 255];
}

const grad = (h: number, x: number, y: number) => {
  switch (h & 7) {
    case 0:
      return x + y;
    case 1:
      return x - y;
    case 2:
      return -x + y;
    case 3:
      return -x - y;
    case 4:
      return x * 1.414;
    case 5:
      return -x * 1.414;
    case 6:
      return y * 1.414;
    default:
      return -y * 1.414;
  }
};

/** ضجيج تدرجي ثنائي الأبعاد في المجال التقريبي [-1, 1]. */
export function noise2(x: number, y: number): number {
  const xf = Math.floor(x);
  const yf = Math.floor(y);
  const X = xf & 255;
  const Y = yf & 255;
  const fx = x - xf;
  const fy = y - yf;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = PERM[X] + Y;
  const b = PERM[X + 1] + Y;
  return lerp(
    lerp(grad(PERM[a], fx, fy), grad(PERM[b], fx - 1, fy), u),
    lerp(grad(PERM[a + 1], fx, fy - 1), grad(PERM[b + 1], fx - 1, fy - 1), u),
    v,
  );
}

export function fbm(x: number, y: number, oct: number): number {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x * f + i * 17.3, y * f - i * 9.1);
    a *= 0.5;
    f *= 2.03;
  }
  return s;
}

/** ضجيج ذو حواف حادة لقمم الجبال، في المجال [0, 1]. */
export function ridged(x: number, y: number, oct: number): number {
  let s = 0;
  let a = 0.55;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise2(x * f + i * 31.7, y * f + i * 12.9));
    s += a * n * n;
    a *= 0.5;
    f *= 2.07;
  }
  return sat(s);
}

/** أقرب مسافة من نقطة إلى قطعة مستقيمة، مع موضع الإسقاط t. */
export function segDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { d: number; t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const t = sat(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1));
  const ex = px - ax - dx * t;
  const ez = pz - az - dz * t;
  return { d: Math.sqrt(ex * ex + ez * ez), t };
}
