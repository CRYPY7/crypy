CREATE TABLE "wallet_day_balances" (
	"chain" text NOT NULL,
	"wallet_key" text NOT NULL,
	"day" text NOT NULL,
	"checked" text NOT NULL,
	"balances" text NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_day_balances_key" ON "wallet_day_balances" USING btree ("chain","wallet_key","day");