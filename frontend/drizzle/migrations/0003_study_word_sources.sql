ALTER TABLE "study_sessions" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD COLUMN "batch_position" integer;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD COLUMN "batch_size" integer;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD COLUMN "practice_source" text;--> statement-breakpoint
CREATE UNIQUE INDEX "study_sessions_batch_position_unique" ON "study_sessions" USING btree ("user_id","batch_id","batch_position");--> statement-breakpoint
CREATE UNIQUE INDEX "study_sessions_batch_word_unique" ON "study_sessions" USING btree ("user_id","batch_id","word_id");--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_batch_check" CHECK (
    ("study_sessions"."batch_id" is null and "study_sessions"."batch_position" is null and "study_sessions"."batch_size" is null and "study_sessions"."practice_source" is null)
    or ("study_sessions"."batch_id" is not null and "study_sessions"."batch_position" is not null and "study_sessions"."batch_size" is not null and "study_sessions"."practice_source" is not null
      and "study_sessions"."batch_position" between 1 and "study_sessions"."batch_size" and "study_sessions"."batch_size" between 1 and 50
      and "study_sessions"."practice_source" in ('current_level','known_words','missed_words')
      and ("study_sessions"."queue" = 'current_level' or "study_sessions"."practice_source" = 'current_level'))
  );