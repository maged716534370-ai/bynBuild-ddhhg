import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { Enemy } from "./actors/enemy";
import { Player, type Slot } from "./actors/player";
import { AudioEngine } from "./audio/audio";
import { Input } from "./core/input";
import { Rng, clamp, damp, lerp, sat, smooth, wrapAngle } from "./core/math";
import { type Result, Store, type Ui, initialUi } from "./core/store";
import { type At, DIFF, ENDLESS, GATES, type Goal, MISSIONS, type Mission, ROAM, type Spawn, endlessWave, missionById, scaling } from "./data/missions";
import { WEAPONS, type WeaponDef, type WeaponId } from "./data/weapons";
import { Materials, type Tier } from "./render/materials";
import { patchShaders } from "./render/patch";
import type { Arena } from "./systems/arena";
import { Rig } from "./systems/camera";
import { type Loot, LootField, UseSpot, zoneRing } from "./systems/loot";
import { Quality, detectTier } from "./systems/quality";
import {
  type Difficulty,
  type Kv,
  type Profile,
  type SaveGame,
  type Settings,
  type SlotId,
  cleanSettings,
  erase,
  isProfile,
  isSave,
  isSettings,
  newProfile,
  read,
  storage,
  write,
} from "./systems/save";
import { WEATHER_AR } from "./world/atmos";
import { SOFT } from "./world/collision";
import { AGATES, PLACES } from "./world/layout";
import { World } from "./world/world";

interface Mark {
  x: number;
  y: number;
  z: number;
}

interface Run {
  m: Mission;
  diff: Difficulty;
  gi: number;
  now: number;
  done: Set<number>;
  score: number;
  kills: number;
  heads: number;
  shots: number;
  hits: number;
  seconds: number;
  damage: number;
  combo: number;
  comboT: number;
  wave: number;
  waveT: number;
  taken: Set<string>;
  spots: UseSpot[];
  ring: THREE.Mesh | null;
  marks: Mark[];
  bossCall: number;
  runId: string;
  debug: boolean;
}

/** عناصر DOM يحدّثها المحرك مباشرة كل إطار دون المرور بـ React. */
export interface HudRefs {
  marks?: HTMLElement | null;
  cross?: HTMLElement | null;
  hit?: HTMLElement | SVGElement | null;
  hurt?: HTMLElement | null;
  dir?: HTMLElement | null;
  map?: HTMLCanvasElement | null;
  bigMap?: HTMLCanvasElement | null;
}

interface UseTarget {
  text: string;
  hold: number;
  key: string;
  act: () => void;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const LEVEL_LABEL = (m: Mission, wave: number) => (m.id === ENDLESS ? Math.max(1, wave) : m.id === ROAM ? 0 : m.id);

export class Game implements Arena {
  readonly store = new Store<Ui>({ ...initialUi });
  readonly input = new Input();
  readonly audio = new AudioEngine();
  readonly rng = new Rng((Date.now() ^ 0x5bd1e995) >>> 0);
  readonly hud: HudRefs = {};
  settings: Settings;
  profile: Profile;
  world!: World;
  mats!: Materials;
  player!: Player;
  foes: Enemy[] = [];
  scale = scaling(1);
  hurtMul = 1;
  visibility = 1;
  shooters = 0;
  loot!: LootField;

  private kv: Kv;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(66, 1.6, 0.08, 1250);
  private rig!: Rig;
  private quality!: Quality;
  private composer: EffectComposer | null = null;
  private run: Run | null = null;
  private raf = 0;
  private last = 0;
  private paths = 0;
  private indoors = false;
  private indoorT = 0;
  private hudT = 0;
  private mapT = 0;
  private use: UseTarget | null = null;
  private useT = 0;
  private useKey = "";
  private uid = 1;
  private hitT = 0;
  private hurtV = 0;
  private hurtA = 0;
  private recent = 0;
  private cardT: ReturnType<typeof setTimeout> | undefined;
  private wellT = 0;
  private deadT = 0;
  private menuT = 0;
  private slow = 0;
  private thunderT = 9;
  private goatT = 4;
  private envT = 0;
  private wake: { release: () => Promise<void> } | null = null;
  private reduce = false;
  private host: HTMLElement | null = null;
  private ro: ResizeObserver | null = null;
  private frameNo = 0;
  gpu = "";
  debug = false;

  constructor() {
    this.kv = storage();
    this.settings = cleanSettings(read(this.kv, "settings", isSettings)?.data ?? null);
    this.profile = { ...newProfile(), ...(read(this.kv, "profile", isProfile)?.data ?? {}) };
  }

  // ------------------------------------------------------------------ التهيئة

  async init(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.host = host;
    patchShaders();
    const probe = document.createElement("canvas").getContext("webgl2");
    if (!probe) throw new Error("webgl2");
    const det = detectTier(probe);
    probe.getExtension("WEBGL_lose_context")?.loseContext();
    this.gpu = det.gpu;
    const set = this.settings.quality;
    const tier = set === "auto" ? det.tier : set;
    this.quality = new Quality(tier, det.cap);
    this.quality.auto = set === "auto";
    this.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const r = new THREE.WebGLRenderer({ canvas, antialias: tier !== "low", powerPreference: "high-performance", stencil: false });
    this.renderer = r;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.CustomToneMapping;
    r.info.autoReset = false;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.pause();
      this.store.set({ error: "context" });
    });

    this.mats = new Materials(tier, r.capabilities.getMaxAnisotropy());
    this.world = await World.create(this.scene, this.mats, async (t, label) => {
      this.store.set({ load: t, loadText: label });
      await new Promise((ok) => setTimeout(ok, 0));
    });
    this.world.onDoor = (d, open) => this.audio.play(open ? "open" : "close", { at: { x: d.cx, y: d.y + 1, z: d.cz }, gain: 0.55, ref: 3 });
    this.loot = new LootField(this.world, this.mats);
    this.player = new Player(this);
    this.rig = new Rig(this.cam, this.world.col);
    this.rig.calm = this.reduce;

