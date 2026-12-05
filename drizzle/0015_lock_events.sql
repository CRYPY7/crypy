CREATE TABLE "lock_events" (
	"chain" text NOT NULL,
	"lock" text NOT NULL,
	"lock_id" text NOT NULL,
	"kind" text NOT NULL,
	"tx_hash" text NOT NULL,
	"log_index" integer NOT NULL,
	"block" bigint NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"amount" text,
	"start_time" bigint,
	"end_time" bigint,
	"account" text,
	"from_account" text,
	"token" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "lock_events_log" ON "lock_events" USING btree ("chain","tx_hash","log_index");--> statement-breakpoint
CREATE INDEX "lock_events_lock" ON "lock_events" USING btree ("chain","lock","lock_id","block");