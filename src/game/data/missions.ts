import type { OutfitId } from "../actors/rig";
import type { WeatherName } from "../world/atmos";
import type { WeaponId } from "./weapons";

export type FoeType = "scout" | "gunman" | "raider" | "sniper" | "heavy" | "chief";

export interface FoeDef {
  name: string;
  outfit: OutfitId;
  weapon: WeaponId;
  hp: number;
  walk: number;
  run: number;
  sight: number;
  /** زمن رد الفعل قبل أول طلقة */
  react: number;
  /** تشتت التصويب بالراديان */
  acc: number;
  burst: [number, number];
  pause: [number, number];
  /** مدى القتال المفضل */
  pref: [number, number];
  dmg: number;
  pts: number;
  scale: number;
  cover: number;
}

export const FOES: Record<FoeType, FoeDef> = {
  scout: { name: "مستطلع", outfit: "scout", weapon: "pistol", hp: 55, walk: 1.5, run: 4.1, sight: 42, react: 1.05, acc: 0.05, burst: [1, 3], pause: [0.9, 1.7], pref: [6, 22], dmg: 7, pts: 100, scale: 0.98, cover: 0.35 },
  gunman: { name: "مسلح", outfit: "gunman", weapon: "ak", hp: 85, walk: 1.45, run: 4, sight: 50, react: 0.9, acc: 0.05, burst: [3, 5], pause: [1.1, 2.1], pref: [9, 32], dmg: 6.5, pts: 150, scale: 1, cover: 0.55 },
  raider: { name: "مقتحم", outfit: "raider", weapon: "shotgun", hp: 105, walk: 1.6, run: 4.9, sight: 40, react: 0.65, acc: 0.05, burst: [1, 1], pause: [1.1, 1.7], pref: [2.5, 9], dmg: 4, pts: 200, scale: 1.02, cover: 0.15 },
  sniper: { name: "قنّاص", outfit: "sniper", weapon: "german", hp: 70, walk: 1.3, run: 3.6, sight: 95, react: 2, acc: 0.014, burst: [1, 1], pause: [3.1, 4.4], pref: [22, 85], dmg: 26, pts: 250, scale: 1, cover: 0.3 },
  heavy: { name: "مدرّع", outfit: "heavy", weapon: "ak", hp: 230, walk: 1.2, run: 2.9, sight: 48, react: 0.95, acc: 0.058, burst: [6, 10], pause: [1.5, 2.4], pref: [6, 24], dmg: 6, pts: 350, scale: 1.08, cover: 0.12 },
  chief: { name: "زعيم الرماد", outfit: "chief", weapon: "ak", hp: 950, walk: 1.6, run: 4.4, sight: 80, react: 0.6, acc: 0.04, burst: [5, 9], pause: [1.1, 1.8], pref: [8, 28], dmg: 6.5, pts: 1500, scale: 1.09, cover: 0.45 },
};

/** موضع: نقطة على الأرض، أو غرفة في بيت (f = عدد الطوابق يعني السطح). */
export type At = readonly [number, number] | { h: string; f: number; r?: number };

export interface Spawn {
  t: FoeType;
  at: At;
  /** نقاط دورية؛ بدونها يتجول حول موضعه */
  go?: readonly (readonly [number, number])[];
  /** ثابت في موضعه (قناص) */
  stay?: boolean;
}

export type Goal =
  | { k: "weapon"; id: WeaponId; at: At; text: string; add?: Spawn[] }
  | { k: "clear"; text: string; add?: Spawn[] }
  | { k: "hold"; at: readonly [number, number]; r: number; secs: number; text: string; add?: Spawn[] }
  | { k: "collect"; name: string; items: At[]; text: string; add?: Spawn[] }
  | { k: "use"; name: string; verb: string; items: At[]; secs: number; look: "cache" | "lantern"; text: string; add?: Spawn[] }
  | { k: "reach"; at: readonly [number, number]; r: number; text: string; add?: Spawn[] }
  | { k: "waves"; text: string; sets: Spawn[][] }
  | { k: "boss"; text: string; add?: Spawn[] }
  | { k: "endless"; text: string }
  | { k: "roam"; text: string };

