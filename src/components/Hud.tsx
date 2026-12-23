"use client";

import { WEAPONS } from "@/game/data/weapons";
import type { Game } from "@/game/game";
import { GunIcon, Icon } from "./icons";
import TouchPad from "./TouchPad";
import { fmt, useUi } from "./useUi";

function Vitals({ game }: { game: Game }) {
  const hp = useUi(game, (u) => u.hp);
  const st = useUi(game, (u) => u.stamina);
  const heal = useUi(game, (u) => u.healing);
  const band = useUi(game, (u) => u.bandages);
  const det = useUi(game, (u) => u.detect);
  const crouch = useUi(game, (u) => u.crouch);
  const touch = useUi(game, (u) => u.touch);
  const N = 10;
  const full = (hp / 100) * N;
  return (
    <div className="absolute w-[176px] sm:w-[218px]" style={{ right: "calc(14px + var(--sr))", top: "calc(11px + var(--st))" }}>
      <div className="flex items-center gap-2">
        <span className="num hud-shadow w-9 text-left text-xl font-extrabold leading-none" aria-label={`الصحة ${hp}`}>
          {hp}
        </span>
        <div className="flex h-[15px] flex-1 gap-[2px] rounded-[3px] bg-ink/65 p-[2px]">
          {Array.from({ length: N }, (_, i) => (
            <span key={i} className="relative flex-1 overflow-hidden rounded-[1px] bg-gyp/15">
              <span className={`absolute inset-y-0 right-0 ${hp <= 30 ? "bg-pom" : "bg-emer"}`} style={{ width: `${Math.max(0, Math.min(1, full - i)) * 100}%` }} />
            </span>
          ))}
        </div>
      </div>
      <div className="mr-[44px] mt-[4px] h-[4px] rounded-full bg-ink/55">
        <div className="h-full rounded-full bg-gyp/90" style={{ width: `${st}%` }} />
      </div>
      <div className="mr-[44px] mt-1.5 flex items-center gap-3 text-[13px]">
        {!touch && (
          <span className="hud-shadow flex items-center gap-1 font-bold">
            <Icon name="heal" size={15} strokeWidth={2.6} />
            <span className="num">{band}</span>
          </span>
        )}
        {heal > 0 && <span className="hud-shadow font-bold text-emer">تضميد {Math.round(heal * 100)}%</span>}
        {det > 0 && (
          <span className={`hud-shadow flex items-center gap-1 font-bold ${det === 2 ? "text-[#ff7a62]" : "text-amber"}`}>
            <Icon name="eye" size={16} strokeWidth={2.4} />
            {det === 2 ? "مكشوف" : "يشتبهون"}
          </span>
        )}
        {det === 0 && crouch && <span className="hud-shadow text-gyp/90">متخفٍ</span>}
      </div>
    </div>
  );
}