    this.input.attach(canvas);
    this.input.onTouch = (t) => this.store.set({ touch: t });
    this.input.onLock = (l) => this.store.set({ locked: l });
    this.input.onUnlock = () => {
      if (this.store.get().phase === "playing") this.pause();
    };
    this.input.touch = window.matchMedia("(pointer: coarse)").matches;
    this.store.set({ touch: this.input.touch, tier, agates: this.profile.agates.length });
    document.addEventListener("visibilitychange", this.onVis);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.applyTier(tier, false);
    this.toMenu();
    // تجميع برامج التظليل قبل إظهار القائمة حتى لا يتقطع أول مشهد
    this.menuTick(0.01);
    this.store.set({ load: 0.985, loadText: "صقل زجاج القمريات" });
    await this.precompile();
    this.render();
    this.store.set({ load: 1, phase: "menu" });
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** يجهّز كل برامج التظليل بالتوازي، بحد زمني كي لا يعلق التحميل على جهاز ضعيف. */
  private async precompile() {
    const r = this.renderer;
    const parallel = r.extensions.has("KHR_parallel_shader_compile");
    if (this.composer) r.setRenderTarget(this.composer.readBuffer);
    const all = parallel ? r.compileAsync(this.scene, this.cam).catch(() => undefined) : void r.compile(this.scene, this.cam);
    r.setRenderTarget(null);
    await Promise.race([all, new Promise((ok) => setTimeout(ok, 7000))]);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVis);
    this.ro?.disconnect();
    this.input.detach();
    this.audio.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
  }

  /** تسجّل الواجهة العناصر التي يحدّثها المحرك مباشرة. */
  mount<K extends keyof HudRefs>(key: K, el: HudRefs[K]) {
    this.hud[key] = el;
  }

  private onVis = () => {
    if (document.hidden) {
      if (this.store.get().phase === "playing") this.pause();
      this.audio.suspend(true);
    } else {
      this.audio.suspend(false);
      this.last = performance.now();
    }
  };

  private resize() {
    if (!this.host || !this.renderer) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.quality.apply(this.renderer);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  private applyTier(t: Tier, swap = true) {
    this.quality.tier = t;
    if (swap) this.world.retier(t);
    this.audio.hrtf = t === "high";
    this.composer?.dispose();
    this.composer = null;
    this.renderer.shadowMap.type = t === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (t === "high") {
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
      const c = (this.composer = new EffectComposer(this.renderer, rt));
      c.addPass(new RenderPass(this.scene, this.cam));
      c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.24, 0.55, 1.05));
      c.addPass(new OutputPass());
    }
    this.world.sky.bakeEnv(this.renderer, this.mats, true);
    this.resize();
    this.store.set({ tier: t, scale: this.quality.scale });
  }

  updateSettings(p: Partial<Settings>) {
    this.settings = cleanSettings({ ...this.settings, ...p });
    write(this.kv, "settings", this.settings);
    this.audio.volumes(this.settings);
    if (p.quality !== undefined && this.quality) {
      const auto = p.quality === "auto";
      this.quality.auto = auto;
      this.quality.scale = 1;
      if (p.quality !== "auto" && p.quality !== this.quality.tier) this.applyTier(p.quality);
      else this.resize();
      this.store.set({ scale: this.quality.scale });
    }
  }

  saveProfile(p: Partial<Profile> = {}) {
    this.profile = { ...this.profile, ...p };
    write(this.kv, "profile", this.profile);
  }

  unlockAudio() {
    this.audio.unlock();
    this.audio.volumes(this.settings);
  }

  // ------------------------------------------------------------------ حالات اللعبة

  toMenu() {
    this.clearRun();
    this.input.enabled = false;
    this.input.unlock();
    this.store.set({ phase: "menu", result: null, card: null, boss: null, prompt: null });
    this.audio.setMood("menu");
    const s = this.world.spot("s8", 3);
    this.world.sky.time = 16.75;
    this.world.sky.setWeather("clear", true);
    this.player.equipAll([{ id: "ak", mag: 30, reserve: 0 }]);
    this.player.spawn(s.x + 1.1, s.y, s.z - 1.5, Math.PI * 1.02);
    this.player.body.equip = 1;
    this.world.resetDoors();
    this.menuT = 0;
    void this.releaseWake();
  }

  private clearRun() {
    for (const f of this.foes) f.dispose(null);
    this.foes = [];
    this.shooters = 0;
    this.loot?.clear();
    if (this.run) {
      this.run.spots.forEach((s) => s.dispose());
      this.dropRing(this.run);
    }
    this.run = null;
    this.use = null;
  }

  private dropRing(r: Run) {
    if (!r.ring) return;
    r.ring.removeFromParent();
    r.ring.geometry.dispose();
    (r.ring.material as THREE.Material).dispose();
    r.ring = null;
  }

  private resolve(at: At): { x: number; y: number; z: number } {
    const n = this.world.nav;
    let x: number;
    let y: number;
    let z: number;
    if ("h" in at) {
      const s = this.world.spot(at.h, at.f, at.r ?? 0);
      ({ x, y, z } = s);
    } else {
      [x, z] = at as readonly [number, number];
      y = this.world.terrain.height(x, z);
    }
    const id = n.nearest(x, y, z, 5);
    return id >= 0 ? { x: n.nx(id), y: n.ny(id), z: n.nz(id) } : { x, y, z };
  }

  start(id: number, diff: Difficulty = this.settings.difficulty, snap: SaveGame | null = null) {
    const m = missionById(id);
    this.clearRun();
    this.unlockAudio();
    const w = this.world;
    this.scale = scaling(m.id === ENDLESS ? 1 : m.id);
    this.hurtMul = DIFF[diff].dmg;
    const run: Run = {
      m,
      diff,
      gi: snap?.objective ?? 0,
      now: 0,
      done: new Set(snap?.done ?? []),
      score: snap?.score ?? 0,
      kills: snap?.kills ?? 0,
      heads: snap?.heads ?? 0,
      shots: snap?.shots ?? 0,
      hits: snap?.hits ?? 0,
      seconds: snap?.seconds ?? 0,
      damage: snap?.damage ?? 0,
      combo: 1,
      comboT: 0,
      wave: snap?.wave ?? 0,
      waveT: 0,
      taken: new Set(snap?.taken ?? []),
      spots: [],
      ring: null,
      marks: [],
      bossCall: 0,
      runId: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      debug: this.debug,
    };
    this.run = run;
    w.sky.time = snap?.time ?? m.time;
    w.sky.setWeather(snap?.weather ?? m.weather, true);
    w.sky.farDue = true;
    w.resetDoors(snap?.doors);

    const gear: Slot[] = snap ? snap.gear : m.gear.map((g) => ({ id: g, mag: WEAPONS[g].mag, reserve: Math.round(WEAPONS[g].mag * (WEAPONS[g].mag > 10 ? 2.5 : 4)) }));
    this.player.equipAll(gear, snap ? snap.cur : gear.length - 1);
    if (snap) {
      this.player.spawn(snap.x, snap.y + 0.05, snap.z, snap.yaw);
      this.player.hp = snap.hp;
      this.player.bandages = snap.bandages;
    } else {
      const p = this.resolve([m.start[0], m.start[1]]);
      this.player.spawn(p.x, p.y, p.z, m.start[2]);
      this.player.bandages = 2;
    }
    this.rig.snap(this.player);

    m.loot.forEach((l, i) => {
      const lid = `l${i}`;
      if (run.taken.has(lid)) return;
      const p = this.resolve(l.at);
      if (l.w) this.loot.add("weapon", p.x, p.y, p.z, { id: lid, w: l.w });
      else this.loot.add(l.i ?? "ammo", p.x, p.y, p.z, { id: lid });
    });
    for (const g of AGATES) {
      if (this.profile.agates.includes(g.id)) continue;
      const p = this.resolve(typeof g.at === "string" ? { h: g.at, f: g.floor ?? 0, r: 1 } : [g.at[0], g.at[1]]);
      this.loot.add("agate", p.x, p.y, p.z, { id: g.id });
    }
    if (snap) {
      for (const f of snap.foes) {
        const e = this.addFoe({ t: f.t, at: [f.x, f.z], stay: f.stay }, f.hunt, { x: f.x, y: f.y, z: f.z });
        e.hp = f.hp;
      }
      run.now = snap.progress;
    } else for (const f of m.foes) this.addFoe(f, false);
    this.beginGoal(!!snap);

    this.input.clear();
    this.input.enabled = true;
    this.input.lock();
    this.deadT = 0;
    this.wellT = 0;
    this.recent = 0;
    this.store.set({
      phase: "playing",
      result: null,
      level: LEVEL_LABEL(m, run.wave),
      mission: m.name,
      place: m.place,
      toasts: [],
      pops: [],
      boss: null,
      card: snap ? null : { n: m.id, name: m.name, place: m.place, brief: m.brief },
      agates: this.profile.agates.length,
    });
    clearTimeout(this.cardT);
    if (!snap) this.cardT = setTimeout(() => this.store.set({ card: null }), 5200);
    this.audio.setMood("calm");
    this.pushHud();
    void this.keepAwake();
    if (!snap && m.id <= 10) this.save("auto");
  }

  pause() {
    if (this.store.get().phase !== "playing") return;
    this.input.enabled = false;
    this.input.clear();
    this.input.unlock();
    this.store.set({ phase: "paused" });
    this.audio.setMood("off");
    void this.releaseWake();
  }

  resume() {
    if (this.store.get().phase !== "paused") return;
    this.input.clear();
    this.input.enabled = true;
    this.input.lock();
    this.last = performance.now();
    this.store.set({ phase: "playing" });
    this.audio.setMood("calm");
    void this.keepAwake();
  }

  restart() {
    if (this.run) this.start(this.run.m.id, this.run.diff);
  }

  private async keepAwake() {
    try {
      const n = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      this.wake = (await n.wakeLock?.request("screen")) ?? null;
    } catch {
      this.wake = null;
    }
  }
  private async releaseWake() {
    try {
      await this.wake?.release();
    } catch {
      // أُغلق القفل مسبقاً
    }
    this.wake = null;
  }

  // ------------------------------------------------------------------ الحفظ

  /** الحفظ متاح في المهمات العشر؛ الصمود والتجوّل جلسات حرة. */
  canSave(): boolean {
    return !!this.run && !this.player.dead && this.run.m.id <= MISSIONS.length;
  }

  save(slot: SlotId): boolean {
    const r = this.run;
    const p = this.player;
    if (!r || !this.canSave()) return false;
    const d: SaveGame = {
      at: Date.now(),
      auto: slot === "auto",
      mission: r.m.id,
      name: r.m.name,
      place: r.m.place,
      difficulty: r.diff,
      objective: r.gi,
      progress: r.now,
      done: [...r.done],
      score: r.score,
      kills: r.kills,
      heads: r.heads,
      shots: r.shots,
      hits: r.hits,
      seconds: r.seconds,
      damage: r.damage,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      hp: Math.max(1, p.hp),
      bandages: p.bandages,
      gear: p.slots.map((s) => ({ ...s })),
      cur: p.cur,
      time: this.world.sky.time,
      weather: this.world.sky.weather,
      foes: this.foes.filter((f) => f.alive).map((f) => ({ t: f.type, stay: f.stay, hunt: f.hunt, x: f.x, y: f.y, z: f.z, hp: f.hp })),
      taken: [...r.taken],
      doors: this.world.doors.filter((q) => q.target > 0.5).map((q) => q.id),
      wave: r.wave,
    };
    return write(this.kv, `slot-${slot}`, d);
  }

  slot(id: SlotId): { data: SaveGame; restored: boolean } | null {
    return read(this.kv, `slot-${id}`, isSave);
  }

  load(id: SlotId): boolean {
    const s = this.slot(id);
    if (!s) return false;
    this.start(s.data.mission, s.data.difficulty, s.data);
    this.toast(s.restored ? "الحفظ تالف، استعدنا النسخة الاحتياطية" : "استؤنف اللعب من آخر حفظ", s.restored ? "warn" : "good");
    return true;
  }

  eraseSlot(id: SlotId) {
    erase(this.kv, `slot-${id}`);
  }

  // ------------------------------------------------------------------ الأهداف

  private addFoe(s: Spawn, hunt: boolean, exact?: { x: number; y: number; z: number }): Enemy {
    const p = exact ?? this.resolve(s.at);
    const e = new Enemy(this.uid++, s.t, this, p, s.go ?? null, !!s.stay);
    e.hp = Math.min(e.max, e.max);
    this.foes.push(e);
    if (hunt) e.charge(this.player);
    return e;
  }

  private get goal(): Goal | null {
    const r = this.run;
    return r ? (r.m.goals[r.gi] ?? null) : null;
  }

  private beginGoal(resumed = false) {
    const r = this.run;
    const g = this.goal;
    if (!r || !g) return;
    r.spots.forEach((s) => s.dispose());
    r.spots = [];
    this.dropRing(r);
    r.marks = [];
    if (!resumed) {
      r.now = 0;
      r.done.clear();
      if ("add" in g && g.add) for (const s of g.add) this.addFoe(s, r.gi > 0 && !s.stay);
      if (r.gi === 1 && r.m.later) this.world.sky.setWeather(r.m.later);
    }
    const ring = (x: number, z: number, rad: number) => {
      r.ring = zoneRing(this.world, x, z, rad);
      this.scene.add(r.ring);
      r.marks = [{ x, y: this.world.terrain.height(x, z) + 1.8, z }];
    };
    switch (g.k) {
      case "weapon": {
        const p = this.resolve(g.at);
        if (this.player.slots.some((s) => s.id === g.id)) break;
        this.loot.add("weapon", p.x, p.y, p.z, { id: `g${r.gi}`, w: g.id, reserve: WEAPONS[g.id].mag * 3 });
        r.marks = [{ x: p.x, y: p.y + 1.1, z: p.z }];
        break;
      }
      case "collect":
        g.items.forEach((at, i) => {
          if (r.done.has(i)) return;
          const p = this.resolve(at);
          this.loot.add("scroll", p.x, p.y, p.z, { id: `g${r.gi}.${i}` });
          r.marks.push({ x: p.x, y: p.y + 1, z: p.z });
        });
        break;
      case "use":
        g.items.forEach((at, i) => {
          const p = this.resolve(at);
          const s = new UseSpot(g.look, p.x, p.y, p.z, this.world, this.mats);
          if (r.done.has(i)) s.finish(true);
          else r.marks.push({ x: p.x, y: p.y + 1.5, z: p.z });
          r.spots.push(s);
        });
        break;
      case "hold":
      case "reach":
        ring(g.at[0], g.at[1], g.r);
        break;
      case "waves":
        if (!resumed || !this.foes.length) {
          r.wave = Math.max(0, r.wave - (resumed ? 1 : 0));
          r.waveT = 3.2;
        }
        break;
      case "endless":
        r.wave = 0;
        r.waveT = 5;
        break;
      default:
        break;
    }
    this.pushHud();
  }

  private finishGoal() {
    const r = this.run!;
    const pts = Math.round((200 + r.m.id * 40) * DIFF[r.diff].score);
    r.score += pts;
    this.pop("هدف منجز", pts);
    this.audio.jingle("goal");
    r.gi++;
    if (r.gi >= r.m.goals.length) {
      this.win();
      return;
    }
    this.beginGoal();
    if (r.m.id <= 10 && this.save("auto")) this.toast("حُفظ التقدم تلقائياً", "info");
  }

  private tickGoal(dt: number) {
    const r = this.run!;
    const g = this.goal;
    const p = this.player;
    if (!g || p.dead) return;
    const alive = this.foes.reduce((n, f) => n + (f.alive ? 1 : 0), 0);
    switch (g.k) {
      case "weapon":
        if (p.slots.some((s) => s.id === g.id)) this.finishGoal();
        break;
      case "collect":
        if (r.done.size >= g.items.length) this.finishGoal();
        break;
      case "use":
        if (r.spots.length && r.spots.every((s) => s.done)) this.finishGoal();
        break;
      case "reach":
        if (Math.hypot(p.x - g.at[0], p.z - g.at[1]) < g.r) this.finishGoal();
        break;
      case "hold": {
        const inside = Math.hypot(p.x - g.at[0], p.z - g.at[1]) < g.r && Math.abs(p.y - this.world.terrain.height(g.at[0], g.at[1])) < 4;
        r.now = clamp(r.now + (inside ? dt : -dt * 0.35), 0, g.secs);
        if (r.now >= g.secs) this.finishGoal();
        break;
      }
      case "clear":
        r.marks = alive <= 3 ? this.foes.filter((f) => f.alive).map((f) => ({ x: f.x, y: f.y + 2.1, z: f.z })) : [];
        if (alive === 0) this.finishGoal();
        break;
      case "boss": {
        const b = this.foes.find((f) => f.type === "chief");
        if (!b || !b.alive) {
          this.finishGoal();
          break;
        }
        r.marks = [{ x: b.x, y: b.y + 2.3, z: b.z }];
        const k = b.hp / b.max;
        if ((r.bossCall === 0 && k < 0.66) || (r.bossCall === 1 && k < 0.33)) {
          r.bossCall++;
          this.toast("الزعيم يستدعي حرسه", "warn");
          this.audio.play("whistle", { at: b, gain: 1, ref: 14 });
          for (const s of [
            { t: "raider", at: [52, -92] },
            { t: "gunman", at: [64, -92] },
            { t: r.bossCall > 1 ? "heavy" : "scout", at: [58, -92.5] },
          ] as Spawn[])
            this.addFoe(s, true);
        }
        break;
      }
      case "waves":
        if (alive === 0) {
          r.waveT -= dt;
          if (r.waveT <= 0) {
            if (r.wave >= g.sets.length) {
              this.finishGoal();
              break;
            }
            for (const s of g.sets[r.wave]) this.addFoe(s, true);
            r.wave++;
            r.waveT = 6;
            this.toast(`الموجة ${r.wave} من ${g.sets.length}`, "warn");
            this.audio.play("whistle", { gain: 0.5 });
          }
        }
        break;
      case "endless":
        if (alive === 0) {
          r.waveT -= dt;
          if (r.waveT <= 0) {
            r.wave++;
            r.waveT = 7;
            this.scale = scaling(1 + r.wave * 0.8);
            if (r.wave > 1) {
              const pts = r.wave * 100;
              r.score += pts;
              this.pop(`نجوت من الموجة ${r.wave - 1}`, pts);
              p.bandages = Math.min(3, p.bandages + 1);
              p.ammo();
            }
            const set = endlessWave(r.wave, (l) => this.rng.pick(l));
            const gates = GATES.filter(([x, z]) => Math.hypot(x - p.x, z - p.z) > 22);
            for (const t of set) {
              const q = this.rng.pick(gates.length ? gates : GATES);
              this.addFoe({ t, at: [q[0] + this.rng.range(-3, 3), q[1] + this.rng.range(-3, 3)] }, true);
            }
            this.toast(`الموجة ${r.wave}`, "warn");
            this.audio.play("whistle", { gain: 0.5 });
            this.store.set({ level: r.wave });
            this.world.sky.time = (this.world.sky.time + 0.9) % 24;
            if (r.wave % 4 === 0) this.world.sky.setWeather(this.rng.pick(["clear", "cloudy", "dust", "rain"] as const));
          }
        }
        break;
      default:
        break;
    }
  }

  private win() {
    const r = this.run!;
    const p = this.player;
    this.input.enabled = false;
    this.input.unlock();
    this.audio.setMood("off");
    this.audio.jingle("win");
    const res = this.makeResult(true);
    const id = String(r.m.id);
    const old = this.profile.best[id];
    res.best = !old || res.total > old.score;
    res.next = r.m.id < MISSIONS.length ? r.m.id + 1 : null;
    const best = { ...this.profile.best, [id]: { score: Math.max(old?.score ?? 0, res.total), stars: Math.max(old?.stars ?? 0, res.stars) } };
    this.saveProfile({
      best,
      unlocked: Math.max(this.profile.unlocked, Math.min(MISSIONS.length, r.m.id + 1)),
      scoreTotal: Object.values(best).reduce((a, b) => a + b.score, 0),
    });
    erase(this.kv, "slot-auto");
    p.aim = false;
    this.menuT = 0;
    this.store.set({ phase: "won", result: res, prompt: null, boss: null });
    void this.releaseWake();
  }

  private makeResult(won: boolean): Result {
    const r = this.run!;
    const acc = r.shots ? r.hits / r.shots : 0;
    const mul = DIFF[r.diff].score;
    const lines = [{ label: "القتال والأهداف", pts: r.score }];
    let stars = 0;
    if (won) {
      const time = Math.round(Math.max(0, r.m.par - r.seconds) * 5 * mul);
      const aim = r.shots > 8 ? Math.round(acc * 400 * mul) : 0;
      const hp = Math.round(Math.max(0, this.player.hp) * 3 * mul);
      lines.push({ label: "سرعة الإنجاز", pts: time }, { label: "دقة التصويب", pts: aim }, { label: "الصحة المتبقية", pts: hp });
      stars = 1 + (r.seconds <= r.m.par ? 1 : 0) + (r.damage <= 90 ? 1 : 0);
    }
    return {
      missionId: r.m.id,
      name: r.m.name,
      endless: r.m.id === ENDLESS,
      kills: r.kills,
      heads: r.heads,
      accuracy: acc,
      seconds: Math.round(r.seconds),
      damage: Math.round(r.damage),
      lines,
      total: lines.reduce((a, b) => a + b.pts, 0),
      stars,
      best: false,
      next: null,
      runId: r.debug ? "" : r.runId,
      wave: r.wave,
      difficulty: r.diff,
    };
  }

  // ------------------------------------------------------------------ واجهة Arena

  path(x: number, y: number, z: number, tx: number, ty: number, tz: number): Float32Array | null | undefined {
    if (this.paths >= 2) return undefined;
    this.paths++;
    const n = this.world.nav;
    return n.path(n.nearest(x, y, z), n.nearest(tx, ty, tz, 4));
  }

  noise(x: number, y: number, z: number, radius: number) {
    for (const f of this.foes) {
      if (!f.alive || f.combat) continue;
      const d = Math.hypot(f.x - x, (f.y - y) * 1.4, f.z - z);
      if (d < radius) f.hear(x, y, z, radius > 20 ? lerp(1.05, 0.55, d / radius) : lerp(0.7, 0.4, d / radius));
    }
  }

  private rayBody(e: { x: number; y: number; z: number }, r: number, h: number, o: THREE.Vector3, d: THREE.Vector3, max: number): number {
    const ox = o.x - e.x;
    const oz = o.z - e.z;
    const a = d.x * d.x + d.z * d.z;
    const b = ox * d.x + oz * d.z;
    const c = ox * ox + oz * oz - r * r;
    if (a < 1e-8) return -1;
    const q = b * b - a * c;
    if (q < 0) return -1;
    const t = (-b - Math.sqrt(q)) / a;
    if (t < 0 || t > max) return -1;
    const y = o.y + d.y * t - e.y;
    return y > 0 && y < h ? t : -1;
  }

  /** أقرب خصم على الشعاع، مع تمييز إصابة الرأس. */
  private rayFoes(o: THREE.Vector3, d: THREE.Vector3, max: number): { e: Enemy; t: number; head: boolean } | null {
    let best: { e: Enemy; t: number; head: boolean } | null = null;
    for (const e of this.foes) {
      if (!e.alive || !e.body.root.visible) continue;
      const k = e.def.scale;
      const hp = e.body.headPos(v2);
      const r = 0.165 * k;
      const ex = hp.x - o.x;
      const ey = hp.y - o.y;
      const ez = hp.z - o.z;
      const tc = ex * d.x + ey * d.y + ez * d.z;
      const m2 = ex * ex + ey * ey + ez * ez - tc * tc;
      if (tc > 0 && m2 < r * r) {
        const t = tc - Math.sqrt(r * r - m2);
        if (t > 0 && t < max && (!best || t < best.t)) best = { e, t, head: true };
        continue;
      }
      const t = this.rayBody(e, 0.29 * k, (e.crouch ? 1.05 : 1.46) * k, o, d, best ? best.t : max);
      if (t >= 0) best = { e, t, head: false };
    }
    return best;
  }

  private aimDir(out: THREE.Vector3): THREE.Vector3 {
    const p = this.player;
    return out.set(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
  }

  /** هدف المساعدة: أقرب خصم مكشوف ضمن مخروط ضيق حول المؤشر. */
  private assistTarget(cone: number): Enemy | null {
    const o = this.cam.position;
    const d = this.aimDir(v1).clone();
    let best: Enemy | null = null;
    let bs = cone;
    for (const e of this.foes) {
      if (!e.alive || !e.body.root.visible) continue;
      const c = e.body.chestPos(v2);
      const dx = c.x - o.x;
      const dy = c.y - o.y;
      const dz = c.z - o.z;
      const l = Math.hypot(dx, dy, dz);
      if (l > 75) continue;
      const a = Math.acos(clamp((dx * d.x + dy * d.y + dz * d.z) / l, -1, 1)) - Math.atan(0.26 / l);
      if (a < bs && this.world.col.clear(o.x, o.y, o.z, c.x, c.y, c.z)) {
        bs = a;
        best = e;
      }
    }
    return best;
  }

  playerShot(def: WeaponDef) {
    const r = this.run;
    const p = this.player;
    const col = this.world.col;
    const o = this.cam.position.clone();
    const base = this.aimDir(new THREE.Vector3());
    const skip = Math.max(0.1, (p.x - o.x) * base.x + (p.y + 1.4 - o.y) * base.y + (p.z - o.z) * base.z);
    const eye = o.clone().addScaledVector(base, skip);
    if (this.settings.assist && (this.input.touch || !this.input.locked)) {
      const t = this.assistTarget(p.aim ? 0.03 : 0.045);
      if (t) {
        const c = t.body.chestPos(v2).sub(eye).normalize();
        base.lerp(c, 0.8).normalize();
      }
    }
    const sp = p.spread();
    const muzzle = p.muzzle().clone();
    const chest = new THREE.Vector3(p.x, p.y + p.eye() - 0.12, p.z);
    if (r) r.shots++;
    let landed = false;
    for (let i = 0; i < def.pellets; i++) {
      const a = this.rng.range(0, 6.283);
      const q = Math.sqrt(this.rng.next()) * (i === 0 && def.pellets === 1 ? sp : Math.max(sp, 0.02));
      const d = base.clone();
      const right = new THREE.Vector3(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
      const up = new THREE.Vector3().crossVectors(d, right).negate();
      d.addScaledVector(right, Math.cos(a) * q).addScaledVector(up, Math.sin(a) * q).normalize();
      // نقطة الهدف من الكاميرا، ثم نتحقق أن خط السلاح نفسه غير محجوب
      const w0 = col.ray(eye.x, eye.y, eye.z, d.x, d.y, d.z, 190, SOFT) ? col.hit.t : 190;
      const f0 = this.rayFoes(eye, d, w0);
      const end = eye.clone().addScaledVector(d, f0 ? f0.t : w0);
      const gd = end.clone().sub(chest);
      const gl = gd.length() || 1;
      gd.multiplyScalar(1 / gl);
      let hit = f0;
      let far = gl;
      let world = !f0 && w0 < 190;
      if (col.ray(chest.x, chest.y, chest.z, gd.x, gd.y, gd.z, gl - 0.05, SOFT)) {
        far = col.hit.t;
        world = true;
        hit = this.rayFoes(chest, gd, far);
      } else if (world) col.ray(eye.x, eye.y, eye.z, d.x, d.y, d.z, 190, SOFT);
      const pt = hit ? (hit === f0 ? end : chest.clone().addScaledVector(gd, hit.t)) : world && far < gl - 0.06 ? chest.clone().addScaledVector(gd, far) : end;
      if (i < 3) this.world.fx.beam(muzzle.x, muzzle.y, muzzle.z, pt.x, pt.y, pt.z, 0.014, 0.55, 0.055, 1, 0.8, 0.45);
      if (hit) {
        const dist = pt.distanceTo(chest);
        const fall = lerp(1, def.minMul, sat((dist - def.near) / (def.far - def.near)));
        const dmg = def.damage * fall * (hit.head ? def.head : 1);
        const before = hit.e.combat;
        const was = hit.e.hp;
        hit.e.hurt(dmg / DIFF[r?.diff ?? "normal"].hp, hit.head, gd.x, gd.z, this);
        this.world.fx.hitCloth(pt.x, pt.y, pt.z, hit.head);
        if (!landed) {
          this.audio.play(hit.head ? "markhead" : "mark", { gain: hit.head ? 0.5 : 0.34 });
          this.audio.play("hit_body", { at: pt, gain: 0.6, ref: 5 });
          this.hitMark(hit.head, !hit.e.alive);
          if (!before && !hit.e.alive && was > 0 && r) {
            const pts = Math.round(40 * DIFF[r.diff].score);
            r.score += pts;
            this.pop("إسقاط صامت", pts);
          }
        }
        landed = true;
      } else if (world) {
        const h = col.hit;
        this.world.fx.impact(pt.x, pt.y, pt.z, h.nx, h.ny, h.nz, h.kind);
        if (i < 2) this.audio.impact(h.kind, pt);
      }
    }
    if (landed && r) r.hits++;
    this.world.fx.muzzle(muzzle.x, muzzle.y, muzzle.z, base.x, base.y, base.z, def.pellets > 1 || def.bolt ? 1.25 : 0.95);
    if (!def.shells && !def.bolt) {
      const s = this.rng.range(1.3, 2);
      this.world.fx.shell(muzzle.x - base.x * 0.5, muzzle.y, muzzle.z - base.z * 0.5, -Math.cos(p.yaw) * s, 1.9, Math.sin(p.yaw) * s, p.y);
    }
    this.buzz(def.damage > 50 || def.pellets > 1 ? 32 : 11);
  }

  foeShot(e: Enemy, from: THREE.Vector3, dir: THREE.Vector3) {
    const p = this.player;
    const col = this.world.col;
    // نبدأ من صدر الخصم كي لا تخترق الفوهة جداراً ملاصقاً
    const o = new THREE.Vector3(e.x, e.y + 1.4, e.z);
    const w = col.ray(o.x, o.y, o.z, dir.x, dir.y, dir.z, 120, SOFT) ? col.hit.t : 120;
    const h = this.world.col.hit;
    const kind = h.kind;
    const n = [h.nx, h.ny, h.nz];
    const t = p.dead ? -1 : this.rayBody(p, 0.29, p.crouch ? 1.12 : 1.7, o, dir, w);
    const L = t >= 0 ? t : w;
    const end = o.clone().addScaledVector(dir, L);
    this.world.fx.beam(from.x, from.y, from.z, end.x, end.y, end.z, 0.016, 0.6, 0.06, 1, 0.55, 0.25);
    if (t >= 0) {
      const d = e.def;
      const fall = lerp(1, 0.6, sat((t - 14) / 60));
      this.playerHurt(d.dmg * this.scale.dmg * this.hurtMul * fall, e.x, e.z);
    } else if (w < 120) {
      const near = Math.hypot(end.x - p.x, end.z - p.z);
      if (near < 34) this.world.fx.impact(end.x, end.y, end.z, n[0], n[1], n[2], kind, near < 18);
      if (near < 12) this.audio.impact(kind, end);
    }
  }

  playerHurt(amount: number, fx: number, fz: number) {
    const p = this.player;
    if (p.dead || this.store.get().phase !== "playing") return;
    // الإصابات المتلاحقة تضعف تدريجياً، فيبقى للاعب وقت ليحتمي
    amount /= 1 + this.recent / 45;
    this.recent += amount;
    p.hurt(amount, fx, fz);
    if (this.run) this.run.damage += amount;
    this.hurtV = Math.min(1, this.hurtV + 0.25 + amount / 55);
    this.hurtA = Math.atan2(fx - p.x, fz - p.z);
    this.shake(0.25 + amount / 60);
    this.audio.play("hurt", { gain: 0.55 });
    this.buzz(45);
  }

  playerDown() {
    this.input.enabled = false;
    this.deadT = 2.1;
    this.audio.setMood("off");
    this.audio.jingle("lose");
    this.buzz(180);
  }

  foeDown(e: Enemy, head: boolean) {
    const r = this.run;
    if (!r) return;
    r.kills++;
    if (head) r.heads++;
    r.combo = r.comboT > 0 ? Math.min(3, r.combo + 0.5) : 1;
    r.comboT = 6.5;
    const d = Math.hypot(e.x - this.player.x, e.z - this.player.z);
    let pts = e.def.pts;
    let label = e.def.name;
    if (head) {
      pts += 50;
      label = "إصابة رأس";
    }
    if (d > 38) {
      pts += 40;
      label += " من بعيد";
    }
    pts = Math.round(pts * r.combo * DIFF[r.diff].score);
    r.score += pts;
    this.pop(r.combo > 1 ? `${label} ×${r.combo}` : label, pts);
    const roll = this.rng.next();
    const y = this.world.col.support(e.x, e.z, e.y + 0.5, 0.1).y;
    if (roll < 0.42) this.loot.add("weapon", e.x, y, e.z, { w: e.def.weapon, mag: Math.ceil(WEAPONS[e.def.weapon].mag * 0.6), reserve: WEAPONS[e.def.weapon].mag, dropped: true });
    else if (roll < 0.78) this.loot.add("ammo", e.x, y, e.z, { dropped: true });
    else if (roll < 0.93) this.loot.add("med", e.x, y, e.z, { dropped: true });
  }

  toast(text: string, tone: "info" | "good" | "warn" = "info") {
    const id = this.uid++;
    this.store.set({ toasts: [...this.store.get().toasts.slice(-2), { id, text, tone }] });
    setTimeout(() => this.store.set({ toasts: this.store.get().toasts.filter((t) => t.id !== id) }), 3400);
  }

  private pop(text: string, pts: number) {
    const id = this.uid++;
    this.store.set({ pops: [...this.store.get().pops.slice(-3), { id, text, pts }] });
    setTimeout(() => this.store.set({ pops: this.store.get().pops.filter((t) => t.id !== id) }), 1900);
  }

  shake(k: number) {
    this.rig.trauma = Math.min(1, this.rig.trauma + k);
  }

  buzz(ms: number) {
    if (this.settings.vibrate && this.input.touch) navigator.vibrate?.(ms);
  }

  private hitMark(head: boolean, kill: boolean) {
    const el = this.hud.hit;
    if (!el) return;
    this.hitT = kill ? 0.3 : 0.16;
    el.dataset.k = kill ? "kill" : head ? "head" : "body";
  }

  // ------------------------------------------------------------------ التفاعل

  private take(it: Loot) {
    const p = this.player;
    const r = this.run;
    if (it.kind === "weapon" && it.w) {
      const out = p.give({ id: it.w, mag: it.mag, reserve: it.reserve });
      if (out) this.loot.add("weapon", p.x, p.y, p.z, { w: out.id, mag: out.mag, reserve: out.reserve });
      this.audio.play("equip", { gain: 0.6 });
      this.toast(`التقطت ${WEAPONS[it.w].name}`, "good");
    }
    if (r) r.taken.add(it.id);
    this.loot.remove(it);
  }

  private autoLoot() {
    const p = this.player;
    const r = this.run!;
    for (const it of [...this.loot.items]) {
      if (Math.abs(it.y - p.y) > 1.3) continue;
      const d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d > 1.25) continue;
      if (it.kind === "ammo") {
        if (p.ammo()) {
          this.audio.jingle("pick");
          this.toast("ذخيرة", "good");
          this.take(it);
        }
      } else if (it.kind === "med") {
        if (p.bandages < 3) {
          p.bandages++;
          this.audio.jingle("pick");
          this.toast("ضمادة", "good");
          this.take(it);
        }
      } else if (it.kind === "agate") {
        const got = [...new Set([...this.profile.agates, it.id])];
        this.saveProfile({ agates: got });
        const pts = Math.round(150 * DIFF[r.diff].score);
        r.score += pts;
        this.pop("عقيق يماني", pts);
        this.toast(`وجدت حجر عقيق: ${got.length} من ${AGATES.length}`, "good");
        this.audio.jingle("agate");
        this.world.fx.sparkle(it.x, it.y + 0.5, it.z, [3, 0.7, 0.4]);
        this.store.set({ agates: got.length });
        this.take(it);
      } else if (it.kind === "scroll") {
        const i = Number(it.id.split(".")[1]);
        r.done.add(i);
        r.marks = r.marks.filter((m) => Math.hypot(m.x - it.x, m.z - it.z) > 0.6 || Math.abs(m.y - it.y) > 2);
        this.audio.jingle("agate");
        const pts = Math.round(120 * DIFF[r.diff].score);
        r.score += pts;
        this.pop("مخطوطة", pts);
        this.take(it);
      } else if (it.kind === "weapon" && it.w) {
        const s = p.slots.find((q) => q.id === it.w);
        if (s && s.reserve < WEAPONS[s.id].reserve) {
          p.give({ id: it.w, mag: it.mag, reserve: it.reserve });
          this.audio.jingle("pick");
          r.taken.add(it.id);
          this.loot.remove(it);
        }
      }
    }
  }

  private findUse(): UseTarget | null {
    const p = this.player;
    const r = this.run!;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    let best: UseTarget | null = null;
    let bs = 1e9;
    const offer = (x: number, y: number, z: number, reach: number, bias: number, t: () => UseTarget) => {
      if (Math.abs(y - p.y) > 1.4) return;
      const dx = x - p.x;
      const dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > reach) return;
      const dot = d > 0.4 ? (dx * fx + dz * fz) / d : 1;
      if (dot < 0.05) return;
      const s = d - dot * 0.8 + bias;
      if (s < bs) {
        bs = s;
        best = t();
      }
    };
    for (const it of this.loot.items)
      if (it.kind === "weapon" && it.w && !p.slots.some((s) => s.id === it.w))
        offer(it.x, it.y, it.z, 1.9, -0.3, () => ({ text: p.slots.length >= 3 ? `بدّل بـ${WEAPONS[it.w!].name}` : `التقط ${WEAPONS[it.w!].name}`, hold: 0, key: it.id, act: () => this.take(it) }));
    for (const d of this.world.doors)
      offer(d.cx, d.y, d.cz, 1.8, 0, () => ({ text: d.target > 0.5 ? "أغلق الباب" : "افتح الباب", hold: 0, key: d.id, act: () => this.world.toggleDoor(d, d.target < 0.5) }));
    const g = this.goal;
    if (g?.k === "use")
      r.spots.forEach((s, i) => {
        if (!s.done)
          offer(s.x, s.y, s.z, 2.2, -0.6, () => ({
            text: g.verb,
            hold: g.secs,
            key: `u${i}`,
            act: () => {
              s.finish();
              r.done.add(i);
              r.marks = r.marks.filter((m) => Math.hypot(m.x - s.x, m.z - s.z) > 0.6 || Math.abs(m.y - s.y) > 2.5);
              const pts = Math.round(150 * DIFF[r.diff].score);
              r.score += pts;
              this.pop(g.name, pts);
              if (g.look === "cache") {
                this.audio.play("smash", { gain: 0.8 });
                this.noise(s.x, s.y, s.z, 24);
              } else this.audio.jingle("agate");
            },
          }));
      });
    if (this.wellT <= 0 && p.hp < 100)
      for (const w of this.world.props.wells)
        offer(w.x, w.y, w.z, 2.3, 0.1, () => ({
          text: "اشرب من البئر",
          hold: 1,
          key: "well",
          act: () => {
            p.hp = Math.min(100, p.hp + 35);
            this.wellT = 60;
            this.audio.play("drink", { gain: 0.8 });
          },
        }));
    return best;
  }

  private interact(dt: number) {
    this.use = this.findUse();
    const key = this.use?.key ?? "";
    if (key !== this.useKey) {
      this.useKey = key;
      this.useT = 0;
    }
    if (!this.use) {
      this.input.hit("use");
      return;
    }
    if (this.use.hold > 0) {
      this.input.hit("use");
      if (this.input.is("use")) {
        this.useT += dt;
        if (this.useT >= this.use.hold) {
          this.useT = 0;
          this.use.act();
          this.input.release("use");
        }
      } else this.useT = Math.max(0, this.useT - dt * 2);
    } else if (this.input.hit("use")) this.use.act();
  }

  // ------------------------------------------------------------------ الحلقة

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const real = (now - this.last) / 1000;
    this.last = now;
    if (real <= 0) return;
    this.frameNo++;
    const ph = this.store.get().phase;
    if (ph === "paused") {
      // المشهد ثابت أثناء الإيقاف: نرسم نادراً لتوفير البطارية
      if (this.frameNo % 12 === 0) this.render();
      return;
    }
    const q = this.quality.sample(real);
    if (q === "tier") {
      this.applyTier(this.quality.tier);
      this.toast(`ضُبطت الجودة على ${this.quality.tier === "low" ? "منخفض" : this.quality.tier === "medium" ? "متوسط" : "مرتفع"}`);
    } else if (q === "scale") {
      this.resize();
      this.store.set({ scale: this.quality.scale });
    }
    const dt = Math.min(real, 0.12);
    if (ph === "playing") {
      const n = Math.max(1, Math.ceil(dt / 0.024));
      for (let i = 0; i < n && this.store.get().phase === "playing"; i++) this.tick(dt / n);
    } else this.menuTick(dt);
    this.render();
  };

  /** خطوة محاكاة واحدة. */
  tick(dt: number) {
    const r = this.run;
    if (!r) return;
    const p = this.player;
    const w = this.world;
    const inp = this.input;
    this.paths = 0;
    if (!p.dead) r.seconds += dt;
    r.comboT -= dt;
    if (r.comboT <= 0) r.combo = 1;
    this.wellT -= dt;
    this.recent = Math.max(0, this.recent - dt * 26);

    if (inp.hit("pause")) {
      this.pause();
      return;
    }
    if (inp.zoom) {
      this.rig.zoom(inp.zoom);
      inp.zoom = 0;
    }

    // مساعدة التصويب للمس ولوحة المفاتيح: إبطاء ثم جذب خفيف نحو الهدف
    let auto = false;
    if ((inp.touch || !inp.locked) && !p.dead && (this.settings.assist || this.settings.autoFire)) {
      const t = this.assistTarget(p.aim ? 0.06 : 0.085);
      if (t) {
        if (this.settings.assist) {
          const c = t.body.chestPos(v2);
          const dx = c.x - this.cam.position.x;
          const dy = c.y - this.cam.position.y;
          const dz = c.z - this.cam.position.z;
          const k = 1 - Math.exp(-(p.aim ? 5.5 : 2.4) * dt);
          p.yaw += wrapAngle(Math.atan2(dx, dz) - p.yaw) * k;
          p.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - p.pitch) * k;
          inp.lx *= 0.6;
          inp.ly *= 0.6;
        }
        if (this.settings.autoFire) auto = this.assistTarget(0.012) === t;
      }
    }

    p.update(dt, inp, this.settings, auto);
    if (inp.hit("drop")) {
      const s = p.drop();
      if (s) {
        this.loot.add("weapon", p.x + Math.sin(p.yaw) * 1.6, p.y, p.z + Math.cos(p.yaw) * 1.6, { w: s.id, mag: s.mag, reserve: s.reserve });
        this.audio.play("equip", { gain: 0.5 });
      }
    }

    const sk = w.sky;
    this.visibility = clamp(1 - sk.night * 0.42 - sk.w.fog * 0.5 - sk.w.dust * 0.5 - sk.w.rain * 0.14, 0.32, 1);
    for (const f of this.foes) f.update(dt, this);
    if (this.foes.some((f) => f.gone)) {
      this.foes.filter((f) => f.gone).forEach((f) => f.dispose(this));
      this.foes = this.foes.filter((f) => !f.gone);
    }
    if (!p.dead) {
      this.autoLoot();
      this.interact(dt);
    }
    this.loot.update(dt, p.x, p.z);
    this.tickGoal(dt);
    if (this.store.get().phase !== "playing") return;

    this.indoorT -= dt;
    if (this.indoorT < 0) {
      this.indoorT = 0.2;
      this.indoors = w.col.indoors(p.x, p.y, p.z);
    }
    this.rig.update(dt, p, this.settings, this.indoors);
    p.body.root.visible = !this.rig.hide;
    this.ambient(dt, p);

    if (r.ring) (r.ring.material as THREE.ShaderMaterial).uniforms.uT.value += dt;
    if (p.dead) {
      this.deadT -= dt;
      if (this.deadT < 0) {
        const res = this.makeResult(false);
        if (r.m.id === ENDLESS) {
          const old = this.profile.best[String(ENDLESS)];
          res.best = !old || res.total > old.score;
          this.saveProfile({ best: { ...this.profile.best, [String(ENDLESS)]: { score: Math.max(old?.score ?? 0, res.total), stars: 0 } }, bestWave: Math.max(this.profile.bestWave, r.wave) });
        }
        this.input.unlock();
        this.store.set({ phase: "dead", result: res, prompt: null });
        void this.releaseWake();
        return;
      }
    }
    this.hudT -= dt;
    if (this.hudT < 0) {
      this.hudT = 0.08;
      this.pushHud();
      const near = this.foes.filter((f) => f.alive && f.combat && Math.hypot(f.x - p.x, f.z - p.z) < 60).length;
      if (!p.dead) this.audio.setMood(near > 0 ? "fight" : this.foes.some((f) => f.state === "suspect" || f.state === "search") ? "tense" : "calm");
    }
  }

  private ambient(dt: number, p: { x: number; y: number; z: number }) {
    const w = this.world;
    w.update(dt, this.cam.position, p, this.indoors, this.quality.tier);
    const sk = w.sky;
    this.audio.ambience(dt, { wind: sk.w.wind + sk.w.dust * 0.5, rain: sk.w.rain, night: sk.night, indoors: this.indoors });
    const f = this.aimDir(v1);
    this.audio.listen(this.cam.position.x, this.cam.position.y, this.cam.position.z, f.x, f.y, f.z);
    if (sk.w.rain > 0.85) {
      this.thunderT -= dt;
      if (this.thunderT < 0) {
        this.thunderT = this.rng.range(7, 19);
        sk.flash = this.reduce ? 0.2 : 1;
        setTimeout(() => this.audio.play("thunder", { gain: 0.8 }), this.rng.range(300, 1500));
      }
    }
    this.goatT -= dt;
    if (this.goatT < 0) {
      this.goatT = this.rng.range(5, 13);
      const g = this.rng.pick(w.props.pens);
      this.audio.play("goat", { at: { x: g.x, y: w.terrain.height(g.x, g.z) + 0.6, z: g.z }, gain: 0.5, ref: 4, rate: this.rng.range(0.9, 1.15) });
    }
    w.herd.update(dt, p.x, p.z);
  }

  private menuTick(dt: number) {
    this.menuT += dt;
    const p = this.player;
    const won = this.store.get().phase === "won" || this.store.get().phase === "dead";
    const t = this.menuT;
    p.vx = p.vz = 0;
    if (!p.dead) {
      p.input0(dt);
    }
    if (won) {
      // دوران بطيء حول اللاعب بعد نهاية المهمة
      const a = p.bodyYaw + 2.6 + (this.reduce ? 0 : t * 0.06);
      const x = p.x + Math.sin(a) * 3.4;
      const z = p.z + Math.cos(a) * 3.4;
      const y = Math.max(p.y + 1.7, this.world.terrain.height(x, z) + 0.4);
      const col = this.world.col;
      const d = Math.hypot(x - p.x, 0.3, z - p.z);
      const k = col.ray(p.x, p.y + 1.4, p.z, (x - p.x) / d, 0.3 / d, (z - p.z) / d, d, SOFT) ? Math.max(0.3, (col.hit.t - 0.2) / d) : 1;
      this.cam.position.set(p.x + (x - p.x) * k, y, p.z + (z - p.z) * k);
      this.cam.lookAt(p.x, p.y + (p.dead ? 0.25 : 1.25), p.z);
    } else {
      const s = this.reduce ? 0 : Math.sin(t * 0.11) * 0.5;
      const tall = this.cam.aspect < 1;
      const yaw = Math.PI * 1.0 + (tall ? 0.05 : 0.16) + s * 0.05;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const side = tall ? 0.25 : 1.15;
      this.cam.position.set(p.x - fx * 3.3 - fz * side + s * 0.12, p.y + 2.05 + s * 0.06, p.z - fz * 3.3 + fx * side);
      this.cam.lookAt(this.cam.position.x + fx, this.cam.position.y - 0.045, this.cam.position.z + fz);
    }
    this.cam.fov = Rig.vfov(won ? 46 : 54, this.cam.aspect);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    this.indoors = won && this.world.col.indoors(p.x, p.y, p.z);
    this.ambient(dt, p);
  }

  private render() {
    const sk = this.world.sky;
    const r = this.renderer;
    const dt = 0.016;
    this.envT += dt;
    if (this.envT > 25) {
      this.envT = 0;
      sk.bakeEnv(r, this.mats);
    }
    r.toneMappingExposure = sk.exposure;
    // إطار تحديث الظل البعيد: الشخصيات خارجه كي لا تترك ظلاً ثابتاً خلفها
    const far = sk.farDue;
    if (far) {
      sk.farDue = false;
      sk.far.shadow.needsUpdate = true;
      sk.near.shadow.autoUpdate = false;
      this.castBodies(false);
    }
    r.info.reset();
    if (this.composer) this.composer.render(dt);
    else r.render(this.scene, this.cam);
    if (far) {
      sk.near.shadow.autoUpdate = true;
      this.castBodies(true);
    }
    this.drawHud();
  }

  private castBodies(on: boolean) {
    this.player.body.mesh.castShadow = on;
    for (const f of this.foes) f.body.mesh.castShadow = on;
  }

  stats() {
    const i = this.renderer.info.render;
    return { calls: i.calls, tris: i.triangles, fps: this.quality.fps, tier: this.quality.tier, scale: this.quality.scale, programs: this.renderer.info.programs?.length ?? 0 };
  }

  // ------------------------------------------------------------------ الواجهة

  private pushHud() {
    const r = this.run;
    const p = this.player;
    if (!r) return;
    const g = this.goal;
    const alive = this.foes.reduce((n, f) => n + (f.alive ? 1 : 0), 0);
    let now = 0;
    let max = 0;
    let timer: number | null = null;
    if (g) {
      if (g.k === "collect" || g.k === "use") {
        now = r.done.size;
        max = g.items.length;
      } else if (g.k === "hold") timer = Math.ceil(g.secs - r.now);
      else if (g.k === "waves") {
        now = r.wave;
        max = g.sets.length;
      } else if (g.k === "roam") {
        now = this.profile.agates.length;
        max = AGATES.length;
      }
    }
    const boss = this.foes.find((f) => f.type === "chief" && f.alive);
    let det: 0 | 1 | 2 = 0;
    for (const f of this.foes) {
      if (!f.alive) continue;
      if (f.combat && (f.sees || f.lastT < 4)) det = 2;
      else if (det < 1 && f.sus > 0.3) det = 1;
    }
    const s = p.slots;
    const old = this.store.get().slots;
    const same = old.length === s.length && old.every((o, i) => o.id === s[i].id && o.mag === s[i].mag && o.reserve === s[i].reserve);
    this.store.set({
      hp: Math.ceil(p.hp),
      stamina: Math.round(p.stamina / 2) * 2,
      bandages: p.bandages,
      healing: p.heal >= 0 ? Math.round(p.heal * 20) / 20 : 0,
      slots: same ? old : s.map((q) => ({ ...q })),
      cur: p.cur,
      reload: p.reload >= 0 ? Math.round(p.reload * 20) / 20 : -1,
      score: r.score,
      combo: r.combo,
      objective: g?.text ?? "",
      now,
      max,
      timer,
      foes: alive,
      prompt: this.use?.text ?? null,
      promptHold: this.use && this.use.hold > 0 ? Math.round((this.useT / this.use.hold) * 20) / 20 : 0,
      detect: det,
      aim: p.aim,
      crouch: p.crouch,
      fps: Math.round(this.quality.fps),
      clock: this.world.sky.clock(),
      weather: WEATHER_AR[this.world.sky.weather],
      boss: boss && boss.combat ? Math.round((boss.hp / boss.max) * 100) / 100 : null,
    });
  }

  private drawHud() {
    const ph = this.store.get().phase;
    if (ph !== "playing" || !this.host) return;
    const p = this.player;
    const h = this.host.clientHeight;
    const w = this.host.clientWidth;
    const { cross, hit, hurt, dir, marks, map } = this.hud;
    if (cross) {
      const px = clamp((Math.tan(p.spread()) / Math.tan((this.cam.fov * Math.PI) / 360)) * (h / 2), 3, 90);
      cross.style.setProperty("--gap", `${px.toFixed(1)}px`);
      const on = this.assistTarget(0.002) !== null;
      cross.dataset.on = on ? "1" : "0";
      cross.style.opacity = p.dead || p.reload >= 0 ? "0.35" : "1";
    }
    if (hit) {
      this.hitT = Math.max(0, this.hitT - 0.016);
      hit.style.opacity = this.hitT > 0 ? "1" : "0";
    }
    this.hurtV = damp(this.hurtV, 0, 1.6, 0.016);
    if (hurt) hurt.style.opacity = clamp(this.hurtV + smooth(38, 8, p.hp) * 0.55, 0, 1).toFixed(2);
    if (dir) {
      dir.style.opacity = this.hurtV > 0.15 ? "1" : "0";
      dir.style.transform = `translate(-50%,-50%) rotate(${(-wrapAngle(this.hurtA - p.yaw) * 180) / Math.PI}deg)`;
    }
    if (marks && this.run) {
      const list = this.run.marks;
      const kids = marks.children;
      for (let i = 0; i < kids.length; i++) {
        const el = kids[i] as HTMLElement;
        const m = list[i];
        if (!m) {
          el.style.display = "none";
          continue;
        }
        v1.set(m.x, m.y, m.z).project(this.cam);
        let sx = (v1.x * 0.5 + 0.5) * w;
        let sy = (-v1.y * 0.5 + 0.5) * h;
        const back = v1.z > 1;
        if (back) {
          sx = w - sx;
          sy = h - sy;
        }
        const mx = 46;
        const my = 84;
        const off = back || sx < mx || sx > w - mx || sy < my || sy > h - my;
        if (off) {
          const cx = w / 2;
          const cy = h / 2;
          let dx = sx - cx;
          let dy = sy - cy;
          if (back && Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1;
          const k = Math.min((cx - mx) / Math.max(1e-3, Math.abs(dx)), (cy - my) / Math.max(1e-3, Math.abs(dy)));
          dx *= k;
          dy *= k;
          sx = cx + dx;
          sy = cy + dy;
        }
        el.style.display = "flex";
        el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-50%)`;
        el.dataset.off = off ? "1" : "0";
        const t = el.lastElementChild as HTMLElement;
        const dm = `${Math.round(Math.hypot(m.x - p.x, m.y - 1.5 - p.y, m.z - p.z))} م`;
        if (t.textContent !== dm) t.textContent = dm;
      }
    }
    this.mapT++;
    if (map && this.mapT % 3 === 0) this.drawMini(map);
  }

  private drawMini(c: HTMLCanvasElement) {
    const g = c.getContext("2d");
    if (!g) return;
    const S = c.width;
    const p = this.player;
    const R = 38;
    const k = S / 2 / R;
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2, 0, 7);
    g.clip();
    g.fillStyle = "#1c1712";
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    // اتجاه نظر اللاعب للأعلى دائماً
    g.rotate(p.yaw - Math.PI);
    g.scale(k, k);
    g.translate(-p.x, -p.z);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.world.map, -128, -128, 256, 256);
    for (const it of this.loot.items) {
      if (it.kind === "agate" || Math.hypot(it.x - p.x, it.z - p.z) > R) continue;
      g.fillStyle = it.kind === "med" ? "#5fd39a" : "#f2c14e";
      g.fillRect(it.x - 0.9, it.z - 0.9, 1.8, 1.8);
    }
    for (const f of this.foes) {
      if (!f.alive || !(f.combat || f.sees || (f.sus > 0.3 && f.lastT < 5))) continue;
      g.fillStyle = f.combat ? "#ff5a43" : "#f6b13d";
      g.beginPath();
      g.arc(f.x, f.z, 1.8, 0, 7);
      g.fill();
    }
    g.restore();
    const mark = this.run?.marks ?? [];
    for (const m of mark) {
      let dx = m.x - p.x;
      let dz = m.z - p.z;
      const l = Math.hypot(dx, dz);
      const lim = R - 4;
      if (l > lim) {
        dx *= lim / l;
        dz *= lim / l;
      }
      const a = p.yaw - Math.PI;
      const x = S / 2 + (dx * Math.cos(a) - dz * Math.sin(a)) * k;
      const y = S / 2 + (dx * Math.sin(a) + dz * Math.cos(a)) * k;
      g.fillStyle = "#f6b13d";
      g.strokeStyle = "#1c1712";
      g.lineWidth = S / 90;
      g.beginPath();
      g.moveTo(x, y - S * 0.045);
      g.lineTo(x + S * 0.036, y);
      g.lineTo(x, y + S * 0.045);
      g.lineTo(x - S * 0.036, y);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.fillStyle = "#fffaf0";
    g.strokeStyle = "#1c1712";
    g.lineWidth = S / 80;
    g.beginPath();
    g.moveTo(S / 2, S / 2 - S * 0.055);
    g.lineTo(S / 2 + S * 0.036, S / 2 + S * 0.042);
    g.lineTo(S / 2, S / 2 + S * 0.02);
    g.lineTo(S / 2 - S * 0.036, S / 2 + S * 0.042);
    g.closePath();
    g.stroke();
    g.fill();
  }

  /** خريطة كاملة في شاشة الإيقاف. */
  drawBig(c: HTMLCanvasElement) {
    const g = c.getContext("2d");
    if (!g || !this.world) return;
    const S = c.width;
    const k = S / 256;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.world.map, 0, 0, S, S);
    const at = (x: number, z: number): [number, number] => [(x + 128) * k, (z + 128) * k];
    g.textAlign = "center";
    g.direction = "rtl";
    g.font = `700 ${Math.round(S * 0.032)}px ${getComputedStyle(c).fontFamily}`;
    for (const p of PLACES) {
      const [x, y] = at(p.x, p.z);
      g.lineWidth = S * 0.008;
      g.strokeStyle = "rgba(20,14,10,0.85)";
      g.fillStyle = "#fbf4e6";
      g.strokeText(p.name, x, y);
      g.fillText(p.name, x, y);
    }
    for (const m of this.run?.marks ?? []) {
      const [x, y] = at(m.x, m.z);
      g.fillStyle = "#f6b13d";
      g.beginPath();
      g.arc(x, y, S * 0.014, 0, 7);
      g.fill();
      g.stroke();
    }
    const p = this.player;
    const [x, y] = at(p.x, p.z);
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI - p.yaw);
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(0, -S * 0.026);
    g.lineTo(S * 0.016, S * 0.018);
    g.lineTo(-S * 0.016, S * 0.018);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
  }

  /** أسماء الأسلحة لعرضها في الواجهة */
  weaponName(id: WeaponId): string {
    return WEAPONS[id].name;
  }
}