export interface Mission {
  id: number;
  name: string;
  place: string;
  brief: string;
  time: number;
  weather: WeatherName;
  /** طقس يتغير بعد أول هدف */
  later?: WeatherName;
  start: readonly [number, number, number];
  par: number;
  foes: Spawn[];
  goals: Goal[];
  gear: WeaponId[];
  loot: { w?: WeaponId; i?: "ammo" | "med"; at: At }[];
}

const S = Math.PI;

export const ENDLESS = 100;
export const ROAM = 101;

export const MISSIONS: Mission[] = [
  {
    id: 1,
    name: "طلائع الرماد",
    place: "المزارع",
    brief: "تسلل مستطلعو العصابة إلى الحقول ليلاً. خذ البندقية من المخزن وأبعدهم عن القرية.",
    time: 8.4,
    weather: "clear",
    start: [46, 117, S],
    par: 210,
    gear: ["pistol"],
    foes: [
      { t: "scout", at: [56, 82], go: [[56, 82], [50, 71], [60, 68]] },
      { t: "scout", at: [24, 78], go: [[24, 78], [36, 77], [40, 86]] },
      { t: "scout", at: [48, 54], go: [[48, 54], [44, 44], [56, 52]] },
      { t: "scout", at: [70, 69], go: [[70, 69], [78, 75], [64, 78]] },
    ],
    goals: [
      { k: "weapon", id: "ak", at: { h: "r2", f: 0 }, text: "خذ الآلي من المخزن الكبير" },
      { k: "clear", text: "أبعد المستطلعين عن المزارع" },
    ],
    loot: [{ i: "med", at: { h: "r1", f: 0 } }, { i: "ammo", at: [42, 70] }, { i: "ammo", at: { h: "r3", f: 0 } }],
  },
  {
    id: 2,
    name: "بئر الساحة",
    place: "المدينة القديمة",
    brief: "سيطرت العصابة على بئر المدينة ومنعت الماء عن أهلها. اعبر البوابة وثبّت موقعك عند البئر حتى يصل الأهالي.",
    time: 9.4,
    weather: "clear",
    start: [41, 25, S],
    par: 240,
    gear: ["pistol", "ak"],
    foes: [
      { t: "scout", at: [52, -13], go: [[52, -13], [58, -6], [50, -18]] },
      { t: "gunman", at: [61, -21], go: [[61, -21], [55, -25], [63, -9]] },
      { t: "scout", at: [73, -13], go: [[73, -13], [73, -24], [75, -3]] },
      { t: "scout", at: { h: "s8", f: 1 } },
    ],
    goals: [
      { k: "reach", at: [51, -6], r: 6, text: "ادخل المدينة من بوابتها" },
      {
        k: "hold",
        at: [55.2, -9.4],
        r: 9,
        secs: 40,
        text: "اثبت قرب البئر",
        add: [
          { t: "scout", at: [32, -22] },
          { t: "gunman", at: [28, -18] },
          { t: "scout", at: [66, -44] },
          { t: "gunman", at: [88, -14] },
        ],
      },
      { k: "clear", text: "أخرج من تبقى منهم" },
    ],
    loot: [{ i: "ammo", at: [57.6, -13.6] }, { i: "med", at: { h: "s8", f: 0 } }, { w: "shotgun", at: { h: "s1", f: 0 } }],
  },
  {
    id: 3,
    name: "المخطوطات المسروقة",
    place: "المدينة القديمة",
    brief: "نُهبت مخطوطات دار الكتب ووُزعت على ثلاثة بيوت. اصعد الدرج وفتش الغرف وأعدها.",
    time: 15.4,
    weather: "clear",
    start: [38, -20, S / 2],
    par: 330,
    gear: ["pistol", "ak"],
    foes: [
      { t: "gunman", at: { h: "s3", f: 1 } },
      { t: "scout", at: { h: "s3", f: 3 } },
      { t: "raider", at: { h: "s5", f: 1 } },
      { t: "scout", at: { h: "s5", f: 2 } },
      { t: "gunman", at: { h: "s7", f: 1 } },
      { t: "scout", at: [57, -22], go: [[57, -22], [64, -27], [51, -29]] },
      { t: "gunman", at: [73.5, -17], go: [[73.5, -17], [73, -28], [73, -3]] },
      { t: "scout", at: [58, -7], go: [[58, -7], [64, -4], [51, -8]] },
    ],
    goals: [
      { k: "collect", name: "مخطوطة", items: [{ h: "s3", f: 3 }, { h: "s5", f: 2, r: 1 }, { h: "s7", f: 1, r: 1 }], text: "اجمع المخطوطات من الطوابق العليا" },
      { k: "reach", at: [41, 20], r: 6, text: "اخرج بها من بوابة المدينة", add: [{ t: "gunman", at: [40, 8] }, { t: "raider", at: [36, 14] }] },
    ],
    loot: [{ i: "ammo", at: { h: "s3", f: 1, r: 1 } }, { i: "med", at: { h: "s5", f: 0 } }, { w: "smg", at: { h: "s4", f: 1 } }, { i: "ammo", at: { h: "s7", f: 0 } }],
  },
  {
    id: 4,
    name: "غبار الوادي",
    place: "الجسر الحجري",
    brief: "هبّت عاصفة غبار ونصبت العصابة كميناً في مجرى الوادي. الرؤية قصيرة، فاسمع خطواتهم قبل أن تراهم.",
    time: 13,
    weather: "dust",
    start: [21, -14, -S / 2],
    par: 270,
    gear: ["ak", "shotgun"],
    foes: [
      { t: "gunman", at: [-6, 2], go: [[-6, 2], [2, -4], [-8, 14]] },
      { t: "scout", at: [-14, 22], go: [[-14, 22], [-20, 30], [-12, 12]] },
      { t: "raider", at: [-17, -8] },
      { t: "gunman", at: [-26, -18], go: [[-26, -18], [-34, -8], [-28, -28]] },
      { t: "scout", at: [-34, 4], go: [[-34, 4], [-40, 8], [-32, 14]] },
      { t: "raider", at: [-40, 14], go: [[-40, 14], [-46, 6], [-38, 24]] },
      { t: "gunman", at: [-47, 20], go: [[-47, 20], [-47, 10]] },
      { t: "scout", at: [-24, 24] },
    ],
    goals: [
      { k: "reach", at: [-17, -8.2], r: 5, text: "اعبر إلى الجسر الحجري", add: [{ t: "raider", at: [-22, 8] }] },
      { k: "clear", text: "اكسر الكمين" },
    ],
    loot: [{ i: "ammo", at: [2, -7] }, { i: "med", at: [-24, 2] }, { i: "ammo", at: [-36, 6] }, { i: "med", at: [-12, 32] }],
  },
  {
    id: 5,
    name: "أبراج الطين",
    place: "أبراج الطين",
    brief: "تخزن العصابة ذخيرتها داخل البيوت الطينية. أتلف الصناديق الثلاثة، واحذر القناص على سطح البرج الأول.",
    time: 11.2,
    weather: "cloudy",
    start: [-42, 13, -S / 2],
    par: 360,
    gear: ["ak", "german"],
    foes: [
      { t: "sniper", at: { h: "h1", f: 5 }, stay: true },
      { t: "gunman", at: [-58, 17], go: [[-58, 17], [-72, 17], [-66, 6]] },
      { t: "raider", at: { h: "h2", f: 1 } },
      { t: "gunman", at: { h: "h5", f: 0 } },
      { t: "scout", at: [-88, 17], go: [[-88, 17], [-79, 17], [-92, 28]] },
      { t: "gunman", at: [-74, 29.5], go: [[-74, 29.5], [-62, 30], [-86, 30]] },
      { t: "raider", at: { h: "h7", f: 1 } },
      { t: "scout", at: { h: "h7", f: 0 } },
      { t: "gunman", at: [-68, 28] },
      { t: "scout", at: [-56, 33], go: [[-56, 33], [-57, 24]] },
    ],
    goals: [
      { k: "use", name: "صندوق ذخيرة", verb: "أتلف الصندوق", items: [{ h: "h2", f: 1 }, { h: "h5", f: 0 }, { h: "h7", f: 1 }], secs: 2, look: "cache", text: "أتلف صناديق الذخيرة" },
      { k: "clear", text: "طهّر الأزقة", add: [{ t: "gunman", at: [-46, 18] }, { t: "raider", at: [-44, 24] }] },
    ],
    loot: [{ i: "ammo", at: [-56, 19.5] }, { i: "med", at: { h: "h3", f: 0 } }, { i: "ammo", at: { h: "h5", f: 1 } }, { i: "med", at: { h: "h8", f: 0 } }],
  },
  {
    id: 6,
    name: "مدرجات الجبل",
    place: "قرية الجبل",
    brief: "يتحكم القناصة بماجل القرية من الأسطح. اصعد بين المدرجات مع الغروب واستعد الماء.",
    time: 16.9,
    weather: "clear",
    start: [-53.5, -29, S * 0.96],
    par: 360,
    gear: ["ak", "german"],
    foes: [
      { t: "sniper", at: { h: "m2", f: 3 }, stay: true },
      { t: "sniper", at: { h: "m4", f: 3 }, stay: true },
      { t: "gunman", at: [-58, -51], go: [[-58, -51], [-68, -56], [-52, -46]] },
      { t: "scout", at: [-70, -57], go: [[-70, -57], [-80, -57]] },
      { t: "raider", at: { h: "m1", f: 0 } },
      { t: "gunman", at: [-82, -62], go: [[-82, -62], [-80, -72]] },
      { t: "heavy", at: [-73, -71.5], go: [[-73, -71.5], [-79, -74]] },
      { t: "scout", at: { h: "m3", f: 1 } },
      { t: "gunman", at: [-77, -80] },
    ],
    goals: [
      { k: "reach", at: [-70, -57], r: 6, text: "اصعد إلى مدخل القرية" },
      { k: "hold", at: [-70.5, -71], r: 8, secs: 45, text: "استعد ماجل القرية", add: [{ t: "gunman", at: [-88, -72] }, { t: "raider", at: [-58, -48] }, { t: "sniper", at: { h: "m5", f: 2 }, stay: true }] },
      { k: "clear", text: "أنزل آخر القناصة" },
    ],
    loot: [{ i: "med", at: { h: "m1", f: 0, r: 1 } }, { i: "ammo", at: [-66, -61.5] }, { i: "ammo", at: { h: "m2", f: 0 } }, { i: "med", at: { h: "m4", f: 0 } }],
  },
  {
    id: 7,
    name: "قناديل المدينة",
    place: "المدينة القديمة",
    brief: "انقطع النور عن المدينة. أشعل القناديل الأربعة ليعرف الأهالي أن الطريق آمن. الليل يخفيك كما يخفيهم.",
    time: 20.3,
    weather: "clear",
    start: [94, -13.5, -S / 2],
    par: 420,
    gear: ["ak", "smg"],
    foes: [
      { t: "gunman", at: [73, -12], go: [[73, -12], [73, -26], [75, -2]] },
      { t: "heavy", at: [57, -15], go: [[57, -15], [51, -22], [62, -7]] },
      { t: "raider", at: { h: "s6", f: 1 } },
      { t: "scout", at: { h: "s6", f: 3 } },
      { t: "gunman", at: { h: "s8", f: 1 } },
      { t: "sniper", at: { h: "s8", f: 3 }, stay: true },
      { t: "scout", at: [50, -8], go: [[50, -8], [47, -2], [56, -4]] },
      { t: "gunman", at: [51, -30], go: [[51, -30], [52, -21], [64, -27]] },
      { t: "raider", at: [64, -40], go: [[64, -40], [64, -28]] },
      { t: "scout", at: { h: "s1", f: 1 } },
      { t: "gunman", at: { h: "s1", f: 2 } },
    ],
    goals: [
      { k: "use", name: "قنديل", verb: "أشعل القنديل", items: [{ h: "s6", f: 3 }, { h: "s8", f: 3 }, { h: "s1", f: 2 }, [59, -20.5]], secs: 1.2, look: "lantern", text: "أشعل قناديل المدينة" },
      { k: "clear", text: "أخرج العصابة من الأزقة", add: [{ t: "heavy", at: [36, -20] }, { t: "raider", at: [40, 10] }] },
    ],
    loot: [{ i: "ammo", at: { h: "s6", f: 0 } }, { i: "med", at: { h: "s6", f: 2 } }, { i: "ammo", at: [54, -12] }, { i: "med", at: { h: "s8", f: 0 } }, { i: "ammo", at: { h: "s1", f: 1, r: 1 } }],
  },
  {
    id: 8,
    name: "ليلة المطر",
    place: "المزارع",
    brief: "يريدون إحراق المخزن قبل الحصاد. قاتل من خلف الأسوار الحجرية حتى تنكسر أربع موجات.",
    time: 22.4,
    weather: "rain",
    later: "storm",
    start: [42.5, 65, S / 2],
    par: 420,
    gear: ["ak", "shotgun", "german"],
    foes: [],
    goals: [
      {
        k: "waves",
        text: "احمِ المخزن",
        sets: [
          [{ t: "scout", at: [46, 34] }, { t: "scout", at: [50, 30] }, { t: "gunman", at: [40, 30] }, { t: "scout", at: [58, 32] }],
          [{ t: "raider", at: [84, 74] }, { t: "gunman", at: [88, 70] }, { t: "gunman", at: [80, 86] }, { t: "scout", at: [70, 92] }, { t: "raider", at: [90, 62] }],
          [{ t: "heavy", at: [2, 73] }, { t: "gunman", at: [6, 80] }, { t: "gunman", at: [8, 68] }, { t: "raider", at: [14, 44] }, { t: "scout", at: [12, 84] }, { t: "scout", at: [18, 100] }],
          [{ t: "heavy", at: [46, 112] }, { t: "raider", at: [40, 108] }, { t: "raider", at: [52, 34] }, { t: "gunman", at: [84, 72] }, { t: "gunman", at: [6, 74] }, { t: "sniper", at: [60, 110] }, { t: "gunman", at: [36, 30] }],
        ],
      },
    ],
    loot: [{ i: "ammo", at: { h: "r2", f: 0 } }, { i: "med", at: [40.5, 69] }, { i: "ammo", at: [46, 60] }, { i: "med", at: { h: "r1", f: 0 } }, { i: "ammo", at: [30, 74] }],
  },
  {
    id: 9,
    name: "الطريق إلى الحصن",
    place: "حصن الرماد",
    brief: "الضباب يغطي الطريق الشمالي. تجاوز المتاريس وافتح الطريق إلى بوابة الحصن.",
    time: 5.7,
    weather: "fog",
    start: [64.5, -40, S],
    par: 420,
    gear: ["ak", "german"],
    foes: [
      { t: "gunman", at: [73, -53], go: [[73, -53], [70, -46]] },
      { t: "heavy", at: [73, -59], go: [[73, -59], [66, -64]] },
      { t: "scout", at: [68, -61] },
      { t: "raider", at: [57, -69], go: [[57, -69], [64, -67]] },
      { t: "gunman", at: [48, -73], go: [[48, -73], [45, -80]] },
      { t: "scout", at: [46, -78] },
      { t: "gunman", at: [54, -86], go: [[54, -86], [62, -87]] },
      { t: "heavy", at: [58, -88] },
      { t: "raider", at: [62, -86] },
      { t: "gunman", at: [49, -84] },
    ],
    goals: [
      { k: "reach", at: [66, -65], r: 6, text: "تجاوز المتاريس الأولى", add: [{ t: "raider", at: [50, -70] }] },
      { k: "clear", text: "أسقط حراس البوابة", add: [{ t: "gunman", at: [58, -96] }, { t: "heavy", at: [55, -97] }] },
      { k: "reach", at: [58, -91], r: 4, text: "ادخل بوابة الحصن" },
    ],
    loot: [{ i: "ammo", at: [73.4, -56.6] }, { i: "med", at: [61, -67.4] }, { i: "ammo", at: [48.6, -75.4] }, { i: "med", at: [50, -88] }],
  },
  {
    id: 10,
    name: "زعيم الرماد",
    place: "حصن الرماد",
    brief: "لم يبق إلا الزعيم وحرسه داخل الأسوار. كلما ضعف استدعى رجاله. أنهِ حكم الرماد على الوادي.",
    time: 17.5,
    weather: "cloudy",
    later: "storm",
    start: [49, -76, S * 0.95],
    par: 420,
    gear: ["ak", "german", "shotgun"],
    foes: [
      { t: "chief", at: [58, -102.5] },
      { t: "gunman", at: [50, -96], go: [[50, -96], [46, -104]] },
      { t: "gunman", at: [66, -96], go: [[66, -96], [70, -104]] },
      { t: "heavy", at: [58, -97] },
      { t: "sniper", at: { h: "f1", f: 3 }, stay: true },
      { t: "raider", at: [46, -110] },
      { t: "raider", at: [71, -110] },
      { t: "gunman", at: { h: "f1", f: 1 } },
    ],
    goals: [{ k: "boss", text: "أسقط زعيم الرماد" }, { k: "clear", text: "أخرج آخر رجاله من الحصن" }],
    loot: [{ i: "ammo", at: [48.6, -99.4] }, { i: "med", at: [67, -99] }, { i: "ammo", at: [51, -106] }, { i: "med", at: { h: "f1", f: 0 } }, { i: "ammo", at: { h: "f1", f: 0, r: 1 } }, { i: "med", at: [72, -108] }],
  },
];

