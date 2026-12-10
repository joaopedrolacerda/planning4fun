ALTER TABLE "task" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Preenche a ordem das tarefas existentes com a ordem antiga: horário primeiro, depois criação.
UPDATE "task" SET "position" = ordered.rn FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "user_id", "date" ORDER BY "time" ASC NULLS LAST, "created_at" ASC) - 1)::integer AS rn
  FROM "task"
) AS ordered WHERE "task"."id" = ordered."id";
