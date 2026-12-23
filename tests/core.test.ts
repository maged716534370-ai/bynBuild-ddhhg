/**
 * اختبارات بلا متصفح: العالم والملاحة والمهمات والحفظ.
 * التشغيل: npx esbuild tests/core.test.ts --bundle --platform=node --outfile=/tmp/core.test.cjs && node --test /tmp/core.test.cjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DIFF, ENDLESS_MISSION, FOES, type At, GATES, MISSIONS, ROAM_MISSION, type Spawn, endlessWave, scaling } from "../src/game/data/missions";
import { WEAPONS, WEAPON_IDS } from "../src/game/data/weapons";
import { Geo } from "../src/game/render/geo";
import { type Kv, type SaveGame, cleanSettings, crc32, isSave, pack, read, unpack, write } from "../src/game/systems/save";
import { Collision, type Mover } from "../src/game/world/collision";
import { type Door, type House, type Lamp, buildHouse } from "../src/game/world/houses";
import { AGATES, HOUSES } from "../src/game/world/layout";
import { Nav } from "../src/game/world/nav";
import { buildProps } from "../src/game/world/props";
import { Terrain } from "../src/game/world/terrain";

const terrain = new Terrain();
const col = new Collision(terrain);
const doors: Door[] = [];
const lamps: Lamp[] = [];
const houses = new Map<string, House>();
const plug = new Geo();
HOUSES.forEach((s, i) => {
  const h = buildHouse(s, i, terrain.padHeight(s), new Geo(), plug, doors, lamps);
  col.addGroup(h.group);
  houses.set(s.id, h);
});
buildProps({ town: new Geo(), shibam: new Geo(), mountain: new Geo(), farm: new Geo(), fort: new Geo(), misc: new Geo() }, col, terrain, lamps);
const nav = new Nav(col);

const open = (id: string, on: boolean) => doors.filter((d) => d.id.startsWith(`${id}.`)).forEach((d) => (d.solid.on = !on));

/** يمشي جسم فعلي على المسار بنفس فيزياء اللعبة، ويعيد سبب التعثر أو null. */
function walk(path: Float32Array): string | null {
  const m: Mover = { x: path[0], y: path[1] + 0.05, z: path[2], vx: 0, vy: 0, vz: 0, r: 0.3, h: 1.72, ground: true, kind: "soil", land: 0 };
  let k = 1;
  let t = 0;
  while (k * 3 < path.length) {
    t += 1 / 40;
    if (t > 120) return `توقف عند ${k}/${path.length / 3} (${m.x.toFixed(2)}, ${m.y.toFixed(2)}, ${m.z.toFixed(2)}) نحو (${path[k * 3].toFixed(2)}, ${path[k * 3 + 1].toFixed(2)}, ${path[k * 3 + 2].toFixed(2)})`;
    const dx = path[k * 3] - m.x;
    const dz = path[k * 3 + 2] - m.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.34 && Math.abs(path[k * 3 + 1] - m.y) < 1.2) {
      k++;
      continue;
    }
    m.vx = (dx / (d || 1)) * 4;
    m.vz = (dz / (d || 1)) * 4;
    col.move(m, 1 / 40);
  }
  return null;
}

const place = (at: At): { x: number; y: number; z: number } => {
  if ("h" in at) {
    const h = houses.get(at.h);
    assert.ok(h, `بيت غير معروف ${at.h}`);
    if (at.f >= h.spec.floors) return h.roof;
    const l = h.rooms.filter((r) => r.floor === at.f);
    assert.ok(l.length, `${at.h} بلا غرفة في الطابق ${at.f}`);
    return l[Math.min(at.r ?? 0, l.length - 1)];
  }
  const [x, z] = at as readonly [number, number];
  return { x, y: terrain.height(x, z), z };
};

