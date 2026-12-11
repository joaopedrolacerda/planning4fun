import {
  type AnyPgColumn,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth-schema";

// Tabelas do Better Auth (user, session, account, verification), geradas pela CLI `auth generate`.
export * from "./auth-schema";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
};

export const invite = pgTable("invite", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  // Se a conta for removida, o convite continua no histórico sem o vínculo.
  usedBy: text("used_by").references(() => user.id, { onDelete: "set null" }),
  ...timestamps,
});

export const category = pgTable(
  "category",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull(), // hex, ex.: #F4A261
    icon: text("icon").notNull(), // emoji
    ...timestamps,
  },
  (t) => [index("category_user_id_idx").on(t.userId)],
);

export const taskPriority = pgEnum("task_priority", ["low", "medium", "high"]);
export const taskStatus = pgEnum("task_status", ["pending", "done", "cancelled", "migrated"]);

// Hábito (ADR 0013): a regra de repetição. Cada dia vira uma linha da `task` com `habit_id`.
export const habit = pgTable(
  "habit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    time: time("time"),
    categoryId: uuid("category_id").references(() => category.id, { onDelete: "set null" }),
    color: text("color"),
    icon: text("icon"),
    priority: taskPriority("priority"),
    weekdays: smallint("weekdays").notNull(), // bits: domingo = 1, segunda = 2, … sábado = 64
    startDate: date("start_date", { mode: "string" }).notNull(),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("habit_user_id_idx").on(t.userId)],
);

export const task = pgTable(
  "task",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    date: date("date", { mode: "string" }).notNull(), // YYYY-MM-DD
    time: time("time"),
    categoryId: uuid("category_id").references(() => category.id, { onDelete: "set null" }),
    color: text("color"), // sobrescreve a cor da categoria
    icon: text("icon"), // sobrescreve o ícone da categoria
    priority: taskPriority("priority"),
    status: taskStatus("status").default("pending").notNull(),
    migratedToId: uuid("migrated_to_id").references((): AnyPgColumn => task.id, {
      onDelete: "set null",
    }),
    position: integer("position").default(0).notNull(), // ordem manual dentro do dia (ADR 0012)
    habitId: uuid("habit_id").references(() => habit.id, { onDelete: "cascade" }), // dia de um hábito
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index("task_user_id_date_idx").on(t.userId, t.date),
    uniqueIndex("task_habit_id_date_idx").on(t.habitId, t.date),
  ],
);

// Imagens enviadas (ADR 0011): o arquivo fica no R2 em `<user_id>/<id>`, aqui só os dados.
export const image = pgTable("image", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(), // descoberto pelos primeiros bytes
  size: integer("size").notNull(), // bytes
  ...timestamps,
});

export const dailyNote = pgTable(
  "daily_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(), // YYYY-MM-DD
    content: jsonb("content").notNull(), // documento do Tiptap
    kind: text("kind").default("postit").notNull(), // "postit", "text" (ADR 0010) ou "image" (ADR 0011)
    color: text("color").default("yellow").notNull(), // nome na paleta (src/lib/note-colors.ts)
    // Só na imagem solta: a imagem e a largura em px. Apagar a imagem apaga a anotação.
    imageId: uuid("image_id").references(() => image.id, { onDelete: "cascade" }),
    width: integer("width"),
    // Posição na área de notas do dia (ADR 0009): x em fração da largura (0 a 1), y em px.
    x: real("x").default(0).notNull(),
    y: integer("y").default(0).notNull(),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  // Várias notas por dia: índice para buscar as do dia, sem restrição única.
  (t) => [index("daily_note_user_id_date_idx").on(t.userId, t.date)],
);

export type Invite = typeof invite.$inferSelect;
export type Category = typeof category.$inferSelect;
export type Task = typeof task.$inferSelect;
export type Habit = typeof habit.$inferSelect;
export type DailyNote = typeof dailyNote.$inferSelect;
export type Image = typeof image.$inferSelect;
