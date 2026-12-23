import type { Game } from "../game";
import type { ScorePost } from "./save";

export interface BoardRow {
  id: number;
  name: string;
  score: number;
  level: number;
  kills: number;
  accuracy: number;
  difficulty: string;
}

export type BoardMode = "campaign" | "endless";

const call = async (url: string, init?: RequestInit): Promise<Response> => {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 9000);
  try {
    return await fetch(url, { ...init, signal: c.signal });
  } finally {
    clearTimeout(t);
  }
};

export async function fetchBoard(mode: BoardMode): Promise<BoardRow[]> {
  const r = await call(`/api/scores?mode=${mode}`);
  if (!r.ok) throw new Error(String(r.status));
  const d = (await r.json()) as { rows: BoardRow[] };
  return d.rows;
}

/** يعيد الترتيب عند النجاح، أو "later" إن كان الخطأ مؤقتاً (لا إنترنت)، أو "bad" إن رُفضت النتيجة. */
export async function postScore(p: ScorePost): Promise<number | "later" | "bad"> {
  try {
    const r = await call("/api/scores", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
    if (r.ok) return ((await r.json()) as { rank: number }).rank;
    return r.status >= 500 || r.status === 429 ? "later" : "bad";
  } catch {
    return "later";
  }
}

/** يرسل النتائج المؤجلة عند عودة الاتصال. */
export async function flushOutbox(game: Game) {
  const left: ScorePost[] = [];
  const box = game.profile.outbox;
  if (!box.length || !navigator.onLine) return;
  for (const p of box) if ((await postScore(p)) === "later") left.push(p);
  if (left.length !== box.length) game.saveProfile({ outbox: left });
}
