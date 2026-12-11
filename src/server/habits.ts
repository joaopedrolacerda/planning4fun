import "server-only";

import { and, eq, inArray, lte, sql } from "drizzle-orm";

import { addDaysTo, type DateString, parseDate } from "@/lib/dates";

import { getDb } from "./db";
import { habit, task } from "./db/schema";

// Hábitos (ADR 0013): a regra fica na `habit`; cada dia vira uma tarefa com `habit_id`,
// criada quando alguém lê aquele intervalo.

/** Dias da semana (0 = domingo … 6 = sábado) → bits (domingo = 1 … sábado = 64). */
export function weekdaysToMask(days: number[]): number {
  return days.reduce((mask, day) => mask | (1 << day), 0);
}

export function maskToWeekdays(mask: number): number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter((day) => mask & (1 << day));
}

export function matchesWeekdays(mask: number, date: DateString): boolean {
  return Boolean(mask & (1 << parseDate(date).getDay()));
}

/**
 * Cria as tarefas dos hábitos do usuário que faltam entre `start` e `end` (inclusive),
 * no fim da lista de cada dia. Pode rodar várias vezes: o índice único `(habit_id, date)`
 * impede dia repetido.
 */
export async function ensureHabitDays(userId: string, start: DateString, end: DateString): Promise<void> {
  await getDb().execute(sql`
    insert into ${task} (user_id, title, date, time, category_id, color, icon, priority, habit_id, position)
    select h.user_id, h.title, d.day, h.time, h.category_id, h.color, h.icon, h.priority, h.id,
      coalesce((select max(t.position) + 1 from ${task} t where t.user_id = h.user_id and t.date = d.day), 0)
        + (row_number() over (partition by d.day order by h.created_at, h.id))::integer - 1
    from ${habit} h
    cross join lateral (
      select g::date as day
      from generate_series(greatest(h.start_date, ${start}::date), ${end}::date, interval '1 day') g
    ) d
    where h.user_id = ${userId}
      and h.start_date <= ${end}::date
      and (h.weekdays & (1 << extract(dow from d.day)::int)) <> 0
    on conflict (habit_id, date) do nothing
  `);
}

/** Dia anterior que bate com a repetição (no máximo 7 dias para trás). */
function previousDay(mask: number, date: DateString): DateString {
  let day = addDaysTo(date, -1);
  for (let i = 0; i < 7 && !matchesWeekdays(mask, day); i++) day = addDaysTo(day, -1);
  return day;
}

type Occurrence = { id: string; habitId: string | null; date: DateString; status: string };

/**
 * Sequência de cada dia de hábito: quantos dias da repetição seguidos foram feitos até
 * ele (contando o próprio dia se estiver feito; senão, a partir do dia anterior).
 * Um dia nunca aberto não tem tarefa, então conta como não feito.
 */
export async function habitStreaks(userId: string, occurrences: Occurrence[]): Promise<Map<string, number>> {
  const streaks = new Map<string, number>();
  const habitIds = [...new Set(occurrences.flatMap((o) => (o.habitId ? [o.habitId] : [])))];
  if (habitIds.length === 0) return streaks;
  const last = occurrences.reduce((max, o) => (o.date > max ? o.date : max), occurrences[0].date);

  const db = getDb();
  const [rules, done] = await Promise.all([
    db
      .select({ id: habit.id, weekdays: habit.weekdays, startDate: habit.startDate })
      .from(habit)
      .where(and(eq(habit.userId, userId), inArray(habit.id, habitIds))),
    db
      .select({ habitId: task.habitId, date: task.date })
      .from(task)
      .where(
        and(eq(task.userId, userId), inArray(task.habitId, habitIds), eq(task.status, "done"), lte(task.date, last)),
      ),
  ]);
  const doneDays = new Map<string, Set<DateString>>();
  for (const row of done) {
    if (!row.habitId) continue;
    if (!doneDays.has(row.habitId)) doneDays.set(row.habitId, new Set());
    doneDays.get(row.habitId)!.add(row.date);
  }

  for (const occurrence of occurrences) {
    if (!occurrence.habitId) continue;
    const rule = rules.find((r) => r.id === occurrence.habitId);
    if (!rule) continue;
    const days = doneDays.get(rule.id) ?? new Set();
    let day = occurrence.status === "done" ? occurrence.date : previousDay(rule.weekdays, occurrence.date);
    let count = 0;
    while (day >= rule.startDate && days.has(day)) {
      count += 1;
      day = previousDay(rule.weekdays, day);
    }
    streaks.set(occurrence.id, count);
  }
  return streaks;
}