function Goal({ game }: { game: Game }) {
  const level = useUi(game, (u) => u.level);
  const text = useUi(game, (u) => u.objective);
  const now = useUi(game, (u) => u.now);
  const max = useUi(game, (u) => u.max);
  const timer = useUi(game, (u) => u.timer);
  const foes = useUi(game, (u) => u.foes);
  const score = useUi(game, (u) => u.score);
  const combo = useUi(game, (u) => u.combo);
  const boss = useUi(game, (u) => u.boss);
  return (
    <div className="goal hud-shadow flex flex-col items-center text-center">
      <div className="flex items-baseline gap-3">
        {level > 0 && <span className="text-[13px] font-bold text-gyp/90">المستوى {level}</span>}
        <span className="num text-2xl font-extrabold leading-none" aria-label={`النقاط ${score}`}>
          {fmt(score)}
        </span>
        {combo > 1 && <span className="num text-lg font-extrabold leading-none text-amber">×{combo}</span>}
      </div>
      <p className="mt-1 text-[14px] font-bold leading-snug sm:text-[15px]">
        {text}
        {max > 0 && <span className="num mr-2 text-amber">{now}/{max}</span>}
        {timer !== null && <span className="num mr-2 text-amber">{timer}</span>}
      </p>
      {foes > 0 && <p className="text-[12.5px] leading-tight text-gyp/90">الخصوم المتبقون {foes}</p>}
      {boss !== null && (
        <div className="mt-1.5 w-full max-w-[300px]">
          <div className="h-[9px] rounded-[2px] bg-ink/70 p-[2px]">
            <div className="h-full rounded-[1px] bg-pom" style={{ width: `${boss * 100}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}

function Corner({ game }: { game: Game }) {
  const clock = useUi(game, (u) => u.clock);
  const weather = useUi(game, (u) => u.weather);
  const fps = useUi(game, (u) => u.fps);
  return (
    <div className="absolute flex items-start gap-2" dir="ltr" style={{ left: "calc(12px + var(--sl))", top: "calc(10px + var(--st))" }}>
      <canvas
        ref={(el) => game.mount("map", el)}
        width={240}
        height={240}
        className="h-[92px] w-[92px] rounded-full sm:h-[124px] sm:w-[124px]"
        style={{ boxShadow: "0 0 0 3px rgb(246 239 225 / .82)" }}
        aria-label="الخريطة المصغرة"
      />
      <div className="flex flex-col items-start gap-1.5">
        <button type="button" aria-label="إيقاف مؤقت" className="grid h-11 w-11 place-items-center rounded-[5px] bg-ink/60 text-gyp hover:bg-ink2" onClick={() => game.pause()}>
          <Icon name="pause" size={22} strokeWidth={3} />
        </button>
        <div className="hud-shadow hidden text-[12.5px] leading-tight sm:block" dir="rtl">
          <span dir="ltr">{clock}</span>
          <br />
          {weather}
        </div>
        {game.settings.showFps && <span className="num hud-shadow text-[12px] font-bold">{fps} FPS</span>}
      </div>
    </div>
  );
}

function Arms({ game }: { game: Game }) {
  const slots = useUi(game, (u) => u.slots);
  const cur = useUi(game, (u) => u.cur);
  const reload = useUi(game, (u) => u.reload);
  const touch = useUi(game, (u) => u.touch);
  const s = slots[cur];
  if (!s) return null;
  const d = WEAPONS[s.id];
  const low = s.mag <= Math.ceil(d.mag * 0.25);
  return (
    <div
      className={touch ? "arms-touch" : "absolute"}
      style={touch ? undefined : { right: "calc(18px + var(--sr))", bottom: "calc(16px + var(--sb))" }}
    >
      <div className="flex items-end justify-center gap-3" dir="ltr">
        <div className="hud-shadow text-right" aria-label={`الذخيرة ${s.mag} من ${s.reserve}`}>
          <span className={`num text-[34px] font-extrabold leading-[0.95] ${low ? "text-[#ff7a62]" : ""}`}>{s.mag}</span>
          <span className="num ml-1.5 text-base font-bold text-gyp/85">{s.reserve}</span>
        </div>
        <div className="relative">
          <GunIcon id={s.id} className="h-[30px] w-[84px] drop-shadow-[0_1px_2px_rgb(0_0_0/.8)]" />
          {reload >= 0 && (
            <div className="absolute -bottom-[7px] left-0 h-[4px] w-full rounded-full bg-ink/60">
              <div className="h-full rounded-full bg-amber" style={{ width: `${reload * 100}%` }} />
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-center gap-1.5" dir="rtl">
        {slots.map((q, i) => (
          <button
            key={q.id}
            type="button"
            className={`min-h-[26px] rounded-[4px] px-2 text-[12.5px] font-bold ${i === cur ? "bg-gyp text-ink" : "bg-ink/60 text-gyp hover:bg-ink2"} ${touch ? "min-h-[32px]" : ""}`}
            onPointerDown={(e) => {
              e.preventDefault();
              game.input.tap(`slot${i + 1}` as "slot1");
            }}
          >
            {!touch && <span className="num ml-1 opacity-70">{i + 1}</span>}
            {WEAPONS[q.id].name}
          </button>
        ))}
        {touch && slots.length > 1 && (
          <button
            type="button"
            aria-label="أسقط السلاح"
            className="grid h-8 w-9 place-items-center rounded-[4px] bg-ink/60"
            onPointerDown={(e) => {
              e.preventDefault();
              game.input.tap("drop");
            }}
          >
            <Icon name="drop" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

function Feed({ game }: { game: Game }) {
  const toasts = useUi(game, (u) => u.toasts);
  const pops = useUi(game, (u) => u.pops);
  return (
    <>
      <div className="absolute left-1/2 top-[23%] flex -translate-x-1/2 flex-col items-center gap-1.5" role="status">
        {toasts.map((t) => (
          <p key={t.id} className={`pop plate px-3.5 py-1.5 text-center text-[14px] font-bold ${t.tone === "warn" ? "text-amber" : t.tone === "good" ? "text-[#7fe0b4]" : ""}`}>
            {t.text}
          </p>
        ))}
      </div>
      <div className="hud-shadow absolute left-1/2 top-[56%] flex translate-x-[36px] flex-col items-start gap-0.5">
        {pops.map((p) => (
          <p key={p.id} className="pop flex items-baseline gap-2 text-[13.5px] font-bold">
            <span className="num text-[17px] font-extrabold text-amber">+{p.pts}</span>
            {p.text}
          </p>
        ))}
      </div>
    </>
  );
}

function Card({ game }: { game: Game }) {
  const card = useUi(game, (u) => u.card);
  const touch = useUi(game, (u) => u.touch);
  if (!card) return null;
  return (
    <div className={`card-in mcard hud-shadow pointer-events-none ${touch ? "mcard-touch" : ""}`}>
      <p className="text-[14px] font-bold text-amber">
        {card.n <= 10 ? `المهمة ${card.n}، ${card.place}` : card.place}
      </p>
      <h2 className="font-display font-black leading-[1.25]">{card.name}</h2>
      <div className="frieze my-1.5 w-40 opacity-80" />
      <p className="text-[15px] leading-relaxed">{card.brief}</p>
      {!touch && card.n <= 2 && (
        <p className="mt-3 text-[13.5px] leading-loose text-gyp/95">
          <Key>W A S D</Key> حركة <Key>الفأرة</Key> نظر وإطلاق <Key>Shift</Key> ركض <Key>E</Key> تفاعل <Key>R</Key> تلقيم
        </p>
      )}
    </div>
  );
}

export function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd dir="ltr" className="mx-1 inline-block rounded-[4px] bg-gyp px-1.5 py-0.5 font-body text-[12px] font-bold leading-tight text-ink [text-shadow:none]">
      {children}
    </kbd>
  );
}

function Prompt({ game }: { game: Game }) {
  const prompt = useUi(game, (u) => u.prompt);
  const hold = useUi(game, (u) => u.promptHold);
  if (!prompt) return null;
  return (
    <div className="plate absolute left-1/2 top-[64%] flex -translate-x-1/2 items-center gap-1 overflow-hidden px-3 py-2 text-[15px] font-bold">
      <span className="absolute inset-y-0 right-0 bg-amber/45" style={{ width: `${hold * 100}%` }} />
      <span className="relative">
        <Key>E</Key> {prompt}
      </span>
    </div>
  );
}

export default function Hud({ game }: { game: Game }) {
  const touch = useUi(game, (u) => u.touch);
  const aim = useUi(game, (u) => u.aim);
  const locked = useUi(game, (u) => u.locked);
  return (
    <div className="absolute inset-0">
      <div className="pointer-events-none absolute inset-0">
        <div ref={(el) => game.mount("hurt", el)} className="hurt" />
        <div ref={(el) => game.mount("dir", el)} className="absolute left-1/2 top-1/2 h-[230px] w-[230px] opacity-0">
          <svg viewBox="0 0 230 230" className="h-full w-full">
            <path d="M80 24 A98 98 0 0 1 150 24 L140 40 A82 82 0 0 0 90 40 Z" fill="#ff5a43" opacity=".9" />
          </svg>
        </div>
        <div ref={(el) => game.mount("cross", el)} className="cross">
          <i style={{ opacity: aim ? 0.55 : 1 }} />
          <i style={{ opacity: aim ? 0.55 : 1 }} />
          <i style={{ opacity: aim ? 0.55 : 1 }} />
          <i style={{ opacity: aim ? 0.55 : 1 }} />
          <i />
        </div>
        <svg ref={(el) => game.mount("hit", el)} className="hitmark" viewBox="0 0 26 26" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
          <path d="M3 3l6 6M23 3l-6 6M3 23l6-6M23 23l-6-6" />
        </svg>
        <div ref={(el) => game.mount("marks", el)} dir="ltr">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="group absolute left-0 top-0 hidden flex-col items-center gap-0.5">
              <svg width="20" height="24" viewBox="0 0 20 24">
                <path d="M10 1.5 18.5 11 10 22.5 1.5 11z" fill="#f4a92f" stroke="#0c1424" strokeWidth="1.8" />
              </svg>
              <span className="num hud-shadow text-[12px] font-bold" />
            </div>
          ))}
        </div>
        <Goal game={game} />
        <Feed game={game} />
        <Card game={game} />
        {!touch && <Prompt game={game} />}
        {!touch && !locked && !game.input.noLock && (
          <p className="plate absolute bottom-[30%] left-1/2 -translate-x-1/2 px-4 py-2 text-[14px] font-bold">انقر على المشهد لتوجيه النظر بالفأرة</p>
        )}
      </div>
      {touch && <TouchPad game={game} />}
      <Vitals game={game} />
      <Corner game={game} />
      <Arms game={game} />
    </div>
  );
}
