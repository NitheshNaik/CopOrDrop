ALTER TABLE "council_rules" ADD COLUMN "scoped" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "council_rules" ADD COLUMN "scope_category" "garment_category";--> statement-breakpoint
ALTER TABLE "council_rules" ADD COLUMN "scope_occasion" "occasion_band";