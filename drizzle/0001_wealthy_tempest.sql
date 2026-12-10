ALTER TABLE "daily_note" DROP CONSTRAINT "daily_note_user_id_date_unique";--> statement-breakpoint
ALTER TABLE "daily_note" ADD COLUMN "x" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "daily_note" ADD COLUMN "y" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "daily_note" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "daily_note_user_id_date_idx" ON "daily_note" USING btree ("user_id","date");