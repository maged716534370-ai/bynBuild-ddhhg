import { and, count, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { scores } from "@/db/schema";

export const dynamic = "force-dynamic";

const MODES = ["campaign", "endless"] as const;
type Mode = (typeof MODES)[number];
const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);

export async function GET(req: Request) {
  const mode = new URL(req.url).searchParams.get("mode") ?? "campaign";
  if (!isMode(mode)) return Response.json({ error: "mode" }, { status: 400 });
  try {
    const rows = await db
      .select({ id: scores.id, name: scores.name, score: scores.score, level: scores.level, kills: scores.kills, accuracy: scores.accuracy, difficulty: scores.difficulty })
      .from(scores)
      .where(eq(scores.mode, mode))
      .orderBy(desc(scores.score), scores.id)
      .limit(25);
    return Response.json({ rows }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("scores GET", e);
    return Response.json({ error: "db" }, { status: 503 });
  }
}

// حد بسيط لكل عنوان: 12 نتيجة في الدقيقة
const seen = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const l = (seen.get(ip) ?? []).filter((t) => now - t < 60_000);
  l.push(now);
  seen.set(ip, l);
  if (seen.size > 5000) seen.clear();
  return l.length > 12;
}

const int = (v: unknown, a: number, b: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= a && v <= b;

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (limited(ip)) return Response.json({ error: "rate" }, { status: 429 });

  let b: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 2000) return Response.json({ error: "size" }, { status: 413 });
    b = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "json" }, { status: 400 });
  }

  const name = typeof b.name === "string" ? b.name.replace(/[\p{C}<>]/gu, "").trim().slice(0, 16) : "";
  const { mode, level, score, kills, heads, accuracy, seconds, difficulty, runId } = b;
  const shape =
    name.length > 0 &&
    isMode(mode) &&
    int(level, 1, mode === "campaign" ? 10 : 500) &&
    int(score, 1, 5_000_000) &&
    int(kills, 0, 5000) &&
    int(heads, 0, 5000) &&
    typeof accuracy === "number" &&
    accuracy >= 0 &&
    accuracy <= 1 &&
    int(seconds, 5, 86_400) &&
    (difficulty === "easy" || difficulty === "normal" || difficulty === "hard") &&
    typeof runId === "string" &&
    /^[\w-]{8,64}$/.test(runId);
  if (!shape) return Response.json({ error: "invalid" }, { status: 400 });

  // معقولية النتيجة: أعلى ما يمكن جمعه من عدد الإسقاطات والمستوى والزمن
  const roof = 9000 + kills * 900 * 1.35 + level * 1600 + (mode === "endless" ? level * level * 100 : 9000);
  if (heads > kills || score > roof || kills > seconds * 2) return Response.json({ error: "implausible" }, { status: 422 });

  try {
    await db.insert(scores).values({ runId, name, mode, level, score, kills, heads, accuracy, seconds, difficulty }).onConflictDoNothing({ target: scores.runId });
    const [{ n }] = await db.select({ n: count() }).from(scores).where(and(eq(scores.mode, mode), gt(scores.score, score)));
    return Response.json({ rank: Number(n) + 1 }, { status: 201 });
  } catch (e) {
    console.error("scores POST", e);
    return Response.json({ error: "db" }, { status: 503 });
  }
}
