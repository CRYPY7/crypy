CREATE TABLE "security_lists" (
	"source" text PRIMARY KEY NOT NULL,
	"payload" text NOT NULL,
	"count" integer NOT NULL,
	"version" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL
);
