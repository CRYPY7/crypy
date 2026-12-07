CREATE TABLE "daily_prices" (
	"chain" text NOT NULL,
	"token" text NOT NULL,
	"day" text NOT NULL,
	"usd" text,
	"source" text,
	"block" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "day_blocks" (
	"chain" text NOT NULL,
	"day" text NOT NULL,
	"block" bigint NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "daily_prices_key" ON "daily_prices" USING btree ("chain","token","day");--> statement-breakpoint
CREATE UNIQUE INDEX "day_blocks_key" ON "day_blocks" USING btree ("chain","day");