import type * as THREE from "three";
import type { Tier } from "../render/materials";

const ORDER: Tier[] = ["low", "medium", "high"];

/** تقدير أولي لقدرة الجهاز من المعالج والذاكرة واسم معالج الرسومات. */
export function detectTier(gl: WebGLRenderingContext | WebGL2RenderingContext): { tier: Tier; cap: Tier; gpu: string } {
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 4;
  const mem = nav.deviceMemory ?? 4;
  const mobile = window.matchMedia("(pointer: coarse)").matches;
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return { tier: "low", cap: "low", gpu };
  const adreno = /adreno[^\d]*(\d{3})/i.exec(gpu);
  if (adreno) {
    const n = Number(adreno[1]);
    const t: Tier = n >= 730 ? "high" : n >= 610 ? "medium" : "low";
    return { tier: t === "high" ? "medium" : t, cap: t, gpu };
  }
  const mali = /mali-g(\d+)/i.exec(gpu);
  if (mali) {
    const n = Number(mali[1]);
    const t: Tier = n >= 700 ? "high" : (n >= 57 && n < 100) || n >= 310 ? "medium" : "low";
    return { tier: t === "high" ? "medium" : t, cap: t, gpu };
  }
  if (/powervr|sgx|videocore/i.test(gpu)) return { tier: "low", cap: "medium", gpu };
  if (mobile) return { tier: cores >= 6 && mem >= 4 ? "medium" : "low", cap: "high", gpu };
  if (/intel/i.test(gpu) && !/arc|iris xe/i.test(gpu)) return { tier: "medium", cap: "high", gpu };
  return { tier: cores >= 6 && mem >= 8 ? "high" : "medium", cap: "high", gpu };
}

/**
 * الوضع التلقائي: يقيس زمن الإطار فعلياً، ويعدّل دقة العرض أولاً،
 * ثم ينتقل بين المستويات عند استنفاد مدى الدقة.
 */
export class Quality {
  scale = 1;
  tier: Tier;
  auto = true;
  fps = 60;
  private acc = 0;
  private n = 0;
  private good = 0;
  private bad = 0;
  private cool = 3;

  constructor(
    tier: Tier,
    private cap: Tier,
  ) {
    this.tier = tier;
  }

  static maxRatio(tier: Tier): number {
    return tier === "low" ? 1 : tier === "medium" ? 1.4 : 2;
  }

  ratio(): number {
    return Math.min(window.devicePixelRatio || 1, Quality.maxRatio(this.tier)) * this.scale;
  }

  /** يعيد "scale" أو "tier" عندما يجب تطبيق تغيير. */
  sample(dt: number): "scale" | "tier" | null {
    if (dt <= 0 || dt > 0.5) return null;
    this.acc += dt;
    this.n++;
    if (this.acc < 1.2) return null;
    this.fps = this.n / this.acc;
    this.acc = 0;
    this.n = 0;
    if (!this.auto) return null;
    if (this.cool > 0) {
      this.cool -= 1.2;
      return null;
    }
    const f = this.fps;
    if (f < 40) {
      this.good = 0;
      this.bad++;
      if (this.scale > 0.72) {
        this.scale = Math.max(0.7, this.scale - (f < 25 ? 0.15 : 0.1));
        this.cool = 1;
        return "scale";
      }
      const i = ORDER.indexOf(this.tier);
      if (i > 0 && this.bad > 1) {
        this.tier = ORDER[i - 1];
        this.cap = this.tier;
        this.scale = 0.85;
        this.bad = 0;
        this.cool = 4;
        return "tier";
      }
    } else if (f > 54) {
      this.bad = 0;
      this.good++;
      if (this.good >= 4 && this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.1);
        this.good = 0;
        return "scale";
      }
      const i = ORDER.indexOf(this.tier);
      if (this.good >= 12 && i < ORDER.indexOf(this.cap)) {
        this.tier = ORDER[i + 1];
        this.scale = 0.9;
        this.good = 0;
        this.cool = 6;
        return "tier";
      }
    } else this.good = this.bad = 0;
    return null;
  }

  apply(r: THREE.WebGLRenderer) {
    r.setPixelRatio(this.ratio());
  }
}
