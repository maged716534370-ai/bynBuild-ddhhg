import { Rng, clamp, lerp } from "../core/math";
import type { WeaponId } from "../data/weapons";
import type { Surface } from "../world/collision";

/**
 * كل الأصوات مولّدة داخل الجهاز (لا ملفات صوتية): طلقات، خطوات حسب الأرضية،
 * أبواب، رياح ومطر، ونداءات. تُشغَّل عبر PannerNode ليُسمع اتجاهها وبعدها.
 */

type Synth = (sr: number, r: Rng) => Float32Array;

const lp = (f: number, sr: number) => 1 - Math.exp((-2 * Math.PI * f) / sr);

function gun(o: { len: number; crack: number; body: number; bf: number; bd: number; thump: number; f0: number; f1: number; tail: number; td: number }): Synth {
  return (sr, r) => {
    const n = Math.floor(o.len * sr);
    const d = new Float32Array(n);
    let b = 0;
    let t1 = 0;
    let t2 = 0;
    let ph = 0;
    const kb = lp(o.bf, sr);
    const kt = lp(900, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = r.next() * 2 - 1;
      b += kb * (w - b);
      t1 += kt * (w - t1);
      t2 += lp(260, sr) * (t1 - t2);
      ph += (lerp(o.f1, o.f0, Math.exp(-t * 26)) / sr) * Math.PI * 2;
      const echo = t > 0.09 ? 0.35 * Math.exp(-(t - 0.09) * 14) : 0;
      let v = w * o.crack * Math.exp(-t * 210) + b * o.body * (Math.exp(-t / o.bd) + echo) + Math.sin(ph) * o.thump * Math.exp(-t * 17) + (t1 * 0.6 + t2 * 1.6) * o.tail * Math.exp(-t / o.td) * Math.min(1, t * 40);
      v = Math.tanh(v * 1.5);
      d[i] = v * Math.min(1, (n - i) / (sr * 0.03));
    }
    return d;
  };
}

/** وقع قدم: طبقة ارتطام + طبقة احتكاك */
function step(low: number, lowF: number, hiss: number, hf: number, grains: number, len = 0.16): Synth {
  return (sr, r) => {
    const n = Math.floor(len * sr);
    const d = new Float32Array(n);
    let a = 0;
    let b = 0;
    const g = Array.from({ length: grains }, () => [r.range(0, len * 0.7), r.range(0.3, 1)]);
    const f = lowF * r.range(0.9, 1.1);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = r.next() * 2 - 1;
      a += lp(hf, sr) * (w - a);
      b += lp(320, sr) * (w - b);
      let v = Math.sin(t * f * 6.283 * (1 - t)) * low * Math.exp(-t * 42) + b * low * 1.3 * Math.exp(-t * 38);
      v += (a - b) * hiss * (Math.exp(-((t - 0.02) ** 2) / 0.0004) + 0.65 * Math.exp(-((t - 0.075) ** 2) / 0.0007));
      for (const [gt, ga] of g) if (t > gt) v += w * ga * 0.34 * hiss * Math.exp(-(t - gt) * 520);
      d[i] = v * Math.min(1, (n - i) / 300);
    }
    return d;
  };
}

const click = (f: number, len: number, noise: number, dec: number): Synth => (sr, r) => {
  const n = Math.floor(len * sr);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    d[i] = ((r.next() * 2 - 1) * noise + Math.sin(t * f * 6.283) * 0.5 + Math.sin(t * f * 2.71 * 6.283) * 0.25) * Math.exp(-t * dec);
  }
  return d;
};

const join = (parts: [number, Synth, number][], len: number): Synth => (sr, r) => {
  const d = new Float32Array(Math.floor(len * sr));
  for (const [at, s, g] of parts) {
    const p = s(sr, r);
    const o = Math.floor(at * sr);
    for (let i = 0; i < p.length && o + i < d.length; i++) d[o + i] += p[i] * g;
  }
  return d;
};

