CREATE TABLE "statement_passes" (
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "credited_statements" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "statement_credits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "statement_passes" ADD CONSTRAINT "statement_passes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "statement_passes_key" ON "statement_passes" USING btree ("user_id","key");