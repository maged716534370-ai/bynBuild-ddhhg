import type { ReactNode, SVGProps } from "react";
import type { WeaponId } from "@/game/data/weapons";

const P: Record<string, ReactNode> = {
  jump: <><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5" /><path d="M5 20h14" /></>,
  run: <><circle cx="14.5" cy="4.2" r="1.9" /><path d="m13 8-3.4 4 3.4 2.6L12 20M13 8l-4-.8L6.4 10M13 8l2.6 3 3.4.6M9.6 13.4 7.5 17 4 17.6" /></>,
  crouch: <><circle cx="10.5" cy="7" r="1.9" /><path d="M10 10.5 7.5 15h5l1 5M10 10.5l4 1.8 3.5-1.3M7.5 15 5 20" /></>,
  aim: <><circle cx="12" cy="12" r="6.5" /><path d="M12 2.5v5m0 9v5M2.5 12h5m9 0h5" /></>,
  fire: <><path d="M4 9.5h9.5c3 0 5.5 1.2 6.8 2.5-1.3 1.3-3.8 2.5-6.8 2.5H4z" /><path d="M8 9.5v5M4 7.5v9" /></>,
  reload: <><path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4" /><path d="M19.8 3v4.6h-4.6" /><path d="M10.2 9.4h3.6v5.8h-3.6z" /></>,
  use: <><path d="M8 13V5.6a1.5 1.5 0 0 1 3 0V11m0-1.8V4.4a1.5 1.5 0 0 1 3 0V11m0-4.9a1.5 1.5 0 0 1 3 0v7.6c0 4-2.2 6.6-5.8 6.6-2.7 0-4-1-5.3-3.3L4.4 13a1.5 1.5 0 0 1 2.4-1.7L8 13" /></>,
  swap: <><path d="M4 8.5h14m0 0L14.5 5M18 8.5 14.5 12" /><path d="M20 15.5H6m0 0L9.5 12M6 15.5 9.5 19" /></>,
  drop: <><path d="M12 3.5V14m0 0-4-4m4 4 4-4" /><path d="M4.5 15v4.5h15V15" /></>,
  heal: <><path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z" /></>,
  pause: <path d="M8 5v14M16 5v14" />,
  play: <path d="M8 4.8 18.5 12 8 19.2z" />,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>,
  save: <><path d="M5 4h11l3.5 3.5V20H5z" /><path d="M8.5 4v5h6V4M8.5 20v-6h7v6" /></>,
  trophy: <><path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z" /><path d="M7.5 5.5H4.2c0 3 1.2 4.7 3.6 5M16.5 5.5h3.3c0 3-1.2 4.7-3.6 5M12 14v3.5M8.5 20h7" /></>,
  info: <><circle cx="12" cy="12" r="8.6" /><path d="M12 11v5.5M12 7.6v.2" /></>,
  lock: <><path d="M6 10.5h12V20H6z" /><path d="M8.5 10.5V7.6a3.5 3.5 0 0 1 7 0v2.9" /></>,
  back: <path d="m9 5 7 7-7 7" />,
  home: <><path d="M4 11.5 12 4.5l8 7" /><path d="M6.5 10v9.5h11V10" /></>,
  redo: <><path d="M19 12a7 7 0 1 1-2.1-5" /><path d="M19.4 3.2v4.4H15" /></>,
  trash: <><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v6M13.8 10.5v6" /></>,
  down: <><path d="M12 4v10.5m0 0-4.3-4.3M12 14.5l4.3-4.3" /><path d="M5 19.5h14" /></>,
  eye: <><path d="M2.8 12S6.2 6 12 6s9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z" /><circle cx="12" cy="12" r="2.6" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  flag: <><path d="M6 21V4" /><path d="M6 4.8h12.5l-3 4 3 4H6" /></>,
  walk: <><circle cx="12.8" cy="4.2" r="1.9" /><path d="M12.4 8 11 13.4l3 2.4 1 4.7M11 13.4 8.2 20M12.4 8l-3.6 2-.8 3M12.4 8l2.6 3 2.6.8" /></>,
  waves: <><path d="M3 8.5c2 0 2-1.6 4.5-1.6S10 8.5 12 8.5s2-1.6 4.5-1.6S19 8.5 21 8.5M3 13c2 0 2-1.6 4.5-1.6S10 13 12 13s2-1.6 4.5-1.6S19 13 21 13M3 17.5c2 0 2-1.6 4.5-1.6s2.5 1.6 4.5 1.6 2-1.6 4.5-1.6 2.5 1.6 4.5 1.6" /></>,
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 24, className = "", ...rest }: { name: string; size?: number | string } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`flex-none ${className}`} {...rest}>
      {P[name]}
    </svg>
  );
}