const reach = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): string | null => {
  const na = nav.nearest(a.x, a.y, a.z, 5);
  const nb = nav.nearest(b.x, b.y, b.z, 5);
  if (na < 0 || nb < 0) return "لا عقدة قريبة";
  if (Math.abs(nav.ny(nb) - b.y) > 0.8) return `أقرب عقدة على ارتفاع مختلف ${(nav.ny(nb) - b.y).toFixed(1)}`;
  if (na === nb) return null;
  const p = nav.path(na, nb, 200000);
  if (!p) return "لا مسار";
  const e = p.length - 3;
  const d = Math.hypot(p[e] - nav.nx(nb), p[e + 2] - nav.nz(nb));
  return d < 0.8 && Math.abs(p[e + 1] - nav.ny(nb)) < 0.6 ? null : `انتهى المسار قبل الهدف بـ ${d.toFixed(1)}م وارتفاع ${(p[e + 1] - nav.ny(nb)).toFixed(1)}`;
};

test("كل بيت: يمكن الدخول من الباب وصعود الدرج حتى السطح مشياً", () => {
  const bad: string[] = [];
  for (const [id, h] of houses) {
    open(id, true);
    const a = nav.nearest(h.door.x, h.door.y, h.door.z);
    for (const s of [...h.rooms, h.roof]) {
      const why = reach(h.door, s);
      if (why) bad.push(`${id} طابق ${s.floor}: ${why}`);
      else {
        const p = nav.path(a, nav.nearest(s.x, s.y, s.z), 200000);
        const w = p && walk(p);
        if (w) bad.push(`${id} طابق ${s.floor}: ${w}`);
      }
    }
    open(id, false);
  }
  assert.deepEqual(bad, []);
});

test("كل مواضع المهمات والغنائم والعقيق قابلة للوصول من نقطة البداية", () => {
  const bad: string[] = [];
  for (const m of [...MISSIONS, ENDLESS_MISSION, ROAM_MISSION]) {
    const start = { x: m.start[0], y: terrain.height(m.start[0], m.start[1]), z: m.start[1] };
    const check = (at: At, what: string) => {
      const why = reach(start, place(at));
      if (why) bad.push(`مهمة ${m.id} ${what} ${JSON.stringify(at)}: ${why}`);
    };
    const foe = (s: Spawn) => {
      check(s.at, s.t);
      s.go?.forEach((g) => check(g, `${s.t} دورية`));
    };
    m.foes.forEach(foe);
    m.loot.forEach((l) => check(l.at, "غنيمة"));
    for (const g of m.goals) {
      if ("add" in g) g.add?.forEach(foe);
      if (g.k === "waves") g.sets.flat().forEach(foe);
      if (g.k === "collect" || g.k === "use") g.items.forEach((i) => check(i, g.name));
      if (g.k === "weapon" || g.k === "hold" || g.k === "reach") check(g.at, "هدف");
    }
    if (m === ENDLESS_MISSION) GATES.forEach((g) => check(g, "مدخل موجة"));
    if (m === ROAM_MISSION) AGATES.forEach((g) => check(typeof g.at === "string" ? { h: g.at, f: g.floor ?? 0, r: 1 } : [g.at[0], g.at[1]], `عقيق ${g.id}`));
  }
  assert.deepEqual(bad, []);
});

test("الجدران تحجب الرؤية والرصاص والكاميرا من الداخل والخارج", () => {
  for (const [id, h] of houses) {
    const r = h.rooms[h.rooms.length - 1];
    const y = r.y + 1.7;
    let walls = 0;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      if (col.ray(r.x, y, r.z, Math.cos(a), 0, Math.sin(a), 9)) walls++;
    }
    // بعض الأشعة تخرج من النوافذ والأبواب، لكن أغلبها يجب أن يصطدم
    assert.ok(walls >= 18, `${id}: ${walls} من 32 شعاعاً فقط اصطدم بجدار من الداخل`);
    assert.ok(col.ray(r.x, r.y + 1, r.z, 0, -1, 0, 3), `${id}: لا أرضية`);
    const g = h.group;
    assert.ok(!col.clear(g.x + 40, h.y + 1.2, g.z + 40, g.x, h.y + 1.2, g.z), `${id}: مكشوف من الخارج عبر الجدران`);
  }
});

