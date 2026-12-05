CREATE TABLE "created_tokens" (
	"chain" text NOT NULL,
	"token" text NOT NULL,
	"creator" text NOT NULL,
	"kind" text NOT NULL,
	"factory" text NOT NULL,
	"tx_hash" text NOT NULL,
	"block" bigint NOT NULL,
	"fee_paid" text NOT NULL,
	"pass_used" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"sourcify" text DEFAULT 'pending' NOT NULL,
	"explorer" text DEFAULT 'off' NOT NULL,
	"explorer_guid" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_try_at" timestamp with time zone,
	"last_error" text,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "token_creator_cursors" (
	"chain" text PRIMARY KEY NOT NULL,
	"last_block" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "created_tokens_token" ON "created_tokens" USING btree ("chain","token");--> statement-breakpoint
CREATE INDEX "created_tokens_creator" ON "created_tokens" USING btree ("creator","created_at");--> statement-breakpoint
CREATE INDEX "created_tokens_due" ON "created_tokens" USING btree ("next_try_at");