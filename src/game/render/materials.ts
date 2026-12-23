import * as THREE from "three";
import { ENV } from "./patch";
import { TextureLab } from "./textures";

export type Tier = "low" | "medium" | "high";

export type MatName =
  | "brick"
  | "ashlar"
  | "rubble"
  | "mud"
  | "plaster"
  | "wood"
  | "frieze"
  | "carpet"
  | "lattice"
  | "door"
  | "glassOut"
  | "glassIn"
  | "paint"
  | "metal"
  | "gunwood"
  | "leaf"
  | "bark"
  | "cloth"
  | "skin"
  | "rockm"
  | "ridge"
  | "lamp"
  | "plug";

const BASE: Partial<Record<MatName, { tex: string; rough: number; n: number }>> = {
  brick: { tex: "brick", rough: 0.92, n: 1 },
  ashlar: { tex: "ashlar", rough: 0.9, n: 1.1 },
  rubble: { tex: "rubble", rough: 0.95, n: 1.1 },
  mud: { tex: "mud", rough: 0.97, n: 0.9 },
  plaster: { tex: "plaster", rough: 0.9, n: 0.7 },
  wood: { tex: "wood", rough: 0.8, n: 0.9 },
  frieze: { tex: "frieze", rough: 0.9, n: 1 },
  carpet: { tex: "carpet", rough: 1, n: 0 },
  lattice: { tex: "lattice", rough: 0.8, n: 1 },
  door: { tex: "door", rough: 0.72, n: 0 },
  bark: { tex: "wood", rough: 0.95, n: 1.2 },
  rockm: { tex: "rock", rough: 0.95, n: 1.1 },
  ridge: { tex: "soil", rough: 1, n: 0 },
};

/**
 * مكتبة المواد. في المستوى المنخفض نستخدم Lambert بلا خرائط إضافية،
 * وفي المتوسط والمرتفع مواد PBR كاملة.
 */
export class Materials {
  lab!: TextureLab;
  tier!: Tier;
  leafTex!: THREE.Texture;
  noiseTex!: THREE.Texture;
  spriteTex!: THREE.Texture;
  private glassTex!: { map: THREE.Texture; glow: THREE.Texture };
  private mats = new Map<MatName, THREE.Material>();
  private env: THREE.Texture | null = null;
  /** البيوت التي يُعرض داخلها حالياً، فتُخفى سدادات نوافذها. */
  readonly open = new Float32Array(48);

  constructor(
    tier: Tier,
    private maxAniso: number,
  ) {
    this.setup(tier);
  }

  private setup(tier: Tier) {
    this.tier = tier;
    const size = tier === "low" ? 256 : 512;
    this.lab = new TextureLab(
      size,
      Math.min(this.maxAniso, tier === "high" ? 8 : tier === "medium" ? 3 : 1),
      tier !== "low",
      tier === "high",
    );
    this.leafTex ??= this.lab.leaves();
    this.noiseTex ??= this.lab.noise();
    this.spriteTex ??= this.lab.sprites();
    this.glassTex ??= this.lab.qamariya();
  }

  /** أسماء الخامات التي يجب توليدها أثناء شاشة التحميل. */
  static readonly warm = [
    "brick",
    "ashlar",
    "rubble",
    "mud",
    "plaster",
    "wood",
    "soil",
    "gravel",
    "rock",
    "grass",
    "fabric",
    "lattice",
    "frieze",
    "carpet",
    "door",
  ];

  setTier(tier: Tier) {
    if (tier === this.tier) return;
    const oldLab = this.lab;
    const old = [...this.mats.values()];
    this.mats.clear();
    this.setup(tier);
    // نؤجل التخلص من القديم حتى ينتهي تبديل المواد في المشهد.
    setTimeout(() => {
      old.forEach((m) => m.dispose());
      oldLab.dispose();
    }, 1500);
  }

  setEnv(tex: THREE.Texture | null) {
    this.env = tex;
    for (const n of ["metal", "gunwood"] as const) {
      const m = this.mats.get(n);
      if (m instanceof THREE.MeshStandardMaterial) {
        m.envMap = tex;
        m.needsUpdate = true;
      }
    }
  }

  get(name: MatName): THREE.Material {
    let m = this.mats.get(name);
    if (!m) {
      m = this.create(name);
      m.name = name;
      // جدراننا أوجه مفردة؛ بدون هذا تمر الشمس عبرها إلى داخل الغرف.
      m.shadowSide = THREE.DoubleSide;
      this.mats.set(name, m);
    }
    return m;
  }

  /** يعيد إسناد مواد المستوى الحالي لكل مجسم في المشهد. */
  reassign(root: THREE.Object3D) {
    root.traverse((o) => {
      const names = o.userData.m as MatName | MatName[] | undefined;
      if (!names) return;
      (o as THREE.Mesh).material = Array.isArray(names) ? names.map((n) => this.get(n)) : this.get(names);
    });
  }

