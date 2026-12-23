// جدول الأسلحة الموحّد. لإضافة سلاح جديد: أضف معرّفاً وصفاً هنا ومجسماً في combat/guns.ts فقط.

export type WeaponId = "pistol" | "ak" | "german" | "shotgun" | "smg";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  note: string;
  damage: number;
  /** مضاعف إصابة الرأس */
  head: number;
  rpm: number;
  auto: boolean;
  mag: number;
  reserve: number;
  /** زمن التلقيم بالثواني (لكل طلقة عند shells) */
  reload: number;
  shells?: boolean;
  pellets: number;
  /** نصف زاوية التشتت بالراديان: من الخصر، وعند التصويب */
  hip: number;
  aim: number;
  bloom: number;
  bloomMax: number;
  kick: number;
  side: number;
  /** مدى الضرر الكامل، ثم المدى الأقصى والضرر المتبقي عنده */
  near: number;
  far: number;
  minMul: number;
  /** زاوية الرؤية عند التصويب */
  fov: number;
  move: number;
  /** نصف قطر سماع الطلقة */
  noise: number;
  oneHand?: boolean;
  bolt?: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: {
    id: "pistol",
    name: "المسدس",
    note: "خفيف وسريع التلقيم، مناسب للغرف الضيقة",
    damage: 27,
    head: 2.2,
    rpm: 330,
    auto: false,
    mag: 12,
    reserve: 72,
    reload: 1.35,
    pellets: 1,
    hip: 0.03,
    aim: 0.007,
    bloom: 0.011,
    bloomMax: 0.05,
    kick: 0.019,
    side: 0.008,
    near: 16,
    far: 48,
    minMul: 0.45,
    fov: 52,
    move: 0.95,
    noise: 38,
    oneHand: true,
  },
  ak: {
    id: "ak",
    name: "الآلي",
    note: "بندقية آلية متوازنة لكل المسافات",
    damage: 25,
    head: 2,
    rpm: 580,
    auto: true,
    mag: 30,
    reserve: 150,
    reload: 2.2,
    pellets: 1,
    hip: 0.04,
    aim: 0.0075,
    bloom: 0.0055,
    bloomMax: 0.042,
    kick: 0.0125,
    side: 0.007,
    near: 32,
    far: 90,
    minMul: 0.55,
    fov: 44,
    move: 0.85,
    noise: 58,
  },
  german: {
    id: "german",
    name: "الجرمل",
    note: "بندقية قديمة بترباس يدوي، ضرر كبير ومدى بعيد",
    damage: 92,
    head: 2.4,
    rpm: 44,
    auto: false,
    mag: 5,
    reserve: 35,
    reload: 2.7,
    pellets: 1,
    hip: 0.055,
    aim: 0.0012,
    bloom: 0.03,
    bloomMax: 0.05,
    kick: 0.045,
    side: 0.012,
    near: 80,
    far: 150,
    minMul: 0.8,
    fov: 24,
    move: 0.78,
    noise: 75,
    bolt: true,
  },
  shotgun: {
    id: "shotgun",
    name: "الخرطوش",
    note: "ثماني كريات في الطلقة، حاسم داخل البيوت",
    damage: 14,
    head: 1.5,
    rpm: 72,
    auto: false,
    mag: 6,
    reserve: 36,
    reload: 0.52,
    shells: true,
    pellets: 8,
    hip: 0.062,
    aim: 0.04,
    bloom: 0.01,
    bloomMax: 0.03,
    kick: 0.042,
    side: 0.014,
    near: 9,
    far: 30,
    minMul: 0.2,
    fov: 54,
    move: 0.86,
    noise: 58,
    bolt: true,
  },
  smg: {
    id: "smg",
    name: "الرشاش القصير",
    note: "معدل نار مرتفع أثناء الحركة",
    damage: 17,
    head: 1.8,
    rpm: 840,
    auto: true,
    mag: 32,
    reserve: 160,
    reload: 1.8,
    pellets: 1,
    hip: 0.034,
    aim: 0.014,
    bloom: 0.004,
    bloomMax: 0.036,
    kick: 0.0085,
    side: 0.0065,
    near: 17,
    far: 55,
    minMul: 0.4,
    fov: 52,
    move: 0.95,
    noise: 44,
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const MAX_SLOTS = 3;
