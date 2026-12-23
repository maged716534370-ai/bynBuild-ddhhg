"use client";

import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { DIFF, ENDLESS, MISSIONS, ROAM } from "@/game/data/missions";
import type { Game } from "@/game/game";
import { type BoardMode, type BoardRow, fetchBoard, postScore } from "@/game/systems/board";
import { type Difficulty, SLOTS, type SaveGame, type Settings, type SlotId } from "@/game/systems/save";
import { AGATES } from "@/game/world/layout";
import { WEATHER_AR } from "@/game/world/atmos";
import { Key } from "./Hud";
import { Icon, Qamariya } from "./icons";
import { clockOf, fmt, useUi } from "./useUi";

export type Panel = "missions" | "settings" | "saves" | "scores" | "about";

const DIFFS: Difficulty[] = ["easy", "normal", "hard"];

export function Sheet({ title, onBack, children, wide }: { title: string; onBack: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <section
      role="dialog"
      aria-label={title}
      className={`absolute inset-y-0 right-0 flex w-full flex-col bg-ink/94 ${wide ? "" : "md:w-[min(640px,62vw)]"}`}
      style={{ paddingRight: "var(--sr)", paddingLeft: "var(--sl)", paddingTop: "var(--st)" }}
    >
      <header className="flex items-center gap-2 px-4 pb-1 pt-3 sm:px-6">
        <button type="button" autoFocus aria-label="رجوع" className="-mr-2 grid h-11 w-11 place-items-center rounded-[5px] hover:bg-ink3" onClick={onBack}>
          <Icon name="back" />
        </button>
        <h2 className="font-display text-[26px] font-extrabold leading-tight sm:text-[30px]">{title}</h2>
      </header>
      <div className="frieze mx-4 mb-2 opacity-35 sm:mx-6" />
      <div className="scroll min-h-0 flex-1 px-4 pb-6 pt-2 sm:px-6" style={{ paddingBottom: "calc(24px + var(--sb))" }}>
        {children}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- القائمة الرئيسية

export function MainMenu({ game, open, play, install }: { game: Game; open: (p: Panel) => void; play: (id: number) => void; install: (() => void) | null }) {
  const [auto] = useState(() => game.slot("auto")?.data ?? null);
  const touch = useUi(game, (u) => u.touch);
  const [tall, setTall] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(orientation: portrait)");
    const f = () => setTall(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0 bg-[linear-gradient(to_left,rgb(12_20_36/.9)_0%,rgb(12_20_36/.72)_30%,transparent_62%)] portrait:bg-[linear-gradient(to_top,rgb(12_20_36/.95)_0%,rgb(12_20_36/.8)_42%,transparent_72%)]" />
      <main
        className="absolute inset-y-0 right-0 flex w-[min(100%,470px)] flex-col justify-center gap-3 px-6 sm:px-9 portrait:w-full portrait:justify-end"
        style={{ paddingRight: "calc(26px + var(--sr))", paddingBottom: "calc(26px + var(--sb))" }}
      >
        <h1 className="title font-display font-black">معركة اليمن</h1>
        <div className="frieze opacity-90" />
        <p className="mb-1 text-[15px] leading-relaxed text-gyp sm:text-[17px]">احرس وادي السدر، واطرد عصابة الرماد من قراه وأبراجه.</p>

        <div className="flex gap-2.5">
          {auto ? (
            <>
              <button type="button" className="btn btn-main min-h-[54px] flex-[1.5] text-[17px]" onClick={() => game.load("auto")}>
                <Icon name="play" size={20} fill="currentColor" />
                متابعة اللعب
              </button>
              <button type="button" className="btn btn-line min-h-[54px] flex-1" onClick={() => play(1)}>
                لعبة جديدة
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-main min-h-[54px] flex-1 text-[18px]" onClick={() => play(Math.min(game.profile.unlocked, MISSIONS.length))}>
              <Icon name="play" size={20} fill="currentColor" />
              {game.profile.unlocked > 1 ? `ابدأ المهمة ${game.profile.unlocked}` : "ابدأ اللعب"}
            </button>
          )}
        </div>
        {auto && (
          <p className="-mt-1 text-[13px] text-gyp2">
            المهمة {auto.mission}: {auto.name}، {fmt(auto.score)} نقطة
          </p>
        )}
        <div className="grid grid-cols-3 gap-2.5">
          <button type="button" className="btn btn-line px-2" onClick={() => open("missions")}>
            <Icon name="flag" size={19} />
            المهمات
          </button>
          <button type="button" className="btn btn-line px-2" onClick={() => play(ENDLESS)}>
            <Icon name="waves" size={19} />
            الصمود
          </button>
          <button type="button" className="btn btn-line px-2" onClick={() => play(ROAM)}>
            <Icon name="walk" size={19} />
            تجوّل
          </button>
        </div>
        <nav className="flex flex-wrap items-center gap-x-1" aria-label="أقسام أخرى">
          {(
            [
              ["settings", "الإعدادات"],
              ["saves", "الحفظ"],
              ["scores", "الأبطال"],
              ["about", "عن اللعبة"],
            ] as [Panel, string][]
          ).map(([p, t]) => (
            <button key={p} type="button" className="btn-text cursor-pointer text-[15px]" onClick={() => open(p)}>
              {t}
            </button>
          ))}
          {install && (
            <button type="button" className="btn-text flex cursor-pointer items-center gap-1.5 text-[15px] text-amber" onClick={install}>
              <Icon name="down" size={18} />
              ثبّتها على الجهاز
            </button>
          )}
        </nav>
        {touch && tall && <p className="text-[13px] text-gyp2">أدر الهاتف أفقياً لترى ساحة أوسع.</p>}
        <p className="hidden text-[12.5px] text-gyp2 portrait:block">تطوير وحقوق الملكية © عصام ماجد رشاد</p>
      </main>
      <p className="hud-shadow absolute text-[12.5px] text-gyp portrait:hidden" style={{ left: "calc(18px + var(--sl))", bottom: "calc(12px + var(--sb))" }}>
        تطوير وحقوق الملكية © عصام ماجد رشاد
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- المهمات

const timeName = (h: number) => (h < 6.6 ? "الفجر" : h < 11 ? "الصباح" : h < 14.5 ? "الظهيرة" : h < 16.5 ? "العصر" : h < 18.6 ? "الغروب" : "الليل");

export function Missions({ game, onBack, play }: { game: Game; onBack: () => void; play: (id: number, d: Difficulty) => void }) {
  const p = game.profile;
  const [sel, setSel] = useState(Math.min(p.unlocked, MISSIONS.length));
  const [diff, setDiff] = useState<Difficulty>(game.settings.difficulty);
  const m = MISSIONS[sel - 1];
  const best = p.best[String(sel)];
  const lit = Object.entries(p.best).reduce((a, [k, b]) => a + (Number(k) <= 10 ? b.stars : 0), 0);
  return (
    <Sheet title="المهمات" onBack={onBack} wide>
      <div className="mx-auto flex max-w-[1180px] flex-col gap-5 landscape:min-h-full landscape:flex-row landscape:items-center landscape:gap-8">
        <div className="flex-[1.75]">
          <p className="mb-3 text-[14px] text-gyp2">
            كل نافذة مهمة، وكل نجمة تضيء حلقة من زجاجها. أضأت <span className="num font-bold text-gyp">{lit}</span> من 30.
          </p>
          <div className="grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-5">
            {MISSIONS.map((q) => {
              const open = q.id <= p.unlocked;
              return (
                <button key={q.id} type="button" className="arch" disabled={!open} aria-pressed={sel === q.id} aria-label={open ? `المهمة ${q.id}: ${q.name}` : `المهمة ${q.id} مقفلة`} onClick={() => setSel(q.id)}>
                  <Qamariya rings={p.best[String(q.id)]?.stars ?? 0} className="w-full" />
                  <span className="num mt-1 text-[22px] font-black leading-none">{open ? q.id : <Icon name="lock" size={20} />}</span>
                  <span className="mt-1 text-[12.5px] font-bold leading-tight sm:text-[13px]">{open ? q.name : "مقفلة"}</span>
                </button>
              );
            })}
          </div>
        </div>
        <aside className="tight-gap flex flex-1 flex-col gap-3">
          <div>
            <p className="text-[14px] font-bold text-amber">
              المهمة {m.id}، {m.place}
            </p>
            <h3 className="font-display text-[28px] font-extrabold leading-snug">{m.name}</h3>
          </div>
          <p className="text-[15px] leading-relaxed">{m.brief}</p>
          <p className="text-[14px] text-gyp2">
            {timeName(m.time)}، {WEATHER_AR[m.weather]}. {best ? `أفضل نتيجة ${fmt(best.score)}` : "لم تنجزها بعد"}
          </p>
          <div>
            <p className="tight-hide mb-1.5 text-[14px] font-bold">الصعوبة</p>
            <div className="seg" role="group" aria-label="الصعوبة">
              {DIFFS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={diff === d}
                  onClick={() => {
                    setDiff(d);
                    game.updateSettings({ difficulty: d });
                  }}
                >
                  {DIFF[d].name}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="btn btn-main min-h-[54px] text-[17px]" onClick={() => play(m.id, diff)}>
            <Icon name="play" size={20} fill="currentColor" />
            ابدأ المهمة
          </button>
        </aside>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- الإعدادات

function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-b border-gyp/12 py-3">
      <div className="min-w-[150px] flex-1">
        <p className="text-[15.5px] font-bold">{label}</p>
        {note && <p className="mt-0.5 max-w-[46ch] text-[13px] leading-relaxed text-gyp2">{note}</p>}
      </div>
      <div className="min-w-[210px] flex-1">{children}</div>
    </div>
  );
}

function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <div className="flex justify-end">
      <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => set(!on)} />
    </div>
  );
}

function Slide({ v, min, max, step, set, label, show }: { v: number; min: number; max: number; step: number; set: (v: number) => void; label: string; show: string }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        className="slider"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={v}
        style={{ "--p": `${((v - min) / (max - min)) * 100}%` } as CSSProperties}
        onChange={(e) => set(Number(e.target.value))}
      />
      <span className="num w-12 flex-none text-left text-[15px] font-bold">{show}</span>
    </div>
  );
}

const TIER_AR = { low: "منخفض", medium: "متوسط", high: "مرتفع" } as const;

export function SettingsPanel({ game, onBack }: { game: Game; onBack: () => void }) {
  const [tab, setTab] = useState<"gfx" | "snd" | "ctl" | "keys">("gfx");
  const [s, setS] = useState<Settings>(game.settings);
  const tier = useUi(game, (u) => u.tier);
  const scale = useUi(game, (u) => u.scale);
  const put = (p: Partial<Settings>) => {
    game.unlockAudio();
    game.updateSettings(p);
    setS(game.settings);
  };
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Sheet title="الإعدادات" onBack={onBack}>
      <div className="seg mb-2" role="tablist">
        {(
          [
            ["gfx", "الرسومات"],
            ["snd", "الصوت"],
            ["ctl", "التحكم"],
            ["keys", "المفاتيح"],
          ] as const
        ).map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "gfx" && (
        <>
          <Row label="جودة الرسومات" note={`التلقائي يقيس سرعة جهازك أثناء اللعب ويضبط الدقة والظلال. المستوى الحالي ${TIER_AR[tier]}، ودقة العرض ${pct(scale)}.`}>
            <div className="seg">
              {(["auto", "low", "medium", "high"] as const).map((q) => (
                <button key={q} type="button" aria-pressed={s.quality === q} onClick={() => put({ quality: q })}>
                  {q === "auto" ? "تلقائي" : TIER_AR[q]}
                </button>
              ))}
            </div>
          </Row>
          <Row label="مجال الرؤية">
            <Slide label="مجال الرؤية" v={s.fov} min={55} max={85} step={1} set={(fov) => put({ fov })} show={`${s.fov}°`} />
          </Row>
          <Row label="عدد الإطارات في الثانية">
            <Toggle label="عدد الإطارات في الثانية" on={s.showFps} set={(showFps) => put({ showFps })} />
          </Row>
        </>
      )}
      {tab === "snd" && (
        <>
          <Row label="الصوت العام">
            <Slide label="الصوت العام" v={s.master} min={0} max={1} step={0.05} set={(master) => put({ master })} show={pct(s.master)} />
          </Row>
          <Row label="المؤثرات" note="الطلقات والخطوات والأبواب والطقس">
            <Slide label="المؤثرات" v={s.sfx} min={0} max={1} step={0.05} set={(sfx) => put({ sfx })} show={pct(s.sfx)} />
          </Row>
          <Row label="الموسيقى" note="تقاسيم عود وطبل">
            <Slide label="الموسيقى" v={s.music} min={0} max={1} step={0.05} set={(music) => put({ music })} show={pct(s.music)} />
          </Row>
        </>
      )}
      {tab === "ctl" && (
        <>
          <Row label="الصعوبة" note="تسري على المهمة التالية">
            <div className="seg">
              {DIFFS.map((d) => (
                <button key={d} type="button" aria-pressed={s.difficulty === d} onClick={() => put({ difficulty: d })}>
                  {DIFF[d].name}
                </button>
              ))}
            </div>
          </Row>
          <Row label="حساسية النظر">
            <Slide label="حساسية النظر" v={s.sens} min={0.2} max={3} step={0.05} set={(sens) => put({ sens })} show={s.sens.toFixed(2)} />
          </Row>
          <Row label="حساسية التصويب">
            <Slide label="حساسية التصويب" v={s.aimSens} min={0.2} max={1.5} step={0.05} set={(aimSens) => put({ aimSens })} show={s.aimSens.toFixed(2)} />
          </Row>
          <Row label="مساعدة التصويب" note="تجذب المؤشر برفق نحو الخصم عند اللعب باللمس أو لوحة المفاتيح">
            <Toggle label="مساعدة التصويب" on={s.assist} set={(assist) => put({ assist })} />
          </Row>
          <Row label="إطلاق تلقائي" note="يطلق السلاح وحده عندما يستقر المؤشر على خصم">
            <Toggle label="إطلاق تلقائي" on={s.autoFire} set={(autoFire) => put({ autoFire })} />
          </Row>
          <Row label="عكس النظر العمودي">
            <Toggle label="عكس النظر العمودي" on={s.invertY} set={(invertY) => put({ invertY })} />
          </Row>
          <Row label="حجم أزرار اللمس">
            <Slide label="حجم أزرار اللمس" v={s.btnSize} min={0.8} max={1.3} step={0.05} set={(btnSize) => put({ btnSize })} show={pct(s.btnSize)} />
          </Row>
          <Row label="وضوح أزرار اللمس">
            <Slide label="وضوح أزرار اللمس" v={s.btnAlpha} min={0.3} max={1} step={0.05} set={(btnAlpha) => put({ btnAlpha })} show={pct(s.btnAlpha)} />
          </Row>
          <Row label="اهتزاز الهاتف">
            <Toggle label="اهتزاز الهاتف" on={s.vibrate} set={(vibrate) => put({ vibrate })} />
          </Row>
        </>
      )}
      {tab === "keys" && <Keys />}
    </Sheet>
  );
}

