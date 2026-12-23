import type * as THREE from "three";
import type { Enemy } from "../actors/enemy";
import type { Player } from "../actors/player";
import type { AudioEngine } from "../audio/audio";
import type { Rng } from "../core/math";
import type { scaling } from "../data/missions";
import type { WeaponDef } from "../data/weapons";
import type { Materials } from "../render/materials";
import type { World } from "../world/world";

/** ما يحتاجه اللاعب والخصوم من اللعبة، دون الاعتماد على صنف Game نفسه. */
export interface Arena {
  world: World;
  audio: AudioEngine;
  mats: Materials;
  rng: Rng;
  player: Player;
  foes: Enemy[];
  scale: ReturnType<typeof scaling>;
  /** معامل الضرر من مستوى الصعوبة المختار */
  hurtMul: number;
  /** مدى الرؤية الحالي 0..1 حسب الليل والطقس */
  visibility: number;
  /** عدد من يطلقون النار في هذه اللحظة */
  shooters: number;
  /** مسار بميزانية محدودة لكل إطار؛ undefined تعني أعد المحاولة لاحقاً */
  path(x: number, y: number, z: number, tx: number, ty: number, tz: number): Float32Array | null | undefined;
  foeShot(e: Enemy, from: THREE.Vector3, dir: THREE.Vector3): void;
  foeDown(e: Enemy, head: boolean): void;
  playerShot(def: WeaponDef): void;
  /** صوت مسموع ينبّه الخصوم القريبين */
  noise(x: number, y: number, z: number, radius: number): void;
  playerHurt(amount: number, fromX: number, fromZ: number): void;
  playerDown(): void;
  toast(text: string, tone?: "info" | "good" | "warn"): void;
  shake(k: number): void;
  buzz(ms: number): void;
}
