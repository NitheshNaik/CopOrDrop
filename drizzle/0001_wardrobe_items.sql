CREATE TYPE "public"."garment_category" AS ENUM('shirt', 'tshirt', 'pants', 'shorts', 'outerwear', 'shoes', 'socks', 'hat', 'accessory', 'kurta', 'nehru_jacket', 'dupatta', 'ethnic_bottom');--> statement-breakpoint
CREATE TYPE "public"."occasion_band" AS ENUM('daily_errand', 'work_smart', 'casual_hangout', 'festive_day', 'wedding_evening');--> statement-breakpoint
CREATE TYPE "public"."visual_weight" AS ENUM('plain', 'subtle_weave', 'block_print', 'embroidery', 'metallic_border');--> statement-breakpoint
CREATE TYPE "public"."wear_test_status" AS ENUM('trial_30d', 'core_staple', 'archived');--> statement-breakpoint
CREATE TABLE "wardrobe_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category" "garment_category" NOT NULL,
	"sub_category" text,
	"occasion_bands" "occasion_band"[] DEFAULT '{}' NOT NULL,
	"visual_weight" "visual_weight",
	"craft_origin" text,
	"colors_lab" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"original_image_path" text NOT NULL,
	"cutout_image_path" text,
	"image_sha256" text NOT NULL,
	"wear_count" integer DEFAULT 0 NOT NULL,
	"last_worn_at" timestamp with time zone,
	"tailoring_note" text,
	"wear_test_status" "wear_test_status" DEFAULT 'core_staple' NOT NULL,
	"user_confirmed_tags" boolean DEFAULT false NOT NULL,
	"user_confirmed_fields" text[] DEFAULT '{}' NOT NULL,
	"garment_specs" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "wardrobe_items_live_sha_idx" ON "wardrobe_items" USING btree ("image_sha256") WHERE "wardrobe_items"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "wardrobe_items_category_idx" ON "wardrobe_items" USING btree ("category");--> statement-breakpoint
CREATE INDEX "wardrobe_items_created_idx" ON "wardrobe_items" USING btree ("created_at");