const KEYS: [string, string[]][] = [
  ["الحركة", ["W A S D"]],
  ["الأمام والخلف والدوران دون فأرة", ["← ↑ ↓ →"]],
  ["إطلاق النار", ["زر الفأرة الأيسر", "J", "Enter"]],
  ["التصويب", ["زر الفأرة الأيمن", "K"]],
  ["ركض سريع", ["Shift"]],
  ["مشي هادئ", ["Z"]],
  ["قفز", ["Space"]],
  ["انحناء", ["C", "Ctrl"]],
  ["تلقيم", ["R"]],
  ["تفاعل: أبواب وأسلحة وأهداف", ["E", "F"]],
  ["تبديل السلاح", ["1 2 3", "Q", "عجلة الفأرة"]],
  ["إسقاط السلاح", ["G"]],
  ["استخدام ضمادة", ["H"]],
  ["إيقاف وخريطة", ["P", "Esc"]],
];

function Keys() {
  return (
    <dl>
      {KEYS.map(([t, k]) => (
        <div key={t} className="flex flex-wrap items-center justify-between gap-2 border-b border-gyp/12 py-2.5">
          <dt className="text-[15px]">{t}</dt>
          <dd>
            {k.map((q) => (
              <Key key={q}>{q}</Key>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------------- الحفظ

const slotName = (s: SlotId) => (s === "auto" ? "حفظ تلقائي" : `الخانة ${s}`);

export function Saves({ game, onBack, inGame, onLoad }: { game: Game; onBack: () => void; inGame: boolean; onLoad: () => void }) {
  const [tick, setTick] = useState(0);
  const [ask, setAsk] = useState<SlotId | null>(null);
  const [done, setDone] = useState<SlotId | null>(null);
  const can = inGame && game.canSave();
  const rows = useMemo(() => {
    void tick;
    return SLOTS.map((id) => ({ id, s: game.slot(id) }));
  }, [game, tick]);
  const when = (d: SaveGame) => new Date(d.at).toLocaleString("ar-YE-u-nu-latn", { dateStyle: "medium", timeStyle: "short" });
  return (
    <Sheet title="الحفظ" onBack={onBack}>
      <p className="mb-2 text-[14px] leading-relaxed text-gyp2">
        يُحفظ التقدم على هذا الجهاز وحده ويعمل دون إنترنت. لكل خانة نسخة احتياطية تُستعاد إذا تلف الملف.
        {inGame && !can && " الصمود والتجوّل جلسات حرة لا تُحفظ في خانة."}
      </p>
      {rows.map(({ id, s }) => (
        <div key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gyp/12 py-3.5">
          <div className="min-w-[180px] flex-1">
            <p className="text-[16px] font-bold">{slotName(id)}</p>
            {s ? (
              <p className="mt-0.5 text-[13.5px] leading-relaxed text-gyp2">
                المهمة {s.data.mission}: {s.data.name}، {fmt(s.data.score)} نقطة، {DIFF[s.data.difficulty].name}
                <br />
                {when(s.data)}
                {s.restored && "، نسخة احتياطية"}
              </p>
            ) : (
              <p className="mt-0.5 text-[13.5px] text-gyp2">فارغة</p>
            )}
          </div>
          <div className="flex gap-2">
            {can && id !== "auto" && (
              <button
                type="button"
                className="btn btn-line"
                onClick={() => {
                  setDone(game.save(id) ? id : null);
                  setTick((t) => t + 1);
                }}
              >
                <Icon name="save" size={18} />
                {done === id ? "حُفظت" : "احفظ هنا"}
              </button>
            )}
            {s && (
              <button
                type="button"
                className="btn btn-main"
                onClick={() => {
                  if (game.load(id)) onLoad();
                }}
              >
                تحميل
              </button>
            )}
            {s &&
              (ask === id ? (
                <button
                  type="button"
                  className="btn bg-pom text-white"
                  onClick={() => {
                    game.eraseSlot(id);
                    setAsk(null);
                    setTick((t) => t + 1);
                  }}
                >
                  تأكيد الحذف
                </button>
              ) : (
                <button type="button" aria-label={`حذف ${slotName(id)}`} className="btn btn-line px-3" onClick={() => setAsk(id)}>
                  <Icon name="trash" size={19} />
                </button>
              ))}
          </div>
        </div>
      ))}
    </Sheet>
  );
}

// ---------------------------------------------------------------- لوحة الأبطال

export function Scores({ game, onBack }: { game: Game; onBack: () => void }) {
  const [mode, setMode] = useState<BoardMode>("campaign");
  const [rows, setRows] = useState<BoardRow[] | "load" | "off">("load");
  useEffect(() => {
    let on = true;
    fetchBoard(mode)
      .then((r) => on && setRows(r))
      .catch(() => on && setRows("off"));
    return () => {
      on = false;
    };
  }, [mode]);
  const p = game.profile;
  const mine = p.best[String(ENDLESS)]?.score ?? 0;
  return (
    <Sheet title="الأبطال" onBack={onBack}>
      <div className="mb-4 grid grid-cols-3 gap-4">
        {(
          [
            ["مجموع المهمات", fmt(p.scoreTotal)],
            ["أبعد موجة", fmt(p.bestWave)],
            ["أفضل صمود", fmt(mine)],
          ] as const
        ).map(([t, v]) => (
          <div key={t}>
            <p className="num text-right text-[25px] font-extrabold leading-tight">{v}</p>
            <p className="text-[13px] text-gyp2">{t}</p>
          </div>
        ))}
      </div>
      <div className="seg mb-3">
        {(
          [
            ["campaign", "المهمات"],
            ["endless", "الصمود"],
          ] as const
        ).map(([k, t]) => (
          <button
            key={k}
            type="button"
            aria-pressed={mode === k}
            onClick={() => {
              if (k === mode) return;
              setRows("load");
              setMode(k);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {rows === "load" && <p className="py-6 text-center text-gyp2">نجلب الترتيب…</p>}
      {rows === "off" && <p className="py-6 text-center leading-relaxed text-gyp2">تعذر الوصول إلى اللوحة العامة. نتائجك محفوظة على الجهاز، وتُرسل ما طلبت نشره عند عودة الاتصال.</p>}
      {Array.isArray(rows) && rows.length === 0 && <p className="py-6 text-center text-gyp2">لا نتائج منشورة بعد. أكمل {mode === "campaign" ? "مهمة" : "جولة صمود"} وانشر نتيجتك لتكون الأول.</p>}
      {Array.isArray(rows) && rows.length > 0 && (
        <table className="w-full text-right">
          <thead className="text-[13px] text-gyp2">
            <tr>
              <th className="w-10 py-1.5 font-bold">#</th>
              <th className="font-bold">الاسم</th>
              <th className="font-bold">{mode === "campaign" ? "المهمة" : "الموجة"}</th>
              <th className="font-bold">الإسقاطات</th>
              <th className="text-left font-bold">النقاط</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-t border-gyp/12 text-[15px]">
                <td className={`num py-2.5 font-extrabold ${i < 3 ? "text-amber" : "text-gyp2"}`}>{i + 1}</td>
                <td className="max-w-[140px] truncate font-bold">{r.name}</td>
                <td className="num">{r.level}</td>
                <td className="num">{r.kills}</td>
                <td className="num text-left text-[17px] font-extrabold">{fmt(r.score)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- عن اللعبة

export function About({ game, onBack }: { game: Game; onBack: () => void }) {
  const n = useUi(game, (u) => u.agates);
  return (
    <Sheet title="عن اللعبة" onBack={onBack}>
      <div className="max-w-[60ch] space-y-4 text-[15.5px] leading-[1.9]">
        <p>أنت حارس وادي السدر، وادٍ خيالي في مرتفعات اليمن. نزلت عصابة الرماد على مزارعه ومدينته القديمة وأبراج الطين وقرية الجبل، ومهمتك أن تستعيدها موضعاً بعد موضع حتى حصن الزعيم.</p>
        <p>البيوت مفتوحة كلها: ادخلها، واصعد درجها، وقاتل من نوافذها وأسطحها. الخصوم يرون ويسمعون، فالانحناء والليل والضباب في صالحك.</p>
        <p>
          خُبئ في الوادي {AGATES.length} حجر عقيق، وجدت منها <span className="num font-bold text-amber">{n}</span>.
        </p>
        <p>تعمل اللعبة دون إنترنت بعد أول تحميل، ويمكن تثبيتها على الشاشة الرئيسية من قائمة المتصفح. لوحة الأبطال وحدها تحتاج إلى اتصال.</p>
        <h3 className="font-display pt-2 text-[21px] font-extrabold">الحقوق</h3>
        <p>
          تطوير وحقوق الملكية © عصام ماجد رشاد. المجسمات والخامات والأصوات والموسيقى مولّدة برمجياً داخل اللعبة. الخطان كوفام وIBM Plex Sans Arabic برخصة SIL Open Font، ومكتبة الرسوم Three.js برخصة MIT.
        </p>
        <p className="text-[13.5px] text-gyp2">المرحلة الأولى: اللعب الفردي. معالج الرسومات: {game.gpu || "غير معروف"}</p>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- الإيقاف المؤقت

export function Pause({ game, open }: { game: Game; open: (p: Panel) => void }) {
  const map = useRef<HTMLCanvasElement>(null);
  const objective = useUi(game, (u) => u.objective);
  const mission = useUi(game, (u) => u.mission);
  const level = useUi(game, (u) => u.level);
  const [ask, setAsk] = useState<"restart" | "menu" | null>(null);
  useEffect(() => {
    if (map.current) game.drawBig(map.current);
  }, [game]);
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-[clamp(20px,5vw,72px)] bg-ink/88 px-6 portrait:flex-col-reverse" style={{ paddingTop: "var(--st)", paddingBottom: "var(--sb)" }} role="dialog" aria-label="إيقاف مؤقت">
      <canvas ref={map} width={900} height={900} className="aspect-square w-[min(74vh,44vw)] rounded-[4px] portrait:w-[min(80vw,40vh)]" style={{ boxShadow: "0 0 0 4px #f6efe1", fontFamily: "var(--font-body)" }} aria-label="خريطة الوادي" />
      <div className="flex w-[min(320px,86vw)] flex-col gap-2.5">
        <div>
          <h2 className="font-display text-[34px] font-black leading-tight">إيقاف مؤقت</h2>
          <p className="mt-1 text-[14.5px] leading-relaxed text-gyp2">
            {level > 0 && `المستوى ${level}، `}
            {mission}
            <br />
            {objective}
          </p>
        </div>
        <button type="button" autoFocus className="btn btn-main min-h-[52px] text-[17px]" onClick={() => game.resume()}>
          <Icon name="play" size={20} fill="currentColor" />
          تابع اللعب
        </button>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" className="btn btn-line" onClick={() => open("saves")}>
            <Icon name="save" size={18} />
            الحفظ
          </button>
          <button type="button" className="btn btn-line" onClick={() => open("settings")}>
            <Icon name="gear" size={18} />
            الإعدادات
          </button>
          <button type="button" className={`btn ${ask === "restart" ? "bg-pom text-white" : "btn-line"}`} onClick={() => (ask === "restart" ? game.restart() : setAsk("restart"))}>
            <Icon name="redo" size={18} />
            {ask === "restart" ? "تأكيد" : "أعدها"}
          </button>
          <button type="button" className={`btn ${ask === "menu" ? "bg-pom text-white" : "btn-line"}`} onClick={() => (ask === "menu" ? game.toMenu() : setAsk("menu"))}>
            <Icon name="home" size={18} />
            {ask === "menu" ? "تأكيد" : "القائمة"}
          </button>
        </div>
        {ask && <p className="text-[13.5px] text-gyp2">{ask === "restart" ? "ستبدأ المهمة من أولها. اضغط مرة أخرى للتأكيد." : "ستعود إلى آخر حفظ تلقائي عند المتابعة. اضغط مرة أخرى للتأكيد."}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- النتيجة

function Count({ to }: { to: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const t0 = performance.now();
    const f = (t: number) => {
      const k = still ? 1 : Math.min(1, (t - t0) / 1100);
      setV(to * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <span className="num">{fmt(v)}</span>;
}

function Publish({ game }: { game: Game }) {
  const r = useUi(game, (u) => u.result);
  const [name, setName] = useState(game.profile.name);
  const [st, setSt] = useState<"idle" | "busy" | "later" | "bad" | number>("idle");
  if (!r || !r.runId || r.total <= 0 || r.missionId === ROAM) return null;
  const send = async () => {
    const n = name.trim().slice(0, 16);
    if (!n) return;
    setSt("busy");
    const post = {
      runId: r.runId,
      name: n,
      mode: r.endless ? ("endless" as const) : ("campaign" as const),
      level: r.endless ? r.wave : r.missionId,
      score: r.total,
      kills: r.kills,
      heads: r.heads,
      accuracy: Math.round(r.accuracy * 1000) / 1000,
      seconds: r.seconds,
      difficulty: r.difficulty,
    };
    const res = await postScore(post);
    game.saveProfile(res === "later" ? { name: n, outbox: [...game.profile.outbox.filter((o) => o.runId !== post.runId), post].slice(-12) } : { name: n });
    setSt(res);
  };
  if (typeof st === "number") return <p className="text-[15px] font-bold text-amber">نُشرت نتيجتك، وترتيبك {st}.</p>;
  if (st === "later") return <p className="text-[14.5px] leading-relaxed text-gyp">لا يوجد اتصال الآن. ستُنشر نتيجتك تلقائياً عند عودته.</p>;
  if (st === "bad") return <p className="text-[14.5px] text-gyp">لم تُقبل النتيجة في اللوحة العامة.</p>;
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label className="flex-1">
        <span className="sr-only">اسمك في لوحة الأبطال</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={16}
          placeholder="اسمك في لوحة الأبطال"
          className="h-[46px] w-full rounded-[5px] bg-gyp/12 px-3 text-[16px] text-gyp placeholder:text-gyp2"
          style={{ boxShadow: "inset 0 0 0 1.5px rgb(246 239 225 / .35)", userSelect: "text" }}
        />
      </label>
      <button type="submit" className="btn btn-line" disabled={st === "busy" || !name.trim()}>
        {st === "busy" ? "ننشر…" : "انشر"}
      </button>
    </form>
  );
}

export function ResultScreen({ game, play }: { game: Game; play: (id: number) => void }) {
  const phase = useUi(game, (u) => u.phase);
  const r = useUi(game, (u) => u.result);
  const [auto] = useState(() => (phase === "dead" ? game.slot("auto") : null));
  if (!r) return null;
  const won = phase === "won";
  const title = won ? (r.missionId === MISSIONS.length ? "عاد الوادي لأهله" : "اكتملت المهمة") : r.endless ? `صمدت حتى الموجة ${r.wave}` : "سقط الحارس";
  return (
    <div className="absolute inset-0" role="dialog" aria-label={title}>
      <div className="absolute inset-0 bg-[linear-gradient(to_left,rgb(12_20_36/.95)_0%,rgb(12_20_36/.86)_42%,rgb(12_20_36/.25)_78%)] portrait:bg-ink/88" />
      <div className="scroll absolute inset-y-0 right-0 flex w-[min(100%,560px)] flex-col px-6 py-5 sm:px-9" style={{ paddingRight: "calc(26px + var(--sr))", paddingTop: "calc(18px + var(--st))", paddingBottom: "calc(18px + var(--sb))" }}>
        <div className="res my-auto flex flex-col gap-3">
          <div className="res-head">
            {won && <Qamariya rings={r.stars} className="w-[116px] flex-none sm:w-[150px]" />}
            <div>
              <p className="text-[14.5px] font-bold text-amber">{r.name}</p>
              <h2 className="font-display text-[clamp(30px,6vw,46px)] font-black leading-[1.2]">{title}</h2>
            </div>
          </div>
          <p className="res-score font-display font-black leading-none" aria-label={`المجموع ${r.total}`}>
            <Count to={r.total} />
            {r.best && <span className="mr-3 align-middle font-body text-[15px] font-bold text-amber">رقم قياسي جديد</span>}
          </p>
          {won && (
            <dl className="grid grid-cols-2 gap-x-6 text-[14.5px]">
              {r.lines.map((l) => (
                <div key={l.label} className="flex justify-between border-t border-gyp/14 py-1.5">
                  <dt>{l.label}</dt>
                  <dd className="num font-bold">{fmt(l.pts)}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="text-[14px] leading-relaxed text-gyp2">
            {r.kills} إسقاطاً، منها {r.heads} في الرأس. الدقة {Math.round(r.accuracy * 100)}%، والزمن <span className="num">{clockOf(r.seconds)}</span>.
            {won && r.stars < 3 && " تضيء الحلقات بإنهاء المهمة، وضمن الوقت، وبضرر أقل من 90."}
          </p>
          <Publish key={r.runId} game={game} />
          <div className="flex flex-wrap gap-2.5">
            {won && r.next && (
              <button type="button" autoFocus className="btn btn-main min-h-[52px] flex-1 text-[17px]" onClick={() => play(r.next!)}>
                المهمة التالية
              </button>
            )}
            {!won && auto && !r.endless && (
              <button type="button" autoFocus className="btn btn-main min-h-[52px] flex-1 text-[17px]" onClick={() => game.load("auto")}>
                من آخر حفظ
              </button>
            )}
            <button type="button" className={`btn min-h-[52px] flex-1 ${(won && !r.next) || r.endless ? "btn-main" : "btn-line"}`} onClick={() => play(r.missionId)}>
              <Icon name="redo" size={18} />
              أعد المحاولة
            </button>
            <button type="button" className="btn btn-line min-h-[52px]" onClick={() => game.toMenu()}>
              <Icon name="home" size={18} />
              القائمة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
