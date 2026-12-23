// مخطط خريطة «وادي السدر»: المباني والطرق والوادي والحقول. المحور x شرقاً، وz جنوباً، بالمتر.

export type HouseStyle = "sanaa" | "shibam" | "stone" | "farm" | "rural" | "barn" | "nawba" | "keep";

export interface HouseSpec {
  id: string;
  style: HouseStyle;
  x: number;
  z: number;
  /** اتجاه الباب بالدرجات: 0 جنوب، 90 شرق، 180 شمال، -90 غرب */
  yaw: number;
  w: number;
  d: number;
  floors: number;
  seed: number;
  mirror?: boolean;
}

export const HOUSES: HouseSpec[] = [
  // المدينة القديمة: بيوت صنعانية من الآجر والجص حول ساحة وأزقة
  { id: "s1", style: "sanaa", x: 43.5, z: -13, yaw: 92, w: 9, d: 8.6, floors: 4, seed: 11 },
  { id: "s2", style: "sanaa", x: 45, z: -26, yaw: 82, w: 8.8, d: 8.4, floors: 5, seed: 12, mirror: true },
  { id: "s3", style: "sanaa", x: 57.5, z: -34, yaw: 4, w: 10, d: 9, floors: 5, seed: 13 },
  { id: "s4", style: "sanaa", x: 70.5, z: -33, yaw: -8, w: 8.8, d: 8.6, floors: 4, seed: 14, mirror: true },
  { id: "s5", style: "sanaa", x: 80, z: -21, yaw: -88, w: 9, d: 8.8, floors: 4, seed: 15 },
  { id: "s6", style: "sanaa", x: 79, z: -7.5, yaw: -95, w: 8.8, d: 8.4, floors: 3, seed: 16, mirror: true },
  { id: "s7", style: "sanaa", x: 69, z: 4, yaw: 176, w: 9, d: 8.4, floors: 4, seed: 17 },
  { id: "s8", style: "sanaa", x: 56.5, z: 5.5, yaw: 184, w: 8.6, d: 8.4, floors: 3, seed: 18, mirror: true },
  { id: "s9", style: "sanaa", x: 60, z: -48, yaw: 172, w: 9, d: 8.6, floors: 4, seed: 19 },
  { id: "s10", style: "sanaa", x: 32, z: -37, yaw: 55, w: 8.6, d: 8.4, floors: 3, seed: 20 },
  { id: "s11", style: "sanaa", x: 68.5, z: -15, yaw: -92, w: 8.6, d: 8.4, floors: 4, seed: 21, mirror: true },

  // أبراج الطين: عمارة شبام حضرموت بأزقتها الضيقة
  { id: "h1", style: "shibam", x: -85, z: 11, yaw: 0, w: 9, d: 8.6, floors: 5, seed: 31 },
  { id: "h2", style: "shibam", x: -73, z: 10, yaw: 0, w: 9, d: 8.6, floors: 5, seed: 32, mirror: true },
  { id: "h3", style: "shibam", x: -61, z: 11.4, yaw: 0, w: 8.8, d: 8.4, floors: 4, seed: 33 },
  { id: "h4", style: "shibam", x: -86.5, z: 23.2, yaw: 180, w: 9, d: 8.4, floors: 4, seed: 34 },
  { id: "h5", style: "shibam", x: -74.2, z: 22.8, yaw: 0, w: 8.8, d: 8.4, floors: 5, seed: 35, mirror: true },
  { id: "h6", style: "shibam", x: -62.2, z: 23.6, yaw: 180, w: 8.8, d: 8.4, floors: 4, seed: 36 },
  { id: "h7", style: "shibam", x: -81, z: 35.2, yaw: 180, w: 9, d: 8.6, floors: 4, seed: 37 },
  { id: "h8", style: "shibam", x: -68, z: 35.6, yaw: 180, w: 9, d: 8.4, floors: 3, seed: 38, mirror: true },

  // قرية الجبل: بيوت حجرية فوق المدرجات
  { id: "m1", style: "stone", x: -62, z: -58, yaw: 18, w: 8.6, d: 7.8, floors: 2, seed: 41 },
  { id: "m2", style: "stone", x: -75, z: -65, yaw: 8, w: 9, d: 8, floors: 3, seed: 42, mirror: true },
  { id: "m3", style: "stone", x: -91, z: -62, yaw: 60, w: 8.6, d: 7.8, floors: 2, seed: 43 },
  { id: "m4", style: "stone", x: -67, z: -80, yaw: -70, w: 8.8, d: 8, floors: 3, seed: 44 },
  { id: "m5", style: "stone", x: -87, z: -82, yaw: 70, w: 8.6, d: 7.8, floors: 2, seed: 45, mirror: true },

  // حصن الرماد
  { id: "f1", style: "keep", x: 58, z: -110, yaw: 0, w: 11.5, d: 9, floors: 3, seed: 51 },

  // المزارع
  { id: "r1", style: "farm", x: 67, z: 58, yaw: -84, w: 9, d: 7.8, floors: 2, seed: 61 },
  { id: "r2", style: "barn", x: 34, z: 62, yaw: 90, w: 13, d: 9, floors: 1, seed: 62 },
  { id: "r3", style: "rural", x: 72, z: 81, yaw: -98, w: 8, d: 6.4, floors: 1, seed: 63 },
  { id: "r4", style: "rural", x: 27, z: 90, yaw: 78, w: 8, d: 6.4, floors: 1, seed: 64, mirror: true },

  // نوبات المراقبة القديمة
  { id: "n1", style: "nawba", x: -101, z: -24, yaw: 60, w: 5.8, d: 5.8, floors: 1, seed: 71 },
  { id: "n2", style: "nawba", x: 97, z: 36, yaw: -100, w: 5.8, d: 5.8, floors: 1, seed: 72 },
  { id: "n3", style: "nawba", x: 14, z: -52, yaw: 160, w: 5.8, d: 5.8, floors: 1, seed: 73 },
];

