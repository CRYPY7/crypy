CREATE TABLE "scan_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"addresses" jsonb NOT NULL,
	"wallets" integer NOT NULL,
	"chains" jsonb NOT NULL,
	"tokens" jsonb NOT NULL,
	"assets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"schedule" text DEFAULT 'off' NOT NULL,
	"alerts" boolean DEFAULT false NOT NULL,
	"next_run_at" timestamp with time zone,
	"running_since" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scan_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"trigger" text NOT NULL,
	"complete" boolean NOT NULL,
	"snapshot" jsonb NOT NULL,
	"changes" jsonb,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scan_lists" ADD CONSTRAINT "scan_lists_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_results" ADD CONSTRAINT "scan_results_list_id_scan_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."scan_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scan_lists_user" ON "scan_lists" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "scan_lists_due" ON "scan_lists" USING btree ("next_run_at");--> statement-breakpoint
CREATE INDEX "scan_results_list" ON "scan_results" USING btree ("list_id","finished_at");