const GUN: Record<WeaponId, string> = {
  pistol: "M33 8h36v8h-4l3 14h-10l-3-10h-8l-1 3h-3l1-7H33z",
  ak: "M2 11h20v-3h2v3h13V8h22v2h9l3 1h26l4-3v13l-6 1-22-6h-5l3 9h-7l-3-9h-7c0 7 4 12 9 15l-7 3c-6-5-9-10-9-18h-9v1H37v-2H2z",
  german: "M1 11h28v-1h38l2-3h3l-1 4h4c7 0 12 3 17 5l7 1v11l-14-4c-4-3-6-6-10-7h-6l-2 2h-3l1-2H29v-3H1z",
  shotgun: "M2 8h52v3h14l4 2c8 1 12 3 17 5l9 1v11l-14-4c-4-3-7-6-11-7h-5l-2 2h-3l1-2h-9v-2H42v3H26v-3H12v-3H2z",
  smg: "M10 10h16V8h36v3h27v2H75l1 8h13v3H73l-2-9h-4l2 11h-8l-2-9h-6v16h-6V15H26v-1H10z",
};

export function GunIcon({ id, className }: { id: WeaponId; className?: string }) {
  return (
    <svg viewBox="0 0 100 36" className={className} fill="currentColor" aria-hidden>
      <path d={GUN[id]} />
    </svg>
  );
}

const COL = ["#dc4a35", "#f4a92f", "#37ad7c", "#3f82de", "#efe2b8", "#9a4fa8"];

function sector(r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number) => `${(100 - Math.cos(a) * r).toFixed(2)} ${(98 - Math.sin(a) * r).toFixed(2)}`;
  if (r0 <= 0) return `M${p(0, 0)} L${p(r1, a0)} A${r1} ${r1} 0 0 1 ${p(r1, a1)} Z`;
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1} ${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`;
}

const PANES: { d: string; c: string; ring: number }[] = [];
{
  const add = (n: number, r0: number, r1: number, gap: number, ring: number, off: number) => {
    for (let i = 0; i < n; i++) {
      const s = Math.PI / n;
      PANES.push({ d: sector(r0, r1, i * s + gap, (i + 1) * s - gap), c: COL[(i + off) % (ring === 1 ? 5 : 6)], ring });
    }
  };
  add(1, 0, 27, 0.06, 0, 1);
  add(5, 34, 60, 0.05, 1, 2);
  add(9, 67, 93, 0.032, 2, 0);
}
export const PANE_COUNT = PANES.length;

/**
 * القمرية: نافذة نصف دائرية من زجاج ملوّن داخل جص.
 * lit عدد القطع المضاءة (شاشة التحميل)، أو rings عدد الحلقات المضاءة (نجوم المهمة).
 */
export function Qamariya({ lit, rings, className }: { lit?: number; rings?: number; className?: string }) {
  return (
    <svg viewBox="0 0 200 102" className={className} aria-hidden>
      <path d="M1 100 A99 99 0 0 1 199 100 Z" fill="#f6efe1" />
      {PANES.map((p, i) => {
        const on = lit !== undefined ? i < lit : p.ring < (rings ?? 0);
        return <path key={p.d} d={p.d} fill={on ? p.c : "#1a263f"} style={{ transition: "fill .35s" }} />;
      })}
    </svg>
  );
}
