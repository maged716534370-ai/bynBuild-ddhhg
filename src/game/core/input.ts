export type Action =
  | "jump"
  | "sprint"
  | "crouch"
  | "aim"
  | "fire"
  | "reload"
  | "use"
  | "next"
  | "drop"
  | "heal"
  | "pause"
  | "map"
  | "walk"
  | "slot1"
  | "slot2"
  | "slot3";

// نستخدم الموضع الفيزيائي للمفتاح (code) فتعمل الأزرار مع لوحة عربية أو إنجليزية.
const KEYS: Record<string, Action> = {
  Space: "jump",
  ShiftLeft: "sprint",
  ShiftRight: "sprint",
  KeyC: "crouch",
  ControlLeft: "crouch",
  KeyK: "aim",
  KeyJ: "fire",
  Enter: "fire",
  KeyR: "reload",
  KeyE: "use",
  KeyF: "use",
  KeyQ: "next",
  KeyG: "drop",
  KeyH: "heal",
  KeyP: "pause",
  Escape: "pause",
  KeyM: "map",
  KeyZ: "walk",
  Digit1: "slot1",
  Digit2: "slot2",
  Digit3: "slot3",
};

/** مدخلات موحدة من لوحة المفاتيح والفأرة واللمس. */
export class Input {
  /** x+ يمين، y+ أمام */
  mx = 0;
  my = 0;
  /** دوران متراكم بوحدة بكسل */
  lx = 0;
  ly = 0;
  zoom = 0;
  private keys = new Set<string>();
  private held = new Set<Action>();
  private edge = new Set<Action>();
  private tx = 0;
  private ty = 0;
  touch = false;
  /** تعذر قفل المؤشر (إطار مدمج مثلاً) فنستخدم حركة الفأرة العادية */
  noLock = false;
  locked = false;
  enabled = false;
  onUnlock: () => void = () => {};
  onTouch: (t: boolean) => void = () => {};
  onLock: (l: boolean) => void = () => {};
  private el: HTMLElement | null = null;
  private off: (() => void)[] = [];
  private edgeX = 0;
  private lastX = -1;
  private lastY = -1;
  private freed = -9999;

  attach(el: HTMLElement) {
    this.el = el;
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, "keydown", (e) => {
      if (!this.enabled || e.metaKey || e.altKey) return;
      const a = KEYS[e.code];
      if (a || e.code.startsWith("Arrow") || e.code === "KeyW" || e.code === "KeyA" || e.code === "KeyS" || e.code === "KeyD") e.preventDefault();
      if (e.repeat) return;
      this.setTouch(false);
      this.keys.add(e.code);
      if (a) this.press(a);
    });
    on(window, "keyup", (e) => {
      this.keys.delete(e.code);
      const a = KEYS[e.code];
      if (a) this.release(a);
    });
    on(window, "blur", () => this.clear());
    on(el, "pointerdown", (e) => {
      if (e.pointerType === "touch") {
        this.setTouch(true);
        return;
      }
      if (!this.enabled) return;
      this.setTouch(false);
      if (!this.locked && !this.noLock) {
        this.lock();
        return;
      }
      if (e.button === 0) this.press("fire");
      if (e.button === 2) this.press("aim");
    });
    on(window, "pointerup", (e) => {
      if (e.pointerType === "touch") return;
      if (e.button === 0) this.release("fire");
      if (e.button === 2) this.release("aim");
    });
    on(window, "pointermove", (e) => {
      if (e.pointerType === "touch" || !this.enabled) return;
      if (!this.locked && this.noLock) {
        if (this.lastX >= 0) {
          this.lx += (e.clientX - this.lastX) * 1.25;
          this.ly += (e.clientY - this.lastY) * 1.25;
        }
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        const w = window.innerWidth;
        const m = w * 0.09;
        this.edgeX = e.clientX < m ? -(1 - e.clientX / m) : e.clientX > w - m ? 1 - (w - e.clientX) / m : 0;
      }
    });
    // عند قفل المؤشر نقرأ mousemove: قيم movement فيه موثوقة في كل المتصفحات
    on(window, "mousemove", (e) => {
      if (!this.enabled || !this.locked) return;
      this.lx += e.movementX;
      this.ly += e.movementY;
    });
    on(document, "pointerleave" as keyof WindowEventMap, () => {
      this.edgeX = 0;
      this.lastX = -1;
    });
    on(el, "contextmenu", (e) => e.preventDefault());
    on(el, "wheel", (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      if (e.ctrlKey) this.zoom += e.deltaY * 0.01;
      else if (Math.abs(e.deltaY) > 4) this.press("next");
    }, { passive: false });
    on(document, "pointerlockchange" as keyof WindowEventMap, () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.el;
      this.onLock(this.locked);
      if (was && !this.locked) {
        this.freed = performance.now();
        this.clear();
        this.onUnlock();
      }
    });
    on(document, "pointerlockerror" as keyof WindowEventMap, () => this.lockFailed());
  }

  detach() {
    this.off.forEach((f) => f());
    this.off = [];
    this.unlock();
  }

  private setTouch(t: boolean) {
    if (this.touch === t) return;
    this.touch = t;
    this.onTouch(t);
  }

  lock() {
    if (this.touch || this.noLock || !this.el) return;
    try {
      const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => this.lockFailed());
    } catch {
      this.lockFailed();
    }
  }

  /** المتصفح يرفض القفل لثانية بعد Esc؛ ذلك مؤقت. أي رفض آخر يعني أن القفل غير متاح هنا. */
  private lockFailed() {
    if (performance.now() - this.freed < 2500) return;
    this.noLock = true;
    this.onLock(false);
  }

  unlock() {
    if (document.pointerLockElement) {
      this.locked = false;
      document.exitPointerLock();
    }
  }

  press(a: Action) {
    if (!this.held.has(a)) this.edge.add(a);
    this.held.add(a);
  }
  release(a: Action) {
    this.held.delete(a);
  }
  /** ضغطة واحدة من زر لمس */
  tap(a: Action) {
    this.edge.add(a);
  }
  stick(x: number, y: number) {
    this.tx = x;
    this.ty = y;
  }
  addZoom(d: number) {
    this.zoom += d;
  }
  look(dx: number, dy: number) {
    this.lx += dx;
    this.ly += dy;
  }

  is(a: Action): boolean {
    return this.held.has(a);
  }
  /** صحيحة مرة واحدة لكل ضغطة */
  hit(a: Action): boolean {
    return this.edge.delete(a);
  }

  clear() {
    this.keys.clear();
    this.held.clear();
    this.edge.clear();
    this.tx = this.ty = 0;
    this.lx = this.ly = 0;
    this.edgeX = 0;
  }

  /** يُستدعى مرة كل إطار قبل المحاكاة. يعيد دوران لوحة المفاتيح بالراديان/ث. */
  poll(): { turn: number; tilt: number } {
    const k = this.keys;
    const b = (c: string) => (k.has(c) ? 1 : 0);
    let x = b("KeyD") - b("KeyA");
    let y = b("KeyW") + b("ArrowUp") - b("KeyS") - b("ArrowDown");
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    this.mx = x || this.tx;
    this.my = y || this.ty;
    return { turn: b("ArrowRight") - b("ArrowLeft") + (this.noLock ? this.edgeX * 1.1 : 0), tilt: b("PageUp") - b("PageDown") };
  }
}
