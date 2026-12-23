import type { WeaponId } from "../data/weapons";
import type { Tier } from "../render/materials";

export type Phase = "loading" | "menu" | "playing" | "paused" | "dead" | "won";

export interface SlotView {
  id: WeaponId;
  mag: number;
  reserve: number;
}

export interface Result {
  missionId: number;
  name: string;
  endless: boolean;
  kills: number;
  heads: number;
  accuracy: number;
  seconds: number;
  damage: number;
  lines: { label: string; pts: number }[];
  total: number;
  stars: number;
  best: boolean;
  next: number | null;
  runId: string;
  wave: number;
  difficulty: "easy" | "normal" | "hard";
}

/** الحالة التي تعرضها الواجهة. المحرك يكتب فيها، وReact يقرأ منها فقط. */
export interface Ui {
  phase: Phase;
  load: number;
  loadText: string;
  error: string | null;
  hp: number;
  stamina: number;
  bandages: number;
  healing: number;
  slots: SlotView[];
  cur: number;
  reload: number;
  score: number;
  combo: number;
  level: number;
  mission: string;
  place: string;
  objective: string;
  now: number;
  max: number;
  timer: number | null;
  foes: number;
  prompt: string | null;
  promptHold: number;
  toasts: { id: number; text: string; tone: "info" | "good" | "warn" }[];
  pops: { id: number; text: string; pts: number }[];
  detect: 0 | 1 | 2;
  aim: boolean;
  crouch: boolean;
  touch: boolean;
  locked: boolean;
  fps: number;
  tier: Tier;
  scale: number;
  clock: string;
  weather: string;
  agates: number;
  boss: number | null;
  result: Result | null;
  card: { n: number; name: string; place: string; brief: string } | null;
}

export const initialUi: Ui = {
  phase: "loading",
  load: 0,
  loadText: "",
  error: null,
  hp: 100,
  stamina: 100,
  bandages: 0,
  healing: 0,
  slots: [],
  cur: 0,
  reload: -1,
  score: 0,
  combo: 1,
  level: 1,
  mission: "",
  place: "",
  objective: "",
  now: 0,
  max: 0,
  timer: null,
  foes: 0,
  prompt: null,
  promptHold: 0,
  toasts: [],
  pops: [],
  detect: 0,
  aim: false,
  crouch: false,
  touch: false,
  locked: false,
  fps: 0,
  tier: "medium",
  scale: 1,
  clock: "",
  weather: "",
  agates: 0,
  boss: null,
  result: null,
  card: null,
};

export class Store<T extends object> {
  private subs = new Set<() => void>();
  constructor(private value: T) {}
  get = (): T => this.value;
  set(p: Partial<T>) {
    let dirty = false;
    for (const k in p) {
      if (!Object.is(this.value[k], p[k])) {
        dirty = true;
        break;
      }
    }
    if (!dirty) return;
    this.value = { ...this.value, ...p };
    this.subs.forEach((f) => f());
  }
  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
}