/** صوت بشري مبسط: مصدر منشاري عبر رنينين */
const voice = (f0: (t: number) => number, f1: number, f2: number, len: number, breath = 0.2, trem = 0): Synth => (sr, r) => {
  const n = Math.floor(len * sr);
  const d = new Float32Array(n);
  let ph = 0;
  const s = [0, 0, 0, 0];
  const res = (x: number, f: number, q: number, i: number) => {
    const w = 2 * Math.sin((Math.PI * Math.min(f, sr / 5)) / sr);
    s[i] += w * s[i + 1];
    s[i + 1] += w * (x - s[i] - q * s[i + 1]);
    return s[i + 1];
  };
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = t / len;
    ph = (ph + f0(u) / sr) % 1;
    const src = (ph * 2 - 1) * (1 - breath) + (r.next() * 2 - 1) * breath;
    const env = Math.min(1, u * 14) * Math.min(1, (1 - u) * 3.2) * (trem ? 0.62 + 0.38 * Math.sin(t * trem * 6.283) : 1);
    d[i] = Math.tanh((res(src, f1, 0.16, 0) * 0.9 + res(src, f2, 0.14, 2) * 0.55) * env * 1.1);
  }
  return d;
};

const ping = (f0: number, f1: number, len: number): Synth => (sr, r) => {
  const n = Math.floor(len * sr);
  const d = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += (lerp(f0, f1, t / len) / sr) * 6.283;
    d[i] = Math.sin(ph) * 0.4 * Math.exp(-t * 9) + (r.next() * 2 - 1) * 0.8 * Math.exp(-t * 130);
  }
  return d;
};

const creak = (up: boolean): Synth => (sr, r) => {
  const len = up ? 0.75 : 0.5;
  const n = Math.floor(len * sr);
  const d = new Float32Array(n);
  let ph = 0;
  let a = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = t / len;
    const f = (up ? lerp(95, 190, u) : lerp(170, 90, u)) * (1 + 0.16 * Math.sin(t * 31) + 0.1 * Math.sin(t * 77));
    ph = (ph + f / sr) % 1;
    const pulse = ph < 0.08 ? 1 : 0;
    a += lp(1900, sr) * (pulse + (r.next() - 0.5) * 0.12 - a);
    let v = a * 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.06)) ** 0.7;
    if (!up && u > 0.72) v += (r.next() * 2 - 1) * 0.5 * Math.exp(-(t - len * 0.72) * 45) + Math.sin(t * 95 * 6.283) * 0.7 * Math.exp(-(t - len * 0.72) * 24);
    d[i] = v;
  }
  return d;
};

/** حلقة ضجيج متصلة الأطراف */
const loop = (len: number, fn: (t: number, w: number, st: number[]) => number): Synth => (sr, r) => {
  const n = Math.floor(len * sr);
  const x = Math.floor(0.4 * sr);
  const raw = new Float32Array(n + x);
  const st = [0, 0, 0, 0];
  for (let i = 0; i < n + x; i++) raw[i] = fn(i / sr, r.next() * 2 - 1, st);
  const d = raw.slice(0, n);
  for (let i = 0; i < x; i++) d[i] = raw[i] * (i / x) + raw[n + i] * (1 - i / x);
  return d;
};

const bird = (base: number, notes: number): Synth => (sr, r) => {
  const n = Math.floor((notes * 0.13 + 0.1) * sr);
  const d = new Float32Array(n);
  let ph = 0;
  const k = r.range(0.7, 1.3);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const q = Math.floor(t / 0.13);
    const u = (t % 0.13) / 0.13;
    if (q >= notes || u > 0.7) continue;
    const f = base * (1 + 0.14 * Math.sin(q * 2.1 * k) + 0.16 * Math.sin(u * 7));
    ph += (f / sr) * 6.283;
    d[i] = Math.sin(ph) * Math.sin((Math.PI * u) / 0.7) * 0.35;
  }
  return d;
};