export type Pt = readonly [number, number];

export const WADI: Pt[] = [
  [-30, -134],
  [-36, -100],
  [-34, -70],
  [-19, -40],
  [-17, -10],
  [-20, 14],
  [-10, 44],
  [-10, 70],
  [-18, 98],
  [-12, 134],
];

export const BRIDGE_Y = 5.3;

/** ys: ارتفاع إجباري لبداية/نهاية الطريق (منحدرات الجسر). */
export const ROADS: { w: number; p: Pt[]; ys?: [number | null, number | null] }[] = [
  { w: 2.1, p: [[46, 127], [46, 104], [43, 86], [48, 70], [47, 52], [41, 34], [40, 18], [45.6, 3], [51, -7], [57, -15]] },
  { w: 1.9, ys: [null, BRIDGE_Y], p: [[57, -15], [50, -19.6], [36, -20], [22, -15], [4, -9], [-7, -8.4]] },
  { w: 1.9, ys: [BRIDGE_Y, null], p: [[-27.4, -8], [-37, -2], [-46, 9], [-53, 17.4], [-68, 17], [-92, 17]] },
  { w: 1.7, p: [[-67.2, 17], [-67, -2], [-61, -18], [-52, -32], [-49, -45], [-57, -50.5], [-69, -56.5], [-81, -57], [-83.5, -66], [-78, -73.5], [-77, -84]] },
  { w: 1.8, p: [[57, -15], [64, -25], [64.2, -39], [72, -47], [74, -59], [64, -68], [51, -71], [45, -79], [52, -86], [58, -92], [58, -102]] },
  { w: 1.8, p: [[44, 82], [30, 79], [14, 76], [0, 73], [-10, 71], [-24, 66], [-40, 58], [-56, 49], [-68, 42], [-74, 29.2]] },
  { w: 1.4, p: [[48, 68], [60, 66], [68, 71], [80, 74], [92, 60], [96, 46]] },
];

export interface Field {
  x: number;
  z: number;
  w: number;
  d: number;
  crop: "sorghum" | "coffee" | "green";
}

export const FIELDS: Field[] = [
  { x: 59, z: 100, w: 19, d: 17, crop: "sorghum" },
  { x: 88, z: 84, w: 16, d: 20, crop: "sorghum" },
  { x: 15, z: 57, w: 15, d: 22, crop: "coffee" },
  { x: 27, z: 108, w: 20, d: 12, crop: "green" },
  { x: 55, z: 42, w: 16, d: 14, crop: "green" },
  { x: 86, z: 52, w: 13, d: 14, crop: "coffee" },
];

/** مناطق مسطحة: مركز، نصف قطر كامل التسطيح، نصف قطر التلاشي، الارتفاع. */
export const ZONES = [
  { x: 60, z: -15, r0: 37, r1: 54, h: 6 },
  { x: -73, z: 22, r0: 29, r1: 44, h: 5 },
  { x: 52, z: 74, r0: 42, r1: 62, h: 3.6 },
  { x: 58, z: -105, r0: 25, r1: 40, h: 21 },
];

export const FORT = { x0: 40, x1: 76, z0: -121, z1: -90, gate: 58 };

export const PLACES: { name: string; x: number; z: number }[] = [
  { name: "المدينة القديمة", x: 60, z: -14 },
  { name: "أبراج الطين", x: -73, z: 20 },
  { name: "قرية الجبل", x: -76, z: -70 },
  { name: "المزارع", x: 48, z: 76 },
  { name: "حصن الرماد", x: 58, z: -105 },
  { name: "الجسر الحجري", x: -17, z: -8 },
];

/** أحجار العقيق اليماني المخبأة: معرّف المبنى والطابق، أو نقطة حرة. */
export const AGATES: { id: string; at: string | Pt; floor?: number }[] = [
  { id: "a1", at: "s3", floor: 5 },
  { id: "a2", at: "s9", floor: 3 },
  { id: "a3", at: "s6", floor: 2 },
  { id: "a4", at: "h2", floor: 5 },
  { id: "a5", at: "h7", floor: 2 },
  { id: "a6", at: "m5", floor: 1 },
  { id: "a7", at: "m4", floor: 3 },
  { id: "a8", at: "n1", floor: 1 },
  { id: "a9", at: "n2", floor: 1 },
  { id: "a10", at: "n3", floor: 1 },
  { id: "a11", at: [-17.5, -8.5] },
  { id: "a12", at: "f1", floor: 3 },
];

/** منحنى Catmull-Rom لتنعيم الطرق ومجرى الوادي. */
export function curve(p: readonly Pt[], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[i];
    const c = p[i + 1];
    const d = p[Math.min(p.length - 1, i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (q: 0 | 1) =>
        0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  const l = p[p.length - 1];
  out.push([l[0], l[1]]);
  return out;
}
