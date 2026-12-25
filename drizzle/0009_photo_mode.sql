CREATE TYPE "public"."photo_mode" AS ENUM('cutout', 'original');--> statement-breakpoint
ALTER TABLE "wardrobe_items" ADD COLUMN "photo_mode" "photo_mode" DEFAULT 'cutout' NOT NULL;