const DEFS: Record<string, { n: number; s: Synth }> = {
  pistol: { n: 2, s: gun({ len: 0.55, crack: 0.9, body: 1.5, bf: 3400, bd: 0.03, thump: 0.6, f0: 210, f1: 80, tail: 0.32, td: 0.13 }) },
  ak: { n: 3, s: gun({ len: 0.75, crack: 1, body: 2, bf: 2300, bd: 0.045, thump: 0.95, f0: 170, f1: 52, tail: 0.55, td: 0.19 }) },
  smg: { n: 3, s: gun({ len: 0.42, crack: 0.8, body: 1.3, bf: 3000, bd: 0.025, thump: 0.5, f0: 190, f1: 75, tail: 0.24, td: 0.1 }) },
  german: { n: 2, s: gun({ len: 1.5, crack: 1.2, body: 2.4, bf: 1900, bd: 0.07, thump: 1.3, f0: 150, f1: 40, tail: 0.95, td: 0.42 }) },
  shotgun: { n: 2, s: gun({ len: 1.15, crack: 0.9, body: 3, bf: 1500, bd: 0.085, thump: 1.5, f0: 130, f1: 38, tail: 0.8, td: 0.3 }) },
  step_soil: { n: 3, s: step(0.5, 85, 0.5, 1500, 3) },
  step_gravel: { n: 3, s: step(0.3, 100, 0.85, 4200, 14, 0.2) },
  step_rock: { n: 3, s: step(0.55, 130, 0.42, 3000, 4) },
  step_stone: { n: 3, s: step(0.6, 150, 0.36, 2600, 2, 0.13) },
  step_grass: { n: 3, s: step(0.22, 80, 0.7, 3600, 7, 0.2) },
  step_wood: { n: 3, s: step(1, 175, 0.2, 1400, 1, 0.17) },
  step_cloth: { n: 2, s: step(0.4, 70, 0.14, 700, 0, 0.12) },
  step_water: {
    n: 3,
    s: loop(0.3, (t, w, s) => {
      s[0] += 0.22 * (w - s[0]);
      s[1] += 0.03 * (w - s[1]);
      return (s[0] - s[1]) * 6 * Math.exp(-t * 9) * (0.6 + 0.4 * Math.sin(t * 210 + 40 * t * t));
    }),
  },
  magout: { n: 1, s: join([[0, click(1500, 0.05, 0.6, 90), 0.8], [0.05, step(0.1, 200, 0.6, 3000, 5, 0.12), 0.5]], 0.2) },
  magin: { n: 1, s: join([[0, step(0.1, 200, 0.4, 3000, 3, 0.08), 0.4], [0.06, click(520, 0.09, 0.8, 55), 1]], 0.2) },
  bolt: { n: 1, s: join([[0, click(1900, 0.04, 0.7, 110), 0.8], [0.04, step(0.05, 200, 0.6, 5000, 6, 0.09), 0.5], [0.12, click(950, 0.08, 0.9, 60), 1]], 0.24) },
  shellin: { n: 2, s: join([[0, click(780, 0.06, 0.7, 70), 0.8], [0.05, click(420, 0.06, 0.5, 80), 0.7]], 0.16) },
  dry: { n: 1, s: click(1250, 0.05, 0.4, 120) },
  equip: { n: 1, s: join([[0, step(0.2, 90, 0.7, 2200, 3, 0.16), 0.8], [0.1, click(700, 0.05, 0.6, 90), 0.5]], 0.26) },
  hit_soil: { n: 2, s: step(0.8, 95, 0.9, 1700, 7, 0.22) },
  hit_stone: { n: 3, s: ping(2900, 1700, 0.4) },
  hit_wood: { n: 2, s: click(240, 0.16, 0.9, 38) },
  hit_metal: { n: 2, s: ping(3900, 3300, 0.5) },
  hit_body: { n: 2, s: step(1.1, 80, 0.4, 900, 1, 0.14) },
  mark: { n: 1, s: click(2100, 0.05, 0.12, 80) },
  markhead: { n: 1, s: join([[0, click(2600, 0.12, 0.1, 40), 0.9], [0.05, click(3500, 0.16, 0, 30), 0.8]], 0.24) },
  open: { n: 2, s: creak(true) },
  close: { n: 2, s: creak(false) },
  hurt: { n: 3, s: voice((u) => lerp(150, 98, u), 620, 1150, 0.26, 0.35) },
  foehurt: { n: 3, s: voice((u) => lerp(190, 120, u), 560, 1300, 0.22, 0.3) },
  foedie: { n: 2, s: voice((u) => lerp(200, 82, u ** 0.6), 640, 1100, 0.6, 0.3) },
  shout: { n: 3, s: voice((u) => 175 + 70 * Math.sin(u * 3.1), 520, 1850, 0.34, 0.16) },
  whistle: {
    n: 2,
    s: (sr, r) => {
      const n = Math.floor(0.62 * sr);
      const d = new Float32Array(n);
      let ph = 0;
      const k = r.range(0.94, 1.06);
      for (let i = 0; i < n; i++) {
        const t = i / sr / 0.62;
        const f = (t < 0.42 ? lerp(1500, 2500, t / 0.42) : t < 0.5 ? 0 : lerp(2650, 1900, (t - 0.5) / 0.5)) * k;
        ph += (f / sr) * 6.283;
        if (f) d[i] = (Math.sin(ph) * 0.45 + (r.next() - 0.5) * 0.05) * Math.min(1, (t % 0.5) * 24) * Math.min(1, (1 - t) * 9);
      }
      return d;
    },
  },
  goat: { n: 2, s: voice((u) => 330 + 30 * Math.sin(u * 3), 760, 1700, 0.8, 0.12, 9) },
  splash: { n: 1, s: step(0.6, 140, 1, 2600, 12, 0.5) },
  drink: { n: 1, s: join([[0, step(0.4, 260, 0.5, 1500, 3, 0.16), 0.8], [0.22, step(0.4, 300, 0.5, 1500, 3, 0.16), 0.8], [0.44, step(0.4, 240, 0.5, 1500, 3, 0.16), 0.8]], 0.7) },
  cloth: { n: 2, s: step(0.1, 90, 1, 2400, 2, 0.3) },
  smash: { n: 1, s: join([[0, click(210, 0.2, 1, 24), 1], [0.04, step(0.9, 120, 1, 3200, 16, 0.4), 1], [0.13, click(330, 0.16, 0.9, 30), 0.7]], 0.55) },
  bird: { n: 4, s: (sr, r) => bird(r.pick([2700, 3400, 4100, 2300]), r.int(3, 7))(sr, r) },
  thunder: {
    n: 2,
    s: (sr, r) => {
      const n = Math.floor(3.6 * sr);
      const d = new Float32Array(n);
      let a = 0;
      let b = 0;
      const p = [0, r.range(0.2, 0.5), r.range(0.7, 1.1), r.range(1.3, 1.9)];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const w = r.next() * 2 - 1;
        a += lp(150, sr) * (w - a);
        b += lp(48, sr) * (a - b);
        let e = 0;
        for (const q of p) if (t > q) e += Math.exp(-(t - q) * 1.7) * Math.min(1, (t - q) * 9);
        d[i] = Math.tanh((a * 1.5 + b * 7) * e) * Math.min(1, (3.6 - t) * 1.5);
      }
      return d;
    },
  },
  wind: {
    n: 1,
    s: loop(7, (t, w, s) => {
      const m = 0.5 + 0.5 * Math.sin((t * 6.283) / 3.5 + Math.sin((t * 6.283) / 7) * 1.4);
      s[0] += (0.012 + 0.03 * m) * (w - s[0]);
      s[1] += 0.004 * (s[0] - s[1]);
      return (s[0] - s[1]) * (1.6 + 1.8 * m);
    }),
  },
  rain: {
    n: 1,
    s: loop(3.2, (_t, w, s) => {
      s[0] += 0.42 * (w - s[0]);
      s[1] += 0.06 * (w - s[1]);
      s[2] = Math.abs(w) > 0.9994 ? 1 : s[2] * 0.992;
      return (s[0] - s[1]) * 0.34 + s[2] * w * 0.4;
    }),
  },
  crickets: {
    n: 1,
    s: loop(4, (t) => {
      const a = Math.sin(t * 4300 * 6.283) * Math.max(0, Math.sin(t * 34 * 6.283)) * (Math.sin(t * 1.5 * 6.283) > 0 ? 1 : 0);
      const b = Math.sin(t * 3650 * 6.283) * Math.max(0, Math.sin(t * 27 * 6.283)) * (Math.sin(t * 1.0 * 6.283 + 2) > -0.2 ? 1 : 0);
      return a * 0.13 + b * 0.09;
    }),
  },
};

