CREATE TYPE "public"."candidate_status" AS ENUM('evaluating', 'promoted', 'passed');--> statement-breakpoint
CREATE TYPE "public"."council_provider" AS ENUM('claude', 'gemini', 'chatgpt');--> statement-breakpoint
CREATE TYPE "public"."council_verdict" AS ENUM('buy', 'skip', 'tailor_instead');--> statement-breakpoint
CREATE TABLE "candidate_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category" "garment_category" NOT NULL,
	"sub_category" text,
	"occasion_bands" "occasion_band"[] DEFAULT '{}' NOT NULL,
	"visual_weight" "visual_weight",
	"craft_origin" text,
	"colors_lab" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"image_path" text NOT NULL,
	"cutout_path" text,
	"image_sha256" text NOT NULL,
	"garment_specs" jsonb NOT NULL,
	"user_confirmed_fields" text[] DEFAULT '{}' NOT NULL,
	"ai_suggestions" jsonb,
	"price_inr" integer,
	"status" "candidate_status" DEFAULT 'evaluating' NOT NULL,
	"result" jsonb,
	"council_choice" jsonb,
	"promoted_item_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_checks_price" CHECK ("candidate_checks"."price_inr" is null or "candidate_checks"."price_inr" between 0 and 10000000)
);
--> statement-breakpoint
CREATE TABLE "council_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_check_id" uuid NOT NULL,
	"provider" "council_provider" NOT NULL,
	"raw_text" text NOT NULL,
	"parse_method" text NOT NULL,
	"verdict" "council_verdict",
	"verdict_confirmed" boolean DEFAULT false NOT NULL,
	"confidence" integer,
	"pros" text[] DEFAULT '{}' NOT NULL,
	"risks" text[] DEFAULT '{}' NOT NULL,
	"swap_suggestion" text,
	"notes" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "council_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_check_id" uuid,
	"insight" text NOT NULL,
	"weight_key" text NOT NULL,
	"before" real NOT NULL,
	"after" real NOT NULL,
	"previous_source" "style_weight_source",
	"previous_note" text,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reverted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD COLUMN "candidate_id" uuid;--> statement-breakpoint
ALTER TABLE "candidate_checks" ADD CONSTRAINT "candidate_checks_promoted_item_id_wardrobe_items_id_fk" FOREIGN KEY ("promoted_item_id") REFERENCES "public"."wardrobe_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "council_reviews" ADD CONSTRAINT "council_reviews_candidate_check_id_candidate_checks_id_fk" FOREIGN KEY ("candidate_check_id") REFERENCES "public"."candidate_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "council_rules" ADD CONSTRAINT "council_rules_candidate_check_id_candidate_checks_id_fk" FOREIGN KEY ("candidate_check_id") REFERENCES "public"."candidate_checks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_checks_open_sha_idx" ON "candidate_checks" USING btree ("image_sha256") WHERE "candidate_checks"."status" = 'evaluating';--> statement-breakpoint
CREATE INDEX "candidate_checks_created_idx" ON "candidate_checks" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "council_reviews_check_provider_idx" ON "council_reviews" USING btree ("candidate_check_id","provider");--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_candidate_id_candidate_checks_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidate_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_jobs_candidate_idx" ON "ai_jobs" USING btree ("candidate_id","kind","created_at");