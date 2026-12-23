"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Game } from "@/game/game";
import { flushOutbox } from "@/game/systems/board";
import type { Difficulty } from "@/game/systems/save";
import Hud from "./Hud";
import { PANE_COUNT, Qamariya } from "./icons";
import { About, MainMenu, Missions, type Panel, Pause, ResultScreen, Saves, Scores, SettingsPanel } from "./Menus";
import { useUi } from "./useUi";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

function Loading({ t, label }: { t: number; label: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink px-8" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(t * 100)} aria-label="تحميل اللعبة">
      <div className="flex w-[min(330px,70vw)] flex-col items-center gap-4 text-center">
        <Qamariya lit={Math.floor(t * PANE_COUNT + 0.001)} className="w-full" />
        <h1 className="font-display text-[clamp(34px,8vw,52px)] font-black leading-tight">معركة اليمن</h1>
        <p className="min-h-6 text-[15px] text-gyp2">{label}</p>
      </div>
    </div>
  );
}

function Failed({ kind }: { kind: "webgl2" | "other" }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink px-8 text-center">
      <div className="max-w-[46ch] space-y-4">
        <h1 className="font-display text-[34px] font-black">تعذر تشغيل اللعبة</h1>
        <p className="text-[16px] leading-relaxed">
          {kind === "webgl2"
            ? "تحتاج الرسومات إلى WebGL 2، وهو غير متاح في هذا المتصفح. جرّب أحدث إصدار من Chrome أو Firefox أو Safari، وتأكد أن تسريع الرسومات مفعّل."
            : "توقف التحميل قبل أن يكتمل. أعد فتح الصفحة، وإن تكرر ذلك فأغلق التطبيقات المفتوحة لتوفير الذاكرة."}
        </p>
        <button type="button" className="btn btn-main mx-auto" onClick={() => window.location.reload()}>
          أعد المحاولة
        </button>
      </div>
    </div>
  );
}

/** ملء الشاشة وقفل الاتجاه الأفقي على الهاتف؛ المتصفح الذي يرفض يكمل بالوضع الحالي. */
async function goWide() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    await o.lock?.("landscape");
  } catch {
    // غير مدعوم في هذا المتصفح (iOS مثلاً)
  }
}

function Shell({ game, install }: { game: Game; install: (() => void) | null }) {
  const phase = useUi(game, (u) => u.phase);
  const touch = useUi(game, (u) => u.touch);
  const error = useUi(game, (u) => u.error);
  const [panel, setPanel] = useState<Panel | null>(null);

  const play = useCallback(
    (id: number, d?: Difficulty) => {
      setPanel(null);
      if (game.input.touch) void goWide();
      game.start(id, d);
    },
    [game],
  );

  // مفتاح الرجوع يغلق اللوحة المفتوحة، أو يتابع اللعب من شاشة الإيقاف
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.code !== "Escape" && e.code !== "KeyP") return;
      const t = e.target as HTMLInputElement | null;
      if (e.code === "KeyP" && t?.tagName === "INPUT" && t.type === "text") return;
      if (panel) {
        e.preventDefault();
        setPanel(null);
      } else if (phase === "paused" && e.code === "KeyP") {
        e.preventDefault();
        game.resume();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [panel, phase, game]);

  // المتصفح لا يسمح بالصوت قبل أول تفاعل، ومتصفحات الهاتف تعدّه عند رفع الإصبع لا عند اللمس
  useEffect(() => {
    const on = ["pointerdown", "pointerup", "click", "keydown"] as const;
    const off = () => on.forEach((t) => window.removeEventListener(t, f));
    const f = () => {
      game.unlockAudio();
      if (game.audio.ctx?.state === "running") off();
    };
    on.forEach((t) => window.addEventListener(t, f));
    return off;
  }, [game]);

  useEffect(() => {
    const f = () => void flushOutbox(game);
    f();
    window.addEventListener("online", f);
    return () => window.removeEventListener("online", f);
  }, [game]);

  if (error) return <Failed kind="other" />;
  const back = () => setPanel(null);
  return (
    <>
      {phase === "playing" && <Hud game={game} key={touch ? "t" : "k"} />}
      {phase === "menu" && !panel && <MainMenu game={game} open={setPanel} play={play} install={install} />}
      {phase === "paused" && !panel && <Pause game={game} open={setPanel} />}
      {(phase === "won" || phase === "dead") && !panel && <ResultScreen game={game} play={play} />}
      {panel === "missions" && <Missions game={game} onBack={back} play={play} />}
      {panel === "settings" && <SettingsPanel game={game} onBack={back} />}
      {panel === "saves" && <Saves game={game} onBack={back} inGame={phase === "paused"} onLoad={back} />}
      {panel === "scores" && <Scores game={game} onBack={back} />}
      {panel === "about" && <About game={game} onBack={back} />}
    </>
  );
}

export default function GameApp() {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [fail, setFail] = useState<"webgl2" | "other" | null>(null);
  const [load, setLoad] = useState({ t: 0, label: "تحميل المحرك" });
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);

  useEffect(() => {
    let g: Game | null = null;
    let gone = false;
    void (async () => {
      try {
        const mod = await import("@/game/game");
        if (gone || !canvas.current || !host.current) return;
        const it = new mod.Game();
        g = it;
        const q = new URLSearchParams(window.location.search);
        if (q.has("debug")) {
          it.debug = true;
          (window as unknown as { __yemen: Game }).__yemen = it;
        }
        it.store.subscribe(() => {
          const s = it.store.get();
          if (s.phase === "loading") setLoad({ t: s.load, label: s.loadText });
        });
        await it.init(canvas.current, host.current);
        if (gone) it.dispose();
        else setGame(it);
      } catch (e) {
        console.error(e);
        if (!gone) setFail(e instanceof Error && e.message === "webgl2" ? "webgl2" : "other");
      }
    })();
    return () => {
      gone = true;
      g?.dispose();
    };
  }, []);

  // عامل الخدمة: يخزن اللعبة كاملة للعب دون إنترنت
  useEffect(() => {
    if (!game || !("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        const urls = performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((u) => u.startsWith(window.location.origin) && !u.includes("/api/"));
        reg.active?.postMessage({ type: "warm", urls: [...new Set(urls)] });
      })
      .catch(() => {
        // التصفح الخاص أو إطار مقيّد: تبقى اللعبة تعمل باتصال
      });
  }, [game]);

  useEffect(() => {
    const f = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const done = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", f);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", f);
      window.removeEventListener("appinstalled", done);
    };
  }, []);

  return (
    <div ref={host} className="stage" dir="rtl">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full outline-none" tabIndex={-1} />
      {fail ? <Failed kind={fail} /> : game ? <Shell game={game} install={prompt ? () => void prompt.prompt().finally(() => setPrompt(null)) : null} /> : <Loading {...load} />}
    </div>
  );
}
