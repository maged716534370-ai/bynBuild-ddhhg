import { index, integer, pgTable, real, serial, text, timestamp, varchar } from "drizzle-orm/pg-core";

/** نتائج لوحة الأبطال. اللعب نفسه لا يعتمد على هذا الجدول. */
export const scores = pgTable(
  "scores",
  {
    id: serial("id").primaryKey(),
    /** معرّف الجولة من جهاز اللاعب؛ يمنع تكرار النشر عند إعادة الإرسال */
    runId: text("run_id").notNull().unique(),
    name: varchar("name", { length: 16 }).notNull(),
    mode: varchar("mode", { length: 10 }).notNull(),
    level: integer("level").notNull(),
    score: integer("score").notNull(),
    kills: integer("kills").notNull(),
    heads: integer("heads").notNull(),
    accuracy: real("accuracy").notNull(),
    seconds: integer("seconds").notNull(),
    difficulty: varchar("difficulty", { length: 8 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("scores_mode_score_idx").on(t.mode, t.score.desc())],
);

export type ScoreRow = typeof scores.$inferSelect;
