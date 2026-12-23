import type { FoeType } from "../data/missions";
import type { WeaponId } from "../data/weapons";
import type { Tier } from "../render/materials";
import type { WeatherName } from "../world/atmos";

/**
 * حفظ محلي بلا إنترنت. كل سجل يُكتب مع إصدار وبصمة CRC32 ونسخة احتياطية سابقة؛
 * عند القراءة نتحقق من البصمة والبنية، وإن تلف السجل نستعيد النسخة الاحتياطية.
 */

export type Difficulty = "easy" | "normal" | "hard";

export interface Settings {
  quality: "auto" | Tier;
  showFps: boolean;
  fov: number;
  master: number;
  sfx: number;
  music: number;
  sens: number;
  aimSens: number;
  invertY: boolean;
  assist: boolean;
  autoFire: boolean;
  vibrate: boolean;
  btnSize: number;
  btnAlpha: number;
  difficulty: Difficulty;
}

export const DEFAULTS: Settings = {
  quality: "auto",
  showFps: false,
  fov: 66,
  master: 0.9,
  sfx: 1,
  music: 0.55,
  sens: 1,
  aimSens: 0.6,
  invertY: false,
  assist: true,
  autoFire: false,
  vibrate: true,
  btnSize: 1,
  btnAlpha: 0.75,
  difficulty: "normal",
};

export interface Profile {
  name: string;
  unlocked: number;
  best: Record<string, { score: number; stars: number }>;
  bestWave: number;
  agates: string[];
  scoreTotal: number;
  /** نتائج لم تُرسل بعد إلى اللوحة العامة */
  outbox: ScorePost[];
}

export interface ScorePost {
  runId: string;
  name: string;
  mode: "campaign" | "endless";
  level: number;
  score: number;
  kills: number;
  heads: number;
  accuracy: number;
  seconds: number;
  difficulty: Difficulty;
}

export const newProfile = (): Profile => ({ name: "", unlocked: 1, best: {}, bestWave: 0, agates: [], scoreTotal: 0, outbox: [] });

export interface GearSnap {
  id: WeaponId;
  mag: number;
  reserve: number;
}

export interface FoeSnap {
  t: FoeType;
  stay: boolean;
  hunt: boolean;
  x: number;
  y: number;
  z: number;
  hp: number;
}

export interface SaveGame {
  at: number;
  auto: boolean;
  mission: number;
  name: string;
  place: string;
  difficulty: Difficulty;
  objective: number;
  progress: number;
  done: number[];
  score: number;
  kills: number;
  heads: number;
  shots: number;
  hits: number;
  seconds: number;
  damage: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  bandages: number;
  gear: GearSnap[];
  cur: number;
  time: number;
  weather: WeatherName;
  foes: FoeSnap[];
  taken: string[];
  doors: string[];
  wave: number;
}

const PREFIX = "yemen-battle:";
const VERSION = 1;
export const SLOTS = ["auto", "1", "2", "3"] as const;
export type SlotId = (typeof SLOTS)[number];

let table: Uint32Array | null = null;
export function crc32(s: string): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    c = table[(c ^ code) & 0xff] ^ (c >>> 8);
    c = table[(c ^ (code >>> 8)) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface Kv {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const memory = new Map<string, string>();
const fallback: Kv = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

/** التخزين المحلي، أو ذاكرة مؤقتة إن كان محجوباً (التصفح الخاص). */
export function storage(): Kv {
  try {
    const k = `${PREFIX}t`;
    window.localStorage.setItem(k, "1");
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch {
    return fallback;
  }
}

export function pack(data: unknown): string {
  const body = JSON.stringify(data);
  return JSON.stringify({ v: VERSION, c: crc32(body), body });
}

export function unpack<T>(raw: string | null, valid: (d: unknown) => d is T): T | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as { v?: number; c?: number; body?: string };
    if (o.v !== VERSION || typeof o.body !== "string" || crc32(o.body) !== o.c) return null;
    const d: unknown = JSON.parse(o.body);
    return valid(d) ? d : null;
  } catch {
    return null;
  }
}

export function write(kv: Kv, key: string, data: unknown): boolean {
  const k = PREFIX + key;
  try {
    const old = kv.getItem(k);
    if (old) kv.setItem(`${k}.bak`, old);
    const s = pack(data);
    kv.setItem(k, s);
    return kv.getItem(k) === s;
  } catch {
    return false;
  }
}

export function read<T>(kv: Kv, key: string, valid: (d: unknown) => d is T): { data: T; restored: boolean } | null {
  const k = PREFIX + key;
  const a = unpack(kv.getItem(k), valid);
  if (a) return { data: a, restored: false };
  const b = unpack(kv.getItem(`${k}.bak`), valid);
  return b ? { data: b, restored: true } : null;
}

export function erase(kv: Kv, key: string) {
  kv.removeItem(PREFIX + key);
  kv.removeItem(`${PREFIX + key}.bak`);
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const GUNS = ["pistol", "ak", "german", "shotgun", "smg"];
const KINDS = ["scout", "gunman", "raider", "sniper", "heavy", "chief"];

export function isSave(d: unknown): d is SaveGame {
  if (!obj(d)) return false;
  for (const k of ["at", "mission", "objective", "score", "x", "y", "z", "yaw", "hp", "time", "cur", "kills", "seconds", "bandages", "wave", "progress"]) if (!num(d[k])) return false;
  if (!Array.isArray(d.gear) || !Array.isArray(d.foes) || !Array.isArray(d.taken) || !Array.isArray(d.doors) || !Array.isArray(d.done)) return false;
  if (!d.gear.every((g) => obj(g) && GUNS.includes(String(g.id)) && num(g.mag) && num(g.reserve) && g.mag >= 0 && g.reserve >= 0)) return false;
  if (!d.foes.every((f) => obj(f) && KINDS.includes(String(f.t)) && num(f.x) && num(f.y) && num(f.z) && num(f.hp))) return false;
  const hp = d.hp as number;
  return hp > 0 && hp <= 100 && Math.abs(d.x as number) < 130 && Math.abs(d.z as number) < 130 && ["easy", "normal", "hard"].includes(String(d.difficulty));
}

export function isProfile(d: unknown): d is Profile {
  return obj(d) && typeof d.name === "string" && num(d.unlocked) && obj(d.best) && Array.isArray(d.agates) && Array.isArray(d.outbox);
}

export const isSettings = (d: unknown): d is Partial<Settings> => obj(d);

/** يدمج الإعدادات المحفوظة مع الافتراضية ويضبط حدودها. */
export function cleanSettings(d: Partial<Settings> | null): Settings {
  const s = { ...DEFAULTS, ...(d ?? {}) };
  const lim = (v: number, a: number, b: number, f: number) => (num(v) ? Math.min(b, Math.max(a, v)) : f);
  s.fov = lim(s.fov, 55, 85, DEFAULTS.fov);
  for (const k of ["master", "sfx", "music"] as const) s[k] = lim(s[k], 0, 1, DEFAULTS[k]);
  s.sens = lim(s.sens, 0.2, 3, 1);
  s.aimSens = lim(s.aimSens, 0.2, 1.5, 0.6);
  s.btnSize = lim(s.btnSize, 0.8, 1.3, 1);
  s.btnAlpha = lim(s.btnAlpha, 0.3, 1, 0.75);
  if (!["auto", "low", "medium", "high"].includes(s.quality)) s.quality = "auto";
  if (!["easy", "normal", "hard"].includes(s.difficulty)) s.difficulty = "normal";
  return s;
}