export const ENDLESS_MISSION: Mission = {
  id: ENDLESS,
  name: "صمود الوادي",
  place: "المدينة القديمة",
  brief: "موجات لا تنتهي، وكل موجة أقسى من سابقتها. كم موجة تصمد؟",
  time: 16,
  weather: "clear",
  start: [57, -13, S],
  par: 0,
  gear: ["pistol", "ak"],
  foes: [],
  goals: [{ k: "endless", text: "اصمد أمام الموجات" }],
  loot: [{ w: "shotgun", at: { h: "s1", f: 0 } }, { w: "smg", at: { h: "s8", f: 0 } }, { w: "german", at: { h: "s11", f: 0 } }, { i: "med", at: { h: "s3", f: 0 } }, { i: "ammo", at: [57.6, -13.6] }],
};

export const ROAM_MISSION: Mission = {
  id: ROAM,
  name: "جولة في الوادي",
  place: "وادي السدر",
  brief: "تجوّل بلا قتال: ادخل البيوت، اصعد الأسطح، وابحث عن أحجار العقيق الاثني عشر.",
  time: 8.2,
  weather: "clear",
  start: [46, 108, S],
  par: 0,
  gear: ["pistol", "ak", "german"],
  foes: [],
  goals: [{ k: "roam", text: "استكشف الوادي" }],
  loot: [],
};