test("المستويات تزداد صعوبة: صحة وضرر ودقة وعدد رماة", () => {
  for (let l = 2; l <= 10; l++) {
    const a = scaling(l - 1);
    const b = scaling(l);
    assert.ok(b.hp > a.hp && b.dmg > a.dmg && b.acc < a.acc && b.react < a.react && b.shooters >= a.shooters);
  }
  const first = (n: number) => endlessWave(n, (l) => l[0]).length;
  for (let n = 2; n < 12; n++) assert.ok(first(n) >= first(n - 1));
  const power = (m: (typeof MISSIONS)[number]) => {
    const all = [...m.foes, ...m.goals.flatMap((g) => ("add" in g ? (g.add ?? []) : g.k === "waves" ? g.sets.flat() : []))];
    return all.reduce((s, f) => s + FOES[f.t].hp * scaling(m.id).hp * scaling(m.id).dmg, 0);
  };
  assert.ok(power(MISSIONS[9]) > power(MISSIONS[4]) && power(MISSIONS[4]) > power(MISSIONS[0]));
  assert.ok(DIFF.hard.score > DIFF.normal.score && DIFF.normal.score > DIFF.easy.score);
});

test("بيانات الأسلحة صالحة", () => {
  for (const id of WEAPON_IDS) {
    const w = WEAPONS[id];
    assert.equal(w.id, id);
    assert.ok(w.damage > 0 && w.mag > 0 && w.reserve >= w.mag && w.reload > 0 && w.rpm > 0 && w.aim < w.hip && w.near < w.far);
  }
});

const kv = (): Kv & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

const sample = (score: number): SaveGame => ({
  at: 1, auto: false, mission: 3, name: "المخطوطات", place: "المدينة", difficulty: "normal", objective: 0, progress: 0, done: [1], score, kills: 2, heads: 1, shots: 9, hits: 4, seconds: 60, damage: 12, x: 1, y: 6, z: 2, yaw: 0.4, hp: 71, bandages: 1,
  gear: [{ id: "ak", mag: 12, reserve: 60 }], cur: 0, time: 15, weather: "clear", foes: [{ t: "scout", stay: false, hunt: false, x: 1, y: 2, z: 3, hp: 20 }], taken: ["l1"], doors: ["s1.main"], wave: 0,
});

test("الحفظ: كتابة وقراءة، وكشف التلف، واستعادة النسخة الاحتياطية", () => {
  const s = kv();
  assert.ok(write(s, "slot-1", sample(100)));
  assert.ok(write(s, "slot-1", sample(250)));
  assert.equal(read(s, "slot-1", isSave)?.data.score, 250);
  const key = "yemen-battle:slot-1";
  s.m.set(key, s.m.get(key)!.replace("250", "999"));
  const r = read(s, "slot-1", isSave);
  assert.equal(r?.restored, true);
  assert.equal(r?.data.score, 100);
  s.m.set(`${key}.bak`, "{");
  assert.equal(read(s, "slot-1", isSave), null);
});

test("الحفظ: رفض البيانات غير المنطقية رغم سلامة البصمة", () => {
  for (const bad of [{ ...sample(1), hp: 900 }, { ...sample(1), x: Number.NaN }, { ...sample(1), gear: [{ id: "tank", mag: 1, reserve: 1 }] }, { ...sample(1), foes: "x" }, null, []])
    assert.equal(unpack(pack(bad), isSave), null);
  assert.notEqual(crc32("سلام"), crc32("سلاح"));
});

test("الإعدادات التالفة تعود إلى حدود آمنة", () => {
  const s = cleanSettings({ fov: 500, master: -3, sens: Number.NaN, quality: "ultra" as never });
  assert.equal(s.fov, 85);
  assert.equal(s.master, 0);
  assert.equal(s.sens, 1);
  assert.equal(s.quality, "auto");
});
