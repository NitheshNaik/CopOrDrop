CREATE TYPE "public"."dismiss_reason" AS ENUM('own_similar', 'not_my_style');--> statement-breakpoint
CREATE TABLE "gap_dismissals" (
	"key" text PRIMARY KEY NOT NULL,
	"reason" "dismiss_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
