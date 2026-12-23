"use client";

import { type CSSProperties, type PointerEvent, useRef, useState } from "react";
import type { Action } from "@/game/core/input";
import type { Game } from "@/game/game";
import { Icon } from "./icons";
import { useUi } from "./useUi";

const R = 54;

interface BtnProps {
  game: Game;
  a: Action;
  icon: string;
  label: string;
  x: number;
  y: number;
  w: number;
  /** tap: ضغطة مفردة، hold: طوال اللمس، toggle: تبديل */
  mode: "tap" | "hold" | "toggle";
  on?: boolean;
  fire?: boolean;
  badge?: string;
  dim?: boolean;
}

function Btn({ game, a, icon, label, x, y, w, mode, on, fire, badge, dim }: BtnProps) {
  const last = useRef<{ x: number; y: number } | null>(null);
  const [down, setDown] = useState(false);
  const start = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = { x: e.clientX, y: e.clientY };
    setDown(true);
    if (mode === "toggle") {
      if (game.input.is(a)) game.input.release(a);
      else game.input.press(a);
    } else if (mode === "hold") game.input.press(a);
    else game.input.tap(a);
    game.buzz(8);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    // السحب من فوق زر الإطلاق أو التصويب يحرّك النظر أيضاً
    if (!last.current || (a !== "fire" && a !== "aim")) return;
    game.input.look(e.clientX - last.current.x, e.clientY - last.current.y);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const end = () => {
    last.current = null;
    setDown(false);
    if (mode === "hold") game.input.release(a);
  };
  return (
    <button
      type="button"
      aria-label={label}
      className={`tbtn ${fire ? "tbtn-fire" : ""}`}
      data-on={(on ?? down) ? "1" : "0"}
      style={{ "--x": x, "--y": y, "--w": w, opacity: dim ? 0.4 : undefined } as CSSProperties}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Icon name={icon} size="54%" />
      {badge !== undefined && <span className="num absolute -bottom-0.5 -left-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-gyp px-1 text-xs font-bold text-ink">{badge}</span>}
    </button>
  );
}

/** تحكم اللمس: عصا عائمة يساراً، وسحب للنظر، وأزرار فعلية حول الإبهام الأيمن. */
export default function TouchPad({ game }: { game: Game }) {
  const crouch = useUi(game, (u) => u.crouch);
  const aim = useUi(game, (u) => u.aim);
  const bandages = useUi(game, (u) => u.bandages);
  const prompt = useUi(game, (u) => u.prompt);
  const hold = useUi(game, (u) => u.promptHold);
  const guns = useUi(game, (u) => u.slots.length);
  const { btnSize, btnAlpha } = game.settings;

  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const looks = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);

  const paint = (dx: number, dy: number, cx?: number, cy?: number) => {
    if (cx !== undefined && cy !== undefined && base.current) {
      base.current.style.left = `${cx - 62}px`;
      base.current.style.top = `${cy - 62}px`;
      base.current.style.bottom = "auto";
      base.current.style.opacity = "1";
    }
    if (knob.current) knob.current.style.transform = `translate(${dx}px,${dy}px)`;
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const w = e.currentTarget.clientWidth;
    const h = e.currentTarget.clientHeight;
    if (!stick.current && e.clientX < w * 0.42 && e.clientY > h * 0.3) {
      stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      paint(0, 0, e.clientX, e.clientY);
    } else {
      looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch.current = 0;
    }
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = stick.current;
    if (s && s.id === e.pointerId) {
      let dx = e.clientX - s.x;
      let dy = e.clientY - s.y;
      const l = Math.hypot(dx, dy);
      if (l > R) {
        dx *= R / l;
        dy *= R / l;
      }
      paint(dx, dy);
      const dead = l < 7 ? 0 : 1;
      game.input.stick((dx / R) * dead, (-dy / R) * dead);
      return;
    }
    const p = looks.current.get(e.pointerId);
    if (!p) return;
    if (looks.current.size >= 2) {
      // قرص بإصبعين: تقريب الكاميرا وإبعادها
      looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...looks.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) game.input.addZoom((pinch.current - d) * 0.014);
      pinch.current = d;
      return;
    }
    game.input.look(e.clientX - p.x, e.clientY - p.y);
    looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (stick.current?.id === e.pointerId) {
      stick.current = null;
      game.input.stick(0, 0);
      paint(0, 0);
      if (base.current) {
        base.current.style.left = "";
        base.current.style.top = "";
        base.current.style.bottom = "";
        base.current.style.opacity = "";
      }
    }
    looks.current.delete(e.pointerId);
    pinch.current = 0;
  };

  return (
    <div className="absolute inset-0" style={{ "--k": btnSize } as CSSProperties}>
      <div className="absolute inset-0" style={{ touchAction: "none" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div style={{ opacity: btnAlpha }}>
        <div
          ref={base}
          className="stick pointer-events-none absolute grid h-[124px] w-[124px] place-items-center rounded-full opacity-70"
          style={{ background: "rgb(12 20 36 / .42)", boxShadow: "inset 0 0 0 2px rgb(246 239 225 / .45)" }}
        >
          <div ref={knob} className="h-[54px] w-[54px] rounded-full bg-gyp/85" />
        </div>
        <Btn game={game} a="fire" icon="fire" label="إطلاق النار" x={24} y={36} w={80} mode="hold" fire />
        <Btn game={game} a="aim" icon="aim" label="تصويب" x={116} y={22} w={58} mode="toggle" on={aim} />
        <Btn game={game} a="jump" icon="jump" label="قفز" x={104} y={92} w={54} mode="tap" />
        <Btn game={game} a="crouch" icon="crouch" label="انحناء" x={32} y={128} w={54} mode="tap" on={crouch} />
        <Btn game={game} a="reload" icon="reload" label="تلقيم" x={184} y={22} w={50} mode="tap" />
        <Btn game={game} a="next" icon="swap" label="تبديل السلاح" x={168} y={82} w={48} mode="tap" dim={guns < 2} />
        <Btn game={game} a="heal" icon="heal" label="استخدم ضمادة" x={96} y={156} w={46} mode="tap" badge={String(bandages)} dim={bandages === 0} />
        <SprintBtn game={game} />
      </div>
      {prompt && (
        <button
          type="button"
          className="use-btn flex min-h-[50px] items-center gap-2 overflow-hidden rounded-[6px] bg-gyp px-4 text-[15px] font-bold text-ink"
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            game.input.press("use");
          }}
          onPointerUp={() => game.input.release("use")}
          onPointerCancel={() => game.input.release("use")}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className="absolute inset-y-0 right-0 bg-amber" style={{ width: `${hold * 100}%` }} />
          <Icon name="use" size={22} className="relative flex-none" />
          <span className="relative">{prompt}</span>
        </button>
      )}
    </div>
  );
}

function SprintBtn({ game }: { game: Game }) {
  const [on, setOn] = useState(false);
  return (
    <button
      type="button"
      aria-label="ركض"
      className="sprint grid h-[50px] w-[50px] place-items-center rounded-full text-gyp"
      style={{
        background: on ? "rgb(246 239 225 / .85)" : "rgb(12 20 36 / .5)",
        color: on ? "var(--color-ink)" : undefined,
        boxShadow: "inset 0 0 0 2px rgb(246 239 225 / .5)",
        touchAction: "none",
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        const next = !game.input.is("sprint");
        if (next) game.input.press("sprint");
        else game.input.release("sprint");
        setOn(next);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Icon name="run" size={27} />
    </button>
  );
}
