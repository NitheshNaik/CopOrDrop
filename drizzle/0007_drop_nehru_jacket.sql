ALTER TABLE "candidate_checks" ALTER COLUMN "category" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "wardrobe_items" ALTER COLUMN "category" SET DATA TYPE text;--> statement-breakpoint
-- Nehru jacket is no longer a category: any old row becomes outerwear (same layer slot).
UPDATE "candidate_checks" SET "category" = 'outerwear' WHERE "category" = 'nehru_jacket';--> statement-breakpoint
UPDATE "wardrobe_items" SET "category" = 'outerwear' WHERE "category" = 'nehru_jacket';--> statement-breakpoint
DROP TYPE "public"."garment_category";--> statement-breakpoint
CREATE TYPE "public"."garment_category" AS ENUM('shirt', 'tshirt', 'pants', 'shorts', 'outerwear', 'shoes', 'socks', 'hat', 'accessory', 'kurta', 'dupatta', 'ethnic_bottom');--> statement-breakpoint
ALTER TABLE "candidate_checks" ALTER COLUMN "category" SET DATA TYPE "public"."garment_category" USING "category"::"public"."garment_category";--> statement-breakpoint
ALTER TABLE "wardrobe_items" ALTER COLUMN "category" SET DATA TYPE "public"."garment_category" USING "category"::"public"."garment_category";