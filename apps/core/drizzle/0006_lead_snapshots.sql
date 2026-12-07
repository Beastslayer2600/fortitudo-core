CREATE TABLE "lead_snapshots" (
	"domain" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"segment" text NOT NULL,
	"track" text NOT NULL,
	"total" integer,
	"need" text DEFAULT '' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"suggested" text DEFAULT '' NOT NULL,
	"rank" integer NOT NULL,
	"pushed_at" timestamp with time zone DEFAULT now() NOT NULL
);
