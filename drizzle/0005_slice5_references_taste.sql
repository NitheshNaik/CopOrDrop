ALTER TYPE "public"."ai_job_kind" ADD VALUE 'reference_tag';--> statement-breakpoint
CREATE TABLE "style_references" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"image_path" text NOT NULL,
	"cutout_path" text,
	"sha256" text NOT NULL,
	"label" text NOT NULL,
	"occasion_tag" "occasion_band",
	"weight" real DEFAULT 1 NOT NULL,
	"signature_json" jsonb,
	"palette" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"signature_confirmed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "style_references_weight" CHECK ("style_references"."weight" in (0, 1, 1.5))
);
--> statement-breakpoint
CREATE TABLE "taste_swipes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"winner_ref" text NOT NULL,
	"loser_ref" text NOT NULL,
	"winner_features" real[] NOT NULL,
	"loser_features" real[] NOT NULL,
	"feature_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD COLUMN "reference_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "style_references_sha_idx" ON "style_references" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "taste_swipes_created_idx" ON "taste_swipes" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_reference_id_style_references_id_fk" FOREIGN KEY ("reference_id") REFERENCES "public"."style_references"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_jobs_reference_idx" ON "ai_jobs" USING btree ("reference_id","kind","created_at");