export const missionById = (id: number): Mission => (id === ENDLESS ? ENDLESS_MISSION : id === ROAM ? ROAM_MISSION : (MISSIONS.find((m) => m.id === id) ?? MISSIONS[0]));

/** مداخل الموجات في وضع الصمود */
export const GATES: readonly (readonly [number, number])[] = [
  [41, 14],
  [30, -20],
  [28, -28],
  [64, -56],
  [70, -46],
  [90, -14],
  [88, -4],
  [90, -26],
];

/** تركيبة موجة الصمود رقم n: العدد والأنواع يزدادان معاً. */
export function endlessWave(n: number, pick: (l: FoeType[]) => FoeType): FoeType[] {
  const count = Math.min(16, 3 + Math.floor(n * 1.15));
  const pool: FoeType[] = ["scout", "scout"];
  if (n >= 2) pool.push("gunman", "gunman");
  if (n >= 3) pool.push("raider");
  if (n >= 5) pool.push("gunman", "raider", "heavy");
  if (n >= 7) pool.push("heavy", "raider");
  const out = Array.from({ length: count }, () => pick(pool));
  if (n % 5 === 0) out[0] = "chief";
  return out;
}

/** معاملات الصعوبة حسب رقم المستوى: كل مستوى أصعب مما قبله. */
export function scaling(level: number) {
  const k = Math.max(0, level - 1);
  return {
    hp: 1 + k * 0.06,
    dmg: 1 + k * 0.045,
    acc: 1 / (1 + k * 0.035),
    react: 1 / (1 + k * 0.06),
    shooters: Math.min(5, 2 + Math.floor(k / 3)),
  };
}

export const DIFF = {
  easy: { name: "سهل", dmg: 0.6, hp: 0.85, score: 0.8 },
  normal: { name: "عادي", dmg: 1, hp: 1, score: 1 },
  hard: { name: "صعب", dmg: 1.5, hp: 1.2, score: 1.35 },
} as const;
