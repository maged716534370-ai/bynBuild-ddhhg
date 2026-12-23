import { useSyncExternalStore } from "react";
import { type Ui, initialUi } from "@/game/core/store";
import type { Game } from "@/game/game";

/** يقرأ جزءاً من حالة المحرك، ويعيد الرسم عند تغيره فقط. */
export function useUi<T>(game: Game, pick: (u: Ui) => T): T {
  return useSyncExternalStore(
    game.store.subscribe,
    () => pick(game.store.get()),
    () => pick(initialUi),
  );
}

export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