const STEP_OF: Record<Surface, string> = {
  soil: "step_soil",
  gravel: "step_gravel",
  rock: "step_rock",
  grass: "step_grass",
  stone: "step_stone",
  mud: "step_soil",
  plaster: "step_stone",
  wood: "step_wood",
  metal: "step_stone",
  cloth: "step_cloth",
  water: "step_water",
};
const HIT_OF: Partial<Record<Surface, string>> = { stone: "hit_stone", rock: "hit_stone", wood: "hit_wood", metal: "hit_metal", plaster: "hit_soil" };

export interface Volumes {
  master: number;
  sfx: number;
  music: number;
}

// مقام البياتي: الدرجة الثانية ربع نغمة، وهو ما يعطي اللون اليمني
const BAYATI = [0, 150, 300, 500, 700, 800, 1000, 1200, 1350, 1500, 1700];
const HIJAZ = [0, 100, 400, 500, 700, 800, 1000, 1200, 1300, 1600, 1700];
const ROOT = 146.83;

export type Mood = "off" | "menu" | "calm" | "tense" | "fight";

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private mus!: GainNode;
  private hall!: ConvolverNode;
  private room!: ConvolverNode;
  private hallIn!: GainNode;
  private roomIn!: GainNode;
  private bufs = new Map<string, AudioBuffer[]>();
  private notes = new Map<string, AudioBuffer>();
  private loops: Record<string, { g: GainNode; v: number }> = {};
  private vol: Volumes = { master: 0.9, sfx: 1, music: 0.6 };
  private rng = new Rng(Date.now() & 0xfffff);
  private live = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private next = 0;
  private beat = 0;
  private deg = 3;
  private rest = 0;
  mood: Mood = "off";
  hrtf = false;
  indoors = false;
  private lx = 0;
  private ly = 0;
  private lz = 0;

  /** يجب استدعاؤها من لمسة أو ضغطة، وفق سياسة المتصفحات. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: "interactive" }));
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.mus = ctx.createGain();
    this.sfx.connect(this.master);
    this.mus.connect(this.master);
    const verb = (len: number, dec: number, sparse: boolean) => {
      const n = Math.floor(len * ctx.sampleRate);
      const b = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c);
        let a = 0;
        for (let i = 0; i < n; i++) {
          const t = i / ctx.sampleRate;
          a += 0.35 * ((this.rng.next() * 2 - 1) * (sparse && this.rng.next() > 0.12 ? 0.25 : 1) - a);
          d[i] = a * Math.exp(-t / dec) * Math.min(1, t * (sparse ? 25 : 400));
        }
      }
      const k = ctx.createConvolver();
      k.buffer = b;
      return k;
    };
    this.hall = verb(2.1, 0.5, true);
    this.room = verb(0.55, 0.13, false);
    this.hallIn = ctx.createGain();
    this.roomIn = ctx.createGain();
    this.hallIn.connect(this.hall).connect(this.sfx);
    this.roomIn.connect(this.room).connect(this.sfx);
    for (const n of ["wind", "rain", "crickets"]) {
      const s = ctx.createBufferSource();
      s.buffer = this.buf(n);
      s.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      s.connect(g).connect(this.sfx);
      s.start();
      this.loops[n] = { g, v: 0 };
    }
    this.volumes(this.vol);
    this.timer = setInterval(() => this.sequence(), 90);
    // تجهيز الأصوات المستخدمة كثيراً حتى لا تتقطع أول طلقة
    const warm = Object.keys(DEFS).filter((k) => !this.bufs.has(k));
    const work = () => {
      const k = warm.shift();
      if (!k) return;
      this.buf(k);
      setTimeout(work, 12);
    };
    setTimeout(work, 50);
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }

  volumes(v: Volumes) {
    this.vol = v;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.master, t, 0.03);
    this.sfx.gain.setTargetAtTime(v.sfx, t, 0.03);
    this.mus.gain.setTargetAtTime(v.music * 0.8, t, 0.1);
  }

  suspend(on: boolean) {
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  private buf(name: string): AudioBuffer {
    let l = this.bufs.get(name);
    if (!l) {
      const d = DEFS[name];
      const ctx = this.ctx!;
      l = Array.from({ length: d.n }, () => {
        const a = d.s(ctx.sampleRate, this.rng);
        const b = ctx.createBuffer(1, a.length, ctx.sampleRate);
        b.getChannelData(0).set(a);
        return b;
      });
      this.bufs.set(name, l);
    }
    return l[Math.floor(this.rng.next() * l.length)];
  }

  listen(x: number, y: number, z: number, fx: number, fy: number, fz: number) {
    this.lx = x;
    this.ly = y;
    this.lz = z;
    const l = this.ctx?.listener;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = fx;
      l.forwardY.value = fy;
      l.forwardZ.value = fz;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(x, y, z);
      l.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  play(name: string, o: { at?: { x: number; y: number; z: number }; gain?: number; rate?: number; ref?: number; verb?: number; cut?: number } = {}) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || !DEFS[name]) return;
    let dist = 0;
    if (o.at) {
      dist = Math.hypot(o.at.x - this.lx, o.at.y - this.ly, o.at.z - this.lz);
      if (dist > 170) return;
    }
    if (this.live > 30 && dist > 12) return;
    const s = ctx.createBufferSource();
    s.buffer = this.buf(name);
    s.playbackRate.value = (o.rate ?? 1) * this.rng.range(0.96, 1.04);
    const g = ctx.createGain();
    g.gain.value = o.gain ?? 1;
    let node: AudioNode = s;
    const cut = Math.min(o.cut ?? 20000, dist > 18 ? 16000 * Math.exp(-dist / 55) + 700 : 20000);
    if (cut < 15000) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = cut;
      node = node.connect(f);
    }
    node = node.connect(g);
    if (o.at) {
      const p = ctx.createPanner();
      p.panningModel = this.hrtf ? "HRTF" : "equalpower";
      p.distanceModel = "inverse";
      p.refDistance = o.ref ?? 4;
      p.rolloffFactor = 1.05;
      p.positionX.value = o.at.x;
      p.positionY.value = o.at.y;
      p.positionZ.value = o.at.z;
      node = node.connect(p);
    }
    node.connect(this.sfx);
    if (o.verb) {
      const v = ctx.createGain();
      v.gain.value = o.verb;
      node.connect(v).connect(this.indoors ? this.roomIn : this.hallIn);
    }
    this.live++;
    s.onended = () => {
      this.live--;
      g.disconnect();
    };
    s.start();
  }

  shot(id: WeaponId, at: { x: number; y: number; z: number } | null, muffled = false) {
    this.play(id, { at: at ?? undefined, gain: at ? 0.95 : 0.62, ref: 9, verb: at ? 0.4 : 0.32, cut: muffled ? 1300 : undefined });
  }

  step(kind: Surface, at: { x: number; y: number; z: number } | null, k: number) {
    this.play(STEP_OF[kind], { at: at ?? undefined, gain: k, ref: 2.4, verb: this.indoors ? 0.25 : 0 });
  }

  impact(kind: Surface, at: { x: number; y: number; z: number }) {
    this.play(HIT_OF[kind] ?? (kind === "water" ? "splash" : "hit_soil"), { at, gain: 0.55, ref: 3.5 });
  }

  ambience(dt: number, o: { wind: number; rain: number; night: number; indoors: boolean }) {
    this.indoors = o.indoors;
    const ctx = this.ctx;
    if (!ctx) return;
    const k = o.indoors ? 0.3 : 1;
    const set = (n: string, v: number) => {
      const l = this.loops[n];
      if (!l || Math.abs(l.v - v) < 0.004) return;
      l.v = v;
      l.g.gain.setTargetAtTime(v, ctx.currentTime, 0.5);
    };
    set("wind", clamp(0.1 + o.wind * 0.55, 0, 0.9) * k);
    set("rain", o.rain * 0.62 * (o.indoors ? 0.38 : 1));
    set("crickets", o.night * (1 - o.rain) * 0.32 * k);
    if (this.rng.chance(dt * 0.3 * (1 - o.night) * (1 - o.rain) * (o.wind < 1 ? 1 : 0.1))) {
      const a = this.rng.range(0, 6.28);
      this.play("bird", { at: { x: this.lx + Math.cos(a) * 14, y: this.ly + 5, z: this.lz + Math.sin(a) * 14 }, gain: 0.3 * k, ref: 6 });
    }
  }

  // ------------------------------------------------------------------ العود والطبل

  /** وتر عود بخوارزمية Karplus-Strong */
  private pluck(cents: number, bright: number): AudioBuffer {
    const key = `${cents}|${bright}`;
    let b = this.notes.get(key);
    if (b) return b;
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const f = ROOT * 2 ** (cents / 1200);
    const n = Math.floor(sr * 2.1);
    b = ctx.createBuffer(1, n, sr);
    const d = b.getChannelData(0);
    const P = sr / f;
    const N = Math.floor(P);
    const fr = P - N;
    const line = new Float32Array(N + 1);
    let a = 0;
    for (let i = 0; i <= N; i++) {
      a += bright * (this.rng.next() * 2 - 1 - a);
      line[i] = a;
    }
    let i0 = 0;
    let prev = 0;
    let body = 0;
    for (let i = 0; i < n; i++) {
      const i1 = (i0 + 1) % (N + 1);
      const x = line[i0] * (1 - fr) + line[i1] * fr;
      const y = (x * 0.52 + prev * 0.48) * 0.9965;
      prev = x;
      line[i0] = y;
      i0 = i1;
      body += lp(420, sr) * (x - body);
      d[i] = (x * 0.62 + body * 0.75) * Math.min(1, i / 40) * Math.min(1, (n - i) / (sr * 0.3));
    }
    this.notes.set(key, b);
    return b;
  }

  private note(cents: number, t: number, gain: number, bright = 0.42) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.pluck(cents, bright);
    const g = ctx.createGain();
    g.gain.value = gain;
    s.connect(g);
    g.connect(this.mus);
    const v = ctx.createGain();
    v.gain.value = 0.3;
    g.connect(v).connect(this.hall);
    s.start(t);
  }

  private drum(kind: "dum" | "tak", t: number, gain: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.connect(this.mus);
    if (kind === "dum") {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(128, t);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.09);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.36);
    } else {
      const s = ctx.createBufferSource();
      s.buffer = this.buf("hit_wood");
      s.playbackRate.value = 2.7;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 2300;
      f.Q.value = 0.8;
      g.gain.value = gain * 1.7;
      s.connect(f).connect(g);
      s.start(t);
    }
  }

  private sequence() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.06;
    while (this.next < ctx.currentTime + 0.25) {
      const r = this.rng;
      const m = this.mood;
      if (m === "fight" || m === "tense") {
        // إيقاع سريع رباعي مع قرار متكرر في الحجاز
        const s = this.beat % 16;
        const dt = m === "fight" ? 0.142 : 0.19;
        if (s === 0 || s === 6 || (m === "fight" && s === 10)) this.drum("dum", this.next, m === "fight" ? 0.75 : 0.42);
        if (s === 4 || s === 12 || (m === "fight" && (s === 7 || s === 14 || s === 15))) this.drum("tak", this.next, m === "fight" ? 0.3 : 0.14);
        const bar = Math.floor(this.beat / 16) % 4;
        const riff = [0, -1, 0, 1, -1, 2, 1, -1, 0, -1, 3, 2, 1, -1, 1, 0][s];
        if (riff >= 0 && (m === "fight" || s % 4 === 0)) this.note(HIJAZ[riff + (bar === 3 ? 1 : 0)] - 1200, this.next, 0.3, 0.55);
        if (m === "fight" && bar === 2 && s % 4 === 2) this.note(HIJAZ[4 + ((s / 4) | 0)], this.next, 0.14, 0.4);
        this.beat++;
        this.next += dt;
      } else if (m === "menu" || m === "calm") {
        // تقاسيم حرة في البياتي
        const quiet = m === "calm" ? 0.5 : 1;
        if (this.rest > 0) {
          this.rest--;
          this.next += 0.3;
          continue;
        }
        this.deg = clamp(this.deg + r.pick([-2, -1, -1, -1, 1, 1, 2, 0]), 0, 9);
        const end = r.chance(m === "calm" ? 0.2 : 0.13);
        if (end) this.deg = r.chance(0.7) ? 0 : 3;
        this.note(BAYATI[this.deg], this.next, 0.34 * quiet * r.range(0.7, 1));
        if (end) {
          this.note(-1200, this.next + 0.04, 0.3 * quiet, 0.3);
          this.rest = r.int(4, m === "calm" ? 26 : 9);
        }
        if (!end && r.chance(0.2)) {
          this.note(BAYATI[this.deg + 1], this.next + 0.09, 0.2 * quiet);
          this.note(BAYATI[this.deg], this.next + 0.18, 0.2 * quiet);
        }
        this.next += r.pick([0.22, 0.22, 0.44, 0.44, 0.66]);
      } else {
        this.next += 0.3;
      }
    }
  }

  setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    this.beat = 0;
    this.rest = m === "calm" ? 10 : 0;
  }

  jingle(kind: "win" | "lose" | "pick" | "agate" | "goal") {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.02;
    const seq: Record<typeof kind, [number, number, number][]> = {
      win: [[0, 0, 0.5], [500, 0.16, 0.5], [700, 0.32, 0.5], [1200, 0.48, 0.6], [1000, 0.72, 0.4], [1200, 0.88, 0.6], [0, 0.9, 0.5]],
      lose: [[700, 0, 0.45], [500, 0.26, 0.45], [300, 0.52, 0.45], [150, 0.78, 0.4], [0, 1.1, 0.5], [-1200, 1.12, 0.5]],
      pick: [[700, 0, 0.3], [1200, 0.07, 0.3]],
      agate: [[700, 0, 0.35], [1000, 0.08, 0.35], [1200, 0.16, 0.4], [1700, 0.26, 0.4]],
      goal: [[500, 0, 0.4], [700, 0.1, 0.4], [1000, 0.2, 0.45]],
    };
    for (const [c, d, g] of seq[kind]) this.note(c, t + d, g, 0.5);
    if (kind === "win") [0, 0.32, 0.48, 0.88].forEach((d) => this.drum("dum", t + d, 0.6));
  }
}