  private create(name: MatName): THREE.Material {
    const low = this.tier === "low";
    const b = BASE[name];
    if (b) {
      const t = this.lab.get(b.tex);
      if (low) return new THREE.MeshLambertMaterial({ map: t.map, vertexColors: true });
      return new THREE.MeshStandardMaterial({
        map: t.map,
        normalMap: b.n ? (t.normal ?? null) : null,
        normalScale: new THREE.Vector2(b.n, b.n),
        roughnessMap: t.rough ?? null,
        roughness: t.rough ? 1 : b.rough,
        metalness: 0,
        vertexColors: true,
      });
    }
    switch (name) {
      case "glassOut":
      case "glassIn": {
        const inside = name === "glassIn";
        const p = {
          map: this.glassTex.map,
          emissiveMap: this.glassTex.glow,
          emissive: new THREE.Color(1, 0.92, 0.8),
          emissiveIntensity: inside ? 1.2 : 0.05,
        };
        return low
          ? new THREE.MeshLambertMaterial(p)
          : new THREE.MeshStandardMaterial({ ...p, roughness: inside ? 0.6 : 0.3, metalness: 0 });
      }
      case "paint":
        return low
          ? new THREE.MeshLambertMaterial({ vertexColors: true })
          : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
      case "metal":
        return low
          ? new THREE.MeshLambertMaterial({ vertexColors: true })
          : new THREE.MeshStandardMaterial({
              vertexColors: true,
              roughness: 0.42,
              metalness: 0.75,
              envMap: this.env,
              envMapIntensity: 1.3,
            });
      case "gunwood":
        return low
          ? new THREE.MeshLambertMaterial({ vertexColors: true })
          : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, envMap: this.env });
      case "cloth": {
        const t = this.lab.get("fabric");
        return low
          ? new THREE.MeshLambertMaterial({ map: t.map, vertexColors: true, side: THREE.DoubleSide })
          : new THREE.MeshStandardMaterial({
              map: t.map,
              normalMap: t.normal ?? null,
              normalScale: new THREE.Vector2(0.55, 0.55),
              vertexColors: true,
              roughness: 0.94,
              side: THREE.DoubleSide,
            });
      }
      case "skin":
        return low
          ? new THREE.MeshLambertMaterial({ vertexColors: true })
          : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 });
      case "leaf": {
        const m = low
          ? new THREE.MeshLambertMaterial({ map: this.leafTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true })
          : new THREE.MeshStandardMaterial({
              map: this.leafTex,
              alphaTest: 0.42,
              side: THREE.DoubleSide,
              vertexColors: true,
              roughness: 0.82,
            });
        m.onBeforeCompile = (s) => {
          s.uniforms.uEnvD = { value: ENV.d };
          s.vertexShader = s.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            #ifdef USE_INSTANCING
              vec2 wp = instanceMatrix[3].xz;
            #else
              vec2 wp = vec2( 0.0 );
            #endif
            float sway = uEnvD.y * min( position.y * 0.1, 0.6 );
            float tt = uEnvD.x;
            transformed.x += sway * ( sin( tt * 1.7 + wp.x * 0.4 + position.z ) * 0.55 + sin( tt * 4.3 + position.x * 2.0 + wp.y ) * 0.2 );
            transformed.z += sway * ( cos( tt * 1.4 + wp.y * 0.4 + position.x ) * 0.45 );`,
          );
          // نثبت العمود الناظم على الوجهين كي لا تظهر الأوراق الخلفية سوداء.
          s.fragmentShader = s.fragmentShader.replace(
            "#include <normal_fragment_begin>",
            "#include <normal_fragment_begin>\n normal = normalize( vNormal );\n",
          );
        };
        return m;
      }
      case "lamp":
        return new THREE.MeshBasicMaterial({ vertexColors: true });
      case "plug": {
        const m = new THREE.MeshBasicMaterial({ vertexColors: true });
        m.onBeforeCompile = (s) => {
          s.uniforms.uOpen = { value: this.open };
          s.vertexShader = s.vertexShader
            .replace("#include <common>", "#include <common>\nuniform float uOpen[ 48 ];")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed *= 1.0 - uOpen[ int( uv.y + 0.5 ) ];");
        };
        return m;
      }
      default:
        throw new Error(name);
    }
  }

  /** ليل/نهار: توهج القمريات والنوافذ البعيدة والمصابيح. */
  setNight(night: number, day: number) {
    const set = (n: MatName, v: number) => {
      const m = this.mats.get(n) as THREE.MeshStandardMaterial | undefined;
      if (m) m.emissiveIntensity = v;
    };
    set("glassOut", 0.04 + night * 1.5);
    set("glassIn", 0.12 + day * 1.5);
    (this.mats.get("plug") as THREE.MeshBasicMaterial | undefined)?.color.setScalar(0.12 + night * 1.6);
    (this.mats.get("lamp") as THREE.MeshBasicMaterial | undefined)?.color.setScalar(1.6 + night * 2.4);
  }
}
